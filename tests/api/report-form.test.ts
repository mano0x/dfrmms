/**
 * Phase 4 of the upgrade, Step A: the student's report form
 * (docs/report-form.md). HTTP-level tests against a running site (see
 * tests/api/auth.test.ts for how to run them).
 *
 * The tests add one made-up student (an e-mail address that starts with
 * dfrmms.stutest.) with a bed, in a dormitory of their own named RF-TEST,
 * and remove all of it afterwards: the reports, the account, its profile,
 * stay and notifications, the room, its beds and the log entries. No account
 * and no report that existed before is changed. Needs the database step of
 * Step A (npm run appwrite:setup): the column for the bed letter and the new
 * values "cleaning", "pests" and "bed".
 */
import { Query } from "node-appwrite";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { today } from "../../lib/accommodation";
import { bedIdOf } from "../../lib/bed-plan";
import { NO_BED } from "../../lib/fault-location";
import { RUN_STARTED, call, persistently, removeReport, removeTestEvents, removeTestReports, signIn, tablesDB, users } from "./helpers";

const DB = "dfrmms";
const MARK = "RF-TEST";
const RUN = Date.now().toString(36);
const EMAIL = `dfrmms.stutest.${RUN}.rf@example.com`;
const EMAIL_PREFIX = "dfrmms.stutest.";
// Made-up values. The passwords exist only for the minutes of this run.
const START_PASSWORD = `Begin-${RUN}-Rf1!`;
const OWN_PASSWORD = `Mine-${RUN}-Rf2!`;

let admin = "", student1 = "", made = ""; // session cookies
let madeId = "", dormId = "", roomId = "";
const createdReports: string[] = [];

const all = async (tableId: string, queries: string[] = []) => (await tablesDB.listRows({ databaseId: DB, tableId, queries: [...queries, Query.limit(500)] })).rows;
const drop = (tableId: string, rowId: string) =>
  tablesDB.deleteRow({ databaseId: DB, tableId, rowId }).catch(() => tablesDB.deleteRow({ databaseId: DB, tableId, rowId }).catch(() => {}));
const post = (path: string, cookie: string, body: unknown) => call(path, { method: "POST", cookie, body });
const stored = (reportId: string) => tablesDB.getRow({ databaseId: DB, tableId: "fault_reports", rowId: reportId });
const report = (over: Record<string, unknown> = {}) => ({
  title: `${MARK} the tap drips`, category: "plumbing", urgency: "normal", description: "It has dripped since Monday evening.", location: "room", area: null, entryAllowed: false, ...over,
});
/** Send a report as the made-up student (or as `cookie`) and note it for removal. */
async function send(over: Record<string, unknown> = {}, cookie: string = made) {
  const res = await post("/api/reports", cookie, report(over));
  if (res.data?.report?.id) createdReports.push(res.data.report.id);
  return res;
}
const edit = (reportId: string, over: Record<string, unknown>) => call(`/api/reports/${reportId}`, { method: "PATCH", cookie: made, body: { action: "edit", ...report(over) } });
async function signInWith(email: string, password: string) {
  const res = await call("/api/auth/login", { method: "POST", body: { email, password } });
  if (res.status !== 200) throw new Error(`Sign-in of the made-up student failed with HTTP ${res.status}`);
  return (res.headers.get("set-cookie") ?? "").split(";")[0];
}

/** Remove everything these tests create: the made-up student with their reports, and the dormitory named RF-TEST. */
async function cleanUp() {
  const profiles = (await all("users", [Query.startsWith("email", EMAIL_PREFIX)])).filter((p) => String(p.email).endsWith(".rf@example.com"));
  const orphans: string[] = [];
  for (let offset = 0; offset < 5000; offset += 100) {
    const page = await users.list({ queries: [Query.limit(100), Query.offset(offset)] });
    orphans.push(...page.users.filter((u) => u.email.startsWith(EMAIL_PREFIX) && u.email.endsWith(".rf@example.com")).map((u) => u.$id));
    if (page.users.length < 100) break;
  }
  const ids = [...new Set([...profiles.map((p) => p.$id as string), ...(madeId ? [madeId] : []), ...orphans])];
  for (const id of ids) {
    for (const r of await all("fault_reports", [Query.equal("studentId", id)])) await removeReport(r.$id);
    for (const s of await all("allocations", [Query.equal("residentId", id)])) await drop("allocations", s.$id);
    for (const n of await all("notifications", [Query.equal("userId", id)])) await drop("notifications", n.$id);
    await drop("users", id);
    await users.delete({ userId: id }).catch(() => users.delete({ userId: id }).catch(() => {}));
    if (await users.get({ userId: id }).then(() => true, () => false)) throw new Error("The made-up student could not be removed.");
  }
  const dormitories = (await all("dormitories")).filter((d) => String(d.name).startsWith(MARK));
  const rooms = dormitories.length ? await all("rooms", [Query.equal("dormitoryId", dormitories.map((d) => d.$id))]) : [];
  if (rooms.length) {
    for (const r of await all("fault_reports", [Query.equal("roomId", rooms.map((x) => x.$id))])) await removeReport(r.$id);
    for (const s of await all("allocations", [Query.equal("roomId", rooms.map((x) => x.$id))])) await drop("allocations", s.$id);
    for (const bed of await all("beds", [Query.equal("roomId", rooms.map((x) => x.$id))])) await drop("beds", bed.$id);
  }
  for (const r of rooms) await drop("rooms", r.$id);
  for (const d of dormitories) await drop("dormitories", d.$id);
  for (const t of (await all("room_types")).filter((x) => String(x.name).startsWith(MARK))) await drop("room_types", t.$id);
  return ids;
}

