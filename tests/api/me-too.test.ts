/**
 * Phase 4 of the upgrade, Step C: "Me too" for reports about shared areas,
 * tested against the running application (Appwrite backend). Run with:
 *   npm run test:api -- tests/api/me-too.test.ts
 *
 * Test residents only: student1, student3 and student4 live in Dormitory A,
 * student2 in Dormitory B, roomless1 has no room. Four reports of student1
 * are used and removed afterwards, with their history and the rows of the
 * students who joined. For the hourly limit the test writes rows of its own
 * into the table of joins (for reports that do not exist) and removes them.
 * Requirements FR-REP-17 to FR-REP-20 (docs/me-too.md).
 */
import { ID, Query } from "node-appwrite";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { SETTINGS } from "../../lib/settings";
import { RUN_STARTED, call, persistently, removeReport, removeTestEvents, signIn, tablesDB } from "./helpers";

const DB = "dfrmms";
const WORD = `MeToo${Date.now().toString(36)}`;
const PRIVATE = "Private wording of the description that nobody else may read.";
const JOINERS = ["test-student1", "test-student2", "test-student3", "test-student4", "test-roomless1"];
let student1 = "", student2 = "", student3 = "", student4 = "", roomless = "", tech1 = "", admin = "", warden = "";
let kitchenId = "", roomId = "", laundryId = "", corridorId = "";
const created: string[] = [];

type Shared = { id: string; title: string; category: string; status: string; area: string; createdAt: string; mine: boolean; joined: boolean; joinedCount: number };
type Note = { type: string; title: string; body: string | null };
const patch = (cookie: string, reportId: string, body: Record<string, unknown>) => call(`/api/reports/${reportId}`, { method: "PATCH", cookie, body });
const listed = async (cookie: string, query: string) => ((await call(`/api/reports/shared?${query}`, { cookie })).data?.reports ?? []) as Shared[];
const join = (cookie: string | undefined, reportId: string, body: unknown = {}, origin?: string) => call(`/api/reports/${reportId}/me-too`, { method: "POST", cookie, body, origin });
const joins = async (reportId: string) => (await tablesDB.listRows({ databaseId: DB, tableId: "report_followers", queries: [Query.equal("reportId", reportId), Query.limit(100)] })).rows;
const about = async (cookie: string) => ((await call("/api/notifications", { cookie })).data.notifications as Note[]).filter((n) => n.body?.includes(WORD));
const submit = async (title: string, place: Record<string, unknown>) => {
  const res = await call("/api/reports", { method: "POST", cookie: student1, body: { title: `${WORD} ${title}`, category: "plumbing", urgency: "normal", description: PRIVATE, entryAllowed: false, ...place } });
  expect(res.status).toBe(201);
  created.push(res.data.report.id);
  return res.data.report.id as string;
};

beforeAll(async () => {
  [student1, student2, student3, student4, roomless, tech1, admin, warden] = await Promise.all([
    signIn("student1", "student"), signIn("student2", "student"), signIn("student3", "student"), signIn("student4", "student"), signIn("roomless1", "student"),
    signIn("tech1", "technician"), signIn("admin", "admin"), signIn("warden", "warden"),
  ]);
  kitchenId = await submit("kitchen sink is blocked", { location: "shared", area: "kitchen" });
  roomId = await submit("tap in the room drips", { location: "room" });
  laundryId = await submit("washing machine leaks", { location: "shared", area: "laundry" });
  corridorId = await submit("corridor light is out", { location: "shared", area: "corridor" });
});
afterAll(async () => {
  // Every row of the table of joins that belongs to a test resident is test data: the ones made through the application and the ones this file wrote itself.
  await persistently(async () => {
    for (let round = 0; round < 10; round++) {
      const { rows } = await tablesDB.listRows({ databaseId: DB, tableId: "report_followers", queries: [Query.equal("followerId", JOINERS), Query.limit(100)] });
      if (!rows.length) break;
      for (const row of rows) await tablesDB.deleteRow({ databaseId: DB, tableId: "report_followers", rowId: row.$id }).catch(() => {});
    }
  });
  await persistently(async () => {
    for (const reportId of created) await removeReport(reportId);
  });
  await persistently(() => removeTestEvents(RUN_STARTED));
});

