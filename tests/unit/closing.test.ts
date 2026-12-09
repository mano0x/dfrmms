import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import type { Actor } from "../../lib/access";
import {
  CLOSE_KINDS, CLOSE_REASON_MAX, CLOSE_REASON_MIN, canBeRejected, closeKindOf, closeReasonSchema, closingFields, closingKey, closingNeedsReason, isRejected, rejectProblem,
  reopeningFields, shownStatus,
} from "../../lib/closing";
import { describeEntry } from "../../lib/history-words";
import { STATUS_VALUES, isActiveStatus } from "../../lib/maintenance";
import { joinProblem } from "../../lib/me-too";
import { en, type MessageKey } from "../../lib/messages/en";
import { lt } from "../../lib/messages/lt";
import { studentCounts } from "../../lib/report-form";
import { writeProblem } from "../../lib/report-messages";
import { notificationsForChanges, type ReportChange, type ReportParties } from "../../lib/report-notifications";
import { reportSteps, stepLabelKey } from "../../lib/report-steps";
import { planObstacle } from "../../lib/visit-time";

/**
 * Phase 4 of the upgrade, Step D: rejecting a report, closing with a
 * reason, and who closed it (docs/closing.md). Requirements FR-REP-21 to
 * FR-REP-24.
 */
/** A file of the project as text, with the line endings of every computer read as one. */
const read = (path: string): string => readFileSync(path, "utf8").replace(/\r\n/g, "\n");
const server = read("lib/server/reports.ts");
const route = read("app/api/reports/[id]/route.ts");
const panel = read("components/QueueReport.tsx");
const queue = read("app/admin/screen.tsx");
const page = read("app/student/screen.tsx");
const minePart = page.slice(page.indexOf("{/* History */}"));
const stepsRow = read("components/ReportSteps.tsx");
const setup = read("scripts/appwrite-setup.mjs");
const listIn = (name: string): string[] => JSON.parse(setup.match(new RegExp(`const ${name} = (\\[[^\\]]*\\]);`))![1]);
const between = (text: string, from: string, to: string) => text.slice(text.indexOf(from), text.indexOf(to, text.indexOf(from)));

const admin: Actor = { id: "a1", name: "Ona Admin", role: "admin" };
const student: Actor = { id: "s1", name: "Asta Student", role: "student" };
const technician: Actor = { id: "t1", name: "Tomas Technician", role: "technician" };
const warden: Actor = { id: "w1", name: "Vida Warden", role: "warden" };
const rejected = { status: "closed", closeKind: "rejected", closedAt: "2026-12-01T10:00:00.000Z" };

/* ------------------------------------------------------------------ */

