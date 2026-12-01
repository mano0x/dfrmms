/**
 * Phase 5 of the upgrade, Step C: what the administrator's reports queue
 * got more, tested against the running application (Appwrite backend).
 * Run with:
 *   npm run test:api -- tests/api/queue-extras.test.ts
 *
 * Four reports of test resident student1 are used and removed afterwards,
 * with their history. Every title carries a word made for this run. One
 * title begins with "=", to show that the exported file makes it plain
 * text. Requirements FR-ADM-11 to FR-ADM-14 and NFR-10
 * (docs/reports-queue.md).
 */
import { Query } from "node-appwrite";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { EXPORTS_PER_HOUR, weekStartUtc } from "../../lib/queue-extras";
import { RUN_STARTED, call, persistently, removeReport, removeTestEvents, signIn, tablesDB } from "./helpers";

const DB = "dfrmms";
const WORD = `Queue${Date.now().toString(36)}`;
const OTHER_SITE = "https://evil.example";
let student1 = "", tech1 = "", admin = "", warden = "";
let first = "", second = "", formula = "", kitchen = "";
const created: string[] = [];

type Extras = { jobs: Record<string, number>; resolvedThisWeek: number; averageFixMinutes: number | null; fixedInPeriod: number };
type Place = { earlier: number; sameCategory: number; latest: Record<string, unknown>[] };
const patch = (cookie: string | undefined, reportId: string, body: Record<string, unknown>) => call(`/api/reports/${reportId}`, { method: "PATCH", cookie, body });
const extras = async (cookie: string) => (await call("/api/reports/extras", { cookie })).data.extras as Extras;
const place = (cookie: string | undefined, reportId: string) => call(`/api/reports/${reportId}/place`, { cookie });
const exportList = (cookie: string | undefined, body: Record<string, unknown>, origin?: string) => call("/api/reports/export", { method: "POST", cookie, body, origin });
const text = (bytes: Uint8Array | null) => new TextDecoder("utf-8", { ignoreBOM: true }).decode(bytes ?? new Uint8Array());
const countRows = async (queries: string[]) => (await tablesDB.listRows({ databaseId: DB, tableId: "fault_reports", queries: [...queries, Query.limit(1)] })).total;
const exportEvents = async (queries: string[] = []) =>
  (await tablesDB.listRows({ databaseId: DB, tableId: "security_events", queries: [Query.equal("type", "reports-exported"), Query.equal("actorId", "test-admin"), ...queries, Query.orderDesc("createdAt"), Query.limit(50)] })).rows;
const submit = async (title: string, extra: Record<string, unknown> = {}) => {
  const res = await call("/api/reports", { method: "POST", cookie: student1, body: { title, category: "plumbing", urgency: "normal", description: "The tap in the room has dripped since this morning.", entryAllowed: true, ...extra } });
  expect(res.status).toBe(201);
  created.push(res.data.report.id);
  return res.data.report.id as string;
};

beforeAll(async () => {
  [student1, tech1, admin, warden] = await Promise.all([signIn("student1", "student"), signIn("tech1", "technician"), signIn("admin", "admin"), signIn("warden", "warden")]);
  first = await submit(`${WORD} tap drips`);
  second = await submit(`${WORD} tap drips again`);
  formula = await submit(`=1+1 ${WORD} "quoted"; title`, { category: "electrical" });
  kitchen = await submit(`${WORD} kitchen sink is blocked`, { location: "shared", area: "kitchen" });
});
afterAll(async () => {
  await persistently(async () => {
    for (const reportId of created) await removeReport(reportId);
  });
  // The notifications this run caused, whoever they went to: each names a report whose title holds this run's word.
  await persistently(async () => {
    for (let round = 0; round < 10; round++) {
      const { rows } = await tablesDB.listRows({ databaseId: DB, tableId: "notifications", queries: [Query.greaterThan("createdAt", RUN_STARTED), Query.contains("body", WORD), Query.limit(100)] });
      if (!rows.length) break;
      for (const n of rows) await tablesDB.deleteRow({ databaseId: DB, tableId: "notifications", rowId: n.$id }).catch(() => {});
    }
  });
  await persistently(() => removeTestEvents(RUN_STARTED));
});

