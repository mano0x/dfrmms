/**
 * The administrator's reports queue after the owner's prototype (decision
 * D64, Step 2): the orders and filters of the list, the words of the page
 * in both languages, and that the page keeps its promises (a question
 * before every change, nothing shown that does not work yet).
 */
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { ADMIN_VIEWS, VIEW_MESSAGE } from "../../lib/admin-today";
import { CATEGORY_VALUES, CLASSIFICATION_VALUES, PRIORITY_VALUES, STATUS_VALUES } from "../../lib/maintenance";
import { en, type MessageKey } from "../../lib/messages/en";
import { lt } from "../../lib/messages/lt";
import { momentLabel, placeLine, valueWord } from "../../lib/queue-words";
import { DEFAULT_SORT, REPORT_FILTER_KEYS, SORT_VALUES, URGENCY_ORDER, reportFilterSchema, urgencySegments } from "../../lib/report-list";
import { SETTINGS } from "../../lib/settings";
import { WIDE_QUERY } from "../../lib/useWide";

const screen = readFileSync("app/admin/screen.tsx", "utf8");
const panel = readFileSync("components/QueueReport.tsx", "utf8");
const server = readFileSync("lib/server/reports.ts", "utf8");
const between = (text: string, from: string, to: string) => text.slice(text.indexOf(from), text.indexOf(to, text.indexOf(from) + from.length));

describe("the orders of the list", () => {
  it("FR-ADM-09: a list can be newest first, oldest first or most urgent first; newest first when nothing is asked", () => {
    expect(SORT_VALUES).toEqual(["newest", "oldest", "urgent"]);
    expect(DEFAULT_SORT).toBe("newest");
    for (const sort of SORT_VALUES) expect(reportFilterSchema.safeParse({ sort }).success, sort).toBe(true);
    expect(reportFilterSchema.parse({}).sort).toBeUndefined();
  });
  it("SEC-07: an order that does not exist is refused", () => {
    for (const bad of ["random", "URGENT", "", "createdAt desc", { $ne: "" }, ["urgent"]]) expect(reportFilterSchema.safeParse({ sort: bad }).success, JSON.stringify(bad)).toBe(false);
  });
  it("FR-ADM-09: \"most urgent\" means critical, then high, then medium, then low", () => {
    expect(URGENCY_ORDER).toEqual(["critical", "high", "medium", "low"]);
    expect([...URGENCY_ORDER].sort()).toEqual([...PRIORITY_VALUES].sort());
    // The more urgent a priority, the shorter its target time.
    const hours = URGENCY_ORDER.map((p) => SETTINGS.targetHours[p]);
    expect(hours).toEqual([...hours].sort((a, b) => a - b));
  });
  it("NFR-07: the first page reads every priority; a later page goes on from the priority of the last row shown", () => {
    expect(urgencySegments(undefined, null)).toEqual(["critical", "high", "medium", "low"]);
    expect(urgencySegments(undefined, "critical")).toEqual(["critical", "high", "medium", "low"]);
    expect(urgencySegments(undefined, "medium")).toEqual(["medium", "low"]);
    expect(urgencySegments(undefined, "low")).toEqual(["low"]);
  });
  it("NFR-07: with one priority asked for, only that one is read; a page reference of another priority fits nothing", () => {
    expect(urgencySegments("high", null)).toEqual(["high"]);
    expect(urgencySegments("high", "high")).toEqual(["high"]);
    expect(urgencySegments("high", "low")).toEqual([]);
    expect(urgencySegments(undefined, "made-up")).toEqual([]);
  });
  it("NFR-07: the server sorts in the database: by time for newest and oldest, one priority after the other for urgent", () => {
    const list = between(server, "export async function listReports", "\n}\n");
    expect(list).toContain("sort === \"oldest\" ? [Query.orderAsc(\"createdAt\"), Query.orderAsc(\"$id\")] : [Query.orderDesc(\"createdAt\"), Query.orderDesc(\"$id\")]");
    expect(list).toContain("sort === \"urgent\" ? await rowsByUrgency(actor, base, parsed.data.priority, page)");
    const urgent = between(server, "async function rowsByUrgency", "\n}\n");
    expect(urgent).toContain("Query.equal(\"priority\", priority), Query.orderAsc(\"createdAt\"), Query.orderAsc(\"$id\")");
    expect(urgent).toContain("Query.limit(wanted - found.length)");
  });
  it("SEC-04: a page reference in the urgent order must be a report the caller may see", () => {
    const urgent = between(server, "async function rowsByUrgency", "\n}\n");
    expect(urgent).toContain("if (!last || !canViewReport(actor, toReport(last))) throw new HttpError(400, \"Invalid page reference.\");");
    // The caller's own limits are part of every query of the page, also of each priority's.
    expect(urgent).toContain("queries: [...base, Query.equal(\"priority\", priority)");
    expect(between(server, "export async function listReports", "\n}\n")).toContain("const base = [...scopeOf(actor), ...filterQueries(actor, parsed.data, now)];");
  });
});

