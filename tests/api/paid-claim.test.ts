/**
 * "I have paid" (Group C of the owner's order of 2026-12-07, item 10),
 * tested against the running application (Appwrite backend). Run with:
 *   npm run test:api -- tests/api/paid-claim.test.ts
 *
 * Test accounts only. The file writes ONE rent charge with the server key:
 * that of the third test student for the month two months back, with a
 * made-up amount and a place that holds a word of this run. It does not
 * start when that student already has a charge for that month. No charge of
 * anybody else is created, marked or changed. Afterwards the file removes
 * its charge (the application itself never deletes one), the notifications
 * of the run (every administrator is told about "I have paid", also a real
 * one: those rows are found by the word of the run) and the log entries.
 * Requirements FR-PAY-10 and FR-PAY-11 (docs/payments.md).
 */
import { createHash } from "node:crypto";
import { Query } from "node-appwrite";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { CLAIMS_PER_DAY, dueDayOf, monthBefore, monthOf, type MyRent, type PaymentsBoard } from "../../lib/payments";
import { RUN_STARTED, call, persistently, removeTestEvents, signIn, tablesDB } from "./helpers";

const DB = "dfrmms";
const OTHER_SITE = "https://evil.example";
const RUN = Date.now().toString(36);
const WORD = `claimtest${RUN}`;
const MONTH = monthBefore(monthOf(), 2);
const AMOUNT = 12_345;
const PLACE = `Dormitory A · 310 (${WORD})`;
const REASON = "No transfer with this name arrived. (A made-up reason of the tests.)";
const idOf = (residentId: string) => `rc-${createHash("sha256").update(`${residentId}:${MONTH}`).digest("hex").slice(0, 32)}`;
const ID = idOf("test-student3");
let student3 = "", roomless = "", tech1 = "", admin = "", warden = "", cleaner = "";
/** True once this run wrote the charge: only then it is this run's to remove. */
let made = false;

const claim = (cookie: string | undefined, body: Record<string, unknown> = { month: MONTH }, origin?: string) => call("/api/payments/mine/claim", { method: "POST", cookie, body, origin });
const mark = (cookie: string | undefined, body: Record<string, unknown>, origin?: string) => call(`/api/payments/${ID}`, { method: "PATCH", cookie, body, origin });
const row = () => tablesDB.getRow({ databaseId: DB, tableId: "rent_charges", rowId: ID });
const set = (data: Record<string, unknown>) => tablesDB.updateRow({ databaseId: DB, tableId: "rent_charges", rowId: ID, data });
const mine = async () => ((await call("/api/payments/mine", { cookie: student3 })).data as MyRent).charges.find((charge) => charge.month === MONTH);
const board = async () => (await call(`/api/payments?month=${MONTH}`, { cookie: admin })).data as PaymentsBoard;
const events = async (type: string, actorId: string) =>
  (await tablesDB.listRows({ databaseId: DB, tableId: "security_events", queries: [Query.equal("type", type), Query.equal("actorId", actorId), Query.greaterThan("createdAt", RUN_STARTED), Query.orderAsc("createdAt"), Query.limit(50)] })).rows.filter((e) => e.targetId === ID || e.targetType === "rent-charge");
/** The notices to the office that this run caused: each names the place of the charge, which holds this run's word. */
const toldOffice = async () =>
  (await tablesDB.listRows({ databaseId: DB, tableId: "notifications", queries: [Query.equal("type", "rent-claim"), Query.greaterThan("createdAt", RUN_STARTED), Query.limit(200)] })).rows.filter((n) => String(n.body ?? "").includes(WORD));
const toldStudent = async (type: string) =>
  (await tablesDB.listRows({ databaseId: DB, tableId: "notifications", queries: [Query.equal("type", type), Query.equal("userId", "test-student3"), Query.greaterThan("createdAt", RUN_STARTED), Query.limit(50)] })).rows;

