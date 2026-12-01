import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import type { Actor } from "../../lib/access";
import { en, placeholdersOf, type MessageKey } from "../../lib/messages/en";
import { lt } from "../../lib/messages/lt";
import {
  AVERAGE_FIX_DAYS, CSV_BOM, EXPORTS_PER_HOUR, EXPORT_COLUMNS, EXPORT_MAX_ROWS, EXPORT_SEPARATOR, PLACE_HISTORY_SHOWN, READ_UNAVAILABLE_MESSAGE,
  averageFixMinutes, canUseQueueExtras, csvCell, csvFile, exportDetail, exportFileName, exportHeader, exportInputSchema, exportLimitProblem, exportMoment,
  exportRow, fixPeriodStart, fixTimeLabel, isRepaired, isUnfinishedJob, openJobsByTechnician, placeHistory, readFailure, samePlace, weekStartUtc,
} from "../../lib/queue-extras";
import { OWNER_VISIBLE_TYPES, SECURITY_EVENT_LABEL, SECURITY_EVENT_TYPES } from "../../lib/security-events";
import { SETTINGS } from "../../lib/settings";

/**
 * Phase 5 of the upgrade, Step C: what the administrator's reports queue
 * got more (docs/reports-queue.md). Requirements FR-ADM-11 to FR-ADM-14,
 * and NFR-10 for a report that could not be read. Decision D77.
 */
/** A file of the project as text, with the line endings of every computer read as one. */
const read = (path: string): string => readFileSync(path, "utf8").replace(/\r\n/g, "\n");
const between = (text: string, from: string, to: string) => text.slice(text.indexOf(from), text.indexOf(to, text.indexOf(from)));
const server = read("lib/server/queue-extras.ts");
const reportsServer = read("lib/server/reports.ts");
const screen = read("app/admin/screen.tsx");
const panel = read("components/QueueReport.tsx");
const placeBox = read("components/PlaceHistory.tsx");
const client = read("lib/reports.ts");
const routes = { extras: read("app/api/reports/extras/route.ts"), place: read("app/api/reports/[id]/place/route.ts"), export: read("app/api/reports/export/route.ts") };

const admin: Actor = { id: "a1", name: "Ona Admin", role: "admin" };
const others: Actor[] = [
  { id: "t1", name: "Tomas Technician", role: "technician" }, { id: "s1", name: "Asta Student", role: "student" }, { id: "w1", name: "Vida Warden", role: "warden", dormitoryId: "d1" },
];
const report = (over: Record<string, unknown> = {}) => ({
  id: "r1", title: "Tap drips", category: "plumbing", urgency: "normal", priority: "low", status: "assigned", dormitoryId: "d1", dormitory: "Dormitory A", roomNumber: "204",
  locationType: "room", area: null as string | null, assignedTo: "Tomas Technician" as string | null, assignedToId: "t1" as string | null, createdAt: "2026-12-01T08:00:00.000Z",
  resolvedAt: null as string | null, ...over,
});

/* ------------------------------------------------------------------ */

describe("a report that could not be read", () => {
  it("NFR-10: only \"no such report\" is \"not found\"; a database that did not answer is \"try again\"", () => {
    expect(readFailure({ code: 404 })).toBe("not-found");
    // An ID the database cannot look up is no report either.
    expect(readFailure({ code: 400 })).toBe("not-found");
    // No answer at all (a reset connection has no numeric code), a time-out, the database's own fault, too many requests.
    for (const err of [new TypeError("fetch failed"), { code: "ECONNRESET" }, { code: 500 }, { code: 503 }, { code: 429 }, { code: 401 }, null, undefined, "boom"]) {
      expect(readFailure(err), JSON.stringify(err)).toBe("unavailable");
    }
    expect(READ_UNAVAILABLE_MESSAGE).toBe("The report could not be read right now. Please try again in a moment.");
  });
  it("NFR-10: the server answers 404 only for a report that does not exist, and 503 with \"try again\" when it could not read", () => {
    const get = between(reportsServer, "export async function getReportFor", "\n}\n");
    expect(get).toContain("if (readFailure(err) === \"not-found\") throw new HttpError(404, \"Report not found.\");");
    expect(get).toContain("throw new HttpError(503, READ_UNAVAILABLE_MESSAGE);");
    // The failure is written to the server log by its kind only: no ID, no text of the report.
    expect(get).toContain("console.error(\"A report could not be read:\", (err as { type?: string })?.type ?? \"connection failure\");");
    // A report the caller may not see is still "not found", decided after a successful read.
    expect(get).toContain("if (!canViewReport(actor, report)) throw new HttpError(404, \"Report not found.\");");
    expect(get.indexOf("READ_UNAVAILABLE_MESSAGE")).toBeLessThan(get.indexOf("canViewReport(actor, report)"));
  });
});

