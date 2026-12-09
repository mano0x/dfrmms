import { describe, expect, it } from "vitest";
import type { Actor } from "../../lib/access";
import { en } from "../../lib/messages/en";
import { lt } from "../../lib/messages/lt";
import { CSV_BOM } from "../../lib/queue-extras";
import { valueWord } from "../../lib/queue-words";
import { SETTINGS } from "../../lib/settings";
import {
  barWidths, chartsOf, type Statistics,
  DEFAULT_PERIOD, REPEATS_SHOWN, REPEAT_DAYS, STAT_PERIODS, averageRating, canSeeStatistics, dormitoryLabel, fixedInTime, inPeriod, isRepair, isStatPeriod, percentLabel,
  percentOf, periodBounds, periodLabel, ratingLabel, repeatFaults, statisticsCsv, statisticsExportDetail, statisticsExportSchema, statisticsFileName, statisticsOf,
  statisticsQuerySchema, technicianLabel, type StatReport,
} from "../../lib/statistics";

/**
 * Fast mode, section 6: the rules of the administrator's Statistics page
 * (docs/statistics.md). Requirements FR-STA-01 to FR-STA-06. Decision D83.
 * Every name below is made up.
 */
const admin: Actor = { id: "a1", name: "Ona Admin", role: "admin" };
const others: Actor[] = [
  { id: "t1", name: "Tomas Technician", role: "technician" }, { id: "s1", name: "Asta Student", role: "student" }, { id: "w1", name: "Vida Warden", role: "warden", dormitoryId: "d1" },
];

/** The middle of December 2026, in winter time: the dormitory's clock is two hours ahead of UTC. */
const NOW = new Date("2026-12-15T10:00:00.000Z");
const iso = (date: Date | null) => date?.toISOString() ?? null;

const report = (id: string, over: Partial<StatReport> = {}): StatReport => {
  // A stored report carries more than the statistics need: who sent it and what they wrote. The statistics must not pass that on.
  const stored = {
    id, category: "plumbing", priority: "low", status: "open", createdAt: "2026-12-01T08:00:00.000Z", resolvedAt: null, confirmedAt: null, rating: null, notFixedCount: 0,
    assignedToId: null, assignedTo: null, closeKind: null, dormitoryId: "d1", dormitory: "Dormitory A", roomNumber: "204", locationType: "room", area: null,
    studentId: "s1", studentName: "Asta Student", title: "Tap drips", description: "The tap in my room drips all night.",
    ...over,
  };
  return stored;
};

const REPORTS: StatReport[] = [
  // Repaired in 12 hours, within the 24 hours of "high"; confirmed with five stars.
  report("r1", { priority: "high", status: "closed", resolvedAt: "2026-12-01T20:00:00.000Z", confirmedAt: "2026-12-02T09:00:00.000Z", rating: 5, assignedToId: "t1", assignedTo: "Tomas Technician" }),
  // The same room and the same category again, at a bed: repaired in 216 hours, after the 168 hours of "low"; sent back once.
  report("r2", { createdAt: "2026-12-03T08:00:00.000Z", status: "resolved", resolvedAt: "2026-12-12T08:00:00.000Z", notFixedCount: 1, assignedToId: "t1", assignedTo: "Tomas Technician", locationType: "bed" }),
  // In progress and overdue (72 hours for "medium" ran out on 8 December).
  report("r3", { category: "electrical", priority: "medium", createdAt: "2026-12-05T08:00:00.000Z", status: "in-progress", assignedToId: "t2", assignedTo: "Rasa Repair", dormitoryId: "d2", dormitory: "Dormitory B", roomNumber: "11" }),
  // Sent in November, repaired in December (288 hours, far after the 4 hours of "critical"); two stars.
  report("r4", { category: "electrical", priority: "critical", createdAt: "2026-11-20T08:00:00.000Z", status: "closed", resolvedAt: "2026-12-02T08:00:00.000Z", confirmedAt: "2026-12-03T08:00:00.000Z", rating: 2, assignedToId: "t2", assignedTo: "Rasa Repair", dormitoryId: "d2", dormitory: "Dormitory B", roomNumber: "11" }),
  // An older report that carries only the name of the dormitory. Open, not overdue yet.
  report("r5", { category: "heating", createdAt: "2026-12-10T08:00:00.000Z", dormitoryId: null, dormitory: "dormitory a", roomNumber: "300" }),
  // Rejected as "not a fault".
  report("r6", { category: "furniture", createdAt: "2026-12-11T08:00:00.000Z", status: "closed", closeKind: "rejected" }),
  // Long ago, by a technician who has had nothing since.
  report("r7", { createdAt: "2026-09-01T08:00:00.000Z", status: "closed", resolvedAt: "2026-09-02T08:00:00.000Z", assignedToId: "t3", assignedTo: "Jonas Former" }),
];
const NAMES = { accounts: new Map([["t1", "Tomas Technician"], ["s1", "Asta Student"]]), dormitories: new Map([["d1", "Dormitory A"], ["d2", "Dormitory B"], ["d3", "Dormitory C"]]) };
const december = () => statisticsOf(REPORTS, "this-month", NOW, NAMES);

