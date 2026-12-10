/**
 * Fines and appeals on the server (lib/fines.ts). Server only.
 *
 * An administrator gives a fine, marks it as paid or not paid, cancels it
 * with a reason and decides an appeal. A student reads their own fines and
 * appeals once. Who the caller is, who the student is, where they live and
 * whether an incident names them come from the server's own records. A fine
 * of somebody else is "not found" for a student.
 *
 * A fine is never deleted. Each change, its line in the security event log
 * and the notification are one transaction.
 */
import { ID, Query } from "node-appwrite";
import { adminServices } from "../appwrite/server";
import { DATABASE_ID, TABLES } from "../appwrite/config";
import type { Actor } from "../access";
import {
  APPEAL_DECISIONS, FINE_CHANGES_PER_HOUR, FINE_WINDOW_MS, afterDecision, appealProblem, appealUntil, appealWaits, appealedDetail, canAppeal, canGiveFines, decidedAppealDetail, decisionProblem,
  fineActionSchema, fineInputSchema, fineLimitProblem, givenDetail, markProblem, markedDetail, mayUseFineAction, stateOf,
  type AppealDecision, type FineFacts, type MyFine, type OfficeFine, type OfficeFines,
} from "../fines";
import { firstError } from "../maintenance";
import { allResidences, residenceFor } from "./accommodation";
import { allRows } from "./dormitory-people";
import { recordEvent } from "./events";
import { HttpError } from "./http";
import { oneAtATime } from "./limiter";
import { currentNames } from "./names";
import { administratorIds, notify } from "./notifications";
import { inTransaction } from "./transaction";
import { dormitoryNames } from "./wardens";

const table = { databaseId: DATABASE_ID, tableId: TABLES.fines };
const eventTable = { databaseId: DATABASE_ID, tableId: TABLES.securityEvents };
const NOT_FOUND = "Fine not found.";
const NO_PERMISSION = "You do not have permission to do this.";
const STUDENT_PAGE = "/student/payments";
const ADMIN_PAGE = "/admin/payments";
const isId = (value: string) => /^[A-Za-z0-9._-]{1,36}$/.test(value);

type Stored = FineFacts & {
  id: string; studentId: string; dormitoryId: string | null; amountBeforeCents: number | null; rule: string; reason: string; incidentId: string | null;
  cancelReason: string | null; appealText: string | null; appealReason: string | null;
};
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const toStored = (row: any): Stored => ({
  id: row.$id, studentId: row.studentId, dormitoryId: row.dormitoryId ?? null, amountCents: row.amountCents, amountBeforeCents: row.amountBeforeCents ?? null, rule: row.rule, reason: row.reason,
  incidentId: row.incidentId ?? null, createdAt: row.createdAt, paidAt: row.paidAt ?? null, cancelledAt: row.cancelledAt ?? null, cancelReason: row.cancelReason ?? null,
  appealText: row.appealText ?? null, appealedAt: row.appealedAt ?? null,
  appealDecision: (APPEAL_DECISIONS as readonly string[]).includes(row.appealDecision) ? (row.appealDecision as AppealDecision) : null, appealReason: row.appealReason ?? null,
});
/** What a student gets of their own fine: no account IDs, and not which administrator did what. */
const forStudent = (fine: Stored, now: Date = new Date()): MyFine => ({
  id: fine.id, amountCents: fine.amountCents, amountBeforeCents: fine.amountBeforeCents, rule: fine.rule, reason: fine.reason, createdAt: fine.createdAt, state: stateOf(fine),
  paidAt: fine.paidAt, cancelledAt: fine.cancelledAt, cancelReason: fine.cancelReason, appealText: fine.appealText, appealedAt: fine.appealedAt, appealDecision: fine.appealDecision,
  appealReason: fine.appealReason, appealUntil: appealUntil(fine), canAppeal: appealProblem(fine, now) === null,
});

/** Refuse a change of an administrator beyond the hourly limit. */
async function checkLimit(actor: Actor, request?: Request): Promise<void> {
  const since = new Date(Date.now() - FINE_WINDOW_MS).toISOString();
  const { total } = await adminServices().tablesDB.listRows({
    ...eventTable, queries: [Query.equal("type", ["fine-given", "fine-changed", "fine-appeal-decided"]), Query.equal("actorId", actor.id), Query.greaterThan("createdAt", since), Query.limit(1)],
  });
  const over = fineLimitProblem(total);
  if (over) {
    await recordEvent({ type: "rate-limited", outcome: "refused", actorId: actor.id, actorRole: actor.role, targetType: "fine", detail: `Hourly limit of ${FINE_CHANGES_PER_HOUR} fines, marks and decisions reached.` }, request);
    throw new HttpError(429, over);
  }
}

