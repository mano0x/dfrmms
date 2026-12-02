/**
 * Fast mode, section 7: cleaning of the shared areas, tested against the
 * running application (Appwrite backend). Run with:
 *   npm run test:api -- tests/api/cleaning.test.ts
 *
 * The test administrator adds a few areas, and the test cleaner marks
 * their rounds. Every area carries a word made for this run in its name.
 * Afterwards the areas, their marks, the fault report that "could not
 * clean" created, its history and the log entries are removed from the
 * database (the application itself never deletes an area or a mark; this
 * uses the server key and exists only for the tests).
 * Requirements FR-CLN-01 to FR-CLN-06 (docs/cleaning.md).
 */
import { Query } from "node-appwrite";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { roundRowId, todayOf, weekdayOf, type CleaningBoard, type MyRounds } from "../../lib/cleaning";
import { clockParts } from "../../lib/visit-time";
import { RUN_STARTED, call, persistently, removeReport, removeTestEvents, signIn, tablesDB } from "./helpers";

const DB = "dfrmms";
const WORD = `Clean${Date.now().toString(36)}`;
const OTHER_SITE = "https://evil.example";
const EVERY_DAY = [1, 2, 3, 4, 5, 6, 7];
let student1 = "", tech1 = "", admin = "", warden = "", cleaner = "";
let dormA = "";
let kitchen = "", bathroom = "", nobodys = "", otherDay = "";
let reportId = "";

const board = async () => (await call("/api/cleaning", { cookie: admin })).data as CleaningBoard;
const mine = async () => (await call("/api/cleaning/rounds", { cookie: cleaner })).data as MyRounds;
const add = (cookie: string | undefined, body: Record<string, unknown>, origin?: string) => call("/api/cleaning", { method: "POST", cookie, body, origin });
const change = (cookie: string | undefined, id: string, body: Record<string, unknown>, origin?: string) => call(`/api/cleaning/${id}`, { method: "PATCH", cookie, body, origin });
const mark = (cookie: string | undefined, areaId: string, body: Record<string, unknown>, origin?: string) => call(`/api/cleaning/rounds/${areaId}`, { method: "POST", cookie, body, origin });
const areaRow = (id: string) => tablesDB.getRow({ databaseId: DB, tableId: "cleaning_areas", rowId: id });
const roundRow = (areaId: string) => tablesDB.getRow({ databaseId: DB, tableId: "cleaning_rounds", rowId: roundRowId(areaId, todayOf()) }).catch(() => null);
const myAreas = async () => (await tablesDB.listRows({ databaseId: DB, tableId: "cleaning_areas", queries: [Query.equal("createdById", "test-admin"), Query.startsWith("label", "Clean"), Query.limit(200)] })).rows;
const areaEvents = async () => (await tablesDB.listRows({ databaseId: DB, tableId: "security_events", queries: [Query.equal("type", "cleaning-area-changed"), Query.equal("actorId", "test-admin"), Query.greaterThan("createdAt", RUN_STARTED), Query.orderAsc("createdAt"), Query.limit(50)] })).rows;
const good = (over: Record<string, unknown> = {}) => ({ dormitoryId: dormA, kind: "kitchen", label: `${WORD} floor 1`, days: EVERY_DAY, plannedTime: "23:59", cleanerId: "test-cleaner", ...over });
/** Remove the test areas of this and of earlier runs, with their marks and the fault reports the marks created. */
const sweep = async () => {
  for (const area of await myAreas()) {
    const { rows } = await tablesDB.listRows({ databaseId: DB, tableId: "cleaning_rounds", queries: [Query.equal("areaId", area.$id), Query.limit(100)] });
    for (const round of rows) {
      if (round.reportId) await removeReport(round.reportId);
      await tablesDB.deleteRow({ databaseId: DB, tableId: "cleaning_rounds", rowId: round.$id }).catch(() => {});
    }
    await tablesDB.deleteRow({ databaseId: DB, tableId: "cleaning_areas", rowId: area.$id }).catch(() => {});
  }
};