describe("who sees the statistics, and for which period", () => {
  it("FR-STA-01: only an administrator sees the statistics", () => {
    expect(canSeeStatistics(admin)).toBe(true);
    for (const actor of others) expect(canSeeStatistics(actor), actor.role).toBe(false);
  });
  it("FR-STA-01: four periods can be chosen; without a choice it is this month; anything else is refused", () => {
    expect(STAT_PERIODS).toEqual(["this-month", "last-month", "last-90-days", "all"]);
    expect(DEFAULT_PERIOD).toBe("this-month");
    for (const period of STAT_PERIODS) expect(statisticsQuerySchema.safeParse({ period }).success, period).toBe(true);
    expect(statisticsQuerySchema.safeParse({}).success).toBe(true);
    for (const bad of ["today", "", "THIS-MONTH", 7, null, "2026-12"]) {
      expect(statisticsQuerySchema.safeParse({ period: bad }).success, String(bad)).toBe(false);
      expect(isStatPeriod(bad), String(bad)).toBe(false);
    }
    expect(statisticsExportSchema.safeParse({ period: "all", lang: "lt" }).success).toBe(true);
    expect(statisticsExportSchema.safeParse({ lang: "de" }).success).toBe(false);
  });
  it("FR-STA-01: a month is the month of the dormitory's clock, in winter and in summer", () => {
    // December in Vilnius starts at 22:00 UTC on 30 November.
    expect(iso(periodBounds("this-month", NOW).from)).toBe("2026-11-30T22:00:00.000Z");
    expect(periodBounds("this-month", NOW).to.getTime()).toBeGreaterThan(NOW.getTime());
    expect(iso(periodBounds("last-month", NOW).from)).toBe("2026-10-31T22:00:00.000Z");
    expect(iso(periodBounds("last-month", NOW).to)).toBe("2026-11-30T22:00:00.000Z");
    // Half past midnight on 1 December in Vilnius is still 30 November in UTC: the month is December.
    expect(iso(periodBounds("this-month", new Date("2026-11-30T22:30:00.000Z")).from)).toBe("2026-11-30T22:00:00.000Z");
    // In July the clock is three hours ahead.
    expect(iso(periodBounds("this-month", new Date("2026-07-10T10:00:00.000Z")).from)).toBe("2026-06-30T21:00:00.000Z");
    // In January the month before is December of the year before.
    const january = periodBounds("last-month", new Date("2027-01-15T10:00:00.000Z"));
    expect([iso(january.from), iso(january.to)]).toEqual(["2026-11-30T22:00:00.000Z", "2026-12-31T22:00:00.000Z"]);
    expect(iso(periodBounds("last-90-days", NOW).from)).toBe("2026-09-16T10:00:00.000Z");
    expect(periodBounds("all", NOW).from).toBeNull();
  });
  it("FR-STA-01: a moment belongs to a period from its first instant up to, and not including, its end", () => {
    const november = periodBounds("last-month", NOW);
    expect(inPeriod("2026-10-31T22:00:00.000Z", november)).toBe(true);
    expect(inPeriod("2026-10-31T21:59:59.999Z", november)).toBe(false);
    expect(inPeriod("2026-11-30T21:59:59.999Z", november)).toBe(true);
    expect(inPeriod("2026-11-30T22:00:00.000Z", november)).toBe(false);
    // A report sent at this very moment is in the running month.
    expect(inPeriod(NOW.toISOString(), periodBounds("this-month", NOW))).toBe(true);
    for (const none of [null, undefined, "", "not a date"]) expect(inPeriod(none, periodBounds("all", NOW)), String(none)).toBe(false);
  });
});