/* ------------------------------------------------------------------ */

describe("the unfinished jobs of each technician", () => {
  it("FR-ADM-11: a job is unfinished while it waits for the visit or is in progress, and is counted for the technician it is assigned to", () => {
    expect(["open", "assigned", "in-progress", "resolved", "closed"].filter(isUnfinishedJob)).toEqual(["assigned", "in-progress"]);
    const rows = [
      report({ assignedToId: "t1", status: "assigned" }), report({ assignedToId: "t1", status: "in-progress" }), report({ assignedToId: "t1", status: "resolved" }),
      report({ assignedToId: "t1", status: "closed" }), report({ assignedToId: "t2", status: "assigned" }), report({ assignedToId: null, status: "open" }),
      // A report that waits for parts is still that technician's job.
      report({ assignedToId: "t2", status: "assigned", partsNeededAt: "2026-12-01T10:00:00.000Z" }),
    ];
    expect(openJobsByTechnician(rows)).toEqual({ t1: 2, t2: 2 });
    expect(openJobsByTechnician([])).toEqual({});
  });
  it("FR-ADM-11: the server counts them over all reports, for administrators only", () => {
    expect(canUseQueueExtras(admin)).toBe(true);
    for (const other of others) expect(canUseQueueExtras(other), other.role).toBe(false);
    const extras = between(server, "export async function queueExtras", "\n}\n");
    expect(extras.indexOf("requireAdmin(actor);")).toBeLessThan(extras.indexOf("everyReport("));
    expect(extras).toContain("everyReport([Query.equal(\"status\", [\"assigned\", \"in-progress\"])]),");
    expect(extras).toContain("jobs: openJobsByTechnician(working)");
    expect(routes.extras).toContain("const guard = await requireCaller(request, [\"admin\"]);");
    expect(routes.extras).not.toMatch(/export async function (POST|PUT|PATCH|DELETE)/);
  });
  it("FR-ADM-11: \"Assign to\" shows the number beside each name, in both languages, and reads it again after a change", () => {
    expect(panel).toContain("const count = jobs?.[tech.id] ?? 0;");
    expect(panel).toContain("t(count === 0 ? \"queue.assign.jobs.none\" : count === 1 ? \"queue.assign.jobs.one\" : \"queue.assign.jobs.many\", { name: tech.name, count })");
    expect(en["queue.assign.jobs.many"]).toBe("{name} · {count} jobs");
    expect(en["queue.assign.jobs.one"]).toBe("{name} · 1 job");
    expect(en["queue.assign.jobs.none"]).toBe("{name} · no jobs");
    // The value that is sent is still the technician's ID alone; the number is only shown.
    expect(panel).toContain("<option key={tech.id} value={tech.id}>");
    expect(panel).toContain("apply: () => assignTechnician(id, to || null),");
    // Both places of the page hand the numbers to the panel, and a change to a report reads them again.
    expect(screen.match(/jobs=\{extras\?\.jobs\}/g)).toHaveLength(2);
    expect(between(screen, "const changed = (updated: Report) => {", "};")).toContain("setExtrasVersion((v) => v + 1);");
  });
});

/* ------------------------------------------------------------------ */

