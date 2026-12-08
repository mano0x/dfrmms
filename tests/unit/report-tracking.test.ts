import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import type { Actor } from "../../lib/access";
import { describeEntry, type HistoryLine } from "../../lib/history-words";
import { en, message, type MessageKey } from "../../lib/messages/en";
import { lt } from "../../lib/messages/lt";
import {
  MESSAGE_MAX_LENGTH, MESSAGE_READERS, MESSAGE_WINDOW_MS, awaitsAnswerFrom, canReadMessages, messageInputSchema, messageLimitFor, messageLimitProblem, messageView, messageWindowStart,
  sideOf, writeProblem, writerOf, type StoredMessage,
} from "../../lib/report-messages";
import { messageNotifications, notificationsForChanges, type ReportParties } from "../../lib/report-notifications";
import { STEP_COUNT, STEP_KEYS, reportSteps, stepNumber } from "../../lib/report-steps";
import { SETTINGS } from "../../lib/settings";
import {
  VISIT_MAX_DAYS, clockParts, clockToUtc, planEnds, planObstacle, planProblem, timeFault, timeProblem, visitState, visitTimeSchema,
} from "../../lib/visit-time";

/**
 * Phase 4 of the upgrade, Step B: "My reports" (docs/report-tracking.md).
 * Requirements FR-REP-09 to FR-REP-16: the steps of a report, the planned
 * time of the visit, the messages with the dormitory office, and the words
 * of the pages in both languages.
 */
/** A file of the project as text, with the line endings of every computer read as one. */
const read = (path: string): string => readFileSync(path, "utf8").replace(/\r\n/g, "\n");
const page = read("app/student/screen.tsx");
const minePart = page.slice(page.indexOf("{/* History */}"));
const stepsRow = read("components/ReportSteps.tsx");
const messagesBox = read("components/ReportMessages.tsx");
const repairBox = read("components/RepairAnswer.tsx");
const visitBox = read("components/VisitCode.tsx");
const timelineFile = read("components/Timeline.tsx");
const timeline = timelineFile.slice(0, timelineFile.indexOf("export function TargetBadge"));
const panel = read("components/QueueReport.tsx");
const queue = read("app/admin/screen.tsx");
const server = read("lib/server/reports.ts");
const messageServer = read("lib/server/report-messages.ts");
const messageRoute = read("app/api/reports/[id]/messages/route.ts");
const reportRoute = read("app/api/reports/[id]/route.ts");
const setup = read("scripts/appwrite-setup.mjs");
const listIn = (name: string): string[] => JSON.parse(setup.match(new RegExp(`const ${name} = (\\[[^\\]]*\\]);`))![1]);
const between = (text: string, from: string, to: string) => text.slice(text.indexOf(from), text.indexOf(to, text.indexOf(from)));

const student: Actor = { id: "s1", name: "Asta Student", role: "student" };
const otherStudent: Actor = { id: "s2", name: "Other Student", role: "student" };
const admin: Actor = { id: "a1", name: "Ona Admin", role: "admin" };
const technician: Actor = { id: "t1", name: "Tomas Technician", role: "technician" };
const warden: Actor = { id: "w1", name: "Vida Warden", role: "warden" };
const states = (status: string, trace: Record<string, string | null> = {}) => reportSteps({ status, ...trace }).map((step) => step.state);

/* ------------------------------------------------------------------ */

describe("the steps of a report", () => {
  it("FR-REP-09: five steps in the order of the statuses, and exactly one is the present one", () => {
    expect(STEP_KEYS).toEqual(["sent", "assigned", "started", "repaired", "closed"]);
    expect(STEP_COUNT).toBe(5);
    for (const status of ["open", "assigned", "in-progress", "resolved", "closed", "something-new"]) {
      expect(states(status).filter((state) => state === "now"), status).toHaveLength(1);
      expect(reportSteps({ status }).map((step) => step.key)).toEqual([...STEP_KEYS]);
    }
  });
  it("FR-REP-09: the steps before the present one are done, the ones after it are still to come", () => {
    expect(states("open")).toEqual(["now", "todo", "todo", "todo", "todo"]);
    expect(states("assigned")).toEqual(["done", "now", "todo", "todo", "todo"]);
    expect(states("in-progress")).toEqual(["done", "done", "now", "todo", "todo"]);
    expect(states("resolved")).toEqual(["done", "done", "done", "now", "todo"]);
  });
  it("FR-REP-09: a report sent back as not fixed stands at \"technician assigned\" again, whatever happened before", () => {
    expect(states("assigned", { assignedToId: "t1", workStartedAt: "2026-12-01T08:00:00.000Z", resolvedAt: "2026-12-01T09:00:00.000Z" })).toEqual(["done", "now", "todo", "todo", "todo"]);
  });
  it("FR-REP-09: a closed report shows an earlier step as done only when the report carries its trace", () => {
    // Repaired and confirmed: every step happened.
    expect(states("closed", { assignedToId: "t1", workStartedAt: "2026-12-01T08:00:00.000Z", resolvedAt: "2026-12-01T09:00:00.000Z", confirmedAt: "2026-12-01T10:00:00.000Z" })).toEqual(["done", "done", "done", "done", "now"]);
    // Closed by the office before anybody was assigned: nothing in between happened.
    expect(states("closed")).toEqual(["done", "skipped", "skipped", "skipped", "now"]);
    // A technician was named, and the report was closed before work started.
    expect(states("closed", { assignedTo: "Tomas" })).toEqual(["done", "done", "skipped", "skipped", "now"]);
    // Work started, and the report was closed before it was marked as repaired.
    expect(states("closed", { workStartedAt: "2026-12-01T08:00:00.000Z" })).toEqual(["done", "done", "done", "skipped", "now"]);
    // Marked as repaired: work must have started and somebody must have been assigned, also where an older report did not store that.
    expect(states("closed", { resolvedAt: "2026-12-01T09:00:00.000Z" })).toEqual(["done", "done", "done", "done", "now"]);
  });
  it("FR-REP-09: the number of the present step is 1 to 5, and a status nobody knows counts as the first", () => {
    expect(["open", "assigned", "in-progress", "resolved", "closed"].map(stepNumber)).toEqual([1, 2, 3, 4, 5]);
    expect(stepNumber("something-new")).toBe(1);
    expect(states("something-new")).toEqual(["now", "todo", "todo", "todo", "todo"]);
  });
  it("FR-REP-09: the row marks the present step for the eye and for a screen reader, without colour", () => {
    expect(stepsRow).toContain("<ol aria-label={t(\"steps.label\")}");
    expect(stepsRow).toContain("aria-current={step.state === \"now\" ? \"step\" : undefined}");
    expect(stepsRow).toContain("<span className=\"sr-only\">, {t(`steps.state.${step.state}` as MessageKey)}</span>");
    expect(stepsRow).not.toMatch(/(red|orange|amber|yellow|green|blue)-\d/);
    for (const key of STEP_KEYS) expect(en[`steps.${key}` as MessageKey], key).toBeTruthy();
    for (const state of ["done", "now", "todo", "skipped"]) expect(en[`steps.state.${state}` as MessageKey], state).toBeTruthy();
    // On the page: the full row on one report, the short line on every card of the list.
    expect(minePart).toContain("<ReportSteps report={selectedReport} />");
    expect(minePart).toContain("<StepsLine report={r} />");
  });
});

