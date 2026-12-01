import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  canAssign, canCreateReport, canEditReport, canOverridePriority, canSetStatus, canViewReport, canWriteNote, type Actor,
} from "../../lib/access";
import { rejectProblem, shownStatus } from "../../lib/closing";
import { describeEntry } from "../../lib/history-words";
import { STATUS_VALUES } from "../../lib/maintenance";
import { en, type MessageKey } from "../../lib/messages/en";
import { lt } from "../../lib/messages/lt";
import { filterProblem, reportFilterSchema } from "../../lib/report-list";
import { canReadMessages, messageLimitFor, messageView, sideOf, writeProblem } from "../../lib/report-messages";
import { messageNotifications, notificationsForChanges, type ReportParties } from "../../lib/report-notifications";
import {
  REVIEW_DECISIONS, WARDEN_VIEWS, awaitsCheck, isChecked, isNewReport, isReviewDecision, isWardenOf, reviewProblem, wardenViewFilter,
} from "../../lib/review";
import { mayOpen } from "../../lib/roles";
import { SETTINGS } from "../../lib/settings";
import { planProblem } from "../../lib/visit-time";

/**
 * Phase 5 of the upgrade, Step A: the warden and the fault reports of
 * their dormitory (docs/warden-reports.md). Requirements FR-WAR-01 to
 * FR-WAR-08. Owner's decision D72: the warden checks, the administrator
 * assigns.
 */
/** A file of the project as text, with the line endings of every computer read as one. */
const read = (path: string): string => readFileSync(path, "utf8").replace(/\r\n/g, "\n");
const server = read("lib/server/reports.ts");
const session = read("lib/server/session.ts");
const messageServer = read("lib/server/report-messages.ts");
const wardens = read("lib/server/wardens.ts");
const reviewRoute = read("app/api/reports/[id]/review/route.ts");
const reportRoute = read("app/api/reports/[id]/route.ts");
const listRoute = read("app/api/reports/route.ts");
const screen = read("app/warden/reports/screen.tsx");
const pageFile = read("app/warden/reports/page.tsx");
const home = read("app/warden/screen.tsx");
const panel = read("components/QueueReport.tsx");
const studentPage = read("app/student/screen.tsx");
const setup = read("scripts/appwrite-setup.mjs");
const listIn = (name: string): string[] => JSON.parse(setup.match(new RegExp(`const ${name} = (\\[[^\\]]*\\]);`))![1]);
const between = (text: string, from: string, to: string) => text.slice(text.indexOf(from), text.indexOf(to, text.indexOf(from)));

const wardenA: Actor = { id: "w1", name: "Vida Warden", role: "warden", dormitoryId: "d1" };
const wardenB: Actor = { id: "w2", name: "Other Warden", role: "warden", dormitoryId: "d2" };
const wardenNone: Actor = { id: "w3", name: "No Dormitory", role: "warden", dormitoryId: null };
const wardenBare: Actor = { id: "w4", name: "Bare", role: "warden" };
const admin: Actor = { id: "a1", name: "Ona Admin", role: "admin" };
const student: Actor = { id: "s1", name: "Asta Student", role: "student" };
const technician: Actor = { id: "t1", name: "Tomas Technician", role: "technician" };
const report = (over: Record<string, unknown> = {}) => ({ studentId: "s1", status: "open", assignedToId: null as string | null, dormitoryId: "d1" as string | null, reviewedAt: null as string | null, ...over });

/* ------------------------------------------------------------------ */

