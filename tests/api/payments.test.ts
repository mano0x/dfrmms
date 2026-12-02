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
 */
import { createHash } from "node:crypto";
import { Query } from "node-appwrite";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { dueDayOf, monthBefore, monthOf, type MyRent, type PaymentsBoard } from "../../lib/payments";
import { RUN_STARTED, call, persistently, removeTestEvents, signIn, tablesDB } from "./helpers";

const DB = "dfrmms";
const OTHER_SITE = "https://evil.example";
const MONTH = monthBefore(monthOf());
const idOf = (residentId: string) => `rc-${createHash("sha256").update(`${residentId}:${MONTH}`).digest("hex").slice(0, 32)}`;
let student1 = "", student2 = "", tech1 = "", admin = "", warden = "", cleaner = "";
/** The charges of the month that were there before this run: they are not this run's to remove. */
let before = new Set<string>();
let expected = 0;

type Run = { month: string; created: number; existing: number; noRent: number };
const board = async (month = MONTH) => (await call(`/api/payments?month=${month}`, { cookie: admin })).data as PaymentsBoard;
const create = (cookie: string | undefined, body: Record<string, unknown>, origin?: string) => call("/api/payments", { method: "POST", cookie, body, origin });
const mark = (cookie: string | undefined, id: string, body: Record<string, unknown>, origin?: string) => call(`/api/payments/${id}`, { method: "PATCH", cookie, body, origin });
const own = async (cookie: string) => (await call("/api/payments/mine", { cookie })).data as MyRent;
const rowsOfMonth = async () => (await tablesDB.listRows({ databaseId: DB, tableId: "rent_charges", queries: [Query.equal("month", MONTH), Query.limit(500)] })).rows;
const chargeRow = (id: string) => tablesDB.getRow({ databaseId: DB, tableId: "rent_charges", rowId: id });
const events = async (type: string) =>
  (await tablesDB.listRows({ databaseId: DB, tableId: "security_events", queries: [Query.equal("type", type), Query.equal("actorId", "test-admin"), Query.greaterThan("createdAt", RUN_STARTED), Query.orderAsc("createdAt"), Query.limit(50)] })).rows;

beforeAll(async () => {
  [student1, student2, tech1, admin, warden, cleaner] = await Promise.all([signIn("student1"), signIn("student2"), signIn("tech1"), signIn("admin"), signIn("warden"), signIn("cleaner")]);
  before = new Set((await rowsOfMonth()).map((row) => row.$id));
});
afterAll(async () => {
  // Only the charges of the month that this run added.
  await persistently(async () => {
    for (const row of await rowsOfMonth()) if (!before.has(row.$id)) await tablesDB.deleteRow({ databaseId: DB, tableId: "rent_charges", rowId: row.$id });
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
    // The rents are those of the settings file, shown as they are: SAMPLE amounts.
    expect(res.data.rents).toEqual(expect.arrayContaining([{ roomType: "Double (SAMPLE)", cents: 14000 }, { roomType: "Single (SAMPLE)", cents: 22000 }, { roomType: "Triple (SAMPLE)", cents: 11000 }]));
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
      expect(stored, student).toMatchObject({ residentId: student, month: MONTH, amountCents: 14000, dueDate: dueDayOf(MONTH), roomTypeId: "rt-double", roomTypeName: "Double (SAMPLE)", createdById: "test-admin" });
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
    expect(mine).toMatchObject({ studentName: "Test Student One", place: "Dormitory A · 204", roomType: "Double (SAMPLE)", amountCents: 14000, paidAt: null });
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
    expect(stored).toMatchObject({ amountCents: 14000, paidById: "test-admin" });
    expect(Math.abs(Date.now() - new Date(stored.paidAt).getTime())).toBeLessThan(5 * 60_000);
    expect((await board()).charges.find((charge) => charge.id === id)).toMatchObject({ state: "paid", daysOverdue: 0 });
    // Paid once: a second "paid" is refused.
    const again = await mark(admin, id, { action: "paid" });
    expect(again.status).toBe(409);
    expect(again.data.error).toBe("This charge is already marked as paid.");
    const [event] = await events("rent-payment-marked");
    expect(event).toMatchObject({ outcome: "ok", actorRole: "admin", subjectId: "test-student1", targetType: "rent-charge", targetId: id, detail: `Rent charge for ${MONTH} (14000 cents) marked as paid.` });
  });
  it("FR-PAY-05: a student sees their own charges, with the state the office set, and nobody else's", async () => {
    const mine = await own(student1);
    const charge = mine.charges.find((one) => one.month === MONTH);
    expect(charge).toMatchObject({ month: MONTH, amountCents: 14000, dueDate: dueDayOf(MONTH), state: "paid" });
    expect(Object.keys(charge!).sort()).toEqual(["amountCents", "daysOverdue", "dueDate", "month", "paidAt", "state"]);
    // The other student's charge of the same month is not paid.
    const other = (await own(student2)).charges.find((one) => one.month === MONTH);
    expect(other).toMatchObject({ amountCents: 14000, paidAt: null });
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
    expect(stored).toMatchObject({ amountCents: 14000, month: MONTH, unpaidById: "test-admin", unpaidReason: "Marked for the wrong student." });
    expect(stored.paidAt ?? null).toBeNull();
    expect(stored.paidById ?? null).toBeNull();
    expect(stored.unpaidAt).toBeTruthy();
    const again = await mark(admin, id, { action: "unpaid", reason: "Once more." });
    expect(again.status).toBe(409);
    expect(again.data.error).toBe("This charge is not marked as paid.");
    expect((await own(student1)).charges.find((one) => one.month === MONTH)?.paidAt).toBeNull();
    expect((await events("rent-payment-marked")).map((event) => event.detail)).toEqual([
      `Rent charge for ${MONTH} (14000 cents) marked as paid.`, `Rent charge for ${MONTH} (14000 cents) marked as not paid.`,
    ]);
    // And it can be marked as paid again.
    expect((await mark(admin, id, { action: "paid" })).status).toBe(200);
    const totals = (await board()).totals;
    expect(totals.paid).toBeGreaterThanOrEqual(1);
    expect(totals.receivedCents + totals.openCents).toBe(totals.expectedCents);
  });
});
