/**
 * Fast mode, section 8: payments (tracking only), tested against the
 * running application (Appwrite backend). Run with:
 *   npm run test:api -- tests/api/payments.test.ts
 *
 * The test administrator creates the rent charges of LAST month. That makes
 * a charge for every student who had a room then, also for students who are
 * not test accounts (the owner agreed to this on 2026-12-02). Before it
 * starts, the file notes which charges of that month exist; afterwards it
 * removes exactly the ones that were not there before, with the server key
 * (the application itself never deletes a charge), and the log entries of
 * the run. Charges of other months are never touched.
 * Requirements FR-PAY-01 to FR-PAY-05 (docs/payments.md).
 *
 * 2026-12-05, FR-PAY-07 to FR-PAY-09: an administrator sets the rent of a
 * room type, corrects the amount of a charge, cancels a charge and restores
 * it. The rent is set on a room type that this file creates for itself and
 * removes again: the rent of a real room type is never changed here. The
 * amounts the older tests expect are no longer written as a number: they are
 * the rent the room type "Double" has now (the one an administrator set, or
 * the SAMPLE amount of the settings file while nobody has). The names of
 * the room types are read from the table too: the owner renamed them on
 * 2026-12-04, and a name written here would be wrong again after the next
 * change.
 */
import { createHash } from "node:crypto";
import { Query } from "node-appwrite";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { RENT_MAX_CENTS, dueDayOf, monthBefore, monthOf, rentFor, type MyRent, type PaymentsBoard } from "../../lib/payments";
import { RUN_STARTED, call, persistently, removeTestEvents, signIn, tablesDB } from "./helpers";

const DB = "dfrmms";
const OTHER_SITE = "https://evil.example";
const MONTH = monthBefore(monthOf());
const idOf = (residentId: string) => `rc-${createHash("sha256").update(`${residentId}:${MONTH}`).digest("hex").slice(0, 32)}`;
let student1 = "", student2 = "", tech1 = "", admin = "", warden = "", cleaner = "";
/** The charges of the month that were there before this run: they are not this run's to remove. */
let before = new Set<string>();
let expected = 0;
/** The rent of the room type of the two test students, as the server will work it out. */
let RENT = 0;
/** The name the room type of the two test students has now. */
let DOUBLE = "";
/** What the real room types had as their rent before this run: this file must not change it. */
let rentsBefore = "";
/** A room type that exists only for this run. */
const TYPE = `rt-test-${Date.now().toString(36)}`;
const TYPE_NAME = "Test type (made up)";

type Run = { month: string; created: number; existing: number; noRent: number };
const board = async (month = MONTH) => (await call(`/api/payments?month=${month}`, { cookie: admin })).data as PaymentsBoard;
const create = (cookie: string | undefined, body: Record<string, unknown>, origin?: string) => call("/api/payments", { method: "POST", cookie, body, origin });
const mark = (cookie: string | undefined, id: string, body: Record<string, unknown>, origin?: string) => call(`/api/payments/${id}`, { method: "PATCH", cookie, body, origin });
const own = async (cookie: string) => (await call("/api/payments/mine", { cookie })).data as MyRent;
const rowsOfMonth = async () => (await tablesDB.listRows({ databaseId: DB, tableId: "rent_charges", queries: [Query.equal("month", MONTH), Query.limit(500)] })).rows;
const chargeRow = (id: string) => tablesDB.getRow({ databaseId: DB, tableId: "rent_charges", rowId: id });
const setRent = (cookie: string | undefined, id: string, body: Record<string, unknown>, origin?: string) => call(`/api/payments/rents/${id}`, { method: "PATCH", cookie, body, origin });
const typeRow = (id: string) => tablesDB.getRow({ databaseId: DB, tableId: "room_types", rowId: id });
const realRents = async () =>
  JSON.stringify((await tablesDB.listRows({ databaseId: DB, tableId: "room_types", queries: [Query.limit(100)] })).rows.filter((row) => row.$id !== TYPE).map((row) => [row.$id, row.rentCents ?? null, row.rentSetAt ?? null]).sort());