/* ------------------------------------------------------------------ */

describe("the planned time of the visit", () => {
  const planned = { status: "assigned", assignedToId: "t1", assignedTo: "Tomas", visitAt: "2026-12-02T12:30:00.000Z" };
  const now = new Date("2026-12-01T10:00:00.000Z");

  it("FR-REP-10: the student's page says \"planned\" while the time is to come, \"passed\" when it is over, and nothing when no plan applies", () => {
    expect(visitState(planned, now)).toBe("planned");
    expect(visitState(planned, new Date("2026-12-02T12:30:00.000Z"))).toBe("passed");
    expect(visitState(planned, new Date("2026-12-03T08:00:00.000Z"))).toBe("passed");
    expect(visitState({ ...planned, visitAt: null }, now)).toBe("none");
    expect(visitState({ ...planned, status: "in-progress" }, now)).toBe("planned");
    // A time left on a report whose repair is finished, or that has no technician, is not shown as a plan.
    for (const status of ["open", "resolved", "closed"]) expect(visitState({ ...planned, status }, now), status).toBe("none");
    expect(visitState({ ...planned, assignedToId: null, assignedTo: null }, now)).toBe("none");
    expect(visitState({ ...planned, visitAt: "not a date" }, now)).toBe("none");
  });
  it("FR-REP-10: one report shows the technician's name and the planned visit, in the reader's language and on the dormitory's clock", () => {
    // A closed report that never had a technician shows a dash: "not assigned yet" would promise something.
    expect(minePart).toContain("<Detail label={t(\"mine.technician\")}>{selectedReport.assignedTo || (selectedReport.status === \"closed\" ? \"—\" : t(\"mine.technician.none\"))}</Detail>");
    expect(minePart).toContain("{visit === \"planned\" && <span className=\"font-semibold\">{momentLabel(selectedReport.visitAt, dates)}</span>}");
    expect(minePart).toContain("{visit === \"passed\" && t(\"mine.visit.passed\", { date: momentLabel(selectedReport.visitAt, dates) })}");
    expect(minePart).toContain("{visit === \"none\" && t(\"mine.visit.none\")}");
    // The list says it too, on the card of the report.
    expect(minePart).toContain("t(\"mine.visit.planned\", { date: momentLabel(r.visitAt, dates) })");
    // momentLabel writes every time in Europe/Vilnius.
    expect(read("lib/queue-words.ts")).toContain("timeZone: \"Europe/Vilnius\", day: \"numeric\", month: \"short\", hour: \"2-digit\", minute: \"2-digit\"");
  });

  it("FR-REP-11: a day and a time typed on the dormitory's clock become the right moment in UTC, in winter and in summer", () => {
    expect(clockToUtc("2026-12-02", "14:30")?.toISOString()).toBe("2026-12-02T12:30:00.000Z");
    expect(clockToUtc("2026-07-01", "09:00")?.toISOString()).toBe("2026-07-01T06:00:00.000Z");
    expect(clockToUtc("2026-12-31", "23:59")?.toISOString()).toBe("2026-12-31T21:59:00.000Z");
    // Just after midnight in Vilnius is still the day before in UTC.
    expect(clockToUtc("2026-12-02", "00:15")?.toISOString()).toBe("2026-12-01T22:15:00.000Z");
  });
  it("FR-REP-11: the way back gives the same day and time", () => {
    expect(clockParts(new Date("2026-12-02T12:30:00.000Z"))).toEqual({ date: "2026-12-02", time: "14:30" });
    expect(clockParts(new Date("2026-07-01T06:00:00.000Z"))).toEqual({ date: "2026-07-01", time: "09:00" });
    for (const [date, time] of [["2026-12-02", "14:30"], ["2027-03-27", "23:45"], ["2027-03-28", "04:00"], ["2026-10-25", "12:00"], ["2026-02-28", "00:00"]]) {
      expect(clockParts(clockToUtc(date, time)!), `${date} ${time}`).toEqual({ date, time });
    }
  });
  it("FR-REP-11: a day that does not exist, and the hour skipped when the clocks go forward, are refused", () => {
    expect(clockToUtc("2026-02-31", "10:00")).toBeNull();
    expect(clockToUtc("2026-13-01", "10:00")).toBeNull();
    // On 28 March 2027 the clock in Vilnius jumps from 03:00 to 04:00.
    expect(clockToUtc("2027-03-28", "03:30")).toBeNull();
    expect(clockToUtc("2027-03-28", "02:59")?.toISOString()).toBe("2027-03-28T00:59:00.000Z");
    // On 25 October 2026 the hour from 03:00 to 04:00 comes twice; one of the two moments is taken.
    expect(clockParts(clockToUtc("2026-10-25", "03:30")!)).toEqual({ date: "2026-10-25", time: "03:30" });
  });
  it("FR-REP-11: only a day as YYYY-MM-DD and a time as HH:MM are accepted", () => {
    expect(visitTimeSchema.safeParse({ date: "2026-12-02", time: "14:30" }).success).toBe(true);
    expect(visitTimeSchema.safeParse({ date: "2026-12-02", time: "00:00" }).success).toBe(true);
    for (const bad of [{ date: "2026-12-2", time: "14:30" }, { date: "02.12.2026", time: "14:30" }, { date: "2026-12-02", time: "24:00" }, { date: "2026-12-02", time: "14:60" }, { date: "2026-12-02", time: "2pm" }, { date: "2026-12-02" }, { time: "14:30" }, { date: 20261202, time: 1430 }, {}]) {
      expect(visitTimeSchema.safeParse(bad).success, JSON.stringify(bad)).toBe(false);
    }
  });
  // Changed on purpose in Phase 5, Step B: the technician the report is assigned to plans their own visit (FR-TEC-05).
  it("FR-REP-11: an administrator or the technician of the report plans a visit, and only while a technician is named and the repair is not finished", () => {
    expect(planProblem(admin, planned)).toBeNull();
    expect(planProblem(admin, { ...planned, status: "in-progress" })).toBeNull();
    expect(planProblem(technician, planned)).toBeNull();
    const otherTechnician: Actor = { id: "t2", name: "Rasa Technician", role: "technician" };
    for (const other of [student, otherStudent, otherTechnician, warden]) expect(planProblem(other, planned), other.id).toBe("Only the dormitory office or the technician of this report can set a visit time.");
    expect(planObstacle({ status: "open", assignedToId: null, assignedTo: null })).toBe("technician");
    expect(planProblem(admin, { status: "open" })).toContain("Assign a technician first");
    for (const status of ["resolved", "closed"]) {
      expect(planObstacle({ ...planned, status }), status).toBe("finished");
      expect(planProblem(admin, { ...planned, status }), status).toContain("while the repair is not finished");
    }
    // A report from before account IDs were stored has only the technician's name: that is enough.
    expect(planObstacle({ status: "assigned", assignedTo: "Tomas", assignedToId: null })).toBeNull();
  });
  it("FR-REP-11: the time must be still to come and within the days of the settings file", () => {
    const day = 24 * 60 * 60 * 1000;
    expect(VISIT_MAX_DAYS).toBe(SETTINGS.visitPlanMaxDays);
    expect(timeFault(null, now)).toBe("missing");
    expect(timeFault(new Date(now.getTime() - 60000), now)).toBe("past");
    expect(timeFault(new Date(now.getTime()), now)).toBe("past");
    expect(timeFault(new Date(now.getTime() + 60000), now)).toBeNull();
    expect(timeFault(new Date(now.getTime() + VISIT_MAX_DAYS * day), now)).toBeNull();
    expect(timeFault(new Date(now.getTime() + VISIT_MAX_DAYS * day + 60000), now)).toBe("far");
    expect(timeProblem(new Date(now.getTime() + 60000), now)).toBeNull();
    expect(timeProblem(null, now)).toBe("That day or time does not exist. Choose another one.");
    expect(timeProblem(new Date(now.getTime() - 1), now)).toBe("Choose a time that is still to come.");
    expect(timeProblem(new Date(now.getTime() + 400 * day), now)).toBe(`Choose a time within the next ${SETTINGS.visitPlanMaxDays} days.`);
  });
  it("FR-REP-11: a plan ends when the status or the technician changes, and only then", () => {
    expect(planEnds(planned, { status: "assigned", assignedToId: "t1" })).toBe(false);
    expect(planEnds(planned, { status: "in-progress", assignedToId: "t1" })).toBe(true);
    expect(planEnds(planned, { status: "resolved", assignedToId: "t1" })).toBe(true);
    expect(planEnds(planned, { status: "assigned", assignedToId: "t2" })).toBe(true);
    expect(planEnds(planned, { status: "open", assignedToId: null })).toBe(true);
    // Without a plan there is nothing to end: nothing is written to the report.
    expect(planEnds({ ...planned, visitAt: null }, { status: "resolved", assignedToId: null })).toBe(false);
  });
  it("FR-REP-11: the server checks who asks before it reads the time, and removes a plan in the same write as the change that ends it", () => {
    const plan = between(server, "export async function planVisit", "export async function saveNote");
    expect(plan.indexOf("planProblem(actor, report)")).toBeGreaterThan(-1);
    expect(plan.indexOf("planProblem(actor, report)")).toBeLessThan(plan.indexOf("visitTimeSchema.safeParse(body)"));
    expect(plan).toContain("const at = clockToUtc(parsed.data.date, parsed.data.time);");
    expect(plan).toContain("[{ type: \"visit-planned\", from: report.visitAt, to: visitAt }]");
    expect(plan).toContain("[{ type: \"visit-planned\", from: report.visitAt, to: null }]");
    const change = between(server, "export async function change(", "/* ------------------------------------------------------------------ */\n/* Reading");
    expect(change).toContain("...(!(\"visitAt\" in changes) && planEnds(report, next) ? { visitAt: null } : {}),");
    expect(reportRoute).toContain("case \"visit-time\":\n        return ok({ report: await forDisplay(caller, await planVisit(caller, id, body)) });");
  });
  it("FR-REP-11: the database gets the time as a date column and the history a line of its own", () => {
    expect(between(setup, "id: \"fault_reports\"", "indexes:")).toContain("date(\"visitAt\"),");
    expect(listIn("LOG_TYPES")).toContain("visit-planned");
  });
  it("FR-REP-11: the student and the technician are told the time on the dormitory's clock; the administrator who set it is not", () => {
    const parties: ReportParties = { title: "Ceiling light flickers", studentId: "s1", dormitory: "Dormitory A", roomNumber: "204", assignedToId: "t1" };
    const to = (list: { userId: string; message: { title: string; body: string; link: string; type: string } }[], userId: string) => list.find((o) => o.userId === userId)?.message;
    const set = notificationsForChanges([{ type: "visit-planned", from: null, to: "2026-12-02T12:30:00.000Z" }], parties, parties, "a1");
    expect(set.map((o) => o.userId).sort()).toEqual(["s1", "t1"]);
    expect(to(set, "s1")).toEqual({ type: "fault-visit-time", title: "A visit time was set for your report", body: '"Ceiling light flickers": 2 Dec, 14:30.', link: "/student" });
    expect(to(set, "t1")).toMatchObject({ title: "A visit time was set for a report assigned to you", body: '"Ceiling light flickers" in Dormitory A, room 204: 2 Dec, 14:30.', link: "/technician" });
    const moved = notificationsForChanges([{ type: "visit-planned", from: "2026-12-02T12:30:00.000Z", to: "2026-12-03T08:00:00.000Z" }], parties, parties, "a1");
    expect(to(moved, "s1")).toMatchObject({ title: "The visit for your report was moved", body: '"Ceiling light flickers": 3 Dec, 10:00.' });
    const removed = notificationsForChanges([{ type: "visit-planned", from: "2026-12-02T12:30:00.000Z", to: null }], parties, parties, "a1");
    expect(to(removed, "s1")).toMatchObject({ title: "The planned visit for your report was cancelled" });
    expect(to(removed, "t1")).toMatchObject({ title: "The planned visit for a report assigned to you was cancelled" });
  });
  it("FR-REP-11: in the panel the administrator types a day and a time, sees what is wrong with them, and is asked before anything is sent", () => {
    expect(panel).toContain("type=\"date\" value={visitDay} min={clockParts(now).date}");
    expect(panel).toContain("type=\"time\" value={visitTime}");
    for (const id of ["visit-day", "visit-time"]) expect(panel, id).toContain(`<label htmlFor={\`\${titleId}-${id}\`}`);
    expect(panel).toContain("{visitFault && <p role=\"alert\"");
    expect(panel).toContain("disabled={busy || !typedVisit || !!visitFault || sameVisit}");
    expect(panel).toContain("{obstacle ? (");
    expect(panel).toContain("{confirmation(\"visit\")}");
    for (const fault of ["missing", "past", "far"]) expect(en[`queue.visit.wrong.${fault}` as MessageKey], fault).toBeTruthy();
  });
});