describe("\"Resolved this week\" and \"Average time to fix\"", () => {
  it("FR-ADM-13: the week begins on Monday at 00:00 on the dormitory's clock, in winter and in summer", () => {
    // Wednesday 2 December 2026, 10:00 in Vilnius (UTC+2): the week began on Monday 30 November, 00:00 there.
    expect(weekStartUtc(new Date("2026-12-02T08:00:00.000Z")).toISOString()).toBe("2026-11-29T22:00:00.000Z");
    // A Monday just after midnight in Vilnius is still Sunday evening in UTC: the week has just begun.
    expect(weekStartUtc(new Date("2026-11-29T22:30:00.000Z")).toISOString()).toBe("2026-11-29T22:00:00.000Z");
    // The minute before belongs to the week before.
    expect(weekStartUtc(new Date("2026-11-29T21:59:00.000Z")).toISOString()).toBe("2026-11-22T22:00:00.000Z");
    // A Sunday evening in summer (UTC+3): the week began on Monday 6 July, 00:00 in Vilnius.
    expect(weekStartUtc(new Date("2026-07-12T20:00:00.000Z")).toISOString()).toBe("2026-07-05T21:00:00.000Z");
  });
  it("FR-ADM-13: a report counts as repaired when it is resolved or closed and carries the time of the repair", () => {
    expect(isRepaired({ status: "resolved", resolvedAt: "2026-12-01T10:00:00.000Z" })).toBe(true);
    expect(isRepaired({ status: "closed", resolvedAt: "2026-12-01T10:00:00.000Z" })).toBe(true);
    // Sent back as "not fixed": the old time of repair no longer counts.
    expect(isRepaired({ status: "assigned", resolvedAt: "2026-12-01T10:00:00.000Z" })).toBe(false);
    // Closed without a repair (rejected, or closed by the office), and reports from before the time was stored.
    expect(isRepaired({ status: "closed", resolvedAt: null })).toBe(false);
    expect(isRepaired({ status: "resolved" })).toBe(false);
    const extras = between(server, "export async function queueExtras", "\n}\n");
    expect(extras).toContain("[Query.equal(\"status\", [\"resolved\", \"closed\"]), Query.greaterThanEqual(\"resolvedAt\", from.toISOString())]");
    expect(extras).toContain("...repairedSince(weekStartUtc(now))");
    expect(extras).toContain("resolvedThisWeek: thisWeek.total");
  });
  it("FR-ADM-13: the average time to fix is taken over the repairs of the last 30 days, from \"sent\" to \"marked as resolved\"", () => {
    expect(SETTINGS.averageFixDays).toBe(30);
    expect(AVERAGE_FIX_DAYS).toBe(30);
    const now = new Date("2026-12-02T08:00:00.000Z");
    expect(fixPeriodStart(now).toISOString()).toBe("2026-11-02T08:00:00.000Z");
    // Two hours and four hours: three hours on average.
    expect(averageFixMinutes([
      { createdAt: "2026-12-01T08:00:00.000Z", resolvedAt: "2026-12-01T10:00:00.000Z" },
      { createdAt: "2026-12-01T08:00:00.000Z", resolvedAt: "2026-12-01T12:00:00.000Z" },
    ])).toEqual({ minutes: 180, counted: 2 });
    // A row without both times, or with a repair before the report, is left out and not guessed.
    expect(averageFixMinutes([
      { createdAt: "2026-12-01T08:00:00.000Z", resolvedAt: "2026-12-01T08:30:00.000Z" },
      { createdAt: "2026-12-01T08:00:00.000Z", resolvedAt: null }, { createdAt: null, resolvedAt: "2026-12-01T08:30:00.000Z" },
      { createdAt: "2026-12-01T08:00:00.000Z", resolvedAt: "2026-11-30T08:00:00.000Z" }, { createdAt: "not a date", resolvedAt: "2026-12-01T08:30:00.000Z" },
    ])).toEqual({ minutes: 30, counted: 1 });
    // No repair in the period: no number is made up.
    expect(averageFixMinutes([])).toEqual({ minutes: null, counted: 0 });
    const extras = between(server, "export async function queueExtras", "\n}\n");
    expect(extras).toContain("everyReport(repairedSince(fixPeriodStart(now))),");
    expect(extras).toContain("const average = averageFixMinutes(inPeriod.filter(isRepaired));");
  });
  it("FR-ADM-13: the time is said in days and hours, hours and minutes, or minutes, in both languages; \"no repair yet\" is said in words", () => {
    expect(fixTimeLabel(2 * 24 * 60 + 4 * 60 + 59, en)).toBe("2 d 4 h");
    expect(fixTimeLabel(5 * 60 + 20, en)).toBe("5 h 20 min");
    expect(fixTimeLabel(35, en)).toBe("35 min");
    expect(fixTimeLabel(0, en)).toBe("0 min");
    expect(fixTimeLabel(null, en)).toBe("No repair yet");
    expect(fixTimeLabel(5 * 60 + 20, lt)).toBe("5 val. 20 min.");
    expect(fixTimeLabel(null, lt)).toBe("Dar nesutaisyta nė vieno");
  });
  it("FR-ADM-13: the page shows the two numbers as figures beside the six cards, and a dash until the server has answered", () => {
    const figures = between(screen, "<dl aria-label={t(\"queue.figures.label\")}", "</dl>");
    expect(figures).toContain("{t(\"queue.card.resolvedWeek\")}");
    expect(figures).toContain("{extras ? figures.resolvedThisWeek : \"—\"}");
    expect(figures).toContain("{t(\"queue.card.averageFix\")}");
    expect(figures).toContain("t(\"queue.card.averageFix.note\", { days: AVERAGE_FIX_DAYS })");
    expect(figures).toContain("{extras ? fixTimeLabel(figures.averageFixMinutes, messages) : \"—\"}");
    // They are figures, not filters: no button among them.
    expect(figures).not.toContain("<button");
    expect(en["queue.card.resolvedWeek"]).toBe("Resolved this week");
    expect(en["queue.card.averageFix"]).toBe("Average time to fix");
    // If the numbers cannot be read the queue still works.
    expect(screen).toContain("fetchQueueExtras().then((read) => active && setExtras(read)).catch(() => {});");
  });
});

