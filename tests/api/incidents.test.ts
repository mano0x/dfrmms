/**
 * Incidents (Group D of the owner's order of 2026-12-07, item 13), tested
 * against the running application (Appwrite backend). Run with:
 *   npm run test:api -- tests/api/incidents.test.ts
 *
 * Test accounts only. The test warden, who runs Dormitory A, records an
 * incident for room 412, where the fourth test student lives alone. No
 * real student is named in any incident, so no real student is told. Two
 * more incidents are written by this file itself with the server key, to
 * test what a student named together with others gets.
 *
 * Afterwards the file removes the incidents and replies it made, the
 * notices of the run and the log entries of the run.
 * Requirements FR-WAR-15, FR-WAR-16 and FR-WAR-17 (docs/incidents.md).
 */
import { ID, Query } from "node-appwrite";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { today } from "../../lib/accommodation";
import type { IncidentBoard, MyIncidents } from "../../lib/incidents";
import { RUN_STARTED, call, persistently, removeTestEvents, signIn, tablesDB } from "./helpers";

const DB = "dfrmms";
const OTHER_SITE = "https://evil.example";
const TEST_STUDENTS = ["test-student1", "test-student2", "test-student3", "test-student4"];
const NOTICE_TYPES = ["incident-new", "incident-reply"];
const ROOM = "room-dormitory-a-412";
const ROOM_OF_OTHER_DORMITORY = "room-dormitory-b-117";
const STAY_OF_FOURTH = "alloc-test-student4";
const STAY_OF_FIRST = "alloc-test-student1";
const TODAY = today();
const day = (offset: number) => {
  const d = new Date(`${TODAY}T00:00:00.000Z`);
  d.setUTCDate(d.getUTCDate() + offset);
  return d.toISOString().slice(0, 10);
};
const WHAT = "Loud music after midnight. (A made-up incident of the tests.)";
const ACTION = "Spoken warning. (Made up.)";
const input = { roomId: ROOM, allocationIds: [STAY_OF_FOURTH], happenedOn: TODAY, what: WHAT, action: ACTION };
let student1 = "", student2 = "", student4 = "", tech1 = "", admin = "", warden = "", cleaner = "";
let id = "", shared = "", lookalike = "";
const written: string[] = [];

const all = async (tableId: string, queries: string[] = []) => (await tablesDB.listRows({ databaseId: DB, tableId, queries: [...queries, Query.limit(500)] })).rows;
const drop = (tableId: string, rowId: string) => tablesDB.deleteRow({ databaseId: DB, tableId, rowId }).catch(() => {});
const record = (cookie: string | undefined, body: Record<string, unknown>, origin?: string) => call("/api/incidents", { method: "POST", cookie, body, origin });
const reply = (cookie: string | undefined, incidentId: string, body: Record<string, unknown>, origin?: string) => call(`/api/incidents/${incidentId}/reply`, { method: "POST", cookie, body, origin });
const board = async () => (await call("/api/incidents", { cookie: warden })).data as IncidentBoard;
const mine = async (cookie: string) => (await call("/api/incidents/mine", { cookie })).data as MyIncidents;
const recorded = () => all("incidents", [Query.equal("createdById", "test-warden"), Query.orderAsc("createdAt")]);
const events = async (type: string, actorId: string) => all("security_events", [Query.equal("type", type), Query.equal("actorId", actorId), Query.greaterThan("createdAt", RUN_STARTED), Query.orderAsc("createdAt")]);
const notices = async (type: string, userId: string) => all("notifications", [Query.equal("type", type), Query.equal("userId", userId), Query.greaterThan("createdAt", RUN_STARTED)]);
/** An incident this file writes for itself, to test what the students it names get. */
async function write(studentIds: string): Promise<string> {
  const rowId = ID.unique();
  await tablesDB.createRow({
    databaseId: DB, tableId: "incidents", rowId, permissions: [],
    data: { dormitoryId: "dorm-dormitory-a", roomId: ROOM, place: "Dormitory A · Room 412", studentIds, happenedOn: TODAY, what: WHAT, action: ACTION, createdById: "test-warden", createdAt: new Date().toISOString() },
  });
  written.push(rowId);
  return rowId;
}

async function cleanUp() {
  for (const answer of await all("incident_replies", [Query.equal("studentId", TEST_STUDENTS)])) await drop("incident_replies", answer.$id);
  for (const incident of await recorded()) await drop("incidents", incident.$id);
  for (const rowId of written) await drop("incidents", rowId);
  for (const notice of await all("notifications", [Query.equal("type", NOTICE_TYPES), Query.greaterThan("createdAt", RUN_STARTED)])) await drop("notifications", notice.$id);
}

beforeAll(async () => {
  [student1, student2, student4, tech1, admin, warden, cleaner] = await Promise.all(["student1", "student2", "student4", "tech1", "admin", "warden", "cleaner"].map((name) => signIn(name)));
  await persistently(cleanUp);
}, 120_000);

afterAll(async () => {
  await persistently(cleanUp);
  await persistently(() => removeTestEvents(RUN_STARTED));
});