beforeAll(async () => {
  await cleanUp(); // leftovers from an interrupted run
  [admin, student1] = await Promise.all([signIn("admin"), signIn("student1")]);
  dormId = (await post("/api/accommodation/dormitories", admin, { name: `${MARK} House ${RUN}`, address: "SAMPLE address" })).data.dormitory.id;
  const typeId = (await post("/api/accommodation/room-types", admin, { name: `${MARK} Double ${RUN}` })).data.roomType.id;
  roomId = (await post("/api/accommodation/rooms", admin, { dormitoryId: dormId, number: "601", floor: 6, roomTypeId: typeId, capacity: 2 })).data.room.id;
  // A made-up student in bed A of that room, who then chooses a password of their own (a starting password opens nothing else).
  const added = await post("/api/students", admin, {
    name: `${MARK} Student`, studentNumber: `rf${RUN}`, email: EMAIL, password: START_PASSWORD, roomId, bedId: bedIdOf(roomId, "A"), startDate: today(),
  });
  if (added.status !== 201) throw new Error(`The made-up student could not be added (HTTP ${added.status}).`);
  madeId = added.data.student.id;
  const first = await signInWith(EMAIL, START_PASSWORD);
  const changed = await post("/api/auth/password", first, { current: START_PASSWORD, next: OWN_PASSWORD });
  if (changed.status !== 200) throw new Error(`The made-up student could not choose a password (HTTP ${changed.status}).`);
  made = await signInWith(EMAIL, OWN_PASSWORD);
});
afterAll(async () => {
  let ids: string[] = [];
  await persistently(async () => {
    for (const id of createdReports) await removeReport(id);
    await removeTestReports(); // anything a failed test left with a test account
    ids = await cleanUp();
  });
  await removeTestEvents(RUN_STARTED, ids);
});

describe("the category", () => {
  it("FR-REP-02: a report about cleaning and one about pests are accepted and stored with that category", async () => {
    for (const category of ["cleaning", "pests"]) {
      const res = await send({ category, title: `${MARK} ${category}` });
      expect(res.status, category).toBe(201);
      expect(res.data.report).toMatchObject({ category, status: "open", dormitory: `${MARK} House ${RUN}`, roomNumber: "601", locationType: "room", bedLetter: null });
      expect((await stored(res.data.report.id)).category).toBe(category);
    }
  });
  it("SEC-07: a category or a place that does not exist is refused, and so is a report without a category", async () => {
    for (const bad of [{ category: "garden" }, { category: "" }, { category: null }, { category: { $ne: "" } }, { location: "garden" }, { location: { $ne: "" } }]) {
      expect((await send(bad)).status, JSON.stringify(bad)).toBe(400);
    }
  });
  it("FR-REP-02: the administrator's queue finds the new categories with its filter", async () => {
    const res = await call(`/api/reports?category=pests&q=${encodeURIComponent(MARK)}`, { cookie: admin });
    expect(res.status).toBe(200);
    const mine = (res.data.reports as { category: string; studentId: string }[]).filter((r) => r.studentId === madeId);
    expect(mine).toHaveLength(1);
    expect(mine[0].category).toBe("pests");
  });
});