/* ------------------------------------------------------------------ */

describe("the history of a place", () => {
  it("FR-ADM-12: the same place is the same room of the same dormitory, or the same shared area of it", () => {
    const room = report();
    expect(samePlace(room, report({ id: "r2" }))).toBe(true);
    // A fault at a bed is a fault in its room.
    expect(samePlace(room, report({ locationType: "bed", bedLetter: "B" }))).toBe(true);
    expect(samePlace(room, report({ roomNumber: "205" }))).toBe(false);
    expect(samePlace(room, report({ dormitoryId: "d2", dormitory: "Dormitory B" }))).toBe(false);
    // The same room number in another dormitory is another room.
    expect(samePlace(room, report({ dormitoryId: "d2" }))).toBe(false);
    // A shared area and a room are never the same place, also with the same room number written on the report.
    const kitchen = report({ locationType: "shared", area: "kitchen" });
    expect(samePlace(room, kitchen)).toBe(false);
    expect(samePlace(kitchen, report({ locationType: "shared", area: "kitchen", roomNumber: "310" }))).toBe(true);
    expect(samePlace(kitchen, report({ locationType: "shared", area: "laundry" }))).toBe(false);
    // Reports from before dormitory IDs were stored are matched by the dormitory's name.
    expect(samePlace(report({ dormitoryId: null }), report({ dormitoryId: "d1" }))).toBe(true);
    expect(samePlace(report({ dormitoryId: null }), report({ dormitoryId: null, dormitory: "dormitory a " }))).toBe(true);
    expect(samePlace(report({ dormitoryId: null }), report({ dormitoryId: null, dormitory: "Dormitory B" }))).toBe(false);
    // Without a dormitory, or without a room number for a room, nothing matches.
    expect(samePlace(report({ dormitoryId: null, dormitory: "" }), report({ dormitoryId: null, dormitory: "" }))).toBe(false);
    expect(samePlace(report({ roomNumber: "" }), report({ roomNumber: "" }))).toBe(false);
  });
  it("FR-ADM-12: the history counts the earlier reports of the place and those of the same category, and lists the newest five", () => {
    const now = report({ id: "now", createdAt: "2026-12-01T08:00:00.000Z" });
    const earlier = Array.from({ length: 7 }, (_, i) => report({ id: `e${i}`, title: `Earlier ${i}`, category: i < 3 ? "plumbing" : "electrical", status: "closed", createdAt: `2026-11-${10 + i}T08:00:00.000Z` }));
    const history = placeHistory(now, [
      ...earlier, now,
      report({ id: "later", createdAt: "2026-12-01T09:00:00.000Z" }), report({ id: "elsewhere", roomNumber: "205", createdAt: "2026-11-01T08:00:00.000Z" }),
    ]);
    expect(history.earlier).toBe(7);
    expect(history.sameCategory).toBe(3);
    expect(PLACE_HISTORY_SHOWN).toBe(5);
    expect(history.latest.map((line) => line.id)).toEqual(["e6", "e5", "e4", "e3", "e2"]);
    // A line is the title, the category, the shown status and the day: no name of a person, no account ID.
    expect(Object.keys(history.latest[0]).sort()).toEqual(["category", "createdAt", "id", "status", "title"]);
    // A rejected report reads "rejected", as everywhere.
    expect(placeHistory(now, [report({ id: "x", status: "closed", closeKind: "rejected", createdAt: "2026-11-01T08:00:00.000Z" })]).latest[0].status).toBe("rejected");
    expect(placeHistory(now, [])).toEqual({ earlier: 0, sameCategory: 0, latest: [] });
  });
  it("FR-ADM-12: the server reads the report as the administrator may see it, then the reports of its dormitory sent before it, and lets the rule decide", () => {
    const place = between(server, "export async function placeHistoryFor", "\n}\n");
    expect(place.indexOf("requireAdmin(actor);")).toBeLessThan(place.indexOf("await getReportFor(actor, reportId)"));
    expect(place).toContain("Query.lessThan(\"createdAt\", report.createdAt)");
    expect(place).toContain("return placeHistory(report, others);");
    expect(routes.place).toContain("const guard = await requireCaller(request, [\"admin\"]);");
    expect(routes.place).not.toMatch(/export async function (POST|PUT|PATCH|DELETE)/);
  });
  it("FR-ADM-12: the panel shows the box with the prototype's words, and the list opens with \"See history\"", () => {
    expect(panel).toContain("<PlaceHistory report={report} idPrefix={titleId} />");
    // The panel is keyed by the report on both places of the page, so the box never shows the history of the report before.
    expect(screen.match(/<QueueReport key=\{(current|selected)\.id\}/g)).toHaveLength(2);
    expect(en["queue.place.title"]).toBe("Room history");
    expect(en["queue.place.see"]).toBe("See history");
    expect(en["queue.place.many"]).toBe("{count} earlier reports from this place, {same} in the same category.");
    expect(placeBox).toContain("t(history.earlier === 1 ? \"queue.place.one\" : \"queue.place.many\", { count: history.earlier, same: history.sameCategory })");
    expect(placeBox).toContain("aria-expanded={open} aria-controls={listId}");
    expect(placeBox).toContain("{open && (");
    // A shared area is not called a room.
    expect(placeBox).toContain("t(isSharedArea(report) ? \"queue.place.title.shared\" : \"queue.place.title\")");
    // The box shows what the server sent and reads nothing else about a person.
    expect(placeBox).not.toMatch(/studentName|studentId|email|phone/i);
  });
});

