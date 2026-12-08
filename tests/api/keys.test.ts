/**
 * Keys (Group D of the owner's order of 2026-12-07, item 12), tested
 * against the running application (Appwrite backend). Run with:
 *   npm run test:api -- tests/api/keys.test.ts
 *
 * Test accounts only. The test warden, who runs Dormitory A, handles the
 * key of bed A of room 412, where the fourth test student lives alone.
 * No key of a bed where a real student lives is touched. A replacement
 * tells every administrator, also a real one; those notices are found by
 * their kind and removed.
 *
 * Afterwards the file removes the key events and fees it made, the
 * notices of the run and the log entries of the run.
 * Requirements FR-WAR-13, FR-WAR-14, FR-WAR-17 and FR-PAY-12 (docs/keys.md).
 */
import { Query } from "node-appwrite";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { KeyBoard, KeyFees, MyKeyFee, OfficeKeyFee } from "../../lib/keys";
import { SETTINGS } from "../../lib/settings";
import { RUN_STARTED, call, persistently, removeTestEvents, signIn, tablesDB } from "./helpers";

const DB = "dfrmms";
const OTHER_SITE = "https://evil.example";
const TEST_STUDENTS = ["test-student1", "test-student2", "test-student3", "test-student4"];
const NOTICE_TYPES = ["key-fee", "key-fee-new", "key-fee-paid", "key-fee-cancelled"];
const ROOM = "412";
const STAY_OF_FOURTH = "alloc-test-student4";
const STAY_OF_FIRST = "alloc-test-student1";
const FEE = SETTINGS.keyReplacementFeeCents;
const REASON = "The key was found again. (A made-up reason of the tests.)";
let student1 = "", student4 = "", tech1 = "", admin = "", warden = "", cleaner = "";
let bedA = "", bedB = "", bedOfOtherDormitory = "";
let firstFee = "", secondFee = "";

const all = async (tableId: string, queries: string[] = []) => (await tablesDB.listRows({ databaseId: DB, tableId, queries: [...queries, Query.limit(500)] })).rows;
const drop = (tableId: string, rowId: string) => tablesDB.deleteRow({ databaseId: DB, tableId, rowId }).catch(() => {});
const change = (cookie: string | undefined, body: Record<string, unknown>, origin?: string) => call("/api/keys", { method: "POST", cookie, body, origin });
const board = async () => (await call("/api/keys", { cookie: warden })).data as KeyBoard;
const room = async () => (await board()).rooms.find((r) => r.number === ROOM)!;
const bed = async (bedId: string) => (await room()).beds.find((b) => b.bedId === bedId)!;
const fees = (cookie: string | undefined) => call("/api/keys/fees", { cookie });
const mark = (cookie: string | undefined, id: string, body: Record<string, unknown>, origin?: string) => call(`/api/keys/fees/${id}`, { method: "PATCH", cookie, body, origin });
const keyEvents = () => all("key_events", [Query.equal("byId", "test-warden"), Query.orderAsc("createdAt")]);
const feeRows = () => all("key_fees", [Query.equal("studentId", TEST_STUDENTS), Query.orderAsc("createdAt")]);
const events = async (type: string, actorId: string) => all("security_events", [Query.equal("type", type), Query.equal("actorId", actorId), Query.greaterThan("createdAt", RUN_STARTED), Query.orderAsc("createdAt")]);
const notices = async (type: string, userId?: string) => all("notifications", [Query.equal("type", type), ...(userId ? [Query.equal("userId", userId)] : []), Query.greaterThan("createdAt", RUN_STARTED)]);

async function cleanUp() {
  for (const event of await all("key_events", [Query.equal("studentId", TEST_STUDENTS)])) await drop("key_events", event.$id);
  for (const fee of await feeRows()) await drop("key_fees", fee.$id);
  for (const notice of await all("notifications", [Query.equal("type", NOTICE_TYPES), Query.greaterThan("createdAt", RUN_STARTED)])) await drop("notifications", notice.$id);
}

beforeAll(async () => {
  [student1, student4, tech1, admin, warden, cleaner] = await Promise.all(["student1", "student4", "tech1", "admin", "warden", "cleaner"].map((name) => signIn(name)));
  await persistently(cleanUp);
  const beds = await all("beds", [Query.equal("roomId", "room-dormitory-a-412")]);
  bedA = beds.find((b) => b.letter === "A")!.$id;
  bedB = beds.find((b) => b.letter === "B")!.$id;
  bedOfOtherDormitory = (await all("beds", [Query.equal("roomId", "room-dormitory-b-117")]))[0].$id;
}, 120_000);

