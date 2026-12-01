/**
 * The administrator's statistics on the server (lib/statistics.ts): the
 * numbers for a period, and the same numbers as a file. Server only.
 *
 * Everything is counted from the fault reports each time it is asked for;
 * nothing is stored. Only an administrator gets it, and the answer holds no
 * name, account ID, telephone number or e-mail address of a student. The
 * only names in it are those of technicians and dormitories.
 *
 * An export is written to the security event log before the file is
 * returned, in a transaction, like the export of the reports queue.
 */
import { Query } from "node-appwrite";
import { adminServices } from "../appwrite/server";
import { DATABASE_ID, TABLES } from "../appwrite/config";
import type { Actor } from "../access";
import { DEFAULT_LOCALE, messagesFor } from "../locale";
import { firstError } from "../maintenance";
import { EXPORTS_PER_HOUR, EXPORT_WINDOW_MS, exportLimitProblem } from "../queue-extras";
import {
  DEFAULT_PERIOD, canSeeStatistics, statisticsCsv, statisticsExportDetail, statisticsExportSchema, statisticsFileName, statisticsOf, statisticsQuerySchema,
  type StatPeriod, type Statistics,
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

/** Every report, the present names of the accounts and of the dormitories, and the rule that counts. */
async function counted(period: StatPeriod, now: Date): Promise<Statistics> {
  const [reports, accounts, dormitories] = await Promise.all([everyReport([]), currentNames(), dormitoryNames()]);
  return statisticsOf(reports, period, now, { accounts, dormitories });
}

/** The numbers of the Statistics page for one period. Query: { period? }. */
export async function statisticsFor(actor: Actor, query: unknown, now: Date = new Date()): Promise<Statistics> {
  requireAdmin(actor);
  const parsed = statisticsQuerySchema.safeParse(query ?? {});
  if (!parsed.success) throw new HttpError(400, firstError(parsed));
  return counted(parsed.data.period ?? DEFAULT_PERIOD, now);
}

export type StatisticsFile = { csv: string; fileName: string; period: StatPeriod };

/** The same numbers as one file. Body: { period?, lang? }. One administrator has an hourly limit, shared in size with the export of the queue. */
export async function exportStatistics(actor: Actor, body: unknown, request?: Request): Promise<StatisticsFile> {
  requireAdmin(actor);
  const parsed = statisticsExportSchema.safeParse(body ?? {});
  if (!parsed.success) throw new HttpError(400, firstError(parsed));
  const period = parsed.data.period ?? DEFAULT_PERIOD;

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
    const csv = statisticsCsv(await counted(period, now), messagesFor(parsed.data.lang ?? DEFAULT_LOCALE), now);

    // The entry is written before the file is returned, and in a transaction: if it cannot be saved the request fails and no file is sent.
    await inTransaction(async (transactionId) => {
      await recordEvent({ type: "statistics-exported", outcome: "ok", actorId: actor.id, actorRole: actor.role, targetType: "statistics", detail: statisticsExportDetail(period) }, request, transactionId);
    });
    return { csv, fileName: statisticsFileName(period, now), period };
  });
}
