import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { en, placeholdersOf, type MessageKey } from "../../lib/messages/en";
import { lt } from "../../lib/messages/lt";
import { CSV_BOM } from "../../lib/queue-extras";
import { SETTINGS } from "../../lib/settings";
import {
  CUSTOM_PERIOD, STAT_CHOICES, STAT_PICKS, STAT_RANGE_MAX_DAYS, STAT_REPORTS_SHOWN, askedBounds, isStatChoice, periodBounds, periodLabel, pickedReports, rangeBounds, rangeLabel,
  reportsBehind, statisticsCsv, statisticsExportDetail, statisticsExportSchema, statisticsFileName, statisticsOf, statisticsQuerySchema, statisticsReportsSchema, type StatPick,
  type StatReport, type StatScope,
} from "../../lib/statistics";

/**
 * Group E of the order of 2026-12-07, item 18: the Statistics page takes a
 * period between two typed days and the numbers of one dormitory
 * (FR-STA-09), and a number can be opened to see the reports it counts
 * (FR-STA-10) (docs/statistics.md). Decision D108. Every name is made up.
 */
const read = (path: string): string => readFileSync(path, "utf8").replace(/\r\n/g, "\n");
const between = (text: string, from: string, to: string) => text.slice(text.indexOf(from), text.indexOf(to, text.indexOf(from)));
const server = read("lib/server/statistics.ts");
const screen = read("app/admin/statistics/screen.tsx");
const list = read("components/StatReports.tsx");
const client = read("lib/statistics-client.ts");
const route = read("app/api/statistics/reports/route.ts");

/** A Tuesday in December 2026, in winter time: the dormitory's clock is two hours ahead of UTC. */
const NOW = new Date("2026-12-08T10:00:00.000Z");
type Stored = StatReport & { title: string };
const report = (id: string, over: Partial<Stored> = {}): Stored => {
  // A stored report carries more than the statistics need: who sent it and what they wrote.
  const stored = {
    id, title: `Report ${id}`, category: "plumbing", priority: "low", status: "open", createdAt: "2026-12-02T08:00:00.000Z", resolvedAt: null, confirmedAt: null, rating: null, notFixedCount: 0,
    assignedToId: null, assignedTo: null, closeKind: null, dormitoryId: "d1", dormitory: "Dormitory A", roomNumber: "204", locationType: "room", area: null,
    studentId: "s1", studentName: "Asta Student", description: "The tap in my room drips all night.",
    ...over,
  };
  return stored;
};
const REPORTS: Stored[] = [
  // November, Dormitory A: repaired in one hour, closed, five stars.
  report("a1", { roomNumber: "201", createdAt: "2026-11-10T08:00:00.000Z", status: "closed", resolvedAt: "2026-11-10T09:00:00.000Z", confirmedAt: "2026-11-11T08:00:00.000Z", rating: 5, assignedToId: "t1", assignedTo: "Tomas Technician" }),
  // December, Dormitory A: open.
  report("a2"),
  // December, Dormitory A: electrical, repaired in two hours.
  report("a3", { category: "electrical", createdAt: "2026-12-03T08:00:00.000Z", status: "resolved", resolvedAt: "2026-12-03T10:00:00.000Z", assignedToId: "t1", assignedTo: "Tomas Technician", roomNumber: "205" }),
  // December, Dormitory A: sent back once, in progress.
  report("a4", { createdAt: "2026-12-04T08:00:00.000Z", status: "in-progress", notFixedCount: 1, assignedToId: "t1", assignedTo: "Tomas Technician", roomNumber: "206" }),
  // Dormitory B: open since October, long overdue.
  report("b1", { createdAt: "2026-10-01T08:00:00.000Z", dormitoryId: "d2", dormitory: "Dormitory B", roomNumber: "301" }),
  // Dormitory B, December: a fault and the same fault told again, merged into the first as a duplicate.
  report("b2", { createdAt: "2026-12-03T08:00:00.000Z", dormitoryId: "d2", dormitory: "Dormitory B", roomNumber: "302" }),
  report("b3", { createdAt: "2026-12-05T08:00:00.000Z", dormitoryId: "d2", dormitory: "Dormitory B", roomNumber: "302", status: "closed", closeKind: "duplicate" }),
  // No dormitory on the report.
  report("n1", { createdAt: "2026-12-06T08:00:00.000Z", dormitoryId: null, dormitory: "", roomNumber: null }),
];
const NAMES = { accounts: new Map([["t1", "Tomas Technician"]]), dormitories: new Map([["d1", "Dormitory A"], ["d2", "Dormitory B"]]) };
const november = (): StatScope => { const b = rangeBounds("2026-11-01", "2026-11-30", NOW); if (!b.ok) throw new Error(b.problem); return { bounds: b.bounds }; };
const problem = (from?: string, to?: string) => { const b = rangeBounds(from, to, NOW); return b.ok ? null : b.problem; };

