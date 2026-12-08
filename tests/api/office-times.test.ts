/**
 * Office times (Group C of the owner's order of 2026-12-07, item 7),
 * tested against the running application (Appwrite backend). Run with:
 *   npm run test:api -- tests/api/office-times.test.ts
 *
 * Test accounts only. The times are set on a dormitory that this file
 * creates for itself (its name starts with OFFICE-TEST) and removes again
 * with the server key: the office times of a real dormitory are never
 * changed here. Before and after, the file compares what the real
 * dormitories hold. The log entries of the run are removed at the end.
 * Requirements FR-NOT-07 and FR-NOT-08 (docs/office-times.md).
 */
import { Query } from "node-appwrite";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { OfficeTimes, OfficeTimesForAdmin, OfficeTimesList } from "../../lib/office-times";
import { RUN_STARTED, call, persistently, removeTestEvents, signIn, tablesDB } from "./helpers";

const DB = "dfrmms";
const OTHER_SITE = "https://evil.example";
const MARK = "OFFICE-TEST";
const NAME = `${MARK} House ${Date.now().toString(36)}`;
const NOTE = "Closed on 24 December. (A made-up note of the tests.)";
const WEEK = [{ from: "09:00", to: "17:00" }, { from: "09:00", to: "17:00" }, null, { from: "10:00", to: "12:30" }, { from: "09:00", to: "15:00" }, null, null];
let student1 = "", roomless = "", tech1 = "", admin = "", warden = "", cleaner = "";
let dormId = "";
/** What the real dormitories held before this run: this file must not change it. */
let realBefore = "";

const save = (cookie: string | undefined, id: string, body: Record<string, unknown>, origin?: string) => call(`/api/office-times/${id}`, { method: "PATCH", cookie, body, origin });
const list = async <T extends OfficeTimes = OfficeTimes>(cookie: string) => (await call("/api/office-times", { cookie })).data as OfficeTimesList<T>;
const dormitories = async () => (await tablesDB.listRows({ databaseId: DB, tableId: "dormitories", queries: [Query.limit(100)] })).rows;
const realTimes = async () =>
  JSON.stringify((await dormitories()).filter((row) => !String(row.name).startsWith(MARK)).map((row) => [row.$id, row.officeTimes ?? null, row.officeNote ?? null, row.officeTimesSetAt ?? null, row.officeTimesSetById ?? null]).sort());
const events = async (type: string) =>
  (await tablesDB.listRows({ databaseId: DB, tableId: "security_events", queries: [Query.equal("type", type), Query.equal("actorId", "test-admin"), Query.greaterThan("createdAt", RUN_STARTED), Query.orderAsc("createdAt"), Query.limit(50)] })).rows;
/** The dormitories of the tests (found by their mark, also those of an earlier run that broke off). */
const removeMine = async () => {
  for (const row of await dormitories()) if (String(row.name).startsWith(MARK)) await tablesDB.deleteRow({ databaseId: DB, tableId: "dormitories", rowId: row.$id });
};

beforeAll(async () => {
  [student1, roomless, tech1, admin, warden, cleaner] = await Promise.all([signIn("student1"), signIn("roomless1"), signIn("tech1"), signIn("admin"), signIn("warden"), signIn("cleaner")]);
  await removeMine();
  realBefore = await realTimes();
  const made = await call("/api/accommodation/dormitories", { method: "POST", cookie: admin, body: { name: NAME, address: "Made-up street 1" } });
  if (made.status !== 201) throw new Error(`The dormitory of the tests could not be created (HTTP ${made.status}).`);
  dormId = made.data.dormitory.id as string;
});
afterAll(async () => {
  await persistently(removeMine);
  await persistently(() => removeTestEvents(RUN_STARTED));
});