afterAll(async () => {
  await persistently(cleanUp);
  await persistently(() => removeTestEvents(RUN_STARTED));
});

describe("keys: the warden's board", () => {
  it("FR-WAR-13: only the warden reads the board and changes a key, from this site", async () => {
    const good = { action: "hand-over", bedId: bedA, allocationId: STAY_OF_FOURTH };
    for (const [name, cookie] of [["student", student4], ["technician", tech1], ["cleaner", cleaner], ["administrator", admin]] as const) {
      expect((await call("/api/keys", { cookie })).status, name).toBe(403);
      expect((await change(cookie, good)).status, name).toBe(403);
    }
    expect((await call("/api/keys")).status).toBe(401);
    expect((await change(undefined, good)).status).toBe(401);
    expect((await change(warden, good, OTHER_SITE)).status).toBe(403);
    for (const bad of [{}, { action: "delete", bedId: bedA }, { action: "hand-over", bedId: bedA }, { action: "take-back" }, { action: "replace", bedId: "../x" }]) {
      expect((await change(warden, bad)).status, JSON.stringify(bad)).toBe(400);
    }
    expect(await keyEvents()).toHaveLength(0);
  });

  it("FR-WAR-13: the board lists the rooms and beds of the warden's dormitory; a bed without events has its key at the office", async () => {
    const seen = await board();
    expect(seen.dormitory).toBe("Dormitory A");
    expect(seen.feeCents).toBe(FEE);
    const mine = seen.rooms.find((r) => r.number === ROOM)!;
    expect(mine.beds.map((b) => [b.letter, b.withStudent, b.copy, b.holderName])).toEqual([["A", false, 1, null], ["B", false, 1, null]]);
    // The student of the room has no bed chosen, so the key of either bed can go to them. They are named, and chosen by their stay.
    for (const b of mine.beds) expect(b.receivers).toEqual([{ allocationId: STAY_OF_FOURTH, name: "Test Student Four" }]);
    expect(seen.withStudents + seen.atOffice).toBe(seen.rooms.reduce((sum, r) => sum + r.beds.length, 0));
    // No field of the board carries the ID of an account, and no e-mail address.
    expect(JSON.stringify(seen)).not.toMatch(/"(residentId|studentId|holderId|byId|dormitoryId)"|@/);
  });

  it("FR-WAR-17: a bed of another dormitory is \"not found\", and a student of another room cannot get the key", async () => {
    for (const action of ["take-back", "replace"]) expect((await change(warden, { action, bedId: bedOfOtherDormitory })).status, action).toBe(404);
    expect((await change(warden, { action: "hand-over", bedId: bedOfOtherDormitory, allocationId: "alloc-test-student2" })).status).toBe(404);
    expect((await change(warden, { action: "hand-over", bedId: "no-such-bed", allocationId: STAY_OF_FOURTH })).status).toBe(404);
    const wrongRoom = await change(warden, { action: "hand-over", bedId: bedA, allocationId: STAY_OF_FIRST });
    expect(wrongRoom.status).toBe(409);
    expect(wrongRoom.data.error).toBe("This student does not live in this room today.");
    expect((await board()).rooms.some((r) => r.beds.some((b) => b.bedId === bedOfOtherDormitory))).toBe(false);
    expect(await keyEvents()).toHaveLength(0);
  });

  it("FR-WAR-13: a key at the office cannot be taken back or replaced", async () => {
    const back = await change(warden, { action: "take-back", bedId: bedA });
    expect(back.status).toBe(409);
    expect(back.data.error).toBe("This key is at the office. There is nothing to take back.");
    const lost = await change(warden, { action: "replace", bedId: bedA });
    expect(lost.status).toBe(409);
    expect(lost.data.error).toBe("This key is at the office. A replacement is given to the student who lost the key.");
    expect(await feeRows()).toHaveLength(0);
  });

  it("FR-WAR-13: the warden hands the key over; the board then says who has it, and one student gets one key", async () => {
    // The request also carries a student and a dormitory of its own: both are ignored.
    const handed = await change(warden, { action: "hand-over", bedId: bedA, allocationId: STAY_OF_FOURTH, studentId: "test-student1", dormitoryId: "dorm-dormitory-b" });
    expect(handed.status).toBe(201);
    expect(handed.data).toEqual({ type: "handed-over", copy: 1, feeCents: null });
    const [stored] = await keyEvents();
    expect([stored.bedId, stored.roomId, stored.dormitoryId, stored.type, stored.studentId, stored.copy, stored.byId]).toEqual([bedA, "room-dormitory-a-412", "dorm-dormitory-a", "handed-over", "test-student4", 1, "test-warden"]);
    expect(stored.$permissions).toEqual([]);
    expect(await bed(bedA)).toMatchObject({ withStudent: true, holderName: "Test Student Four", copy: 1, receivers: [] });
    // The same key cannot be handed over twice, and the same student cannot get the key of the other bed.
    const twice = await change(warden, { action: "hand-over", bedId: bedA, allocationId: STAY_OF_FOURTH });
    expect(twice.status).toBe(409);
    expect(twice.data.error).toBe("This key is already with a student. Take it back first.");
    expect((await bed(bedB)).receivers).toEqual([]);
    const second = await change(warden, { action: "hand-over", bedId: bedB, allocationId: STAY_OF_FOURTH });
    expect(second.status).toBe(409);
    expect(second.data.error).toBe("This student already has a key. Take it back first.");
    // The log says the room, the bed and the copy, never a name.
    const logged = await events("key-changed", "test-warden");
    expect(logged.map((e) => [e.detail, e.subjectId, e.targetId])).toEqual([["Key of Room 412, bed A handed over (copy 1).", "test-student4", bedA]]);
    expect((await board()).recent[0]).toMatchObject({ type: "handed-over", place: "Room 412, bed A", studentName: "Test Student Four", copy: 1 });
  });
});

