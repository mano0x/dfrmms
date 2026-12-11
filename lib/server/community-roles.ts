/**
 * Community roles on the server (lib/community-roles.ts). Server only.
 *
 * A student asks for a role; an administrator approves or refuses it and can
 * end it. Who the caller is comes from the session; a request of somebody
 * else is "not found" for a student. Nothing is deleted: a refusal and an
 * ending set a state and a reason. Each change, its line in the security
 * event log and the notifications are one transaction.
 */
import { ID, Query } from "node-appwrite";
import { adminServices } from "../appwrite/server";
import { DATABASE_ID, TABLES } from "../appwrite/config";
import type { Actor } from "../access";
import {
  COMMUNITY_ROLES, ROLE_ASK_WINDOW_MS, ROLE_STATUSES, askLimitProblem, askProblem, askedDetail, canAskRole, canDecideRoles, decidedDetail, decisionLimitProblem, decisionNotice,
  decisionProblem, publishesAtOnce, roleAskSchema, roleDecisionSchema, statusAfter,
  type CommunityRole, type MyCommunityRole, type OfficeCommunityRole, type RoleStatus,
} from "../community-roles";
import { firstError } from "../maintenance";
import { residenceFor } from "./accommodation";
import { recordEvent } from "./events";
import { HttpError } from "./http";
import { oneAtATime } from "./limiter";
import { currentNames } from "./names";
import { administratorIds, notify } from "./notifications";
import { inTransaction } from "./transaction";

const table = { databaseId: DATABASE_ID, tableId: TABLES.communityRoles };
const eventTable = { databaseId: DATABASE_ID, tableId: TABLES.securityEvents };
const NO_PERMISSION = "You do not have permission to do this.";
const NOT_FOUND = "Not found.";
const isId = (value: string) => /^[A-Za-z0-9._-]{1,36}$/.test(value);

type Stored = MyCommunityRole & { studentId: string };
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const toStored = (row: any): Stored => ({
  id: row.$id, studentId: row.studentId,
  // A value the system does not know gives nothing: it is shown as an ended request for a role that allows nothing.
  role: (COMMUNITY_ROLES as readonly string[]).includes(row.role) ? (row.role as CommunityRole) : "council-member",
  status: (COMMUNITY_ROLES as readonly string[]).includes(row.role) && (ROLE_STATUSES as readonly string[]).includes(row.status) ? (row.status as RoleStatus) : "ended",
  reason: row.reason ?? null, createdAt: row.createdAt, decidedAt: row.decidedAt ?? null, endedAt: row.endedAt ?? null,
});
/** A request without the account it belongs to. */
const view = (r: Stored): MyCommunityRole => ({ id: r.id, role: r.role, status: r.status, reason: r.reason, createdAt: r.createdAt, decidedAt: r.decidedAt, endedAt: r.endedAt });

/** The newest requests of one student. */
async function rolesOf(studentId: string): Promise<Stored[]> {
  const { rows } = await adminServices().tablesDB.listRows({ ...table, queries: [Query.equal("studentId", studentId), Query.orderDesc("createdAt"), Query.limit(50)] });
  return rows.map(toStored).filter((r) => r.studentId === studentId);
}

/** True when this student is an approved event organiser: their events are published at once (D7). Read from the table, never from a request. */
export async function isEventOrganiser(studentId: string): Promise<boolean> {
  return publishesAtOnce(await rolesOf(studentId));
}

/** The student's own requests and roles. Students only. */
export async function myCommunityRoles(actor: Actor): Promise<{ roles: MyCommunityRole[] }> {
  if (!canAskRole(actor)) throw new HttpError(403, NO_PERMISSION);
  return { roles: (await rolesOf(actor.id)).slice(0, 20).map(view) };
}

