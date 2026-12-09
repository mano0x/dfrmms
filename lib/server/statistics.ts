/**
 * The administrator's statistics on the server (lib/statistics.ts): the
 * numbers for a period, the same numbers as a file, and the reports behind
 * one number. Server only.
 *
 * Everything is counted from the fault reports each time it is asked for;
 * nothing is stored. Only an administrator gets it, and the answer holds no
 * name, account ID, telephone number or e-mail address of a student. The
 * only names in it are those of technicians and dormitories.
 *
 * An export is written to the security event log before the file is
 * returned, in a transaction, like the export of the reports queue.
 *
 * Since Group E of the order of 2026-12-07 (item 18) the period can be two
 * typed days, the numbers can be those of one dormitory, which must be one
 * the server knows, and a number can be opened to see its reports.
 */
import { Query } from "node-appwrite";
import { adminServices } from "../appwrite/server";
import { DATABASE_ID, TABLES } from "../appwrite/config";
import type { Actor } from "../access";
import { DEFAULT_LOCALE, messagesFor } from "../locale";
import { firstError } from "../maintenance";
import { EXPORTS_PER_HOUR, EXPORT_WINDOW_MS, exportLimitProblem } from "../queue-extras";
import {
  DEFAULT_PERIOD, askedBounds, canSeeStatistics, reportsBehind, statisticsCsv, statisticsExportDetail, statisticsExportSchema, statisticsFileName, statisticsOf, statisticsQuerySchema,
  statisticsReportsSchema, type DayRange, type ListedReport, type PeriodBounds, type StatChoice, type Statistics,
} from "../statistics";
import { recordEvent } from "./events";
import { HttpError } from "./http";
import { oneAtATime } from "./limiter";
import { currentNames } from "./names";
import { everyReport } from "./queue-extras";
import { inTransaction } from "./transaction";
import { dormitoryNames } from "./wardens";

const eventTable = { databaseId: DATABASE_ID, tableId: TABLES.securityEvents };

function requireAdmin(actor: Actor) {
  if (!canSeeStatistics(actor)) throw new HttpError(403, "You do not have permission to do this.");
}

/** What was asked for, checked: the period with its bounds, and the dormitory. */
type Asked = { period: StatChoice; bounds: PeriodBounds; range: DayRange | null; dormitoryId: string | null };

/** The period and the days that were asked for, or a refusal. Nothing is read for it. */
function askedOf(data: { period?: StatChoice; from?: string; to?: string; dormitoryId?: string }, now: Date): Asked {
  const period = data.period ?? DEFAULT_PERIOD;
  const timed = askedBounds({ period, from: data.from, to: data.to }, now);
  if (!timed.ok) throw new HttpError(400, timed.problem);
  return { period, bounds: timed.bounds, range: timed.range, dormitoryId: data.dormitoryId ?? null };
}

/** Every report, the present names of the accounts and of the dormitories, and the rule that counts. */
async function counted(asked: Asked, now: Date) {
  const dormitories = await dormitoryNames();
  // The dormitory must be one the server knows. For another one no report is read.
  if (asked.dormitoryId && !dormitories.has(asked.dormitoryId)) throw new HttpError(400, "Choose a dormitory from the list.");
  const [reports, accounts] = await Promise.all([everyReport([]), currentNames()]);
  const names = { accounts, dormitories };
  const scope = { bounds: asked.bounds, dormitoryId: asked.dormitoryId };
  return { reports, names, scope, statistics: statisticsOf(reports, asked.period, now, names, scope) };
}

/** The numbers, what they are for, and the dormitories the page can choose from. */
export type StatisticsAnswer = Statistics & { range: DayRange | null; dormitoryId: string | null; dormitories: { key: string; name: string }[] };

