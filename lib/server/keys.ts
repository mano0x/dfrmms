/**
 * Keys on the server (lib/keys.ts): the warden's board, a change of one
 * key, and the replacement fees. Server only.
 *
 * Who the caller is and which dormitory a warden runs come from the
 * server's own records. The student who gets a key is found from the
 * stays of that room; the page sends the ID of a stay, never the ID of an
 * account. A bed of another dormitory is "not found".
 *
 * The events of a key are only added. A change, its entry in the security
 * event log, the fee of a replacement and the notifications are written
 * in one transaction. A fee is never deleted: it is marked as paid or
 * cancelled with a reason, by an administrator.
 */
import { ID, Query } from "node-appwrite";
import { adminServices } from "../appwrite/server";
import { DATABASE_ID, TABLES } from "../appwrite/config";
import type { Actor } from "../access";
import {
  KEY_CHANGES_PER_HOUR, KEY_CHANGE_WINDOW_MS, KEY_EVENT_TYPES, KEY_FEE_MARKS_PER_HOUR, KEY_HISTORY_SHOWN, KEY_REPLACEMENT_FEE_CENTS, canMarkKeyFee, canRunKeys, canSeeKeyFees, feeMarkLimitProblem,
  handOverProblem, keyActionSchema, keyDetail, keyFeeActionSchema, keyFeeDetail, keyFeeProblem, keyFeeStateOf, keyLimitProblem, keyPlace, keyStateOf, keyStatesByBed, nextKeyEvent, openCentsOf, receiversOf,
  withStudentProblem,
  type KeyBoard, type KeyEvent, type KeyEventType, type KeyFees, type KeyFeeState, type KeyState, type MyKeyFee, type OfficeKeyFee,
} from "../keys";
import { firstError } from "../maintenance";
import { allRows, dormitoryPeople } from "./dormitory-people";
import { recordEvent } from "./events";
import { HttpError } from "./http";
import { oneAtATime } from "./limiter";
import { currentNames } from "./names";
import { administratorIds, notify } from "./notifications";
import { inTransaction } from "./transaction";
import { usableDormitory } from "./wardens";

const eventTable = { databaseId: DATABASE_ID, tableId: TABLES.keyEvents };
const feeTable = { databaseId: DATABASE_ID, tableId: TABLES.keyFees };
const logTable = { databaseId: DATABASE_ID, tableId: TABLES.securityEvents };
const NOT_FOUND = "Bed not found.";
const FEE_NOT_FOUND = "Fee not found.";
const NO_PERMISSION = "You do not have permission to do this.";
const isId = (value: string) => /^[A-Za-z0-9._-]{1,36}$/.test(value);
const NO_STATE: KeyState = { holderId: null, copy: 1, since: null };

type StoredEvent = KeyEvent & { id: string; roomId: string; dormitoryId: string };
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const toEvent = (row: any): StoredEvent => ({
  id: row.$id, bedId: row.bedId, roomId: row.roomId, dormitoryId: row.dormitoryId, type: row.type, studentId: row.studentId, copy: Number(row.copy) || 1, createdAt: row.createdAt,
});

/** Every key event of one dormitory. The filter is applied again: a warden never gets an event of another dormitory. */
const eventsOf = async (dormitoryId: string): Promise<StoredEvent[]> =>
  (await allRows(TABLES.keyEvents, [Query.equal("dormitoryId", dormitoryId)])).map(toEvent).filter((event) => event.dormitoryId === dormitoryId);