describe("a report that does not exist", () => {
  it("NFR-10: a report that is not there, or an ID that is not one, is still \"not found\"", async () => {
    for (const id of ["no-such-report-id", "x", "bad%20id%21", "a".repeat(40)]) {
      const res = await call(`/api/reports/${id}`, { cookie: admin });
      expect(res.status, id).toBe(404);
      expect(res.data.error, id).toBe("Report not found.");
    }
    expect((await call(`/api/reports/${first}`, { cookie: admin })).status).toBe(200);
  });
});

describe("the unfinished jobs of each technician, and the two counts", () => {
  it("FR-ADM-11: only an administrator gets the numbers", async () => {
    for (const [name, cookie] of [["technician", tech1], ["student", student1], ["warden", warden]] as const) expect((await call("/api/reports/extras", { cookie })).status, name).toBe(403);
    expect((await call("/api/reports/extras", {})).status).toBe(401);
    expect((await call("/api/reports/extras", { method: "POST", cookie: admin, body: {} })).status).toBe(405);
  });
  it("FR-ADM-11: the number of a technician is their reports that wait for the visit or are in progress, and it follows an assignment", async () => {
    const working = (id: string) => countRows([Query.equal("assignedToId", id), Query.equal("status", ["assigned", "in-progress"])]);
    const before = await extras(admin);
    expect(before.jobs["test-tech1"] ?? 0).toBe(await working("test-tech1"));
    expect((await patch(admin, first, { action: "assign", technicianId: "test-tech1" })).status).toBe(200);
    expect((await patch(admin, second, { action: "assign", technicianId: "test-tech1" })).status).toBe(200);
    const after = await extras(admin);
    expect(after.jobs["test-tech1"]).toBe((before.jobs["test-tech1"] ?? 0) + 2);
    expect(after.jobs["test-tech1"]).toBe(await working("test-tech1"));
    // Every number in the answer is a count of at least one job, by account ID; a technician without a job is simply not listed.
    for (const [id, count] of Object.entries(after.jobs)) {
      expect(id).toMatch(/^[A-Za-z0-9._-]{1,36}$/);
      expect(count).toBeGreaterThan(0);
    }
    expect(JSON.stringify(after)).not.toMatch(/@|name/i);
  });
  it("FR-ADM-13: a repair made now is counted in \"Resolved this week\" and in the average of the last 30 days", async () => {
    const repairedSince = (from: Date) => countRows([Query.equal("status", ["resolved", "closed"]), Query.greaterThanEqual("resolvedAt", from.toISOString())]);
    const before = await extras(admin);
    expect(before.resolvedThisWeek).toBe(await repairedSince(weekStartUtc()));
    // The technician enters (the student allowed it on the form) and marks the job as done.
    expect((await patch(tech1, first, { action: "start", mode: "absence" })).status).toBe(200);
    expect((await patch(tech1, first, { action: "status", status: "resolved" })).status).toBe(200);
    const after = await extras(admin);
    expect(after.resolvedThisWeek).toBe(before.resolvedThisWeek + 1);
    expect(after.fixedInPeriod).toBe(before.fixedInPeriod + 1);
    expect(after.resolvedThisWeek).toBe(await repairedSince(weekStartUtc()));
    expect(typeof after.averageFixMinutes).toBe("number");
    expect(after.averageFixMinutes).toBeGreaterThanOrEqual(0);
    // The repaired job is no longer an unfinished one.
    expect(after.jobs["test-tech1"]).toBe((before.jobs["test-tech1"] ?? 0) - 1);
    // Sent back as "not fixed", it is no repair any more.
    expect((await patch(student1, first, { action: "not-fixed", reason: "The tap still drips after the repair." })).status).toBe(200);
    const sentBack = await extras(admin);
    expect(sentBack.resolvedThisWeek).toBe(before.resolvedThisWeek);
    expect(sentBack.fixedInPeriod).toBe(before.fixedInPeriod);
  });
});

