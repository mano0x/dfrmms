/**
 * Events for students (Group G of the order of 2026-12-07, item 28), tested
 * against the running application (Appwrite backend). Run with:
 *   npm run test:api -- tests/api/dorm-events.test.ts
 *
 * Test accounts only. The test students 1, 3 and 4 live in Dormitory A,
 * test student 2 in Dormitory B; the test warden runs Dormitory A. Every
 * event of this file is about 60 days ahead and is named "API-TEST", so the
 * daily job never reminds about one; a published event of Dormitory A can
 * be seen by the students of that dormitory for the minute the file runs.
 * The reminder is tried by calling the function of the daily job with a
 * made-up "now", on a day on which no other event starts.
 *
 * Afterwards the file removes every event it made, every place of the test
 * students, the notifications of the run and the log entries of the run.
 * Requirements FR-EV-01 to FR-EV-06 (docs/dorm-events.md).
 */
import { Query } from "node-appwrite";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { StaffEvents, StudentEvents } from "../../lib/dorm-events";
import { sendEventReminders } from "../../lib/server/dorm-events";
import { clockParts, clockToUtc } from "../../lib/visit-time";
import { RUN_STARTED, call, persistently, removeTestEvents, signIn, tablesDB } from "./helpers";

const DB = "dfrmms";
const OTHER_SITE = "https://evil.example";
const MARK = "API-TEST";
const TEST_IDS = ["test-student1", "test-student2", "test-student3", "test-student4", "test-roomless1", "test-admin", "test-warden", "test-tech1", "test-cleaner"];
const DORM_A = "dorm-dormitory-a";
const DORM_B = "dorm-dormitory-b";
const today = clockParts(new Date()).date;
const day = (offset: number) => {
  const d = new Date(`${today}T00:00:00.000Z`);
  d.setUTCDate(d.getUTCDate() + offset);
  return d.toISOString().slice(0, 10);
};
const AHEAD = day(60);
const proposal = (title: string, capacity: number | null = 2) => ({ title: `${MARK} ${title}`, description: "A made-up event of the server tests.", place: "Common room, floor 1", date: AHEAD, from: "18:00", until: "20:00", capacity });
let student1 = "", student2 = "", student3 = "", student4 = "", roomless = "", tech1 = "", admin = "", warden = "", cleaner = "";
let proposedId = "", publishedId = "", dormBId = "";

const all = async (tableId: string, queries: string[] = []) => (await tablesDB.listRows({ databaseId: DB, tableId, queries: [...queries, Query.limit(500)] })).rows;
const drop = (tableId: string, rowId: string) => tablesDB.deleteRow({ databaseId: DB, tableId, rowId }).catch(() => {});
const send = (cookie: string | undefined, body: Record<string, unknown>, origin?: string) => call("/api/dorm-events", { method: "POST", cookie, body, origin });
const act = (cookie: string | undefined, id: string, body: Record<string, unknown>, origin?: string) => call(`/api/dorm-events/${id}`, { method: "PATCH", cookie, body, origin });
const mine = async (cookie: string) => (await call("/api/dorm-events/mine", { cookie })).data as StudentEvents;
const board = async (cookie: string) => (await call("/api/dorm-events", { cookie })).data as StaffEvents;
const row = (id: string) => tablesDB.getRow({ databaseId: DB, tableId: "dorm_events", rowId: id });
const events = async (type: string, actorId: string) => all("security_events", [Query.equal("type", type), Query.equal("actorId", actorId), Query.greaterThan("createdAt", RUN_STARTED)]);
const notices = async (type: string, userId: string) => all("notifications", [Query.equal("type", type), Query.equal("userId", userId), Query.greaterThan("createdAt", RUN_STARTED)]);

async function cleanUp() {
  for (const event of await all("dorm_events", [Query.startsWith("title", MARK)])) await drop("dorm_events", event.$id);
  for (const place of await all("event_places", [Query.equal("studentId", TEST_IDS)])) await drop("event_places", place.$id);
  for (const notice of await all("notifications", [Query.startsWith("type", "event-"), Query.equal("userId", TEST_IDS), Query.greaterThan("createdAt", RUN_STARTED)])) await drop("notifications", notice.$id);
}

beforeAll(async () => {
  [student1, student2, student3, student4, roomless, tech1, admin, warden, cleaner] = await Promise.all(
    ["student1", "student2", "student3", "student4", "roomless1", "tech1", "admin", "warden", "cleaner"].map((name) => signIn(name)),
  );
  await persistently(cleanUp);
}, 120_000);

afterAll(async () => {
  await persistently(cleanUp);
  await persistently(() => removeTestEvents(RUN_STARTED));
});