describe("setting the office times", () => {
  it("FR-NOT-07: only an administrator sets them, from this site, for a dormitory that exists, with seven days", async () => {
    const good = { days: WEEK, note: NOTE };
    for (const [name, cookie] of [["student", student1], ["technician", tech1], ["warden", warden], ["cleaner", cleaner]] as const) expect((await save(cookie, dormId, good)).status, name).toBe(403);
    expect((await save(undefined, dormId, good)).status).toBe(401);
    expect((await save(admin, dormId, good, OTHER_SITE)).status).toBe(403);
    const bad = [
      {}, { days: WEEK.slice(0, 6) }, { days: [...WEEK, null] }, { days: "always" }, { days: WEEK.map(() => ({ from: "9", to: "17" })) },
      { days: WEEK.map(() => ({ from: "17:00", to: "09:00" })) }, { days: WEEK.map(() => ({ from: "09:00", to: "09:00" })) }, { days: WEEK.map(() => ({ from: "25:00", to: "26:00" })) },
      { days: WEEK, note: "x".repeat(301) }, { days: WEEK, note: 7 },
    ];
    for (const body of bad) expect((await save(admin, dormId, body)).status, JSON.stringify(body).slice(0, 60)).toBe(400);
    for (const none of ["no-such-dormitory", "bad%20id"]) expect((await save(admin, none, good)).status, none).toBe(404);
    for (const method of ["DELETE", "PUT", "POST"]) expect((await call(`/api/office-times/${dormId}`, { method, cookie: admin })).status, method).toBe(405);
    const row = await tablesDB.getRow({ databaseId: DB, tableId: "dormitories", rowId: dormId });
    expect(row.officeTimes ?? null).toBeNull();
    expect(await events("office-times-set")).toHaveLength(0);
  });
  it("FR-NOT-07: the times and the note are stored with who set them and when, whatever else the request says, and the change is logged", async () => {
    const res = await save(admin, dormId, { days: WEEK, note: `  ${NOTE}  `, officeTimesSetById: "test-student1", name: "Changed", active: false, setByName: "Somebody Else" });
    expect(res.status).toBe(200);
    expect(res.data).toMatchObject({ dormitoryId: dormId, dormitoryName: NAME, days: WEEK, note: NOTE, setByName: "Test Administrator" });
    const row = await tablesDB.getRow({ databaseId: DB, tableId: "dormitories", rowId: dormId });
    expect(row).toMatchObject({ name: NAME, officeTimes: "09:00-17:00;09:00-17:00;-;10:00-12:30;09:00-15:00;-;-", officeNote: NOTE, officeTimesSetById: "test-admin" });
    expect(row.active).not.toBe(false);
    expect(Math.abs(Date.now() - new Date(row.officeTimesSetAt).getTime())).toBeLessThan(5 * 60_000);
    const [event, ...more] = await events("office-times-set");
    expect(more).toHaveLength(0);
    expect(event).toMatchObject({ outcome: "ok", actorRole: "admin", targetType: "dormitory", targetId: dormId, detail: `Office times of "${NAME}" set: open on 4 of 7 days, with a note.` });
    // The log says what was set, never the text of the note.
    expect(String(event.detail)).not.toContain("24 December");
  });
  it("FR-NOT-07: saving again replaces the times; an empty note takes the note away", async () => {
    const closed = WEEK.map(() => null);
    const res = await save(admin, dormId, { days: closed, note: "" });
    expect(res.status).toBe(200);
    const row = await tablesDB.getRow({ databaseId: DB, tableId: "dormitories", rowId: dormId });
    expect(row.officeTimes).toBe("-;-;-;-;-;-;-");
    expect(row.officeNote ?? null).toBeNull();
    expect((await save(admin, dormId, { days: WEEK, note: NOTE })).status).toBe(200);
    expect(await events("office-times-set")).toHaveLength(3);
  });
});

describe("reading the office times", () => {
  it("FR-NOT-07: the administrator sees every dormitory in use, with who set the times", async () => {
    const all = await list<OfficeTimesForAdmin>(admin);
    expect(all.own).toBe(false);
    const mine = all.offices.find((office) => office.dormitoryId === dormId);
    expect(mine).toMatchObject({ dormitoryName: NAME, days: WEEK, note: NOTE, setByName: "Test Administrator" });
    expect(all.offices.length).toBeGreaterThanOrEqual(2);
    // Names, never the ID of an account or an e-mail address.
    expect(JSON.stringify(all)).not.toMatch(/test-admin|officeTimesSetById|setById|@example\.com/);
  });
  it("FR-NOT-08: a student with a room gets the office times of their own dormitory and of no other", async () => {
    const res = await call("/api/office-times", { cookie: student1 });
    expect(res.status).toBe(200);
    expect(res.headers.get("cache-control")).toBe("no-store");
    const own = res.data as OfficeTimesList;
    expect(own.own).toBe(true);
    expect(own.offices).toHaveLength(1);
    expect(own.offices[0].dormitoryName).toBe("Dormitory A");
    expect(Object.keys(own.offices[0]).sort()).toEqual(["days", "dormitoryId", "dormitoryName", "note", "setAt"]);
    // A request cannot ask for another dormitory.
    const asked = (await call(`/api/office-times?dormitoryId=${dormId}&all=1`, { cookie: student1 })).data as OfficeTimesList;
    expect(asked.offices.map((office) => office.dormitoryName)).toEqual(["Dormitory A"]);
  });
  it("FR-NOT-08: a student without a room gets every dormitory in use, with the times and the note and nothing about who set them", async () => {
    const all = await list(roomless);
    expect(all.own).toBe(false);
    const mine = all.offices.find((office) => office.dormitoryId === dormId);
    expect(mine).toMatchObject({ dormitoryName: NAME, days: WEEK, note: NOTE });
    expect(Object.keys(mine!).sort()).toEqual(["days", "dormitoryId", "dormitoryName", "note", "setAt"]);
    expect(JSON.stringify(all)).not.toMatch(/Test Admin|test-admin|setBy/);
  });
  it("FR-NOT-08: nobody else reads them, and nobody who is not signed in", async () => {
    for (const [name, cookie] of [["technician", tech1], ["warden", warden], ["cleaner", cleaner]] as const) expect((await call("/api/office-times", { cookie })).status, name).toBe(403);
    expect((await call("/api/office-times", {})).status).toBe(401);
  });
  it("FR-NOT-07: the office times of the real dormitories are as they were before this run", async () => {
    expect(await realTimes()).toBe(realBefore);
  });
});