describe("keys: a lost key and its fee", () => {
  it("FR-WAR-14: a replacement gives the student the next copy and a fee, in one step; the student and the office are told", async () => {
    const replaced = await change(warden, { action: "replace", bedId: bedA });
    expect(replaced.status).toBe(201);
    expect(replaced.data).toEqual({ type: "replaced", copy: 2, feeCents: FEE });
    // The fee is read first, so that the later tests know it even when the read of the board below fails.
    const rows = await feeRows();
    expect(rows).toHaveLength(1);
    firstFee = rows[0].$id;
    expect(await bed(bedA)).toMatchObject({ withStudent: true, holderName: "Test Student Four", copy: 2 });
    const event = (await keyEvents()).find((e) => e.type === "replaced")!;
    expect([rows[0].studentId, rows[0].amountCents, rows[0].keyEventId, rows[0].createdById, rows[0].paidAt ?? null, rows[0].cancelledAt ?? null]).toEqual(["test-student4", FEE, event.$id, "test-warden", null, null]);
    expect(rows[0].$permissions).toEqual([]);
    expect(await notices("key-fee", "test-student4")).toHaveLength(1);
    // Every administrator is told the place and the amount, never who.
    const office = await notices("key-fee-new");
    expect(office.length).toBeGreaterThanOrEqual(1);
    expect(office.every((n) => n.body === "Room 412, bed A: a fee of 10.00 EUR waits on the Payments page.")).toBe(true);
    expect((await events("key-changed", "test-warden")).map((e) => e.detail)).toContain("Key of Room 412, bed A replaced after a loss (copy 2).");
  });

  it("FR-PAY-12: the student reads their own fee; the office reads it with the name; nobody else reads any", async () => {
    const own = await fees(student4);
    expect(own.status).toBe(200);
    const mine = own.data as KeyFees<MyKeyFee>;
    expect(mine.openCents).toBe(FEE);
    expect(mine.fees).toHaveLength(1);
    expect(mine.fees[0]).toMatchObject({ id: firstFee, amountCents: FEE, state: "open", place: "Dormitory A · Room 412, bed A", paidAt: null, cancelReason: null });
    expect(JSON.stringify(mine)).not.toMatch(/studentId|createdById|paidById|studentName|test-student|test-warden|@/);
    // Another student has no fee.
    expect(((await fees(student1)).data as KeyFees<MyKeyFee>).fees).toEqual([]);
    const office = (await fees(admin)).data as KeyFees<OfficeKeyFee>;
    expect(office.fees.find((f) => f.id === firstFee)).toMatchObject({ studentName: "Test Student Four", state: "open", amountCents: FEE });
    expect(JSON.stringify(office)).not.toMatch(/"(studentId|createdById|paidById)"|@/);
    for (const [name, cookie] of [["warden", warden], ["technician", tech1], ["cleaner", cleaner]] as const) expect((await fees(cookie)).status, name).toBe(403);
    expect((await fees(undefined)).status).toBe(401);
  });

  it("FR-PAY-12: only an administrator marks a fee, from this site; a cancellation needs a reason", async () => {
    for (const [name, cookie] of [["student", student4], ["warden", warden], ["technician", tech1], ["cleaner", cleaner]] as const) expect((await mark(cookie, firstFee, { action: "paid" })).status, name).toBe(403);
    expect((await mark(undefined, firstFee, { action: "paid" })).status).toBe(401);
    expect((await mark(admin, firstFee, { action: "paid" }, OTHER_SITE)).status).toBe(403);
    for (const bad of [{}, { action: "delete" }, { action: "cancel" }, { action: "cancel", reason: "no" }]) expect((await mark(admin, firstFee, bad)).status, JSON.stringify(bad)).toBe(400);
    expect((await mark(admin, "no-such-fee", { action: "paid" })).status).toBe(404);
    const stored = (await feeRows())[0];
    expect([stored.paidAt ?? null, stored.cancelledAt ?? null]).toEqual([null, null]);
  });

  it("FR-PAY-12: the administrator marks the fee as paid, once; the student is told", async () => {
    const paid = await mark(admin, firstFee, { action: "paid" });
    expect(paid.status).toBe(200);
    expect(paid.data).toEqual({ state: "paid" });
    const stored = (await feeRows())[0];
    expect([!!stored.paidAt, stored.paidById, stored.cancelledAt ?? null]).toEqual([true, "test-admin", null]);
    for (const body of [{ action: "paid" }, { action: "cancel", reason: REASON }]) {
      const again = await mark(admin, firstFee, body);
      expect(again.status).toBe(409);
      expect(again.data.error).toBe("This fee is already marked as paid.");
    }
    const mine = (await fees(student4)).data as KeyFees<MyKeyFee>;
    expect([mine.openCents, mine.fees[0].state]).toEqual([0, "paid"]);
    expect(await notices("key-fee-paid", "test-student4")).toHaveLength(1);
    const logged = await events("key-fee-marked", "test-admin");
    expect(logged.map((e) => [e.detail, e.subjectId, e.targetId])).toEqual([["Key replacement fee of 10.00 EUR marked as paid.", "test-student4", firstFee]]);
  });

  it("FR-PAY-12: a second fee is cancelled with a reason that the student reads; the reason is not in the log", async () => {
    const replaced = await change(warden, { action: "replace", bedId: bedA });
    expect(replaced.status).toBe(201);
    expect(replaced.data.copy).toBe(3);
    const rows = await feeRows();
    expect(rows).toHaveLength(2);
    secondFee = rows.find((r) => r.$id !== firstFee)!.$id;
    const cancelled = await mark(admin, secondFee, { action: "cancel", reason: REASON });
    expect(cancelled.status).toBe(200);
    expect(cancelled.data).toEqual({ state: "cancelled" });
    const again = await mark(admin, secondFee, { action: "paid" });
    expect(again.status).toBe(409);
    expect(again.data.error).toBe("This fee is already cancelled.");
    const mine = (await fees(student4)).data as KeyFees<MyKeyFee>;
    expect(mine.openCents).toBe(0);
    expect(mine.fees.find((f) => f.id === secondFee)).toMatchObject({ state: "cancelled", cancelReason: REASON });
    // Nothing is deleted: both fees are still there.
    expect(await feeRows()).toHaveLength(2);
    const logged = await events("key-fee-marked", "test-admin");
    expect(logged.map((e) => e.detail)).toContain("Key replacement fee of 10.00 EUR cancelled, with a reason.");
    expect(JSON.stringify(logged)).not.toContain("found again");
  });

  it("FR-WAR-13: the warden takes the key back; the copy is remembered and the events were only added", async () => {
    const back = await change(warden, { action: "take-back", bedId: bedA });
    expect(back.status).toBe(201);
    expect(back.data).toEqual({ type: "taken-back", copy: 3, feeCents: null });
    expect(await bed(bedA)).toMatchObject({ withStudent: false, holderName: null, copy: 3, receivers: [{ allocationId: STAY_OF_FOURTH, name: "Test Student Four" }] });
    expect((await keyEvents()).map((e) => [e.type, e.copy])).toEqual([["handed-over", 1], ["replaced", 2], ["replaced", 3], ["taken-back", 3]]);
    // A key that is back at the office makes no fee.
    expect(await feeRows()).toHaveLength(2);
    expect((await board()).recent.slice(0, 4).map((e) => e.type)).toEqual(["taken-back", "replaced", "replaced", "handed-over"]);
  });
});
