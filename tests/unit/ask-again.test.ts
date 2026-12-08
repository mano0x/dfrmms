import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import type { Actor } from "../../lib/access";
import {
  ASKED_FIRST_SHOWN, ASK_AGAIN_HOURS, WAITING_STATUSES, askAgainEnds, askAgainProblem, askAgainState, comesFirst, promisedUntil, putsAskedFirst, type AskFacts,
} from "../../lib/ask-again";
import { describeEntry } from "../../lib/history-words";
import { TARGET_HOURS } from "../../lib/maintenance";
import { en, placeholdersOf, type MessageKey } from "../../lib/messages/en";
import { lt } from "../../lib/messages/lt";
import { askAgainNotifications, notificationsForChanges, type ReportParties } from "../../lib/report-notifications";
import { ROLES } from "../../lib/roles";
import { SETTINGS } from "../../lib/settings";

const read = (path: string) => readFileSync(path, "utf8").replace(/\r\n/g, "\n");
const HOUR = 60 * 60 * 1000;
const SENT = "2026-11-02T08:00:00.000Z";
const after = (hours: number) => new Date(new Date(SENT).getTime() + hours * HOUR);

const report = (over: Partial<AskFacts & { studentId: string }> = {}): AskFacts & { studentId: string } => ({
  status: "open", urgency: "normal", priority: "medium", createdAt: SENT, askedAgainAt: null, askAgainWaiting: false, studentId: "s1", ...over,
});
const student: Actor = { id: "s1", name: "Student One", role: "student" };