/** The warden's board: every room and bed of the warden's own dormitory, where each key is, and the newest events. Wardens only. */
export async function keyBoard(actor: Actor): Promise<KeyBoard> {
  if (!canRunKeys(actor) || !actor.dormitoryId) throw new HttpError(403, NO_PERMISSION);
  const dormitoryId = actor.dormitoryId;
  const [rooms, events, names, dormitory] = await Promise.all([dormitoryPeople(dormitoryId), eventsOf(dormitoryId), currentNames(), usableDormitory(dormitoryId)]);
  const states = keyStatesByBed(events);
  const holders = new Set([...states.values()].map((state) => state.holderId).filter(Boolean));
  const placeOfBed = new Map<string, string>();
  const board = rooms.map((room) => ({
    roomId: room.id, number: room.number,
    beds: room.beds.map((bed) => {
      placeOfBed.set(bed.id, keyPlace(room.number, bed.letter));
      const state = states.get(bed.id) ?? NO_STATE;
      return {
        // Names, never the ID of an account. A student is chosen by the ID of their stay.
        bedId: bed.id, letter: bed.letter, holderName: state.holderId ? names.get(state.holderId) ?? null : null, withStudent: !!state.holderId, since: state.since, copy: state.copy,
        receivers: state.holderId ? [] : receiversOf(bed.id, room.residents).filter((resident) => !holders.has(resident.residentId)).map((resident) => ({ allocationId: resident.allocationId, name: resident.name })),
      };
    }),
  })).filter((room) => room.beds.length > 0);
  const beds = board.flatMap((room) => room.beds);
  const recent = [...events].sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()).slice(0, KEY_HISTORY_SHOWN).map((event) => ({
    id: event.id, type: ((KEY_EVENT_TYPES as readonly string[]).includes(event.type) ? event.type : "handed-over") as KeyEventType,
    place: placeOfBed.get(event.bedId) ?? "", studentName: names.get(event.studentId) ?? null, copy: event.copy, at: event.createdAt,
  }));
  return {
    dormitory: dormitory?.name ?? "", feeCents: KEY_REPLACEMENT_FEE_CENTS, rooms: board,
    withStudents: beds.filter((bed) => bed.withStudent).length, atOffice: beds.filter((bed) => !bed.withStudent).length, recent,
  };
}

/**
 * Hand a key over, take it back, or give a replacement for a lost one.
 * Wardens only, and only for a bed of their own dormitory. Body:
 * { action: "hand-over", bedId, allocationId }, { action: "take-back", bedId }
 * or { action: "replace", bedId }. A replacement also makes the fee.
 */