describe("a period between two typed days", () => {
  it("FR-STA-09: the page offers the four fixed periods and \"between two days\"", () => {
    expect([...STAT_CHOICES]).toEqual(["this-month", "last-month", "last-90-days", "all", "custom"]);
    expect(CUSTOM_PERIOD).toBe("custom");
    for (const choice of STAT_CHOICES) expect(isStatChoice(choice), choice).toBe(true);
    for (const bad of ["today", "", 7, null]) expect(isStatChoice(bad), String(bad)).toBe(false);
    expect(periodLabel("custom", en)).toBe("Between two days");
    expect(periodLabel("custom", lt)).not.toBe(periodLabel("custom", en));
    expect(statisticsQuerySchema.safeParse({ period: "custom", from: "2026-11-01", to: "2026-11-30" }).success).toBe(true);
    for (const bad of [{ from: "1 November" }, { from: "2026-11-1" }, { to: "2026/11/30" }, { to: 5 }, { from: "2026-11-01T00:00" }]) expect(statisticsQuerySchema.safeParse({ period: "custom", ...bad }).success, JSON.stringify(bad)).toBe(false);
    expect(statisticsExportSchema.safeParse({ period: "custom", from: "2026-11-01", to: "2026-11-30", dormitoryId: "d1", lang: "lt" }).success).toBe(true);
  });
  it("FR-STA-09: both days count in full, on the dormitory's clock, also on the days the clocks change", () => {
    const month = rangeBounds("2026-11-01", "2026-11-30", NOW);
    expect(month).toEqual({ ok: true, bounds: { from: new Date("2026-10-31T22:00:00.000Z"), to: new Date("2026-11-30T22:00:00.000Z") }, range: { from: "2026-11-01", to: "2026-11-30" } });
    // One day is that whole day.
    const day = rangeBounds("2026-12-08", "2026-12-08", NOW);
    expect(day.ok && [day.bounds.from?.toISOString(), day.bounds.to.toISOString()]).toEqual(["2026-12-07T22:00:00.000Z", "2026-12-08T22:00:00.000Z"]);
    // 25 October 2026 has 25 hours in Vilnius, 29 March has 23.
    const autumn = rangeBounds("2026-10-25", "2026-10-25", NOW);
    expect(autumn.ok && (autumn.bounds.to.getTime() - autumn.bounds.from!.getTime()) / 3600000).toBe(25);
    const spring = rangeBounds("2026-03-29", "2026-03-29", NOW);
    expect(spring.ok && (spring.bounds.to.getTime() - spring.bounds.from!.getTime()) / 3600000).toBe(23);
    // The last day may still be running or to come: the period then holds what has happened so far.
    expect(rangeBounds("2026-12-01", "2026-12-31", NOW).ok).toBe(true);
  });
  it("FR-STA-09: a missing day, a day that does not exist, days in the wrong order, a first day still to come and too long a period are refused", () => {
    expect(problem(undefined, "2026-11-30")).toBe("Choose the first and the last day of the period.");
    expect(problem("2026-11-01", "")).toBe("Choose the first and the last day of the period.");
    expect(problem("2026-02-31", "2026-03-05")).toBe("That day does not exist. Choose another one.");
    expect(problem("2026-11-30", "2026-11-01")).toBe("The last day must not be before the first day.");
    expect(problem("2026-12-09", "2026-12-10")).toBe("The first day is still to come. Choose a day that has begun.");
    expect([STAT_RANGE_MAX_DAYS, SETTINGS.statisticsRangeMaxDays]).toEqual([366, 366]);
    expect(problem("2025-12-08", "2026-12-08")).toBeNull(); // 366 days
    expect(problem("2025-12-07", "2026-12-08")).toBe("Choose a period of at most 366 days.");
  });
  it("FR-STA-09: a fixed period keeps its own bounds; \"between two days\" needs the two days", () => {
    expect(askedBounds({ period: "last-month" }, NOW)).toEqual({ ok: true, bounds: periodBounds("last-month", NOW), range: null });
    // Typed days are not used for a fixed period.
    expect(askedBounds({ period: "all", from: "2026-11-01", to: "2026-11-30" }, NOW)).toMatchObject({ ok: true, range: null });
    expect(askedBounds({ period: "custom" }, NOW)).toEqual({ ok: false, problem: "Choose the first and the last day of the period." });
    expect(askedBounds({ period: "custom", from: "2026-11-01", to: "2026-11-30" }, NOW)).toEqual(rangeBounds("2026-11-01", "2026-11-30", NOW));
  });
  it("FR-STA-09: the numbers of a typed period count what was sent, repaired and rated between its days", () => {
    const stats = statisticsOf(REPORTS, "custom", NOW, NAMES, november());
    expect(stats.period).toBe("custom");
    expect(stats.totals).toMatchObject({ received: 1, repaired: 1, withinTarget: 1, sentBack: 0, rating: 5, ratings: 1 });
    expect(stats.byCategory).toEqual([{ category: "plumbing", reports: 1, sharePercent: 100, averageFixMinutes: 60 }]);
    // "Open now" and "overdue" are still counted today.
    expect(stats.byDormitory.map((line) => [line.dormitory, line.reports, line.openNow, line.overdueNow])).toEqual([["Dormitory A", 1, 2, 0], ["Dormitory B", 0, 2, 1], [null, 0, 1, 0]]);
  });
});