beforeAll(async () => {
  await sweep(); // an earlier run may have stopped before its own clean-up
  [student1, tech1, admin, warden, cleaner] = await Promise.all([signIn("student1"), signIn("tech1"), signIn("admin"), signIn("warden"), signIn("cleaner")]);
  const { rows } = await tablesDB.listRows({ databaseId: DB, tableId: "dormitories", queries: [Query.limit(50)] });
  dormA = rows.find((d) => d.name === "Dormitory A")!.$id;
});
afterAll(async () => {
  await persistently(sweep);
  // The notifications this run caused, whoever they went to: each names the report, whose title holds this run's word.
  await persistently(async () => {
    for (let round = 0; round < 10; round++) {
      const { rows } = await tablesDB.listRows({ databaseId: DB, tableId: "notifications", queries: [Query.greaterThan("createdAt", RUN_STARTED), Query.contains("body", WORD), Query.limit(100)] });
      if (!rows.length) break;
      for (const n of rows) await tablesDB.deleteRow({ databaseId: DB, tableId: "notifications", rowId: n.$id }).catch(() => {});
    }
  });
  await persistently(() => removeTestEvents(RUN_STARTED));
});

describe("the cleaner's role", () => {
  it("FR-CLN-01: a cleaner signs in as a cleaner, opens their own page, and is refused everywhere else", async () => {
    const me = await call("/api/auth/me", { cookie: cleaner });
    expect(me.data.user).toMatchObject({ role: "cleaner", name: "Test Cleaner" });
    for (const path of ["/api/reports", "/api/staff", "/api/statistics", "/api/cleaning", "/api/office-notices", "/api/users", "/api/students", "/api/reports/extras"]) expect((await call(path, { cookie: cleaner })).status, path).toBe(403);
    for (const path of ["/api/notifications", "/api/cleaning/rounds"]) expect((await call(path, { cookie: cleaner })).status, path).toBe(200);
    // The pages: their own opens; another role's page sends them back to theirs.
    expect((await call("/cleaner", { cookie: cleaner })).status).toBe(200);
    for (const path of ["/admin/cleaning", "/admin", "/student", "/technician"]) {
      const res = await call(path, { cookie: cleaner });
      expect(res.status, path).toBe(307);
      expect(res.headers.get("location"), path).toBe("/cleaner");
    }
    // And nobody else opens the cleaner's page or reads a cleaner's rounds.
    for (const [name, cookie] of [["student", student1], ["technician", tech1], ["warden", warden], ["administrator", admin]] as const) {
      expect((await call("/cleaner", { cookie })).status, name).toBe(307);
      expect((await call("/api/cleaning/rounds", { cookie })).status, name).toBe(403);
    }
    expect((await call("/api/cleaning/rounds", {})).status).toBe(401);
  });
});