/** A student asks for a role. Body: { role }. */
export async function askCommunityRole(actor: Actor, body: unknown, request?: Request): Promise<{ id: string }> {
  if (!canAskRole(actor)) throw new HttpError(403, NO_PERMISSION);
  const parsed = roleAskSchema.safeParse(body);
  if (!parsed.success) throw new HttpError(400, firstError(parsed));
  const { role } = parsed.data;
  // Counting, checking and writing happen one after the other for one student, so two requests sent together cannot both pass.
  return oneAtATime("community-role", actor.id, async () => {
    const { tablesDB } = adminServices();
    const mine = await rolesOf(actor.id);
    const problem = askProblem(role, mine);
    if (problem) throw new HttpError(409, problem);
    const since = Date.now() - ROLE_ASK_WINDOW_MS;
    const over = askLimitProblem(mine.filter((r) => Date.parse(r.createdAt) > since).length);
    if (over) {
      await recordEvent({ type: "rate-limited", outcome: "refused", actorId: actor.id, actorRole: actor.role, targetType: "community-role", detail: "Limit of requests for a community role reached." }, request);
      throw new HttpError(429, over);
    }
    // The community is the dormitory: a student without a room in one has none to ask in.
    if (!(await residenceFor(actor.id))) throw new HttpError(409, "You need a room in a dormitory to ask for a community role.");
    const id = ID.unique();
    const at = new Date().toISOString();
    const admins = await administratorIds().catch(() => []);
    await inTransaction(async (transactionId) => {
      await tablesDB.createRow({ ...table, rowId: id, transactionId, permissions: [], data: { studentId: actor.id, role, status: "asked", createdAt: at } });
      await recordEvent({ type: "community-role-asked", outcome: "ok", actorId: actor.id, actorRole: actor.role, targetType: "community-role", targetId: id, detail: askedDetail(role) }, request, transactionId);
      for (const adminId of admins) await notify(transactionId, adminId, { type: "community-role-asked", title: "A student asks for a community role", body: "Open Student events to answer.", link: "/admin/student-events" }, at);
    });
    return { id };
  });
}

/** The administrator's list: the requests that wait first, then the roles that are held, then the newest others. */
export async function officeCommunityRoles(actor: Actor): Promise<{ roles: OfficeCommunityRole[] }> {
  if (!canDecideRoles(actor)) throw new HttpError(403, NO_PERMISSION);
  const { tablesDB } = adminServices();
  const [asked, held, rest, names] = await Promise.all([
    tablesDB.listRows({ ...table, queries: [Query.equal("status", "asked"), Query.orderAsc("createdAt"), Query.limit(200)] }),
    tablesDB.listRows({ ...table, queries: [Query.equal("status", "approved"), Query.orderDesc("createdAt"), Query.limit(200)] }),
    tablesDB.listRows({ ...table, queries: [Query.equal("status", ["refused", "ended"]), Query.orderDesc("createdAt"), Query.limit(30)] }),
    currentNames(),
  ]);
  return { roles: [...asked.rows, ...held.rows, ...rest.rows].map(toStored).map((r) => ({ ...view(r), student: names.get(r.studentId) ?? null })) };
}

/** Approve or refuse a request, or end a role. Administrators only. Body: { action, reason? }. */
export async function decideCommunityRole(actor: Actor, id: string, body: unknown, request?: Request): Promise<{ status: RoleStatus }> {
  if (!canDecideRoles(actor)) throw new HttpError(403, NO_PERMISSION);
  if (!isId(id)) throw new HttpError(404, NOT_FOUND);
  const parsed = roleDecisionSchema.safeParse(body);
  if (!parsed.success) throw new HttpError(400, firstError(parsed));
  const decision = parsed.data;
  return oneAtATime("community-role-decision", id, async () => {
    const { tablesDB } = adminServices();
    const row = await tablesDB.getRow({ ...table, rowId: id }).catch((err) => {
      if ((err as { code?: number })?.code === 404) return null;
      throw err;
    });
    if (!row) throw new HttpError(404, NOT_FOUND);
    const asked = toStored(row);
    const problem = decisionProblem(asked.status, decision.action);
    if (problem) throw new HttpError(409, problem);
    const since = new Date(Date.now() - 60 * 60 * 1000).toISOString();
    const { total } = await tablesDB.listRows({ ...eventTable, queries: [Query.equal("type", "community-role-decided"), Query.equal("actorId", actor.id), Query.greaterThan("createdAt", since), Query.limit(1)] });
    const over = decisionLimitProblem(total);
    if (over) throw new HttpError(429, over);
    const status = statusAfter(decision.action);
    const at = new Date().toISOString();
    const data = decision.action === "end"
      ? { status, reason: decision.reason, endedAt: at, endedById: actor.id }
      : { status, reason: decision.action === "refuse" ? decision.reason : null, decidedAt: at, decidedById: actor.id };
    await inTransaction(async (transactionId) => {
      await tablesDB.updateRow({ ...table, rowId: id, transactionId, data });
      await recordEvent({ type: "community-role-decided", outcome: "ok", actorId: actor.id, actorRole: actor.role, subjectId: asked.studentId, targetType: "community-role", targetId: id, detail: decidedDetail(asked.role, decision.action) }, request, transactionId);
      await notify(transactionId, asked.studentId, decisionNotice(asked.role, decision.action), at);
    });
    return { status };
  });
}