describe("events: proposing", () => {
  it("FR-EV-01: only a student proposes, from this site, with fields that can be; the dormitory comes from the records", async () => {
    for (const [name, cookie] of [["technician", tech1], ["cleaner", cleaner]] as const) expect((await send(cookie, proposal("Refused"))).status, name).toBe(403);
    expect((await send(undefined, proposal("Refused"))).status).toBe(401);
    expect((await send(student4, proposal("Refused"), OTHER_SITE)).status).toBe(403);
    for (const bad of [{}, { ...proposal("Bad"), title: "x" }, { ...proposal("Bad"), date: "soon" }, { ...proposal("Bad"), until: "17:00" }, { ...proposal("Bad"), capacity: 0 }, { ...proposal("Bad"), dormitoryId: DORM_B }, { ...proposal("Bad"), date: day(-1) }]) {
      expect((await send(student4, bad)).status, JSON.stringify(bad).slice(0, 80)).toBe(400);
    }
    expect((await send(roomless, proposal("No room"))).status).toBe(409);
    const made = await send(student4, proposal("Board games"));
    expect(made.status).toBe(201);
    expect(made.data.status).toBe("proposed");
    proposedId = made.data.id;
    const stored = await row(proposedId);
    expect(stored.dormitoryId).toBe(DORM_A);
    expect(stored.proposedById).toBe("test-student4");
    expect(stored.status).toBe("proposed");
    expect((await events("event-proposed", "test-student4")).length).toBe(1);
    // The warden of Dormitory A is told; the notice names the event and the day, not the student.
    const told = await notices("event-proposed", "test-warden");
    expect(told.length).toBe(1);
    expect(told[0].body).not.toContain("Test Student");
  });
  it("FR-EV-03: a proposal is shown to its student and to staff, never to the other students", async () => {
    const own = await mine(student4);
    expect(own.proposals.map((p) => p.id)).toContain(proposedId);
    expect(own.events.map((e) => e.id)).not.toContain(proposedId);
    expect((await mine(student1)).events.map((e) => e.id)).not.toContain(proposedId);
    const seen = (await board(warden)).events.find((e) => e.id === proposedId);
    expect(seen?.status).toBe("proposed");
    expect(seen?.proposedBy).toBe("Test Student Four");
    expect(JSON.stringify(seen)).not.toContain("test-student4");
    expect((await board(admin)).events.map((e) => e.id)).toContain(proposedId);
    for (const [name, cookie] of [["student", student4], ["technician", tech1], ["cleaner", cleaner]] as const) expect((await call("/api/dorm-events", { cookie })).status, name).toBe(403);
    for (const [name, cookie] of [["warden", warden], ["administrator", admin]] as const) expect((await call("/api/dorm-events/mine", { cookie })).status, name).toBe(403);
  });
});