describe("the history of a place", () => {
  it("FR-ADM-12: only an administrator reads it, and a report that does not exist has none", async () => {
    for (const [name, cookie] of [["technician", tech1], ["student", student1], ["warden", warden]] as const) expect((await place(cookie, second)).status, name).toBe(403);
    expect((await place(undefined, second)).status).toBe(401);
    expect((await place(admin, "no-such-report-id")).status).toBe(404);
  });
  it("FR-ADM-12: the earlier reports of the same room are counted, the newest first, as short lines without any person", async () => {
    const res = await place(admin, second);
    expect(res.status).toBe(200);
    const history = res.data.place as Place;
    expect(history.earlier).toBeGreaterThanOrEqual(1);
    expect(history.sameCategory).toBeGreaterThanOrEqual(1);
    expect(history.sameCategory).toBeLessThanOrEqual(history.earlier);
    expect(history.latest.length).toBe(Math.min(history.earlier, 5));
    // The report sent just before it, from the same room, is the newest line.
    expect(history.latest[0]).toMatchObject({ id: first, category: "plumbing" });
    for (const line of history.latest) expect(Object.keys(line).sort()).toEqual(["category", "createdAt", "id", "status", "title"]);
    // The report itself and a later one are never in it.
    expect(history.latest.map((line) => line.id)).not.toContain(second);
    expect(history.latest.map((line) => line.id)).not.toContain(formula);
    expect(JSON.stringify(history)).not.toMatch(/test-student1|Test Student|studentId|studentName/);
    // The first report of the run has none of this run before it.
    const earlier = (await place(admin, first)).data.place as Place;
    expect(earlier.earlier).toBe(history.earlier - 1);
  });
  it("FR-ADM-12: a shared area has its own history: reports about a room are not in it", async () => {
    const res = await place(admin, kitchen);
    expect(res.status).toBe(200);
    const ids = (res.data.place as Place).latest.map((line) => line.id);
    for (const id of [first, second, formula]) expect(ids).not.toContain(id);
    // And the kitchen is not in the history of the room.
    expect(((await place(admin, formula)).data.place as Place).latest.map((line) => line.id)).not.toContain(kitchen);
  });
});