/* ------------------------------------------------------------------ */

describe("\"Export list\"", () => {
  it("FR-ADM-14: a value that Excel would run as a formula is made plain text, and nothing can break out of its cell", () => {
    for (const start of ["=", "+", "-", "@"]) expect(csvCell(`${start}SUM(A1:A9)`), start).toBe(`"'${start}SUM(A1:A9)"`);
    expect(csvCell("=cmd|' /C calc'!A0")).toBe("\"'=cmd|' /C calc'!A0\"");
    // A tab or a line break in front does not hide the sign: it is removed first.
    expect(csvCell("\t=1+1")).toBe("\"'=1+1\"");
    expect(csvCell("\r\n@SUM(1)")).toBe("\"'@SUM(1)\"");
    expect(csvCell("  -2+3")).toBe("\"'-2+3\"");
    // A quote is doubled; a separator or a line break stays inside the cell; one report is always one line.
    expect(csvCell("He said \"stop\"")).toBe("\"He said \"\"stop\"\"\"");
    expect(csvCell("a;b,c")).toBe("\"a;b,c\"");
    expect(csvCell("line one\r\nline two\tend")).toBe("\"line one line two end\"");
    // Ordinary values are not changed; a number, nothing and a dash in the middle stay as they are.
    expect(csvCell("Tap drips")).toBe("\"Tap drips\"");
    expect(csvCell("Room 2-04")).toBe("\"Room 2-04\"");
    expect(csvCell(12)).toBe("\"12\"");
    expect(csvCell(null)).toBe("\"\"");
    expect(csvCell(undefined)).toBe("\"\"");
  });
  it("FR-ADM-14: the file starts with the mark Excel needs for Lithuanian letters, has one line for each report, and the separator of the settings file", () => {
    expect(SETTINGS.exportSeparator).toBe(";");
    expect(EXPORT_SEPARATOR).toBe(";");
    const file = csvFile(["Report", "Place"], [["Čiaupas laša", "Bendrabutis A"], ["=1+1", "x"]]);
    expect(file.startsWith(CSV_BOM)).toBe(true);
    expect(CSV_BOM).toBe("﻿");
    expect(file.slice(1)).toBe("\"Report\";\"Place\"\r\n\"Čiaupas laša\";\"Bendrabutis A\"\r\n\"'=1+1\";\"x\"\r\n");
    expect(csvFile(["A"], [], ",").slice(1)).toBe("\"A\"\r\n");
    expect(csvFile(["A", "B"], [["1", "2"]], ",").slice(1)).toBe("\"A\",\"B\"\r\n\"1\",\"2\"\r\n");
  });
  it("FR-ADM-14: a line holds what the list of the queue shows, in the reader's language, and nothing about the student", () => {
    expect([...EXPORT_COLUMNS]).toEqual(["title", "place", "category", "urgency", "chose", "status", "technician", "submitted", "due", "overdue", "resolved"]);
    expect(exportHeader(en)).toEqual(["Report", "Place", "Category", "Urgency", "Student chose", "Status", "Assigned to", "Submitted", "Due", "Overdue", "Resolved"]);
    expect(exportHeader(lt)).toHaveLength(EXPORT_COLUMNS.length);
    const now = new Date("2026-12-02T08:00:00.000Z");
    const full = { ...report({ urgency: "urgent", priority: "high", status: "assigned", createdAt: "2026-11-30T08:00:00.000Z" }), studentId: "s1", studentName: "Asta Student", description: "Private words.", resolutionNote: "note" };
    const row = exportRow(full, en, now);
    expect(row).toEqual(["Tap drips", "Dormitory A · Room 204", "Plumbing", "High", en["classification.urgent"], "Assigned", "Tomas Technician", "2026-11-30 10:00", "2026-12-01 10:00", "Yes", ""]);
    // The student's name and account ID, the description and the note are on the report and not in the line.
    expect(row.join("|")).not.toMatch(/Asta|s1|Private words|note/);
    // A repaired report has no due time and is not overdue; nobody assigned is said in words; waiting for parts is said as on the page.
    expect(exportRow(report({ status: "resolved", resolvedAt: "2026-12-01T12:30:00.000Z", assignedTo: null }), en, now).slice(6)).toEqual(["Nobody yet", "2026-12-01 10:00", "", "No", "2026-12-01 14:30"]);
    expect(exportRow(report({ partsNeededAt: "2026-12-01T10:00:00.000Z" }), en, now)[5]).toBe("Waiting for parts");
    expect(exportRow(report(), lt, now)[2]).toBe(lt["category.plumbing"]);
    // Times are written as the dormitory's clock shows them, the same way in every country.
    expect(exportMoment("2026-07-01T09:05:00.000Z")).toBe("2026-07-01 12:05");
    expect(exportMoment(null)).toBe("");
    expect(exportMoment("not a date")).toBe("");
    expect(exportFileName(new Date("2026-12-01T23:30:00.000Z"))).toBe("reports-2026-12-02.csv");
  });
  it("FR-ADM-14: the server takes the filters of the list, checks them like the list does, and reads the list through the list's own function", () => {
    expect(exportInputSchema.safeParse({}).success).toBe(true);
    expect(exportInputSchema.safeParse({ active: "1", sort: "urgent", category: "plumbing", dormitory: "Dormitory A", q: "tap", lang: "lt" }).success).toBe(true);
    for (const bad of [{ lang: "fr" }, { status: "burning" }, { sort: "random" }, { q: "x" }, { category: "magic" }]) expect(exportInputSchema.safeParse(bad).success, JSON.stringify(bad)).toBe(false);
    const run = between(server, "export async function exportReports", "\n}\n");
    expect(run.indexOf("requireAdmin(actor);")).toBeLessThan(run.indexOf("exportInputSchema.safeParse(body ?? {})"));
    expect(run).toContain("const problem = filterProblem(actor, filter);");
    expect(run).toContain("const page = await listReports(actor, filter, { limit: MAX_PAGE_SIZE, cursor });");
    expect(run).toContain("const rows = reports.slice(0, EXPORT_MAX_ROWS);");
    expect(SETTINGS.exportMaxRows).toBe(2000);
    expect(EXPORT_MAX_ROWS).toBe(2000);
    expect(routes.export).toContain("const guard = await requireCaller(request, [\"admin\"]);");
    expect(routes.export).toContain("export async function POST(");
    expect(routes.export).not.toMatch(/export async function (GET|PUT|PATCH|DELETE)/);
    expect(routes.export).toContain("\"Content-Type\": \"text/csv; charset=utf-8\",");
    expect(routes.export).toContain("\"Content-Disposition\": `attachment; filename=\"${file.fileName}\"`,");
    expect(routes.export).toContain("\"Cache-Control\": \"no-store\",");
    expect(routes.export).toContain("\"X-Content-Type-Options\": \"nosniff\",");
  });
  it("FR-ADM-14: every export is written to the security event log before the file is sent, without the text that was searched for", () => {
    expect(SECURITY_EVENT_TYPES).toContain("reports-exported");
    expect(SECURITY_EVENT_LABEL["reports-exported"]).toBe("Reports queue exported to a file");
    // It is about no single person, so no student finds it under "Access to your data".
    expect(OWNER_VISIBLE_TYPES).not.toContain("reports-exported");
    const run = between(server, "export async function exportReports", "\n}\n");
    expect(run.indexOf("type: \"reports-exported\", outcome: \"ok\"")).toBeLessThan(run.indexOf("return { csv, fileName: exportFileName(now), count: rows.length, cut };"));
    const logged = between(run, "await inTransaction(async (transactionId) => {", "});\n    return { csv");
    expect(logged).toContain("detail: exportDetail(rows.length, filter, cut) }, request, transactionId);");
    expect(exportDetail(12, { active: "1", sort: "urgent" }, false)).toBe("Reports queue exported: 12 reports. Filters: not closed.");
    expect(exportDetail(1, {}, false)).toBe("Reports queue exported: 1 report. Filters: none.");
    expect(exportDetail(2000, { status: "closed", category: "plumbing", dormitory: "Dormitory A", q: "Asta Student" }, true))
      .toBe("Reports queue exported: 2000 reports (cut at 2000). Filters: status closed, category plumbing, one dormitory, a search text.");
    // The searched text may be a person's name: it is never in the entry.
    expect(exportDetail(3, { q: "Asta Student", overdue: "1", assigned: "none", fresh: "1", priority: "critical" }, false)).not.toMatch(/Asta/);
  });
  it("FR-ADM-14: one administrator can export twenty times in an hour, and the number is in the settings file", () => {
    expect(SETTINGS.exportsPerHour).toBe(20);
    expect(EXPORTS_PER_HOUR).toBe(20);
    expect(exportLimitProblem(19)).toBeNull();
    expect(exportLimitProblem(20)).toMatch(/At most 20 exports are allowed in an hour/);
    const run = between(server, "export async function exportReports", "\n}\n");
    expect(run).toContain("return oneAtATime(\"export\", actor.id, async () => {");
    expect(run).toContain("Query.equal(\"type\", \"reports-exported\"), Query.equal(\"actorId\", actor.id), Query.greaterThan(\"createdAt\", since)");
    expect(run).toContain("type: \"rate-limited\", outcome: \"refused\"");
    expect(run).toContain("throw new HttpError(429, over);");
    expect(run.indexOf("exportLimitProblem(total)")).toBeLessThan(run.indexOf("await listReports(actor, filter"));
  });
  it("FR-ADM-14: the page sends the filters as they are set, says before the click what the file holds and that it is recorded, and says how many reports were written", () => {
    expect(screen).toContain("const listFilter: ReportListFilter = { ...viewFilter(view), q: appliedSearch || undefined, dormitory: dormitory || undefined, category: category || undefined, sort };");
    expect(screen).toContain("const done = await exportQueue(listFilter, locale);");
    expect(screen).toContain("onClick={exportList} aria-describedby=\"queue-export-note\"");
    expect(screen).toContain("<p id=\"queue-export-note\"");
    expect(en["queue.export"]).toBe("Export list");
    expect(en["queue.export.note"]).toContain("no student names, telephone numbers or e-mail addresses");
    expect(en["queue.export.note"]).toContain("Each export is recorded.");
    expect(screen).toContain("{exportNote && <p role=\"status\"");
    // The browser sends a POST from this site and saves what comes back; a refusal is shown in words.
    const send = between(client, "export async function exportQueue", "\n}\n");
    expect(send).toContain("fetch(\"/api/reports/export\", { method: \"POST\"");
    expect(send).toContain("throw new ApiError(data?.error || \"The list could not be exported. Please try again.\", response.status);");
    expect(send).toContain("link.download = name;");
  });
});

