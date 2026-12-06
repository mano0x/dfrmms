/**
 * Payments on the server (lib/payments.ts): the rent charges of a month,
 * creating them, marking one as paid, and a student's own charges.
 * Server only.
 *
 * Tracking only: no money moves through this system. Who the caller is
 * comes from the session. An administrator sees and marks every charge; a
 * student gets their own charges and nothing of anybody else.
 *
 * A charge is named by its student and its month, so the database holds at
 * most one for each. A charge is never deleted: one that should not exist
 * is cancelled, with a reason, and can be restored. Every mark, every
 * corrected amount, every cancellation and every rent that is set is
 * written to the security event log in the same transaction.
 *
 * The rent of a room type is the one an administrator set on the Payments
 * page; until then it is the default amount of the settings file.
 */
import { createHash } from "node:crypto";
import { Query } from "node-appwrite";
import { adminServices } from "../appwrite/server";
import { DATABASE_ID, TABLES } from "../appwrite/config";
import type { Actor } from "../access";
import { today as todayOn } from "../accommodation";
import { firstError } from "../maintenance";
import {
  CHARGE_RUNS_PER_HOUR, MARKS_PER_HOUR, MY_MONTHS_SHOWN, PAYMENT_WINDOW_MS, PRICE_CHANGES_PER_HOUR, canManagePayments, canSeeOwnRent, changeDetail, chargeRunDetail,
  chargeRunLimitProblem, chargeState, chargedStays, daysOverdue, dueDayOf, isMonth, markDetail, markInputSchema, markLimitProblem, markProblem, monthInputSchema, monthOf,
  monthProblem, monthsOffered, priceDetail, priceLimitProblem, rentFor, rentInputSchema, rentSource, totalsOf, type ChargeFacts, type Month, type MyRent, type PaymentsBoard,
  type Stay,
} from "../payments";
import { recordEvent } from "./events";
import { HttpError } from "./http";
import { oneAtATime } from "./limiter";
import { currentNames } from "./names";
import { inTransaction } from "./transaction";

const table = (tableId: string) => ({ databaseId: DATABASE_ID, tableId });
const chargeTable = table(TABLES.rentCharges);
const eventTable = table(TABLES.securityEvents);
const CHARGE_NOT_FOUND = "Charge not found.";
const TYPE_NOT_FOUND = "Room type not found.";
/** The log entries that count towards the hourly limit of changes to rents and charges. */
const CHANGE_EVENTS = ["rent-price-set", "rent-charge-changed"];
const isId = (value: string) => /^[A-Za-z0-9._-]{1,36}$/.test(value);

/** The ID of the charge of one student for one month: always the same, so the database refuses a second charge for them. */
export const chargeRowId = (residentId: string, month: Month): string => `rc-${createHash("sha256").update(`${residentId}:${month}`).digest("hex").slice(0, 32)}`;

type StoredCharge = ChargeFacts & {
  id: string; residentId: string; roomLabel: string; roomTypeName: string; cancelledAt: string | null;
  amountBeforeCents: number | null; amountReason: string | null; cancelReason: string | null;
};
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const toCharge = (row: any): StoredCharge => ({
  id: row.$id, residentId: row.residentId, month: row.month, amountCents: row.amountCents, dueDate: row.dueDate, paidAt: row.paidAt ?? null,
  roomLabel: row.roomLabel ?? "", roomTypeName: row.roomTypeName ?? "", cancelledAt: row.cancelledAt ?? null,
  amountBeforeCents: typeof row.amountBeforeCents === "number" ? row.amountBeforeCents : null, amountReason: row.amountChangedAt ? row.amountReason ?? null : null,
  // The row keeps the reason of its last cancellation after it is restored; it is shown only while the charge is cancelled.
  cancelReason: row.cancelledAt ? row.cancelReason ?? null : null,
});

function requireAdmin(actor: Actor) {
  if (!canManagePayments(actor)) throw new HttpError(403, "You do not have permission to do this.");
}

/** Every row of a table that matches, read page by page. */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
async function allRows(tableId: string, queries: string[] = []): Promise<any[]> {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const rows: any[] = [];
  for (let cursor: string | null = null; ; ) {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const page: { rows: any[] } = await adminServices().tablesDB.listRows({ ...table(tableId), queries: [...queries, Query.limit(100), ...(cursor ? [Query.cursorAfter(cursor)] : [])] });
    rows.push(...page.rows);
    if (page.rows.length < 100) return rows;
    cursor = page.rows[page.rows.length - 1].$id;
  }
}