describe("rejecting a report", () => {
  it("FR-REP-21: only an administrator rejects a report, and only before work on it has started", () => {
    expect(rejectProblem(admin, { status: "open" })).toBeNull();
    expect(rejectProblem(admin, { status: "assigned" })).toBeNull();
    for (const other of [student, technician]) expect(rejectProblem(other, { status: "open" }), other.role).toBe("Only an administrator can reject a report.");
    // Since Phase 5, Step A a warden rejects new reports of their own dormitory (tests/unit/warden-reports.test.ts). A warden
    // whose dormitory is not known, as here, still rejects nothing.
    expect(rejectProblem(warden, { status: "open" })).toBe("This report is not from your dormitory.");
    expect(rejectProblem(warden, { status: "open", dormitoryId: "d1" })).toBe("This report is not from your dormitory.");
    for (const status of ["in-progress", "resolved", "closed"]) {
      expect(canBeRejected(status), status).toBe(false);
      expect(rejectProblem(admin, { status }), status).toContain("only before work on it has started");
    }
    expect(canBeRejected("open") && canBeRejected("assigned")).toBe(true);
  });
  it("FR-REP-21: a rejection needs a reason of 5 to 300 characters, and nothing but text", () => {
    expect(closeReasonSchema.parse("  This is not a fault: the window was only locked.  ")).toBe("This is not a fault: the window was only locked.");
    expect(closeReasonSchema.safeParse("a".repeat(CLOSE_REASON_MIN)).success).toBe(true);
    expect(closeReasonSchema.safeParse("a".repeat(CLOSE_REASON_MAX)).success).toBe(true);
    expect(closeReasonSchema.safeParse("a".repeat(CLOSE_REASON_MAX + 1)).success).toBe(false);
    for (const bad of ["", "    ", "no", " abc ", 5, null, undefined, {}, ["reason enough"]]) expect(closeReasonSchema.safeParse(bad).success, JSON.stringify(bad)).toBe(false);
    expect(CLOSE_REASON_MIN).toBe(5);
    expect(CLOSE_REASON_MAX).toBe(300);
    // The column in the database holds what the rule allows.
    expect(between(setup, "id: \"fault_reports\"", "indexes:")).toContain(`text("closeReason", ${CLOSE_REASON_MAX}),`);
  });
  it("FR-REP-21: the server asks who rejects before it reads the reason, closes the report as rejected and keeps the reason in the history", () => {
    const reject = between(server, "export async function rejectReport", "\n}\n");
    expect(reject.indexOf("rejectProblem(actor, report)")).toBeGreaterThan(-1);
    expect(reject.indexOf("rejectProblem(actor, report)")).toBeLessThan(reject.indexOf("closeReasonSchema.safeParse"));
    expect(reject).toContain("if (problem) throw new HttpError(403, problem);");
    expect(reject).toContain("if (!reason.success) throw new HttpError(400, firstError(reason));");
    expect(reject).toContain("{ ...closingFields(\"rejected\", reason.data), entryAuthorisedAt: null }");
    expect(reject).toContain("[{ type: \"rejected\", from: report.status, to: \"closed\", note: reason.data }]");
    expect(route).toContain("case \"reject\":\n        return ok({ report: await forDisplay(caller, await rejectReport(caller, id, body)) });");
    expect(listIn("LOG_TYPES")).toContain("rejected");
  });
  it("FR-REP-21: the student and the technician are told; the reason is read on the report and is never in the message", () => {
    const parties: ReportParties = { title: "The window does not open", studentId: "s1", dormitory: "Dormitory A", roomNumber: "204", assignedToId: "t1", status: "closed" };
    const change = { type: "rejected", from: "assigned", to: "closed", note: "SECRET-REASON only for the report" } as ReportChange;
    const out = notificationsForChanges([change], { ...parties, status: "assigned" }, parties, "a1");
    expect(out.map((o) => o.userId).sort()).toEqual(["s1", "t1"]);
    expect(out.find((o) => o.userId === "s1")!.message).toEqual({ type: "fault-rejected", title: "Your report was rejected", body: '"The window does not open" was not accepted as a fault. Open the report to read the reason.', link: "/student" });
    expect(out.find((o) => o.userId === "t1")!.message.title).toBe("A report assigned to you was rejected");
    expect(JSON.stringify(out)).not.toContain("SECRET-REASON");
    // The administrator who rejected is not told.
    expect(out.some((o) => o.userId === "a1")).toBe(false);
  });
  it("FR-REP-21: the history says \"rejected\" with the reason as it was typed", () => {
    const entry = { type: "rejected", from: "open", to: "closed", note: "The radiator works; the valve was closed.", actorRole: "admin" };
    expect(describeEntry(entry, "student", en)).toEqual({ text: "Rejected: not accepted as a fault", detail: "Reason: The radiator works; the valve was closed." });
    expect(describeEntry(entry, "admin", lt).text).toBe(lt["history.rejected"]);
    expect(describeEntry(entry, "student", en).text).not.toBe(en["history.note"]);
  });
  it("FR-REP-21: the panel offers \"Rejected\" only while the report can be rejected, and asks before it is sent", () => {
    expect(panel).toContain("const rejectable = canBeRejected(report.status);");
    expect(panel).toContain("{rejectable && <option value=\"rejected\">{t(\"queue.status.rejected\")}</option>}");
    expect(panel).toContain("how === \"reject\" ? t(\"queue.confirm.reject\")");
    expect(panel).toContain("apply: () => (how === \"reject\" ? rejectReport(id, why) : how === \"close\" ? closeReport(id, why) : changeStatus(id, to)),");
    // Neither is sent by the handler of a button directly: only the answer "yes" sends it.
    expect(panel).not.toMatch(/onClick=\{\(\) => (rejectReport|closeReport)\(/);
    expect(en["queue.confirm.reject"]).toContain("The student reads your reason.");
  });
});

/* ------------------------------------------------------------------ */

describe("closing with a reason", () => {
  it("FR-REP-22: an administrator who closes a report must give a reason; no other change of status asks for one", () => {
    expect(closingNeedsReason("admin", "closed")).toBe(true);
    for (const to of ["open", "assigned", "resolved", "in-progress"]) expect(closingNeedsReason("admin", to), to).toBe(false);
    // A technician cannot close at all (lib/maintenance.ts); marking as repaired needs no reason.
    for (const role of ["technician", "student", "warden", null, undefined]) expect(closingNeedsReason(role, "closed"), String(role)).toBe(false);
    expect(closingNeedsReason("technician", "resolved")).toBe(false);
  });
  it("FR-REP-22: the server checks the right to close first, then the reason, and keeps the reason on the report and in the history", () => {
    const set = between(server, "export async function setStatus", "\n}\n");
    expect(set.indexOf("canSetStatus(actor, report, to)")).toBeLessThan(set.indexOf("closingNeedsReason(actor.role, to)"));
    expect(set).toContain("const reason = closeReasonSchema.safeParse(reasonInput);");
    expect(set).toContain("if (!reason.success) throw new HttpError(400, firstError(reason));");
    expect(set).toContain("{ ...closingFields(\"admin\", reason.data), entryAuthorisedAt: null }");
    expect(set).toContain("[{ type: \"status\", from: report.status, to, note: reason.data }]");
    expect(route).toContain("await setStatus(caller, id, body.status, body.reason)");
  });
  it("FR-REP-22: in the history a change of status shows its reason when it has one, and nothing more when it has none", () => {
    const closed = { type: "status", from: "assigned", to: "closed", note: "Reported twice; see the other report.", actorRole: "admin" };
    expect(describeEntry(closed, "student", en)).toEqual({ text: 'Status changed from "Technician assigned" to "Closed"', detail: "Reason: Reported twice; see the other report." });
    expect(describeEntry({ ...closed, note: null }, "student", en)).toEqual({ text: 'Status changed from "Technician assigned" to "Closed"', detail: undefined });
  });
  it("FR-REP-22: the panel shows the field for the reason only for closing or rejecting, and the button waits for it", () => {
    expect(panel).toContain("const ending = nextStatus === \"rejected\" ? \"reject\" : nextStatus === \"closed\" ? \"close\" : null;");
    expect(panel).toContain("{ending && (");
    expect(panel).toContain("<label htmlFor={`${titleId}-close-reason`} className={labelCls}>{t(\"queue.status.reason\")}</label>");
    expect(panel).toContain("maxLength={CLOSE_REASON_MAX}");
    expect(panel).toContain("disabled={busy || !nextStatus || (!!ending && closeReason.trim().length < CLOSE_REASON_MIN)}");
    expect(panel).toContain("how === \"close\" ? t(\"queue.confirm.close\")");
    // After a change the typed reason is gone, so it cannot be sent a second time by mistake.
    expect(panel).toContain("setNextStatus(\"\");\n      setCloseReason(\"\");");
    expect(en["queue.status.reason"]).toContain("the student reads it");
  });
});

/* ------------------------------------------------------------------ */

describe("who closed a report", () => {
  // Changed on purpose on 2026-12-08 (Group E of the order of 2026-12-07, item 14): a fifth ending, "duplicate", for a
  // report that was merged into another one (lib/duplicates.ts, FR-REP-29). Before, the list ended with "rejected".
  it("FR-REP-23: a report ends in one of five ways, and each way is written beside the status \"closed\"", () => {
    expect(CLOSE_KINDS).toEqual(["student", "system", "admin", "rejected", "duplicate"]);
    expect(listIn("CLOSE_KINDS")).toEqual([...CLOSE_KINDS]);
    for (const kind of CLOSE_KINDS) expect(closingFields(kind, kind === "admin" || kind === "rejected" ? "A reason." : null)).toMatchObject({ status: "closed", closeKind: kind });
    expect(closingFields("student")).toEqual({ status: "closed", closeKind: "student", closeReason: null });
    expect(closingFields("admin", "Reported twice.")).toEqual({ status: "closed", closeKind: "admin", closeReason: "Reported twice." });
    const columns = between(setup, "id: \"fault_reports\"", "indexes:");
    for (const column of ["choice(\"closeKind\", CLOSE_KINDS),", "date(\"closedAt\"),"]) expect(columns, column).toContain(column);
  });
  it("FR-REP-23: every way of closing writes its kind: the student's confirmation, the automatic closing, an administrator, a rejection", () => {
    expect(between(server, "export async function confirmRepair", "\n}\n")).toContain("{ ...closingFields(\"student\"), confirmedAt: new Date().toISOString(), rating }");
    expect(between(server, "export async function closeUnanswered", "\n}\n")).toContain("await change(stored, SYSTEM, closingFields(\"system\"),");
    expect(server.match(/closingFields\("(student|system|admin|rejected)"/g)!.map((m) => m.slice(15, -1)).sort()).toEqual(["admin", "rejected", "student", "system"]);
    // The time of closing is written by the one function that writes every change, at the moment of writing.
    const change = between(server, "export async function change(", "/* ------------------------------------------------------------------ */\n/* Reading");
    expect(change).toContain("...(next.status === \"closed\" && report.status !== \"closed\" && \"closeKind\" in kept ? { closedAt: now } : {}),");
    // No status change to "closed" is written anywhere without its kind.
    expect(server).not.toMatch(/status: "closed"(?! \|)/);
  });
  it("FR-REP-23: the kind of an older closed report is read from what it shows, and is unknown when it shows nothing", () => {
    expect(closeKindOf({ status: "closed", closeKind: "admin" })).toBe("admin");
    expect(closeKindOf({ status: "closed", closeKind: "rejected" })).toBe("rejected");
    // Closed before the kind was stored: the confirmation by the student, or the automatic closing, tell how.
    expect(closeKindOf({ status: "closed", confirmedAt: "2026-11-20T10:00:00.000Z" })).toBe("student");
    expect(closeKindOf({ status: "closed", autoClosed: true })).toBe("system");
    expect(closeKindOf({ status: "closed" })).toBeNull();
    expect(closeKindOf({ status: "closed", closeKind: "something-else" })).toBeNull();
    // The stored kind wins over what the other fields suggest.
    expect(closeKindOf({ status: "closed", closeKind: "admin", confirmedAt: "2026-11-20T10:00:00.000Z" })).toBe("admin");
    // A report that is not closed has no ending, whatever is left in the field.
    for (const status of ["open", "assigned", "in-progress", "resolved"]) expect(closeKindOf({ status, closeKind: "rejected" }), status).toBeNull();
    expect(server).toContain("closeKind: closeKindOf({");
  });
  it("FR-REP-23: opening a closed report again clears how it ended; an older report gets nothing written", () => {
    expect(reopeningFields({ status: "closed", closeKind: "admin", closedAt: "2026-12-01T10:00:00.000Z" }, "open")).toEqual({ closeKind: null, closeReason: null, closedAt: null });
    expect(reopeningFields({ status: "closed", closeKind: "rejected", closedAt: "2026-12-01T10:00:00.000Z" }, "assigned")).toEqual({ closeKind: null, closeReason: null, closedAt: null });
    expect(reopeningFields({ status: "closed", confirmedAt: "2026-11-20T10:00:00.000Z" }, "open")).toEqual({});
    expect(reopeningFields({ status: "closed", closedAt: "2026-12-01T10:00:00.000Z" }, "closed")).toEqual({});
    expect(reopeningFields({ status: "resolved", closedAt: null }, "closed")).toEqual({});
    expect(reopeningFields({ status: "assigned" }, "open")).toEqual({});
    expect(server).toContain("...reopeningFields(report, next.status),");
  });
  it("FR-REP-23: the student and staff each read who closed the report, in their own words, in both languages", () => {
    for (const reader of ["student", "staff"] as const) {
      for (const kind of [...CLOSE_KINDS, null]) {
        const key = closingKey(kind, reader);
        expect(en[key], key).toBeTruthy();
        expect(lt[key], key).toBeTruthy();
        expect(lt[key], key).not.toBe(en[key]);
      }
    }
    expect(closingKey("rejected", "student")).toBe("closing.student.rejected");
    expect(closingKey(null, "staff")).toBe("queue.closed.unknown");
    // A student never reads the word "administrator".
    for (const kind of CLOSE_KINDS) expect(en[closingKey(kind, "student")], kind).not.toMatch(/administrator/i);
    expect(en["queue.closed.unknown"]).toContain("was not recorded");
  });
  it("FR-REP-23: one report shows the student who ended it and the reason; the panel shows staff the same", () => {
    expect(minePart).toContain("{selectedReport.status === \"closed\" && selectedReport.closeKind && selectedReport.closeKind !== \"student\" && (");
    expect(minePart).toContain("{t(closingKey(selectedReport.closeKind as CloseKind, \"student\"), { days: AUTO_CLOSE_DAYS })}");
    expect(minePart).toContain("{selectedReport.closeReason && <p className=\"mt-1 whitespace-pre-wrap break-words text-sm text-ink\">{t(\"history.reason\", { reason: selectedReport.closeReason })}</p>}");
    expect(panel).toContain("{t(closingKey(report.closeKind as CloseKind | null, \"staff\"))}");
    expect(panel).toContain("{report.closeReason && <span className=\"mt-0.5 block whitespace-pre-wrap break-words text-ink-2\">{t(\"history.reason\", { reason: report.closeReason })}</span>}");
  });
});

/* ------------------------------------------------------------------ */

describe("a rejected report is a closed report", () => {
  it("FR-REP-24: \"rejected\" is not a stored status: the database keeps its five statuses, and the rules of a closed report apply", () => {
    expect(listIn("STATUSES")).toEqual([...STATUS_VALUES]);
    expect(STATUS_VALUES).not.toContain("rejected");
    expect(isRejected(rejected)).toBe(true);
    expect(isActiveStatus(rejected.status)).toBe(false);
    // No more messages, no visit time, nothing to join.
    expect(writeProblem(student, { studentId: "s1", status: rejected.status })).toContain("This report is closed");
    expect(planObstacle({ ...rejected, assignedToId: "t1" })).toBe("finished");
    const shared = { id: "r1", title: "x", category: "other", studentId: "s9", dormitoryId: "d1", locationType: "shared", area: "kitchen", createdAt: "2026-12-01T08:00:00.000Z", status: rejected.status };
    expect(joinProblem(student, shared, "d1")).toMatchObject({ kind: "refused" });
    // In the student's small row of numbers it counts as closed, and the numbers still add up.
    expect(studentCounts({ open: 1, assigned: 0, inProgress: 0, resolved: 0, closed: 2 })).toMatchObject({ total: 3, closed: 2 });
  });
  it("FR-REP-24: people read \"Rejected\" where the status is shown; only a rejected report is called so", () => {
    expect(shownStatus(rejected)).toBe("rejected");
    expect(shownStatus({ status: "closed", closeKind: "admin" })).toBe("closed");
    expect(shownStatus({ status: "closed" })).toBe("closed");
    expect(shownStatus({ status: "assigned", closeKind: "rejected" })).toBe("assigned");
    expect(en["status.staff.rejected"]).toBe("Rejected");
    expect(en["status.resident.rejected"]).toBe("Rejected");
    expect(queue.match(/word\("status\.staff", shownStatus\(r\)\)/g)).toHaveLength(2);
    expect(panel).toContain("t(\"queue.status.now\", { status: word(\"status.staff\", shownStatus(report)) })");
    // Since Phase 5, Step B (second part) the same two places also say "Waiting for parts"; "Rejected" still comes first and only for a rejected report.
    expect(minePart).toContain("label={isRejected(r) ? t(\"status.resident.rejected\") : isWaitingForParts(r) ? t(\"status.resident.waiting-parts\") : undefined}");
    expect(page).toContain("const statusFor = (r: Report) => (isRejected(r) ? t(\"status.resident.rejected\") : isWaitingForParts(r) ? t(\"status.resident.waiting-parts\") : statusWord(r.status, \"student\", messages));");
  });
  it("FR-REP-24: the row of steps ends in \"Rejected\" for a rejected report, and shows the steps in between as not done", () => {
    expect(stepLabelKey("closed", rejected)).toBe("steps.rejected");
    expect(stepLabelKey("sent", rejected)).toBe("steps.sent");
    expect(stepLabelKey("closed", { status: "closed", closeKind: "admin" })).toBe("steps.closed");
    expect(stepLabelKey("closed", { status: "closed" })).toBe("steps.closed");
    // A report that was opened again is not shown as rejected, whatever is left in the field.
    expect(stepLabelKey("closed", { status: "open", closeKind: "rejected" })).toBe("steps.closed");
    expect(reportSteps(rejected).map((step) => step.state)).toEqual(["done", "skipped", "skipped", "skipped", "now"]);
    expect(stepsRow.match(/t\(stepLabelKey\((step|now)\.key, report\)\)/g)).toHaveLength(2);
    expect(en["steps.rejected"]).toBe("Rejected");
  });
  it("FR-REP-24: every new text has a Lithuanian draft that is not the English text", () => {
    const keys = (Object.keys(en) as MessageKey[]).filter((key) => key.startsWith("closing.") || key.startsWith("queue.closed.") || ["steps.rejected", "status.resident.rejected", "status.staff.rejected", "history.rejected", "queue.status.rejected", "queue.status.reason", "queue.status.reason.hint", "queue.confirm.close", "queue.confirm.reject"].includes(key));
    // 20 before Group E of the order of 2026-12-07; the fifth ending ("duplicate") added one sentence for the student and one for staff.
    expect(keys.length).toBe(22);
    for (const key of keys) {
      expect(lt[key], key).toBeTruthy();
      expect(lt[key], key).not.toBe(en[key]);
    }
  });
});
