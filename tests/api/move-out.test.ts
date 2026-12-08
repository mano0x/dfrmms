/**
 * Moving out (Group C of the owner's order of 2026-12-07, item 9), tested
 * against the running application (Appwrite backend). Run with:
 *   npm run test:api -- tests/api/move-out.test.ts
 *
 * Test accounts only. The third test student asks to move out on a day
 * ten days ahead; that request can only be refused, so the stay and the
 * account of the test student are never changed (the file compares them
 * before and after).
 *
 * A confirmation ends a stay and suspends an account. It is tested with a
 * made-up student (an e-mail address that starts with
 * dfrmms.stutest.moveout.) in a dormitory of this file's own, named
 * MOVE-TEST. Afterwards the file removes all of it with the server key:
 * the requests, the made-up student with stay and notifications, the
 * dormitory with its room and beds, the notices to administrators (every
 * administrator is told, also a real one; those rows are found by their
 * text) and the log entries of the run.
 * Requirements FR-STU-18 and FR-STU-19 (docs/move-out.md).
 */
import { ID, Query } from "node-appwrite";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { today } from "../../lib/accommodation";
import { bedIdOf } from "../../lib/bed-plan";
import type { MoveOutBoard, MyMoveOutState } from "../../lib/move-out";
import { RUN_STARTED, call, persistently, removeTestEvents, signIn, tablesDB, users } from "./helpers";

const DB = "dfrmms";
const OTHER_SITE = "https://evil.example";
const MARK = "MOVE-TEST";
const RUN = Date.now().toString(36);
const EMAIL_PREFIX = "dfrmms.stutest.moveout.";
const EMAIL = `${EMAIL_PREFIX}${RUN}@example.com`;
const TODAY = today();
const day = (offset: number) => {
  const d = new Date(`${TODAY}T00:00:00.000Z`);
  d.setUTCDate(d.getUTCDate() + offset);
  return d.toISOString().slice(0, 10);
};
const LATER = day(10);
const REASON = "The contract runs until June. (A made-up reason of the tests.)";
let student3 = "", student1 = "", roomless = "", tech1 = "", admin = "", warden = "", cleaner = "";
let dormId = "", typeId = "", roomId = "";
let madeUp = "", madeUpStay = "", madeUpRequest = "";
let id = "";
let stayBefore = "";
const createdIds: string[] = [];

const all = async (tableId: string, queries: string[] = []) => (await tablesDB.listRows({ databaseId: DB, tableId, queries: [...queries, Query.limit(500)] })).rows;
const drop = (tableId: string, rowId: string) => tablesDB.deleteRow({ databaseId: DB, tableId, rowId }).catch(() => {});
const ask = (cookie: string | undefined, body: Record<string, unknown>, origin?: string) => call("/api/move-out", { method: "POST", cookie, body, origin });
const decide = (cookie: string | undefined, requestId: string, body: Record<string, unknown>, origin?: string) => call(`/api/move-out/${requestId}`, { method: "PATCH", cookie, body, origin });
const mine = async (cookie: string) => (await call("/api/move-out/mine", { cookie })).data as MyMoveOutState;
const board = async () => (await call("/api/move-out", { cookie: admin })).data as MoveOutBoard;
const row = (requestId: string) => tablesDB.getRow({ databaseId: DB, tableId: "move_out_requests", rowId: requestId });
const staysOf = (studentId: string) => all("allocations", [Query.equal("residentId", studentId)]);
const stayOfThird = async () => JSON.stringify((await staysOf("test-student3")).map((s) => [s.$id, s.roomId, s.bedId ?? null, s.startDate, s.endDate ?? null, s.status]).sort());
const events = async (type: string, actorId: string) => all("security_events", [Query.equal("type", type), Query.equal("actorId", actorId), Query.greaterThan("createdAt", RUN_STARTED), Query.orderAsc("createdAt")]);
const notices = async (type: string) => all("notifications", [Query.equal("type", type), Query.greaterThan("createdAt", RUN_STARTED)]);