describe("the five numbers", () => {
  it("FR-STA-02: reports are counted where they were sent, repairs where they were resolved, ratings where they were confirmed", () => {
    const { totals } = december();
    // Sent in December: r1, r2, r3, r5 and r6. r4 was sent in November.
    expect(totals.received).toBe(5);
    // Resolved in December: r1 (12 h), r2 (216 h) and r4 (288 h). The average is 172 hours.
    expect(totals.repaired).toBe(3);
    expect(totals.averageFixMinutes).toBe(172 * 60);
    // In time: r1 alone.
    expect([totals.withinTarget, totals.withinTargetPercent]).toEqual([1, 33]);
    expect(totals.sentBack).toBe(1);
    expect([totals.rating, totals.ratings]).toEqual([3.5, 2]);

    const november = statisticsOf(REPORTS, "last-month", NOW, NAMES).totals;
    expect(november).toEqual({ received: 1, repaired: 0, averageFixMinutes: null, withinTarget: 0, withinTargetPercent: null, sentBack: 0, rating: null, ratings: 0 });
    expect(statisticsOf(REPORTS, "all", NOW, NAMES).totals).toMatchObject({ received: 7, repaired: 4 });
    expect(statisticsOf([], "this-month", NOW, NAMES).totals).toMatchObject({ received: 0, averageFixMinutes: null, withinTargetPercent: null, rating: null });
  });
  it("FR-STA-02: a repair is resolved or closed with its time, and not rejected; \"in time\" is the target time of the priority", () => {
    expect(isRepair({ status: "resolved", resolvedAt: "2026-12-01T10:00:00.000Z" })).toBe(true);
    expect(isRepair({ status: "closed", resolvedAt: "2026-12-01T10:00:00.000Z", closeKind: "student" })).toBe(true);
    expect(isRepair({ status: "closed", resolvedAt: "2026-12-01T10:00:00.000Z", closeKind: "rejected" })).toBe(false);
    // An old report was resolved before the time was stored: it is not guessed.
    expect(isRepair({ status: "closed", resolvedAt: null })).toBe(false);
    expect(isRepair({ status: "in-progress", resolvedAt: "2026-12-01T10:00:00.000Z" })).toBe(false);

    expect(SETTINGS.targetHours).toEqual({ critical: 4, high: 24, medium: 72, low: 168 });
    const sent = "2026-12-01T08:00:00.000Z";
    expect(fixedInTime({ createdAt: sent, priority: "critical", resolvedAt: "2026-12-01T12:00:00.000Z" })).toBe(true);
    expect(fixedInTime({ createdAt: sent, priority: "critical", resolvedAt: "2026-12-01T12:00:00.001Z" })).toBe(false);
    expect(fixedInTime({ createdAt: sent, priority: "low", resolvedAt: "2026-12-08T08:00:00.000Z" })).toBe(true);
    expect(fixedInTime({ createdAt: sent, priority: "low", resolvedAt: null })).toBe(false);
    expect(fixedInTime({ createdAt: "not a date", priority: "low", resolvedAt: sent })).toBe(false);
  });
  it("FR-STA-02: a share is a whole number of per cent, and a rating one decimal place; with nothing to count there is no number", () => {
    expect([percentOf(1, 3), percentOf(2, 3), percentOf(0, 4), percentOf(4, 4)]).toEqual([33, 67, 0, 100]);
    expect(percentOf(0, 0)).toBeNull();
    expect(averageRating([{ rating: 5 }, { rating: 4 }, { rating: 4 }])).toEqual({ rating: 4.3, ratings: 3 });
    // Only whole stars from 1 to 5 count.
    expect(averageRating([{ rating: 0 }, { rating: 6 }, { rating: 2.5 }, { rating: null }, {}])).toEqual({ rating: null, ratings: 0 });
  });
});