export async function changeKey(actor: Actor, body: unknown, request?: Request): Promise<{ type: KeyEventType; copy: number; feeCents: number | null }> {
  if (!canRunKeys(actor) || !actor.dormitoryId) throw new HttpError(403, NO_PERMISSION);
  const dormitoryId = actor.dormitoryId;
  const parsed = keyActionSchema.safeParse(body);
  if (!parsed.success) throw new HttpError(400, firstError(parsed));
  const act = parsed.data;

  // One change at a time in one dormitory, so one key never gets two holders and one student never gets two keys.
  return oneAtATime("keys", dormitoryId, async () => {
    const { tablesDB } = adminServices();
    const [rooms, events, dormitory] = await Promise.all([dormitoryPeople(dormitoryId), eventsOf(dormitoryId), usableDormitory(dormitoryId)]);
    // The bed must be a bed in use of the warden's own dormitory; any other is "not found".
    const room = rooms.find((r) => r.beds.some((bed) => bed.id === act.bedId));
    const bed = room?.beds.find((b) => b.id === act.bedId);
    if (!room || !bed) throw new HttpError(404, NOT_FOUND);

    const states = keyStatesByBed(events);
    const state = keyStateOf(events.filter((event) => event.bedId === bed.id));
    let studentId: string;
    if (act.action === "hand-over") {
      const resident = room.residents.find((r) => r.allocationId === act.allocationId);
      const problem = handOverProblem(state, {
        livesInRoom: !!resident,
        mayReceive: !!resident && receiversOf(bed.id, room.residents).some((r) => r.allocationId === resident.allocationId),
        holdsAnotherKey: !!resident && [...states.values()].some((other) => other.holderId === resident.residentId),
      });
      if (problem || !resident) throw new HttpError(409, problem ?? NOT_FOUND);
      studentId = resident.residentId;
    } else {
      const problem = withStudentProblem(state, act.action);
      if (problem || !state.holderId) throw new HttpError(409, problem ?? NOT_FOUND);
      studentId = state.holderId;
    }

    const now = new Date();
    const { total } = await tablesDB.listRows({
      ...logTable, queries: [Query.equal("type", "key-changed"), Query.equal("actorId", actor.id), Query.greaterThan("createdAt", new Date(now.getTime() - KEY_CHANGE_WINDOW_MS).toISOString()), Query.limit(1)],
    });
    const over = keyLimitProblem(total);
    if (over) {
      await recordEvent({ type: "rate-limited", outcome: "refused", actorId: actor.id, actorRole: actor.role, targetType: "key", detail: `Hourly limit of ${KEY_CHANGES_PER_HOUR} key changes reached.` }, request);
      throw new HttpError(429, over);
    }

    const next = nextKeyEvent(state, act.action, studentId);
    const place = keyPlace(room.number, bed.letter);
    const at = now.toISOString();
    const eventId = ID.unique();
    const replaced = next.type === "replaced";
    const admins = replaced ? await administratorIds() : [];
    const amount = (KEY_REPLACEMENT_FEE_CENTS / 100).toFixed(2);
    await inTransaction(async (transactionId) => {
      await tablesDB.createRow({
        ...eventTable, rowId: eventId, transactionId, permissions: [],
        data: { bedId: bed.id, roomId: room.id, dormitoryId, type: next.type, studentId, copy: next.copy, byId: actor.id, createdAt: at },
      });
      await recordEvent({ type: "key-changed", outcome: "ok", actorId: actor.id, actorRole: actor.role, subjectId: studentId, targetType: "key", targetId: bed.id, detail: keyDetail(next.type, place, next.copy) }, request, transactionId);
      if (replaced) {
        await tablesDB.createRow({
          ...feeTable, rowId: ID.unique(), transactionId, permissions: [],
          data: { studentId, dormitoryId, place: `${dormitory?.name ?? ""} · ${place}`.replace(/^ · /, ""), keyEventId: eventId, amountCents: KEY_REPLACEMENT_FEE_CENTS, createdById: actor.id, createdAt: at },
        });
        await notify(transactionId, studentId, { type: "key-fee", title: "You have a key replacement fee", body: `${amount} EUR for the replaced key of ${place}. Open Payments.`, link: "/student/payments" }, at);
        // The office is told that a fee waits: the place, never who.
        for (const adminId of admins) await notify(transactionId, adminId, { type: "key-fee-new", title: "A key was replaced", body: `${place}: a fee of ${amount} EUR waits on the Payments page.`, link: "/admin/payments" }, at);
      }
    });
    return { type: next.type, copy: next.copy, feeCents: replaced ? KEY_REPLACEMENT_FEE_CENTS : null };
  });
}

/* ------------------------------------------------------------------ */
/* The replacement fees                                                */
/* ------------------------------------------------------------------ */

type StoredFee = MyKeyFee & { studentId: string };
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const toFee = (row: any): StoredFee => {
  const paidAt = row.paidAt ?? null;
  const cancelledAt = row.cancelledAt ?? null;
  return {
    id: row.$id, studentId: row.studentId, place: row.place ?? "", amountCents: Number(row.amountCents) || 0, createdAt: row.createdAt,
    state: keyFeeStateOf({ paidAt, cancelledAt }) as KeyFeeState, paidAt, cancelledAt, cancelReason: row.cancelReason ?? null,
  };
};
/** What a student gets: the fee, and nothing about anybody's account. */
const forStudent = (fee: StoredFee): MyKeyFee => ({
  id: fee.id, place: fee.place, amountCents: fee.amountCents, createdAt: fee.createdAt, state: fee.state, paidAt: fee.paidAt, cancelledAt: fee.cancelledAt, cancelReason: fee.cancelReason,
});

/**
 * The key replacement fees: a student gets their own, an administrator
 * gets all of them with the students' names. Nobody else gets any.
 */
