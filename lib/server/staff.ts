/**
 * Staff on the server (lib/staff.ts): the list of technicians, wardens and
 * cleaners with their open tasks; marking a person as on leave or
 * available; and, since Group E of the order of 2026-12-07, editing and
 * closing a staff account and giving all work of one person to another.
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
import { firstError } from "../maintenance";
import {
  CLOSED_ACCOUNT_MESSAGE, LEAVE_CHANGES_PER_HOUR, LEAVE_WINDOW_MS, ON_LEAVE_MESSAGE, STAFF_CHANGES_PER_HOUR, STAFF_JOBS_SHOWN, STAFF_ROLES, WARDEN_NEEDS_DORMITORY_MESSAGE,
  areasNotice, canHaveLeave, canManageStaff, changedParts, closeWorkProblem, editedFields, isOpenTaskOf, isStaffRole, leaveDetail, leaveInputSchema, leaveLimitProblem, leaveNotice,
  leaveProblem, parseTrades, reassignDetail, reassignProblem, reassignSchema, sortStaff, splitByTrade, staffChangeProblem, staffCloseSchema, staffEditDetail, staffEditNotice,
  staffEditSchema, staffLimitProblem, STAFF_CHANGE_TARGET, type StaffJob, type StaffPerson, type StaffRole,
} from "../staff";
import { URGENCY_ORDER } from "../report-list";
import { recordEvent } from "./events";
import { HttpError } from "./http";
import { oneAtATime } from "./limiter";
import { currentNames } from "./names";
import { notify } from "./notifications";
import { assignTechnician, reportFromRow, type ReportDTO } from "./reports";
import { roleFromLabels } from "./session";
import { inTransaction } from "./transaction";
import { usableDormitory } from "./wardens";

const profiles = { databaseId: DATABASE_ID, tableId: TABLES.users };
const reportTable = { databaseId: DATABASE_ID, tableId: TABLES.reports };
const areaTable = { databaseId: DATABASE_ID, tableId: TABLES.cleaningAreas };
const eventTable = { databaseId: DATABASE_ID, tableId: TABLES.securityEvents };
const NOT_FOUND = "Staff member not found.";
const isId = (value: string) => /^[A-Za-z0-9._-]{1,36}$/.test(value);

function requireAdmin(actor: Actor) {
  if (!canManageStaff(actor)) throw new HttpError(403, "You do not have permission to do this.");
}

/** Reports by a filter, page after page. */
async function reportsWhere(queries: string[]): Promise<ReportDTO[]> {
  const found: ReportDTO[] = [];
  for (let cursor: string | null = null; found.length < 5000; ) {
    const { rows }: { rows: Record<string, any>[] } = await adminServices().tablesDB.listRows({ ...reportTable, queries: [...queries, Query.orderAsc("$id"), ...(cursor ? [Query.cursorAfter(cursor)] : []), Query.limit(100)] }); // eslint-disable-line @typescript-eslint/no-explicit-any
    found.push(...rows.map(reportFromRow));
    if (rows.length < 100) break;
    cursor = rows[rows.length - 1].$id;
  }
  return found;
}

/** Every report that is not repaired yet: what a technician still has to do, and what a warden still has to check. */
const unfinishedReports = (): Promise<ReportDTO[]> => reportsWhere([Query.equal("status", ["open", "assigned", "in-progress"])]);

/** The unfinished jobs of one technician: assigned to them, waiting for the visit or in progress. */
const openJobsOf = (technicianId: string): Promise<ReportDTO[]> => reportsWhere([Query.equal("assignedToId", technicianId), Query.equal("status", ["assigned", "in-progress"])]);

/** The cleaning areas in use, by the account of their cleaner. An area without a cleaner is not in the answer. */
async function areasByCleaner(): Promise<Map<string, string[]>> {
  const { rows } = await adminServices().tablesDB.listRows({ ...areaTable, queries: [Query.isNull("removedAt"), Query.limit(500)] });
  const byCleaner = new Map<string, string[]>();
  for (const row of rows) {
    if (!row.cleanerId || row.removedAt) continue;
    byCleaner.set(row.cleanerId as string, [...(byCleaner.get(row.cleanerId as string) ?? []), row.$id]);
  }
  return byCleaner;
}

