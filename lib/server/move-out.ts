/**
 * Moving out on the server (lib/move-out.ts): the student's request, their
 * own view of it, the office's list, and the decision. Server only.
 *
 * Who the caller is, and which stay the request is about, come from the
 * server's own records; the form gives only the day. A student gets only
 * their own request, without the ID of any account and without the name
 * of the administrator who decided. A request that is not there is "not
 * found".
 *
 * A request is never deleted and never edited. It is decided once. On
 * confirmation the stay, the request and their entries in the security
 * event log are written in one transaction; the account is suspended
 * right after it, the same way as on the Students page.
 */
import { ID, Query } from "node-appwrite";
import { adminServices } from "../appwrite/server";
import { DATABASE_ID, TABLES } from "../appwrite/config";
import type { Actor } from "../access";
import { today, type Day } from "../accommodation";
import { firstError } from "../maintenance";
import {
  MOVE_OUT_DECIDED_SHOWN, MOVE_OUT_DECISIONS_PER_HOUR, MOVE_OUT_DECISION_WINDOW_MS, MOVE_OUT_REQUESTS_PER_DAY, MOVE_OUT_STATUSES, MOVE_OUT_WINDOW_MS, askLimitProblem, askProblem, askedDetail,
  canAskToMoveOut, canConfirmOn, canDecideMoveOut, decidedDetail, decisionLimitProblem, decisionProblem, lastDayAfter, moveOutDateProblem, moveOutDecisionSchema, moveOutInputSchema, sortForOffice,
  suspensionReason, type MoveOutBoard, type MoveOutDecided, type MoveOutStatus, type MyMoveOut, type MyMoveOutState,
} from "../move-out";
import { placeLabel } from "../requests";
import { residenceFor } from "./accommodation";
import { recordEvent } from "./events";
import { HttpError } from "./http";
import { oneAtATime } from "./limiter";
import { currentNames } from "./names";
import { administratorIds, notify } from "./notifications";
import { setSuspended } from "./students";
import { inTransaction } from "./transaction";

const table = { databaseId: DATABASE_ID, tableId: TABLES.moveOuts };
const allocationTable = { databaseId: DATABASE_ID, tableId: TABLES.allocations };
const profileTable = { databaseId: DATABASE_ID, tableId: TABLES.users };
const eventTable = { databaseId: DATABASE_ID, tableId: TABLES.securityEvents };
const NOT_FOUND = "Request not found.";
const NO_PERMISSION = "You do not have permission to do this.";
/** Where a notification about a request leads. */
const STUDENT_PAGE = "/student/profile";
const ADMIN_PAGE = "/admin/requests";
const isId = (value: string) => /^[A-Za-z0-9._-]{1,36}$/.test(value);

type Stored = MyMoveOut & { studentId: string; allocationId: string; decidedById: string | null };

// eslint-disable-next-line @typescript-eslint/no-explicit-any
const toStored = (row: any): Stored => ({
  id: row.$id, studentId: row.studentId, allocationId: row.allocationId, place: row.place ?? "", moveOutDate: row.moveOutDate,
  // A status the list does not know is shown as waiting: nothing is then offered that the server would not check again.
  status: ((MOVE_OUT_STATUSES as readonly string[]).includes(row.status) ? row.status : "waiting") as MoveOutStatus,
  createdAt: row.createdAt, decidedAt: row.decidedAt ?? null, decidedById: row.decidedById ?? null, reason: row.reason ?? null,
});

/** What the student gets: the request and its answer, and nothing about anybody's account. */
const forStudent = (r: Stored): MyMoveOut => ({
  id: r.id, moveOutDate: r.moveOutDate, place: r.place, status: r.status, createdAt: r.createdAt, decidedAt: r.decidedAt, reason: r.reason,
});

/** The stay a student lives under today, with its days, or null. Read from the allocations; never from a request. */
async function currentStayOf(studentId: string): Promise<{ allocationId: string; dormitoryId: string; place: string; startDate: Day; endDate: Day | null } | null> {
  const residence = await residenceFor(studentId);
  if (!residence) return null;
  const row = await adminServices().tablesDB.getRow({ ...allocationTable, rowId: residence.allocationId }).catch(() => null);
  if (!row || row.residentId !== studentId) return null;
  return { allocationId: residence.allocationId, dormitoryId: residence.dormitoryId, place: placeLabel(residence.dormitoryName, residence.roomNumber), startDate: row.startDate, endDate: row.endDate ?? null };
}

const countOf = async (queries: string[]): Promise<number> => (await adminServices().tablesDB.listRows({ ...table, queries: [...queries, Query.limit(1)] })).total;