const events = async (type: string) =>
  (await tablesDB.listRows({ databaseId: DB, tableId: "security_events", queries: [Query.equal("type", type), Query.equal("actorId", "test-admin"), Query.greaterThan("createdAt", RUN_STARTED), Query.orderAsc("createdAt"), Query.limit(50)] })).rows;

beforeAll(async () => {
  [student1, student2, tech1, admin, warden, cleaner] = await Promise.all([signIn("student1"), signIn("student2"), signIn("tech1"), signIn("admin"), signIn("warden"), signIn("cleaner")]);
  before = new Set((await rowsOfMonth()).map((row) => row.$id));
  // The file marks, corrects and cancels the charges of the two test students. If they are already there, they are not this run's to change.
  for (const student of ["test-student1", "test-student2"]) if (before.has(idOf(student))) throw new Error(`A charge of ${student} for ${MONTH} exists already. This file would change it, so it does not start.`);
  const double = await typeRow("rt-double");
  RENT = rentFor("rt-double", null, typeof double.rentCents === "number" ? double.rentCents : null) ?? 0;
  DOUBLE = String(double.name);
  rentsBefore = await realRents();
  await tablesDB.createRow({ databaseId: DB, tableId: "room_types", rowId: TYPE, permissions: [], data: { name: TYPE_NAME, active: true, createdAt: new Date().toISOString() } });
});
afterAll(async () => {
  // Only the charges of the month that this run added.
  await persistently(async () => {
    for (const row of await rowsOfMonth()) if (!before.has(row.$id)) await tablesDB.deleteRow({ databaseId: DB, tableId: "rent_charges", rowId: row.$id });
  });
  // The room type of this run, and nothing else in that table.
  await persistently(async () => {
    await tablesDB.deleteRow({ databaseId: DB, tableId: "room_types", rowId: TYPE }).catch((err) => { if ((err as { code?: number })?.code !== 404) throw err; });
  });
  await persistently(() => removeTestEvents(RUN_STARTED));
});

describe("who gets the payments", () => {
  it("FR-PAY-04: only an administrator sees the charges of a month, for a month the page offers", async () => {
    for (const [name, cookie] of [["student", student1], ["technician", tech1], ["warden", warden], ["cleaner", cleaner]] as const) expect((await call(`/api/payments?month=${MONTH}`, { cookie })).status, name).toBe(403);
    expect((await call(`/api/payments?month=${MONTH}`, {})).status).toBe(401);
    for (const bad of ["2020-01", monthBefore(monthOf(), -1), "december", "2026-13"]) expect((await call(`/api/payments?month=${bad}`, { cookie: admin })).status, bad).toBe(400);
    const res = await call("/api/payments", { cookie: admin });
    expect(res.status).toBe(200);
    expect(res.data.month).toBe(monthOf());
    expect(res.data.months).toHaveLength(12);
    expect(res.headers.get("cache-control")).toBe("no-store");
    // Changed on purpose on 2026-12-05 (FR-PAY-07). Before, the rents were the three SAMPLE amounts of the settings file, written here as numbers.
    // Now each rent names its room type and says whether it is still a SAMPLE amount, and an administrator may have set a real one.
    const rents = res.data.rents as PaymentsBoard["rents"];
    // Changed again on 2026-12-05: the names are the ones the table has now (the owner renamed the room types), not names written here.
    const types = (await tablesDB.listRows({ databaseId: DB, tableId: "room_types", queries: [Query.limit(100)] })).rows.filter((row) => row.active !== false && row.$id !== TYPE);
    expect(types.length).toBeGreaterThanOrEqual(2);
    for (const stored of types) {
      const set = typeof stored.rentCents === "number" ? stored.rentCents : null;
      expect(rents, stored.$id).toContainEqual({ id: stored.$id, roomType: stored.name, cents: rentFor(stored.$id, null, set), sample: set === null && rentFor(stored.$id, null, null) !== null });
    }
    // Exactly the room types in use, and the one of this run.
    expect(rents).toHaveLength(types.length + 1);
    expect(rents.find((rent) => rent.id === "rt-double")?.cents).toBe(RENT);
    expect(RENT).toBeGreaterThan(0);
  });
  it("FR-PAY-02: only an administrator creates charges, from this site, for a month the page offers", async () => {
    for (const [name, cookie] of [["student", student1], ["technician", tech1], ["warden", warden], ["cleaner", cleaner]] as const) expect((await create(cookie, { month: MONTH })).status, name).toBe(403);
    expect((await create(undefined, { month: MONTH })).status).toBe(401);
    expect((await create(admin, { month: MONTH }, OTHER_SITE)).status).toBe(403);
    for (const bad of [{}, { month: "" }, { month: "2026-13" }, { month: "2020-01" }, { month: monthBefore(monthOf(), -1) }]) expect((await create(admin, bad)).status, JSON.stringify(bad)).toBe(400);
    expect((await rowsOfMonth()).map((row) => row.$id).sort()).toEqual([...before].sort());
    expect(await events("rent-charges-created")).toHaveLength(0);
  });
});

