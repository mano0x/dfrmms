/**
 * Server-side operations for "Me too": the reports of a shared area that a
 * student of the dormitory may see in a short form, joining one of them,
 * and the number of students who joined. Each function takes the student's
 * dormitory from the stay they have today (never from the request) and
 * applies the rules of lib/me-too.ts. Server only.
 *
 * What leaves this file towards a student is a SharedReportView: a title,
 * a category, a status, an area, a day, two yes/no values and a number. No
 * account ID, no name, no description, no photo.
 */
import { ID, Query } from "node-appwrite";
import { adminServices } from "../appwrite/server";
import { DATABASE_ID, TABLES } from "../appwrite/config";
import type { Actor } from "../access";
import { effectiveStatus } from "../confirmation";
import { firstError } from "../maintenance";
import {
  JOINED_LIST_LIMIT, ME_TOO_PER_HOUR, SHARED_LIST_LIMIT, joinProblem, listedFor, meTooLimitProblem, meTooWindowStart, sharedAreaSchema, sharedView,
  type SharedReportView, type SharedSource,
} from "../me-too";
import { currentDormitoryId } from "./accommodation";
import { recordEvent } from "./events";
import { followerCount, followerTable } from "./followers";
import { HttpError } from "./http";
import { oneAtATime } from "./limiter";
import { getReportFor } from "./reports";

const reportTable = { databaseId: DATABASE_ID, tableId: TABLES.reports };
const isConflict = (err: unknown) => (err as { code?: number })?.code === 409;

// eslint-disable-next-line @typescript-eslint/no-explicit-any
const toSource = (row: any): SharedSource => ({
  id: row.$id,
  title: row.title,
  category: row.category,
  // A resolved report nobody answered counts as closed after seven days, as everywhere else.
  status: effectiveStatus({ status: row.status, resolvedAt: row.resolvedAt ?? null }),
  studentId: row.studentId,
  dormitoryId: row.dormitoryId ?? null,
  locationType: row.locationType ?? null,
  area: row.area ?? null,
  createdAt: row.createdAt,
});

/** Which of these reports this student joined. */
async function joinedAmong(studentId: string, reportIds: readonly string[]): Promise<Set<string>> {
  if (!reportIds.length) return new Set();
  const { rows } = await adminServices().tablesDB.listRows({ ...followerTable, queries: [Query.equal("followerId", studentId), Query.equal("reportId", [...reportIds]), Query.limit(reportIds.length)] });
  return new Set(rows.map((row) => String(row.reportId)));
}

/** The short form of each report for this student, with the number of students who joined it. */
async function views(actor: Actor, reports: readonly SharedSource[]): Promise<SharedReportView[]> {
  const [joined, counts] = await Promise.all([joinedAmong(actor.id, reports.map((r) => r.id)), Promise.all(reports.map((r) => followerCount(r.id)))]);
  return reports.map((report, index) => sharedView(report, actor.id, joined.has(report.id), counts[index]));
}

/**
 * The reports about one shared area of the student's own dormitory that are
 * not finished, newest first. A student without a room today gets an empty
 * list: they have no dormitory whose reports they may see.
 */
export async function listSharedReports(actor: Actor, areaInput: unknown): Promise<SharedReportView[]> {
  if (actor.role !== "student") throw new HttpError(403, "You do not have permission to do this.");
  const area = sharedAreaSchema.safeParse(areaInput);
  if (!area.success) throw new HttpError(400, firstError(area));
  const dormitoryId = await currentDormitoryId(actor.id);
  if (!dormitoryId) return [];
  const { rows } = await adminServices().tablesDB.listRows({
    ...reportTable,
    queries: [
      Query.equal("dormitoryId", dormitoryId), Query.equal("locationType", "shared"), Query.equal("area", area.data),
      Query.equal("status", ["open", "assigned", "in-progress"]), Query.orderDesc("createdAt"), Query.limit(SHARED_LIST_LIMIT),
    ],
  });
  // The rule is applied again to every row, whatever the query returned.
  return views(actor, rows.map(toSource).filter((report) => listedFor(report, dormitoryId, area.data)));
}

/** The reports this student joined, newest join first, in the same short form. They stay in the list when the report is finished. */
export async function listJoinedReports(actor: Actor): Promise<SharedReportView[]> {
  if (actor.role !== "student") throw new HttpError(403, "You do not have permission to do this.");
  const { tablesDB } = adminServices();
  const joins = await tablesDB.listRows({ ...followerTable, queries: [Query.equal("followerId", actor.id), Query.orderDesc("createdAt"), Query.limit(JOINED_LIST_LIMIT)] });
  const ids = joins.rows.map((row) => String(row.reportId));
  if (!ids.length) return [];
  const { rows } = await tablesDB.listRows({ ...reportTable, queries: [Query.equal("$id", ids), Query.limit(ids.length)] });
  const byId = new Map(rows.map((row) => [row.$id, toSource(row)]));
  const reports = ids.map((id) => byId.get(id)).filter((report): report is SharedSource => !!report);
  const counts = await Promise.all(reports.map((report) => followerCount(report.id)));
  return reports.map((report, index) => sharedView(report, actor.id, true, counts[index]));
}

/**
 * Join a report. Takes no input: who joins comes from the session, and
 * where they live from the server's records. Joining twice changes nothing.
 * A report this student may not know of is "not found".
 */
export async function joinReport(actor: Actor, reportId: string, request?: Request): Promise<{ joined: true; joinedCount: number }> {
  if (actor.role !== "student") throw new HttpError(403, "Only residents can join a report.");
  const { tablesDB } = adminServices();
  let report: SharedSource;
  try {
    report = toSource(await tablesDB.getRow({ ...reportTable, rowId: reportId }));
  } catch {
    throw new HttpError(404, "Report not found.");
  }
  const dormitoryId = await currentDormitoryId(actor.id);
  const problem = joinProblem(actor, report, dormitoryId);
  if (problem) throw new HttpError(problem.kind === "hidden" ? 404 : 403, problem.message);

  // Counting and writing happen under a lock, so two presses at the same moment cannot both pass the limit.
  return oneAtATime("me-too", actor.id, async () => {
    if ((await joinedAmong(actor.id, [reportId])).has(reportId)) return { joined: true as const, joinedCount: await followerCount(reportId) };
    const { total } = await tablesDB.listRows({ ...followerTable, queries: [Query.equal("followerId", actor.id), Query.greaterThan("createdAt", meTooWindowStart()), Query.limit(1)] });
    const over = meTooLimitProblem(total);
    if (over) {
      await recordEvent({ type: "rate-limited", outcome: "refused", actorId: actor.id, actorRole: actor.role, targetType: "me-too", targetId: reportId, detail: `Limit of ${ME_TOO_PER_HOUR} joined reports in an hour reached.` }, request);
      throw new HttpError(429, over);
    }
    try {
      await tablesDB.createRow({ ...followerTable, rowId: ID.unique(), permissions: [], data: { reportId, followerId: actor.id, dormitoryId, createdAt: new Date().toISOString() } });
    } catch (err) {
      // The database refuses a second row for the same student and report: the student has joined already.
      if (!isConflict(err)) throw err;
    }
    return { joined: true as const, joinedCount: await followerCount(reportId) };
  });
}

/** How many students joined a report, for staff who may see the report. A number, never names. */
export async function joinedCountFor(actor: Actor, reportId: string): Promise<number> {
  if (actor.role !== "admin" && actor.role !== "technician") throw new HttpError(403, "You do not have permission to do this.");
  await getReportFor(actor, reportId); // "not found" for a report the caller may not see
  return followerCount(reportId);
}