const toJob = (report: ReportDTO): StaffJob => ({
  id: report.id, title: report.title, status: shownStatus(report), priority: report.priority,
  dormitory: report.dormitory, roomNumber: report.roomNumber, locationType: report.locationType, area: report.area, bedLetter: report.bedLetter,
});

/** The most urgent first, and the oldest first among equally urgent ones: the order of the reports queue. */
const byUrgency = (a: ReportDTO, b: ReportDTO) =>
  URGENCY_ORDER.indexOf(a.priority as (typeof URGENCY_ORDER)[number]) - URGENCY_ORDER.indexOf(b.priority as (typeof URGENCY_ORDER)[number]) || a.createdAt.localeCompare(b.createdAt);

/** The technicians, the wardens and the cleaners, each with what they cover, their open tasks, whether they are on leave and whether the account is closed. */
export async function listStaff(actor: Actor): Promise<{ staff: StaffPerson[]; dormitories: { id: string; name: string }[] }> {
  requireAdmin(actor);
  const [{ rows }, names, dormitoryRows, reports, areas] = await Promise.all([
    adminServices().tablesDB.listRows({ ...profiles, queries: [Query.equal("role", [...STAFF_ROLES]), Query.limit(500)] }),
    currentNames(),
    adminServices().tablesDB.listRows({ databaseId: DATABASE_ID, tableId: TABLES.dormitories, queries: [Query.limit(100)] }),
    unfinishedReports(),
    areasByCleaner(),
  ]);
  const dormitories = new Map(dormitoryRows.rows.map((row) => [row.$id, String(row.name)]));
  // For the edit form of a warden: the dormitories in use.
  const choices = dormitoryRows.rows.filter((row) => row.active !== false).map((row) => ({ id: row.$id, name: String(row.name) })).sort((a, b) => a.name.localeCompare(b.name));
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
      onLeaveAt: canHaveLeave(role) ? ((row.onLeaveAt as string | null) ?? null) : null,
      dormitoryId: wardenDormitoryId,
      trades: role === "technician" ? parseTrades(row.trades as string | null) : [],
      closedAt: (row.suspendedAt as string | null) ?? null,
      closedReason: row.suspendedAt ? ((row.suspendedReason as string | null) ?? null) : null,
      // A cleaner's work is counted in cleaning areas; everybody else's in reports.
      openTasks: role === "cleaner" ? (areas.get(row.$id) ?? []).length : tasks.length,
      jobs: tasks.slice(0, STAFF_JOBS_SHOWN).map(toJob),
    };
    return person;
  });
  return { staff: sortStaff(people), dormitories: choices };
}

/**
 * The staff member behind an ID. The role is the one on the sign-in
 * account, and the profile row must say the same; a profile row alone does
 * not make somebody staff. Anybody else is "not found".
 */