describe("the charges of a month", () => {
  it("FR-PAY-02: \"Create charges\" makes one charge for each student who had a room in the month, with the rent of the room type", async () => {
    const start = await board();
    expected = start.charges.length + start.withoutCharge - start.withoutRent;
    const res = await create(admin, { month: MONTH, amountCents: 1, residentId: "test-student1", dueDate: "2000-01-01" });
    expect(res.status).toBe(201);
    const run = res.data as Run;
    expect(run).toEqual({ month: MONTH, created: start.withoutCharge - start.withoutRent, existing: start.charges.length, noRent: start.withoutRent });
    expect(run.created).toBeGreaterThanOrEqual(2);

    // The test students with a room each have exactly one charge, named by the student and the month.
    for (const student of ["test-student1", "test-student2"]) {
      const stored = await chargeRow(idOf(student));
      expect(stored, student).toMatchObject({ residentId: student, month: MONTH, amountCents: RENT, dueDate: dueDayOf(MONTH), roomTypeId: "rt-double", roomTypeName: DOUBLE, createdById: "test-admin" });
      expect(stored.paidAt ?? null, student).toBeNull();
      expect(stored.$permissions, student).toEqual([]);
    }
    expect((await chargeRow(idOf("test-student1"))).roomLabel).toBe("Dormitory A · 204");
    expect((await chargeRow(idOf("test-student2"))).roomLabel).toBe("Dormitory B · 117");

    const now = await board();
    expect(now.charges).toHaveLength(expected);
    expect(now.withoutCharge).toBe(start.withoutRent);
    expect(now.totals.charges).toBe(expected);
    expect(now.totals.expectedCents).toBe(now.charges.reduce((sum, charge) => sum + charge.amountCents, 0));
    expect(Number.isInteger(now.totals.expectedCents)).toBe(true);
    expect(now.dueDate).toBe(dueDayOf(MONTH));
    const mine = now.charges.find((charge) => charge.id === idOf("test-student1"));
    expect(mine).toMatchObject({ studentName: "Test Student One", place: "Dormitory A · 204", roomType: DOUBLE, amountCents: RENT, paidAt: null });
    // Last month's due day has passed, or it is still to come in the first days of a month: one of the two unpaid states.
    expect(["due", "overdue"]).toContain(mine!.state);
    // The page gets names and the IDs of charges; no account ID.
    expect(JSON.stringify(now)).not.toMatch(/test-student|test-admin|residentId|createdById|paidById/);
  });
  it("FR-PAY-02: pressing it again creates nothing twice", async () => {
    const rows = (await rowsOfMonth()).length;
    const res = await create(admin, { month: MONTH });
    expect(res.status).toBe(201);
    expect(res.data).toMatchObject({ month: MONTH, created: 0, existing: expected });
    expect((await rowsOfMonth()).length).toBe(rows);
    const logged = await events("rent-charges-created");
    expect(logged).toHaveLength(2);
    expect(logged[1].detail).toBe(`Rent charges for ${MONTH}: 0 created, ${expected} already there, ${res.data.noRent} without a rent for the room type.`);
    for (const event of logged) expect(event).toMatchObject({ outcome: "ok", actorRole: "admin", targetType: "rent-charges" });
  });
});