describe("the tables", () => {
  it("FR-STA-03: by category: the reports sent in the period, their share, and the average of the repairs of that category", () => {
    expect(december().byCategory).toEqual([
      { category: "plumbing", reports: 2, sharePercent: 40, averageFixMinutes: 114 * 60 },
      // One electrical report was sent in December (r3); the electrical repair of December is r4.
      { category: "electrical", reports: 1, sharePercent: 20, averageFixMinutes: 288 * 60 },
      { category: "furniture", reports: 1, sharePercent: 20, averageFixMinutes: null },
      { category: "heating", reports: 1, sharePercent: 20, averageFixMinutes: null },
    ]);
    expect(statisticsOf([], "this-month", NOW, NAMES).byCategory).toEqual([]);
  });
  it("FR-STA-03: by dormitory: every dormitory is listed; \"open now\" and \"overdue\" are counted today, whatever the period", () => {
    const lines = december().byDormitory;
    expect(lines).toEqual([
      // r5 carries only the name "dormitory a" and is counted with Dormitory A.
      // Changed on purpose on 2026-12-08 (Group E of the order of 2026-12-07, item 18): each line also carries its key, so that a number of it can be opened.
      { key: "d1", dormitory: "Dormitory A", reports: 4, openNow: 1, overdueNow: 0, averageFixMinutes: 114 * 60 },
      { key: "d2", dormitory: "Dormitory B", reports: 1, openNow: 1, overdueNow: 1, averageFixMinutes: 288 * 60 },
      { key: "d3", dormitory: "Dormitory C", reports: 0, openNow: 0, overdueNow: 0, averageFixMinutes: null },
    ]);
    const november = statisticsOf(REPORTS, "last-month", NOW, NAMES).byDormitory;
    expect(november.map((line) => [line.dormitory, line.reports, line.openNow, line.overdueNow])).toEqual([["Dormitory A", 0, 1, 0], ["Dormitory B", 1, 1, 1], ["Dormitory C", 0, 0, 0]]);
  });
  it("FR-STA-03: a report without a dormitory gets its own line, and a dormitory that no longer exists keeps the name written on the report", () => {
    const lines = statisticsOf([report("x1", { dormitoryId: null, dormitory: "" }), report("x2", { dormitoryId: "gone", dormitory: "Old House" })], "this-month", NOW, NAMES).byDormitory;
    expect(lines.map((line) => [line.dormitory, line.reports])).toEqual([["Dormitory A", 0], ["Dormitory B", 0], ["Dormitory C", 0], ["Old House", 1], [null, 1]]);
    // Without such a report there is no empty line "no dormitory".
    expect(december().byDormitory.some((line) => line.dormitory === null)).toBe(false);
  });
  it("FR-STA-04: per technician: open jobs today, repairs and their average in the period, and the rating", () => {
    expect(december().technicians).toEqual([
      { name: "Tomas Technician", openNow: 0, fixed: 2, averageFixMinutes: 114 * 60, rating: 5, ratings: 1 },
      // No account name is known for t2: the name written on the report is used.
      { name: "Rasa Repair", openNow: 1, fixed: 1, averageFixMinutes: 288 * 60, rating: 2, ratings: 1 },
    ]);
    // A technician with nothing open and nothing in the period is not listed; in "all time" he is.
    // The order: most repairs first; with the same number, the one with more open jobs.
    expect(statisticsOf(REPORTS, "all", NOW, NAMES).technicians.map((line) => line.name)).toEqual(["Tomas Technician", "Rasa Repair", "Jonas Former"]);
    // A report nobody was assigned to belongs to no technician.
    expect(statisticsOf([report("x1")], "this-month", NOW, NAMES).technicians).toEqual([]);
  });
  it("FR-STA-04: the answer names no student and carries no account ID", () => {
    for (const period of STAT_PERIODS) {
      const text = JSON.stringify(statisticsOf(REPORTS, period, NOW, NAMES));
      expect(text, period).not.toMatch(/Asta|Student|studentId|studentName|Tap drips|drips all night|"s1"|"t1"|"t2"|"t3"|assignedToId|"id"/);
    }
    expect(Object.keys(december()).sort()).toEqual(["byCategory", "byDormitory", "from", "period", "repeatDays", "repeats", "technicians", "to", "totals"]);
  });
});