/** The numbers of the Statistics page. Query: { period?, from?, to?, dormitoryId? }. */
export async function statisticsFor(actor: Actor, query: unknown, now: Date = new Date()): Promise<StatisticsAnswer> {
  requireAdmin(actor);
  const parsed = statisticsQuerySchema.safeParse(query ?? {});
  if (!parsed.success) throw new HttpError(400, firstError(parsed));
  const asked = askedOf(parsed.data, now);
  const { statistics, names } = await counted(asked, now);
  return {
    ...statistics, range: asked.range, dormitoryId: asked.dormitoryId,
    dormitories: [...names.dormitories].map(([key, name]) => ({ key, name })).sort((a, b) => a.name.localeCompare(b.name)),
  };
}

/**
 * The reports one number of the page counts. Query: the same as for the
 * numbers, and { pick, key? }. The list holds the title, the category, the
 * place and the state of each report: no student, no account and no ID.
 */
export async function statisticsReports(actor: Actor, query: unknown, now: Date = new Date()): Promise<{ total: number; reports: ListedReport[] }> {
  requireAdmin(actor);
  const parsed = statisticsReportsSchema.safeParse(query ?? {});
  if (!parsed.success) throw new HttpError(400, firstError(parsed));
  const asked = askedOf(parsed.data, now);
  const { reports, names, scope } = await counted(asked, now);
  return reportsBehind(reports, parsed.data.pick, parsed.data.key ?? null, asked.period, now, names, scope);
}

export type StatisticsFile = { csv: string; fileName: string; period: StatChoice };

/** The same numbers as one file. Body: { period?, from?, to?, dormitoryId?, lang? }. One administrator has an hourly limit, shared in size with the export of the queue. */
export async function exportStatistics(actor: Actor, body: unknown, request?: Request): Promise<StatisticsFile> {
  requireAdmin(actor);
  const parsed = statisticsExportSchema.safeParse(body ?? {});
  if (!parsed.success) throw new HttpError(400, firstError(parsed));
  const asked = askedOf(parsed.data, new Date());
  const period = asked.period;

  // Counting and writing happen one after the other for one administrator, so two requests sent together cannot both pass the limit.
  return oneAtATime("export", actor.id, async () => {
    const since = new Date(Date.now() - EXPORT_WINDOW_MS).toISOString();
    const { total } = await adminServices().tablesDB.listRows({
      ...eventTable,
      queries: [Query.equal("type", "statistics-exported"), Query.equal("actorId", actor.id), Query.greaterThan("createdAt", since), Query.limit(1)],
    });
    const over = exportLimitProblem(total);
    if (over) {
      await recordEvent({ type: "rate-limited", outcome: "refused", actorId: actor.id, actorRole: actor.role, targetType: "statistics-export", detail: `Hourly limit of ${EXPORTS_PER_HOUR} exports reached.` }, request);
      throw new HttpError(429, over);
    }

    const now = new Date();
    const { statistics, names } = await counted(asked, now);
    const dormitory = asked.dormitoryId ? names.dormitories.get(asked.dormitoryId) ?? null : null;
    const csv = statisticsCsv(statistics, messagesFor(parsed.data.lang ?? DEFAULT_LOCALE), now, { range: asked.range, dormitory });

    // The entry is written before the file is returned, and in a transaction: if it cannot be saved the request fails and no file is sent.
    await inTransaction(async (transactionId) => {
      await recordEvent({ type: "statistics-exported", outcome: "ok", actorId: actor.id, actorRole: actor.role, targetType: "statistics", detail: statisticsExportDetail(period, { range: asked.range, oneDormitory: !!asked.dormitoryId }) }, request, transactionId);
    });
    return { csv, fileName: statisticsFileName(period, now), period };
  });
}

/** The parts of an address the statistics read: only the named ones, and only when they are there. */
export function statisticsQuery(request: Request, names: readonly string[]): Record<string, string> {
  const params = new URL(request.url).searchParams;
  const query: Record<string, string> = {};
  for (const name of names) {
    const value = params.get(name);
    if (value !== null && value !== "") query[name] = value;
  }
  return query;
}
