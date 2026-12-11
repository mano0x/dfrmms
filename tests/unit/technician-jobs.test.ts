import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { canSetStatus, canViewReport, canWriteNote, type Actor } from "../../lib/access";
import { JOB_VIEWS, jobCounts, jobIsOverdue, jobViewFilter, nextStep } from "../../lib/jobs";
import { STATUS_VALUES, TARGET_HOURS } from "../../lib/maintenance";
import { en, type MessageKey } from "../../lib/messages/en";
import { lt } from "../../lib/messages/lt";
import { URGENCY_ORDER, filterProblem, reportFilterSchema } from "../../lib/report-list";
import { canReadMessages, messageLimitFor, messageView, sideOf, writeProblem, type StoredMessage } from "../../lib/report-messages";
import { messageNotifications, notificationsForChanges, type ReportParties } from "../../lib/report-notifications";
import { mayOpen, tabsFor } from "../../lib/roles";
import { SETTINGS } from "../../lib/settings";
import { planObstacle, planProblem } from "../../lib/visit-time";

/**
 * Phase 5 of the upgrade, Step B, first part: the technician's page "My
 * jobs" (docs/technician-jobs.md). Requirements FR-TEC-01 to FR-TEC-07.
 * Decision D74: a technician sees only the reports assigned to them.
 */
/** A file of the project as text, with the line endings of every computer read as one. */
const read = (path: string): string => readFileSync(path, "utf8").replace(/\r\n/g, "\n");
const between = (text: string, from: string, to: string) => text.slice(text.indexOf(from), text.indexOf(to, text.indexOf(from)));
const server = read("lib/server/reports.ts");
const messageServer = read("lib/server/report-messages.ts");
const messageRoute = read("app/api/reports/[id]/messages/route.ts");
const reportRoute = read("app/api/reports/[id]/route.ts");
const screen = read("app/technician/screen.tsx");
const pageFile = read("app/technician/page.tsx");
const visitStart = read("components/VisitStart.tsx");
const visitPlan = read("components/VisitPlan.tsx");
const rules = read("lib/jobs.ts");

const tomas: Actor = { id: "t1", name: "Tomas Technician", role: "technician" };
const rasa: Actor = { id: "t2", name: "Rasa Technician", role: "technician" };
const admin: Actor = { id: "a1", name: "Ona Admin", role: "admin" };
const student: Actor = { id: "s1", name: "Asta Student", role: "student" };
const job = (over: Record<string, unknown> = {}) => ({ studentId: "s1", status: "assigned", assignedTo: "Tomas Technician" as string | null, assignedToId: "t1" as string | null, ...over });

/* ------------------------------------------------------------------ */