describe("\"Export list\"", () => {
  it("FR-ADM-14: only an administrator exports, from this site, with filters the list knows", async () => {
    for (const [name, cookie] of [["technician", tech1], ["student", student1], ["warden", warden]] as const) expect((await exportList(cookie, { q: WORD })).status, name).toBe(403);
    expect((await exportList(undefined, { q: WORD })).status).toBe(401);
    expect((await exportList(admin, { q: WORD }, OTHER_SITE)).status).toBe(403);
    expect((await call("/api/reports/export", { cookie: admin })).status).toBe(405);
    for (const bad of [{ lang: "fr" }, { status: "burning" }, { sort: "random" }, { q: "x" }, { assigned: "me" }]) expect((await exportList(admin, bad)).status, JSON.stringify(bad)).toBe(400);
    // None of the refusals is an export.
    expect(await exportEvents([Query.greaterThan("createdAt", RUN_STARTED)])).toHaveLength(0);
  });
  it("FR-ADM-14: the file holds the reports the filters show, one line each, and a title that begins with \"=\" is plain text", async () => {
    const res = await exportList(admin, { q: WORD, sort: "oldest", lang: "en" });
    expect(res.status).toBe(200);
    expect(res.headers.get("content-type")).toBe("text/csv; charset=utf-8");
    expect(res.headers.get("content-disposition")).toMatch(/^attachment; filename="reports-\d{4}-\d{2}-\d{2}\.csv"$/);
    expect(res.headers.get("cache-control")).toBe("no-store");
    expect(res.headers.get("x-exported-rows")).toBe("4");
    expect(res.headers.get("x-export-cut")).toBe("0");
    const file = text(res.bytes);
    // The mark Excel needs, then the headings, then one line for each report, each ended as Excel expects.
    expect(file.charCodeAt(0)).toBe(0xfeff);
    const lines = file.slice(1).split("\r\n");
    expect(lines.pop()).toBe("");
    expect(lines).toHaveLength(5);
    expect(lines[0]).toBe("\"Report\";\"Place\";\"Category\";\"Urgency\";\"Student chose\";\"Status\";\"Assigned to\";\"Submitted\";\"Due\";\"Overdue\";\"Resolved\"");
    // Oldest first, as asked for.
    expect(lines[1].startsWith(`"${WORD} tap drips";`)).toBe(true);
    expect(lines[2].startsWith(`"${WORD} tap drips again";`)).toBe(true);
    // The title that would be a formula has an apostrophe in front; its quotes are doubled and its ";" stays inside the cell.
    expect(lines[3].startsWith(`"'=1+1 ${WORD} ""quoted""; title";`)).toBe(true);
    expect(lines[4]).toContain("Kitchen");
    for (const line of lines) expect(line.match(/";"/g)).toHaveLength(line === lines[3] ? 10 : 10);
    // The technician's name is a column of the list; nothing about the student is in the file.
    expect(lines[1]).toContain("\"Test Technician One\"");
    expect(file).not.toMatch(/Test Student|test-student1|@example\.com|dripped since this morning/);
  });
  it("FR-ADM-14: the words follow the language of the page, and a filter narrows the file", async () => {
    const res = await exportList(admin, { q: WORD, category: "electrical", lang: "lt" });
    expect(res.status).toBe(200);
    const lines = text(res.bytes).slice(1).split("\r\n").filter(Boolean);
    expect(lines).toHaveLength(2);
    expect(lines[0].startsWith("\"Pranešimas\";\"Vieta\";\"Kategorija\"")).toBe(true);
    expect(lines[1]).toContain(`=1+1 ${WORD}`);
    expect(res.headers.get("x-exported-rows")).toBe("1");
  });
  it("FR-ADM-14: each export is in the security event log, with the number of reports and without the text that was searched for", async () => {
    const logged = await exportEvents([Query.greaterThan("createdAt", RUN_STARTED)]);
    expect(logged).toHaveLength(2);
    for (const entry of logged) {
      expect(entry).toMatchObject({ actorId: "test-admin", actorRole: "admin", outcome: "ok", targetType: "reports" });
      expect(entry.subjectId ?? null).toBeNull();
      expect(String(entry.detail)).not.toContain(WORD);
      expect(String(entry.detail)).toContain("a search text");
    }
    expect(logged.map((entry) => String(entry.detail)).sort()).toEqual([
      "Reports queue exported: 1 report. Filters: category electrical, a search text.",
      "Reports queue exported: 4 reports. Filters: a search text.",
    ]);
  });
  it("FR-ADM-14: an export beyond the hourly limit is refused and logged", async () => {
    // Exports of the test administrator in the last hour, also from before this run, count towards the limit.
    const sinceAnHour = new Date(Date.now() - 60 * 60 * 1000).toISOString();
    const done = (await exportEvents([Query.greaterThan("createdAt", sinceAnHour)])).length;
    for (let n = done + 1; n <= EXPORTS_PER_HOUR; n++) expect((await exportList(admin, { q: WORD, category: "electrical" })).status, `export ${n}`).toBe(200);
    const over = await exportList(admin, { q: WORD, category: "electrical" });
    expect(over.status).toBe(429);
    expect(over.data.error).toMatch(/At most 20 exports are allowed in an hour/);
    expect(await exportEvents([Query.greaterThan("createdAt", sinceAnHour)])).toHaveLength(EXPORTS_PER_HOUR);
    const refused = (await tablesDB.listRows({ databaseId: DB, tableId: "security_events", queries: [Query.equal("type", "rate-limited"), Query.equal("targetType", "export"), Query.greaterThan("createdAt", RUN_STARTED), Query.limit(10)] })).rows;
    expect(refused).toHaveLength(1);
    expect(refused[0]).toMatchObject({ actorId: "test-admin", outcome: "refused" });
  });
});