/* ------------------------------------------------------------------ */

describe("messages about a report", () => {
  const report = { studentId: "s1", status: "assigned" };
  const stored = (over: Partial<StoredMessage> = {}): StoredMessage => ({ id: "m1", authorId: "s1", authorRole: "student", text: "When does the technician come?", createdAt: "2026-12-01T10:00:00.000Z", ...over });

  it("FR-REP-12: the student who sent the report, administrators and the technician of the report read the messages, and nobody else", () => {
    expect(canReadMessages(student, report)).toBe(true);
    expect(canReadMessages(admin, report)).toBe(true);
    expect(canReadMessages(otherStudent, report)).toBe(false);
    expect(canReadMessages(warden, report)).toBe(false);
    // Changed on purpose in Phase 5, Step B: the technician the report is assigned to reads them (FR-TEC-06). No other technician does.
    expect(canReadMessages(technician, { ...report, assignedToId: "t1" })).toBe(true);
    expect(canReadMessages(technician, { ...report, assignedToId: "t2" })).toBe(false);
    expect(canReadMessages(technician, report)).toBe(false);
  });
  it("FR-REP-12: the same two write, while the report is not closed", () => {
    for (const status of ["open", "assigned", "in-progress", "resolved"]) {
      expect(writeProblem(student, { studentId: "s1", status }), status).toBeNull();
      expect(writeProblem(admin, { studentId: "s1", status }), status).toBeNull();
    }
    expect(writeProblem(student, { studentId: "s1", status: "closed" })).toContain("This report is closed");
    expect(writeProblem(admin, { studentId: "s1", status: "closed" })).toContain("This report is closed");
    for (const other of [otherStudent, technician, warden]) expect(writeProblem(other, report), other.role).toBe("You do not have permission to do this.");
  });
  it("FR-REP-12: the route lets in a student, an administrator, a warden or a technician, and the server asks the rule again for the report", () => {
    // Changed on purpose in Phase 5: the warden of the report's dormitory joined in Step A, the technician of the report in Step B.
    // The route lets the role in; which report that person may read is asked again below (canReadMessages).
    expect(messageRoute.match(/requireCaller\(request, \["student", "admin", "warden", "technician"\]\)/g)).toHaveLength(2);
    expect(messageRoute.match(/requireCaller\(/g)).toHaveLength(2);
    const list = between(messageServer, "export async function listMessages", "export async function sendMessage");
    expect(list.indexOf("await getReportFor(actor, reportId)")).toBeLessThan(list.indexOf("canReadMessages(actor, report)"));
    expect(list.indexOf("canReadMessages(actor, report)")).toBeLessThan(list.indexOf("listRows"));
    const send = messageServer.slice(messageServer.indexOf("export async function sendMessage"));
    expect(send.indexOf("writeProblem(actor, report)")).toBeLessThan(send.indexOf("messageInputSchema.safeParse(body)"));
    // Who writes comes from the session: the body gives the text and nothing else.
    expect(send).toContain("authorId: actor.id, authorRole: actor.role, text: parsed.data.text");
    expect(send).not.toMatch(/body\.(authorId|authorRole|studentId|role)/);
  });

  it("FR-REP-13: a message is 1 to the allowed number of characters after trimming, and nothing but text", () => {
    expect(MESSAGE_MAX_LENGTH).toBe(SETTINGS.messageMaxLength);
    expect(messageInputSchema.parse({ text: "  Thank you.  " })).toEqual({ text: "Thank you." });
    expect(messageInputSchema.safeParse({ text: "a".repeat(MESSAGE_MAX_LENGTH) }).success).toBe(true);
    expect(messageInputSchema.safeParse({ text: "a".repeat(MESSAGE_MAX_LENGTH + 1) }).success).toBe(false);
    for (const bad of [{ text: "" }, { text: "   \n " }, { text: 5 }, { text: null }, {}, null, "text"]) expect(messageInputSchema.safeParse(bad).success, JSON.stringify(bad)).toBe(false);
    // The column in the database holds what the settings allow.
    expect(between(setup, "id: \"report_messages\"", "indexes:")).toContain("text(\"text\", 1000, true),");
    expect(SETTINGS.messageMaxLength).toBeLessThanOrEqual(1000);
  });
  it("FR-REP-13: each person has an hourly limit from the settings file", () => {
    expect(messageLimitFor("student")).toBe(SETTINGS.messagesPerHour);
    expect(messageLimitFor("admin")).toBe(SETTINGS.staffMessagesPerHour);
    for (const n of [SETTINGS.messagesPerHour, SETTINGS.staffMessagesPerHour]) expect(Number.isInteger(n) && n > 0).toBe(true);
    expect(messageLimitProblem(SETTINGS.messagesPerHour - 1, "student")).toBeNull();
    expect(messageLimitProblem(SETTINGS.messagesPerHour, "student")).toBe(`You can send at most ${SETTINGS.messagesPerHour} messages in one hour. Please try again later.`);
    expect(messageLimitProblem(SETTINGS.staffMessagesPerHour - 1, "admin")).toBeNull();
    expect(messageLimitProblem(SETTINGS.staffMessagesPerHour, "admin")).toContain(String(SETTINGS.staffMessagesPerHour));
    const now = new Date("2026-12-01T10:00:00.000Z");
    expect(MESSAGE_WINDOW_MS).toBe(60 * 60 * 1000);
    expect(messageWindowStart(now)).toBe("2026-12-01T09:00:00.000Z");
  });
  it("FR-REP-13: the server counts and writes under a lock, records a refusal, and writes the message, its trace and the notification together", () => {
    const send = messageServer.slice(messageServer.indexOf("export async function sendMessage"));
    expect(send).toContain("return oneAtATime(\"report-message\", actor.id, async () => {");
    expect(send).toContain("Query.equal(\"authorId\", actor.id), Query.greaterThan(\"createdAt\", messageWindowStart())");
    expect(send).toContain("type: \"rate-limited\", outcome: \"refused\"");
    expect(send).toContain("throw new HttpError(429, over);");
    const together = between(send, "await inTransaction(async (transactionId) => {", "return messageView(");
    expect(together).toContain("tablesDB.createRow({");
    // Changed on purpose on 2026-12-08 (Group C, item 8): the same write also takes the mark "asked again" away when the
    // office writes, because a message of the office is its answer (FR-REP-28). The two fields of before are still written.
    expect(together).toContain("data: { lastMessageAt: now, lastMessageFrom: sideOf(actor.role), ...answered }");
    expect(together).toContain("await notify(transactionId, m.userId, m.message, now);");
  });
  it("FR-REP-13: a message is never changed or removed: no code updates or deletes a row of the table, and the route has no PATCH and no DELETE", () => {
    expect(messageServer).not.toMatch(/(updateRow|deleteRow|upsertRow)\(\{\s*\.\.\.messageTable/);
    expect(messageServer.match(/\.\.\.messageTable/g)).toHaveLength(3); // one read of the report's messages, one count for the limit, one new row
    expect(messageRoute).toMatch(/export async function GET/);
    expect(messageRoute).toMatch(/export async function POST/);
    expect(messageRoute).not.toMatch(/export async function (PATCH|PUT|DELETE)/);
    // Nothing else in the application writes to the table.
    for (const file of ["lib/server/reports.ts", "lib/server/visits.ts", "lib/server/jobs.ts", "lib/server/students.ts"]) expect(readFileSync(file, "utf8"), file).not.toContain("TABLES.reportMessages");
    expect(messagesBox).toContain("t(\"messages.rule\", { max: MESSAGE_MAX_LENGTH })");
  });

  it("FR-REP-25: the page names who reads the messages, and the list is the server's rule", () => {
    // One person of each kind the page names, for a report of Dormitory A that is assigned to Tomas: each of them reads.
    const discussed = { studentId: "s1", status: "assigned", dormitoryId: "dorm-a", assignedToId: "t1" };
    const wardenA: Actor = { ...warden, dormitoryId: "dorm-a" };
    const readers: Record<(typeof MESSAGE_READERS)[number], Actor> = { student, office: admin, warden: wardenA, technician };
    expect([...MESSAGE_READERS]).toEqual(["student", "office", "warden", "technician"]);
    for (const who of MESSAGE_READERS) expect(canReadMessages(readers[who], discussed), who).toBe(true);
    // Nobody else: another student, the warden of another dormitory, a warden without a dormitory, another technician, a cleaner.
    const cleaner: Actor = { id: "c1", name: "Rasa Cleaner", role: "cleaner" };
    const outsiders: Actor[] = [otherStudent, { ...warden, dormitoryId: "dorm-b" }, warden, { ...technician, id: "t2", name: "Rokas Technician" }, cleaner];
    for (const outsider of outsiders) expect(canReadMessages(outsider, discussed), `${outsider.role} ${outsider.id}`).toBe(false);
    // Without a technician on the report no technician reads, as the page says with "when there is one".
    expect(canReadMessages(technician, { ...discussed, assignedToId: null })).toBe(false);
    expect(en["messages.who.technician"]).toContain("when there is one");
    // The page builds its sentence from the same list, under the box and on a closed report, and says "you" to the student.
    expect(messagesBox).toContain("const readers = MESSAGE_READERS.map((who) => t(reader === \"student\" && who === \"student\" ? \"messages.who.you\" : `messages.who.${who}`));");
    expect(messagesBox.split("{t(\"messages.who.list\", { a: readers[0], b: readers[1], c: readers[2], d: readers[3] })}")).toHaveLength(3);
    expect(messagesBox).toContain("aria-describedby={`${fieldId}-rule ${fieldId}-readers`}");
    expect(message("messages.who.list", { a: en["messages.who.you"], b: en["messages.who.office"], c: en["messages.who.warden"], d: en["messages.who.technician"] }))
      .toBe("you, the dormitory office, the warden of this dormitory and the technician assigned to this report (when there is one). Nobody else.");
    for (const who of MESSAGE_READERS) {
      expect(en[`messages.who.${who}`], who).toBeTruthy();
      expect(lt[`messages.who.${who}`], who).not.toBe(en[`messages.who.${who}`]);
    }
    // All four pages with messages use this one box, so each of them shows the note.
    for (const file of ["app/student/screen.tsx", "app/technician/screen.tsx", "app/warden/reports/screen.tsx", "components/QueueReport.tsx"]) expect(read(file), file).toContain("<ReportMessages");
  });
  it("FR-REP-26: every message says the role of its writer, and never an account", () => {
    const names = (id: string) => ({ s1: "Asta Student", a1: "Ona Admin", w1: "Vida Warden", t1: "Tomas Technician" })[id] ?? null;
    expect(writerOf("student")).toBe("student");
    expect(writerOf("admin")).toBe("office");
    expect(writerOf("warden")).toBe("warden");
    expect(writerOf("technician")).toBe("technician");
    // A role this file does not know is never shown as the student.
    for (const role of ["cleaner", "", null, undefined, "something-new"]) expect(writerOf(role), String(role)).toBe("office");
    // The student reads the role of each writer. The only name is the technician's, as before.
    const fromWarden = messageView(stored({ id: "m3", authorId: "w1", authorRole: "warden", text: "I looked at it today." }), student, names);
    expect(fromWarden).toEqual({ id: "m3", text: "I looked at it today.", at: "2026-12-01T10:00:00.000Z", side: "office", writer: "warden", mine: false, author: null });
    expect(messageView(stored({ authorId: "a1", authorRole: "admin" }), student, names)).toMatchObject({ writer: "office", author: null });
    expect(messageView(stored({ authorId: "t1", authorRole: "technician" }), student, names)).toMatchObject({ writer: "technician", author: "Tomas Technician" });
    // Staff read the role and the name.
    expect(messageView(stored(), admin, names)).toMatchObject({ writer: "student", author: "Asta Student" });
    expect(messageView(stored({ authorId: "w1", authorRole: "warden" }), admin, names)).toMatchObject({ writer: "warden", author: "Vida Warden" });
    // No view holds an account ID, whoever wrote and whoever reads.
    for (const viewer of [student, admin, warden, technician]) {
      for (const [authorId, authorRole] of [["s1", "student"], ["a1", "admin"], ["w1", "warden"], ["t1", "technician"]] as const) {
        const view = messageView(stored({ id: "m9", authorId, authorRole }), viewer, names);
        expect(Object.values(view), `${viewer.role} reads ${authorRole}`).not.toContain(authorId);
      }
    }
    // The words of the four roles exist in both languages; students read "Dormitory office" for an administrator (FR-UX-24).
    expect(en["messages.role.office"]).toBe("Dormitory office");
    for (const writer of ["student", "office", "warden", "technician"] as const) expect(lt[`messages.role.${writer}`], writer).toBeTruthy();
    // The server takes the role from the account of the caller, never from the request (unchanged).
    expect(messageServer).toContain("authorId: actor.id, authorRole: actor.role, text: parsed.data.text");
  });

  it("FR-REP-14: what is sent to a page holds no account ID, and says whether the reader wrote the message", () => {
    const names = (id: string) => ({ s1: "Asta Student", a1: "Ona Admin", a2: "Jonas Admin" })[id] ?? null;
    const mine = messageView(stored(), student, names);
    // Changed on purpose on 2026-12-07 (FR-REP-26): the view also carries the role of the writer, which is no account.
    expect(Object.keys(mine).sort()).toEqual(["at", "author", "id", "mine", "side", "text", "writer"]);
    expect(JSON.stringify(mine)).not.toContain("s1");
    expect(mine).toEqual({ id: "m1", text: "When does the technician come?", at: "2026-12-01T10:00:00.000Z", side: "student", writer: "student", mine: true, author: null });
    const fromOffice = messageView(stored({ id: "m2", authorId: "a1", authorRole: "admin", text: "Tomorrow at ten." }), student, names);
    expect(fromOffice).toMatchObject({ side: "office", mine: false, author: null });
    expect(JSON.stringify(fromOffice)).not.toContain("a1");
  });
  it("FR-REP-14: a student never gets the name of the administrator who wrote; an administrator gets the names", () => {
    const names = (id: string) => ({ s1: "Asta Student", a1: "Ona Admin", a2: "Jonas Admin" })[id] ?? null;
    const office = stored({ authorId: "a2", authorRole: "admin" });
    expect(messageView(office, student, names).author).toBeNull();
    expect(JSON.stringify(messageView(office, student, names))).not.toContain("Jonas");
    expect(messageView(office, admin, names)).toMatchObject({ author: "Jonas Admin", mine: false, side: "office" });
    expect(messageView(stored(), admin, names)).toMatchObject({ author: "Asta Student", mine: false, side: "student" });
    expect(messageView(stored({ authorId: "a1", authorRole: "admin" }), admin, names)).toMatchObject({ mine: true, side: "office" });
    // An account that no longer has a name gives no name, and never its ID.
    expect(messageView(stored({ authorId: "gone" }), admin, names).author).toBeNull();
    expect(sideOf("student")).toBe("student");
    for (const role of ["admin", "technician", "warden", null, undefined]) expect(sideOf(role), String(role)).toBe("office");
    // The page writes "You" or the role itself. Changed on purpose on 2026-12-07 (FR-REP-26): the role is always written, and the name after it when the server gave one.
    expect(messagesBox).toContain("if (m.mine) return t(\"messages.you\");");
    expect(messagesBox).toContain("const role = t(`messages.role.${m.writer}`);");
    expect(messagesBox).toContain("return m.author ? `${role}: ${m.author}` : role;");
    // The server looks names up for staff. Changed on purpose in Phase 5, Step B: for a student it looks them up only when a
    // technician wrote, and the rule above (messageView) still gives the student no name but that technician's.
    expect(messageServer).toContain("const names = actor.role !== \"student\" || stored.some((m) => m.authorRole === \"technician\") ? await currentNames() : null;");
  });
  it("FR-REP-14: a student's message is announced to every administrator and to the report's technician, a staff message to the student, and never to the writer", () => {
    const parties: ReportParties = { title: "Ceiling light flickers", studentId: "s1", dormitory: "Dormitory A", roomNumber: "204", assignedToId: "t1" };
    const fromStudent = messageNotifications(parties, student, ["a1", "a2"]);
    expect(fromStudent.map((o) => o.userId).sort()).toEqual(["a1", "a2", "t1"]);
    expect(fromStudent[0].message).toEqual({ type: "fault-message", title: "A student wrote about a report", body: 'Dormitory A, room 204: "Ceiling light flickers". Open the report to read the message.', link: "/admin" });
    const fromOffice = messageNotifications(parties, admin, ["a1", "a2"]);
    expect(fromOffice.map((o) => o.userId)).toEqual(["s1"]);
    expect(fromOffice[0].message).toEqual({ type: "fault-message", title: "The dormitory office wrote to you", body: 'About "Ceiling light flickers". Open the report to read the message.', link: "/student" });
    // Changed on purpose in Phase 5, Step B: the technician of the report is told about the student's message (FR-TEC-06).
    expect(fromStudent.find((o) => o.userId === "t1")?.message).toEqual({ type: "fault-message", title: "A student wrote about a report assigned to you", body: 'Dormitory A, room 204: "Ceiling light flickers". Open the job to read the message.', link: "/technician" });
    // An administrator's answer goes to the student only. A report without a technician tells no technician.
    expect(fromOffice.some((o) => o.userId === "t1")).toBe(false);
    expect(messageNotifications({ ...parties, assignedToId: null }, student, ["a1"]).map((o) => o.userId)).toEqual(["a1"]);
    // The technician's own message goes to the student, says who wrote, and is not announced to the technician.
    const fromTechnician = messageNotifications(parties, technician, []);
    expect(fromTechnician.map((o) => o.userId)).toEqual(["s1"]);
    expect(fromTechnician[0].message).toEqual({ type: "fault-message", title: "The technician wrote to you", body: 'About "Ceiling light flickers". Open the report to read the message.', link: "/student" });
  });
  it("FR-REP-14: the text of a message is never in a notification: the rule does not even receive it", () => {
    expect(messageNotifications.length).toBeLessThanOrEqual(3);
    expect(messageServer).toContain("const outgoing = messageNotifications(report, actor, fromStudent ? await administratorIds() : [], fromStudent ? await wardenIdsOf(report.dormitoryId) : []);");
    const rule = read("lib/report-notifications.ts");
    expect(between(rule, "export function messageNotifications", "\n}\n")).not.toMatch(/\.text\b/);
    // A long title is cut, as in every other notification.
    const long = messageNotifications({ title: "x".repeat(200), studentId: "s1", dormitory: "Dormitory A", roomNumber: "204", assignedToId: null }, admin);
    expect(long[0].message.body.length).toBeLessThan(140);
  });

  it("FR-REP-16: a list can show that a message waits for an answer, and stops showing it when the report is closed", () => {
    const base = { status: "assigned", lastMessageAt: "2026-12-01T10:00:00.000Z" };
    expect(awaitsAnswerFrom({ ...base, lastMessageFrom: "student" }, "office")).toBe(true);
    expect(awaitsAnswerFrom({ ...base, lastMessageFrom: "office" }, "office")).toBe(false);
    expect(awaitsAnswerFrom({ ...base, lastMessageFrom: "office" }, "student")).toBe(true);
    expect(awaitsAnswerFrom({ ...base, lastMessageFrom: "student" }, "student")).toBe(false);
    expect(awaitsAnswerFrom({ ...base, lastMessageFrom: "student", status: "closed" }, "office")).toBe(false);
    expect(awaitsAnswerFrom({ status: "assigned" }, "office")).toBe(false);
    expect(awaitsAnswerFrom({ status: "assigned", lastMessageAt: null, lastMessageFrom: null }, "student")).toBe(false);
  });
  it("FR-REP-16: the reports queue marks a report whose student got no answer, on the card and in the table; the student's list marks a message from the office", () => {
    expect(queue.match(/\{awaitsAnswerFrom\(r, "office"\) && \(/g)).toHaveLength(2);
    expect(queue.match(/\{t\("queue\.unanswered"\)\}/g)).toHaveLength(2);
    expect(minePart).toContain("const fromOffice = awaitsAnswerFrom(r, \"student\");");
    expect(minePart).toContain("{t(\"mine.message.office\")}");
  });
  it("FR-REP-16: the trace of the last message is sent only to those who may read the messages", () => {
    expect(server).toContain("...(canReadMessages(viewer, report) ? {} : { lastMessageAt: null, lastMessageFrom: null }),");
    expect(between(setup, "id: \"fault_reports\"", "indexes:")).toContain("date(\"lastMessageAt\"),\n      choice(\"lastMessageFrom\", MESSAGE_SIDES),");
    expect(listIn("MESSAGE_SIDES")).toEqual(["student", "office"]);
  });
  it("FR-REP-12: the administrator's panel asks before a message is sent; the student's page sends it with one button", () => {
    expect(panel).toContain("reader=\"office\"");
    expect(between(panel, "<ReportMessages", "/>")).toContain("confirm");
    expect(between(minePart, "<ReportMessages", "/>")).not.toContain("confirm");
    expect(messagesBox).toContain("if (confirm) setAsking(true);\n            else send();");
    expect(messagesBox).toContain("<div role=\"alertdialog\"");
    expect(messagesBox).toContain("<label htmlFor={fieldId}");
    expect(messagesBox).toContain("maxLength={MESSAGE_MAX_LENGTH}");
  });
});

/* ------------------------------------------------------------------ */

describe("the history of a report in words", () => {
  const line = (over: Partial<HistoryLine>): HistoryLine => ({ type: "status", from: null, to: null, note: null, actorRole: "admin", ...over });
  const now = new Date("2026-12-01T10:00:00.000Z");

  it("FR-REP-15: every kind of history line the database accepts has words of its own", () => {
    for (const type of listIn("LOG_TYPES")) {
      const said = describeEntry(line({ type, from: "open", to: "assigned" }), "student", en, "en-GB", now).text;
      expect(said.length, type).toBeGreaterThan(0);
      if (type !== "note") expect(said, type).not.toBe(en["history.note"]);
    }
  });
  it("FR-REP-15: a student reads the plain status words, staff the short ones", () => {
    const entry = line({ type: "status", from: "open", to: "assigned" });
    expect(describeEntry(entry, "student", en).text).toBe('Status changed from "Waiting for a technician" to "Technician assigned"');
    expect(describeEntry(entry, "admin", en).text).toBe('Status changed from "Open" to "Assigned"');
    expect(describeEntry(entry, "student", lt).text).toBe(`Būsena pakeista iš „${lt["status.resident.open"]}“ į „${lt["status.resident.assigned"]}“`);
  });
  it("FR-REP-15: the planned visit is said with its time on the dormitory's clock: set, moved, removed", () => {
    expect(describeEntry(line({ type: "visit-planned", to: "2026-12-02T12:30:00.000Z" }), "student", en, "en-GB", now).text).toBe("Visit planned for 2 Dec, 14:30");
    expect(describeEntry(line({ type: "visit-planned", from: "2026-12-02T12:30:00.000Z", to: "2026-12-03T08:00:00.000Z" }), "student", en, "en-GB", now).text).toBe("Visit moved from 2 Dec, 14:30 to 3 Dec, 10:00");
    expect(describeEntry(line({ type: "visit-planned", from: "2026-12-02T12:30:00.000Z", to: null }), "student", en, "en-GB", now).text).toBe("Planned visit removed");
    expect(describeEntry(line({ type: "visit-planned", to: "2026-12-02T12:30:00.000Z" }), "student", lt, "lt-LT", now).text).toContain("14:30");
  });
  it("FR-REP-15: what a person typed is shown as typed; the closing by the system is told apart from the student's confirmation", () => {
    expect(describeEntry(line({ type: "not-fixed", note: "The tap still drips." }), "student", en)).toEqual({ text: "Resident says it is not fixed", detail: "Reason: The tap still drips." });
    expect(describeEntry(line({ type: "priority", from: "low", to: "high", note: "Water on the floor" }), "admin", en)).toEqual({ text: "Priority changed from Low to High", detail: "Reason: Water on the floor" });
    expect(describeEntry(line({ type: "note", note: "Replaced the washer." }), "student", en)).toEqual({ text: "Resolution note added", detail: "Replaced the washer." });
    expect(describeEntry(line({ type: "confirmed", actorRole: "student" }), "student", en).text).toBe("Repair confirmed by the resident; report closed");
    expect(describeEntry(line({ type: "confirmed", actorRole: null, note: "Closed automatically: no answer within 7 days." }), "student", en).text).toBe("Closed automatically, because no answer came in time");
    expect(describeEntry(line({ type: "assignment", to: "Tomas" }), "admin", en).text).toBe("Assigned to Tomas");
    expect(describeEntry(line({ type: "assignment", from: "Tomas", to: null }), "admin", en).text).toBe("Unassigned from Tomas");
    expect(describeEntry(line({ type: "assignment" }), "admin", en).text).toBe("Unassigned");
  });
});

/* ------------------------------------------------------------------ */

describe("the words of \"My reports\"", () => {
  it("FR-REP-15: no English is written into \"My reports\", one report, the messages, the steps, the answer, the visit box or the history", () => {
    for (const [name, text] of [["my reports", minePart], ["steps", stepsRow], ["messages", messagesBox], ["repair answer", repairBox], ["visit box", visitBox], ["history", timeline]] as const) {
      expect(text, name).not.toMatch(/(label|placeholder|title|aria-label|alt)="[A-Za-z]/);
      expect(text, name).not.toMatch(/>\s*[A-Z][a-z]+ [a-z]+[^<{]*</);
    }
    // Each of them takes its words from the language the reader chose.
    for (const [name, text] of [["my reports", page], ["steps", stepsRow], ["messages", messagesBox], ["repair answer", repairBox], ["visit box", visitBox], ["history", timeline]] as const) {
      expect(text, name).toContain("useWords()");
    }
    // The page no longer asks for a text in English only.
    expect(page).not.toMatch(/\bmessage\(/);
  });
  it("FR-REP-15: dates on these pages are written on the dormitory's clock, not the browser's", () => {
    for (const [name, text] of [["my reports", page], ["messages", messagesBox], ["repair answer", repairBox], ["visit box", visitBox], ["history", timeline]] as const) {
      expect(text, name).not.toMatch(/toLocale(Date|Time)?String\(/);
      expect(text, name).not.toMatch(/formatDate(Time)?\(/);
    }
  });
  it("FR-REP-15: the edit form checks with the rule of the new-report form and speaks the reader's language", () => {
    expect(page).toContain("const problem = reportFormProblem({ ...editForm, photo: editPhoto }, !!bedLetter);\n    if (problem) { setEditError(t(problem)); return; }");
    expect(page).toContain("await editReport(selectedReport.id, { ...reportRequest(editForm), ...(newPhotoId ? { photoFileId: newPhotoId } : {}) });");
    for (const id of ["edit-title", "edit-category", "edit-description"]) expect(minePart, id).toContain(`htmlFor="${id}"`);
  });
  it("NFR-04: the filter buttons of \"My reports\" are at least 44 px tall and say which one is on without colour", () => {
    expect(minePart).toContain("\"inline-flex min-h-11 items-center gap-1.5 rounded-full border px-3.5 text-sm transition");
    expect(minePart).toContain("aria-pressed={on}");
    expect(minePart).toContain("on ? \"border-2 border-ink bg-surface font-semibold text-ink\"");
    for (const text of [minePart, stepsRow, messagesBox]) expect(text).not.toMatch(/(red|orange|amber|yellow|green|blue)-\d/);
  });
  it("FR-REP-15: every new text has a Lithuanian draft that is not the English text", () => {
    const groups = ["steps.", "mine.", "messages.", "queue.visit", "queue.confirm.visit", "queue.unanswered", "history.", "repair.", "visit."];
    const keys = (Object.keys(en) as MessageKey[]).filter((key) => groups.some((group) => key.startsWith(group)));
    expect(keys.length).toBeGreaterThan(150);
    for (const key of keys) {
      expect(lt[key], key).toBeTruthy();
      if (en[key].length > 12) expect(lt[key], key).not.toBe(en[key]);
    }
  });
});