describe("repeat faults", () => {
  it("FR-STA-05: the same place and the same category more than once in sixty days is a repeat fault", () => {
    expect(REPEAT_DAYS).toBe(60);
    expect(REPEAT_DAYS).toBe(SETTINGS.repeatFaultDays);
    const lines = december().repeats;
    expect(lines).toEqual([
      // The newest first when the number is the same.
      { place: { dormitory: "Dormitory B", roomNumber: "11", locationType: "room", area: null }, category: "electrical", reports: 2, latestAt: "2026-12-05T08:00:00.000Z" },
      // r2 is a fault at a bed of room 204: it is a fault in that room.
      { place: { dormitory: "Dormitory A", roomNumber: "204", locationType: "room", area: null }, category: "plumbing", reports: 2, latestAt: "2026-12-03T08:00:00.000Z" },
    ]);
    expect(december().repeatDays).toBe(60);
    // The period of the page does not change them: they are always the last sixty days.
    expect(statisticsOf(REPORTS, "last-month", NOW, NAMES).repeats).toEqual(lines);
  });
  it("FR-STA-05: another category, another room, an older report and a rejected report do not make a repeat", () => {
    const name = () => "Dormitory A";
    const first = report("a");
    expect(repeatFaults([first, report("b", { category: "heating" })], NOW, name)).toEqual([]);
    expect(repeatFaults([first, report("b", { roomNumber: "205" })], NOW, name)).toEqual([]);
    expect(repeatFaults([first, report("b", { dormitoryId: "d2", dormitory: "Dormitory B" })], NOW, name)).toEqual([]);
    expect(repeatFaults([first, report("b", { closeKind: "rejected", status: "closed" })], NOW, name)).toEqual([]);
    // 61 days before "now" is outside; 59 days is inside.
    expect(repeatFaults([first, report("b", { createdAt: "2026-10-15T09:00:00.000Z" })], NOW, name)).toEqual([]);
    expect(repeatFaults([first, report("b", { createdAt: "2026-10-17T11:00:00.000Z" })], NOW, name)).toHaveLength(1);
    // A room report without a room number matches nothing, not even another one like it.
    expect(repeatFaults([report("a", { roomNumber: "" }), report("b", { roomNumber: "" })], NOW, name)).toEqual([]);
  });
  it("FR-STA-05: a shared area is a place of its own, and the list holds the ten places with the most reports", () => {
    const kitchen = { locationType: "shared", area: "kitchen", roomNumber: "" };
    const [line] = repeatFaults([report("a", kitchen), report("b", kitchen), report("c", kitchen), report("d", { ...kitchen, area: "laundry" })], NOW, () => "Dormitory A");
    expect(line).toMatchObject({ place: { dormitory: "Dormitory A", roomNumber: null, locationType: "shared", area: "kitchen" }, reports: 3 });

    expect(REPEATS_SHOWN).toBe(10);
    const many = Array.from({ length: 12 }, (_, room) => Array.from({ length: room === 5 ? 3 : 2 }, (_, n) => report(`m${room}-${n}`, { roomNumber: String(100 + room) }))).flat();
    const listed = repeatFaults(many, NOW, () => "Dormitory A");
    expect(listed).toHaveLength(10);
    expect(listed[0]).toMatchObject({ reports: 3, place: { roomNumber: "105" } });
  });
});