/** Give a fine. Administrators only. Body: { studentId, amountCents, rule, reason, incidentId? }. */
export async function giveFine(actor: Actor, body: unknown, request?: Request): Promise<{ id: string }> {
  if (!canGiveFines(actor)) throw new HttpError(403, NO_PERMISSION);
  const parsed = fineInputSchema.safeParse(body);
  if (!parsed.success) throw new HttpError(400, firstError(parsed));
  const input = parsed.data;
  if (!isId(input.studentId)) throw new HttpError(400, "Choose a student.");
  return oneAtATime("fine", actor.id, async () => {
    await checkLimit(actor, request);
    const { tablesDB } = adminServices();
    // The student must be a student the server knows.
    const profile = await tablesDB.getRow({ databaseId: DATABASE_ID, tableId: TABLES.users, rowId: input.studentId }).catch(() => null);
    if (!profile || profile.role !== "student") throw new HttpError(400, "Choose a student.");
    if (input.incidentId) {
      // An incident is linked only when it names this student.
      const incident = isId(input.incidentId) ? await tablesDB.getRow({ databaseId: DATABASE_ID, tableId: TABLES.incidents, rowId: input.incidentId }).catch(() => null) : null;
      const named = String(incident?.studentIds ?? "").split(",").map((id) => id.trim());
      if (!incident || !named.includes(input.studentId)) throw new HttpError(400, "That incident does not name this student.");
    }
    const residence = await residenceFor(input.studentId);
    const id = ID.unique();
    const at = new Date().toISOString();
    await inTransaction(async (transactionId) => {
      await tablesDB.createRow({
        ...table, rowId: id, transactionId, permissions: [],
        data: {
          studentId: input.studentId, dormitoryId: residence?.dormitoryId ?? null, amountCents: input.amountCents, rule: input.rule, reason: input.reason, incidentId: input.incidentId || null,
          createdById: actor.id, createdAt: at,
        },
      });
      await recordEvent({ type: "fine-given", outcome: "ok", actorId: actor.id, actorRole: actor.role, subjectId: input.studentId, targetType: "fine", targetId: id, detail: givenDetail(input.amountCents) }, request, transactionId);
      await notify(transactionId, input.studentId, { type: "fine-given", title: "You have been given a fine", body: "Open Payments to read why. You can appeal within 14 days.", link: STUDENT_PAGE }, at);
    });
    return { id };
  });
}

/** The student's own fines, the newest first. Students only. */
export async function myFines(actor: Actor): Promise<{ fines: MyFine[]; openCents: number }> {
  if (!canAppeal(actor)) throw new HttpError(403, NO_PERMISSION);
  const { rows } = await adminServices().tablesDB.listRows({ ...table, queries: [Query.equal("studentId", actor.id), Query.orderDesc("createdAt"), Query.limit(50)] });
  // The filter is applied again here: a student never gets a fine of somebody else.
  const fines = rows.map(toStored).filter((f) => f.studentId === actor.id).map((f) => forStudent(f));
  return { fines, openCents: fines.filter((f) => f.state === "open").reduce((sum, f) => sum + f.amountCents, 0) };
}

/** Every fine for the administrator, the ones with a waiting appeal first, and the students who can be fined. */
export async function officeFines(actor: Actor): Promise<OfficeFines> {
  if (!canGiveFines(actor)) throw new HttpError(403, NO_PERMISSION);
  const { tablesDB } = adminServices();
  const [{ rows }, names, dormitories, residences, students] = await Promise.all([
    tablesDB.listRows({ ...table, queries: [Query.orderDesc("createdAt"), Query.limit(200)] }),
    currentNames(),
    dormitoryNames(),
    allResidences(),
    allRows(TABLES.users, [Query.equal("role", "student"), Query.isNull("anonymisedAt")]),
  ]);
  const fines: OfficeFine[] = rows.map(toStored).map((f) => ({
    ...forStudent(f), studentName: names.get(f.studentId) ?? null, dormitory: f.dormitoryId ? dormitories.get(f.dormitoryId) ?? "" : "", appealWaits: appealWaits(f), incident: !!f.incidentId,
  }));
  fines.sort((a, b) => Number(b.appealWaits) - Number(a.appealWaits));
  return {
    fines,
    // Students who live in a dormitory today, by name, for the form.
    students: students.filter((s) => residences.has(s.$id)).map((s) => ({ id: s.$id as string, name: String(s.name ?? ""), dormitory: residences.get(s.$id)?.dormitoryName ?? "" }))
      .sort((a, b) => a.name.localeCompare(b.name)),
  };
}