/** "I am moving out". Students only. Body: { date }. */
export async function askToMoveOut(actor: Actor, body: unknown, request?: Request): Promise<{ id: string }> {
  if (!canAskToMoveOut(actor)) throw new HttpError(403, NO_PERMISSION);
  const parsed = moveOutInputSchema.safeParse(body);
  if (!parsed.success) throw new HttpError(400, firstError(parsed));
  const date = parsed.data.date;

  // Counting, checking and writing happen one after the other for one student, so two requests sent together cannot both pass.
  return oneAtATime("move-out", actor.id, async () => {
    const now = new Date();
    const over = askLimitProblem(await countOf([Query.equal("studentId", actor.id), Query.greaterThan("createdAt", new Date(now.getTime() - MOVE_OUT_WINDOW_MS).toISOString())]));
    if (over) {
      await recordEvent({ type: "rate-limited", outcome: "refused", actorId: actor.id, actorRole: actor.role, targetType: "move-out", detail: `Daily limit of ${MOVE_OUT_REQUESTS_PER_DAY} requests to move out reached.` }, request);
      throw new HttpError(429, over);
    }
    const [stay, waiting, admins] = await Promise.all([
      currentStayOf(actor.id), countOf([Query.equal("studentId", actor.id), Query.equal("status", "waiting")]), administratorIds(),
    ]);
    const problem = askProblem({ hasStay: !!stay, waiting: waiting > 0 });
    if (problem || !stay) throw new HttpError(409, problem ?? NOT_FOUND);
    const wrongDay = moveOutDateProblem(date, stay);
    if (wrongDay) throw new HttpError(400, wrongDay);

    const id = ID.unique();
    const at = now.toISOString();
    await inTransaction(async (transactionId) => {
      await adminServices().tablesDB.createRow({
        ...table, rowId: id, transactionId, permissions: [],
        data: { studentId: actor.id, allocationId: stay.allocationId, dormitoryId: stay.dormitoryId, place: stay.place, moveOutDate: date, status: "waiting", createdAt: at },
      });
      await recordEvent({ type: "move-out-requested", outcome: "ok", actorId: actor.id, actorRole: actor.role, targetType: "move-out", targetId: id, detail: askedDetail(date) }, request, transactionId);
      // The office is told that something waits: the place and the day, never who.
      for (const adminId of admins) await notify(transactionId, adminId, { type: "move-out-new", title: "A student wants to move out", body: `${stay.place}: on ${date}.`, link: ADMIN_PAGE }, at);
    });
    return { id };
  });
}

/** What the student's own page shows: whether they have a room, until when the stay runs, and their newest request. Students only. */
export async function myMoveOut(actor: Actor): Promise<MyMoveOutState> {
  if (!canAskToMoveOut(actor)) throw new HttpError(403, NO_PERMISSION);
  const [stay, { rows }] = await Promise.all([
    currentStayOf(actor.id),
    adminServices().tablesDB.listRows({ ...table, queries: [Query.equal("studentId", actor.id), Query.orderDesc("createdAt"), Query.limit(1)] }),
  ]);
  // The filter is applied again here: what a student gets never depends on the query alone.
  const latest = rows.map(toStored).filter((r) => r.studentId === actor.id).map(forStudent)[0] ?? null;
  return { hasStay: !!stay, place: stay?.place ?? "", stayEnds: stay?.endDate ?? null, latest };
}

/** The office's list: what waits first, then the newest decisions. Administrators only. */
export async function moveOutBoard(actor: Actor): Promise<MoveOutBoard> {
  if (!canDecideMoveOut(actor)) throw new HttpError(403, NO_PERMISSION);
  const { tablesDB } = adminServices();
  const [waiting, decided, names] = await Promise.all([
    tablesDB.listRows({ ...table, queries: [Query.equal("status", "waiting"), Query.orderAsc("createdAt"), Query.limit(200)] }),
    tablesDB.listRows({ ...table, queries: [Query.equal("status", ["confirmed", "refused"]), Query.orderDesc("createdAt"), Query.limit(MOVE_OUT_DECIDED_SHOWN)] }),
    currentNames(),
  ]);
  const on = today();
  const stored = sortForOffice([...waiting.rows, ...decided.rows].map(toStored));
  return {
    // Names, never the ID of an account or an e-mail address.
    requests: stored.map((r) => ({
      ...forStudent(r), studentName: names.get(r.studentId) ?? null, decidedByName: r.decidedById ? names.get(r.decidedById) ?? null : null, canConfirm: canConfirmOn(r, on),
    })),
    waiting: stored.filter((r) => r.status === "waiting").length,
  };
}