/** The stays, and where each room is and of which type: what decides who is charged and how much. */
async function staysAndRooms() {
  const [allocations, rooms, types, dormitories] = await Promise.all([allRows(TABLES.allocations), allRows(TABLES.rooms), allRows(TABLES.roomTypes), allRows(TABLES.dormitories)]);
  const stays: Stay[] = allocations.map((row) => ({
    residentId: row.residentId, roomId: row.roomId, dormitoryId: row.dormitoryId, status: row.status, startDate: row.startDate, endDate: row.endDate ?? null,
    rentOverrideCents: row.rentOverrideCents ?? null,
  }));
  const dormitoryName = new Map(dormitories.map((row) => [row.$id, String(row.name)]));
  const typeName = new Map(types.map((row) => [row.$id, String(row.name)]));
  // The rent an administrator set for each room type; null where nobody has.
  const typeRent = new Map<string, number | null>(types.map((row) => [row.$id, typeof row.rentCents === "number" ? row.rentCents : null]));
  const room = new Map(rooms.map((row) => [row.$id, { roomTypeId: String(row.roomTypeId ?? ""), label: `${dormitoryName.get(row.dormitoryId) ?? ""} · ${row.number ?? ""}` }]));
  /** The rent of one stay: agreed for the stay, or set for the room type, or the default amount of the settings file. */
  const rentOf = (stay: Stay): number | null => {
    const roomTypeId = room.get(stay.roomId)?.roomTypeId;
    return rentFor(roomTypeId, stay.rentOverrideCents, roomTypeId ? typeRent.get(roomTypeId) : null);
  };
  return { stays, room, typeName, typeRent, rentOf, types: types.filter((row) => row.active !== false).map((row) => ({ id: row.$id as string, name: String(row.name) })) };
}

/** The administrator's page for one month. Query: { month? }; the present month when it is left out. */
export async function paymentsBoard(actor: Actor, query: { month?: string | null }, now: Date = new Date()): Promise<PaymentsBoard> {
  requireAdmin(actor);
  const month = query.month ?? monthOf(now);
  if (!isMonth(month)) throw new HttpError(400, "Choose a month.");
  const offered = monthProblem(month, now);
  if (offered) throw new HttpError(400, offered);

  const [rows, reference, names] = await Promise.all([allRows(TABLES.rentCharges, [Query.equal("month", month)]), staysAndRooms(), currentNames()]);
  const today = todayOn(now);
  const charges = rows.map(toCharge);
  const charged = new Set(charges.map((charge) => charge.residentId));
  const missing = chargedStays(reference.stays, month).filter((stay) => !charged.has(stay.residentId));
  return {
    month,
    months: monthsOffered(now),
    today,
    dueDate: dueDayOf(month),
    totals: totalsOf(charges, today),
    charges: charges
      .map((charge) => ({
        id: charge.id, studentName: names.get(charge.residentId) ?? "", place: charge.roomLabel, roomType: charge.roomTypeName, amountCents: charge.amountCents, dueDate: charge.dueDate,
        paidAt: charge.paidAt, state: chargeState(charge, today), daysOverdue: daysOverdue(charge, today),
        amountBeforeCents: charge.amountBeforeCents, amountReason: charge.amountReason, cancelReason: charge.cancelReason,
      }))
      .sort((a, b) => a.studentName.localeCompare(b.studentName) || a.id.localeCompare(b.id)),
    withoutCharge: missing.length,
    withoutRent: missing.filter((stay) => reference.rentOf(stay) === null).length,
    rents: reference.types
      .map((type) => {
        const set = reference.typeRent.get(type.id) ?? null;
        return { id: type.id, roomType: type.name, cents: rentFor(type.id, null, set), sample: rentSource(type.id, set) === "sample" };
      })
      .sort((a, b) => a.roomType.localeCompare(b.roomType)),
  };
}

/**
 * Set the monthly rent of one room type (FR-PAY-07). Body: { rentCents },
 * whole cents. New charges use it; charges that exist keep their amount.
 * The change and its entry in the log are written together.
 */
export async function setRent(actor: Actor, roomTypeId: string, body: unknown, request?: Request): Promise<{ rentCents: number }> {
  requireAdmin(actor);
  if (!isId(roomTypeId)) throw new HttpError(404, TYPE_NOT_FOUND);
  const parsed = rentInputSchema.safeParse(body);
  if (!parsed.success) throw new HttpError(400, firstError(parsed));
  const { rentCents } = parsed.data;

  return oneAtATime("rent-change", actor.id, async () => {
    const row = await adminServices().tablesDB.getRow({ ...table(TABLES.roomTypes), rowId: roomTypeId }).catch(() => null);
    if (!row) throw new HttpError(404, TYPE_NOT_FOUND);
    await refuseOverLimit(actor, "room-type", request);

    const now = new Date().toISOString();
    const before = typeof row.rentCents === "number" ? row.rentCents : null;
    await inTransaction(async (transactionId) => {
      await adminServices().tablesDB.updateRow({ ...table(TABLES.roomTypes), rowId: roomTypeId, transactionId, data: { rentCents, rentSetAt: now, rentSetById: actor.id } });
      await recordEvent({
        type: "rent-price-set", outcome: "ok", actorId: actor.id, actorRole: actor.role, targetType: "room-type", targetId: roomTypeId, detail: priceDetail(String(row.name ?? ""), before, rentCents),
      }, request, transactionId);
    });
    return { rentCents };
  });
}