beforeAll(async () => {
  [student3, roomless, tech1, admin, warden, cleaner] = await Promise.all([signIn("student3"), signIn("roomless1"), signIn("tech1"), signIn("admin"), signIn("warden"), signIn("cleaner")]);
  // The charge of the tests must be a new one. A charge that is there already is not this run's to change.
  for (const student of ["test-student3", "test-roomless1"]) {
    const there = await tablesDB.getRow({ databaseId: DB, tableId: "rent_charges", rowId: idOf(student) }).catch(() => null);
    if (there) throw new Error(`A charge of ${student} for ${MONTH} exists already. This file would change it, so it does not start.`);
  }
  await tablesDB.createRow({
    databaseId: DB, tableId: "rent_charges", rowId: ID, permissions: [],
    data: { residentId: "test-student3", month: MONTH, amountCents: AMOUNT, dueDate: dueDayOf(MONTH), roomLabel: PLACE, roomTypeName: "Test type (made up)", createdAt: new Date().toISOString(), createdById: "test-admin" },
  });
  made = true;
});
afterAll(async () => {
  await persistently(async () => {
    if (made) await tablesDB.deleteRow({ databaseId: DB, tableId: "rent_charges", rowId: ID }).catch((err) => { if ((err as { code?: number })?.code !== 404) throw err; });
  });
  // The notices of the run: those to the office are found by the word, those to the student by the account and the kind.
  await persistently(async () => {
    for (const n of await toldOffice()) await tablesDB.deleteRow({ databaseId: DB, tableId: "notifications", rowId: n.$id }).catch(() => {});
    for (const type of ["rent-claim-refused", "rent-claim-confirmed"]) for (const n of await toldStudent(type)) await tablesDB.deleteRow({ databaseId: DB, tableId: "notifications", rowId: n.$id }).catch(() => {});
  });
  await persistently(() => removeTestEvents(RUN_STARTED));
});