/**
 * Do one thing with one fine. A student "appeal"s once (body: { action,
 * text }). An administrator decides the appeal ("keep", "lower" with a new
 * amount, "cancel-appeal"; always with a reason), marks the fine "paid" or
 * "unpaid", or "cancel"s it with a reason.
 */
export async function actOnFine(actor: Actor, fineId: string, body: unknown, request?: Request): Promise<MyFine> {
  if (!canAppeal(actor) && !canGiveFines(actor)) throw new HttpError(403, NO_PERMISSION);
  if (!isId(fineId)) throw new HttpError(404, NOT_FOUND);
  const parsed = fineActionSchema.safeParse(body);
  if (!parsed.success) throw new HttpError(400, firstError(parsed));
  const act = parsed.data;
  if (!mayUseFineAction(actor, act.action)) throw new HttpError(403, NO_PERMISSION);

  return oneAtATime("fine-change", fineId, async () => {
    const { tablesDB } = adminServices();
    const row = await tablesDB.getRow({ ...table, rowId: fineId }).catch((err) => {
      if ((err as { code?: number })?.code === 404) return null;
      throw err;
    });
    if (!row) throw new HttpError(404, NOT_FOUND);
    const fine = toStored(row);
    const at = new Date().toISOString();
    const base = { actorId: actor.id, actorRole: actor.role, subjectId: fine.studentId, targetType: "fine", targetId: fine.id, outcome: "ok" as const };
    let data: Record<string, unknown>;

    if (act.action === "appeal") {
      // Only the student of the fine appeals. A fine of somebody else is "not found".
      if (fine.studentId !== actor.id) throw new HttpError(404, NOT_FOUND);
      const problem = appealProblem(fine);
      if (problem) throw new HttpError(409, problem);
      data = { appealText: act.text, appealedAt: at };
      const admins = await administratorIds().catch(() => []);
      await inTransaction(async (transactionId) => {
        await tablesDB.updateRow({ ...table, rowId: fine.id, transactionId, data });
        await recordEvent({ ...base, type: "fine-appealed", detail: appealedDetail }, request, transactionId);
        for (const adminId of admins) await notify(transactionId, adminId, { type: "fine-appealed", title: "A student appeals against a fine", body: "Open Payments to decide the appeal.", link: ADMIN_PAGE }, at);
      });
      return forStudent({ ...fine, appealText: act.text, appealedAt: at });
    }

    await checkLimit(actor, request);
    if (act.action === "keep" || act.action === "lower" || act.action === "cancel-appeal") {
      const problem = decisionProblem(fine, act.action, act.action === "lower" ? act.amountCents : undefined);
      if (problem) throw new HttpError(409, problem);
      const decision = afterDecision(act.action);
      data = { appealDecision: decision, appealDecidedAt: at, appealDecidedById: actor.id, appealReason: act.reason };
      if (act.action === "lower") Object.assign(data, { amountBeforeCents: fine.amountCents, amountCents: act.amountCents });
      if (act.action === "cancel-appeal") Object.assign(data, { cancelledAt: at, cancelledById: actor.id, cancelReason: act.reason.slice(0, 200) });
      await inTransaction(async (transactionId) => {
        await tablesDB.updateRow({ ...table, rowId: fine.id, transactionId, data });
        await recordEvent({ ...base, type: "fine-appeal-decided", detail: decidedAppealDetail(decision) }, request, transactionId);
        await notify(transactionId, fine.studentId, { type: "fine-appeal-decided", title: "Your appeal against a fine is decided", body: "Open Payments to read the decision and the reason.", link: STUDENT_PAGE }, at);
      });
      return forStudent({ ...fine, ...(data as Partial<Stored>) });
    }

    const problem = markProblem(fine, act.action);
    if (problem) throw new HttpError(409, problem);
    data = act.action === "paid" ? { paidAt: at, paidById: actor.id } : act.action === "unpaid" ? { paidAt: null, paidById: null } : { cancelledAt: at, cancelledById: actor.id, cancelReason: act.reason };
    await inTransaction(async (transactionId) => {
      await tablesDB.updateRow({ ...table, rowId: fine.id, transactionId, data });
      await recordEvent({ ...base, type: "fine-changed", detail: markedDetail(act.action) }, request, transactionId);
      if (act.action === "cancel") await notify(transactionId, fine.studentId, { type: "fine-cancelled", title: "A fine of yours is cancelled", body: "Open Payments to read the reason.", link: STUDENT_PAGE }, at);
    });
    return forStudent({ ...fine, ...(data as Partial<Stored>) });
  });
}