export async function keyFees(actor: Actor): Promise<KeyFees<MyKeyFee> | KeyFees<OfficeKeyFee>> {
  if (!canSeeKeyFees(actor)) throw new HttpError(403, NO_PERMISSION);
  const { tablesDB } = adminServices();
  if (actor.role === "student") {
    const { rows } = await tablesDB.listRows({ ...feeTable, queries: [Query.equal("studentId", actor.id), Query.orderDesc("createdAt"), Query.limit(50)] });
    // The filter is applied again here: what a student gets never depends on the query alone.
    const fees = rows.map(toFee).filter((fee) => fee.studentId === actor.id).map(forStudent);
    return { fees, openCents: openCentsOf(fees) };
  }
  const [{ rows }, names] = await Promise.all([tablesDB.listRows({ ...feeTable, queries: [Query.orderDesc("createdAt"), Query.limit(200)] }), currentNames()]);
  const fees = rows.map(toFee).map((fee) => ({ ...forStudent(fee), studentName: names.get(fee.studentId) ?? null }));
  return { fees, openCents: openCentsOf(fees) };
}

/** Mark one fee as paid, or cancel it with a reason. Administrators only. A fee is decided once. Body: { action: "paid" } or { action: "cancel", reason }. */
export async function markKeyFee(actor: Actor, feeId: string, body: unknown, request?: Request): Promise<{ state: KeyFeeState }> {
  if (!canMarkKeyFee(actor)) throw new HttpError(403, NO_PERMISSION);
  if (!isId(feeId)) throw new HttpError(404, FEE_NOT_FOUND);
  const parsed = keyFeeActionSchema.safeParse(body);
  if (!parsed.success) throw new HttpError(400, firstError(parsed));
  const act = parsed.data;

  return oneAtATime("key-fee", feeId, async () => {
    const { tablesDB } = adminServices();
    const row = await tablesDB.getRow({ ...feeTable, rowId: feeId }).catch(() => null);
    if (!row) throw new HttpError(404, FEE_NOT_FOUND);
    const fee = toFee(row);
    const problem = keyFeeProblem(fee);
    if (problem) throw new HttpError(409, problem);

    const now = new Date();
    const { total } = await tablesDB.listRows({
      ...logTable, queries: [Query.equal("type", "key-fee-marked"), Query.equal("actorId", actor.id), Query.greaterThan("createdAt", new Date(now.getTime() - KEY_CHANGE_WINDOW_MS).toISOString()), Query.limit(1)],
    });
    const over = feeMarkLimitProblem(total);
    if (over) {
      await recordEvent({ type: "rate-limited", outcome: "refused", actorId: actor.id, actorRole: actor.role, targetType: "key-fee", detail: `Hourly limit of ${KEY_FEE_MARKS_PER_HOUR} marks of key fees reached.` }, request);
      throw new HttpError(429, over);
    }

    const at = now.toISOString();
    const paid = act.action === "paid";
    await inTransaction(async (transactionId) => {
      await tablesDB.updateRow({ ...feeTable, rowId: fee.id, transactionId, data: paid ? { paidAt: at, paidById: actor.id } : { cancelledAt: at, cancelledById: actor.id, cancelReason: act.reason } });
      await recordEvent({ type: "key-fee-marked", outcome: "ok", actorId: actor.id, actorRole: actor.role, subjectId: fee.studentId, targetType: "key-fee", targetId: fee.id, detail: keyFeeDetail(act.action, fee.amountCents) }, request, transactionId);
      await notify(transactionId, fee.studentId, paid
        ? { type: "key-fee-paid", title: "Your key replacement fee is marked as paid", body: "Open Payments to see it.", link: "/student/payments" }
        : { type: "key-fee-cancelled", title: "Your key replacement fee was cancelled", body: "Open Payments to read the reason.", link: "/student/payments" }, at);
    });
    return { state: paid ? "paid" : "cancelled" };
  });
}