describe("\"I have paid\"", () => {
  it("FR-PAY-10: only a student presses it, from this site, for a month, and only on their own charge", async () => {
    for (const [name, cookie] of [["technician", tech1], ["administrator", admin], ["warden", warden], ["cleaner", cleaner]] as const) expect((await claim(cookie)).status, name).toBe(403);
    expect((await claim(undefined)).status).toBe(401);
    expect((await claim(student3, { month: MONTH }, OTHER_SITE)).status).toBe(403);
    for (const bad of [{}, { month: "" }, { month: "2026-13" }, { month: 7 }, { month: "October" }]) expect((await claim(student3, bad)).status, JSON.stringify(bad)).toBe(400);
    // A month without a charge of the student.
    expect((await claim(student3, { month: "2020-01" })).status).toBe(404);
    // Another student cannot reach this charge, whatever the request says: whose charge it is comes from the session.
    const other = await claim(roomless, { month: MONTH, residentId: "test-student3", studentId: "test-student3", id: ID, chargeId: ID });
    expect(other.status).toBe(404);
    expect(other.data.error).toBe("Charge not found.");
    for (const method of ["GET", "PATCH", "DELETE"]) expect((await call("/api/payments/mine/claim", { method, cookie: student3 })).status, method).toBe(405);
    const stored = await row();
    expect(stored.claimedAt ?? null).toBeNull();
    expect(stored.paidAt ?? null).toBeNull();
    expect(await events("rent-payment-claimed", "test-student3")).toHaveLength(0);
    expect(await toldOffice()).toHaveLength(0);
  });
  it("FR-PAY-11: \"Money not received\" needs an \"I have paid\" that waits", async () => {
    const res = await mark(admin, { action: "not-received", reason: REASON });
    expect(res.status).toBe(409);
    expect(res.data.error).toBe("No \"I have paid\" of the student waits for an answer on this charge.");
    expect((await row()).claimRefusedAt ?? null).toBeNull();
  });
  it("FR-PAY-10: the press makes the charge wait for confirmation; it marks nothing as paid and changes no sum", async () => {
    const before = await board();
    expect(await mine()).toMatchObject({ amountCents: AMOUNT, state: "overdue", waiting: false, claimedAt: null, refusedAt: null, refusedReason: null, paidAt: null });

    const res = await claim(student3, { month: MONTH, paidAt: "2026-01-01T00:00:00.000Z", paid: true, amountCents: 0 });
    expect(res.status).toBe(200);
    expect(Object.keys(res.data)).toEqual(["claimedAt"]);
    const stored = await row();
    expect(stored).toMatchObject({ residentId: "test-student3", month: MONTH, amountCents: AMOUNT, roomLabel: PLACE });
    // The same moment (the database writes "+00:00" where the answer says "Z").
    expect(new Date(stored.claimedAt).getTime()).toBe(new Date(res.data.claimedAt).getTime());
    expect(Math.abs(Date.now() - new Date(stored.claimedAt).getTime())).toBeLessThan(5 * 60_000);
    // Not paid: only the administrator marks a charge as paid.
    expect(stored.paidAt ?? null).toBeNull();
    expect(stored.paidById ?? null).toBeNull();

    // The student sees "waiting"; underneath the charge is still overdue.
    const shown = await mine();
    expect(shown).toMatchObject({ amountCents: AMOUNT, state: "overdue", waiting: true, claimedAt: stored.claimedAt, paidAt: null, refusedAt: null, refusedReason: null });
    // The student's own charge names no account.
    expect(JSON.stringify(shown)).not.toMatch(/test-student|test-admin|rc-/);

    // The administrator's page: the same sums as before, one more charge that waits, and it stands in front.
    const after = await board();
    expect(after.totals).toEqual(before.totals);
    expect(after.waiting).toBe(before.waiting + 1);
    const at = after.charges.findIndex((charge) => charge.id === ID);
    expect(at).toBeGreaterThanOrEqual(0);
    expect(after.charges[at]).toMatchObject({ studentName: "Test Student Three", place: PLACE, amountCents: AMOUNT, state: "overdue", paidAt: null, waiting: true, claimedAt: stored.claimedAt });
    expect(after.charges.slice(0, at).every((charge) => charge.waiting)).toBe(true);
    expect(after.charges.slice(at + 1).filter((charge) => !charge.waiting).length).toBe(after.charges.length - after.waiting);
  });
  it("FR-PAY-10: the press is logged and the office is told, with the place and the month and never the student", async () => {
    const [event, ...more] = await events("rent-payment-claimed", "test-student3");
    expect(more).toHaveLength(0);
    expect(event).toMatchObject({ outcome: "ok", actorRole: "student", targetType: "rent-charge", targetId: ID, detail: `Rent charge for ${MONTH} (${AMOUNT} cents): the student said it is paid. It waits for confirmation.` });
    const notices = await toldOffice();
    const receivers = notices.map((n) => n.userId);
    expect(receivers).toContain("test-admin");
    expect(new Set(receivers).size).toBe(receivers.length);
    for (const nobody of ["test-student3", "test-roomless1", "test-tech1", "test-warden", "test-cleaner"]) expect(receivers, nobody).not.toContain(nobody);
    for (const n of notices) {
      expect(n).toMatchObject({ title: "A student says a rent charge is paid", body: `${PLACE}: rent for ${MONTH}.`, link: "/admin/payments", read: false });
      expect(`${n.title} ${n.body}`).not.toMatch(/Test Student|test-student/);
    }
  });
  it("FR-PAY-10: a second press while the charge waits is refused", async () => {
    const before = (await row()).claimedAt;
    const res = await claim(student3);
    expect(res.status).toBe(409);
    expect(res.data.error).toBe("You already said that this charge is paid. The office has not answered yet.");
    expect((await row()).claimedAt).toBe(before);
    expect(await events("rent-payment-claimed", "test-student3")).toHaveLength(1);
    expect((await toldOffice()).filter((n) => n.userId === "test-admin")).toHaveLength(1);
  });
});

