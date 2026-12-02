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
 * most one for each. A charge is never deleted. Marking it as paid, or as
 * not paid after all, is written to the security event log in the same
 * transaction.
 */
import { createHash } from "node:crypto";
import { Query } from "node-appwrite";
import { adminServices } from "../appwrite/server";
import { DATABASE_ID, TABLES } from "../appwrite/config";
import type { Actor } from "../access";
import { today as todayOn } from "../accommodation";
import { firstError } from "../maintenance";
import {
  CHARGE_RUNS_PER_HOUR, MARKS_PER_HOUR, MY_MONTHS_SHOWN, PAYMENT_WINDOW_MS, RENT_CENTS, canManagePayments, canSeeOwnRent, chargeRunDetail, chargeRunLimitProblem,
  chargeState, chargedStays, daysOverdue, dueDayOf, isMonth, markDetail, markInputSchema, markLimitProblem, markProblem, monthInputSchema, monthOf, monthProblem,
  monthsOffered, rentFor, totalsOf, type ChargeFacts, type Month, type MyRent, type PaymentsBoard, type Stay,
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
const isId = (value: string) => /^[A-Za-z0-9._-]{1,36}$/.test(value);

/** The ID of the charge of one student for one month: always the same, so the database refuses a second charge for them. */
export const chargeRowId = (residentId: string, month: Month): string => `rc-${createHash("sha256").update(`${residentId}:${month}`).digest("hex").slice(0, 32)}`;

type StoredCharge = ChargeFacts & { id: string; residentId: string; roomLabel: string; roomTypeName: string };
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const toCharge = (row: any): StoredCharge => ({
  id: row.$id, residentId: row.residentId, month: row.month, amountCents: row.amountCents, dueDate: row.dueDate, paidAt: row.paidAt ?? null,
  roomLabel: row.roomLabel ?? "", roomTypeName: row.roomTypeName ?? "",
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
  const room = new Map(rooms.map((row) => [row.$id, { roomTypeId: String(row.roomTypeId ?? ""), label: `${dormitoryName.get(row.dormitoryId) ?? ""} · ${row.number ?? ""}` }]));
  return { stays, room, typeName, types: types.filter((row) => row.active !== false).map((row) => ({ id: row.$id as string, name: String(row.name) })) };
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
      }))
      .sort((a, b) => a.studentName.localeCompare(b.studentName) || a.id.localeCompare(b.id)),
    withoutCharge: missing.length,
    withoutRent: missing.filter((stay) => rentFor(reference.room.get(stay.roomId)?.roomTypeId, stay.rentOverrideCents) === null).length,
    rents: reference.types.map((type) => ({ roomType: type.name, cents: RENT_CENTS[type.id] ?? null })).sort((a, b) => a.roomType.localeCompare(b.roomType)),
  };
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
      const amountCents = rentFor(room?.roomTypeId, stay.rentOverrideCents);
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

/** Mark one charge as paid, or as not paid after all. Body: { action: "paid" } or { action: "unpaid", reason }. */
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
    const problem = markProblem(charge, input.action);
    if (problem) throw new HttpError(409, problem);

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
    charges: rows.map(toCharge).filter((charge) => charge.residentId === actor.id).map((charge) => ({
      month: charge.month, amountCents: charge.amountCents, dueDate: charge.dueDate, paidAt: charge.paidAt, state: chargeState(charge, today), daysOverdue: daysOverdue(charge, today),
    })),
  };
}