describe("which reports a warden sees", () => {
  it("FR-WAR-01: a warden sees the reports of the one dormitory they run, whatever their status, and no report of another", () => {
    for (const status of STATUS_VALUES) {
      expect(canViewReport(wardenA, report({ status })), status).toBe(true);
      expect(canViewReport(wardenB, report({ status })), status).toBe(false);
    }
    expect(isWardenOf(wardenA, report())).toBe(true);
    expect(isWardenOf(wardenB, report())).toBe(false);
  });
  it("FR-WAR-01: a warden without a known dormitory sees nothing, and a report without a stored dormitory is seen by no warden", () => {
    for (const nobody of [wardenNone, wardenBare]) {
      expect(canViewReport(nobody, report())).toBe(false);
      expect(canViewReport(nobody, report({ dormitoryId: null }))).toBe(false);
      expect(isWardenOf(nobody, report({ dormitoryId: null }))).toBe(false);
    }
    expect(canViewReport(wardenA, report({ dormitoryId: null }))).toBe(false);
    expect(canViewReport(wardenA, report({ dormitoryId: undefined }))).toBe(false);
    // An empty text is no dormitory either: two empty values do not match.
    expect(canViewReport({ ...wardenA, dormitoryId: "" }, report({ dormitoryId: "" }))).toBe(false);
  });
  it("FR-WAR-01: the dormitory on the actor decides only for a warden: no other role gains or loses anything by it", () => {
    expect(canViewReport({ ...student, id: "s9", dormitoryId: "d1" }, report())).toBe(false);
    expect(canViewReport({ ...student, dormitoryId: "d2" }, report())).toBe(true); // the owner, as before
    expect(canViewReport({ ...admin, dormitoryId: "d2" }, report())).toBe(true);
    // Changed on purpose in Phase 5, Step B: a technician sees only the reports assigned to them, whatever dormitory is written on the actor.
    expect(canViewReport({ ...technician, dormitoryId: "d1" }, report())).toBe(false);
    expect(canViewReport({ ...technician, dormitoryId: "d2" }, report({ assignedToId: "t1" }))).toBe(true);
  });
  it("FR-WAR-01: which dormitory a warden runs is read by the server from the warden's own record, for every request", () => {
    const guard = between(session, "export async function requireCaller", "\n}\n");
    expect(guard).toContain("if (caller.role === \"warden\") caller.dormitoryId = (await wardenDormitoryOf(caller.id))?.id ?? null;");
    // It is set after the role was checked and from nothing the request carries.
    expect(guard.indexOf("allowed.includes(caller.role)")).toBeLessThan(guard.indexOf("caller.dormitoryId ="));
    expect(guard).not.toMatch(/dormitoryId = .*(request|body|searchParams|headers)/);
    expect(between(wardens, "export async function wardenDormitoryOf", "\n}\n")).toContain("if (profile.role !== \"warden\" || !profile.wardenDormitoryId) return null;");
  });
  it("FR-WAR-01: the list and every count are limited to that dormitory in the database itself", () => {
    const scope = between(server, "const scopeOf", "\n};\n");
    expect(scope).toContain("if (!actor.dormitoryId) throw new HttpError(403, \"No dormitory is set for your account. Ask an administrator to set it.\");");
    expect(scope).toContain("return [Query.equal(\"dormitoryId\", actor.dormitoryId)];");
    // Every count of the summary starts from what the caller may see: none is taken over all reports.
    const summary = between(server, "export async function summarise", "\n}\n");
    const counted = [...summary.matchAll(/count\(\[(\.\.\.\w+)/g)].map((m) => m[1]);
    expect(counted.length).toBe(summary.match(/count\(\[/g)!.length);
    expect(counted.length).toBeGreaterThanOrEqual(6);
    for (const first of counted) expect(["...scope", "...mine"]).toContain(first);
    // And the rule is applied again to every row the query returned.
    expect(server).toContain("rows.map(toReport).filter((r) => canViewReport(actor, r))");
  });
});

/* ------------------------------------------------------------------ */

describe("the warden's check", () => {
  it("FR-WAR-02: the warden marks a new report of their dormitory as a real fault, once", () => {
    expect(reviewProblem(wardenA, report())).toBeNull();
    expect(reviewProblem(wardenA, report({ reviewedAt: "2026-12-01T10:00:00.000Z" }))).toBe("This report is already checked.");
    for (const status of ["assigned", "in-progress", "resolved", "closed"]) {
      expect(reviewProblem(wardenA, report({ status })), status).toContain("Only a new report can be checked");
    }
  });
  it("FR-WAR-02: nobody else checks: not the warden of another dormitory, not a warden without one, not another role", () => {
    for (const other of [wardenB, wardenNone, wardenBare]) expect(reviewProblem(other, report()), other.name).toBe("This report is not from your dormitory.");
    expect(reviewProblem(wardenA, report({ dormitoryId: null }))).toBe("This report is not from your dormitory.");
    for (const other of [admin, technician, student]) expect(reviewProblem(other, report()), other.role).toBe("Only the warden of the dormitory checks a report.");
  });
  it("FR-WAR-02: \"checked\" is a mark on a report that still waits for a technician, and it is shown as its status", () => {
    const checked = report({ reviewedAt: "2026-12-01T10:00:00.000Z" });
    expect(isChecked(checked)).toBe(true);
    expect(awaitsCheck(checked)).toBe(false);
    expect(awaitsCheck(report())).toBe(true);
    expect(isChecked(report())).toBe(false);
    expect(shownStatus(checked)).toBe("checked");
    // Once a technician is assigned the report shows its own status again; the mark stays as a fact.
    for (const status of ["assigned", "in-progress", "resolved"]) {
      expect(shownStatus({ ...checked, status }), status).toBe(status);
      expect(isChecked({ ...checked, status }), status).toBe(false);
      expect(awaitsCheck({ ...checked, status, reviewedAt: null }), status).toBe(false);
    }
    expect(isNewReport("open")).toBe(true);
    expect(en["status.staff.checked"]).toBe("Checked by the warden");
    // The database keeps its five statuses: "checked" is not one of them.
    expect(listIn("STATUSES")).toEqual([...STATUS_VALUES]);
  });
  it("FR-WAR-02: the server finds the report as the warden may see it, asks the rule, and writes when and which warden", () => {
    const review = between(server, "export async function reviewReport", "\n}\n");
    expect(review.indexOf("await getReportFor(actor, reportId)")).toBeLessThan(review.indexOf("isReviewDecision(decision)"));
    expect(review.indexOf("reviewProblem(actor, report)")).toBeLessThan(review.indexOf("return change("));
    expect(review).toContain("if (problem) throw new HttpError(403, problem);");
    expect(review).toContain("{ reviewedAt: new Date().toISOString(), reviewedById: actor.id }, [{ type: \"reviewed\" }]");
    // Who checked comes from the session: nothing of the body is written.
    expect(review).not.toMatch(/reviewedById: (body|decision)/);
    const columns = between(setup, "id: \"fault_reports\"", "indexes:");
    for (const column of ["date(\"reviewedAt\"),", "text(\"reviewedById\", 36),"]) expect(columns, column).toContain(column);
    expect(listIn("LOG_TYPES")).toContain("reviewed");
  });
  it("FR-WAR-02: the student is told that the report was checked; the warden who checked and the administrators are not", () => {
    const parties: ReportParties = { title: "The tap drips", studentId: "s1", dormitory: "Dormitory A", roomNumber: "204", assignedToId: null, status: "open" };
    const out = notificationsForChanges([{ type: "reviewed" }], parties, parties, "w1", ["a1", "a2"]);
    expect(out.map((o) => o.userId)).toEqual(["s1"]);
    expect(out[0].message).toEqual({ type: "fault-reviewed", title: "Your report was checked", body: '"The tap drips" was checked by the warden. The dormitory office will choose a technician.', link: "/student" });
    expect(JSON.stringify(out)).not.toMatch(/Vida|w1/);
    expect(describeEntry({ type: "reviewed", from: null, to: null, note: null, actorRole: "warden" }, "student", en).text).toBe("Checked by the warden: a real fault");
    expect(describeEntry({ type: "reviewed", from: null, to: null, note: null, actorRole: "warden" }, "admin", lt).text).toBe(lt["history.reviewed"]);
  });
});

/* ------------------------------------------------------------------ */

describe("\"Not a fault\" by the warden", () => {
  it("FR-WAR-03: the warden rejects a new report of their own dormitory, checked or not", () => {
    expect(rejectProblem(wardenA, { status: "open", dormitoryId: "d1" })).toBeNull();
    expect(REVIEW_DECISIONS).toEqual(["checked", "not-a-fault"]);
    for (const good of REVIEW_DECISIONS) expect(isReviewDecision(good)).toBe(true);
    for (const bad of ["", "reject", "assign", "CHECKED", null, undefined, 1, {}]) expect(isReviewDecision(bad), String(bad)).toBe(false);
  });
  it("FR-WAR-03: not once a technician is assigned, and never in another dormitory", () => {
    for (const status of ["assigned", "in-progress", "resolved", "closed"]) {
      expect(rejectProblem(wardenA, { status, dormitoryId: "d1" }), status).toBe("A warden can reject only a new report. For this one, ask the dormitory office.");
    }
    expect(rejectProblem(wardenB, { status: "open", dormitoryId: "d1" })).toBe("This report is not from your dormitory.");
    expect(rejectProblem(wardenNone, { status: "open", dormitoryId: "d1" })).toBe("This report is not from your dormitory.");
    expect(rejectProblem(wardenA, { status: "open", dormitoryId: null })).toBe("This report is not from your dormitory.");
    expect(rejectProblem(wardenA, { status: "open" })).toBe("This report is not from your dormitory.");
  });
  it("FR-WAR-03: an administrator rejects as before, in any dormitory, also a report with a technician who has not started", () => {
    expect(rejectProblem(admin, { status: "open", dormitoryId: "d2" })).toBeNull();
    expect(rejectProblem(admin, { status: "assigned" })).toBeNull();
    expect(rejectProblem(admin, { status: "in-progress" })).toContain("only before work on it has started");
  });
  it("FR-WAR-03: the server sends the warden's \"not a fault\" through the same rejection as the administrator's, so it needs a reason", () => {
    const review = between(server, "export async function reviewReport", "\n}\n");
    expect(review).toContain("if (decision === \"not-a-fault\") return rejectReport(actor, reportId, body);");
    expect(review).toContain("if (!isReviewDecision(decision)) throw new HttpError(400, \"Choose what to do with the report.\");");
    const reject = between(server, "export async function rejectReport", "\n}\n");
    expect(reject.indexOf("rejectProblem(actor, report)")).toBeLessThan(reject.indexOf("closeReasonSchema.safeParse"));
  });
});

/* ------------------------------------------------------------------ */

describe("what a warden cannot do", () => {
  it("FR-WAR-04: a warden assigns nobody and changes no status, urgency, note or visit time, also in their own dormitory", () => {
    expect(canCreateReport(wardenA)).toBe(false);
    expect(canOverridePriority(wardenA)).toBe(false);
    for (const status of STATUS_VALUES) {
      const own = report({ status, assignedToId: "t1" });
      expect(canAssign(wardenA, own), status).toBe(false);
      expect(canWriteNote(wardenA, own), status).toBe(false);
      expect(canEditReport(wardenA, own), status).toBe(false);
      for (const to of STATUS_VALUES) expect(canSetStatus(wardenA, own, to), `${status} -> ${to}`).toBe(false);
    }
    // The sentence changed in Phase 5, Step B (the technician of the report can now plan); the warden is refused as before.
    expect(planProblem(wardenA, { status: "assigned", assignedToId: "t1" })).toBe("Only the dormitory office or the technician of this report can set a visit time.");
  });
  it("FR-WAR-04: the address that changes a report does not let a warden in; the warden's own address lets in nobody else", () => {
    const patch = reportRoute.slice(reportRoute.indexOf("export async function PATCH"));
    expect(patch).toContain("const guard = await requireCaller(request, [\"student\", \"technician\", \"admin\"]);");
    expect(patch).not.toContain("\"warden\"");
    expect(listRoute.slice(listRoute.indexOf("export async function POST"))).toContain("requireCaller(request, [\"student\"])");
    expect(reviewRoute.match(/requireCaller\(request, ([^)]*)\)/g)).toEqual(["requireCaller(request, [\"warden\"])"]);
    expect(reviewRoute).not.toMatch(/export async function (GET|PATCH|PUT|DELETE)/);
  });
  it("FR-WAR-04: the administrator assigns a report whether the warden has checked it or not", () => {
    expect(canAssign(admin, report())).toBe(true);
    expect(canAssign(admin, report({ reviewedAt: "2026-12-01T10:00:00.000Z" }))).toBe(true);
    // No rule about assigning reads the mark: checking is advice, not a gate.
    expect(read("lib/access.ts")).not.toContain("reviewedAt");
    expect(between(server, "export async function assignTechnician", "\n}\n")).not.toContain("reviewedAt");
  });
});

/* ------------------------------------------------------------------ */

describe("messages and what is sent to a warden", () => {
  const discussed = { studentId: "s1", status: "open", dormitoryId: "d1" };

  it("FR-WAR-05: the warden reads and writes the messages of reports of their dormitory, and of no other", () => {
    expect(canReadMessages(wardenA, discussed)).toBe(true);
    expect(writeProblem(wardenA, discussed)).toBeNull();
    for (const other of [wardenB, wardenNone, wardenBare]) {
      expect(canReadMessages(other, discussed), other.name).toBe(false);
      expect(writeProblem(other, discussed), other.name).toBe("You do not have permission to do this.");
    }
    expect(canReadMessages(wardenA, { studentId: "s1", status: "open" })).toBe(false);
    expect(writeProblem(wardenA, { ...discussed, status: "closed" })).toContain("This report is closed");
    // A technician is still not part of the conversation.
    expect(canReadMessages(technician, discussed)).toBe(false);
    expect(messageLimitFor("warden")).toBe(SETTINGS.staffMessagesPerHour);
    expect(sideOf("warden")).toBe("office");
  });
  it("FR-WAR-05: a warden reads who wrote, like an administrator; a student still reads no name of staff", () => {
    const names = (id: string) => ({ s1: "Asta Student", w1: "Vida Warden", a1: "Ona Admin" })[id] ?? null;
    const fromStudent = { id: "m1", authorId: "s1", authorRole: "student", text: "Is anybody coming?", createdAt: "2026-12-01T10:00:00.000Z" };
    const fromWarden = { id: "m2", authorId: "w1", authorRole: "warden", text: "I looked at it today.", createdAt: "2026-12-01T11:00:00.000Z" };
    expect(messageView(fromStudent, wardenA, names)).toMatchObject({ author: "Asta Student", mine: false, side: "student" });
    expect(messageView(fromWarden, wardenA, names)).toMatchObject({ author: "Vida Warden", mine: true, side: "office" });
    expect(messageView(fromWarden, student, names)).toMatchObject({ author: null, mine: false, side: "office" });
    expect(JSON.stringify(messageView(fromWarden, student, names))).not.toMatch(/Vida|w1/);
    expect(JSON.stringify(messageView(fromStudent, wardenA, names))).not.toContain("s1");
  });
  it("FR-WAR-05: a student's message is announced to the administrators and to the warden of that dormitory; a warden's message to the student", () => {
    const parties: ReportParties = { title: "The tap drips", studentId: "s1", dormitory: "Dormitory A", roomNumber: "204", assignedToId: null };
    const out = messageNotifications(parties, student, ["a1"], ["w1"]);
    expect(out.map((o) => o.userId).sort()).toEqual(["a1", "w1"]);
    expect(out.find((o) => o.userId === "w1")!.message).toEqual({ type: "fault-message", title: "A student wrote about a report", body: 'Dormitory A, room 204: "The tap drips". Open the report to read the message.', link: "/warden/reports" });
    expect(out.find((o) => o.userId === "a1")!.message.link).toBe("/admin");
    const fromWarden = messageNotifications(parties, wardenA, ["a1"], ["w1"]);
    expect(fromWarden.map((o) => o.userId)).toEqual(["s1"]);
    // The wardens of a dormitory are read from the records; if that fails, the message is still saved.
    const ids = between(wardens, "export async function wardenIdsOf", "\n}\n");
    expect(ids).toContain("Query.equal(\"role\", \"warden\"), Query.equal(\"wardenDormitoryId\", dormitoryId)");
    expect(ids).toContain("return [];");
    expect(messageServer).toContain("fromStudent ? await wardenIdsOf(report.dormitoryId) : []");
  });
  it("FR-WAR-07: what is sent to a warden holds no account ID of the student or of the technician", () => {
    const viewer = between(server, "const forViewer", "});");
    expect(viewer).toContain("...(viewer.role === \"warden\" ? { studentId: \"\", assignedToId: null } : {}),");
    // The warden's page asks for nothing by a student's ID: it has no link to a student's page.
    expect(screen).not.toMatch(/studentId|\/admin\/students/);
  });
  it("FR-WAR-07: the list can be narrowed to the new reports nobody has checked; a student cannot ask for that", () => {
    expect(reportFilterSchema.safeParse({ unchecked: "1" }).success).toBe(true);
    expect(reportFilterSchema.safeParse({ unchecked: "yes" }).success).toBe(false);
    expect(filterProblem(wardenA, { unchecked: "1" })).toBeNull();
    expect(filterProblem(admin, { unchecked: "1" })).toBeNull();
    expect(filterProblem(student, { unchecked: "1" })).toBe("This filter is for staff.");
    expect(server).toContain("...(filter.unchecked ? [Query.equal(\"status\", \"open\"), Query.isNull(\"reviewedAt\")] : []),");
    expect(WARDEN_VIEWS).toEqual(["to-check", "active", "all"]);
    expect(wardenViewFilter("to-check")).toEqual({ unchecked: "1" });
    expect(wardenViewFilter("active")).toEqual({ active: "1" });
    expect(wardenViewFilter("all")).toEqual({});
    // No view carries a dormitory: the server adds the warden's own.
    for (const view of WARDEN_VIEWS) expect(Object.keys(wardenViewFilter(view))).not.toContain("dormitory");
  });
});

/* ------------------------------------------------------------------ */

describe("the pages", () => {
  it("FR-WAR-06: the administrator's queue and the student see that the warden checked the report", () => {
    expect(panel).toContain("{report.reviewedAt && (");
    expect(panel).toContain("<dt className=\"text-ink-2\">{t(\"queue.checked\")}</dt>");
    expect(read("app/admin/screen.tsx").match(/word\("status\.staff", shownStatus\(r\)\)/g)).toHaveLength(2);
    expect(studentPage).toContain("const checked = isChecked(r);");
    expect(studentPage).toContain("{isChecked(selectedReport) && <p className=\"mt-1 text-sm text-ink-2\">{t(\"mine.checked\")}</p>}");
    expect(en["mine.checked"]).toContain("The dormitory office will now choose a technician.");
  });
  it("FR-WAR-08: only a warden opens the page, and the server checks that before anything is produced", () => {
    expect(mayOpen("warden", "/warden/reports")).toBe(true);
    for (const role of ["student", "technician", "admin", null] as const) expect(mayOpen(role, "/warden/reports"), String(role)).toBe(false);
    expect(pageFile).toContain("if ((await requirePage(\"/warden/reports\")).unavailable) return <SessionTrouble />;");
    expect(home).toContain("<Link href=\"/warden/reports\"");
  });
  it("FR-WAR-08: nothing changes with one click: each decision first asks, and only \"yes\" sends it", () => {
    expect(screen.match(/run\(pending\.apply\)/g)).toHaveLength(1);
    expect(screen.match(/setPending\(\{ text:/g)).toHaveLength(2);
    expect(screen).not.toMatch(/onClick=\{\(\) => (markChecked|markNotAFault)\(/);
    expect(screen).toContain("apply: () => markChecked(id) }");
    expect(screen).toContain("apply: () => markNotAFault(id, why) }");
    expect(screen).toContain("<div role=\"alertdialog\" aria-labelledby=\"warden-check-confirm\"");
    // "Not a fault" waits for a reason of the length the rule asks for.
    expect(screen).toContain("disabled={busy || reason.trim().length < CLOSE_REASON_MIN}");
    expect(screen).toContain("<label htmlFor=\"warden-reject-reason\"");
    // The check is offered only for a new report; the page shows why not otherwise.
    expect(screen).toContain("{!isNewReport(selected.status) ? (");
    expect(screen).toContain("{awaitsCheck(selected) && (");
  });
  it("FR-WAR-08: the page asks the server for a view and nothing else, and every word comes from the language files", () => {
    expect(screen).toContain("const list = useReportList(!!user && role === \"warden\", wardenViewFilter(view));");
    expect(screen).not.toMatch(/(label|placeholder|title|aria-label|alt)="[A-Za-z]/);
    expect(screen).not.toMatch(/>\s*[A-Z][a-z]+ [a-z]+[^<{]*</);
    expect(screen).toContain("useWords()");
    expect(screen).not.toMatch(/(red|orange|amber|yellow|green|blue)-\d/);
    expect(screen).toContain("<label htmlFor=\"warden-view\"");
    const keys = (Object.keys(en) as MessageKey[]).filter((key) => key.startsWith("warden.reports.") || key.startsWith("warden.report.") || key.startsWith("warden.check.") || key.startsWith("warden.home.reports.") || ["history.reviewed", "status.staff.checked", "queue.checked", "mine.checked", "mine.checked.tag"].includes(key));
    expect(keys.length).toBe(39);
    for (const key of keys) {
      expect(lt[key], key).toBeTruthy();
      expect(lt[key], key).not.toBe(en[key]);
    }
  });
});