/** Remove everything this file creates: the requests, the made-up student and the dormitory named MOVE-TEST. */
async function cleanUp() {
  const made = await all("users", [Query.startsWith("email", EMAIL_PREFIX)]);
  const ids = [...new Set([...made.map((p) => p.$id as string), ...createdIds])];
  for (const request of await all("move_out_requests", [Query.equal("studentId", ["test-student3", "test-student1", "test-roomless1", ...ids])])) await drop("move_out_requests", request.$id);
  for (const studentId of ids) {
    for (const s of await staysOf(studentId)) await drop("allocations", s.$id);
    for (const n of await all("notifications", [Query.equal("userId", studentId)])) await drop("notifications", n.$id);
    await drop("users", studentId);
    await users.delete({ userId: studentId }).catch(() => users.delete({ userId: studentId }).catch(() => {}));
    if (await users.get({ userId: studentId }).then(() => true, () => false)) throw new Error("The made-up student could not be removed.");
  }
  const dormitories = (await all("dormitories")).filter((d) => String(d.name).startsWith(MARK));
  const rooms = dormitories.length ? await all("rooms", [Query.equal("dormitoryId", dormitories.map((d) => d.$id))]) : [];
  if (rooms.length) {
    for (const s of await all("allocations", [Query.equal("roomId", rooms.map((r) => r.$id))])) await drop("allocations", s.$id);
    for (const bed of await all("beds", [Query.equal("roomId", rooms.map((r) => r.$id))])) await drop("beds", bed.$id);
  }
  for (const r of rooms) await drop("rooms", r.$id);
  for (const d of dormitories) await drop("dormitories", d.$id);
  for (const t of (await all("room_types")).filter((t) => String(t.name).startsWith(MARK))) await drop("room_types", t.$id);
  // The notices of the run: to the test student, and to every administrator about the two places of this file.
  for (const n of await all("notifications", [Query.equal("type", "move-out-refused"), Query.equal("userId", "test-student3")])) await drop("notifications", n.$id);
  for (const n of await all("notifications", [Query.equal("type", "move-out-new")])) {
    if (String(n.body ?? "").startsWith("Dormitory A · 310: on ") || String(n.body ?? "").startsWith(MARK)) await drop("notifications", n.$id);
  }
  return ids;
}

beforeAll(async () => {
  [student3, student1, roomless, tech1, admin, warden, cleaner] = await Promise.all([
    signIn("student3"), signIn("student1"), signIn("roomless1"), signIn("tech1"), signIn("admin"), signIn("warden"), signIn("cleaner"),
  ]);
  await cleanUp(); // leftovers from an interrupted run
  stayBefore = await stayOfThird();
  const post = (path: string, body: unknown) => call(path, { method: "POST", cookie: admin, body });
  dormId = (await post("/api/accommodation/dormitories", { name: `${MARK} House ${RUN}`, address: "Made-up street 2" })).data.dormitory.id;
  typeId = (await post("/api/accommodation/room-types", { name: `${MARK} Double ${RUN}` })).data.roomType.id;
  roomId = (await post("/api/accommodation/rooms", { dormitoryId: dormId, number: "601", floor: 6, roomTypeId: typeId, capacity: 2 })).data.room.id;
  const made = await post("/api/students", { name: `${MARK} Student`, studentNumber: `m${RUN}`, email: EMAIL, password: `Begin-${RUN}-Mo7!`, roomId, bedId: bedIdOf(roomId, "A"), startDate: TODAY });
  if (made.status !== 201) throw new Error(`The made-up student could not be created (HTTP ${made.status}).`);
  madeUp = made.data.student.id as string;
  createdIds.push(madeUp);
  madeUpStay = (await staysOf(madeUp))[0].$id as string;
});
afterAll(async () => {
  let ids: string[] = [];
  await persistently(async () => { ids = await cleanUp(); });
  await persistently(() => removeTestEvents(RUN_STARTED, ids));
});