describe("which reports a technician sees", () => {
  it("FR-TEC-01: a technician sees the reports assigned to them, whatever their status, and no other report", () => {
    for (const status of STATUS_VALUES) {
      expect(canViewReport(tomas, job({ status })), status).toBe(true);
      expect(canViewReport(rasa, job({ status })), status).toBe(false);
    }
    // A report nobody is assigned to is seen by no technician.
    expect(canViewReport(tomas, job({ status: "open", assignedTo: null, assignedToId: null }))).toBe(false);
    // A report from before account IDs were stored is matched by the technician's name, and only then.
    expect(canViewReport(tomas, job({ assignedToId: null }))).toBe(true);
    expect(canViewReport(rasa, job({ assignedToId: null }))).toBe(false);
    // The same name does not open a report that is stored for another account.
    expect(canViewReport({ ...rasa, name: "Tomas Technician" }, job())).toBe(false);
  });
  it("FR-TEC-01: the list and every count are limited to the technician's own jobs in the database itself", () => {
    const scope = between(server, "const scopeOf = (actor: Actor): string[] => {", "\n};\n");
    expect(scope).toContain("if (actor.role === \"technician\") return [assignedTo(actor)];");
    expect(server).toContain("Query.or([Query.equal(\"assignedToId\", actor.id), Query.and([Query.isNull(\"assignedToId\"), Query.equal(\"assignedTo\", actor.name)])]);");
    const summary = between(server, "export async function summarise", "export type ReportPage");
    expect(summary).toContain("const scope = scopeOf(actor);");
    // Every count in it starts from the scope.
    for (const line of summary.split("\n").filter((l) => /\bcount\(\[/.test(l) && !l.includes("mine"))) expect(line, line).toContain("...scope");
    const list = between(server, "export async function listReports", "async function withBestTimes");
    expect(list).toContain("const base = [...scopeOf(actor), ...filterQueries(actor, parsed.data, now)];");
    // And the rule is asked again for every row.
    expect(list).toContain("rows.map(toReport).filter((r) => canViewReport(actor, r))");
  });
  it("FR-TEC-01: one report, its history, its photo and its messages are \"not found\" for a technician it is not assigned to", () => {
    const one = between(server, "export async function getReportFor", "\n}\n");
    expect(one).toContain("if (!canViewReport(actor, report)) throw new HttpError(404, \"Report not found.\");");
    expect(between(server, "export async function listHistory", "\n}\n")).toContain("await getReportFor(actor, reportId);");
    expect(between(server, "export async function reportForPhoto", "\n}\n")).toContain("if (!report || !canViewReport(actor, report)) throw new HttpError(404, \"Photo not found.\");");
    const thread = between(messageServer, "export async function listMessages", "export async function sendMessage");
    expect(thread.indexOf("await getReportFor(actor, reportId)")).toBeGreaterThan(-1);
    // Every change of a report starts from the same reading.
    for (const fn of ["planVisit", "saveNote", "setStatus"]) expect(between(server, `export async function ${fn}`, "\n}\n"), fn).toContain("await getReportFor(actor, ");
  });
  it("FR-TEC-01: nobody but a technician opens the page, and the server decides before the page is produced", () => {
    expect(mayOpen("technician", "/technician")).toBe(true);
    for (const other of ["student", "admin", "warden", null] as const) expect(mayOpen(other, "/technician"), String(other)).toBe(false);
    expect(pageFile).toContain("if ((await requirePage(\"/technician\")).unavailable) return <SessionTrouble />;");
    expect(tabsFor("technician").flatMap((group) => group.tabs).map((tab) => [tab.href, en[tab.label], lt[tab.label]])[0]).toEqual(["/technician", "My jobs", "Mano darbai"]);
    // The page asks for a view and names nobody: the server knows whose jobs to list.
    expect(screen).toContain("useReportList(!!user && role === \"technician\", jobViewFilter(view))");
    expect(screen).not.toMatch(/assigned:\s*"|technicianId|assignedToId/);
    // The tab "All reports" of the earlier page is gone.
    expect(screen).not.toMatch(/<Tabs|list\.summary\.total|All reports/);
  });
});

/* ------------------------------------------------------------------ */

describe("the counts and the views of \"My jobs\"", () => {
  it("FR-TEC-02: the counts are the server's counts of the technician's own jobs, in four groups and a total", () => {
    expect(jobCounts({ total: 9, open: 1, assigned: 3, inProgress: 2, resolved: 1, overdue: 2 })).toEqual({ total: 9, waiting: 4, inProgress: 2, resolved: 1, overdue: 2 });
    // Closed jobs are in the total and in no group: 9 = 4 + 2 + 1 + 2 closed.
    for (const nothing of [null, undefined]) expect(jobCounts(nothing)).toEqual({ total: 0, waiting: 0, inProgress: 0, resolved: 0, overdue: 0 });
    expect(screen).toContain("const counts = jobCounts(list.summary.mine);");
    // The page counts nothing itself.
    expect(screen).not.toMatch(/\.filter\(\(?\w+\)? => \w+\.status/);
    expect(rules).not.toMatch(/from "(react|next|node-appwrite)/);
    const mine = between(server, "export async function summarise", "export type ReportPage");
    expect(mine).toContain("const mine = actor.role === \"technician\" ? [assignedTo(actor)] : null;");
  });
  it("FR-TEC-02: two views, the jobs that are not closed first, and both are filters the server accepts from a technician", () => {
    expect(JOB_VIEWS).toEqual(["active", "all"]);
    // The jobs that are not closed are asked for most urgent first (FR-UX-14); the server reads them one priority after the other.
    expect(jobViewFilter("active")).toEqual({ active: "1", sort: "urgent" });
    expect(jobViewFilter("all")).toEqual({});
    expect(URGENCY_ORDER).toEqual(["critical", "high", "medium", "low"]);
    expect(between(server, "async function rowsByUrgency", "\n}\n")).toContain("queries: [...base, Query.equal(\"priority\", priority), Query.orderAsc(\"createdAt\")");
    for (const view of JOB_VIEWS) {
      const parsed = reportFilterSchema.safeParse(jobViewFilter(view));
      expect(parsed.success, view).toBe(true);
      if (parsed.success) expect(filterProblem(tomas, parsed.data), view).toBeNull();
      expect(en[`jobs.view.${view}` as MessageKey], view).toBeTruthy();
      expect(en[`jobs.empty.${view}.title` as MessageKey], view).toBeTruthy();
      expect(en[`jobs.empty.${view}.body` as MessageKey], view).toBeTruthy();
    }
    expect(screen).toContain("useState<JobView>(\"active\")");
  });
  it("FR-TEC-02: a job is marked as overdue by the same rule as everywhere else", () => {
    const now = new Date("2026-12-01T12:00:00.000Z");
    const hoursAgo = (hours: number) => new Date(now.getTime() - hours * 60 * 60 * 1000).toISOString();
    expect(jobIsOverdue({ createdAt: hoursAgo(TARGET_HOURS.critical + 1), priority: "critical", status: "assigned" }, now)).toBe(true);
    expect(jobIsOverdue({ createdAt: hoursAgo(TARGET_HOURS.critical - 1), priority: "critical", status: "assigned" }, now)).toBe(false);
    expect(jobIsOverdue({ createdAt: hoursAgo(TARGET_HOURS.low + 1), priority: "low", status: "in-progress" }, now)).toBe(true);
    // A job that is repaired or closed is not overdue, however old; a date that cannot be read is not overdue.
    for (const status of ["resolved", "closed"]) expect(jobIsOverdue({ createdAt: hoursAgo(9999), priority: "critical", status }, now), status).toBe(false);
    expect(jobIsOverdue({ createdAt: "not a date", priority: "critical", status: "assigned" }, now)).toBe(false);
  });
});

/* ------------------------------------------------------------------ */

describe("what a job shows", () => {
  it("FR-TEC-03: an opened job shows the place, the student, the urgency, the description, the photo, entry when out, the best time and the planned visit", () => {
    for (const piece of [
      "placeLine(messages, selected)", "selected.studentName", "word(\"category\", selected.category)",
      "t(\"job.urgency.value\", { priority: word(\"priority\", selected.priority), choice: word(\"classification\", selected.urgency) })",
      "selected.description", "photoUrl(selected.photoFileId)", "selected.entryAllowed ? t(\"queue.yes\") : t(\"queue.no\")",
      "selected.bestVisitTime || t(\"job.bestTime.none\")", "<VisitPlan key={selected.id} report={selected}", "<Timeline reportId={selected.id}",
    ]) expect(screen, piece).toContain(piece);
    // A card says the planned time, or that it has passed.
    expect(screen).toContain("{visit === \"planned\" &&");
    expect(screen).toContain("{visit === \"passed\" &&");
  });
  it("FR-TEC-03: the student's best time for a visit is sent only to the technician of the job, read from the student's own profile", () => {
    expect(between(server, "const toReport = (row: any): ReportDTO => ({", "\n});\n")).toContain("bestVisitTime: null,");
    const best = between(server, "async function withBestTimes", "\n}\n");
    expect(best).toContain("if (viewer.role !== \"technician\" || reports.length === 0) return reports;");
    expect(best).toContain("tableId: TABLES.users");
    // Since the second part of Step B the same look-up also says whether "Call student" is offered (tests/unit/technician-parts.test.ts).
    expect(best).toContain("if (!wish || !canViewReport(viewer, r)) return r;");
    // Changed on purpose on 2026-12-11 (docs/partly-plan.md, items 4 and 7): the ticks for visits, the home address and the further emergency contacts.
    expect(best).toContain("return { ...r, bestVisitTime: wish.best, visitSlots: wish.slots, canCall: canCallStudent(viewer, r, wish.call) };");
    // If the profiles cannot be read the jobs are still shown, without the time, and nothing personal is logged.
    expect(best).toContain("return reports;\n  }");
    expect(best).toContain("(err as { type?: string })?.type ?? \"connection failure\");");
    expect(best).not.toMatch(/console\.error\([^)]*\b(ids|rows|reports)\b/);
    // Both ways a report leaves the server go through it.
    expect(server.match(/await withBestTimes\(/g)).toHaveLength(2);
  });
  it("FR-TEC-03: a technician gets the student's name and place, and not the student's account ID", () => {
    const shaped = between(server, "const forViewer = (viewer: Actor, report: ReportDTO): ReportDTO => ({", "});");
    expect(shaped).toContain("...(viewer.role === \"technician\" ? { studentId: \"\" } : {}),");
    // The best time is looked up before the ID is taken away.
    const display = between(server, "export async function forDisplay", "\n}\n");
    expect(display.indexOf("withBestTimes(viewer, [report])")).toBeLessThan(display.indexOf("forViewer(viewer"));
    // The page reads no account ID and no e-mail address of the student. (The only e-mail on it is the technician's own, shown as their name in the header when no name is stored.)
    expect(screen).not.toMatch(/studentId|selected\.\w*[eE]mail|\br\.\w*[eE]mail/);
  });
});

/* ------------------------------------------------------------------ */

describe("what a technician does with a job", () => {
  it("FR-TEC-04: the next step follows the status: the visit, then \"Mark as done\", then \"Take back\"; a closed job offers nothing", () => {
    expect(nextStep(job({ status: "assigned" }))).toBe("visit");
    expect(nextStep(job({ status: "in-progress" }))).toBe("done");
    expect(nextStep(job({ status: "resolved" }))).toBe("take-back");
    expect(nextStep(job({ status: "closed" }))).toBeNull();
    expect(nextStep(job({ status: "open" }))).toBeNull();
    // Without a technician there is nobody to visit or to take the job back.
    for (const status of ["assigned", "resolved"]) expect(nextStep({ status, assignedTo: null, assignedToId: null }), status).toBeNull();
    // A report with only the technician's name counts as assigned.
    expect(nextStep({ status: "assigned", assignedTo: "Tomas Technician", assignedToId: null })).toBe("visit");
  });
  it("FR-TEC-04: the buttons mirror the server's rule, which holds only for the technician of the job", () => {
    expect(canSetStatus(tomas, job({ status: "in-progress" }), "resolved")).toBe(true);
    expect(canSetStatus(tomas, job({ status: "resolved" }), "assigned")).toBe(true);
    expect(canSetStatus(rasa, job({ status: "in-progress" }), "resolved")).toBe(false);
    // Work never starts with a status change, and a technician closes nothing.
    for (const from of STATUS_VALUES) {
      expect(canSetStatus(tomas, job({ status: from }), "in-progress"), from).toBe(false);
      expect(canSetStatus(tomas, job({ status: from }), "closed"), from).toBe(false);
    }
    expect(canWriteNote(tomas, job({ status: "in-progress" }))).toBe(true);
    expect(canWriteNote(tomas, job({ status: "closed" }))).toBe(false);
    expect(canWriteNote(rasa, job({ status: "in-progress" }))).toBe(false);
  });
  it("FR-TEC-04: work starts with the student's 6-digit code as before, and there is no plain \"start\" button for a room (D52)", () => {
    expect(screen).toContain("{step === \"visit\" && (");
    expect(screen).toContain("<VisitStart key={selected.id} report={selected} busy={busy} run={run} />");
    // The page itself starts nothing: starting is only in the visit box, behind the code or a way the report allows.
    expect(screen).not.toMatch(/startWithoutCode|verifyVisit|"in-progress"/);
    expect(visitStart).toContain("pattern=\"[0-9]{6}\"");
    expect(visitStart).toContain("if (doors.shared) {");
    expect(visitStart).toContain("{doors.absence ? (");
    expect(visitStart).toContain("{doors.emergency && (");
    expect(visitStart.match(/startWithoutCode\(report\.id, "(\w+)"\)/g)).toEqual(["startWithoutCode(report.id, \"shared\")", "startWithoutCode(report.id, \"absence\")", "startWithoutCode(report.id, \"emergency\")"]);
  });
  it("FR-TEC-04: \"Mark as done\" and \"Take back\" first ask, and nothing is sent before \"yes\"", () => {
    expect(screen.match(/changeStatus\(/g)).toHaveLength(2);
    expect(screen).toContain("apply: () => changeStatus(id, \"resolved\") });");
    expect(screen).toContain("apply: () => changeStatus(id, \"assigned\") });");
    expect(screen).toContain("role=\"alertdialog\"");
    expect(screen).toContain("onClick={() => run(pending.apply)}");
    expect(screen.match(/run\(pending\.apply\)/g)).toHaveLength(1);
    expect(screen).toContain("{step === \"done\" && (");
    expect(screen).toContain("{step === \"take-back\" && (");
    // A closed job offers no note field and no button.
    expect(screen).toContain("{selected.status === \"closed\" ? (");
    // The note is as long as the server takes it.
    expect(screen).toContain("disabled={busy || note.trim().length < NOTE_MIN}");
    expect(screen).toContain("const NOTE_MIN = 3;");
    expect(read("lib/maintenance.ts")).toContain(".min(3, \"The note must be at least 3 characters.\")");
  });
});

/* ------------------------------------------------------------------ */

describe("the visit time and the messages of a technician's own jobs", () => {
  it("FR-TEC-05: a technician sets, moves and removes the visit time of their own job, and of no other", () => {
    for (const status of ["assigned", "in-progress"]) {
      expect(planProblem(tomas, job({ status })), status).toBeNull();
      expect(planProblem(rasa, job({ status })), status).toBe("Only the dormitory office or the technician of this report can set a visit time.");
    }
    // The same limits as for the office: not once the repair is finished.
    for (const status of ["resolved", "closed"]) expect(planProblem(tomas, job({ status })), status).toContain("while the repair is not finished");
    expect(planProblem(tomas, { status: "assigned", assignedTo: "Tomas Technician", assignedToId: null })).toBeNull();
    expect(planProblem(admin, job())).toBeNull();
    expect(planProblem(student, job())).not.toBeNull();
    // The server reads the report as this caller may see it, then asks the rule, then looks at the time.
    const plan = between(server, "export async function planVisit", "\n}\n");
    expect(plan.indexOf("await getReportFor(actor, reportId)")).toBeLessThan(plan.indexOf("planProblem(actor, report)"));
    expect(plan.indexOf("planProblem(actor, report)")).toBeLessThan(plan.indexOf("visitTimeSchema.safeParse(body)"));
    expect(reportRoute.slice(reportRoute.indexOf("export async function PATCH"))).toContain("requireCaller(request, [\"student\", \"technician\", \"admin\"])");
  });
  it("FR-TEC-05: the student is told about the technician's plan, and the technician who made it is not told", () => {
    const parties: ReportParties = { title: "Tap drips", studentId: "s1", dormitory: "Dormitory A", roomNumber: "204", assignedToId: "t1" };
    const set = notificationsForChanges([{ type: "visit-planned", from: null, to: "2026-12-02T12:30:00.000Z" }], parties, parties, "t1");
    expect(set.map((o) => o.userId)).toEqual(["s1"]);
    expect(set[0].message.title).toBe("A visit time was set for your report");
    const removed = notificationsForChanges([{ type: "visit-planned", from: "2026-12-02T12:30:00.000Z", to: null }], parties, parties, "t1");
    expect(removed.map((o) => o.userId)).toEqual(["s1"]);
  });
  it("FR-TEC-05: the page offers the time only while a plan makes sense, and each change first asks", () => {
    expect(screen).toContain("{planObstacle(selected) === null && (");
    expect(planObstacle(job({ status: "assigned" }))).toBeNull();
    expect(planObstacle(job({ status: "resolved" }))).toBe("finished");
    expect(visitPlan).toContain("apply: () => planVisit(id, d, tm) });");
    expect(visitPlan).toContain("apply: () => removeVisitPlan(id) });");
    expect(visitPlan).toContain("role=\"alertdialog\"");
    expect(visitPlan.match(/planVisit\(|removeVisitPlan\(/g)).toHaveLength(2);
    // The button is off for a time that is missing, wrong, or the one already planned.
    expect(visitPlan).toContain("disabled={busy || !typed || !!fault || same}");
    for (const field of ["plan-day", "plan-time"]) expect(visitPlan, field).toContain(`<label htmlFor={\`\${idPrefix}-${field}\`}`);
  });

  it("FR-TEC-06: a technician reads and writes the messages of their own job while it is not closed, and of no other job", () => {
    for (const status of ["assigned", "in-progress", "resolved"]) {
      expect(canReadMessages(tomas, job({ status })), status).toBe(true);
      expect(writeProblem(tomas, job({ status })), status).toBeNull();
      expect(canReadMessages(rasa, job({ status })), status).toBe(false);
      expect(writeProblem(rasa, job({ status })), status).toBe("You do not have permission to do this.");
    }
    expect(canReadMessages(tomas, job({ status: "closed" }))).toBe(true);
    expect(writeProblem(tomas, job({ status: "closed" }))).toContain("This report is closed");
    expect(canReadMessages(tomas, { studentId: "s1", status: "open" })).toBe(false);
    expect(messageLimitFor("technician")).toBe(SETTINGS.staffMessagesPerHour);
    expect(messageRoute.match(/requireCaller\(request, \["student", "admin", "warden", "technician"\]\)/g)).toHaveLength(2);
    // Who writes comes from the session, as for everybody.
    expect(messageServer).toContain("authorId: actor.id, authorRole: actor.role, text: parsed.data.text");
  });
  it("FR-TEC-06: the student is told \"The technician wrote to you\", and the technician is told when the student writes", () => {
    const parties: ReportParties = { title: "Tap drips", studentId: "s1", dormitory: "Dormitory A", roomNumber: "204", assignedToId: "t1" };
    const fromTechnician = messageNotifications(parties, tomas, ["a1"], ["w1"]);
    expect(fromTechnician).toEqual([{ userId: "s1", message: { type: "fault-message", title: "The technician wrote to you", body: 'About "Tap drips". Open the report to read the message.', link: "/student" } }]);
    const fromStudent = messageNotifications(parties, student, ["a1"], ["w1"]);
    expect(fromStudent.map((o) => o.userId)).toEqual(["a1", "w1", "t1"]);
    expect(fromStudent[2].message.link).toBe("/technician");
    // The text of the message is in no notification.
    for (const out of [...fromTechnician, ...fromStudent]) expect(JSON.stringify(out)).not.toContain("drips badly");
  });
  it("FR-TEC-06: the student reads the technician's name on a technician's message, and no name on the office's", () => {
    const stored = (over: Partial<StoredMessage>): StoredMessage => ({ id: "m1", authorId: "t1", authorRole: "technician", text: "I come at 14:00.", createdAt: "2026-12-01T10:00:00.000Z", ...over });
    const nameOf = (id: string) => ({ t1: "Tomas Technician", a1: "Ona Admin", s1: "Asta Student" })[id] ?? null;
    expect(messageView(stored({}), student, nameOf)).toEqual({ id: "m1", text: "I come at 14:00.", at: "2026-12-01T10:00:00.000Z", side: "office", writer: "technician", mine: false, author: "Tomas Technician" });
    expect(messageView(stored({ authorId: "a1", authorRole: "admin" }), student, nameOf).author).toBeNull();
    expect(messageView(stored({ authorId: "s1", authorRole: "student" }), student, nameOf).author).toBeNull();
    // The technician reads names, as staff do, and their own message is theirs.
    expect(messageView(stored({}), tomas, nameOf)).toMatchObject({ mine: true, author: "Tomas Technician", side: "office" });
    expect(messageView(stored({ authorId: "s1", authorRole: "student" }), tomas, nameOf)).toMatchObject({ mine: false, author: "Asta Student", side: "student" });
    expect(sideOf("technician")).toBe("office");
    // For a student the server looks names up only when a technician wrote; if it cannot, the name comes from the report itself.
    expect(messageServer).toContain("const names = actor.role !== \"student\" || stored.some((m) => m.authorRole === \"technician\") ? await currentNames() : null;");
    expect(messageServer).toContain("accountId === report.assignedToId ? report.assignedTo : null");
    // Whatever the server looked up, the rule gives a student no name of the office or of another student.
    const everyName = () => "A Name";
    for (const authorRole of ["admin", "warden", "student"]) expect(messageView(stored({ authorId: "x1", authorRole }), student, everyName).author, authorRole).toBeNull();
    // On the technician's page a message is sent only after "yes".
    expect(between(screen, "<ReportMessages", "/>")).toContain("confirm");
    expect(between(screen, "<ReportMessages", "/>")).toContain("reader=\"office\"");
  });
});

/* ------------------------------------------------------------------ */

describe("the page on a phone and in both languages", () => {
  const files = { screen, visitStart, visitPlan };
  const keysIn = (text: string): string[] => [...text.matchAll(/\bt\("([a-zA-Z0-9.-]+)"/g)].map((m) => m[1]);

  it("FR-TEC-07: every word of the page and its two boxes comes from the language files, in English and in the Lithuanian draft", () => {
    for (const [name, text] of Object.entries(files)) {
      expect(text, name).toContain("useWords()");
      expect(text, name).not.toContain("@/lib/messages/en\";\nimport { message }");
      const keys = keysIn(text);
      expect(keys.length, name).toBeGreaterThan(5);
      for (const key of keys) {
        expect(en[key as MessageKey], `${name}: ${key}`).toBeTruthy();
        expect(lt[key as MessageKey], `${name}: ${key} (lt)`).toBeTruthy();
      }
    }
    // The words made for this page are not left in English in the draft.
    const own = (Object.keys(en) as MessageKey[]).filter((key) => key.startsWith("jobs.") || key.startsWith("job."));
    expect(own.length).toBeGreaterThanOrEqual(55);
    for (const key of own) expect(lt[key], key).not.toBe(en[key]);
    // No sentence is written in the page itself.
    expect(screen).not.toMatch(/>\s*[A-Z][a-z]+ [a-z]+[^<{]*</);
    expect(visitStart).not.toMatch(/>\s*[A-Z][a-z]+ [a-z]+[^<{]*</);
  });
  it("FR-TEC-07: every word made for the page is used, and the dates follow the reader's language", () => {
    // The page got two more boxes in the second part of Step B: parts, and "Call student" (tests/unit/technician-parts.test.ts).
    const all = [...Object.values(files), read("components/JobParts.tsx"), read("components/CallStudent.tsx")].join("\n");
    // The names of the views and of the empty lists are put together from the view ("jobs.view.active").
    const viaTemplate = (key: string) => /^jobs\.(view|empty)\./.test(key);
    const own = (Object.keys(en) as MessageKey[]).filter((key) => key.startsWith("jobs.") || key.startsWith("job."));
    for (const key of own) expect(all.includes(`"${key}"`) || viaTemplate(key), key).toBe(true);
    expect(all).toContain("t(`jobs.view.${value}` as MessageKey)");
    expect(all).toContain("t(`jobs.empty.${view}.title` as MessageKey)");
    expect(all).toContain("t(`jobs.empty.${view}.body` as MessageKey)");
    expect(screen).toContain("const dates = dateLocaleOf(locale);");
    expect(screen).toContain("momentLabel(selected.createdAt, dates)");
    expect(screen).not.toMatch(/toLocaleDateString|toLocaleString|formatDate/);
  });
  it("FR-TEC-07: buttons and fields are at least 44 px tall, every field has a visible label, and a job closes with Escape", () => {
    // Every button is a job card (a padded block) or uses the shared button styles, which are 44 px tall.
    const ui = read("components/ui.tsx");
    for (const style of ["primary", "secondary", "ghost"]) expect(between(ui, `  ${style}:`, "\",")).toContain("min-h-11");
    expect(ui).toContain("\"min-h-11 w-full rounded-lg border");
    const buttons = screen.split("<button").slice(1).map((rest) => rest.slice(0, rest.indexOf("</button>")));
    expect(buttons.length).toBeGreaterThanOrEqual(7);
    for (const button of buttons) expect(/btn\.(primary|secondary|ghost)/.test(button) || button.includes("w-full rounded-xl border bg-surface p-4"), button.slice(0, 120)).toBe(true);
    expect(screen).toContain("<label htmlFor=\"jobs-view\"");
    expect(screen).toContain("<label htmlFor=\"job-note\"");
    expect(screen).toContain("e.key === \"Escape\" && open(null)");
    expect(screen).toContain("role=\"dialog\"");
    expect(screen).toContain("aria-modal=\"true\"");
    // The counts fit two in a row on a phone.
    expect(screen).toContain("grid grid-cols-2 gap-2 sm:grid-cols-4");
  });
});