describe("incidents: the warden records", () => {
  it("FR-WAR-15: only the warden reads the page and records an incident, from this site, with every field", async () => {
    for (const [name, cookie] of [["student", student4], ["technician", tech1], ["cleaner", cleaner], ["administrator", admin]] as const) {
      expect((await call("/api/incidents", { cookie })).status, name).toBe(403);
      expect((await record(cookie, input)).status, name).toBe(403);
    }
    expect((await call("/api/incidents")).status).toBe(401);
    expect((await record(undefined, input)).status).toBe(401);
    expect((await record(warden, input, OTHER_SITE)).status).toBe(403);
    for (const bad of [{}, { ...input, roomId: "" }, { ...input, allocationIds: [] }, { ...input, happenedOn: "yesterday" }, { ...input, what: "Too short" }, { ...input, action: "no" }]) {
      expect((await record(warden, bad)).status, JSON.stringify(bad).slice(0, 70)).toBe(400);
    }
    const future = await record(warden, { ...input, happenedOn: day(1) });
    expect(future.status).toBe(400);
    expect(future.data.error).toBe("The day of an incident cannot be in the future.");
    expect((await record(warden, { ...input, happenedOn: day(-31) })).status).toBe(400);
    expect(await recorded()).toHaveLength(0);
  });

  it("FR-WAR-17: a room of another dormitory is \"not found\", and a student of another room cannot be named", async () => {
    expect((await record(warden, { ...input, roomId: ROOM_OF_OTHER_DORMITORY, allocationIds: ["alloc-test-student2"] })).status).toBe(404);
    expect((await record(warden, { ...input, roomId: "no-such-room" })).status).toBe(404);
    const wrongRoom = await record(warden, { ...input, allocationIds: [STAY_OF_FOURTH, STAY_OF_FIRST] });
    expect(wrongRoom.status).toBe(409);
    expect(wrongRoom.data.error).toBe("A chosen student does not live in this room today. Reload the page and choose again.");
    expect(await recorded()).toHaveLength(0);
    // The rooms to choose from are those of the warden's own dormitory, each with the students who live there today.
    const seen = await board();
    expect(seen.dormitory).toBe("Dormitory A");
    expect(seen.rooms.find((r) => r.roomId === ROOM)).toEqual({ roomId: ROOM, number: "412", residents: [{ allocationId: STAY_OF_FOURTH, name: "Test Student Four" }] });
    expect(seen.rooms.some((r) => r.roomId === ROOM_OF_OTHER_DORMITORY)).toBe(false);
  });

  it("FR-WAR-15: an incident is stored with the students from the server's records, and the student concerned is told", async () => {
    // The request also carries a dormitory, students and a writer of its own: all are ignored.
    const made = await record(warden, { ...input, dormitoryId: "dorm-dormitory-b", studentIds: "test-student1", createdById: "test-admin" });
    expect(made.status).toBe(201);
    id = made.data.id;
    const [stored] = await recorded();
    expect([stored.$id, stored.dormitoryId, stored.roomId, stored.place, stored.studentIds, stored.happenedOn, stored.what, stored.action, stored.createdById])
      .toEqual([id, "dorm-dormitory-a", ROOM, "Dormitory A · Room 412", "test-student4", TODAY, WHAT, ACTION, "test-warden"]);
    expect(stored.$permissions).toEqual([]);
    // The notice says that there is something to read, never what happened.
    const told = await notices("incident-new", "test-student4");
    expect(told).toHaveLength(1);
    expect(`${told[0].title} ${told[0].body}`).not.toContain("music");
    expect(told[0].link).toBe("/student/incidents");
    expect(await notices("incident-new", "test-student1")).toHaveLength(0);
    const logged = await events("incident-recorded", "test-warden");
    expect(logged.map((e) => [e.detail, e.targetType, e.targetId])).toEqual([["Incident recorded for Dormitory A · Room 412; students concerned: 1.", "incident", id]]);
  });

  it("FR-WAR-15: the warden's list shows the incident with names, never an account ID", async () => {
    const seen = await board();
    expect(seen.incidents.find((i) => i.id === id)).toMatchObject({ place: "Dormitory A · Room 412", happenedOn: TODAY, what: WHAT, action: ACTION, students: ["Test Student Four"], recordedByName: "Test Warden", replies: [] });
    expect(JSON.stringify(seen)).not.toMatch(/"(studentIds|studentId|residentId|createdById|dormitoryId)"|@/);
  });
});

