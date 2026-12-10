import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { en, placeholdersOf, type MessageKey } from "../../lib/messages/en";
import { lt } from "../../lib/messages/lt";
import { EXPORTS_PER_HOUR } from "../../lib/queue-extras";
import { PLANNED_SECTIONS, mayOpen, tabsFor } from "../../lib/roles";
import { OWNER_VISIBLE_TYPES, SECURITY_EVENT_LABEL, SECURITY_EVENT_TYPES } from "../../lib/security-events";
import { SETTINGS } from "../../lib/settings";

/**
 * Fast mode, section 6: the server part, the addresses and the page of the
 * administrator's Statistics (docs/statistics.md). Requirements FR-STA-01
 * to FR-STA-07. Decision D83. These tests read the files of the project;
 * the rules themselves are in tests/unit/statistics.test.ts.
 */
/** A file of the project as text, with the line endings of every computer read as one. */
const read = (path: string): string => readFileSync(path, "utf8").replace(/\r\n/g, "\n");
const between = (text: string, from: string, to: string) => text.slice(text.indexOf(from), text.indexOf(to, text.indexOf(from)));
const server = read("lib/server/statistics.ts");
const rules = read("lib/statistics.ts");
const screen = read("app/admin/statistics/screen.tsx");
const page = read("app/admin/statistics/page.tsx");
const client = read("lib/statistics-client.ts");
const routes = { numbers: read("app/api/statistics/route.ts"), export: read("app/api/statistics/export/route.ts") };
/** The page without its comments: what the browser gets. */
const screenCode = screen.replace(/\/\*[\s\S]*?\*\//g, "").replace(/^\s*\/\/.*$/gm, "");

describe("the server part of the statistics", () => {
  it("FR-STA-01: both addresses let in administrators only, and the server checks the role again before it reads anything", () => {
    for (const [name, route] of Object.entries(routes)) expect(route, name).toContain("await requireCaller(request, [\"admin\"])");
    // The numbers are read with GET; the export is a POST, so it passes the same-origin check.
    expect(routes.numbers).toMatch(/export async function GET\(/);
    expect(routes.numbers).not.toMatch(/export async function (POST|PATCH|PUT|DELETE)\(/);
    expect(routes.export).toMatch(/export async function POST\(/);
    expect(routes.export).not.toMatch(/export async function (GET|PATCH|PUT|DELETE)\(/);
    for (const fn of ["export async function statisticsFor(", "export async function exportStatistics("]) {
      const body = server.slice(server.indexOf(fn));
      expect(body.indexOf("requireAdmin(actor);"), fn).toBeGreaterThan(0);
      expect(body.indexOf("requireAdmin(actor);"), fn).toBeLessThan(body.indexOf("safeParse("));
    }
    expect(server).toContain("if (!canSeeStatistics(actor)) throw new HttpError(403,");
  });
  it("FR-STA-01: the period comes from a fixed list; an unknown one is refused and nothing is read", () => {
    const numbers = between(server, "export async function statisticsFor(", "export type StatisticsFile");
    expect(numbers).toContain("statisticsQuerySchema.safeParse(query ?? {})");
    expect(numbers.indexOf("throw new HttpError(400")).toBeLessThan(numbers.indexOf("counted("));
    // Changed on purpose on 2026-12-08 (Group E of the order of 2026-12-07, item 18): the period can also be two typed days, so the period and its bounds
    // are worked out in one place, "askedOf", still before anything is read; the address is read by one function for the three routes.
    expect(numbers.indexOf("const asked = askedOf(parsed.data, now);")).toBeLessThan(numbers.indexOf("counted("));
    expect(between(server, "function askedOf(", "\n}\n")).toContain("const period = data.period ?? DEFAULT_PERIOD;");
    expect(routes.numbers).toContain("statisticsQuery(request, [\"period\", \"from\", \"to\", \"dormitoryId\"])");
    expect(between(server, "export function statisticsQuery(", "\n}\n")).toContain("const params = new URL(request.url).searchParams;");
  });
  it("FR-STA-02: every number is counted from the stored fault reports each time; the page stores nothing and the database gets nothing new", () => {
    const counted = between(server, "async function counted(", "/** The numbers of the Statistics page");
    // Changed on purpose on 2026-12-08 (Group E of the order of 2026-12-07, item 18): the dormitories are read first, because the numbers can be
    // those of one dormitory and it must be one the server knows; then the reports and the names, and the same rule counts.
    expect(counted.indexOf("const dormitories = await dormitoryNames();")).toBeLessThan(counted.indexOf("Promise.all([everyReport([]), currentNames()])"));
    expect(counted).toContain("statistics: statisticsOf(reports, asked.period, now, names, scope)");
    // Only the export writes, and only one entry in the security event log.
    expect(server.match(/createRow|updateRow|deleteRow|upsertRow/g)).toBeNull();
    expect(server.match(/recordEvent\(/g)).toHaveLength(2);
    // No table and no column for statistics in the set-up script.
    expect(read("scripts/appwrite-setup.mjs")).not.toMatch(/statistic/i);
    expect(read("lib/appwrite/config.ts")).not.toMatch(/statistic/i);
  });
  it("FR-STA-04: the rules take only what they need from a report, and nothing of the student", () => {
    const type = between(rules, "export type StatReport = Placed & {", "};");
    expect(type).not.toMatch(/student|title|description|photo|phone|email/i);
    // What leaves the server: the lines of the tables. No line has an ID of an account or of a report.
    for (const line of ["export type CategoryLine", "export type DormitoryLine", "export type TechnicianLine", "export type RepeatLine", "export type RepeatPlace"]) {
      const declared = rules.slice(rules.indexOf(line), rules.indexOf(";\n", rules.indexOf(line)));
      expect(declared, line).not.toMatch(/\bid\b|Id\b|student/);
    }
  });
  it("FR-STA-06: an export is written to the security event log before the file is returned, in a transaction", () => {
    const run = server.slice(server.indexOf("export async function exportStatistics("));
    expect(run).toContain("await inTransaction(async (transactionId) => {");
    // Changed on purpose on 2026-12-08 (Group E of the order of 2026-12-07, item 18): the entry also says the typed days and whether the file was for one dormitory.
    expect(run).toContain("type: \"statistics-exported\", outcome: \"ok\", actorId: actor.id, actorRole: actor.role, targetType: \"statistics\", detail: statisticsExportDetail(period, { range: asked.range, oneDormitory: !!asked.dormitoryId })");
    expect(run.indexOf("type: \"statistics-exported\", outcome: \"ok\"")).toBeLessThan(run.indexOf("return { csv, fileName: statisticsFileName(period, now), period };"));
    expect(SECURITY_EVENT_TYPES).toContain("statistics-exported");
    expect(SECURITY_EVENT_LABEL["statistics-exported"]).toBe("Statistics exported to a file");
    // It is the office's own log: a student does not see it among "Access to your data".
    expect(OWNER_VISIBLE_TYPES).not.toContain("statistics-exported");
  });
  it("FR-STA-06: twenty exports an hour for one administrator, counted from the log, one request at a time; a refusal is logged", () => {
    expect(EXPORTS_PER_HOUR).toBe(20);
    expect(EXPORTS_PER_HOUR).toBe(SETTINGS.exportsPerHour);
    const run = server.slice(server.indexOf("export async function exportStatistics("));
    expect(run).toContain("return oneAtATime(\"export\", actor.id, async () => {");
    expect(run).toContain("Query.equal(\"type\", \"statistics-exported\"), Query.equal(\"actorId\", actor.id), Query.greaterThan(\"createdAt\", since)");
    expect(run).toContain("const over = exportLimitProblem(total);");
    expect(run).toContain("type: \"rate-limited\", outcome: \"refused\", actorId: actor.id, actorRole: actor.role, targetType: \"statistics-export\"");
    expect(run.indexOf("throw new HttpError(429, over);")).toBeLessThan(run.indexOf("statisticsCsv("));
  });
  it("FR-STA-06: the file is sent as a download that the browser does not try to show or guess", () => {
    expect(routes.export).toContain("\"Content-Type\": \"text/csv; charset=utf-8\"");
    expect(routes.export).toContain("\"Content-Disposition\": `attachment; filename=\"${file.fileName}\"`");
    expect(routes.export).toContain("\"Cache-Control\": \"no-store\"");
    expect(routes.export).toContain("\"X-Content-Type-Options\": \"nosniff\"");
    // The page sends only what it asks for (the period, the typed days, the dormitory) and the language.
    // Changed on purpose on 2026-12-08 (Group E of the order of 2026-12-07, item 18): until then only the period and the language.
    expect(client).toContain("body: JSON.stringify({ ...ask, lang })");
    expect(client).toContain("export type StatAsk = { period: StatChoice; from?: string; to?: string; dormitoryId?: string };");
    expect(client).toContain("/filename=\"([A-Za-z0-9._-]+)\"/");
  });
});

describe("the Statistics page", () => {
  it("FR-STA-07: Statistics is a built section: the tab opens the real page, guarded on the server, for the administrator alone", () => {
    expect(page).toContain("await requirePage(\"/admin/statistics\")");
    expect(page).toContain("return <Screen />;");
    expect(page).not.toContain("NotBuiltScreen");
    expect(PLANNED_SECTIONS.some((section) => section.href === "/admin/statistics")).toBe(false);
    expect(tabsFor("admin").flatMap((group) => group.tabs).map((tab) => tab.href)).toContain("/admin/statistics");
    expect(mayOpen("admin", "/admin/statistics")).toBe(true);
    for (const role of ["student", "technician", "warden"] as const) {
      expect(mayOpen(role, "/admin/statistics"), role).toBe(false);
      expect(tabsFor(role).flatMap((group) => group.tabs).map((tab) => tab.href), role).not.toContain("/admin/statistics");
    }
    expect(screen).toContain("if (!loading && (!user || role !== \"admin\")) router.push(\"/\");");
  });
  it("FR-STA-07: the page follows the prototype: a period and \"Export report\", five numbers, three tables and the repeat faults", () => {
    expect(en["stats.title"]).toBe("Statistics");
    expect(en["stats.export"]).toBe("Export report");
    expect([en["stats.card.received"], en["stats.card.average"], en["stats.card.target"], en["stats.card.sentBack"], en["stats.card.rating"]])
      .toEqual(["Reports received", "Average time to fix", "Fixed within target time", "Reopened by students", "Student rating"]);
    expect([en["stats.category.title"], en["stats.technician.title"], en["stats.repeat.title"], en["stats.dormitory.title"]])
      .toEqual(["Reports by category", "Technician workload", "Repeat faults", "By dormitory"]);
    expect(en["stats.repeat.lead"]).toBe("Same place, same category, more than once in {days} days. These repairs are not holding.");
    expect(screen.match(/<Figure\s/g)).toHaveLength(5);
    // The order of the four boxes on the page.
    const order = ["id=\"stats-category\"", "id=\"stats-technician\"", "id=\"stats-repeat\"", "id=\"stats-dormitory\""].map((id) => screen.indexOf(id));
    expect(order.every((index) => index > 0)).toBe(true);
    expect([...order].sort((a, b) => a - b)).toEqual(order);
  });
  it("FR-STA-08: the graphs are bars that the page draws itself: no library, no canvas, no colour, and every bar has its name and its number as text", () => {
    // Changed on purpose on 2026-12-05. Until then this test was "FR-STA-07: numbers and tables only: no chart, no drawing",
    // after the owner's order of 2026-12-01 ("No charts"). On 2026-12-05 the owner asked for graphs (decision D88).
    // What stays: no library is added for them, and the tables are all still there.
    const packages = JSON.parse(read("package.json")) as { dependencies?: Record<string, string>; devDependencies?: Record<string, string> };
    expect(Object.keys({ ...packages.dependencies, ...packages.devDependencies }).filter((name) => /chart|d3|plot|graph/i.test(name))).toEqual([]);
    expect(screenCode).not.toMatch(/<svg|<canvas|recharts|d3\b/i);
    // The drawing is in one small component.
    const chart = read("components/BarChart.tsx");
    const chartCode = chart.replace(/\/\*[\s\S]*?\*\//g, "");
    expect(chartCode).toContain("const widths = barWidths(rows.map((row) => row.value));");
    expect(chartCode.match(/<svg\b/g)).toHaveLength(1);
    expect(chartCode).toMatch(/<svg[^>]*aria-hidden="true"/);
    expect(chartCode).toContain("{row.label}");
    expect(chartCode).toContain("{row.value}");
    expect(chartCode).toContain("<section aria-labelledby={id}");
    // Black on grey (NFR-03), and no inline style: the length of a bar is an attribute of the drawing.
    expect(chartCode).toContain("className=\"fill-ink\"");
    expect(chartCode).not.toMatch(/style=|<canvas|(fill|bg|text|stroke)-(red|blue|green|yellow|amber|indigo|sky|emerald|rose|orange|purple|pink|teal|cyan)-|#[0-9a-fA-F]{3,8}\b/);
    // Four graphs, between the five numbers and the tables. Every table of FR-STA-07 is still on the page.
    expect(screen.match(/<BarChart\s/g)).toHaveLength(4);
    const order = ["<dl aria-label={t(\"stats.figures.label\")}", "id=\"stats-graphs\"", "id=\"stats-category\""].map((mark) => screen.indexOf(mark));
    expect(order.every((index) => index > 0)).toBe(true);
    expect([...order].sort((a, b) => a - b)).toEqual(order);
    expect(screen.match(/<table\b/g)).toHaveLength(4);
    // The graphs get their bars from the rules, which take them from the numbers of the tables.
    for (const name of ["outcome", "category", "dormitory", "technician"]) expect(screen).toContain(`rows={chartsOf(stats, messages).${name}}`);
  });
  it("FR-STA-07: each table has a heading it is named by, column headings and row headings; the period has a visible label", () => {
    expect(screen.match(/<table aria-labelledby="stats-(category|technician|repeat|dormitory)"/g)).toHaveLength(4);
    expect(screen.match(/<th scope="col"/g)!.length).toBe(4 + 5 + 3 + 5);
    expect(screen.match(/<th scope="row"/g)).toHaveLength(4);
    expect(screen).toContain("<label htmlFor=\"stats-period\"");
    expect(screen).toContain("<select id=\"stats-period\"");
    // A wide table scrolls inside its box, not the page.
    expect(screen.match(/<div className="mt-2 overflow-x-auto">/g)).toHaveLength(4);
  });
  it("FR-STA-07: the box of the repeat faults stands out by a thick black border, not by a colour", () => {
    expect(screen).toContain("<section aria-labelledby=\"stats-repeat\" className=\"min-w-0 rounded-xl border-2 border-ink bg-surface p-4 sm:p-5\">");
    expect(screenCode).not.toMatch(/(text|bg|border|ring)-(red|amber|orange|rose|blue|green|yellow|brown)\b|#[0-9a-f]{3,6}\b|rgb\(/i);
  });
  it("FR-STA-07: while another period loads the old numbers are dimmed, and an answer for a period no longer chosen is dropped", () => {
    // Changed on purpose on 2026-12-08 (Group E of the order of 2026-12-07, item 18): the numbers are old when the period, the typed days or the dormitory differ from what is asked for.
    expect(screen).toContain("const stale = !!stats && (!ask || !shows(stats, ask)) && !loadError;");
    expect(screen).toContain("answer.period === ask.period && (answer.range?.from ?? \"\") === (ask.from ?? \"\") && (answer.range?.to ?? \"\") === (ask.to ?? \"\") && (answer.dormitoryId ?? \"\") === (ask.dormitoryId ?? \"\");");
    expect(screen).toContain("aria-busy={stale}");
    expect(screen).toContain("let current = true;");
    expect(screen).toContain("disabled={exporting || !stats || stale}");
    // The period of the page is one of the list. Changed on purpose on 2026-12-08 (Group E of the order of 2026-12-07, item 18): the list has a fifth choice, "between two days".
    expect(screen).toContain("if (!isStatChoice(value) || value === period) return;");
  });
  it("FR-STA-07: every word of the page is in English and in the Lithuanian draft, with the same blanks, and is used", () => {
    const keys = (Object.keys(en) as MessageKey[]).filter((key) => key.startsWith("stats."));
    // Changed on purpose on 2026-12-10 (Group G of the order of 2026-12-07, item 32, FR-STA-11): two more, the print button and the line on paper.
    expect(keys).toHaveLength(73); // 48 until 2026-12-05; six more for the graphs (FR-STA-08); 17 more on 2026-12-08 for the typed period, the dormitory and the list behind a number (Group E); 2 more on 2026-12-10 for the printed report
    // Changed on purpose on 2026-12-08 (Group E of the order of 2026-12-07, item 18): the list behind a number is a part of the page with a file of its own.
    const used = screen + rules + read("components/StatReports.tsx");
    for (const key of keys) {
      expect(lt[key], key).toBeTruthy();
      expect(lt[key], key).not.toBe(en[key]);
      expect(placeholdersOf(lt[key]), key).toEqual(placeholdersOf(en[key]));
      const name = key.startsWith("stats.period.") && key !== "stats.period.label" ? "`stats.period.${period}`" : `"${key}"`;
      expect(used.includes(name) || used.includes(key), key).toBe(true);
    }
    // The text that said what the section would be is gone with the "Not built yet" page.
    expect(Object.keys(en)).not.toContain("planned.statistics.what");
    expect(Object.keys(lt)).not.toContain("planned.statistics.what");
    expect(read("lib/messages/lt.ts")).toContain("// Greitas režimas, 6 skyrius: statistika. Juodraštis, nepatikrintas.");
  });
});