describe("the reports already open for a shared area", () => {
  it("FR-REP-17: a student of the same dormitory sees the report in the short form, with nothing that names its sender", async () => {
    const res = await call("/api/reports/shared?area=kitchen", { cookie: student3 });
    expect(res.status).toBe(200);
    const mine = (res.data.reports as Shared[]).find((r) => r.id === kitchenId)!;
    expect(mine).toBeTruthy();
    expect(Object.keys(mine).sort()).toEqual(["area", "category", "createdAt", "id", "joined", "joinedCount", "mine", "status", "title"]);
    expect(mine).toMatchObject({ title: `${WORD} kitchen sink is blocked`, category: "plumbing", status: "open", area: "kitchen", mine: false, joined: false, joinedCount: 0 });
    const text = JSON.stringify(res.data);
    for (const hidden of ["test-student1", "Test Student One", "Private wording", "204"]) expect(text, hidden).not.toContain(hidden);
  });
  it("FR-REP-17: the sender sees their own report marked as theirs", async () => {
    expect((await listed(student1, "area=kitchen")).find((r) => r.id === kitchenId)).toMatchObject({ mine: true, joined: false });
  });
  it("FR-REP-17: a student of another dormitory, a student without a room and another area do not show it", async () => {
    expect((await listed(student2, "area=kitchen")).some((r) => r.id === kitchenId)).toBe(false);
    const none = await call("/api/reports/shared?area=kitchen", { cookie: roomless });
    expect(none.status).toBe(200);
    expect(none.data.reports).toEqual([]);
    expect((await listed(student3, "area=laundry")).some((r) => r.id === kitchenId)).toBe(false);
  });
  it("FR-REP-17: a fault in a room is never listed, whatever area is asked for", async () => {
    for (const area of SETTINGS.sharedAreas) expect((await listed(student3, `area=${area}`)).some((r) => r.id === roomId), area).toBe(false);
  });
  it("FR-REP-17: an area that does not exist is refused; only students ask; a dormitory named in the address changes nothing", async () => {
    for (const query of ["area=room", "area=", "", "area=kitchen%27"]) expect((await call(`/api/reports/shared?${query}`, { cookie: student3 })).status, query).toBe(400);
    expect((await call("/api/reports/shared?area=kitchen")).status).toBe(401);
    for (const cookie of [tech1, admin, warden]) expect((await call("/api/reports/shared?area=kitchen", { cookie })).status).toBe(403);
    const stored = await tablesDB.getRow({ databaseId: DB, tableId: "fault_reports", rowId: kitchenId });
    expect((await listed(student2, `area=kitchen&dormitoryId=${stored.dormitoryId}&dormitory=Dormitory%20A`)).some((r) => r.id === kitchenId)).toBe(false);
  });
});