describe("marking a charge", () => {
  it("FR-PAY-04: only an administrator marks a charge as paid; the mark stores who and when, and is logged", async () => {
    const id = idOf("test-student1");
    for (const [name, cookie] of [["student", student1], ["technician", tech1], ["warden", warden], ["cleaner", cleaner]] as const) expect((await mark(cookie, id, { action: "paid" })).status, name).toBe(403);
    expect((await mark(undefined, id, { action: "paid" })).status).toBe(401);
    expect((await mark(admin, id, { action: "paid" }, OTHER_SITE)).status).toBe(403);
    for (const bad of [{}, { action: "refund" }, { action: "delete" }, { action: "unpaid" }, { action: "unpaid", reason: "ab" }]) expect((await mark(admin, id, bad)).status, JSON.stringify(bad)).toBe(400);
    for (const none of ["rc-no-such-charge", "bad%20id"]) expect((await mark(admin, none, { action: "paid" })).status, none).toBe(404);
    expect((await call(`/api/payments/${id}`, { method: "DELETE", cookie: admin })).status).toBe(405);
    expect((await chargeRow(id)).paidAt ?? null).toBeNull();

    const res = await mark(admin, id, { action: "paid", amountCents: 1, paidAt: "2000-01-01T00:00:00.000Z", paidById: "test-student1" });
    expect(res.status).toBe(200);
    const stored = await chargeRow(id);
    expect(stored).toMatchObject({ amountCents: RENT, paidById: "test-admin" });
    expect(Math.abs(Date.now() - new Date(stored.paidAt).getTime())).toBeLessThan(5 * 60_000);
    expect((await board()).charges.find((charge) => charge.id === id)).toMatchObject({ state: "paid", daysOverdue: 0 });
    // Paid once: a second "paid" is refused.
    const again = await mark(admin, id, { action: "paid" });
    expect(again.status).toBe(409);
    expect(again.data.error).toBe("This charge is already marked as paid.");
    const [event] = await events("rent-payment-marked");
    expect(event).toMatchObject({ outcome: "ok", actorRole: "admin", subjectId: "test-student1", targetType: "rent-charge", targetId: id, detail: `Rent charge for ${MONTH} (${RENT} cents) marked as paid.` });
  });
  it("FR-PAY-05: a student sees their own charges, with the state the office set, and nobody else's", async () => {
    const mine = await own(student1);
    const charge = mine.charges.find((one) => one.month === MONTH);
    expect(charge).toMatchObject({ month: MONTH, amountCents: RENT, dueDate: dueDayOf(MONTH), state: "paid" });
    // Changed on purpose on 2026-12-08 (Group C, item 10; FR-PAY-10): four fields more than before. They say whether the student's
    // "I have paid" waits, and the office's answer when the money was not received. Still no ID and nobody's name.
    expect(Object.keys(charge!).sort()).toEqual(["amountCents", "claimedAt", "daysOverdue", "dueDate", "month", "paidAt", "refusedAt", "refusedReason", "state", "waiting"]);
    expect(charge).toMatchObject({ waiting: false, claimedAt: null, refusedAt: null, refusedReason: null });
    // The other student's charge of the same month is not paid.
    const other = (await own(student2)).charges.find((one) => one.month === MONTH);
    expect(other).toMatchObject({ amountCents: RENT, paidAt: null });
    expect(["due", "overdue"]).toContain(other!.state);
    // No ID of any kind, and a request cannot ask for somebody else's.
    const asked = await call("/api/payments/mine?residentId=test-student2&all=1", { cookie: student1 });
    expect(JSON.stringify(asked.data)).not.toMatch(/test-student|residentId|"id"|rc-/);
    expect((asked.data as MyRent).charges.find((one) => one.month === MONTH)?.state).toBe("paid");
    for (const [name, cookie] of [["technician", tech1], ["warden", warden], ["cleaner", cleaner], ["administrator", admin]] as const) expect((await call("/api/payments/mine", { cookie })).status, name).toBe(403);
    expect((await call("/api/payments/mine", {})).status).toBe(401);
    // A student changes nothing about a charge.
    expect((await mark(student1, idOf("test-student1"), { action: "unpaid", reason: "I did not pay." })).status).toBe(403);
  });
  it("FR-PAY-04: a \"paid\" mark is taken back with a reason; the charge and its amount stay", async () => {
    const id = idOf("test-student1");
    const res = await mark(admin, id, { action: "unpaid", reason: "  Marked for the wrong student.  " });
    expect(res.status).toBe(200);
    const stored = await chargeRow(id);
    expect(stored).toMatchObject({ amountCents: RENT, month: MONTH, unpaidById: "test-admin", unpaidReason: "Marked for the wrong student." });
    expect(stored.paidAt ?? null).toBeNull();
    expect(stored.paidById ?? null).toBeNull();
    expect(stored.unpaidAt).toBeTruthy();
    const again = await mark(admin, id, { action: "unpaid", reason: "Once more." });
    expect(again.status).toBe(409);
    expect(again.data.error).toBe("This charge is not marked as paid.");
    expect((await own(student1)).charges.find((one) => one.month === MONTH)?.paidAt).toBeNull();
    expect((await events("rent-payment-marked")).map((event) => event.detail)).toEqual([
      `Rent charge for ${MONTH} (${RENT} cents) marked as paid.`, `Rent charge for ${MONTH} (${RENT} cents) marked as not paid.`,
    ]);
    // And it can be marked as paid again.
    expect((await mark(admin, id, { action: "paid" })).status).toBe(200);
    const totals = (await board()).totals;
    expect(totals.paid).toBeGreaterThanOrEqual(1);
    expect(totals.receivedCents + totals.openCents).toBe(totals.expectedCents);
  });
});

