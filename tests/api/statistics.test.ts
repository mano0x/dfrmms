/**
 * Fast mode, section 6: the administrator's statistics, tested against the
 * running application (Appwrite backend). Run with:
 *   npm run test:api -- tests/api/statistics.test.ts
 *
 * Two reports of test resident student1 are used and removed afterwards,
 * with their history. Every title carries a word made for this run. The
 * statistics store nothing: the only rows this file causes besides the two
 * reports are entries in the security event log, which are removed too.
 * Requirements FR-STA-01 to FR-STA-06 (docs/statistics.md).
 */
import { Query } from "node-appwrite";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { lt } from "../../lib/messages/lt";
import { EXPORTS_PER_HOUR } from "../../lib/queue-extras";
import { STAT_PERIODS, type Statistics } from "../../lib/statistics";
import { clockParts } from "../../lib/visit-time";
import { RUN_STARTED, call, persistently, removeReport, removeTestEvents, signIn, tablesDB } from "./helpers";

const DB = "dfrmms";
const WORD = `Stats${Date.now().toString(36)}`;
const OTHER_SITE = "https://evil.example";
let student1 = "", tech1 = "", admin = "", warden = "";
let first = "", second = "";
let room = "";
let before: Statistics;
const created: string[] = [];

const numbers = (cookie: string | undefined, period?: string) => call(`/api/statistics${period === undefined ? "" : `?period=${encodeURIComponent(period)}`}`, { cookie });
const read = async (period: string) => (await numbers(admin, period)).data as Statistics;
const save = (cookie: string | undefined, body: Record<string, unknown>, origin?: string) => call("/api/statistics/export", { method: "POST", cookie, body, origin });
const patch = (cookie: string | undefined, reportId: string, body: Record<string, unknown>) => call(`/api/reports/${reportId}`, { method: "PATCH", cookie, body });
const text = (bytes: Uint8Array | null) => new TextDecoder("utf-8", { ignoreBOM: true }).decode(bytes ?? new Uint8Array());
const exportEvents = async (queries: string[] = []) =>
  (await tablesDB.listRows({ databaseId: DB, tableId: "security_events", queries: [Query.equal("type", "statistics-exported"), Query.equal("actorId", "test-admin"), ...queries, Query.orderDesc("createdAt"), Query.limit(50)] })).rows;
const line = <T extends Record<string, unknown>>(lines: T[], key: keyof T, value: unknown) => lines.find((one) => one[key] === value);
const count = (found: { reports?: number; openNow?: number } | undefined, what: "reports" | "openNow" = "reports") => found?.[what] ?? 0;
const submit = async (title: string) => {
  const res = await call("/api/reports", { method: "POST", cookie: student1, body: { title, category: "plumbing", urgency: "normal", description: "The tap in the room has dripped since this morning.", entryAllowed: true } });
  expect(res.status).toBe(201);
  created.push(res.data.report.id);
  room = res.data.report.roomNumber;
  return res.data.report.id as string;
};