describe("\"I am moving out\"", () => {
  it("FR-STU-18: only a student asks, from this site, with a real day that is not in the past", async () => {
    const good = { date: LATER };
    for (const [name, cookie] of [["technician", tech1], ["warden", warden], ["cleaner", cleaner], ["administrator", admin]] as const) expect((await ask(cookie, good)).status, name).toBe(403);
    expect((await ask(undefined, good)).status).toBe(401);
    expect((await ask(student3, good, OTHER_SITE)).status).toBe(403);
    for (const bad of [{}, { date: "" }, { date: "tomorrow" }, { date: "2026-02-30" }, { date: 20261220 }, { date: null }]) expect((await ask(student3, bad)).status, JSON.stringify(bad)).toBe(400);
    const past = await ask(student3, { date: day(-1) });
    expect(past.status).toBe(400);
    expect(past.data.error).toBe("The day of moving out cannot be in the past.");
    expect((await ask(student3, { date: day(400) })).status).toBe(400);
    expect(await all("move_out_requests", [Query.equal("studentId", "test-student3")])).toHaveLength(0);
  });
  it("FR-STU-18: a student without a room has nothing to move out of", async () => {
    const res = await ask(roomless, { date: LATER });
    expect(res.status).toBe(409);
    expect(res.data.error).toBe("You have no room at the moment, so there is nothing to move out of.");
    expect(await mine(roomless)).toEqual({ hasStay: false, place: "", stayEnds: null, latest: null });
  });
  it("FR-STU-18: the request is stored with the student and their stay from the server's records, whatever the form says", async () => {
    const before = await mine(student3);
    expect(before).toMatchObject({ hasStay: true, place: "Dormitory A · 310", latest: null });
    const res = await ask(student3, { date: LATER, studentId: "test-student1", allocationId: madeUpStay, place: "Dormitory Z · 999", status: "confirmed", decidedById: "test-admin", dormitoryId: "made-up" });
    expect(res.status).toBe(201);
    id = res.data.id as string;
    expect(id).toMatch(/^[A-Za-z0-9._-]{1,36}$/);
    const stored = await row(id);
    const [stay] = (await staysOf("test-student3")).filter((s) => s.status === "active");
    expect(stored).toMatchObject({ studentId: "test-student3", allocationId: stay.$id, dormitoryId: stay.dormitoryId, place: "Dormitory A · 310", moveOutDate: LATER, status: "waiting" });
    expect(stored.decidedAt ?? null).toBeNull();
    expect(stored.decidedById ?? null).toBeNull();
    expect(stored.reason ?? null).toBeNull();
    expect(stored.$permissions).toEqual([]);
    expect(Math.abs(Date.now() - new Date(stored.createdAt).getTime())).toBeLessThan(5 * 60_000);
  });
  it("FR-STU-18: sending is logged, and every administrator is told the place and the day, never who", async () => {
    const [event, ...more] = await events("move-out-requested", "test-student3");
    expect(more).toHaveLength(0);
    expect(event).toMatchObject({ outcome: "ok", actorRole: "student", targetType: "move-out", targetId: id, detail: `Request to move out on ${LATER} sent.` });
    const told = (await notices("move-out-new")).filter((n) => n.body === `Dormitory A · 310: on ${LATER}.`);
    expect(told.map((n) => n.userId)).toContain("test-admin");
    for (const n of told) expect(n).toMatchObject({ title: "A student wants to move out", link: "/admin/requests", read: false });
    expect(told.some((n) => String(n.userId).startsWith("test-student") || n.userId === "test-warden" || n.userId === "test-tech1")).toBe(false);
  });
  it("FR-STU-18: only one request waits at a time", async () => {
    const res = await ask(student3, { date: day(12) });
    expect(res.status).toBe(409);
    expect(res.data.error).toBe("You already have a request that waits for an answer.");
    expect(await all("move_out_requests", [Query.equal("studentId", "test-student3")])).toHaveLength(1);
  });
  it("FR-STU-18: the student sees their own request, with no ID of an account; another student does not see it", async () => {
    const res = await call("/api/move-out/mine", { cookie: student3 });
    expect(res.headers.get("cache-control")).toBe("no-store");
    const own = res.data as MyMoveOutState;
    expect(own.latest).toMatchObject({ id, moveOutDate: LATER, place: "Dormitory A · 310", status: "waiting", decidedAt: null, reason: null });
    expect(Object.keys(own.latest!).sort()).toEqual(["createdAt", "decidedAt", "id", "moveOutDate", "place", "reason", "status"]);
    expect(JSON.stringify(own)).not.toMatch(/test-student|studentId|allocationId|decidedById/);
    expect((await mine(student1)).latest).toBeNull();
    // A request cannot ask for somebody else's.
    expect(((await call("/api/move-out/mine?studentId=test-student3", { cookie: student1 })).data as MyMoveOutState).latest).toBeNull();
    for (const [name, cookie] of [["technician", tech1], ["warden", warden], ["cleaner", cleaner], ["administrator", admin]] as const) expect((await call("/api/move-out/mine", { cookie })).status, name).toBe(403);
    expect((await call("/api/move-out/mine", {})).status).toBe(401);
  });
});