describe("the numbers of one dormitory", () => {
  it("FR-STA-09: with a dormitory, every number is counted from the reports of that dormitory alone", () => {
    const all = statisticsOf(REPORTS, "this-month", NOW, NAMES);
    const b = statisticsOf(REPORTS, "this-month", NOW, NAMES, { dormitoryId: "d2" });
    expect(all.totals.received).toBe(6);
    expect(b.totals.received).toBe(2);
    expect(b.byDormitory).toEqual([{ key: "d2", dormitory: "Dormitory B", reports: 2, openNow: 2, overdueNow: 1, averageFixMinutes: null }]);
    // No technician of another dormitory, no category of another dormitory.
    expect(b.technicians).toEqual([]);
    expect(b.byCategory.map((line) => [line.category, line.reports])).toEqual([["plumbing", 2]]);
    const a = statisticsOf(REPORTS, "this-month", NOW, NAMES, { dormitoryId: "d1" });
    expect(a.totals).toMatchObject({ received: 3, repaired: 1, sentBack: 1 });
    expect(a.technicians.map((line) => [line.name, line.openNow, line.fixed])).toEqual([["Tomas Technician", 1, 1]]);
    expect(a.byDormitory.map((line) => line.key)).toEqual(["d1"]);
    // A dormitory without a report still has its line of zeros.
    expect(statisticsOf([], "this-month", NOW, NAMES, { dormitoryId: "d2" }).byDormitory).toEqual([{ key: "d2", dormitory: "Dormitory B", reports: 0, openNow: 0, overdueNow: 0, averageFixMinutes: null }]);
    expect(statisticsQuerySchema.safeParse({ dormitoryId: "d1" }).success).toBe(true);
    for (const bad of ["not an id!", "", "x".repeat(37), 5]) expect(statisticsQuerySchema.safeParse({ dormitoryId: bad }).success, String(bad)).toBe(false);
  });
  it("FR-STA-09: the server works out the period before it reads, and the dormitory must be one it knows", () => {
    const asked = between(server, "function askedOf(", "\n}\n");
    expect(asked).toContain("const timed = askedBounds({ period, from: data.from, to: data.to }, now);");
    expect(asked).toContain("if (!timed.ok) throw new HttpError(400, timed.problem);");
    expect(asked).not.toMatch(/await|tablesDB|everyReport/);
    const counted = between(server, "async function counted(", "\n}\n");
    expect(counted.indexOf("if (asked.dormitoryId && !dormitories.has(asked.dormitoryId)) throw new HttpError(400, \"Choose a dormitory from the list.\");")).toBeGreaterThan(0);
    expect(counted.indexOf("if (asked.dormitoryId && !dormitories.has(asked.dormitoryId))")).toBeLessThan(counted.indexOf("everyReport([])"));
    expect(counted).toContain("const scope = { bounds: asked.bounds, dormitoryId: asked.dormitoryId };");
    for (const fn of ["statisticsFor", "statisticsReports", "exportStatistics"]) {
      const body = between(server, `export async function ${fn}(`, "\n}\n");
      expect(body.indexOf("requireAdmin(actor);"), fn).toBeLessThan(body.indexOf("askedOf("));
      expect(body.indexOf("askedOf("), fn).toBeLessThan(body.indexOf("counted("));
    }
    // The answer says what the numbers are for, and which dormitories can be chosen: their keys and names.
    expect(between(server, "export async function statisticsFor(", "\n}\n")).toContain("dormitories: [...names.dormitories].map(([key, name]) => ({ key, name }))");
  });
  it("FR-STA-09: the file and the log entry of an export say the typed days and the dormitory", () => {
    expect(statisticsExportDetail("custom", { range: { from: "2026-11-01", to: "2026-11-30" }, oneDormitory: true })).toBe("Statistics exported: period \"custom\" (2026-11-01 to 2026-11-30), one dormitory.");
    expect(statisticsExportDetail("this-month", { oneDormitory: true })).toBe("Statistics exported: period \"this-month\", one dormitory.");
    // Without them the entry is as it was.
    expect(statisticsExportDetail("all")).toBe("Statistics exported: period \"all\".");
    expect(statisticsFileName("custom", NOW)).toBe("statistics-custom-2026-12-08.csv");
    expect(rangeLabel({ from: "2026-11-01", to: "2026-11-30" })).toBe("2026-11-01 – 2026-11-30");
    const file = statisticsCsv(statisticsOf(REPORTS, "custom", NOW, NAMES, { ...november(), dormitoryId: "d1" }), en, NOW, { range: { from: "2026-11-01", to: "2026-11-30" }, dormitory: "Dormitory A" });
    const lines = file.slice(CSV_BOM.length).split("\r\n");
    expect(lines[0]).toBe("\"Statistics\";\"2026-11-01 – 2026-11-30\"");
    expect(lines[2]).toBe("\"Dormitory\";\"Dormitory A\"");
    // Without a dormitory the file has no such line.
    expect(statisticsCsv(statisticsOf(REPORTS, "this-month", NOW, NAMES), en, NOW).slice(CSV_BOM.length).split("\r\n")[2]).toBe("");
    const run = between(server, "export async function exportStatistics(", "\n}\n");
    expect(run).toContain("const csv = statisticsCsv(statistics, messagesFor(parsed.data.lang ?? DEFAULT_LOCALE), now, { range: asked.range, dormitory });");
    // The typed days are checked before the hourly limit is counted and before anything is written.
    expect(run.indexOf("askedOf(")).toBeLessThan(run.indexOf("return oneAtATime("));
  });
  it("FR-STA-09: the page has a field for each of the two days and a list of the dormitories, each with a visible label", () => {
    for (const [id, key] of [["stats-from", "stats.from"], ["stats-to", "stats.to"], ["stats-dormitory-filter", "stats.col.dormitory"]]) {
      expect(screen, id).toContain(`<label htmlFor="${id}" className="mb-1 block text-xs font-medium text-ink-2">{t("${key}")}</label>`);
      expect(screen.match(new RegExp(`id="${id}"`, "g")), id).toHaveLength(1);
    }
    expect(screen).toContain("<input id=\"stats-from\" type=\"date\"");
    expect(screen).toContain("<input id=\"stats-to\" type=\"date\"");
    expect(screen).toContain("{period === CUSTOM_PERIOD && (");
    expect(screen).toContain("<option value=\"\">{t(\"stats.filter.all\")}</option>");
    expect(screen).toContain("{dormitories.map((d) => <option key={d.key} value={d.key}>{d.name}</option>)}");
    // The same rule as the server checks the days; while they cannot be used nothing is asked for and the reason is shown.
    expect(screen).toContain("const typed = period === CUSTOM_PERIOD ? rangeBounds(from, to) : null;");
    expect(screen).toContain("() => (rangeProblem ? null : { period, ...(period === CUSTOM_PERIOD ? { from, to } : {}), ...(dormitoryId ? { dormitoryId } : {}) }),");
    expect(screen).toContain("if (!signedIn || !ask) return;");
    expect(screen).toContain("{from && to && rangeProblem ? rangeProblem : t(\"stats.range.hint\")}");
    expect(screen).toContain("subtitle={t(\"stats.subtitle\", { period: periodText, dormitory: dormitoryText })}");
    expect(en["stats.subtitle"]).toBe("Period: {period}. Dormitory: {dormitory}.");
    expect(client).toContain("export const fetchStatistics = (ask: StatAsk) => api<StatisticsAnswer>(`/api/statistics?${search(ask)}`);");
  });
  it("FR-STA-05: a report merged into another one as a duplicate is the same fault told twice, not a repeat fault", () => {
    // b2 and b3 are the same room and category within the days of a repeat fault; b3 was merged into b2.
    expect(statisticsOf(REPORTS, "this-month", NOW, NAMES).repeats).toEqual([]);
    const cameBack = REPORTS.map((r) => (r.id === "b3" ? { ...r, closeKind: null, status: "open" } : r));
    expect(statisticsOf(cameBack, "this-month", NOW, NAMES).repeats.map((line) => [line.place.roomNumber, line.reports])).toEqual([["302", 2]]);
    // It is still a report that was received.
    expect(pickedReports(REPORTS, "received", null, "this-month", NOW, NAMES).map((r) => r.id)).toContain("b3");
  });
});