describe("joining a report", () => {
  it("FR-REP-18: without signing in, and from another site, nothing is accepted", async () => {
    expect((await join(undefined, kitchenId)).status).toBe(401);
    expect((await join(student3, kitchenId, {}, "https://example.org")).status).toBe(403);
    expect(await joins(kitchenId)).toHaveLength(0);
  });
  it("FR-REP-18: a student of the same dormitory joins; joining again changes nothing", async () => {
    const res = await join(student3, kitchenId);
    expect(res.status).toBe(201);
    expect(res.data).toEqual({ joined: true, joinedCount: 1 });
    const rows = await joins(kitchenId);
    expect(rows).toHaveLength(1);
    const stored = await tablesDB.getRow({ databaseId: DB, tableId: "fault_reports", rowId: kitchenId });
    expect(rows[0]).toMatchObject({ reportId: kitchenId, followerId: "test-student3", dormitoryId: stored.dormitoryId });
    const again = await join(student3, kitchenId);
    expect(again.data).toEqual({ joined: true, joinedCount: 1 });
    expect(await joins(kitchenId)).toHaveLength(1);
  });
  it("FR-REP-18: who joins comes from the session: a body that names somebody else is not used", async () => {
    const res = await join(student4, kitchenId, { followerId: "test-student2", studentId: "test-student2", dormitoryId: "another", reportId: roomId });
    expect(res.status).toBe(201);
    expect(res.data).toEqual({ joined: true, joinedCount: 2 });
    expect((await joins(kitchenId)).map((r) => r.followerId).sort()).toEqual(["test-student3", "test-student4"]);
    expect(await joins(roomId)).toHaveLength(0);
  });
  it("FR-REP-18: nobody joins their own report", async () => {
    const res = await join(student1, kitchenId);
    expect(res.status).toBe(403);
    expect(res.data.error).toContain("your own report");
  });
  it("FR-REP-18: a report the student may not know of is \"not found\": another dormitory, no room, a fault in a room, an ID that does not exist", async () => {
    expect((await join(student2, kitchenId)).status).toBe(404);
    expect((await join(roomless, kitchenId)).status).toBe(404);
    expect((await join(student3, roomId)).status).toBe(404);
    expect((await join(student3, "no-such-report")).status).toBe(404);
    expect((await joins(kitchenId)).map((r) => r.followerId).sort()).toEqual(["test-student3", "test-student4"]);
  });
  it("FR-REP-18: a technician, an administrator and a warden cannot join", async () => {
    for (const cookie of [tech1, admin, warden]) expect((await join(cookie, kitchenId)).status).toBe(403);
    expect(await joins(kitchenId)).toHaveLength(2);
  });
  it("FR-REP-18: a join cannot be changed or removed: the address answers no PATCH, PUT or DELETE", async () => {
    for (const method of ["PATCH", "PUT", "DELETE"]) expect((await call(`/api/reports/${kitchenId}/me-too`, { method, cookie: student3, body: {} })).status, method).toBe(405);
    expect(await joins(kitchenId)).toHaveLength(2);
  });
  it("FR-REP-18: a finished report cannot be joined and is no longer listed", async () => {
    expect((await patch(admin, laundryId, { action: "status", status: "closed", reason: "Closed by the test: no longer needed." })).status).toBe(200);
    const res = await join(student3, laundryId);
    expect(res.status).toBe(403);
    expect(res.data.error).toContain("already repaired or closed");
    expect((await listed(student3, "area=laundry")).some((r) => r.id === laundryId)).toBe(false);
    expect(await joins(laundryId)).toHaveLength(0);
  });
  it("FR-REP-18: after the allowed number of joins in an hour the next one is refused, and the refusal is recorded", async () => {
    // student4 has joined one report. The rest of the hour's allowance is filled with rows of this test's own, for reports that do not exist.
    const now = new Date().toISOString();
    for (let n = 1; n < SETTINGS.meTooPerHour; n++) {
      await tablesDB.createRow({ databaseId: DB, tableId: "report_followers", rowId: ID.unique(), permissions: [], data: { reportId: `limit-test-${n}`, followerId: "test-student4", dormitoryId: null, createdAt: now } });
    }
    const over = await join(student4, corridorId);
    expect(over.status).toBe(429);
    expect(over.data.error).toContain(`at most ${SETTINGS.meTooPerHour} times in one hour`);
    expect(await joins(corridorId)).toHaveLength(0);
    const { rows } = await tablesDB.listRows({ databaseId: DB, tableId: "security_events", queries: [Query.greaterThan("createdAt", RUN_STARTED), Query.equal("type", "rate-limited"), Query.equal("actorId", "test-student4"), Query.limit(10)] });
    expect(rows.some((e) => e.targetType === "me-too" && e.targetId === corridorId)).toBe(true);
    // The limit is each student's own: another student still joins.
    expect((await join(student3, corridorId)).status).toBe(201);
  }, 120_000);
});