describe("incidents: the student concerned", () => {
  it("FR-WAR-16: a student reads the incidents that name them, and no other", async () => {
    const own = await mine(student4);
    expect(own.incidents).toHaveLength(1);
    expect(own.incidents[0]).toEqual({ id, place: "Dormitory A · Room 412", happenedOn: TODAY, what: WHAT, action: ACTION, createdAt: own.incidents[0].createdAt, others: 0, myReplies: [], repliesLeft: 3 });
    expect((await mine(student1)).incidents).toEqual([]);
    expect((await mine(student2)).incidents).toEqual([]);
    for (const [name, cookie] of [["warden", warden], ["technician", tech1], ["cleaner", cleaner], ["administrator", admin]] as const) expect((await call("/api/incidents/mine", { cookie })).status, name).toBe(403);
    expect((await call("/api/incidents/mine")).status).toBe(401);
  });

  it("FR-WAR-16: a student named together with others learns how many, never who; a similar account ID is not the student's", async () => {
    shared = await write("test-student1,test-student4");
    // An incident that names an account whose ID only begins like the first test student's.
    lookalike = await write("test-student12");
    const first = await mine(student1);
    expect(first.incidents.map((i) => i.id)).toEqual([shared]);
    expect(first.incidents[0].others).toBe(1);
    expect(JSON.stringify(first)).not.toMatch(/studentIds|createdById|recordedByName|Test Student Four|Test Warden|test-student|test-warden|@/);
    expect((await mine(student4)).incidents.map((i) => i.id).sort()).toEqual([id, shared].sort());
    // For a student it does not name, an incident does not exist.
    expect((await reply(student1, lookalike, { text: "A reply that must not be saved." })).status).toBe(404);
    expect((await reply(student1, id, { text: "A reply that must not be saved." })).status).toBe(404);
    expect((await reply(student2, shared, { text: "A reply that must not be saved." })).status).toBe(404);
    expect((await reply(student1, "no-such-incident", { text: "A reply that must not be saved." })).status).toBe(404);
    expect(await all("incident_replies", [Query.equal("studentId", TEST_STUDENTS)])).toHaveLength(0);
  });

  it("FR-WAR-16: only a student replies, from this site, with a text of 2 to 500 characters", async () => {
    for (const [name, cookie] of [["warden", warden], ["technician", tech1], ["cleaner", cleaner], ["administrator", admin]] as const) expect((await reply(cookie, id, { text: "A reply." })).status, name).toBe(403);
    expect((await reply(undefined, id, { text: "A reply." })).status).toBe(401);
    expect((await reply(student4, id, { text: "A reply." }, OTHER_SITE)).status).toBe(403);
    for (const bad of [{}, { text: "x" }, { text: "x".repeat(501) }, { text: 5 }]) expect((await reply(student4, id, bad)).status, JSON.stringify(bad).slice(0, 40)).toBe(400);
    expect(await all("incident_replies", [Query.equal("studentId", TEST_STUDENTS)])).toHaveLength(0);
  });

  it("FR-WAR-16: the student replies; the warden reads it with the name and is told without the text", async () => {
    const sent = await reply(student4, id, { text: "  I was not in the room that night. (Made up.)  ", studentId: "test-student1" });
    expect(sent.status).toBe(201);
    const [stored] = await all("incident_replies", [Query.equal("incidentId", id)]);
    expect([stored.studentId, stored.text]).toEqual(["test-student4", "I was not in the room that night. (Made up.)"]);
    expect(stored.$permissions).toEqual([]);
    const own = (await mine(student4)).incidents.find((i) => i.id === id)!;
    expect(own.myReplies.map((r) => r.text)).toEqual(["I was not in the room that night. (Made up.)"]);
    expect(own.repliesLeft).toBe(2);
    const seen = (await board()).incidents.find((i) => i.id === id)!;
    expect(seen.replies.map((r) => [r.studentName, r.text])).toEqual([["Test Student Four", "I was not in the room that night. (Made up.)"]]);
    const told = await notices("incident-reply", "test-warden");
    expect(told).toHaveLength(1);
    expect(told[0].body).toBe("Dormitory A · Room 412.");
    const logged = await events("incident-replied", "test-student4");
    expect(logged.map((e) => [e.detail, e.targetId])).toEqual([["A student concerned replied to an incident of Dormitory A · Room 412.", id]]);
  });

  it("FR-WAR-16: a student reads only their own replies, and the fourth reply to one incident is refused", async () => {
    // The first test student replies to the incident both are named in.
    expect((await reply(student1, shared, { text: "The reply of the first student. (Made up.)" })).status).toBe(201);
    const other = (await mine(student4)).incidents.find((i) => i.id === shared)!;
    expect(other.myReplies).toEqual([]);
    expect(other.repliesLeft).toBe(3);
    expect((await reply(student4, id, { text: "A second reply. (Made up.)" })).status).toBe(201);
    expect((await reply(student4, id, { text: "A third reply. (Made up.)" })).status).toBe(201);
    const fourth = await reply(student4, id, { text: "A fourth reply. (Made up.)" });
    expect(fourth.status).toBe(429);
    expect(fourth.data.error).toBe("You can reply at most 3 times to one incident. Please talk to the warden.");
    expect(await all("incident_replies", [Query.equal("incidentId", id)])).toHaveLength(3);
    expect((await mine(student4)).incidents.find((i) => i.id === id)!.repliesLeft).toBe(0);
    // The limit is per incident: the other incident still takes a reply.
    expect((await reply(student4, shared, { text: "A reply to the other incident. (Made up.)" })).status).toBe(201);
    // The incident itself was never changed.
    const [stored] = await all("incidents", [Query.equal("$id", id)]);
    expect([stored.what, stored.action, stored.studentIds]).toEqual([WHAT, ACTION, "test-student4"]);
  });
});