describe("a fault at my bed", () => {
  let atBed = "";

  it("FR-REP-03: the report is stored with the place \"bed\" and the letter of the student's own bed", async () => {
    const res = await send({ location: "bed", entryAllowed: true, title: `${MARK} the reading lamp` });
    expect(res.status).toBe(201);
    atBed = res.data.report.id;
    expect(res.data.report).toMatchObject({ locationType: "bed", bedLetter: "A", area: null, roomNumber: "601", entryAllowed: true });
    expect(await stored(atBed)).toMatchObject({ locationType: "bed", bedLetter: "A", roomId, dormitoryId: dormId });
    // The administrator reads the same.
    expect((await call(`/api/reports/${atBed}`, { cookie: admin })).data.report).toMatchObject({ locationType: "bed", bedLetter: "A" });
  });
  it("FR-REP-08: a bed, a room or a dormitory written into the request is ignored: the place comes from the student's own stay", async () => {
    const res = await send({ location: "bed", bedLetter: "Z", dormitory: "Dormitory A", roomNumber: "204", roomId: "x", dormitoryId: "y", studentId: "test-student1", area: "kitchen" });
    expect(res.status).toBe(201);
    expect(await stored(res.data.report.id)).toMatchObject({ studentId: madeId, bedLetter: "A", dormitory: `${MARK} House ${RUN}`, roomNumber: "601", roomId, dormitoryId: dormId, locationType: "bed" });
    expect((await stored(res.data.report.id)).area ?? null).toBeNull();
    // A letter sent with a report that is not about a bed is not stored either.
    const inRoom = await send({ location: "room", bedLetter: "Z" });
    expect(inRoom.status).toBe(201);
    expect((await stored(inRoom.data.report.id)).bedLetter ?? null).toBeNull();
  });
  it("FR-REP-03: a student whose bed is not set is refused, is told why, and nothing is stored", async () => {
    const before = (await all("fault_reports", [Query.equal("studentId", "test-student1")])).length;
    const res = await send({ location: "bed", title: `${MARK} no bed` }, student1);
    expect(res.status).toBe(400);
    expect(res.data.error).toBe(NO_BED);
    expect((await all("fault_reports", [Query.equal("studentId", "test-student1")])).length).toBe(before);
  });
  it("FR-REP-03: when the student changes the place of an open report, the bed letter follows", async () => {
    const toRoom = await edit(atBed, { location: "room", entryAllowed: true, title: `${MARK} the reading lamp` });
    expect(toRoom.status).toBe(200);
    expect(toRoom.data.report).toMatchObject({ locationType: "room", bedLetter: null, entryAllowed: true });
    const toShared = await edit(atBed, { location: "shared", area: "kitchen", entryAllowed: true, title: `${MARK} the reading lamp` });
    expect(toShared.status).toBe(200);
    // Nobody's room is entered for a shared area, so the permission is not kept.
    expect(toShared.data.report).toMatchObject({ locationType: "shared", area: "kitchen", bedLetter: null, entryAllowed: false });
    const back = await edit(atBed, { location: "bed", entryAllowed: false, title: `${MARK} the reading lamp` });
    expect(back.status).toBe(200);
    expect(back.data.report).toMatchObject({ locationType: "bed", bedLetter: "A", area: null });
    expect(await stored(atBed)).toMatchObject({ locationType: "bed", bedLetter: "A" });
  });
  it("FR-REP-03: a fault at the bed is inside the room, so a technician cannot start it like one in a shared area", async () => {
    const tech = await signIn("tech1");
    expect((await call(`/api/reports/${atBed}`, { method: "PATCH", cookie: admin, body: { action: "assign", technicianId: "test-tech1" } })).status).toBe(200);
    const start = await call(`/api/reports/${atBed}`, { method: "PATCH", cookie: tech, body: { action: "start", mode: "shared" } });
    expect(start.status).toBe(403);
    expect(start.data.error).toBe("This fault is in a resident's room. Ask the resident for the visit code.");
    expect((await stored(atBed)).status).toBe("assigned");
  });
});

describe("the counts above the form", () => {
  it("FR-REP-01: the student's four groups add up to the total, and the total is the number of their reports", async () => {
    const res = await call("/api/reports?only=summary", { cookie: made });
    expect(res.status).toBe(200);
    const s = res.data.summary as { total: number; open: number; assigned: number; inProgress: number; resolved: number; closed: number };
    expect(s.open + s.assigned + s.inProgress + s.resolved + s.closed).toBe(s.total);
    expect(s.total).toBe((await all("fault_reports", [Query.equal("studentId", madeId)])).length);
    expect(s.assigned).toBe(1); // the report at the bed, assigned in the test before
    // Nothing of another student is counted.
    expect(s.total).toBe(createdReports.length);
  });
});

describe("the page", () => {
  it("FR-RO-04: the student's page opens for the student, and the profile it reads the bed from says bed A", async () => {
    expect((await call("/student", { cookie: made })).status).toBe(200);
    const profile = (await call("/api/profile", { cookie: made })).data.profile;
    expect(profile.home).toMatchObject({ roomNumber: "601", bedLetter: "A" });
  });
});