describe("areas and the weekly schedule", () => {
  it("FR-CLN-02: only an administrator adds an area, from this site, with values the server knows", async () => {
    for (const [name, cookie] of [["student", student1], ["technician", tech1], ["warden", warden], ["cleaner", cleaner]] as const) expect((await add(cookie, good())).status, name).toBe(403);
    expect((await add(undefined, good())).status).toBe(401);
    expect((await add(admin, good(), OTHER_SITE)).status).toBe(403);
    for (const bad of [
      { days: [] }, { days: [1, 1] }, { days: [8] }, { plannedTime: "25:00" }, { plannedTime: undefined }, { kind: "garage" }, { label: "x".repeat(61) },
      { dormitoryId: "no-such-dormitory" }, { dormitoryId: undefined },
      // The cleaner must be an account that holds the cleaner's role.
      { cleanerId: "test-tech1" }, { cleanerId: "test-student1" }, { cleanerId: "test-admin" }, { cleanerId: "no-such-account" },
    ]) expect((await add(admin, good(bad))).status, JSON.stringify(bad)).toBe(400);
    expect(await myAreas()).toHaveLength(0);
    expect(await areaEvents()).toHaveLength(0);
  });
  it("FR-CLN-02: an added area is stored with who added it, locked, and is on the schedule with its cleaner by name", async () => {
    const res = await add(admin, good({ label: `  ${WORD} floor 1  `, createdById: "test-student1", removedAt: "2000-01-01T00:00:00.000Z", cleanerName: "Somebody Else" }));
    expect(res.status).toBe(201);
    kitchen = res.data.id;
    const stored = await areaRow(kitchen);
    expect(stored).toMatchObject({ dormitoryId: dormA, kind: "kitchen", label: `${WORD} floor 1`, days: "1234567", plannedTime: "23:59", cleanerId: "test-cleaner", createdById: "test-admin" });
    expect(stored.removedAt ?? null).toBeNull();
    expect(stored.$permissions).toEqual([]);
    const now = await board();
    expect(now.areas.find((area) => area.id === kitchen)).toEqual({ id: kitchen, dormitoryId: dormA, dormitory: "Dormitory A", kind: "kitchen", label: `${WORD} floor 1`, days: EVERY_DAY, plannedTime: "23:59", cleanerId: "test-cleaner", cleanerName: "Test Cleaner" });
    expect(now.cleaners).toContainEqual({ id: "test-cleaner", name: "Test Cleaner" });
    expect(now.dormitories.map((d) => d.name)).toEqual(expect.arrayContaining(["Dormitory A", "Dormitory B"]));
    const [event] = await areaEvents();
    expect(event).toMatchObject({ outcome: "ok", actorRole: "admin", targetType: "cleaning-area", targetId: kitchen, detail: `Cleaning area added: Kitchen, ${WORD} floor 1.` });
  });
  it("FR-CLN-03: an area is in today's rounds only on a day of its schedule; a round planned for the end of the day is still due", async () => {
    const today = weekdayOf(todayOf());
    const tomorrow = today === 7 ? 1 : today + 1;
    bathroom = (await add(admin, good({ kind: "bathroom", label: `${WORD} floor 2`, plannedTime: "00:00" }))).data.id;
    nobodys = (await add(admin, good({ kind: "corridor", label: `${WORD} nobody`, cleanerId: "" }))).data.id;
    otherDay = (await add(admin, good({ kind: "laundry", label: `${WORD} another day`, days: [tomorrow] }))).data.id;
    const now = await board();
    expect(now.day).toBe(todayOf());
    expect(now.lateMinutes).toBe(60);
    const round = (id: string) => now.rounds.find((one) => one.areaId === id);
    expect(now.areas.map((area) => area.id)).toEqual(expect.arrayContaining([kitchen, bathroom, nobodys, otherDay]));
    expect(round(otherDay)).toBeUndefined();
    expect(round(kitchen)).toMatchObject({ dormitory: "Dormitory A", kind: "kitchen", plannedTime: "23:59", cleanerName: "Test Cleaner", state: "due", markedAt: null, note: null, reportId: null });
    expect(round(nobodys)).toMatchObject({ cleanerName: null, state: "due" });
    // Planned for midnight: late once it is past one o'clock on the dormitory's clock.
    const { time } = clockParts(new Date());
    if (time >= "01:02") expect(round(bathroom)?.state).toBe("late");
    if (time < "00:58") expect(round(bathroom)?.state).toBe("due");
    // The rounds come in the order of their planned times, and the four numbers count them.
    const times = now.rounds.map((one) => one.plannedTime);
    expect([...times].sort()).toEqual(times);
    expect(now.counts.cleaned + now.counts.due + now.counts.late + now.counts.couldNot).toBe(now.rounds.length);
  });
  it("FR-CLN-02: the name, the days, the time and the cleaner of an area can be changed; its dormitory and kind cannot", async () => {
    for (const [name, cookie] of [["student", student1], ["technician", tech1], ["warden", warden], ["cleaner", cleaner]] as const) expect((await change(cookie, nobodys, { action: "schedule", days: EVERY_DAY, plannedTime: "10:00" })).status, name).toBe(403);
    expect((await change(admin, nobodys, { action: "schedule", days: EVERY_DAY, plannedTime: "10:00" }, OTHER_SITE)).status).toBe(403);
    for (const bad of [{ action: "schedule", days: [], plannedTime: "10:00" }, { action: "schedule", days: EVERY_DAY, plannedTime: "ten" }, { action: "schedule", days: EVERY_DAY, plannedTime: "10:00", cleanerId: "test-tech1" }, { action: "move" }, {}]) {
      expect((await change(admin, nobodys, bad)).status, JSON.stringify(bad)).toBe(400);
    }
    for (const id of ["no-such-area", "bad%20id"]) expect((await change(admin, id, { action: "schedule", days: EVERY_DAY, plannedTime: "10:00" })).status, id).toBe(404);

    const res = await change(admin, nobodys, { action: "schedule", label: `${WORD} stairs side`, days: [7, 1, 3], plannedTime: "10:30", cleanerId: null, dormitoryId: "no-such-dormitory", kind: "kitchen", createdById: "test-student1" });
    expect(res.status).toBe(200);
    const stored = await areaRow(nobodys);
    expect(stored).toMatchObject({ dormitoryId: dormA, kind: "corridor", label: `${WORD} stairs side`, days: "137", plannedTime: "10:30", createdById: "test-admin" });
    expect(stored.cleanerId ?? null).toBeNull();
    expect(stored.updatedAt).toBeTruthy();
    // Back to every day, so that it is in today's rounds for the tests below.
    expect((await change(admin, nobodys, { action: "schedule", label: `${WORD} nobody`, days: EVERY_DAY, plannedTime: "23:59", cleanerId: "" })).status).toBe(200);
    const details = (await areaEvents()).map((event) => event.detail);
    expect(details).toContain(`Cleaning area changed: Corridor, ${WORD} stairs side.`);
    expect(details).toHaveLength(6);
  });
});