describe("the filters of the list", () => {
  it("FR-ADM-09: the list can be narrowed to a dormitory and to a category", () => {
    expect(reportFilterSchema.parse({ dormitory: "  Dormitory A  " }).dormitory).toBe("Dormitory A");
    for (const category of CATEGORY_VALUES) expect(reportFilterSchema.safeParse({ category }).success, category).toBe(true);
    // "unchecked" was added in Phase 5, Step A: the new reports a warden has not checked yet.
    expect(REPORT_FILTER_KEYS).toEqual(["status", "priority", "overdue", "assigned", "fresh", "active", "unchecked", "q", "dormitory", "category", "sort"]);
  });
  it("SEC-07: a category that does not exist and a dormitory that is empty or too long are refused", () => {
    for (const bad of [{ category: "nonsense" }, { category: "" }, { dormitory: "" }, { dormitory: "   " }, { dormitory: "x".repeat(81) }, { dormitory: { $ne: "" } }, { category: ["plumbing"] }]) {
      expect(reportFilterSchema.safeParse(bad).success, JSON.stringify(bad).slice(0, 40)).toBe(false);
    }
  });
  it("FR-ADM-09: the server looks for the dormitory and the category in the database, as exact values", () => {
    const filters = between(server, "function filterQueries", "\n}\n");
    expect(filters).toContain("...(filter.dormitory ? [Query.equal(\"dormitory\", filter.dormitory)] : []),");
    expect(filters).toContain("...(filter.category ? [Query.equal(\"category\", filter.category)] : []),");
  });
  it("FR-ADM-09: the page has five filters, each with a visible name, and sends them to the server", () => {
    for (const id of ["queue-search", "queue-dormitory", "queue-category", "queue-status", "queue-sort"]) {
      expect(screen, id).toContain(`<label htmlFor="${id}" className={filterLabel}>`);
      expect(screen, id).toContain(`id="${id}"`);
    }
    expect(screen).toContain("dormitory: dormitory || undefined,\n    category: category || undefined,\n    sort,");
    // Nothing is filtered or sorted in the browser: the rows are shown in the order the server gave.
    expect(screen).not.toMatch(/reports\.(filter|sort)\(/);
  });
  it("FR-UX-27: the queue opens with everything that is not closed, the most urgent first, and says that closed reports are hidden", () => {
    expect(screen).toContain("const START_SORT: ReportSort = \"urgent\";");
    expect(screen).toContain("useState<AdminView>(DEFAULT_VIEW)");
    expect(screen).toContain("{view === DEFAULT_VIEW && <> · {t(\"queue.closedHidden\")}</>}");
    expect(en["queue.closedHidden"]).toBe("Closed reports are hidden.");
  });
});

describe("the words of the page", () => {
  it("NFR-09: every category, priority, student's choice, shared area and status has a word in both languages", () => {
    const groups: [string, readonly string[]][] = [
      ["category", CATEGORY_VALUES], ["priority", PRIORITY_VALUES], ["classification", CLASSIFICATION_VALUES], ["area", SETTINGS.sharedAreas], ["status.staff", STATUS_VALUES],
    ];
    for (const [group, values] of groups) {
      for (const value of values) {
        const key = `${group}.${value}`;
        expect(key in en, key).toBe(true);
        expect((lt as Record<string, string>)[key]?.length, key).toBeGreaterThan(1);
      }
    }
  });
  it("NFR-09: a stored value is said in the reader's language; a value without a word is shown as stored, and none is a dash", () => {
    expect(valueWord(en, "category", "plumbing")).toBe("Plumbing");
    expect(valueWord(lt, "category", "plumbing")).toBe("Santechnika");
    expect(valueWord(en, "priority", "critical")).toBe("Critical");
    expect(valueWord(en, "classification", "normal")).toBe("Routine");
    expect(valueWord(en, "status.staff", "in-progress")).toBe("In progress");
    expect(valueWord(en, "category", "something-new")).toBe("something-new");
    expect(valueWord(en, "priority", null)).toBe("—");
    expect(valueWord(en, "priority", "")).toBe("—");
  });
  it("FR-ADM-08: the place under a title reads \"Dormitory A · Room 204\" or \"Dormitory A · Kitchen\", and never a lone dot", () => {
    expect(placeLine(en, { dormitory: "Dormitory A", roomNumber: "204" })).toBe("Dormitory A · Room 204");
    expect(placeLine(lt, { dormitory: "Dormitory A", roomNumber: "204" })).toBe("Dormitory A · Kambarys 204");
    expect(placeLine(en, { dormitory: "Dormitory A", roomNumber: "204", locationType: "shared", area: "kitchen" })).toBe("Dormitory A · Kitchen");
    expect(placeLine(en, { dormitory: "Dormitory A", roomNumber: "204", locationType: "shared", area: "other" })).toBe("Dormitory A · Shared area");
    expect(placeLine(en, { dormitory: "Dormitory A", roomNumber: "204", locationType: "shared", area: null })).toBe("Dormitory A · Room 204"); // no area named: the reporter's room
    expect(placeLine(en, { dormitory: "Dormitory A", roomNumber: "" })).toBe("Dormitory A");
    expect(placeLine(en, {})).toBe("No location");
    for (const report of [{}, { dormitory: "A" }, { dormitory: "A", roomNumber: "1" }, { dormitory: "", roomNumber: "1" }]) expect(placeLine(en, report)).not.toMatch(/^[\s·]*$|·\s*$|^\s*·/);
  });
  it("FR-ADM-08: a moment reads \"30 Nov, 14:05\" in the dormitory's time zone, with the year when it is not this year", () => {
    const now = new Date("2026-11-30T12:00:00.000Z");
    expect(momentLabel("2026-11-30T12:05:00.000Z", "en-GB", now)).toBe("30 Nov, 14:05");
    expect(momentLabel("2026-11-30T22:30:00.000Z", "en-GB", now)).toBe("1 Dec, 00:30"); // half past midnight in Vilnius
    expect(momentLabel("2025-07-15T18:34:00.000Z", "en-GB", now)).toBe("15 Jul 2025, 21:34");
    expect(momentLabel(new Date("2026-11-30T12:05:00.000Z"), "lt-LT", now)).toMatch(/14:05/);
    expect(momentLabel(null)).toBe("—");
    expect(momentLabel("not a date")).toBe("—");
  });
  it("NFR-09: every text of the page and of the panel comes from the two language files", () => {
    const keys = [...new Set([...`${screen}\n${panel}`.matchAll(/\bt\("([a-z][A-Za-z0-9.-]+)"/g)].map((m) => m[1]))];
    expect(keys.length).toBeGreaterThan(50);
    for (const key of keys) {
      expect(key in en, key).toBe(true);
      expect(lt[key as MessageKey].length, key).toBeGreaterThan(0);
    }
    for (const view of ADMIN_VIEWS) expect(VIEW_MESSAGE[view] in lt, view).toBe(true);
    for (const sort of SORT_VALUES) expect(`queue.sort.${sort}` in en, sort).toBe(true);
    // No English sentence is written into the two files themselves.
    for (const text of [screen, panel]) expect(text).not.toMatch(/>\s*(Change|Cancel|Open|Status|Technician|Priority|Search|History)\b[^<{]*</);
  });
});

describe("the layout", () => {
  it("FR-ADM-07: from 1280 px the chosen report is in a panel beside the list; below that it opens over the page", () => {
    expect(WIDE_QUERY).toBe("(min-width: 1280px)");
    expect(screen).toContain("xl:grid xl:grid-cols-[minmax(0,1fr)_23.5rem]");
    expect(screen).toContain("{wide && (\n          <aside");
    expect(screen).toContain("const overPage = !wide && selected !== null;");
    expect(screen).toContain("role=\"dialog\"\n            aria-modal=\"true\"\n            aria-labelledby=\"queue-report-title\"");
  });
  it("FR-ADM-07: the panel and the report over the page are the same component, and only one of them exists at a time", () => {
    expect(screen.match(/<QueueReport key=/g)).toHaveLength(2);
    expect(screen).toContain("<QueueReport key={current.id} report={current}");
    expect(screen).toContain("{overPage && selected && (");
    // On a wide screen the first report of the list is shown until one is chosen; on a narrow one nothing opens by itself.
    expect(screen).toContain("const current = selected ?? (wide ? reports[0] ?? null : null);");
  });
  it("FR-ADM-07: on a phone each report is a card; from medium width a table with the six columns of the prototype", () => {
    expect(screen).toContain("<ul className=\"mt-4 space-y-3 md:hidden\">");
    expect(screen).toContain("<div className=\"mt-4 hidden overflow-x-auto md:block\">");
    const heads = [...screen.matchAll(/<th scope="col"[^>]*>\{t\("(queue\.col\.[a-z]+)"\)\}<\/th>/g)].map((m) => en[m[1] as MessageKey]);
    expect(heads).toEqual(["Report", "Category", "Urgency", "Status", "Assigned to", "Due"]);
  });
  it("FR-ADM-08: an overdue report stands out by weight, an icon and the word, not by colour", () => {
    expect(screen).toContain("<Icon.Alert width={14} height={14} strokeWidth={2.4} className=\"shrink-0\" aria-hidden />\n      {t(\"queue.overdue\")}");
    expect(screen).toContain("d.marks.standsOut ? \"font-bold\" : \"font-semibold\"");
    expect(screen).toContain("<span className=\"sr-only\"> ({t(\"queue.attention\")})</span>");
    for (const text of [screen, panel]) expect(text).not.toMatch(/orange|amber|red-|text-\[#|bg-\[#|#[0-9a-fA-F]{3,6}\b/);
  });
  it("FR-ADM-06: the six counts are one row of buttons above the list; the large cards, the \"Needs action today\" box and the Users button are gone", () => {
    expect(screen).toContain("grid grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-6");
    expect(screen).toContain("{queueCards(today).map((card) => {");
    expect(screen).toContain("onClick={() => setView(on ? DEFAULT_VIEW : card.view)}");
    expect(screen).not.toMatch(/needsAction|todayCards|\/admin\/users"|Icon\.Users/);
    // The sentence under the title stays.
    expect(screen).toContain("<PageHeader title={t(\"queue.title\")} subtitle={t(lead.key, { count: lead.count })} />");
  });
  it("NFR-04: the title of a row, the counts and the filters are at least 44 px tall", () => {
    // Changed on purpose on 2026-12-07 (FR-UX-39): the title of a row opens the panel, so it is a button and no longer underlined words.
    expect(screen).toContain("btn.open,\n                                d.marks.standsOut ? \"border-2 border-ink font-bold\" : \"font-semibold\",");
    expect(screen).not.toContain("text-left text-ink underline");
    expect(readFileSync("components/ui.tsx", "utf8")).toMatch(/open:\s*\n\s*"inline-flex min-h-11 items-center gap-1\.5 rounded-lg border /);
    expect(screen).toContain("\"min-h-11 rounded-xl bg-surface px-4 py-3 text-left transition");
    expect(panel).toContain("className=\"inline-flex min-h-11 items-center break-words underline underline-offset-4\"");
  });
});

describe("one report", () => {
  it("FR-UX-31: nothing changes with one click: every change first asks, and only \"Yes, change it\" sends it", () => {
    expect(en["queue.confirm.yes"]).toBe("Yes, change it");
    // The buttons only put a question on the page. Since Phase 4, Step B there are five: the two of the planned visit (set, remove) were added.
    for (const where of ["urgency", "technician", "status", "visit"]) expect(panel, where).toContain(`where: "${where}",`.replace(",", where === "status" ? "," : ","));
    expect(panel.match(/setPending\(\{/g)).toHaveLength(5);
    // The request itself is sent from one place: the answer to the question.
    expect(panel.match(/run\(pending\.apply\)/g)).toHaveLength(1);
    expect(panel).toContain("onClick={() => run(pending.apply)}>{busy ? <Spinner /> : t(\"queue.confirm.yes\")}");
    for (const call of ["changeStatus(id, to)", "assignTechnician(id, to || null)", "overridePriority(id, to, why)", "planVisit(id, day, time)", "removeVisitPlan(id)"]) {
      expect(panel, call).toContain(call);
      expect(between(panel, "const confirmation", "const word =")).not.toContain(call);
    }
    // No change is sent by the handler of a button directly.
    expect(panel).not.toMatch(/onClick=\{\(\) => (changeStatus|assignTechnician|overridePriority|planVisit|removeVisitPlan)\(/);
  });
  it("FR-ADM-10: a change of urgency needs a reason of at least 5 characters, and the button says what it does", () => {
    expect(panel).toContain("disabled={busy || nextPriority === report.priority || reason.trim().length < 5}");
    expect(en["queue.urgency.change"]).toBe("Change urgency");
  });
  it("FR-ADM-10: the panel shows who reported the fault as a link to that student's page, and whether staff may enter", () => {
    expect(panel).toContain("href={`/admin/students/${encodeURIComponent(report.studentId)}`}");
    expect(panel).toContain("{report.entryAllowed ? t(\"queue.yes\") : t(\"queue.no\")}");
    // The telephone number is not here: an administrator sees it on the student's page, after giving a reason (D61).
    expect(panel).not.toMatch(/phone|telephone/i);
  });
  it("FR-ADM-10: every field of the panel has a visible name", () => {
    for (const id of ["urgency", "reason", "technician", "status"]) expect(panel, id).toContain(`<label htmlFor={\`\${titleId}-${id}\`}`);
  });
  it("FR-ADM-10: only what works today is on the page; what the prototype shows beyond that is left out", () => {
    // Built since this test was written, and so no longer in the list: "Message to student" (Phase 4, Step B: the box is the
    // component ReportMessages), "Rejected" (Phase 4, Step D: rejecting a report with a reason) and "Waiting for parts"
    // (Phase 5, Step B, second part: the technician's "Need parts"; the panel shows it, its words are in the language files).
    // Built in Phase 5, Step C, and so no longer in the list either: "Export list", "Room history" with "See history",
    // "Average time to fix" and "Resolved this week" (tests/unit/queue-extras.test.ts).
    for (const text of [screen, panel]) {
      expect(text).not.toMatch(/Merge duplicate|Save and notify|External contractor/i);
    }
    // The list page has no text box. The panel has exactly one: the reason for closing or rejecting a report.
    expect(screen).not.toMatch(/<textarea/);
    expect(panel.match(/<textarea/g)).toHaveLength(1);
    expect(panel).toContain("<textarea id={`${titleId}-close-reason`}");
    expect(panel).toContain("<ReportMessages");
    for (const key of Object.keys(en).filter((k) => k.startsWith("queue."))) {
      expect(en[key as MessageKey], key).not.toMatch(/\bmerge\b|contractor/i); // "Emergencies" contains "merge", so whole words
    }
  });
});
