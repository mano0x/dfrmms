/**
 * What Phase 5, Step C adds to the administrator's reports queue, on the
 * server: the unfinished jobs of each technician, the two counts, the
 * history of a place and the export of the list (lib/queue-extras.ts).
 * Server only. Every function is for administrators and checks that itself.
 *
 * The export is written to the security event log before the file is
 * returned, in a transaction: an export that is not recorded does not
 * happen. The file holds no name, account ID, telephone number or e-mail
 * address of a student.
 */
import { Query } from "node-appwrite";
import { adminServices } from "../appwrite/server";
import { DATABASE_ID, TABLES } from "../appwrite/config";
import type { Actor } from "../access";
import { DEFAULT_LOCALE, messagesFor } from "../locale";
import { firstError } from "../maintenance";
import { MAX_PAGE_SIZE } from "../paging";
import {
  EXPORTS_PER_HOUR, EXPORT_MAX_ROWS, EXPORT_WINDOW_MS, averageFixMinutes, canUseQueueExtras, csvFile, exportDetail, exportFileName, exportHeader,
  exportInputSchema, exportLimitProblem, exportRow, fixPeriodStart, isRepaired, openJobsByTechnician, placeHistory, weekStartUtc,
  type PlaceHistory, type QueueExtras,
} from "../queue-extras";
import { filterProblem } from "../report-list";
import { HttpError } from "./http";
import { recordEvent } from "./events";
import { oneAtATime } from "./limiter";
import { getReportFor, listReports, reportFromRow, type ReportDTO } from "./reports";
import { inTransaction } from "./transaction";

const reportTable = { databaseId: DATABASE_ID, tableId: TABLES.reports };
const eventTable = { databaseId: DATABASE_ID, tableId: TABLES.securityEvents };

function requireAdmin(actor: Actor) {
  if (!canUseQueueExtras(actor)) throw new HttpError(403, "You do not have permission to do this.");
}

/** Every report that matches, read page by page, up to a cap that is far above what a dormitory has. Also used by the statistics (lib/server/statistics.ts). */
export async function everyReport(queries: string[], cap = 5000): Promise<ReportDTO[]> {
  const found: ReportDTO[] = [];
  for (let cursor: string | null = null; found.length < cap; ) {
    const { rows }: { rows: Record<string, any>[] } = await adminServices().tablesDB.listRows({ ...reportTable, queries: [...queries, Query.orderAsc("$id"), ...(cursor ? [Query.cursorAfter(cursor)] : []), Query.limit(100)] }); // eslint-disable-line @typescript-eslint/no-explicit-any
    found.push(...rows.map(reportFromRow));
    if (rows.length < 100) break;
    cursor = rows[rows.length - 1].$id;
  }
  return found;
}

/** The unfinished jobs of each technician, and the two counts of the queue. Counted over all reports. */
export async function queueExtras(actor: Actor, now: Date = new Date()): Promise<QueueExtras> {
  requireAdmin(actor);
  const repairedSince = (from: Date) => [Query.equal("status", ["resolved", "closed"]), Query.greaterThanEqual("resolvedAt", from.toISOString())];
  const [working, thisWeek, inPeriod] = await Promise.all([
    everyReport([Query.equal("status", ["assigned", "in-progress"])]),
    adminServices().tablesDB.listRows({ ...reportTable, queries: [...repairedSince(weekStartUtc(now)), Query.limit(1)] }),
    everyReport(repairedSince(fixPeriodStart(now))),
  ]);
  const average = averageFixMinutes(inPeriod.filter(isRepaired));
  return { jobs: openJobsByTechnician(working), resolvedThisWeek: thisWeek.total, averageFixMinutes: average.minutes, fixedInPeriod: average.counted };
}

/** The earlier reports from the place of one report: how many, how many of the same category, and the newest few as short lines. */
export async function placeHistoryFor(actor: Actor, reportId: string): Promise<PlaceHistory> {
  requireAdmin(actor);
  const report = await getReportFor(actor, reportId);
  if (!report.dormitoryId && !report.dormitory) return { earlier: 0, sameCategory: 0, latest: [] };
  // The dormitory is found by its ID and by the name written on the report: reports from before IDs were stored have only the name.
  const dormitory = [
    ...(report.dormitoryId ? [Query.equal("dormitoryId", report.dormitoryId)] : []),
    ...(report.dormitory ? [Query.equal("dormitory", report.dormitory)] : []),
  ];
  const others = await everyReport([dormitory.length > 1 ? Query.or(dormitory) : dormitory[0], Query.lessThan("createdAt", report.createdAt)], 2000);
  // The rule decides again, row by row, which of them are about the same place.
  return placeHistory(report, others);
}

export type ExportedFile = { csv: string; fileName: string; count: number; cut: boolean };

/**
 * The reports the filters of the queue show, as one file. The list is read
 * through the same function as the page (the same filters, order and access
 * rule), page by page. Body: the filters, and `lang` for the words.
 */
export async function exportReports(actor: Actor, body: unknown, request?: Request): Promise<ExportedFile> {
  requireAdmin(actor);
  const parsed = exportInputSchema.safeParse(body ?? {});
  if (!parsed.success) throw new HttpError(400, firstError(parsed));
  const { lang, ...filter } = parsed.data;
  const problem = filterProblem(actor, filter);
  if (problem) throw new HttpError(400, problem);

  // Counting and writing happen one after the other for one administrator, so two requests sent together cannot both pass the limit.
  return oneAtATime("export", actor.id, async () => {
    const since = new Date(Date.now() - EXPORT_WINDOW_MS).toISOString();
    const { total } = await adminServices().tablesDB.listRows({
      ...eventTable,
      queries: [Query.equal("type", "reports-exported"), Query.equal("actorId", actor.id), Query.greaterThan("createdAt", since), Query.limit(1)],
    });
    const over = exportLimitProblem(total);
    if (over) {
      await recordEvent({ type: "rate-limited", outcome: "refused", actorId: actor.id, actorRole: actor.role, targetType: "export", detail: `Hourly limit of ${EXPORTS_PER_HOUR} exports reached.` }, request);
      throw new HttpError(429, over);
    }

    const reports: ReportDTO[] = [];
    let cut = false;
    for (let cursor: string | undefined; ; ) {
      const page = await listReports(actor, filter, { limit: MAX_PAGE_SIZE, cursor });
      reports.push(...page.reports);
      if (!page.nextCursor) break;
      if (reports.length >= EXPORT_MAX_ROWS) {
        cut = true;
        break;
      }
      cursor = page.nextCursor;
    }
    const rows = reports.slice(0, EXPORT_MAX_ROWS);
    const now = new Date();
    const messages = messagesFor(lang ?? DEFAULT_LOCALE);
    const csv = csvFile(exportHeader(messages), rows.map((report) => exportRow(report, messages, now)));

    // The entry is written before the file is returned, and in a transaction: if it cannot be saved the request fails and no file is sent.
    await inTransaction(async (transactionId) => {
      await recordEvent({ type: "reports-exported", outcome: "ok", actorId: actor.id, actorRole: actor.role, targetType: "reports", detail: exportDetail(rows.length, filter, cut) }, request, transactionId);
    });
    return { csv, fileName: exportFileName(now), count: rows.length, cut };
  });
}