describe("the office decides", () => {
  it("FR-STU-19: only an administrator sees all requests, with the student's name and room and no ID or e-mail address", async () => {
    for (const [name, cookie] of [["student", student3], ["technician", tech1], ["warden", warden], ["cleaner", cleaner]] as const) expect((await call("/api/move-out", { cookie })).status, name).toBe(403);
    expect((await call("/api/move-out", {})).status).toBe(401);
    const list = await board();
    const shown = list.requests.find((one) => one.id === id);
    expect(shown).toMatchObject({ studentName: "Test Student Three", place: "Dormitory A · 310", moveOutDate: LATER, status: "waiting", canConfirm: false, decidedByName: null });
    expect(list.waiting).toBeGreaterThanOrEqual(1);
    // What waits stands before what is decided.
    const firstDecided = list.requests.findIndex((one) => one.status !== "waiting");
    if (firstDecided >= 0) expect(list.requests.slice(firstDecided).every((one) => one.status !== "waiting")).toBe(true);
    expect(JSON.stringify(list)).not.toMatch(/test-student|test-admin|studentId|allocationId|decidedById|@example\.com/);
  });
  it("FR-STU-19: only an administrator decides, from this site; a refusal needs a reason; a request that does not exist is not found", async () => {
    const refuse = { action: "refuse", reason: REASON };
    for (const [name, cookie] of [["student", student3], ["technician", tech1], ["warden", warden], ["cleaner", cleaner]] as const) {
      expect((await decide(cookie, id, refuse)).status, name).toBe(403);
      expect((await decide(cookie, id, { action: "confirm" })).status, name).toBe(403);
    }
    expect((await decide(undefined, id, refuse)).status).toBe(401);
    expect((await decide(admin, id, refuse, OTHER_SITE)).status).toBe(403);
    for (const bad of [{}, { action: "refuse" }, { action: "refuse", reason: "no" }, { action: "refuse", reason: "x".repeat(201) }, { action: "delete" }, { action: 1 }]) {
      expect((await decide(admin, id, bad)).status, JSON.stringify(bad).slice(0, 40)).toBe(400);
    }
    for (const none of ["no-such-request", "bad%20id"]) expect((await decide(admin, none, refuse)).status, none).toBe(404);
    for (const method of ["DELETE", "PUT", "POST"]) expect((await call(`/api/move-out/${id}`, { method, cookie: admin })).status, method).toBe(405);
    expect(await row(id)).toMatchObject({ status: "waiting" });
  });
  it("FR-STU-19: a request cannot be confirmed before the day of moving out", async () => {
    const res = await decide(admin, id, { action: "confirm" });
    expect(res.status).toBe(409);
    expect(res.data.error).toBe(`This can be confirmed from ${LATER} on. Confirming ends the stay and suspends the account at once.`);
    expect(await row(id)).toMatchObject({ status: "waiting" });
    expect(await stayOfThird()).toBe(stayBefore);
    expect((await users.get({ userId: "test-student3" })).status).toBe(true);
  });
  it("FR-STU-19: a refusal is stored with who refused, when and why; the student reads the reason and is told; nothing else changes", async () => {
    const res = await decide(admin, id, { action: "refuse", reason: `  ${REASON}  `, decidedById: "test-student1", status: "confirmed", studentId: "test-student1" });
    expect(res.status).toBe(200);
    expect(res.data).toEqual({ status: "refused", suspended: false });
    const stored = await row(id);
    expect(stored).toMatchObject({ studentId: "test-student3", status: "refused", decidedById: "test-admin", reason: REASON, moveOutDate: LATER });
    expect(Math.abs(Date.now() - new Date(stored.decidedAt).getTime())).toBeLessThan(5 * 60_000);

    const own = await mine(student3);
    expect(own).toMatchObject({ hasStay: true, place: "Dormitory A · 310" });
    expect(own.latest).toMatchObject({ id, status: "refused", reason: REASON });
    // The student is not told which administrator refused.
    expect(JSON.stringify(own)).not.toMatch(/Test Admin|test-admin|decidedBy/);
    expect((await board()).requests.find((one) => one.id === id)).toMatchObject({ status: "refused", reason: REASON, decidedByName: "Test Administrator" });

    const [event, ...more] = await events("move-out-decided", "test-admin");
    expect(more).toHaveLength(0);
    expect(event).toMatchObject({ outcome: "ok", actorRole: "admin", subjectId: "test-student3", targetType: "move-out", targetId: id, detail: `Request to move out on ${LATER} refused, with a reason.` });
    // The reason is on the request, not in the log and not in the notice.
    expect(String(event.detail)).not.toContain("contract");
    const told = (await notices("move-out-refused")).filter((n) => n.userId === "test-student3");
    expect(told).toHaveLength(1);
    expect(told[0]).toMatchObject({ title: "Your request to move out was refused", body: "Open My profile to read the reason.", link: "/student/profile", read: false });

    // The stay and the account of the test student are as they were.
    expect(await stayOfThird()).toBe(stayBefore);
    expect((await users.get({ userId: "test-student3" })).status).toBe(true);
    expect((await tablesDB.getRow({ databaseId: DB, tableId: "users", rowId: "test-student3" })).suspendedAt ?? null).toBeNull();
  });
  it("FR-STU-19: a request is decided once", async () => {
    for (const body of [{ action: "confirm" }, { action: "refuse", reason: "A second answer." }]) {
      const res = await decide(admin, id, body);
      expect(res.status, body.action).toBe(409);
      expect(res.data.error).toBe("This request already has an answer.");
    }
    expect((await row(id)).reason).toBe(REASON);
    expect(await events("move-out-decided", "test-admin")).toHaveLength(1);
  });
});

