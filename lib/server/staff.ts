/**
 * Staff on the server (lib/staff.ts): the list of wardens and technicians
 * with their open tasks, and marking a person as on leave or available.
 * Server only. Every function is for administrators and checks that itself.
 *
 * Who a person is and which role they hold come from the server's own
 * records: the profile row and the label on the sign-in account. Nothing of
 * that is taken from a request.
 */
import { Query } from "node-appwrite";
import { adminServices } from "../appwrite/server";
import { DATABASE_ID, TABLES } from "../appwrite/config";
import type { Actor } from "../access";
import { shownStatus } from "../closing";
import {
  LEAVE_CHANGES_PER_HOUR, LEAVE_WINDOW_MS, STAFF_JOBS_SHOWN, STAFF_ROLES, canManageStaff, isOpenTaskOf, isStaffRole, leaveDetail, leaveInputSchema, leaveLimitProblem,
  leaveNotice, leaveProblem, sortStaff, type StaffJob, type StaffPerson, type StaffRole,
} from "../staff";
import { URGENCY_ORDER } from "../report-list";
import { recordEvent } from "./events";
import { HttpError } from "./http";
import { currentNames } from "./names";
import { notify } from "./notifications";
import { reportFromRow, type ReportDTO } from "./reports";
import { roleFromLabels } from "./session";
import { inTransaction } from "./transaction";
import { dormitoryNames } from "./wardens";

const profiles = { databaseId: DATABASE_ID, tableId: TABLES.users };
const reportTable = { databaseId: DATABASE_ID, tableId: TABLES.reports };
const eventTable = { databaseId: DATABASE_ID, tableId: TABLES.securityEvents };
const NOT_FOUND = "Staff member not found.";
const isId = (value: string) => /^[A-Za-z0-9._-]{1,36}$/.test(value);

function requireAdmin(actor: Actor) {
  if (!canManageStaff(actor)) throw new HttpError(403, "You do not have permission to do this.");
}

/** Every report that is not repaired yet: what a technician still has to do, and what a warden still has to check. */
async function unfinishedReports(): Promise<ReportDTO[]> {
  const found: ReportDTO[] = [];
  for (let cursor: string | null = null; found.length < 5000; ) {
    const { rows }: { rows: Record<string, any>[] } = await adminServices().tablesDB.listRows({ ...reportTable, queries: [Query.equal("status", ["open", "assigned", "in-progress"]), Query.orderAsc("$id"), ...(cursor ? [Query.cursorAfter(cursor)] : []), Query.limit(100)] }); // eslint-disable-line @typescript-eslint/no-explicit-any
    found.push(...rows.map(reportFromRow));
    if (rows.length < 100) break;
    cursor = rows[rows.length - 1].$id;
  }
  return found;
}

const toJob = (report: ReportDTO): StaffJob => ({
  id: report.id, title: report.title, status: shownStatus(report), priority: report.priority,
  dormitory: report.dormitory, roomNumber: report.roomNumber, locationType: report.locationType, area: report.area, bedLetter: report.bedLetter,
});

/** The most urgent first, and the oldest first among equally urgent ones: the order of the reports queue. */
const byUrgency = (a: ReportDTO, b: ReportDTO) =>
  URGENCY_ORDER.indexOf(a.priority as (typeof URGENCY_ORDER)[number]) - URGENCY_ORDER.indexOf(b.priority as (typeof URGENCY_ORDER)[number]) || a.createdAt.localeCompare(b.createdAt);

/** The wardens and the technicians, each with what they cover, their open tasks and whether they are on leave. */
export async function listStaff(actor: Actor): Promise<{ staff: StaffPerson[] }> {
  requireAdmin(actor);
  const [{ rows }, names, dormitories, reports] = await Promise.all([
    adminServices().tablesDB.listRows({ ...profiles, queries: [Query.equal("role", [...STAFF_ROLES]), Query.limit(500)] }),
    currentNames(),
    dormitoryNames(),
    unfinishedReports(),
  ]);
  const people = rows.filter((row) => isStaffRole(row.role)).map((row) => {
    const role = row.role as StaffRole;
    const wardenDormitoryId = role === "warden" ? ((row.wardenDormitoryId as string | null) ?? null) : null;
    const tasks = reports.filter((report) => isOpenTaskOf({ id: row.$id, role, wardenDormitoryId }, report)).sort(byUrgency);
    const person: StaffPerson = {
      id: row.$id,
      name: names.get(row.$id) || (row.name as string) || "",
      role,
      email: (row.email as string) ?? "",
      specialization: role === "technician" ? ((row.specialization as string | null) ?? null) : null,
      dormitoryName: wardenDormitoryId ? dormitories.get(wardenDormitoryId) ?? null : null,
      onLeaveAt: (row.onLeaveAt as string | null) ?? null,
      openTasks: tasks.length,
      jobs: tasks.slice(0, STAFF_JOBS_SHOWN).map(toJob),
    };
    return person;
  });
  return { staff: sortStaff(people) };
}

/**
 * Mark a warden or a technician as on leave, or as available again. The
 * person is told, and the change is written to the security event log, in
 * one transaction with the change itself. Sending the state the person
 * already has changes nothing and writes nothing. Body: { onLeave }.
 */
export async function setLeave(actor: Actor, staffId: string, body: unknown, request?: Request): Promise<{ onLeaveAt: string | null }> {
  requireAdmin(actor);
  const parsed = leaveInputSchema.safeParse(body);
  if (!parsed.success) throw new HttpError(400, parsed.error.issues[0]?.message ?? "Invalid request.");
  if (!isId(staffId)) throw new HttpError(404, NOT_FOUND);
  const { tablesDB, users } = adminServices();
  const row = await tablesDB.getRow({ ...profiles, rowId: staffId }).catch(() => null);
  // The role is the one on the sign-in account; a profile row alone does not make somebody staff.
  const account = row ? await users.get({ userId: staffId }).catch(() => null) : null;
  const role = account ? roleFromLabels(account.labels) : null;
  if (!row || !account || !isStaffRole(role) || row.role !== role) throw new HttpError(404, NOT_FOUND);
  const problem = leaveProblem(actor, { role });
  if (problem) throw new HttpError(403, problem);

  const { onLeave } = parsed.data;
  const current = (row.onLeaveAt as string | null) ?? null;
  if (!!current === onLeave) return { onLeaveAt: current };

  const since = new Date(Date.now() - LEAVE_WINDOW_MS).toISOString();
  const { total } = await tablesDB.listRows({ ...eventTable, queries: [Query.equal("type", "staff-leave"), Query.equal("actorId", actor.id), Query.greaterThan("createdAt", since), Query.limit(1)] });
  const over = leaveLimitProblem(total);
  if (over) {
    await recordEvent({ type: "rate-limited", outcome: "refused", actorId: actor.id, actorRole: actor.role, targetType: "staff-leave", detail: `Hourly limit of ${LEAVE_CHANGES_PER_HOUR} changes of leave reached.` }, request);
    throw new HttpError(429, over);
  }

  const at = new Date().toISOString();
  const onLeaveAt = onLeave ? at : null;
  await inTransaction(async (transactionId) => {
    await tablesDB.updateRow({ ...profiles, rowId: staffId, transactionId, data: { onLeaveAt } });
    await recordEvent({ type: "staff-leave", outcome: "ok", actorId: actor.id, actorRole: actor.role, subjectId: staffId, targetType: "account", targetId: staffId, detail: leaveDetail(onLeave) }, request, transactionId);
    await notify(transactionId, staffId, leaveNotice(onLeave), at);
  });
  return { onLeaveAt };
}