describe("how many joined, and who is told", () => {
  // Changed on purpose in Phase 5, Step B: a technician gets the number only for a report assigned to them (checked below, after the assignment).
  it("FR-REP-19: an administrator gets the number, a technician only for their own job; a student gets no such answer", async () => {
    const res = await call(`/api/reports/${kitchenId}/me-too`, { cookie: admin });
    expect(res.status).toBe(200);
    expect(res.data).toEqual({ joinedCount: 2 });
    expect((await call(`/api/reports/${kitchenId}/me-too`, { cookie: tech1 })).status).toBe(404);
    for (const cookie of [student1, student3]) expect((await call(`/api/reports/${kitchenId}/me-too`, { cookie })).status).toBe(403);
    expect((await call(`/api/reports/${kitchenId}/me-too`)).status).toBe(401);
    expect((await call("/api/reports/no-such-report/me-too", { cookie: admin })).status).toBe(404);
  });
  it("FR-REP-19: the list shows a student that they joined, and the number", async () => {
    expect((await listed(student3, "area=kitchen")).find((r) => r.id === kitchenId)).toMatchObject({ joined: true, mine: false, joinedCount: 2 });
    expect((await listed(student1, "area=kitchen")).find((r) => r.id === kitchenId)).toMatchObject({ joined: false, mine: true, joinedCount: 2 });
  });
  it("FR-REP-20: everyone who joined is told when the status changes, without the sender's name; nobody else is", async () => {
    expect((await patch(admin, kitchenId, { action: "assign", technicianId: "test-tech1" })).status).toBe(200);
    // FR-REP-19: now it is the technician's job, and they get the number.
    expect((await call(`/api/reports/${kitchenId}/me-too`, { cookie: tech1 })).data).toEqual({ joinedCount: 2 });
    for (const cookie of [student3, student4]) {
      const notes = (await about(cookie)).filter((n) => n.type === "fault-joined");
      expect(notes).toHaveLength(1);
      expect(notes[0].title).toBe("A report you joined has changed");
      expect(notes[0].body).toContain(`${WORD} kitchen sink is blocked`);
      expect(notes[0].body).toContain("is now with a technician.");
      expect(notes[0].body).not.toMatch(/Test Student One|test-student1|Private wording/);
    }
    for (const cookie of [student2, roomless]) expect((await about(cookie)).filter((n) => n.type === "fault-joined")).toHaveLength(0);
    // The sender is told in their own words, as before, and once.
    expect((await about(student1)).filter((n) => n.type === "fault-joined")).toHaveLength(0);
  });
  it("FR-REP-20: \"the reports I joined\" lists it with its present status, and still does when it is closed", async () => {
    const before = (await listed(student3, "joined=1")).find((r) => r.id === kitchenId)!;
    expect(before).toMatchObject({ joined: true, mine: false, status: "assigned", joinedCount: 2 });
    expect(Object.keys(before).sort()).toEqual(["area", "category", "createdAt", "id", "joined", "joinedCount", "mine", "status", "title"]);
    expect((await listed(student2, "joined=1")).some((r) => r.id === kitchenId)).toBe(false);
    expect((await patch(admin, kitchenId, { action: "status", status: "closed", reason: "Closed by the test: no longer needed." })).status).toBe(200);
    expect((await listed(student3, "joined=1")).find((r) => r.id === kitchenId)).toMatchObject({ status: "closed", joined: true });
    expect((await listed(student3, "area=kitchen")).some((r) => r.id === kitchenId)).toBe(false);
    expect((await about(student3)).some((n) => n.type === "fault-joined" && !!n.body?.includes("is now closed."))).toBe(true);
  });
  it("FR-REP-20: a student who joined still cannot open the report itself, its history or its messages", async () => {
    expect((await call(`/api/reports/${kitchenId}`, { cookie: student3 })).status).toBe(404);
    expect((await call(`/api/reports/${kitchenId}/history`, { cookie: student3 })).status).toBe(404);
    expect((await call(`/api/reports/${kitchenId}/messages`, { cookie: student3 })).status).toBe(404);
  });
});