describe("the words and the exported file", () => {
  it("FR-STA-06: a number that cannot be counted is said in words, in both languages", () => {
    expect([percentLabel(81, en), percentLabel(0, en), percentLabel(null, en)]).toEqual(["81%", "0%", "No repair yet"]);
    expect([ratingLabel(4.3, en), ratingLabel(5, en), ratingLabel(null, en)]).toEqual(["4.3 of 5", "5.0 of 5", "No rating yet"]);
    expect(ratingLabel(4.3, lt)).toBe("4.3 iš 5");
    expect([dormitoryLabel("Dormitory A", en), dormitoryLabel(null, en)]).toEqual(["Dormitory A", "No dormitory on the report"]);
    expect([technicianLabel("Tomas Technician", en), technicianLabel("", en)]).toEqual(["Tomas Technician", "Unknown technician"]);
    expect(STAT_PERIODS.map((period) => periodLabel(period, en))).toEqual(["This month", "Last month", "Last 90 days", "All time"]);
    for (const period of STAT_PERIODS) expect(periodLabel(period, lt), period).not.toBe(periodLabel(period, en));
  });
  it("FR-STA-06: the file holds the five numbers and the four tables, in the reader's language", () => {
    const file = statisticsCsv(december(), en, NOW);
    expect(file.startsWith(CSV_BOM)).toBe(true);
    const lines = file.slice(CSV_BOM.length).split("\r\n");
    expect(lines[0]).toBe("\"Statistics\";\"This month\"");
    // The moment of the export, on the dormitory's clock.
    expect(lines[1]).toBe("\"Exported\";\"2026-12-15 12:00\"");
    expect(lines).toContain("\"Reports received\";\"5\"");
    expect(lines).toContain("\"Average time to fix\";\"7 d 4 h\";\"Repairs in the period: 3\"");
    expect(lines).toContain("\"Fixed within target time\";\"33%\";\"1 of 3 repairs\"");
    expect(lines).toContain("\"Reopened by students\";\"1\"");
    expect(lines).toContain("\"Student rating\";\"3.5 of 5\";\"Ratings: 2\"");
    expect(lines).toContain("\"Category\";\"Reports\";\"Share\";\"Avg. time to fix\"");
    expect(lines).toContain(`"${valueWord(en, "category", "plumbing")}";"2";"40%";"4 d 18 h"`);
    expect(lines).toContain("\"Dormitory\";\"Reports\";\"Open now\";\"Overdue\";\"Avg. time to fix\"");
    expect(lines).toContain("\"Dormitory C\";\"0\";\"0\";\"0\";\"No repair yet\"");
    expect(lines).toContain("\"Technician\";\"Open now\";\"Fixed\";\"Avg. time to fix\";\"Rating\"");
    expect(lines).toContain("\"Rasa Repair\";\"1\";\"1\";\"12 d 0 h\";\"2.0 of 5\"");
    expect(lines).toContain("\"Location\";\"Category\";\"Reports\"");
    expect(lines).toContain(`"Dormitory A · Room 204";"${valueWord(en, "category", "plumbing")}";"2"`);
    // The four headings of the tables, in the order of the page.
    const at = (text: string) => lines.findIndex((line) => line.startsWith(`"${text}"`));
    const order = [at("Reports by category"), at("By dormitory"), at("Technician workload"), at("Repeat faults")];
    expect(order.every((index) => index > 0)).toBe(true);
    expect([...order].sort((a, b) => a - b)).toEqual(order);
    expect(file).not.toMatch(/Asta|Tap drips/);

    const lithuanian = statisticsCsv(december(), lt, NOW);
    expect(lithuanian).toContain(`"${lt["stats.title"]}";"${lt["stats.period.this-month"]}"`);
    expect(lithuanian).toContain(`"${lt["stats.card.received"]}";"5"`);
    expect(lithuanian).not.toContain("Reports received");
  });
  it("FR-STA-06: a name that a spreadsheet program would run as a formula is made plain text", () => {
    const names = { ...NAMES, accounts: new Map([["t1", "=HYPERLINK(\"http://evil.example\")"]]), dormitories: new Map([["d1", "+Dormitory \"A\""], ["d2", "Dormitory B"]]) };
    const file = statisticsCsv(statisticsOf(REPORTS, "this-month", NOW, names), en, NOW);
    expect(file).toContain("\"'=HYPERLINK(\"\"http://evil.example\"\")\";");
    expect(file).toContain("\"'+Dormitory \"\"A\"\"\";");
    expect(file).not.toMatch(/(^|;|\n)"[=+\-@]/);
  });
  it("FR-STA-06: the file is named after the period and the day, and the log entry says which period was exported", () => {
    expect(statisticsFileName("this-month", NOW)).toBe("statistics-this-month-2026-12-15.csv");
    // Late in the evening in UTC it is already the next day on the dormitory's clock.
    expect(statisticsFileName("all", new Date("2026-12-15T23:30:00.000Z"))).toBe("statistics-all-2026-12-16.csv");
    for (const period of STAT_PERIODS) expect(statisticsFileName(period, NOW)).toMatch(/^[A-Za-z0-9._-]+\.csv$/);
    expect(statisticsExportDetail("last-90-days")).toBe("Statistics exported: period \"last-90-days\".");
  });
});

describe("the graphs of the statistics (FR-STA-08, 2026-12-05)", () => {
  const stats: Statistics = {
    period: "this-month", from: "2026-11-30T22:00:00.000Z", to: "2026-12-05T12:00:00.000Z",
    totals: { received: 12, repaired: 8, averageFixMinutes: 90, withinTarget: 6, withinTargetPercent: 75, sentBack: 1, rating: 4.5, ratings: 4 },
    byCategory: [
      { category: "plumbing", reports: 7, sharePercent: 58, averageFixMinutes: 60 },
      { category: "electrical", reports: 5, sharePercent: 42, averageFixMinutes: null },
    ],
    byDormitory: [
      { key: "d1", dormitory: "Dormitory A", reports: 9, openNow: 2, overdueNow: 1, averageFixMinutes: 80 },
      { key: "", dormitory: null, reports: 3, openNow: 0, overdueNow: 0, averageFixMinutes: null },
    ],
    technicians: [
      { name: "Tomas Technikas", openNow: 1, fixed: 6, averageFixMinutes: 70, rating: 5, ratings: 2 },
      { name: "", openNow: 0, fixed: 2, averageFixMinutes: null, rating: null, ratings: 0 },
    ],
    repeats: [], repeatDays: 30,
  };

  it("FR-STA-08: the longest bar is 100, the others in proportion; nothing is 0 and something is never too short to see", () => {
    expect(barWidths([12, 6, 3])).toEqual([100, 50, 25]);
    expect(barWidths([7, 5])).toEqual([100, 71]);
    // A small number beside a large one is still a bar.
    expect(barWidths([1000, 1, 0])).toEqual([100, 2, 0]);
    // No reports at all: no bar, and no division by nothing.
    expect(barWidths([0, 0])).toEqual([0, 0]);
    expect(barWidths([])).toEqual([]);
    // A number that is not a number draws nothing and does not spoil the others.
    expect(barWidths([4, Number.NaN, -3, 2])).toEqual([100, 0, 0, 50]);
    for (const width of barWidths([3, 9, 27, 81, 0.5])) expect(width >= 0 && width <= 100 && Number.isInteger(width)).toBe(true);
  });
  it("FR-STA-08: a graph holds no number of its own: each bar is a number of a card or a table, under the same name", () => {
    const charts = chartsOf(stats, en);
    expect(charts.outcome).toEqual([
      { label: "Reports received", value: 12 },
      { label: "Repairs done", value: 8 },
      { label: "Fixed within target time", value: 6 },
      { label: "Reopened by students", value: 1 },
    ]);
    expect(charts.category).toEqual(stats.byCategory.map((line) => ({ label: valueWord(en, "category", line.category), value: line.reports })));
    expect(charts.dormitory).toEqual([{ label: "Dormitory A", value: 9 }, { label: dormitoryLabel(null, en), value: 3 }]);
    expect(charts.technician).toEqual([{ label: "Tomas Technikas", value: 6 }, { label: technicianLabel("", en), value: 2 }]);
    // The order is the order of the tables: nothing is sorted again.
    expect(charts.category.map((row) => row.value)).toEqual(stats.byCategory.map((line) => line.reports));
  });
  it("FR-STA-08: the graphs are in the reader's language, and an empty period gives graphs without bars", () => {
    const inLithuanian = chartsOf(stats, lt);
    expect(inLithuanian.outcome.map((row) => row.label)).toEqual([lt["stats.card.received"], lt["stats.chart.repaired"], lt["stats.card.target"], lt["stats.card.sentBack"]]);
    expect(inLithuanian.outcome.map((row) => row.value)).toEqual(chartsOf(stats, en).outcome.map((row) => row.value));
    const empty = chartsOf({ ...stats, totals: { ...stats.totals, received: 0, repaired: 0, withinTarget: 0, sentBack: 0 }, byCategory: [], byDormitory: [], technicians: [] }, en);
    expect(empty.category).toEqual([]);
    expect(empty.dormitory).toEqual([]);
    expect(empty.technician).toEqual([]);
    expect(barWidths(empty.outcome.map((row) => row.value))).toEqual([0, 0, 0, 0]);
    // No name of a student can be in a graph: the rules have none (FR-STA-04).
    expect(JSON.stringify(chartsOf(stats, en))).not.toMatch(/@|studentId|studentName/);
  });
});