describe("\"Ask again\": when a report has waited longer than promised", () => {
  it("FR-REP-27: the promised time of a report nobody has taken is the reaction time of its urgency", () => {
    expect(promisedUntil(report({ urgency: "emergency" }))).toEqual(after(SETTINGS.responseHours.emergency));
    expect(promisedUntil(report({ urgency: "urgent" }))).toEqual(after(SETTINGS.responseHours.urgent));
    expect(promisedUntil(report({ urgency: "normal" }))).toEqual(after(SETTINGS.responseHours.normal));
    // An urgency the settings do not know is treated as the slowest one, never as "at once".
    expect(promisedUntil(report({ urgency: "something" }))).toEqual(after(SETTINGS.responseHours.normal));
  });
  it("FR-REP-27: once a technician has the report, the promised time is the repair time of its priority", () => {
    expect(promisedUntil(report({ status: "assigned", priority: "critical" }))).toEqual(after(TARGET_HOURS.critical));
    expect(promisedUntil(report({ status: "in-progress", priority: "high" }))).toEqual(after(TARGET_HOURS.high));
    expect(promisedUntil(report({ status: "in-progress", priority: "something" }))).toEqual(after(TARGET_HOURS.low));
  });
  it("FR-REP-27: a repaired or closed report, or one without a readable date, has no promised time", () => {
    expect(promisedUntil(report({ status: "resolved" }))).toBeNull();
    expect(promisedUntil(report({ status: "closed" }))).toBeNull();
    expect(promisedUntil(report({ createdAt: "not a date" }))).toBeNull();
    expect([...WAITING_STATUSES]).toEqual(["open", "assigned", "in-progress"]);
  });
  it("FR-REP-27: nothing is offered before the promised time has passed", () => {
    expect(askAgainState(report(), after(47)).state).toBe("none");
    expect(askAgainState(report(), after(48)).state).toBe("none");
    expect(askAgainState(report(), after(48.01))).toEqual({ state: "can", promised: after(48), next: null });
    expect(askAgainState(report({ status: "closed" }), after(500))).toEqual({ state: "none", promised: null, next: null });
  });
  it("FR-REP-27: after a press the student can ask once more only 24 hours later", () => {
    expect(ASK_AGAIN_HOURS).toBe(24);
    const asked = report({ askedAgainAt: after(50).toISOString(), askAgainWaiting: true });
    expect(askAgainState(asked, after(51))).toEqual({ state: "asked", promised: after(48), next: after(74) });
    expect(askAgainState(asked, after(73.9)).state).toBe("asked");
    expect(askAgainState(asked, after(74)).state).toBe("can");
    // A stored time that cannot be read does not lock the button for ever.
    expect(askAgainState(report({ askedAgainAt: "not a date" }), after(60)).state).toBe("can");
  });
  it("FR-REP-27: only the student who sent the report can ask again", () => {
    const late = after(60);
    expect(askAgainProblem(student, report(), late)).toBeNull();
    expect(askAgainProblem({ ...student, id: "s2" }, report(), late)).toEqual({ status: 403, message: "Only the student who sent the report can ask again." });
    for (const role of ROLES.filter((r) => r !== "student")) {
      expect(askAgainProblem({ id: "s1", name: "Somebody", role }, report(), late)?.status, role).toBe(403);
    }
  });
  it("FR-REP-27: asking again is refused when the report waits for nothing, too early, or twice in 24 hours", () => {
    expect(askAgainProblem(student, report({ status: "resolved" }), after(500))).toEqual({ status: 409, message: "This report does not wait for a repair any more." });
    expect(askAgainProblem(student, report({ status: "closed" }), after(500))?.status).toBe(409);
    expect(askAgainProblem(student, report(), after(10))).toEqual({ status: 409, message: "The promised time has not passed yet." });
    const asked = report({ askedAgainAt: after(50).toISOString(), askAgainWaiting: true });
    expect(askAgainProblem(student, asked, after(60))).toEqual({ status: 429, message: "You can ask again once in 24 hours for one report. Please try again later." });
    expect(askAgainProblem(student, asked, after(75))).toBeNull();
  });
  it("FR-REP-27: every administrator and the warden of the dormitory are told, once each; the student and the technician are not", () => {
    const parties: ReportParties = { title: "Ceiling light flickers", studentId: "s1", dormitory: "Dormitory A", roomNumber: "204", assignedToId: "t1" };
    const out = askAgainNotifications(parties, ["a1", "a2", "a1"], ["w1", "a2", "s1"]);
    expect(out.map((o) => o.userId)).toEqual(["a1", "a2", "w1"]);
    expect(out[0].message).toEqual({ type: "fault-ask-again", title: "A student asks again about a report", body: 'Dormitory A, room 204: "Ceiling light flickers". The promised time has passed.', link: "/admin" });
    expect(out[2].message.link).toBe("/warden/reports");
    // The message names the report and its place, never the student.
    for (const o of out) expect(`${o.message.title} ${o.message.body}`).not.toMatch(/s1|Student One/);
    // The entry of the history makes no second message of its own.
    expect(notificationsForChanges([{ type: "asked-again" }], parties, parties, "s1", ["a1"])).toEqual([]);
  });
  it("FR-REP-27: the press is written into the history of the report and said in both languages", () => {
    const entry = { type: "asked-again", from: null, to: null, note: null, actorRole: "student" };
    expect(describeEntry(entry, "student", en)).toEqual({ text: "The student asked again: the promised time had passed" });
    expect(describeEntry(entry, "admin", lt).text).toBe(lt["history.askedAgain"]);
    const server = read("lib/server/reports.ts");
    expect(server).toContain("return change(report, actor, { askedAgainAt: new Date().toISOString(), askAgainWaiting: true }, [{ type: \"asked-again\" }], [], async (transactionId, at) => {");
    expect(read("scripts/appwrite-setup.mjs")).toContain("\"asked-again\"");
  });
  it("FR-REP-27: the server checks the rule again under a lock, and logs a refused second press", () => {
    const server = read("lib/server/reports.ts");
    const fn = server.slice(server.indexOf("export async function askAgain("), server.indexOf("export async function saveNote("));
    expect(fn).toContain("return oneAtATime(\"ask-again\", reportId, async () => {");
    // The report is read again inside the lock, as this caller may see it: another person's report answers "not found".
    expect(fn.match(/await getReportFor\(actor, reportId\)/g)).toHaveLength(2);
    expect(fn.match(/askAgainProblem\(actor, /g)).toHaveLength(2);
    expect(fn).toContain("type: \"rate-limited\", outcome: \"refused\"");
    // The request carries nothing but the report: no body is read.
    expect(fn).not.toMatch(/body|safeParse/);
    expect(read("app/api/reports/[id]/route.ts")).toContain("case \"ask-again\":\n        return ok({ report: await forDisplay(caller, await askAgain(caller, id, request)) });");
  });
  it("FR-REP-27: the student sees the button only after the promised time, and it asks first", () => {
    const part = read("components/AskAgain.tsx");
    expect(part).toContain("if (state === \"none\" || !promised) return null;");
    expect(part).toContain("<div role=\"alertdialog\" aria-labelledby=\"ask-again-confirm\"");
    expect(part.indexOf("role=\"alertdialog\"")).toBeLessThan(part.indexOf("onClick={send}"));
    expect(part.match(/askAgain\(report\.id\)/g)).toHaveLength(1);
    expect(read("app/student/screen.tsx")).toContain("<AskAgain key={`ask-${selectedReport.id}`} report={selectedReport} onAsked={showChanged} />");
    expect(read("lib/reports.ts")).toContain("export const askAgain = (reportId: string) => patch(reportId, { action: \"ask-again\" });");
  });
});

describe("reports asked about again come first in the queue", () => {
  it("FR-REP-28: a report comes first only while it waits after \"Ask again\"", () => {
    expect(comesFirst({ status: "open", askAgainWaiting: true })).toBe(true);
    expect(comesFirst({ status: "assigned", askAgainWaiting: true })).toBe(true);
    expect(comesFirst({ status: "in-progress", askAgainWaiting: true })).toBe(true);
    expect(comesFirst({ status: "resolved", askAgainWaiting: true })).toBe(false);
    expect(comesFirst({ status: "closed", askAgainWaiting: true })).toBe(false);
    expect(comesFirst({ status: "open", askAgainWaiting: false })).toBe(false);
    expect(comesFirst({ status: "open", askAgainWaiting: null })).toBe(false);
    expect(comesFirst({ status: "open" })).toBe(false);
  });
  it("FR-REP-28: the administrator's and the warden's queues put such reports first; nobody else's list changes", () => {
    for (const role of ROLES) {
      expect(putsAskedFirst({ id: "u1", name: "Somebody", role }), role).toBe(role === "admin" || role === "warden");
    }
    expect(ASKED_FIRST_SHOWN).toBe(50);
  });
  it("FR-REP-28: an answer of the office takes the report from the front: a new status or another technician", () => {
    const waiting = { status: "open", assignedToId: null, askAgainWaiting: true };
    expect(askAgainEnds(waiting, { status: "assigned", assignedToId: "t1" })).toBe(true);
    expect(askAgainEnds(waiting, { status: "closed", assignedToId: null })).toBe(true);
    expect(askAgainEnds({ ...waiting, status: "assigned", assignedToId: "t1" }, { status: "assigned", assignedToId: "t2" })).toBe(true);
    // A change that is no answer (a note, a visit time, a priority) leaves it in front.
    expect(askAgainEnds(waiting, { status: "open", assignedToId: null })).toBe(false);
    // A report that was not asked about is not touched.
    expect(askAgainEnds({ ...waiting, askAgainWaiting: false }, { status: "assigned", assignedToId: "t1" })).toBe(false);
  });
  it("FR-REP-28: a message of the office is an answer too, and a student's message is not", () => {
    const messages = read("lib/server/report-messages.ts");
    expect(messages).toContain("const answered = !fromStudent && report.askAgainWaiting ? { askAgainWaiting: false } : {};");
    expect(messages).toContain("data: { lastMessageAt: now, lastMessageFrom: sideOf(actor.role), ...answered } });");
    // The ordinary change of a report clears the mark with the change itself, in the same transaction.
    expect(read("lib/server/reports.ts")).toContain("...(!(\"askAgainWaiting\" in changes) && askAgainEnds(report, next) ? { askAgainWaiting: false } : {}),");
  });
  it("FR-REP-28: the first page puts them in front, inside what the caller may see and has filtered, the longest wait first", () => {
    const server = read("lib/server/reports.ts");
    expect(server).toContain("const front = askedFirst ? ((await askedAgainRows(base)) ?? []).map(toReport).filter((r) => canViewReport(actor, r) && comesFirst(r)) : [];");
    expect(server).toContain("queries: [...base, Query.equal(\"askAgainWaiting\", true), Query.equal(\"status\", [...WAITING_STATUSES]), Query.orderAsc(\"askedAgainAt\"), Query.limit(ASKED_FIRST_SHOWN)],");
    // The rule of who may see a report is applied to these rows as to all others, and no report is shown twice.
    expect(server).toContain("[...(page.cursor ? [] : front), ...ordinary]");
    // Only the reports that stand in front are left out of the ordinary rows. One that could not be read, or one beyond the
    // number the front holds, stays at its ordinary place: no report is hidden from the office.
    expect(server).toContain("const inFront = new Set(front.map((r) => r.id));");
    expect(server).toContain("const ordinary = cut.items.filter((r) => !inFront.has(r.id));");
    expect(server).not.toContain("cut.items.filter((r) => !comesFirst(r))");
  });
  it("FR-REP-28: such a report carries the mark \"Asked again\" in both queues and on the report itself", () => {
    const mark = "{comesFirst(r) && (";
    expect(read("app/admin/screen.tsx").split(mark)).toHaveLength(3);
    expect(read("app/warden/reports/screen.tsx").split(mark)).toHaveLength(2);
    expect(read("components/QueueReport.tsx")).toContain("{comesFirst(report) && <p className=\"mt-2 rounded-md border-2 border-ink px-2 py-1 text-sm font-semibold text-ink\">{t(\"ask.mark.since\", { date: momentLabel(report.askedAgainAt, dateLocale) })}</p>}");
    expect(en["ask.mark"]).toBe("Asked again");
  });
  it("FR-UX-04: every text of \"Ask again\" exists in English and Lithuanian, with the same placeholders", () => {
    const sources = [read("components/AskAgain.tsx"), read("app/admin/screen.tsx"), read("app/warden/reports/screen.tsx"), read("components/QueueReport.tsx")].join("\n");
    const keys = [...new Set([...sources.matchAll(/t\("(ask\.[A-Za-z.]+)"/g)].map((m) => m[1])), "history.askedAgain"];
    expect(keys.length).toBeGreaterThanOrEqual(12);
    for (const key of keys) {
      expect(en[key as MessageKey], key).toBeTruthy();
      expect(lt[key as MessageKey], key).toBeTruthy();
      expect(placeholdersOf(lt[key as MessageKey]), key).toEqual(placeholdersOf(en[key as MessageKey]));
    }
    // No text of the feature is written inside the component.
    expect(read("components/AskAgain.tsx")).not.toMatch(/>\s*(Ask again|Asked again|Cancel)\s*</);
  });
});