describe("the reports behind a number", () => {
  const scopes: [string, "this-month" | "all" | "custom", StatScope][] = [["this month", "this-month", {}], ["all time", "all", {}], ["November", "custom", november()], ["Dormitory A", "this-month", { dormitoryId: "d1" }], ["Dormitory B, all time", "all", { dormitoryId: "d2" }]];

  it("FR-STA-10: nine numbers can be opened, and the list behind each is exactly as long as the number", () => {
    expect([...STAT_PICKS]).toEqual(["received", "repaired", "within-target", "sent-back", "rated", "category", "dormitory", "dormitory-open", "dormitory-overdue"]);
    for (const [name, period, scope] of scopes) {
      const stats = statisticsOf(REPORTS, period, NOW, NAMES, scope);
      const count = (pick: StatPick, key?: string) => pickedReports(REPORTS, pick, key, period, NOW, NAMES, scope).length;
      expect([count("received"), count("repaired"), count("within-target"), count("sent-back"), count("rated")], name)
        .toEqual([stats.totals.received, stats.totals.repaired, stats.totals.withinTarget, stats.totals.sentBack, stats.totals.ratings]);
      for (const line of stats.byCategory) expect(count("category", line.category), `${name}: ${line.category}`).toBe(line.reports);
      for (const line of stats.byDormitory) {
        expect([count("dormitory", line.key), count("dormitory-open", line.key), count("dormitory-overdue", line.key)], `${name}: ${line.dormitory}`).toEqual([line.reports, line.openNow, line.overdueNow]);
      }
    }
  });
  it("FR-STA-10: which reports they are", () => {
    const ids = (pick: StatPick, key?: string, scope: StatScope = {}) => pickedReports(REPORTS, pick, key, "this-month", NOW, NAMES, scope).map((r) => r.id);
    expect(ids("received")).toEqual(["a2", "a3", "a4", "b2", "b3", "n1"]);
    expect(ids("repaired")).toEqual(["a3"]);
    expect(ids("within-target")).toEqual(["a3"]);
    expect(ids("sent-back")).toEqual(["a4"]);
    expect(ids("rated")).toEqual([]);
    expect(ids("category", "electrical")).toEqual(["a3"]);
    expect(ids("category", "heating")).toEqual([]);
    expect(ids("dormitory", "d2")).toEqual(["b2", "b3"]);
    // "Open now" and "overdue" are counted today, whatever the period: b1 was sent in October.
    expect(ids("dormitory-open", "d2")).toEqual(["b1", "b2"]);
    expect(ids("dormitory-overdue", "d2")).toEqual(["b1"]);
    // The line "no dormitory" has the empty key.
    expect(ids("dormitory", "")).toEqual(["n1"]);
    expect(ids("dormitory")).toEqual(["n1"]);
    // With the numbers of one dormitory, a line of another dormitory has nothing behind it.
    expect(ids("dormitory", "d2", { dormitoryId: "d1" })).toEqual([]);
    expect(ids("received", undefined, { dormitoryId: "d1" })).toEqual(["a2", "a3", "a4"]);
  });
  it("FR-STA-10: the list is the newest reports first, as short lines that name no student and carry no ID", () => {
    const behind = reportsBehind(REPORTS, "received", null, "this-month", NOW, NAMES);
    expect(behind.total).toBe(6);
    expect(behind.reports.map((r) => r.title)).toEqual(["Report n1", "Report b3", "Report a4", "Report a3", "Report b2", "Report a2"]);
    expect(behind.reports[2]).toEqual({ title: "Report a4", category: "plumbing", status: "in-progress", createdAt: "2026-12-04T08:00:00.000Z", dormitory: "Dormitory A", roomNumber: "206", locationType: "room", area: null });
    expect(behind.reports[0].dormitory).toBeNull();
    for (const line of behind.reports) expect(Object.keys(line).sort()).toEqual(["area", "category", "createdAt", "dormitory", "locationType", "roomNumber", "status", "title"]);
    expect(JSON.stringify(behind)).not.toMatch(/Asta|studentId|studentName|drips all night|"s1"|"t1"|assignedToId|"id"|dormitoryId/);
    // The present name of the dormitory is shown, not the one written on the report long ago.
    const renamed = { ...NAMES, dormitories: new Map([["d1", "House One"], ["d2", "Dormitory B"]]) };
    expect(reportsBehind(REPORTS, "category", "electrical", "this-month", NOW, renamed).reports[0].dormitory).toBe("House One");
  });
  it("FR-STA-10: at most two hundred reports are listed, and the answer still says how many there are", () => {
    expect([STAT_REPORTS_SHOWN, SETTINGS.statisticsReportsShown]).toEqual([200, 200]);
    const many = Array.from({ length: 205 }, (_, i) => report(`m${i}`, { createdAt: new Date(Date.UTC(2026, 11, 1, 0, i)).toISOString() }));
    const behind = reportsBehind(many, "received", null, "this-month", NOW, NAMES);
    expect(behind.total).toBe(205);
    expect(behind.reports).toHaveLength(200);
    expect(behind.reports[0].title).toBe("Report m204");
  });
  it("FR-STA-10: the number comes from a fixed list; anything else is refused", () => {
    for (const pick of STAT_PICKS) expect(statisticsReportsSchema.safeParse({ pick }).success, pick).toBe(true);
    expect(statisticsReportsSchema.safeParse({ period: "custom", from: "2026-11-01", to: "2026-11-30", dormitoryId: "d1", pick: "category", key: "plumbing" }).success).toBe(true);
    for (const bad of [{}, { pick: "students" }, { pick: "" }, { pick: 5 }, { pick: "category", key: "x".repeat(81) }, { pick: "category", key: 5 }]) expect(statisticsReportsSchema.safeParse(bad).success, JSON.stringify(bad)).toBe(false);
  });
  it("FR-STA-10: only an administrator gets the list; the server counts it again with the rule of the number and writes nothing", () => {
    const run = between(server, "export async function statisticsReports(", "\n}\n");
    const order = ["requireAdmin(actor);", "statisticsReportsSchema.safeParse(query ?? {})", "const asked = askedOf(parsed.data, now);", "await counted(asked, now);", "return reportsBehind(reports, parsed.data.pick, parsed.data.key ?? null, asked.period, now, names, scope);"];
    for (const step of order) expect(run, step).toContain(step);
    for (let i = 1; i < order.length; i++) expect(run.indexOf(order[i - 1]), order[i]).toBeLessThan(run.indexOf(order[i]));
    expect(run).not.toMatch(/recordEvent|createRow|updateRow|deleteRow/);
    expect(route).toContain("const guard = await requireCaller(request, [\"admin\"]);");
    expect(route).toContain("statisticsQuery(request, [\"period\", \"from\", \"to\", \"dormitoryId\", \"pick\", \"key\"])");
    expect(route).toMatch(/export async function GET\(/);
    expect(route).not.toMatch(/export async function (POST|PATCH|PUT|DELETE)\(/);
    // Only the named parts of the address are read; an empty one is left out.
    const query = between(server, "export function statisticsQuery(", "\n}\n");
    expect(query).toContain("for (const name of names) {");
    expect(query).toContain("if (value !== null && value !== \"\") query[name] = value;");
  });
  it("FR-STA-10: a number that counts something is a button with a name; a zero is plain text", () => {
    const number = between(list, "export function StatNumber(", "\n}\n");
    expect(number).toContain("if (count <= 0) return <>{children ?? count}</>;");
    expect(number).toContain("<button type=\"button\" className={cx(numberBtn, className)} aria-label={t(\"stats.behind.open\", { name })} onClick={() => onOpen(name)}>");
    expect(list).toContain("inline-flex min-h-11 min-w-11 items-center justify-center rounded-lg border border-line-strong");
    // The five numbers at the top, the reports of each category, and three numbers of each dormitory.
    expect(screen.match(/<StatNumber /g)).toHaveLength(9);
    for (const opener of ["open(\"received\")", "open(\"repaired\")", "open(\"within-target\")", "open(\"sent-back\")", "open(\"rated\")", "open(\"category\", line.category)", "open(\"dormitory\", line.key)", "open(\"dormitory-open\", line.key)", "open(\"dormitory-overdue\", line.key)"])
      expect(screen, opener).toContain(`onOpen={${opener}}`);
    expect(en["stats.behind.hint"]).toBe("A number in a frame can be clicked: it shows the reports it counts.");
  });
  it("FR-STA-10: the list belongs to the numbers on the page: it is not opened while they are old, and it closes when the period or the dormitory changes", () => {
    expect(screen).toContain("if (!stale) setOpened({ pick, key, name });");
    expect(screen).toContain("{opened && ask && !stale && <StatReports key={`${opened.pick}:${opened.key ?? \"\"}`} ask={ask} opened={opened} onClose={() => setOpened(null)} />}");
    expect(between(screen, "const choose = (value: string) => {", "\n  };\n")).toContain("setOpened(null);");
    expect(between(screen, "const narrow = (change: () => void) => {", "\n  };\n")).toContain("setOpened(null);");
    expect(screen.match(/narrow\(\(\) => set(From|To|DormitoryId)\(e\.target\.value\)\)/g)).toHaveLength(3);
    const panel = between(list, "export function StatReports(", "\n}\n");
    expect(panel).toContain("fetchStatReports(ask, opened.pick, opened.key)");
    expect(panel).toContain("let current = true;");
    expect(panel).toContain("<table aria-labelledby=\"stats-behind\"");
    expect(panel.match(/<th scope="col"/g)).toHaveLength(5);
    expect(panel).toContain("<th scope=\"row\" className=\"break-words px-2.5 py-3 text-left font-medium text-ink\">{report.title}</th>");
    expect(panel).toContain("{answer.total > answer.reports.length && <> {t(\"stats.behind.cut\", { shown: answer.reports.length })}</>}");
    expect(client).toContain("api<{ total: number; reports: ListedReport[] }>(`/api/statistics/reports?${search({ ...ask, pick, key })}`);");
    expect(list).not.toMatch(/(text|bg|border|ring)-(red|amber|orange|rose|blue|green|yellow|brown)\b|#[0-9a-f]{3,6}\b|rgb\(/i);
  });
  it("FR-STA-10: every new word is in English and in the Lithuanian draft, with the same blanks", () => {
    const added: MessageKey[] = [
      "stats.period.custom", "stats.from", "stats.to", "stats.range.hint", "stats.filter.all", "stats.behind.hint", "stats.behind.open", "stats.behind.title", "stats.behind.count", "stats.behind.cut",
      "stats.behind.empty", "stats.behind.close", "stats.behind.loading", "stats.behind.error", "stats.col.report", "stats.col.status", "stats.col.sent",
    ];
    expect(added).toHaveLength(17);
    for (const key of added) {
      expect(en[key], key).toBeTruthy();
      expect(lt[key], key).toBeTruthy();
      expect(lt[key], key).not.toBe(en[key]);
      expect(placeholdersOf(lt[key]), key).toEqual(placeholdersOf(en[key]));
    }
  });
});