beforeAll(async () => {
  [student1, tech1, admin, warden] = await Promise.all([signIn("student1", "student"), signIn("tech1", "technician"), signIn("admin", "admin"), signIn("warden", "warden")]);
  before = await read("this-month");
  // Twice the same kind of fault in the same room: also a repeat fault.
  first = await submit(`${WORD} tap drips`);
  second = await submit(`${WORD} tap drips again`);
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

describe("who gets the statistics", () => {
  it("FR-STA-01: only an administrator gets the numbers; a period that is not in the list is refused", async () => {
    for (const [name, cookie] of [["student", student1], ["technician", tech1], ["warden", warden]] as const) expect((await numbers(cookie, "all")).status, name).toBe(403);
    expect((await numbers(undefined, "all")).status).toBe(401);
    for (const bad of ["today", "2026-12", "ALL", "all;drop"]) expect((await numbers(admin, bad)).status, bad).toBe(400);
    // The address only reads.
    for (const method of ["POST", "PATCH", "DELETE"]) expect((await call("/api/statistics", { method, cookie: admin, body: {} })).status, method).toBe(405);
    const res = await numbers(admin);
    expect(res.status).toBe(200);
    expect(res.data.period).toBe("this-month");
    expect(res.headers.get("cache-control")).toBe("no-store");
  });
});

describe("the numbers", () => {
  it("FR-STA-02: a report sent now is in this month's numbers, by its category and its dormitory", async () => {
    const now = await read("this-month");
    expect(now.totals.received).toBe(before.totals.received + 2);
    expect(count(line(now.byCategory, "category", "plumbing"))).toBe(count(line(before.byCategory, "category", "plumbing")) + 2);
    const [was, is] = [line(before.byDormitory, "dormitory", "Dormitory A"), line(now.byDormitory, "dormitory", "Dormitory A")];
    expect(count(is)).toBe(count(was) + 2);
    expect(count(is, "openNow")).toBe(count(was, "openNow") + 2);
    // Nothing was repaired, confirmed or sent back by this.
    expect([now.totals.repaired, now.totals.sentBack, now.totals.ratings]).toEqual([before.totals.repaired, before.totals.sentBack, before.totals.ratings]);
    // Every report is in one category and in one dormitory line.
    expect(now.byCategory.reduce((sum, one) => sum + one.reports, 0)).toBe(now.totals.received);
    expect(now.byDormitory.reduce((sum, one) => sum + one.reports, 0)).toBe(now.totals.received);
    expect(now.byCategory.every((one) => one.sharePercent >= 0 && one.sharePercent <= 100)).toBe(true);
  });
  it("FR-STA-03: every dormitory has a line, and a longer period never holds fewer reports", async () => {
    const [month, ninety, all, last] = [await read("this-month"), await read("last-90-days"), await read("all"), await read("last-month")];
    for (const stats of [month, ninety, all, last]) expect(stats.byDormitory.map((one) => one.dormitory)).toEqual(expect.arrayContaining(["Dormitory A", "Dormitory B"]));
    expect(ninety.totals.received).toBeGreaterThanOrEqual(month.totals.received);
    expect(all.totals.received).toBeGreaterThanOrEqual(ninety.totals.received);
    expect(all.totals.received).toBeGreaterThanOrEqual(month.totals.received + last.totals.received);
    // "Open now" and "overdue" are counted today: the same in every period.
    const open = (stats: Statistics) => stats.byDormitory.map((one) => [one.dormitory, one.openNow, one.overdueNow]);
    expect(open(last)).toEqual(open(month));
    expect(open(all)).toEqual(open(month));
    expect([month.period, ninety.period, all.period, last.period]).toEqual(["this-month", "last-90-days", "all", "last-month"]);
    expect(all.from).toBeNull();
    expect(new Date(last.from!).getTime()).toBeLessThan(new Date(month.from!).getTime());
  });
  it("FR-STA-04: an assigned report is an open job of its technician, by name", async () => {
    const jobs = async () => (line((await read("this-month")).technicians, "name", "Test Technician One") as { openNow: number } | undefined)?.openNow ?? 0;
    const had = await jobs();
    expect((await patch(admin, first, { action: "assign", technicianId: "test-tech1" })).status).toBe(200);
    expect(await jobs()).toBe(had + 1);
    expect((await patch(admin, second, { action: "assign", technicianId: "test-tech1" })).status).toBe(200);
    expect(await jobs()).toBe(had + 2);
  });
  it("FR-STA-05: two reports of the same kind from the same room are a repeat fault", async () => {
    const stats = await read("last-month");
    expect(stats.repeatDays).toBe(60);
    const mine = stats.repeats.find((one) => one.category === "plumbing" && one.place.dormitory === "Dormitory A" && one.place.roomNumber === room);
    expect(mine, "the test room").toBeTruthy();
    expect(mine!.reports).toBeGreaterThanOrEqual(2);
    expect(mine!.place).toEqual({ dormitory: "Dormitory A", roomNumber: room, locationType: "room", area: null });
    expect(stats.repeats.length).toBeLessThanOrEqual(10);
    expect(stats.repeats.every((one) => one.reports > 1)).toBe(true);
  });
  it("FR-STA-04: the answer names no student, no report and no account", async () => {
    for (const period of STAT_PERIODS) {
      const res = await numbers(admin, period);
      expect(Object.keys(res.data).sort(), period).toEqual(["byCategory", "byDormitory", "from", "period", "repeatDays", "repeats", "technicians", "to", "totals"]);
      const sent = JSON.stringify(res.data);
      expect(sent, period).not.toContain(WORD);
      expect(sent, period).not.toMatch(/Test Student|test-student|test-tech|test-admin|student|@|dripped/i);
      // No field that holds an ID.
      expect(sent, period).not.toMatch(/"id"|Id"/);
      expect(sent, period).not.toContain(first);
      expect(sent, period).not.toContain(second);
    }
  });
});

describe("the exported file", () => {
  it("FR-STA-06: only an administrator exports, from this site, with a period and a language the server knows", async () => {
    for (const [name, cookie] of [["technician", tech1], ["student", student1], ["warden", warden]] as const) expect((await save(cookie, { period: "all" })).status, name).toBe(403);
    expect((await save(undefined, { period: "all" })).status).toBe(401);
    expect((await save(admin, { period: "all" }, OTHER_SITE)).status).toBe(403);
    expect((await call("/api/statistics/export", { cookie: admin })).status).toBe(405);
    for (const bad of [{ lang: "fr" }, { period: "today" }, { period: 7 }]) expect((await save(admin, bad)).status, JSON.stringify(bad)).toBe(400);
    // None of the refusals is an export.
    expect(await exportEvents([Query.greaterThan("createdAt", RUN_STARTED)])).toHaveLength(0);
  });
  it("FR-STA-06: the file holds the numbers of the period, in the reader's language, and names no student", async () => {
    const res = await save(admin, { period: "this-month", lang: "en" });
    expect(res.status).toBe(200);
    expect(res.headers.get("content-type")).toBe("text/csv; charset=utf-8");
    expect(res.headers.get("content-disposition")).toBe(`attachment; filename="statistics-this-month-${clockParts(new Date()).date}.csv"`);
    expect(res.headers.get("cache-control")).toBe("no-store");
    expect(res.headers.get("x-content-type-options")).toBe("nosniff");
    // The first three bytes mark the file as UTF-8 for a spreadsheet program.
    expect([...res.bytes!.slice(0, 3)]).toEqual([0xef, 0xbb, 0xbf]);
    const file = text(res.bytes);
    const lines = file.slice(1).split("\r\n");
    expect(lines[0]).toBe("\"Statistics\";\"This month\"");
    const now = await read("this-month");
    expect(lines).toContain(`"Reports received";"${now.totals.received}"`);
    expect(lines).toContain("\"Category\";\"Reports\";\"Share\";\"Avg. time to fix\"");
    expect(lines).toContain("\"Dormitory\";\"Reports\";\"Open now\";\"Overdue\";\"Avg. time to fix\"");
    expect(lines).toContain("\"Technician\";\"Open now\";\"Fixed\";\"Avg. time to fix\";\"Rating\"");
    expect(lines).toContain("\"Location\";\"Category\";\"Reports\"");
    expect(lines.some((one) => one.startsWith(`"Dormitory A · Room ${room}";`))).toBe(true);
    const technician = line(now.technicians, "name", "Test Technician One");
    expect(technician?.openNow).toBeGreaterThanOrEqual(2);
    expect(lines.some((one) => one.startsWith(`"Test Technician One";"${technician!.openNow}";`))).toBe(true);
    expect(file).not.toContain(WORD);
    expect(file).not.toMatch(/Test Student|test-student|@|dripped/i);

    const lithuanian = await save(admin, { period: "all", lang: "lt" });
    expect(lithuanian.status).toBe(200);
    expect(lithuanian.headers.get("content-disposition")).toContain("statistics-all-");
    expect(text(lithuanian.bytes).slice(1).split("\r\n")[0]).toBe(`"${lt["stats.title"]}";"${lt["stats.period.all"]}"`);
  });
  it("FR-STA-06: each export is in the security event log, with its period", async () => {
    const logged = await exportEvents([Query.greaterThan("createdAt", RUN_STARTED)]);
    expect(logged.map((event) => event.detail)).toEqual(["Statistics exported: period \"all\".", "Statistics exported: period \"this-month\"."]);
    for (const event of logged) {
      expect(event).toMatchObject({ outcome: "ok", actorRole: "admin", targetType: "statistics" });
      expect(event.subjectId ?? null).toBeNull();
      expect(event.$permissions).toEqual([]);
    }
  });
  it("FR-STA-06: an export beyond the hourly limit is refused and logged", async () => {
    const sinceAnHour = new Date(Date.now() - 3600_000).toISOString();
    const done = (await exportEvents([Query.greaterThan("createdAt", sinceAnHour)])).length;
    for (let n = done + 1; n <= EXPORTS_PER_HOUR; n++) expect((await save(admin, { period: "last-month" })).status, `export ${n}`).toBe(200);
    const over = await save(admin, { period: "last-month" });
    expect(over.status).toBe(429);
    expect(over.data.error).toMatch(/At most 20 exports are allowed in an hour/);
    expect(await exportEvents([Query.greaterThan("createdAt", sinceAnHour)])).toHaveLength(EXPORTS_PER_HOUR);
    const refused = (await tablesDB.listRows({ databaseId: DB, tableId: "security_events", queries: [Query.equal("type", "rate-limited"), Query.equal("targetType", "statistics-export"), Query.greaterThan("createdAt", RUN_STARTED), Query.limit(10)] })).rows;
    expect(refused).toHaveLength(1);
    expect(refused[0]).toMatchObject({ actorId: "test-admin", outcome: "refused" });
    // The numbers themselves can still be read.
    expect((await numbers(admin, "all")).status).toBe(200);
  });
});