describe("a confirmation", () => {
  it("FR-STU-19: on confirmation the stay ends, the bed is free and the account is suspended", async () => {
    // The made-up student lives in the room of this file since today. Their request for today is put into the table with the
    // server key, as if they had sent it (a new account must first choose its own password before it can use the application).
    madeUpRequest = ID.unique();
    await tablesDB.createRow({
      databaseId: DB, tableId: "move_out_requests", rowId: madeUpRequest, permissions: [],
      data: { studentId: madeUp, allocationId: madeUpStay, dormitoryId: dormId, place: `${MARK} House ${RUN} · 601`, moveOutDate: TODAY, status: "waiting", createdAt: new Date().toISOString() },
    });
    expect((await board()).requests.find((one) => one.id === madeUpRequest)).toMatchObject({ studentName: `${MARK} Student`, status: "waiting", canConfirm: true });
    expect((await users.get({ userId: madeUp })).status).toBe(true);
    const roomBefore = ((await call("/api/accommodation", { cookie: admin })).data.rooms as { id: string; occupiedToday: number }[]).find((r) => r.id === roomId);
    expect(roomBefore?.occupiedToday).toBe(1);

    const res = await decide(admin, madeUpRequest, { action: "confirm", reason: "ignored", studentId: "test-student3", allocationId: "made-up" });
    expect(res.status).toBe(200);
    expect(res.data).toEqual({ status: "confirmed", suspended: true });

    // The request: confirmed, by whom and when.
    const stored = await row(madeUpRequest);
    expect(stored).toMatchObject({ studentId: madeUp, status: "confirmed", decidedById: "test-admin" });
    expect(stored.reason ?? null).toBeNull();
    // The stay: ended on the day of moving out. Nothing is deleted.
    const [stay, ...others] = await staysOf(madeUp);
    expect(others).toHaveLength(0);
    expect(stay).toMatchObject({ $id: madeUpStay, roomId, bedId: bedIdOf(roomId, "A"), startDate: TODAY, endDate: TODAY, status: "ended", endedById: "test-admin" });
    // The bed is free at once.
    const roomAfter = ((await call("/api/accommodation", { cookie: admin })).data.rooms as { id: string; occupiedToday: number }[]).find((r) => r.id === roomId);
    expect(roomAfter?.occupiedToday).toBe(0);
    // The account: suspended, with the reason, and it cannot sign in.
    expect((await users.get({ userId: madeUp })).status).toBe(false);
    const profile = await tablesDB.getRow({ databaseId: DB, tableId: "users", rowId: madeUp });
    expect(profile).toMatchObject({ suspendedById: "test-admin", suspendedReason: `Moved out on ${TODAY} (request confirmed by the office).` });
    expect(profile.suspendedAt).toBeTruthy();
    expect((await call(`/api/students/${madeUp}`, { cookie: admin })).data.student).toMatchObject({ status: "suspended" });
  });
  it("FR-STU-19: the confirmation is logged in three entries: the decision, the ended stay and the suspended account", async () => {
    const about = async (type: string) => (await events(type, "test-admin")).filter((e) => e.subjectId === madeUp);
    const [decided] = await about("move-out-decided");
    expect(decided).toMatchObject({ outcome: "ok", targetType: "move-out", targetId: madeUpRequest, detail: `Request to move out on ${TODAY} confirmed: the stay ended and the account was suspended.` });
    const [ended] = await about("allocation-changed");
    expect(ended).toMatchObject({ outcome: "ok", targetType: "allocation", targetId: madeUpStay, detail: `Ended on ${TODAY} (moving out confirmed).` });
    const [suspended] = await about("account-suspended");
    expect(suspended).toMatchObject({ outcome: "ok", targetType: "account", targetId: madeUp });
  });
  it("FR-STU-19: a confirmed request cannot be decided again, and the test student's stay was never touched", async () => {
    expect((await decide(admin, madeUpRequest, { action: "confirm" })).status).toBe(409);
    expect((await decide(admin, madeUpRequest, { action: "refuse", reason: REASON })).status).toBe(409);
    expect(await row(madeUpRequest)).toMatchObject({ status: "confirmed" });
    expect(await stayOfThird()).toBe(stayBefore);
  });
});