describe("the cleaner's rounds", () => {
  it("FR-CLN-05: a cleaner sees their own rounds of today and no others, without any account ID", async () => {
    const res = await call("/api/cleaning/rounds", { cookie: cleaner });
    expect(res.status).toBe(200);
    expect(res.headers.get("cache-control")).toBe("no-store");
    const rounds = (res.data as MyRounds).rounds.filter((round) => round.label.includes(WORD));
    expect(rounds.map((round) => round.areaId).sort()).toEqual([kitchen, bathroom].sort());
    for (const round of rounds) expect(Object.keys(round).sort()).toEqual(["areaId", "dormitory", "kind", "label", "markedAt", "note", "plannedTime", "state"]);
    expect(JSON.stringify(res.data)).not.toMatch(/test-cleaner|test-admin|cleanerId|createdById/);
    expect((res.data as MyRounds).day).toBe(todayOf());
    // A cleaner cannot ask for somebody else's rounds.
    const asked = await call("/api/cleaning/rounds?cleanerId=test-admin&all=1", { cookie: cleaner });
    expect((asked.data as MyRounds).rounds.map((round) => round.areaId)).not.toContain(nobodys);
  });
  it("FR-CLN-05: only the cleaner of an area marks its round, on a day it is planned for", async () => {
    for (const [name, cookie] of [["student", student1], ["technician", tech1], ["warden", warden], ["administrator", admin]] as const) expect((await mark(cookie, kitchen, { outcome: "done" })).status, name).toBe(403);
    expect((await mark(undefined, kitchen, { outcome: "done" })).status).toBe(401);
    expect((await mark(cleaner, kitchen, { outcome: "done" }, OTHER_SITE)).status).toBe(403);
    // An area that has no cleaner, and one that does not exist, are "not found" for this cleaner.
    for (const id of [nobodys, "no-such-area", "bad%20id"]) {
      const res = await mark(cleaner, id, { outcome: "done" });
      expect(res.status, id).toBe(404);
      expect(res.data.error, id).toBe("Round not found.");
    }
    for (const bad of [{}, { outcome: "late" }, { outcome: "could-not" }, { outcome: "could-not", category: "plumbing", reason: "abcd" }, { outcome: "could-not", category: "magic", reason: "No water at all." }]) expect((await mark(cleaner, kitchen, bad)).status, JSON.stringify(bad)).toBe(400);
    // Their own area, on a day that is not on its schedule.
    expect((await change(admin, otherDay, { action: "schedule", label: `${WORD} another day`, days: [weekdayOf(todayOf()) === 7 ? 1 : weekdayOf(todayOf()) + 1], plannedTime: "23:59", cleanerId: "test-cleaner" })).status).toBe(200);
    const notToday = await mark(cleaner, otherDay, { outcome: "done" });
    expect(notToday.status).toBe(409);
    expect(notToday.data.error).toBe("This area is not planned for today.");
    for (const id of [kitchen, bathroom, nobodys, otherDay]) expect(await roundRow(id), id).toBeNull();
  });
  it("FR-CLN-05: \"Mark done\" stores who cleaned and when; a round is marked once", async () => {
    const res = await mark(cleaner, kitchen, { outcome: "done", cleanerId: "test-admin", day: "2020-01-01", areaId: bathroom });
    expect(res.status).toBe(201);
    expect(res.data).toEqual({ state: "done", reportCreated: false });
    const stored = await roundRow(kitchen);
    expect(stored).toMatchObject({ areaId: kitchen, day: todayOf(), outcome: "done", cleanerId: "test-cleaner" });
    expect(stored!.note ?? null).toBeNull();
    expect(stored!.reportId ?? null).toBeNull();
    expect(stored!.$permissions).toEqual([]);
    expect(Math.abs(Date.now() - new Date(stored!.markedAt).getTime())).toBeLessThan(5 * 60_000);
    for (const again of [{ outcome: "done" }, { outcome: "could-not", category: "other", reason: "It was not cleaned after all." }]) {
      const second = await mark(cleaner, kitchen, again);
      expect(second.status).toBe(409);
      expect(second.data.error).toBe("This round is already marked.");
    }
    expect((await roundRow(kitchen))!.outcome).toBe("done");
    expect((await mine()).rounds.find((round) => round.areaId === kitchen)).toMatchObject({ state: "done", note: null });
    expect((await board()).rounds.find((round) => round.areaId === kitchen)).toMatchObject({ state: "done", cleanerName: "Test Cleaner", reportId: null });
  });
  it("FR-CLN-06: \"Could not clean\" stores the reason and creates a fault report about the area", async () => {
    const reason = `${WORD} the drain is blocked and the floor is under water.`;
    const res = await mark(cleaner, bathroom, { outcome: "could-not", category: "plumbing", reason: `  ${reason}  `, studentId: "test-student1", dormitoryId: "no-such-dormitory", area: "kitchen" });
    expect(res.status).toBe(201);
    expect(res.data).toEqual({ state: "could-not", reportCreated: true });
    const stored = await roundRow(bathroom);
    expect(stored).toMatchObject({ areaId: bathroom, outcome: "could-not", note: reason, cleanerId: "test-cleaner" });
    reportId = stored!.reportId;
    expect(reportId).toBeTruthy();

    // The report: about the shared area of the stored area, sent by the cleaner, new.
    const report = await tablesDB.getRow({ databaseId: DB, tableId: "fault_reports", rowId: reportId });
    expect(report).toMatchObject({
      title: `Could not clean: Bathroom, ${WORD} floor 2`, description: reason, category: "plumbing", urgency: "normal", status: "open",
      locationType: "shared", area: "bathroom", dormitory: "Dormitory A", dormitoryId: dormA, studentId: "test-cleaner", studentName: "Test Cleaner", entryAllowed: false,
    });
    expect(report.assignedToId ?? null).toBeNull();
    expect(report.$permissions).toEqual([]);
    const history = (await tablesDB.listRows({ databaseId: DB, tableId: "status_log", queries: [Query.equal("reportId", reportId), Query.limit(10)] })).rows;
    expect(history).toHaveLength(1);
    expect(history[0]).toMatchObject({ type: "created", to: "open", actorId: "test-cleaner", actorRole: "cleaner", reportOwnerId: "test-cleaner" });

    // The administrator finds it in the reports queue and on the Cleaning page; the cleaner cannot open reports.
    const queue = await call(`/api/reports?q=${encodeURIComponent(WORD)}`, { cookie: admin });
    expect(queue.data.reports.map((one: { id: string }) => one.id)).toContain(reportId);
    expect((await board()).rounds.find((round) => round.areaId === bathroom)).toMatchObject({ state: "could-not", note: reason, reportId });
    expect((await call(`/api/reports/${reportId}`, { cookie: cleaner })).status).toBe(403);
    expect((await mine()).rounds.find((round) => round.areaId === bathroom)).toMatchObject({ state: "could-not", note: reason });
    // Marked once: neither again as "could not clean" nor as done.
    expect((await mark(cleaner, bathroom, { outcome: "done" })).status).toBe(409);
    const reports = (await tablesDB.listRows({ databaseId: DB, tableId: "fault_reports", queries: [Query.equal("studentId", "test-cleaner"), Query.greaterThan("createdAt", RUN_STARTED), Query.limit(10)] })).total;
    expect(reports).toBe(1);
  });
});