/** Refuses, with an entry in the log, when this administrator has changed too many rents and charges in the last hour. */
async function refuseOverLimit(actor: Actor, targetType: string, request?: Request) {
  const since = new Date(Date.now() - PAYMENT_WINDOW_MS).toISOString();
  const { total } = await adminServices().tablesDB.listRows({
    ...eventTable,
    queries: [Query.equal("type", CHANGE_EVENTS), Query.equal("actorId", actor.id), Query.greaterThan("createdAt", since), Query.limit(1)],
  });
  const over = priceLimitProblem(total);
  if (!over) return;
  await recordEvent({ type: "rate-limited", outcome: "refused", actorId: actor.id, actorRole: actor.role, targetType, detail: `Hourly limit of ${PRICE_CHANGES_PER_HOUR} changes reached.` }, request);
  throw new HttpError(429, over);
}

/**
 * Create the charges of one month: one for each student who has a room in
 * it and has none yet. Body: { month }. Pressing it again creates nothing
 * twice: a charge that is there is left as it is.
 */
export async function createCharges(actor: Actor, body: unknown, request?: Request): Promise<{ month: Month; created: number; existing: number; noRent: number }> {
  requireAdmin(actor);
  const parsed = monthInputSchema.safeParse(body);
  if (!parsed.success) throw new HttpError(400, firstError(parsed));
  const { month } = parsed.data;
  const offered = monthProblem(month);
  if (offered) throw new HttpError(400, offered);

  // Counting and writing happen one after the other for one administrator.
  return oneAtATime("rent-charges", actor.id, async () => {
    const since = new Date(Date.now() - PAYMENT_WINDOW_MS).toISOString();
    const { total } = await adminServices().tablesDB.listRows({
      ...eventTable,
      queries: [Query.equal("type", "rent-charges-created"), Query.equal("actorId", actor.id), Query.greaterThan("createdAt", since), Query.limit(1)],
    });
    const over = chargeRunLimitProblem(total);
    if (over) {
      await recordEvent({ type: "rate-limited", outcome: "refused", actorId: actor.id, actorRole: actor.role, targetType: "rent-charges", detail: `Hourly limit of ${CHARGE_RUNS_PER_HOUR} runs reached.` }, request);
      throw new HttpError(429, over);
    }

    const reference = await staysAndRooms();
    const now = new Date().toISOString();
    let created = 0, existing = 0, noRent = 0;
    for (const stay of chargedStays(reference.stays, month)) {
      const room = reference.room.get(stay.roomId);
      // The amount is the rent agreed for this stay, or the rent of the room type; never a number from the request.
      const amountCents = reference.rentOf(stay);
      if (amountCents === null) {
        noRent++;
        continue;
      }
      try {
        await adminServices().tablesDB.createRow({
          ...chargeTable, rowId: chargeRowId(stay.residentId, month), permissions: [],
          data: {
            residentId: stay.residentId, month, amountCents, dueDate: dueDayOf(month), roomId: stay.roomId, roomLabel: room?.label ?? "", roomTypeId: room?.roomTypeId ?? "",
            roomTypeName: reference.typeName.get(room?.roomTypeId ?? "") ?? "", createdAt: now, createdById: actor.id,
          },
        });
        created++;
      } catch (err) {
        // The student already has a charge for this month: it is left as it is.
        if ((err as { code?: number })?.code !== 409) throw err;
        existing++;
      }
    }
    await recordEvent({ type: "rent-charges-created", outcome: "ok", actorId: actor.id, actorRole: actor.role, targetType: "rent-charges", detail: chargeRunDetail(month, created, existing, noRent) }, request);
    return { month, created, existing, noRent };
  });
}

/**
 * Change one charge. Body, one of:
 *   { action: "paid" }                          the money has arrived
 *   { action: "unpaid", reason }                it was marked by mistake
 *   { action: "amount", amountCents, reason }   the amount was wrong (FR-PAY-08)
 *   { action: "cancel", reason }                the charge should not exist (FR-PAY-09)
 *   { action: "restore" }                       it was cancelled by mistake
 */