/* ------------------------------------------------------------------ */

describe("the words of Step C", () => {
  const PREFIXES = ["queue.figures.", "queue.card.resolvedWeek", "queue.card.averageFix", "queue.fix.", "queue.assign.jobs.", "queue.place.", "queue.export"];
  const own = (Object.keys(en) as MessageKey[]).filter((key) => PREFIXES.some((prefix) => key.startsWith(prefix)));

  it("FR-ADM-11: every word of the additions is in English and in the Lithuanian draft, with the same placeholders", () => {
    expect(own.length).toBe(38);
    for (const key of own) {
      expect(lt[key], key).toBeTruthy();
      expect(lt[key], key).not.toBe(en[key]);
      expect(placeholdersOf(lt[key]), key).toEqual(placeholdersOf(en[key]));
    }
  });
  it("FR-ADM-11: every word made for the additions is used on the page or in a rule", () => {
    const all = [screen, panel, placeBox, read("lib/queue-extras.ts")].join("\n");
    // The headings of the file are put together from the list of columns ("queue.export.col." + "title").
    const viaColumn = (key: string) => key.startsWith("queue.export.col.") && (EXPORT_COLUMNS as readonly string[]).includes(key.slice("queue.export.col.".length));
    for (const key of own) expect(all.includes(`"${key}"`) || viaColumn(key), key).toBe(true);
    expect(read("lib/queue-extras.ts")).toContain("message(`queue.export.col.${column}`, {}, messages)");
    // No sentence is written in the new box itself.
    expect(placeBox).not.toMatch(/>\s*[A-Z][a-z]+ [a-z]+[^<{]*</);
  });
});