describe("removing an area", () => {
  it("FR-CLN-02: only an administrator removes an area, with a reason; it leaves the schedule and stays in the database with its marks", async () => {
    for (const [name, cookie] of [["student", student1], ["technician", tech1], ["warden", warden], ["cleaner", cleaner]] as const) expect((await change(cookie, kitchen, { action: "remove", reason: "Not needed." })).status, name).toBe(403);
    expect((await change(undefined, kitchen, { action: "remove", reason: "Not needed." })).status).toBe(401);
    for (const bad of [{ action: "remove" }, { action: "remove", reason: "ab" }, { action: "remove", reason: "x".repeat(201) }]) expect((await change(admin, kitchen, bad)).status, JSON.stringify(bad).slice(0, 40)).toBe(400);
    expect((await call(`/api/cleaning/${kitchen}`, { method: "DELETE", cookie: admin })).status).toBe(405);

    const res = await change(admin, kitchen, { action: "remove", reason: "  The kitchen is closed for repairs.  ", removedById: "test-student1" });
    expect(res.status).toBe(200);
    const stored = await areaRow(kitchen);
    expect(stored).toMatchObject({ label: `${WORD} floor 1`, removedById: "test-admin", removeReason: "The kitchen is closed for repairs." });
    expect(stored.removedAt).toBeTruthy();
    const now = await board();
    expect(now.areas.map((area) => area.id)).not.toContain(kitchen);
    expect(now.rounds.map((round) => round.areaId)).not.toContain(kitchen);
    expect((await mine()).rounds.map((round) => round.areaId)).not.toContain(kitchen);
    // The mark of this morning is still there.
    expect((await roundRow(kitchen))!.outcome).toBe("done");
    // A removed area cannot be removed again, changed, or marked.
    expect((await change(admin, kitchen, { action: "remove", reason: "Once more." })).status).toBe(409);
    expect((await change(admin, kitchen, { action: "schedule", days: EVERY_DAY, plannedTime: "10:00" })).status).toBe(404);
    expect((await mark(cleaner, kitchen, { outcome: "done" })).status).toBe(404);
    expect((await areaEvents()).at(-1)).toMatchObject({ detail: `Cleaning area removed: Kitchen, ${WORD} floor 1.`, targetId: kitchen });
  });
});