/**
 * Decide a request, once. Administrators only. Body: { action: "confirm" }
 * or { action: "refuse", reason }.
 *
 * Confirming ends the stay on the day of moving out (the bed is free at
 * once) and suspends the account. Refusing changes nothing but the
 * request; the student reads the reason.
 */
export async function decideMoveOut(actor: Actor, requestId: string, body: unknown, request?: Request): Promise<MoveOutDecided> {
  if (!canDecideMoveOut(actor)) throw new HttpError(403, NO_PERMISSION);
  if (!isId(requestId)) throw new HttpError(404, NOT_FOUND);
  const parsed = moveOutDecisionSchema.safeParse(body);
  if (!parsed.success) throw new HttpError(400, firstError(parsed));
  const decision = parsed.data;

  // One decision at a time for one request, so two administrators cannot both decide it.
  return oneAtATime("move-out-decision", requestId, async () => {
    const { tablesDB } = adminServices();
    const row = await tablesDB.getRow({ ...table, rowId: requestId }).catch(() => null);
    if (!row) throw new HttpError(404, NOT_FOUND);
    const stored = toStored(row);
    const on = today();
    const problem = decisionProblem(stored, decision.action, on);
    if (problem) throw new HttpError(409, problem);

    const since = new Date(Date.now() - MOVE_OUT_DECISION_WINDOW_MS).toISOString();
    const { total } = await tablesDB.listRows({
      ...eventTable, queries: [Query.equal("type", "move-out-decided"), Query.equal("actorId", actor.id), Query.greaterThan("createdAt", since), Query.limit(1)],
    });
    const over = decisionLimitProblem(total);
    if (over) {
      await recordEvent({ type: "rate-limited", outcome: "refused", actorId: actor.id, actorRole: actor.role, targetType: "move-out", detail: `Hourly limit of ${MOVE_OUT_DECISIONS_PER_HOUR} decisions reached.` }, request);
      throw new HttpError(429, over);
    }

    const at = new Date().toISOString();
    const event = {
      type: "move-out-decided" as const, outcome: "ok" as const, actorId: actor.id, actorRole: actor.role, subjectId: stored.studentId,
      targetType: "move-out", targetId: stored.id, detail: decidedDetail(decision.action, stored.moveOutDate),
    };

    if (decision.action === "refuse") {
      await inTransaction(async (transactionId) => {
        await tablesDB.updateRow({ ...table, rowId: stored.id, transactionId, data: { status: "refused", decidedAt: at, decidedById: actor.id, reason: decision.reason } });
        await recordEvent(event, request, transactionId);
        // The student is told that an answer came; the reason is read on their own page.
        await notify(transactionId, stored.studentId, { type: "move-out-refused", title: "Your request to move out was refused", body: "Open My profile to read the reason.", link: STUDENT_PAGE }, at);
      });
      return { status: "refused", suspended: false };
    }

    // The stay the student lives under today, from the server's records: the one the request was made for, or another one
    // when the office moved the student to another room in the meantime. A student who has no stay today has nothing to end.
    const stay = await currentStayOf(stored.studentId);
    const lastDay = stay ? lastDayAfter(stored.moveOutDate, stay.endDate, stay.startDate) : null;
    await inTransaction(async (transactionId) => {
      if (stay && lastDay) {
        // Status "ended" frees the bed at once, also when the day of moving out is today.
        await tablesDB.updateRow({ ...allocationTable, rowId: stay.allocationId, transactionId, data: { endDate: lastDay, status: "ended", endedById: actor.id, updatedAt: at } });
        await recordEvent({
          type: "allocation-changed", outcome: "ok", actorId: actor.id, actorRole: actor.role, subjectId: stored.studentId,
          targetType: "allocation", targetId: stay.allocationId, detail: `Ended on ${lastDay} (moving out confirmed).`,
        }, request, transactionId);
      }
      await tablesDB.updateRow({ ...table, rowId: stored.id, transactionId, data: { status: "confirmed", decidedAt: at, decidedById: actor.id } });
      await recordEvent(event, request, transactionId);
    });

    // The account, the same way as on the Students page. An account that is already suspended keeps its own reason.
    let suspended = true;
    try {
      const profile = await tablesDB.getRow({ ...profileTable, rowId: stored.studentId });
      if (!profile.suspendedAt) await setSuspended(actor, stored.studentId, { suspended: true, reason: suspensionReason(stored.moveOutDate) }, request);
    } catch (err) {
      // The stay has ended all the same. The page tells the administrator to suspend the account by hand.
      console.error("The account could not be suspended after moving out:", (err as { type?: string })?.type ?? "failure");
      suspended = false;
    }
    return { status: "confirmed", suspended };
  });
}