async function staffTarget(staffId: string): Promise<{ row: Record<string, any>; role: StaffRole }> { // eslint-disable-line @typescript-eslint/no-explicit-any
  if (!isId(staffId)) throw new HttpError(404, NOT_FOUND);
  const { tablesDB, users } = adminServices();
  const row = await tablesDB.getRow({ ...profiles, rowId: staffId }).catch(() => null);
  const account = row ? await users.get({ userId: staffId }).catch(() => null) : null;
  const role = account ? roleFromLabels(account.labels) : null;
  if (!row || !account || !isStaffRole(role) || row.role !== role) throw new HttpError(404, NOT_FOUND);
  return { row, role };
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
  const { row, role } = await staffTarget(staffId);
  // A cleaner has no leave: as before Group E, such an account is "not found" here.
  if (!canHaveLeave(role)) throw new HttpError(404, NOT_FOUND);
  const problem = leaveProblem(actor, { role });
  if (problem) throw new HttpError(403, problem);
  const { tablesDB } = adminServices();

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

/* ------------------------------------------------------------------ */
/* Group E: editing, closing, and all work to somebody else            */
/* ------------------------------------------------------------------ */

/** One administrator changes staff accounts a limited number of times in an hour. A refusal is logged. */
async function underLimit(actor: Actor, request?: Request): Promise<void> {
  const since = new Date(Date.now() - LEAVE_WINDOW_MS).toISOString();
  const { total } = await adminServices().tablesDB.listRows({
    ...eventTable, queries: [Query.equal("targetType", STAFF_CHANGE_TARGET), Query.equal("actorId", actor.id), Query.equal("outcome", "ok"), Query.greaterThan("createdAt", since), Query.limit(1)],
  });
  const over = staffLimitProblem(total);
  if (!over) return;
  await recordEvent({ type: "rate-limited", outcome: "refused", actorId: actor.id, actorRole: actor.role, targetType: "staff-change", detail: `Hourly limit of ${STAFF_CHANGES_PER_HOUR} changes of staff accounts reached.` }, request);
  throw new HttpError(429, over);
}

/**
 * Edit a staff account: the name of anybody, the dormitory of a warden, the
 * trades of a technician. Body: { name, dormitoryId?, trades? }. What does
 * not belong to the role is not written, whatever the body holds. The role
 * and the e-mail address are never changed here. The person is told which
 * parts changed; the log names the parts, never a value.
 */
export async function editStaff(actor: Actor, staffId: string, body: unknown, request?: Request): Promise<{ changed: string[] }> {
  requireAdmin(actor);
  const parsed = staffEditSchema.safeParse(body);
  if (!parsed.success) throw new HttpError(400, firstError(parsed));
  const { row, role } = await staffTarget(staffId);
  const problem = staffChangeProblem(actor, { id: staffId, role });
  if (problem) throw new HttpError(403, problem);
  const input = parsed.data;
  if (role === "warden") {
    if (!input.dormitoryId) throw new HttpError(400, WARDEN_NEEDS_DORMITORY_MESSAGE);
    // The dormitory must be one of the server's own list, and in use.
    if (!(await usableDormitory(input.dormitoryId))) throw new HttpError(400, "Choose a dormitory from the list.");
  }

  const { tablesDB, users } = adminServices();
  const account = await users.get({ userId: staffId });
  const before = { name: account.name || (row.name as string) || "", wardenDormitoryId: (row.wardenDormitoryId as string | null) ?? null, trades: (row.trades as string | null) ?? null };
  const after = editedFields(role, input);
  const parts = changedParts(before, after);
  if (parts.length === 0) return { changed: [] };
  await underLimit(actor, request);

  const at = new Date().toISOString();
  // The name is kept on the sign-in account, which is where every page reads it. It is written first and put back if the record cannot be written.
  if (parts.includes("name")) await users.updateName({ userId: staffId, name: after.name });
  try {
    await inTransaction(async (transactionId) => {
      await tablesDB.updateRow({ ...profiles, rowId: staffId, transactionId, data: after });
      await recordEvent({ type: "account-changed", outcome: "ok", actorId: actor.id, actorRole: actor.role, subjectId: staffId, targetType: STAFF_CHANGE_TARGET, targetId: staffId, detail: staffEditDetail(parts) }, request, transactionId);
      await notify(transactionId, staffId, staffEditNotice(parts), at);
    });
  } catch (err) {
    if (parts.includes("name")) await users.updateName({ userId: staffId, name: before.name }).catch(() => {});
    throw err;
  }
  return { changed: parts };
}

/**
 * Close a staff account with a reason, or open it again. A closed account
 * cannot sign in and loses its sessions. Nothing is deleted: the profile
 * keeps when, by whom and why. A technician with unfinished jobs and a
 * cleaner with areas cannot be closed before that work is given to
 * somebody else. Sending the state the account already has changes
 * nothing. Body: { closed, reason? }.
 */
export async function setStaffClosed(actor: Actor, staffId: string, body: unknown, request?: Request): Promise<{ closedAt: string | null }> {
  requireAdmin(actor);
  const parsed = staffCloseSchema.safeParse(body);
  if (!parsed.success) throw new HttpError(400, firstError(parsed));
  const { row, role } = await staffTarget(staffId);
  const problem = staffChangeProblem(actor, { id: staffId, role });
  if (problem) throw new HttpError(403, problem);
  const { closed, reason } = parsed.data;
  const current = (row.suspendedAt as string | null) ?? null;
  if (!!current === closed) return { closedAt: current };
  if (closed) {
    const work = role === "technician" ? (await openJobsOf(staffId)).length : role === "cleaner" ? ((await areasByCleaner()).get(staffId) ?? []).length : 0;
    const blocked = closeWorkProblem(role, work);
    if (blocked) throw new HttpError(409, blocked);
  }
  await underLimit(actor, request);

  const { tablesDB, users } = adminServices();
  const at = new Date().toISOString();
  // The sign-in account first: if that fails, the record does not claim a closing that is not in force.
  await users.updateStatus({ userId: staffId, status: !closed });
  if (closed) await users.deleteSessions({ userId: staffId }).catch(() => {});
  try {
    await inTransaction(async (transactionId) => {
      await tablesDB.updateRow({
        ...profiles, rowId: staffId, transactionId,
        data: closed ? { suspendedAt: at, suspendedById: actor.id, suspendedReason: reason ?? null } : { suspendedAt: null, suspendedById: null, suspendedReason: null },
      });
      await recordEvent({
        type: closed ? "account-suspended" : "account-reactivated", outcome: "ok", actorId: actor.id, actorRole: actor.role, subjectId: staffId,
        targetType: STAFF_CHANGE_TARGET, targetId: staffId, detail: closed ? `Reason given: ${reason}` : null,
      }, request, transactionId);
    });
  } catch (err) {
    // The record could not be written: the sign-in account goes back to what it was, so the page and the account never disagree.
    await users.updateStatus({ userId: staffId, status: closed }).catch(() => {});
    throw err;
  }
  return { closedAt: closed ? at : null };
}

/**
 * Give all open work of one person to another of the same role: the
 * unfinished jobs of a technician, or the cleaning areas of a cleaner.
 * Body: { toId }.
 *
 * A job moves exactly as when the administrator assigns it by hand
 * (assignTechnician): with its history line, the notifications and a void
 * visit code. A job whose kind of fault the other technician does not
 * repair stays where it is, and the answer says how many stayed. The areas
 * of a cleaner move in one transaction. One entry in the security event
 * log says how many moved.
 */
export async function reassignWork(actor: Actor, fromId: string, body: unknown, request?: Request): Promise<{ moved: number; stayed: number }> {
  requireAdmin(actor);
  const parsed = reassignSchema.safeParse(body);
  if (!parsed.success) throw new HttpError(400, firstError(parsed));
  const { toId } = parsed.data;
  const from = await staffTarget(fromId);
  const to = await staffTarget(toId).catch(() => null);
  const problem = reassignProblem(actor, { id: fromId, role: from.role }, to ? { id: toId, role: to.role, onLeaveAt: (to.row.onLeaveAt as string | null) ?? null, closedAt: (to.row.suspendedAt as string | null) ?? null } : null);
  if (problem) throw new HttpError(problem === CLOSED_ACCOUNT_MESSAGE || problem === ON_LEAVE_MESSAGE ? 409 : 400, problem);
  if (!to) throw new HttpError(400, "Choose a person from the list.");
  await underLimit(actor, request);

  // One at a time for one person, so two presses never move the same work twice.
  return oneAtATime("staff-reassign", fromId, async () => {
    const log = (moved: number, stayed: number, transactionId?: string) =>
      recordEvent({ type: "work-reassigned", outcome: "ok", actorId: actor.id, actorRole: actor.role, subjectId: fromId, targetType: STAFF_CHANGE_TARGET, targetId: fromId, detail: reassignDetail(from.role === "cleaner" ? "cleaner" : "technician", moved, stayed) }, request, transactionId);

    if (from.role === "technician") {
      const { move, stay } = splitByTrade(await openJobsOf(fromId), parseTrades(to.row.trades as string | null));
      let moved = 0;
      try {
        for (const job of move) {
          await assignTechnician(actor, job.id, toId);
          moved++;
        }
      } finally {
        // Also when a job in the middle failed: the log says how many really moved.
        if (moved > 0 || stay.length > 0) await log(moved, stay.length).catch(() => {});
      }
      return { moved, stayed: stay.length };
    }

    const areas = (await areasByCleaner()).get(fromId) ?? [];
    if (areas.length === 0) return { moved: 0, stayed: 0 };
    const at = new Date().toISOString();
    await inTransaction(async (transactionId) => {
      for (const areaId of areas) await adminServices().tablesDB.updateRow({ ...areaTable, rowId: areaId, transactionId, data: { cleanerId: toId, updatedAt: at } });
      await log(areas.length, 0, transactionId);
      await notify(transactionId, toId, areasNotice(areas.length), at);
    });
    return { moved: areas.length, stayed: 0 };
  });
}