describe("the office's answer", () => {
  it("FR-PAY-11: only an administrator answers \"Money not received\", from this site, with a reason", async () => {
    const good = { action: "not-received", reason: REASON };
    for (const [name, cookie] of [["student", student3], ["technician", tech1], ["warden", warden], ["cleaner", cleaner]] as const) expect((await mark(cookie, good)).status, name).toBe(403);
    expect((await mark(undefined, good)).status).toBe(401);
    expect((await mark(admin, good, OTHER_SITE)).status).toBe(403);
    for (const bad of [{ action: "not-received" }, { action: "not-received", reason: "" }, { action: "not-received", reason: "no" }, { action: "not-received", reason: "x".repeat(201) }, { action: "not-received", reason: 7 }]) {
      expect((await mark(admin, bad)).status, JSON.stringify(bad).slice(0, 60)).toBe(400);
    }
    const stored = await row();
    expect(stored.claimRefusedAt ?? null).toBeNull();
    expect((await mine())?.waiting).toBe(true);
  });
  it("FR-PAY-11: the answer is stored with who gave it and why; the student reads the reason and never who answered", async () => {
    const res = await mark(admin, { action: "not-received", reason: `  ${REASON}  `, claimRefusedById: "test-student3", paidAt: "2026-01-01T00:00:00.000Z" });
    expect(res.status).toBe(200);
    expect(res.data).toEqual({ paidAt: null });
    const stored = await row();
    expect(stored).toMatchObject({ claimRefusedById: "test-admin", claimRefusedReason: REASON, amountCents: AMOUNT });
    expect(stored.paidAt ?? null).toBeNull();
    expect(stored.claimRefusedAt >= stored.claimedAt).toBe(true);

    const shown = await mine();
    expect(shown).toMatchObject({ state: "overdue", waiting: false, claimedAt: null, refusedAt: stored.claimRefusedAt, refusedReason: REASON, paidAt: null });
    expect(JSON.stringify(shown)).not.toMatch(/test-admin|Test Admin|claimRefusedById/);
    const line = (await board()).charges.find((charge) => charge.id === ID);
    expect(line).toMatchObject({ waiting: false, claimedAt: null, state: "overdue" });

    const marks = await events("rent-payment-marked", "test-admin");
    expect(marks).toHaveLength(1);
    expect(marks[0]).toMatchObject({ outcome: "ok", actorRole: "admin", subjectId: "test-student3", targetId: ID, detail: `Rent charge for ${MONTH} (${AMOUNT} cents): the office answered that the money was not received.` });
    // The log says what was done, never the text of the reason.
    expect(String(marks[0].detail)).not.toContain("transfer");
    const notices = await toldStudent("rent-claim-refused");
    expect(notices).toHaveLength(1);
    expect(notices[0]).toMatchObject({ title: "The office did not find your payment", body: `Rent for ${MONTH}. Open Payments to read why.`, link: "/student/payments", read: false });
    // An answer is given once.
    expect((await mark(admin, { action: "not-received", reason: REASON })).status).toBe(409);
  });
  it("FR-PAY-10: at most five presses in 24 hours: the next one is refused and the refusal is logged", async () => {
    // One real press is in the log. The others are written by the test itself, as if the student had pressed that often today.
    const at = new Date().toISOString();
    const fillers = Array.from({ length: CLAIMS_PER_DAY - 1 }, (_, i) => `claim-${RUN}-${i}`);
    const before = (await row()).claimedAt;
    try {
      for (const rowId of fillers) {
        await tablesDB.createRow({
          databaseId: DB, tableId: "security_events", rowId, permissions: [],
          data: { type: "rent-payment-claimed", outcome: "ok", actorId: "test-student3", actorRole: "student", subjectId: null, targetType: "rent-charge", targetId: null, detail: `${WORD} filler`, addressHash: null, createdAt: at },
        });
      }
      const res = await claim(student3);
      expect(res.status).toBe(429);
      expect(res.data.error).toBe(`"I have paid" can be pressed at most ${CLAIMS_PER_DAY} times in 24 hours. Please try again later.`);
      expect((await row()).claimedAt).toBe(before);
      expect((await mine())?.waiting).toBe(false);
      const refused = (await tablesDB.listRows({ databaseId: DB, tableId: "security_events", queries: [Query.equal("type", "rate-limited"), Query.equal("actorId", "test-student3"), Query.greaterThan("createdAt", RUN_STARTED), Query.limit(50)] })).rows;
      expect(refused.filter((e) => e.targetType === "rent-charge")).toHaveLength(1);
      expect(refused.find((e) => e.targetType === "rent-charge")).toMatchObject({ outcome: "refused", actorRole: "student", detail: `Daily limit of ${CLAIMS_PER_DAY} presses of "I have paid" reached.` });
    } finally {
      for (const rowId of fillers) await tablesDB.deleteRow({ databaseId: DB, tableId: "security_events", rowId }).catch(() => {});
    }
  });
  it("FR-PAY-10: after the answer the student can press again; FR-PAY-11: only the administrator's \"paid\" makes the charge paid, and the student is told", async () => {
    const again = await claim(student3);
    expect(again.status).toBe(200);
    // It waits again, and the old answer is no longer shown as the last word.
    expect(await mine()).toMatchObject({ waiting: true, refusedAt: null, refusedReason: null, state: "overdue", paidAt: null });
    expect((await row()).paidAt ?? null).toBeNull();

    const paid = await mark(admin, { action: "paid" });
    expect(paid.status).toBe(200);
    const stored = await row();
    expect(stored).toMatchObject({ paidById: "test-admin" });
    expect(new Date(stored.paidAt).getTime()).toBe(new Date(paid.data.paidAt).getTime());
    expect(await mine()).toMatchObject({ state: "paid", waiting: false, claimedAt: null, refusedAt: null, refusedReason: null, paidAt: stored.paidAt });
    expect((await board()).charges.find((charge) => charge.id === ID)).toMatchObject({ state: "paid", waiting: false });
    const notices = await toldStudent("rent-claim-confirmed");
    expect(notices).toHaveLength(1);
    expect(notices[0]).toMatchObject({ title: "Your payment was confirmed", body: `Rent for ${MONTH} is marked as paid.`, link: "/student/payments" });

    // A paid charge: nothing to say and nothing to answer.
    const pressed = await claim(student3);
    expect(pressed.status).toBe(409);
    expect(pressed.data.error).toBe("This charge is already marked as paid.");
    expect((await mark(admin, { action: "not-received", reason: REASON })).status).toBe(409);
  });
  it("FR-PAY-11: when the \"paid\" mark is taken back, the student's \"I have paid\" waits for an answer again", async () => {
    const res = await mark(admin, { action: "unpaid", reason: "Marked on the wrong charge. (Made up.)" });
    expect(res.status).toBe(200);
    expect(await mine()).toMatchObject({ state: "overdue", waiting: true, paidAt: null });
    expect((await board()).charges.find((charge) => charge.id === ID)).toMatchObject({ waiting: true, state: "overdue" });
    // No second notice "confirmed", and none to the office: nothing new was pressed.
    expect(await toldStudent("rent-claim-confirmed")).toHaveLength(1);
    expect((await toldOffice()).filter((n) => n.userId === "test-admin")).toHaveLength(2);
  });
  it("FR-PAY-10: a cancelled charge cannot be said to be paid: the student is not shown it at all", async () => {
    // Set by the test itself on its own charge, as if the office had answered and then cancelled the charge.
    const now = new Date().toISOString();
    await set({ claimRefusedAt: now, claimRefusedById: "test-admin", claimRefusedReason: REASON, cancelledAt: now, cancelledById: "test-admin", cancelReason: "A charge of the tests." });
    const res = await claim(student3);
    expect(res.status).toBe(404);
    expect(res.data.error).toBe("Charge not found.");
    expect(await mine()).toBeUndefined();
    expect((await mark(admin, { action: "not-received", reason: REASON })).status).toBe(409);
  });
});