/**
 * 2026-12-05. The rent of a room type (FR-PAY-07), on the room type that
 * this file created for itself.
 */
describe("the rent of a room type", () => {
  it("FR-PAY-07: only an administrator sets a rent, from this site, as whole cents within the guard", async () => {
    for (const [name, cookie] of [["student", student1], ["technician", tech1], ["warden", warden], ["cleaner", cleaner]] as const) expect((await setRent(cookie, TYPE, { rentCents: 15500 })).status, name).toBe(403);
    expect((await setRent(undefined, TYPE, { rentCents: 15500 })).status).toBe(401);
    expect((await setRent(admin, TYPE, { rentCents: 15500 }, OTHER_SITE)).status).toBe(403);
    for (const bad of [{}, { rentCents: "15500" }, { rentCents: 155.5 }, { rentCents: -1 }, { rentCents: RENT_MAX_CENTS + 1 }, { rentCents: null }, { rent: 15500 }]) expect((await setRent(admin, TYPE, bad)).status, JSON.stringify(bad)).toBe(400);
    for (const none of ["rt-no-such-type", "bad%20id"]) expect((await setRent(admin, none, { rentCents: 15500 })).status, none).toBe(404);
    for (const method of ["DELETE", "POST", "GET"]) expect((await call(`/api/payments/rents/${TYPE}`, { method, cookie: admin })).status, method).toBe(405);
    // Nothing was stored and nothing was logged.
    expect((await typeRow(TYPE)).rentCents ?? null).toBeNull();
    expect(await events("rent-price-set")).toHaveLength(0);
    // A room type without a rent: the page is told so, and nothing is made up.
    expect((await board()).rents).toContainEqual({ id: TYPE, roomType: TYPE_NAME, cents: null, sample: false });
  });
  it("FR-PAY-07: the rent is stored with who set it and when, and is logged; setting it again logs what it was before", async () => {
    const res = await setRent(admin, TYPE, { rentCents: 15500, name: "Changed", active: false, rentSetById: "test-student1", rentSetAt: "2000-01-01T00:00:00.000Z" });
    expect(res.status).toBe(200);
    expect(res.data).toEqual({ rentCents: 15500 });
    const stored = await typeRow(TYPE);
    // Only the rent changed: the name and the rest of the room type are not taken from the request.
    expect(stored).toMatchObject({ name: TYPE_NAME, active: true, rentCents: 15500, rentSetById: "test-admin" });
    expect(Math.abs(Date.now() - new Date(stored.rentSetAt).getTime())).toBeLessThan(5 * 60_000);
    expect((await board()).rents).toContainEqual({ id: TYPE, roomType: TYPE_NAME, cents: 15500, sample: false });

    expect((await setRent(admin, TYPE, { rentCents: 0 })).status).toBe(200);
    expect((await typeRow(TYPE)).rentCents).toBe(0);
    expect((await board()).rents).toContainEqual({ id: TYPE, roomType: TYPE_NAME, cents: 0, sample: false });
    const logged = await events("rent-price-set");
    expect(logged.map((event) => event.detail)).toEqual([
      `Monthly rent of room type "${TYPE_NAME}" set to 15500 cents (before: not set).`, `Monthly rent of room type "${TYPE_NAME}" set to 0 cents (before: 15500 cents).`,
    ]);
    for (const event of logged) expect(event).toMatchObject({ outcome: "ok", actorRole: "admin", targetType: "room-type", targetId: TYPE });
  });
  it("FR-PAY-07: the rents of the real room types are as they were, and so are the charges that exist", async () => {
    expect(await realRents()).toBe(rentsBefore);
    for (const student of ["test-student1", "test-student2"]) expect((await chargeRow(idOf(student))).amountCents, student).toBe(RENT);
  });
});