export async function markCharge(actor: Actor, chargeId: string, body: unknown, request?: Request): Promise<{ paidAt: string | null }> {
  requireAdmin(actor);
  if (!isId(chargeId)) throw new HttpError(404, CHARGE_NOT_FOUND);
  const parsed = markInputSchema.safeParse(body);
  if (!parsed.success) throw new HttpError(400, firstError(parsed));
  const input = parsed.data;

  return oneAtATime("rent-mark", actor.id, async () => {
    const row = await adminServices().tablesDB.getRow({ ...chargeTable, rowId: chargeId }).catch(() => null);
    if (!row) throw new HttpError(404, CHARGE_NOT_FOUND);
    const charge = toCharge(row);
    const problem = markProblem(charge, input.action, input.action === "amount" ? input.amountCents : undefined);
    if (problem) throw new HttpError(409, problem);

    if (input.action === "amount" || input.action === "cancel" || input.action === "restore") {
      await refuseOverLimit(actor, "rent-charge", request);
      const at = new Date().toISOString();
      const change = input.action === "amount"
        ? { amountCents: input.amountCents, amountBeforeCents: charge.amountCents, amountChangedAt: at, amountChangedById: actor.id, amountReason: input.reason }
        : input.action === "cancel"
          ? { cancelledAt: at, cancelledById: actor.id, cancelReason: input.reason }
          // Who cancelled it and why stays in the row; only the mark is taken away.
          : { cancelledAt: null };
      await inTransaction(async (transactionId) => {
        await adminServices().tablesDB.updateRow({ ...chargeTable, rowId: charge.id, transactionId, data: change });
        await recordEvent({
          type: "rent-charge-changed", outcome: "ok", actorId: actor.id, actorRole: actor.role, subjectId: charge.residentId, targetType: "rent-charge", targetId: charge.id,
          detail: changeDetail(input.action, charge.month, charge.amountCents, input.action === "amount" ? input.amountCents : undefined),
        }, request, transactionId);
      });
      return { paidAt: charge.paidAt };
    }

    const since = new Date(Date.now() - PAYMENT_WINDOW_MS).toISOString();
    const { total } = await adminServices().tablesDB.listRows({
      ...eventTable,
      queries: [Query.equal("type", "rent-payment-marked"), Query.equal("actorId", actor.id), Query.greaterThan("createdAt", since), Query.limit(1)],
    });
    const over = markLimitProblem(total);
    if (over) {
      await recordEvent({ type: "rate-limited", outcome: "refused", actorId: actor.id, actorRole: actor.role, targetType: "rent-charge", detail: `Hourly limit of ${MARKS_PER_HOUR} marks reached.` }, request);
      throw new HttpError(429, over);
    }

    const now = new Date().toISOString();
    const data = input.action === "paid"
      ? { paidAt: now, paidById: actor.id }
      : { paidAt: null, paidById: null, unpaidAt: now, unpaidById: actor.id, unpaidReason: input.reason };
    // The mark and its entry in the log are written together.
    await inTransaction(async (transactionId) => {
      await adminServices().tablesDB.updateRow({ ...chargeTable, rowId: charge.id, transactionId, data });
      await recordEvent({
        type: "rent-payment-marked", outcome: "ok", actorId: actor.id, actorRole: actor.role, subjectId: charge.residentId, targetType: "rent-charge", targetId: charge.id,
        detail: markDetail(input.action, charge.month, charge.amountCents),
      }, request, transactionId);
    });
    return { paidAt: data.paidAt };
  });
}

/** The student's own charges, the newest month first. Whose they are comes from the session. */
export async function myRent(actor: Actor, now: Date = new Date()): Promise<MyRent> {
  if (!canSeeOwnRent(actor)) throw new HttpError(403, "You do not have permission to do this.");
  const { rows } = await adminServices().tablesDB.listRows({ ...chargeTable, queries: [Query.equal("residentId", actor.id), Query.orderDesc("month"), Query.limit(MY_MONTHS_SHOWN)] });
  const today = todayOn(now);
  return {
    today,
    // The filter is applied again here: what a student gets never depends on the query alone.
    // A cancelled charge is one that should not exist: the student is not shown it.
    charges: rows.map(toCharge).filter((charge) => charge.residentId === actor.id && !charge.cancelledAt).map((charge) => ({
      month: charge.month, amountCents: charge.amountCents, dueDate: charge.dueDate, paidAt: charge.paidAt, state: chargeState(charge, today), daysOverdue: daysOverdue(charge, today),
    })),
  };
}