describe("events: answers, places and cancelling", () => {
  it("FR-EV-02: refusing needs a reason; the warden of the dormitory publishes, and the student is told", async () => {
    expect((await act(warden, proposedId, { action: "refuse" })).status).toBe(400);
    expect((await act(student1, proposedId, { action: "publish" })).status).toBe(403);
    expect((await act(warden, proposedId, { action: "publish" }, OTHER_SITE)).status).toBe(403);
    const published = await act(warden, proposedId, { action: "publish" });
    expect(published.status).toBe(200);
    expect(published.data.status).toBe("published");
    publishedId = proposedId;
    expect((await act(warden, publishedId, { action: "publish" })).status).toBe(409);
    expect((await notices("event-published", "test-student4")).length).toBe(1);
    expect((await events("event-decided", "test-warden")).length).toBe(1);
    // Now every student of Dormitory A sees it, with no names of those who come.
    const seen = (await mine(student1)).events.find((e) => e.id === publishedId);
    expect(seen).toMatchObject({ taken: 0, capacity: 2, mine: false, canTake: true });
    expect((await mine(student2)).events.map((e) => e.id)).not.toContain(publishedId);
  });
  it("FR-EV-04: places are taken and given back by students of the dormitory, never beyond the number of places", async () => {
    expect((await act(student2, publishedId, { action: "take" })).status).toBe(404);
    expect((await act(student1, publishedId, { action: "take" })).status).toBe(200);
    expect((await act(student1, publishedId, { action: "take" })).status).toBe(409);
    expect((await act(student3, publishedId, { action: "take" })).status).toBe(200);
    const full = await act(student4, publishedId, { action: "take" });
    expect(full.status).toBe(409);
    expect(full.data.error).toBe("There are no free places left at this event.");
    const back = await act(student1, publishedId, { action: "give-back" });
    expect(back.status).toBe(200);
    expect(back.data).toMatchObject({ mine: false, taken: 1 });
    // The row of a place given back stays.
    const rows = await all("event_places", [Query.equal("eventId", publishedId)]);
    expect(rows.length).toBe(2);
    expect(rows.find((r) => r.studentId === "test-student1")?.givenBackAt).toBeTruthy();
    expect((await act(student4, publishedId, { action: "take" })).status).toBe(200);
    expect((await mine(student4)).events.find((e) => e.id === publishedId)).toMatchObject({ taken: 2, mine: true, canTake: false, canGiveBack: true });
  });
  it("FR-EV-04: two students who press at the same moment for the last place do not both get it", async () => {
    const made = await send(admin, { ...proposal("One place", 1), dormitoryId: DORM_A });
    expect(made.status).toBe(201);
    const answers = await Promise.all([act(student1, made.data.id, { action: "take" }), act(student3, made.data.id, { action: "take" })]);
    expect(answers.filter((a) => a.status === 200).length).toBeLessThanOrEqual(1);
    for (const a of answers) expect([200, 409, 429]).toContain(a.status);
    const taken = (await all("event_places", [Query.equal("eventId", made.data.id)])).filter((r) => !r.givenBackAt);
    expect(taken.length).toBeLessThanOrEqual(1);
  });
  it("FR-EV-02: staff make an event that is published at once; a warden cannot touch an event of another dormitory", async () => {
    expect((await send(admin, proposal("No dormitory"))).status).toBe(400);
    const made = await send(admin, { ...proposal("Dormitory B"), dormitoryId: DORM_B });
    expect(made.status).toBe(201);
    expect(made.data.status).toBe("published");
    dormBId = made.data.id;
    expect((await events("event-made", "test-admin")).length).toBeGreaterThanOrEqual(1);
    expect((await act(warden, dormBId, { action: "cancel", reason: "Made-up reason of the tests." })).status).toBe(404);
    expect((await board(warden)).events.map((e) => e.id)).not.toContain(dormBId);
    expect((await mine(student2)).events.map((e) => e.id)).toContain(dormBId);
    // A warden who names another dormitory still makes the event in their own.
    const own = await send(warden, { ...proposal("Warden's own"), dormitoryId: DORM_B });
    expect(own.status).toBe(201);
    expect((await row(own.data.id)).dormitoryId).toBe(DORM_A);
  });
  it("FR-EV-05: cancelling needs a reason; everybody with a place is told, and the event leaves the students' list", async () => {
    expect((await act(warden, publishedId, { action: "cancel" })).status).toBe(400);
    const cancelled = await act(warden, publishedId, { action: "cancel", reason: "Made-up reason of the tests." });
    expect(cancelled.status).toBe(200);
    expect(cancelled.data.status).toBe("cancelled");
    for (const holder of ["test-student3", "test-student4"]) expect((await notices("event-cancelled", holder)).length, holder).toBe(1);
    expect((await notices("event-cancelled", "test-student1")).length).toBe(0);
    expect((await mine(student3)).events.map((e) => e.id)).not.toContain(publishedId);
    const stored = await row(publishedId);
    expect(stored.status).toBe("cancelled");
    expect(stored.reason).toBe("Made-up reason of the tests.");
    // The reason is not written into the log.
    for (const e of await events("event-decided", "test-warden")) expect(e.detail).not.toContain("Made-up reason");
  });
  it("FR-EV-01: a student withdraws their own proposal while it waits, nobody else; the fourth proposal in a day is refused", async () => {
    const second = await send(student4, proposal("Second"));
    expect(second.status).toBe(201);
    expect((await act(student1, second.data.id, { action: "withdraw" })).status).toBe(404);
    expect((await act(student4, second.data.id, { action: "withdraw" })).status).toBe(200);
    expect((await row(second.data.id)).status).toBe("cancelled");
    expect((await act(student4, second.data.id, { action: "withdraw" })).status).toBe(409);
    expect((await send(student4, proposal("Third"))).status).toBe(201);
    const fourth = await send(student4, proposal("Fourth"));
    expect(fourth.status).toBe(429);
    expect((await events("rate-limited", "test-student4")).length).toBeGreaterThanOrEqual(1);
  });
});

describe("events: the reminder of the day before", () => {
  it("FR-EV-06: everybody with a place at an event of tomorrow is reminded once", async () => {
    // A made-up "now": noon of the day before the event of Dormitory B. The file stops if a real event starts on that day.
    const eventDay = AHEAD;
    const dayBefore = day(59);
    const now = clockToUtc(dayBefore, "12:00")!;
    const others = (await all("dorm_events", [Query.greaterThanEqual("startsAt", clockToUtc(eventDay, "00:00")!.toISOString()), Query.lessThan("startsAt", clockToUtc(day(61), "00:00")!.toISOString())]))
      .filter((e) => !String(e.title).startsWith(MARK));
    expect(others, "a real event starts on the day of the test events: the reminder is not tried").toEqual([]);
    expect((await act(student2, dormBId, { action: "take" })).status).toBe(200);
    const reminded = await sendEventReminders(now);
    expect(reminded).toBeGreaterThanOrEqual(1);
    expect((await notices("event-reminder", "test-student2")).length).toBe(1);
    expect((await row(dormBId)).remindedAt).toBeTruthy();
    // A second run on the same day reminds nobody again.
    await sendEventReminders(now);
    expect((await notices("event-reminder", "test-student2")).length).toBe(1);
  });
});