/** 2026-12-05. A corrected amount (FR-PAY-08) and a cancelled charge (FR-PAY-09), on the charge of the second test student. */
describe("correcting and cancelling a charge", () => {
  const WHY = "Agreed discount for the month.";
  it("FR-PAY-08: only an administrator corrects an amount, with a reason; the charge keeps what it was before, and the change is logged", async () => {
    const id = idOf("test-student2");
    const NEW = RENT - 2000;
    for (const [name, cookie] of [["student", student2], ["technician", tech1], ["warden", warden], ["cleaner", cleaner]] as const) expect((await mark(cookie, id, { action: "amount", amountCents: NEW, reason: WHY })).status, name).toBe(403);
    expect((await mark(undefined, id, { action: "amount", amountCents: NEW, reason: WHY })).status).toBe(401);
    expect((await mark(admin, id, { action: "amount", amountCents: NEW, reason: WHY }, OTHER_SITE)).status).toBe(403);
    for (const bad of [{ action: "amount" }, { action: "amount", amountCents: NEW }, { action: "amount", amountCents: NEW, reason: "ab" }, { action: "amount", amountCents: 120.5, reason: WHY },
      { action: "amount", amountCents: -1, reason: WHY }, { action: "amount", amountCents: RENT_MAX_CENTS + 1, reason: WHY }, { action: "amount", amountCents: String(NEW), reason: WHY }]) {
      expect((await mark(admin, id, bad)).status, JSON.stringify(bad)).toBe(400);
    }
    const same = await mark(admin, id, { action: "amount", amountCents: RENT, reason: WHY });
    expect(same.status).toBe(409);
    expect(same.data.error).toBe("The charge already has this amount.");
    expect(await chargeRow(id)).toMatchObject({ amountCents: RENT });
    expect(await events("rent-charge-changed")).toHaveLength(0);

    const res = await mark(admin, id, { action: "amount", amountCents: NEW, reason: `  ${WHY}  `, amountChangedById: "test-student2", residentId: "test-student1" });
    expect(res.status).toBe(200);
    const stored = await chargeRow(id);
    expect(stored).toMatchObject({ residentId: "test-student2", month: MONTH, amountCents: NEW, amountBeforeCents: RENT, amountChangedById: "test-admin", amountReason: WHY });
    expect(Math.abs(Date.now() - new Date(stored.amountChangedAt).getTime())).toBeLessThan(5 * 60_000);
    const now = await board();
    expect(now.charges.find((charge) => charge.id === id)).toMatchObject({ amountCents: NEW, amountBeforeCents: RENT, amountReason: WHY, cancelReason: null });
    expect(now.totals.expectedCents).toBe(now.charges.reduce((sum, charge) => sum + charge.amountCents, 0));
    expect(JSON.stringify(now)).not.toMatch(/test-student|test-admin|residentId|createdById|paidById|amountChangedById|cancelledById/);
    // The student sees the corrected amount, and still no more than before about the charge.
    const mine = (await own(student2)).charges.find((one) => one.month === MONTH);
    expect(mine).toMatchObject({ amountCents: NEW });
    // Changed on purpose on 2026-12-08 (FR-PAY-10): the same four fields more, as above.
    expect(Object.keys(mine!).sort()).toEqual(["amountCents", "claimedAt", "daysOverdue", "dueDate", "month", "paidAt", "refusedAt", "refusedReason", "state", "waiting"]);
    const [event] = await events("rent-charge-changed");
    expect(event).toMatchObject({ outcome: "ok", actorRole: "admin", subjectId: "test-student2", targetType: "rent-charge", targetId: id, detail: `Rent charge for ${MONTH}: amount changed from ${RENT} to ${NEW} cents.` });
  });
  it("FR-PAY-08, FR-PAY-09: a charge that is marked as paid is neither corrected nor cancelled", async () => {
    const id = idOf("test-student1");
    expect((await chargeRow(id)).paidAt).toBeTruthy();
    for (const body of [{ action: "amount", amountCents: RENT - 100, reason: WHY }, { action: "cancel", reason: WHY }]) {
      const res = await mark(admin, id, body);
      expect(res.status, body.action).toBe(409);
      expect(res.data.error, body.action).toBe("This charge is marked as paid. Mark it as not paid first.");
    }
    const restore = await mark(admin, id, { action: "restore" });
    expect(restore.status).toBe(409);
    expect(restore.data.error).toBe("This charge is not cancelled.");
    expect(await chargeRow(id)).toMatchObject({ amountCents: RENT });
    expect((await chargeRow(id)).cancelledAt ?? null).toBeNull();
    expect(await events("rent-charge-changed")).toHaveLength(1);
  });
  it("FR-PAY-09: a cancelled charge stays in the table with who cancelled it and why, counts for nothing, and the student no longer sees it", async () => {
    const id = idOf("test-student2");
    for (const [name, cookie] of [["student", student2], ["technician", tech1], ["warden", warden], ["cleaner", cleaner]] as const) expect((await mark(cookie, id, { action: "cancel", reason: WHY })).status, name).toBe(403);
    for (const bad of [{ action: "cancel" }, { action: "cancel", reason: "ab" }, { action: "cancel", reason: "x".repeat(201) }]) expect((await mark(admin, id, bad)).status, JSON.stringify(bad).slice(0, 40)).toBe(400);
    const start = await board();
    const amount = start.charges.find((charge) => charge.id === id)!.amountCents;
    const rows = (await rowsOfMonth()).length;

    const res = await mark(admin, id, { action: "cancel", reason: "  Created by mistake.  ", cancelledById: "test-student2" });
    expect(res.status).toBe(200);
    const stored = await chargeRow(id);
    expect(stored).toMatchObject({ residentId: "test-student2", amountCents: amount, cancelledById: "test-admin", cancelReason: "Created by mistake." });
    expect(Math.abs(Date.now() - new Date(stored.cancelledAt).getTime())).toBeLessThan(5 * 60_000);
    // Nothing was deleted.
    expect((await rowsOfMonth()).length).toBe(rows);
    const now = await board();
    expect(now.charges.find((charge) => charge.id === id)).toMatchObject({ state: "cancelled", daysOverdue: 0, cancelReason: "Created by mistake." });
    expect(now.totals).toMatchObject({ charges: start.totals.charges - 1, cancelled: start.totals.cancelled + 1, expectedCents: start.totals.expectedCents - amount, receivedCents: start.totals.receivedCents });
    expect((await own(student2)).charges.find((one) => one.month === MONTH)).toBeUndefined();
    // While it is cancelled, nothing else can be done with it.
    for (const body of [{ action: "paid" }, { action: "cancel", reason: WHY }, { action: "amount", amountCents: 100, reason: WHY }]) {
      const refused = await mark(admin, id, body);
      expect(refused.status, body.action).toBe(409);
      expect(refused.data.error, body.action).toBe("This charge is cancelled. Restore it first.");
    }
    // "Create charges" does not bring it back as a second charge.
    const again = await create(admin, { month: MONTH });
    expect(again.data).toMatchObject({ created: 0 });
    expect((await rowsOfMonth()).length).toBe(rows);
    expect((await chargeRow(id)).cancelledAt).toBeTruthy();
  });
  it("FR-PAY-09: a cancelled charge is restored as it was; who cancelled it and why stays in the row", async () => {
    const id = idOf("test-student2");
    for (const [name, cookie] of [["student", student2], ["technician", tech1], ["warden", warden], ["cleaner", cleaner]] as const) expect((await mark(cookie, id, { action: "restore" })).status, name).toBe(403);
    const res = await mark(admin, id, { action: "restore" });
    expect(res.status).toBe(200);
    const stored = await chargeRow(id);
    expect(stored.cancelledAt ?? null).toBeNull();
    expect(stored).toMatchObject({ amountCents: RENT - 2000, amountBeforeCents: RENT, cancelledById: "test-admin", cancelReason: "Created by mistake." });
    const shown = (await board()).charges.find((charge) => charge.id === id);
    expect(["due", "overdue"]).toContain(shown!.state);
    // The reason of a cancellation is shown only while the charge is cancelled.
    expect(shown!.cancelReason).toBeNull();
    expect((await own(student2)).charges.find((one) => one.month === MONTH)).toMatchObject({ amountCents: RENT - 2000, paidAt: null });
    const again = await mark(admin, id, { action: "restore" });
    expect(again.status).toBe(409);
    expect(again.data.error).toBe("This charge is not cancelled.");
    // And it can be marked as paid again.
    expect((await mark(admin, id, { action: "paid" })).status).toBe(200);
    const logged = await events("rent-charge-changed");
    expect(logged.map((event) => event.detail)).toEqual([
      `Rent charge for ${MONTH}: amount changed from ${RENT} to ${RENT - 2000} cents.`, `Rent charge for ${MONTH} (${RENT - 2000} cents) cancelled.`, `Rent charge for ${MONTH} (${RENT - 2000} cents) restored.`,
    ]);
    for (const event of logged) expect(event).toMatchObject({ outcome: "ok", actorRole: "admin", subjectId: "test-student2", targetType: "rent-charge", targetId: id });
    const totals = (await board()).totals;
    expect(totals.receivedCents + totals.openCents).toBe(totals.expectedCents);
  });
});
