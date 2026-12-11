import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import type { Actor } from "../../lib/access";
import { PHONE_LOOKS_PER_HOUR, callProblem, canCallStudent, phoneLookLimitProblem, telHref } from "../../lib/call-student";
import { shownStatus } from "../../lib/closing";
import { describeEntry } from "../../lib/history-words";
import { jobCounts, nextStep } from "../../lib/jobs";
import { STATUS_VALUES } from "../../lib/maintenance";
import { en, placeholdersOf, type MessageKey } from "../../lib/messages/en";
import { lt } from "../../lib/messages/lt";
import {
  MAX_PARTS_PER_DAY, PARTS_REASON_MAX, PARTS_REASON_MIN, isWaitingForParts, needPartsProblem, partsArrivedProblem, partsEnd, partsInputSchema,
} from "../../lib/parts";
import { whatHappensNext } from "../../lib/plain-words";
import { notificationsForChanges, type ReportParties } from "../../lib/report-notifications";
import { OWNER_VISIBLE_TYPES, SECURITY_EVENT_LABEL, SECURITY_EVENT_TYPES, eventForSubject, type StoredSecurityEvent } from "../../lib/security-events";
import { SETTINGS } from "../../lib/settings";
import {
  MAX_ENTRY_CHOICES_PER_DAY, canChooseEntry, entryChoiceProblem, entryChoiceSchema, issueProblem, noAccessProblem, openDoors, startProblem, verifyProblem,
  type VisitReport,
} from "../../lib/visit";
import { planEnds, planObstacle } from "../../lib/visit-time";

/**
 * Phase 5 of the upgrade, Step B, second part (docs/technician-parts.md):
 * "Need parts" and "Parts arrived", the student's switch "The technician may
 * enter without me" (decision D72) and "Call student" (decision D73).
 * Requirements FR-TEC-08 to FR-TEC-12.
 */
/** A file of the project as text, with the line endings of every computer read as one. */
const read = (path: string): string => readFileSync(path, "utf8").replace(/\r\n/g, "\n");
const between = (text: string, from: string, to: string) => text.slice(text.indexOf(from), text.indexOf(to, text.indexOf(from)));
const server = read("lib/server/reports.ts");
const visitServer = read("lib/server/visits.ts");
const callServer = read("lib/server/call-student.ts");
const reportRoute = read("app/api/reports/[id]/route.ts");
const phoneRoute = read("app/api/reports/[id]/phone/route.ts");
const setup = read("scripts/appwrite-setup.mjs");
const screen = read("app/technician/screen.tsx");
const jobParts = read("components/JobParts.tsx");
const callStudent = read("components/CallStudent.tsx");
const visitCode = read("components/VisitCode.tsx");
const studentPage = read("app/student/screen.tsx");
const profilePage = read("app/student/profile/screen.tsx");
const panel = read("components/QueueReport.tsx");

const tomas: Actor = { id: "t1", name: "Tomas Technician", role: "technician" };
const rasa: Actor = { id: "t2", name: "Rasa Technician", role: "technician" };
const admin: Actor = { id: "a1", name: "Ona Admin", role: "admin" };
const asta: Actor = { id: "s1", name: "Asta Student", role: "student" };
const jonas: Actor = { id: "s2", name: "Jonas Student", role: "student" };
const warden: Actor = { id: "w1", name: "Vida Warden", role: "warden", dormitoryId: "d1" };

const job = (over: Record<string, unknown> = {}) => ({ studentId: "s1", status: "in-progress", assignedTo: "Tomas Technician" as string | null, assignedToId: "t1" as string | null, partsNeededAt: null as string | null, ...over });
const waitingJob = (over: Record<string, unknown> = {}) => job({ status: "assigned", partsNeededAt: "2026-12-01T10:00:00.000Z", ...over });
const visit = (over: Partial<VisitReport> = {}): VisitReport => ({ studentId: "s1", status: "assigned", assignedToId: "t1", entryAllowed: false, entryAuthorisedAt: null, sharedArea: false, ...over });
const parties = (over: Partial<ReportParties> = {}): ReportParties => ({ title: "Radiator is cold", studentId: "s1", dormitory: "Dormitory A", roomNumber: "204", locationType: "room", area: null, assignedToId: "t1", status: "assigned", ...over });
const line = (type: string, over: Record<string, unknown> = {}) => ({ type, from: null, to: null, note: null, actorRole: "technician", ...over });
const listIn = (name: string): string[] => [...between(setup, `const ${name} = [`, "];").matchAll(/"([^"]+)"/g)].map((m) => m[1]);
const keysIn = (text: string): string[] => [...text.matchAll(/\bt\("([a-zA-Z0-9.-]+)"/g)].map((m) => m[1]);

/* ------------------------------------------------------------------ */

describe("\"Need parts\"", () => {
  it("FR-TEC-08: only the technician of a job in progress records \"Need parts\"", () => {
    expect(needPartsProblem(tomas, job())).toBeNull();
    // A part is found to be missing by starting the work: in no other status.
    for (const status of STATUS_VALUES.filter((s) => s !== "in-progress")) expect(needPartsProblem(tomas, job({ status })), status).toMatch(/only while the work is in progress/);
    // Nobody else, whatever their role.
    for (const other of [rasa, admin, asta, warden]) expect(needPartsProblem(other, job()), other.role).toMatch(/Only the technician of this report/);
    // By account ID only: the same name on another account opens nothing, and a job stored by name alone is not enough.
    expect(needPartsProblem({ ...rasa, name: "Tomas Technician" }, job())).toMatch(/Only the technician/);
    expect(needPartsProblem(tomas, job({ assignedToId: null }))).toMatch(/Only the technician/);
  });
  it("FR-TEC-08: the technician says what is missing (5 to 300 characters) and gives the day and the time of the next visit", () => {
    const good = { reason: "A new valve is needed.", date: "2026-12-03", time: "10:30" };
    expect(partsInputSchema.safeParse(good).success).toBe(true);
    expect(partsInputSchema.parse({ ...good, reason: "   valve   " }).reason).toBe("valve");
    expect(partsInputSchema.safeParse({ ...good, reason: "x".repeat(PARTS_REASON_MIN - 1) }).success).toBe(false);
    expect(partsInputSchema.safeParse({ ...good, reason: "    " }).success).toBe(false);
    expect(partsInputSchema.safeParse({ ...good, reason: "x".repeat(PARTS_REASON_MAX) }).success).toBe(true);
    expect(partsInputSchema.safeParse({ ...good, reason: "x".repeat(PARTS_REASON_MAX + 1) }).success).toBe(false);
    expect(partsInputSchema.safeParse({ ...good, reason: undefined }).success).toBe(false);
    // The next visit is not left out, and it is a real day and time.
    for (const bad of [{ date: undefined }, { time: undefined }, { date: "3 December" }, { time: "25:00" }, { time: "10.30" }]) expect(partsInputSchema.safeParse({ ...good, ...bad }).success, JSON.stringify(bad)).toBe(false);
    expect([PARTS_REASON_MIN, PARTS_REASON_MAX]).toEqual([5, 300]);
    // The database column holds what the rule allows.
    expect(setup).toContain(`text("partsNote", ${PARTS_REASON_MAX}),`);
    // The server checks the time like every visit time: one that exists, still to come, not too far ahead.
    const need = between(server, "export async function needParts", "\n}\n");
    expect(need).toContain("const at = clockToUtc(parsed.data.date, parsed.data.time);");
    expect(need).toContain("const wrong = timeProblem(at);");
    expect(need.indexOf("needPartsProblem(actor, report)")).toBeLessThan(need.indexOf("partsInputSchema.safeParse(body)"));
  });
  it("FR-TEC-08: a report that waits for parts is stored as waiting for the visit, with a mark, and is shown as \"Waiting for parts\"", () => {
    expect(isWaitingForParts(waitingJob())).toBe(true);
    expect(shownStatus(waitingJob())).toBe("waiting-parts");
    // The mark says nothing in any other status, and a report without the mark is simply assigned.
    for (const status of STATUS_VALUES.filter((s) => s !== "assigned")) {
      expect(isWaitingForParts(waitingJob({ status })), status).toBe(false);
      expect(shownStatus(waitingJob({ status })), status).not.toBe("waiting-parts");
    }
    expect(shownStatus(job({ status: "assigned" }))).toBe("assigned");
    // Nothing is added to the five stored statuses.
    expect(STATUS_VALUES).toEqual(["open", "assigned", "in-progress", "resolved", "closed"]);
    expect(listIn("STATUSES")).toEqual([...STATUS_VALUES]);
    // What the server writes: the status, the mark, the reason and the new visit time, together with two history entries.
    const need = between(server, "export async function needParts", "\n}\n");
    expect(need).toContain("return change(report, actor, { status: \"assigned\", partsNeededAt: now, partsNote: parsed.data.reason, visitAt }, [");
    expect(need).toContain("{ type: \"parts-needed\", from: report.status, to: \"assigned\", note: parsed.data.reason },");
    expect(need).toContain("{ type: \"visit-planned\", from: report.visitAt, to: visitAt },");
    // The new visit time is kept although the status changes (a plan otherwise ends with its status).
    expect(planEnds({ status: "in-progress", assignedToId: "t1", visitAt: "2026-12-02T08:00:00.000Z" }, { status: "assigned", assignedToId: "t1" })).toBe(true);
    expect(between(server, "export async function change", "\n}\n")).toContain("...(!(\"visitAt\" in changes) && planEnds(report, next) ? { visitAt: null } : {}),");
    // Everybody who reads the report reads the same word.
    for (const key of ["status.staff.waiting-parts", "status.resident.waiting-parts", "queue.parts"] as MessageKey[]) {
      expect(en[key], key).toBe("Waiting for parts");
      expect(lt[key], key).toBe("Laukiama dalių");
    }
    // A card of the technician's list says it in its line of status; the opened job has the box with the reason.
    expect(screen).toContain("word(\"status.staff\", shownStatus(r))");
    expect(screen).toContain("{isWaitingForParts(selected) && (");
    expect(studentPage).toContain("isWaitingForParts(r) ? t(\"status.resident.waiting-parts\")");
    expect(panel).toContain("{report.status === \"assigned\" && report.partsNeededAt && (");
    // The student reads since when, and what is missing as the technician wrote it.
    expect(studentPage).toContain("t(\"mine.parts.since\", { date: momentLabel(selectedReport.partsNeededAt, dates) })");
    expect(studentPage).toContain("t(\"mine.parts.reason\", { reason: selectedReport.partsNote })");
  });
  it("FR-TEC-08: the student is told that the repair waits for parts, with the next visit and never with the reason", () => {
    const changes = [{ type: "parts-needed" as const, from: "in-progress", to: "assigned" }, { type: "visit-planned" as const, from: null, to: "2026-12-03T08:30:00.000Z" }];
    const out = notificationsForChanges(changes, parties({ status: "in-progress" }), parties(), "t1");
    // One message for the student, none for the technician who pressed the button.
    expect(out.map((o) => o.userId)).toEqual(["s1"]);
    expect(out[0].message.type).toBe("fault-parts");
    expect(out[0].message.title).toBe("The repair of your report waits for parts");
    expect(out[0].message.body).toContain("\"Radiator is cold\"");
    // 08:30 UTC is 10:30 on the dormitory's clock in December.
    expect(out[0].message.body).toContain("The next visit is planned for 3 Dec, 10:30.");
    expect(out[0].message.link).toBe("/student");
    // The administrators are not told: the queue shows the status.
    expect(notificationsForChanges(changes, parties({ status: "in-progress" }), parties(), "t1", ["a1", "a2"]).map((o) => o.userId)).toEqual(["s1"]);
    // A student who joined a report about a shared area reads "waiting for parts", not "with a technician".
    const joined = notificationsForChanges(changes, parties({ status: "in-progress", locationType: "shared", area: "kitchen" }), parties({ locationType: "shared", area: "kitchen" }), "t1", [], ["s2"]);
    expect(joined.find((o) => o.userId === "s2")?.message.body).toContain("is now waiting for parts.");
    // What the student reads next on the report.
    const next = whatHappensNext({ status: "assigned", createdAt: "2026-12-01T08:00:00.000Z", priority: "low", assignedTo: "Tomas Technician", partsNeededAt: "2026-12-01T10:00:00.000Z" }, new Date("2026-12-01T12:00:00.000Z"));
    expect(next).toContain("Tomas Technician is waiting for a part and will come again. For that visit you make a new visit code.");
    expect(whatHappensNext({ status: "assigned", createdAt: "2026-12-01T08:00:00.000Z", priority: "low", assignedTo: "Tomas Technician" }, new Date("2026-12-01T12:00:00.000Z"))).toContain("will come to your room");
  });
  it("FR-TEC-08: \"Need parts\" can be recorded three times for one report in 24 hours, and the number is in the settings file", () => {
    expect(SETTINGS.partsRequestsPerDay).toBe(3);
    expect(MAX_PARTS_PER_DAY).toBe(SETTINGS.partsRequestsPerDay);
    const need = between(server, "export async function needParts", "\n}\n");
    // Counted from the history of the report, under a lock, before anything is written; a refusal is logged.
    expect(need).toContain("return oneAtATime(\"parts\", reportId, async () => {");
    expect(need).toContain("Query.equal(\"type\", \"parts-needed\"), Query.greaterThan(\"timestamp\", since)");
    expect(need).toContain("if (total >= MAX_PARTS_PER_DAY) {");
    expect(need).toContain("type: \"rate-limited\", outcome: \"refused\"");
    expect(need).toContain("throw new HttpError(429,");
    expect(need.indexOf("if (total >= MAX_PARTS_PER_DAY)")).toBeLessThan(need.indexOf("return change(report, actor"));
  });
});

/* ------------------------------------------------------------------ */

describe("\"Parts arrived\", and the next visit", () => {
  it("FR-TEC-09: only the technician of a job that waits for parts records \"Parts arrived\"", () => {
    expect(partsArrivedProblem(tomas, waitingJob())).toBeNull();
    for (const other of [rasa, admin, asta, warden]) expect(partsArrivedProblem(other, waitingJob()), other.role).toMatch(/Only the technician of this report/);
    // Not on a job that does not wait for parts.
    expect(partsArrivedProblem(tomas, job({ status: "assigned" }))).toBe("This report is not waiting for parts.");
    expect(partsArrivedProblem(tomas, job())).toBe("This report is not waiting for parts.");
    // What the server writes: the mark and the reason are emptied, nothing else; the history keeps that the parts arrived.
    const arrived = between(server, "export async function partsArrived", "\n}\n");
    expect(arrived).toContain("const problem = partsArrivedProblem(actor, report);");
    expect(arrived).toContain("return change(report, actor, { partsNeededAt: null, partsNote: null }, [{ type: \"parts-arrived\" }]);");
    expect(shownStatus(waitingJob({ partsNeededAt: null }))).toBe("assigned");
  });
  it("FR-TEC-09: the wait ends by itself when the report stops waiting for the visit; a new technician keeps it", () => {
    // Work starts again, the report is resolved or closed, or it goes back to the open queue.
    for (const next of ["in-progress", "resolved", "closed", "open"]) expect(partsEnd(waitingJob(), next), next).toBe(true);
    // While it still waits for the visit the mark stays, also under another technician.
    expect(partsEnd(waitingJob(), "assigned")).toBe(false);
    // A report that did not wait for parts has nothing to end: nothing is written for it.
    for (const next of STATUS_VALUES) expect(partsEnd(job({ status: "assigned" }), next), next).toBe(false);
    expect(between(server, "export async function change", "\n}\n")).toContain("...(!(\"partsNeededAt\" in changes) && partsEnd(report, next.status) ? { partsNeededAt: null, partsNote: null } : {}),");
  });
  it("FR-TEC-09: the student is told that the parts arrived, with the visit time when one is planned", () => {
    const planned = notificationsForChanges([{ type: "parts-arrived" }], parties(), parties({ visitAt: "2026-12-03T08:30:00.000Z" }), "t1");
    expect(planned.map((o) => o.userId)).toEqual(["s1"]);
    expect(planned[0].message.title).toBe("The parts for your repair arrived");
    expect(planned[0].message.body).toBe("For \"Radiator is cold\". The visit is planned for 3 Dec, 10:30.");
    const open = notificationsForChanges([{ type: "parts-arrived" }], parties(), parties({ visitAt: null }), "t1");
    expect(open[0].message.body).toBe("For \"Radiator is cold\". The technician will set a visit time.");
  });
  it("FR-TEC-09: the next visit starts like every visit: with a new code, or a way the report allows", () => {
    // To the visit rules a report that waits for parts is a report that waits for the visit.
    const waiting = visit();
    expect(issueProblem(asta, waiting, null)).toBeNull();
    expect(verifyProblem(tomas, waiting)).toBeNull();
    expect(noAccessProblem(tomas, waiting)).toBeNull();
    expect(startProblem(tomas, waiting, "absence")).toMatch(/did not allow entry/);
    expect(startProblem(tomas, visit({ entryAllowed: true }), "absence")).toBeNull();
    // The page offers the visit, not "Mark as done"; the count of waiting jobs includes it; the visit time can be moved.
    expect(nextStep(waitingJob())).toBe("visit");
    expect(nextStep(job())).toBe("done");
    expect(jobCounts({ total: 1, open: 0, assigned: 1, inProgress: 0, resolved: 0, overdue: 0 }).waiting).toBe(1);
    expect(planObstacle(waitingJob())).toBeNull();
    // A technician still cannot mark a job as done without starting the work again.
    expect(read("lib/maintenance.ts")).toContain("if (from === \"in-progress\") return [\"resolved\"];");
  });
  it("FR-TEC-09: the history says in both languages that a part is missing, with the reason, and that the parts arrived", () => {
    for (const [messages, needed, arrived] of [[en, "Waiting for parts: a part is missing", "The parts arrived"], [lt, "Laukiama dalių: trūksta dalies", "Dalys gautos"]] as const) {
      expect(describeEntry(line("parts-needed", { note: "A new valve is needed." }), "student", messages)).toEqual({ text: needed, detail: "A new valve is needed." });
      expect(describeEntry(line("parts-arrived"), "technician", messages)).toEqual({ text: arrived });
    }
  });
});

/* ------------------------------------------------------------------ */

describe("the student's switch: \"The technician may enter without me\"", () => {
  it("FR-TEC-10: only the student who sent the report changes it, for a fault in their room, while the report waits for the visit", () => {
    expect(entryChoiceProblem(asta, visit())).toBeNull();
    expect(canChooseEntry(asta, visit())).toBe(true);
    // Nobody else: not another student, not the technician, not the warden, and not an administrator (decision D72).
    for (const other of [jonas, tomas, rasa, admin, warden]) {
      expect(entryChoiceProblem(other, visit()), other.id).toMatch(/Only the resident who reported the fault/);
      expect(canChooseEntry(other, visit()), other.id).toBe(false);
    }
    // Only while a technician is assigned and work has not started.
    for (const status of STATUS_VALUES.filter((s) => s !== "assigned")) expect(entryChoiceProblem(asta, visit({ status })), status).toMatch(/only while a technician is assigned and work has not started/);
    expect(entryChoiceProblem(asta, visit({ assignedToId: null }))).toMatch(/only while a technician is assigned/);
    // A fault in a shared area is not in anybody's room.
    expect(entryChoiceProblem(asta, visit({ sharedArea: true }))).toMatch(/shared area/);
    // It works both ways: allowing, and taking it back.
    expect(entryChoiceProblem(asta, visit({ entryAllowed: true }))).toBeNull();
    expect(entryChoiceSchema.safeParse({ allowed: true }).success).toBe(true);
    expect(entryChoiceSchema.safeParse({ allowed: false }).success).toBe(true);
    for (const bad of [{}, { allowed: "yes" }, { allowed: 1 }, { allowed: null }]) expect(entryChoiceSchema.safeParse(bad).success, JSON.stringify(bad)).toBe(false);
  });
  it("FR-TEC-10: the server takes the person from the session and the report from its records, and writes nothing when nothing changes", () => {
    const choice = between(visitServer, "export async function setEntryChoice", "\n}\n");
    // The report is read as this caller may see it (another student's report is "not found"), then the rule, then the input.
    expect(choice.indexOf("const report = await getReportFor(actor, reportId);")).toBeLessThan(choice.indexOf("entryChoiceProblem(actor, visitOf(report))"));
    expect(choice.indexOf("entryChoiceProblem(actor, visitOf(report))")).toBeLessThan(choice.indexOf("entryChoiceSchema.safeParse(body)"));
    expect(choice).toContain("if (report.entryAllowed === allowed) return report;");
    expect(choice).toContain("return change(report, actor, { entryAllowed: allowed }, [{ type: \"entry-permission\", from: report.entryAllowed ? \"allowed\" : \"not-allowed\", to: allowed ? \"allowed\" : \"not-allowed\" }]);");
    // One address, one action; the body carries only yes or no.
    expect(reportRoute).toContain("case \"entry-permission\":\n        return ok({ report: await forDisplay(caller, await setEntryChoice(caller, id, body, request)) });");
    expect(choice).not.toMatch(/body\)?\.(studentId|userId|role)/);
    // The administrator's own way in stays what it was: an emergency, with a reason, logged.
    expect(visitServer).toContain("export async function authoriseEntry");
  });
  it("FR-TEC-10: the switch opens and closes the technician's way in without the student, and entering stays recorded", () => {
    expect(openDoors(visit()).absence).toBe(false);
    expect(openDoors(visit({ entryAllowed: true })).absence).toBe(true);
    expect(startProblem(tomas, visit(), "absence")).toMatch(/did not allow entry/);
    expect(startProblem(tomas, visit({ entryAllowed: true }), "absence")).toBeNull();
    // Another technician gets nothing from the student's permission.
    expect(startProblem(rasa, visit({ entryAllowed: true }), "absence")).toMatch(/Only the technician assigned/);
    // Entering without the student is written to the history and to the security event log, and the student is told at once.
    const start = between(visitServer, "export async function startWithoutCode", "\n}\n");
    expect(start).toContain("type: \"entered-in-absence\" as const");
    expect(start).toContain("type: \"room-entered\", outcome: \"ok\"");
    const told = notificationsForChanges([{ type: "entered-in-absence", from: "assigned", to: "in-progress" }], parties(), parties({ status: "in-progress" }), "t1");
    expect(told.map((o) => o.userId)).toEqual(["s1"]);
    expect(told[0].message.title).toBe("A technician entered your room in your absence");
    expect(told[0].message.body).toBe("For \"Radiator is cold\". You allowed this on the report.");
  });
  it("FR-TEC-10: the technician is told about each change, the student who made it is not, and the history keeps it", () => {
    const allowed = notificationsForChanges([{ type: "entry-permission", from: "not-allowed", to: "allowed" }], parties(), parties({ entryAllowed: true }), "s1");
    expect(allowed.map((o) => o.userId)).toEqual(["t1"]);
    expect(allowed[0].message.title).toBe("The student now allows entry without them");
    expect(allowed[0].message.link).toBe("/technician");
    const withdrawn = notificationsForChanges([{ type: "entry-permission", from: "allowed", to: "not-allowed" }], parties(), parties({ entryAllowed: false }), "s1");
    expect(withdrawn.map((o) => o.userId)).toEqual(["t1"]);
    expect(withdrawn[0].message.title).toBe("The student no longer allows entry without them");
    // No account ID and no e-mail address is in either message.
    for (const o of [...allowed, ...withdrawn]) expect(`${o.message.title} ${o.message.body}`).not.toMatch(/s1|t1|@/);
    for (const [messages, on, off] of [[en, "The student allowed the technician to enter without them", "The student no longer allows entry without them"], [lt, "Studentas leido meistrui įeiti jam nesant", "Studentas nebeleidžia įeiti jam nesant"]] as const) {
      expect(describeEntry(line("entry-permission", { to: "allowed", actorRole: "student" }), "student", messages)).toEqual({ text: on });
      expect(describeEntry(line("entry-permission", { to: "not-allowed", actorRole: "student" }), "technician", messages)).toEqual({ text: off });
    }
  });
  it("FR-TEC-10: after \"nobody was there\" the student is told that they can allow entry, unless they already have", () => {
    const told = notificationsForChanges([{ type: "no-access" }], parties(), parties({ entryAllowed: false }), "t1");
    expect(told.map((o) => o.userId)).toEqual(["s1"]);
    expect(told[0].message.body).toBe("For \"Radiator is cold\". When you are in, open the report and ask for a visit code. You can also open the report and allow the technician to enter without you.");
    const already = notificationsForChanges([{ type: "no-access" }], parties(), parties({ entryAllowed: true }), "t1");
    expect(already[0].message.body).toBe("For \"Radiator is cold\". When you are in, open the report and ask for a visit code.");
    // The technician's page says the same to the technician.
    expect(en["job.visit.absent.notAllowed"]).toContain("record \"nobody was there\": the student is told and can allow it on the report");
  });
  it("FR-TEC-10: the switch can be changed six times for one report in 24 hours, and the number is in the settings file", () => {
    expect(SETTINGS.entryChoicesPerDay).toBe(6);
    expect(MAX_ENTRY_CHOICES_PER_DAY).toBe(SETTINGS.entryChoicesPerDay);
    const choice = between(visitServer, "export async function setEntryChoice", "\n}\n");
    expect(choice).toContain("return oneAtATime(\"entry-choice\", reportId, async () => {");
    expect(choice).toContain("Query.equal(\"type\", \"entry-permission\"), Query.greaterThan(\"timestamp\", since)");
    expect(choice).toContain("if (total >= MAX_ENTRY_CHOICES_PER_DAY) {");
    expect(choice).toContain("throw new HttpError(429,");
    expect(choice.indexOf("if (total >= MAX_ENTRY_CHOICES_PER_DAY)")).toBeLessThan(choice.indexOf("return change(report, actor"));
  });
  it("FR-TEC-10: the student's page shows the switch with the visit code, says what it means, and sends nothing before \"yes\"", () => {
    // The box is shown only while the report waits for the visit and the fault is in a room: the same two conditions as the rule.
    expect(visitCode).toContain("const waiting = report.status === \"assigned\" && !!report.assignedToId;");
    expect(visitCode.indexOf("if (shared) return")).toBeLessThan(visitCode.indexOf("id=\"visit-switch\""));
    expect(visitCode).toContain("{t(report.entryAllowed ? \"visit.switch.withdraw\" : \"visit.switch.allow\")}");
    // The button only opens the question; the change is sent from "yes" inside the question.
    expect(visitCode).toContain("onClick={() => setAsking(true)}");
    const question = between(visitCode, "<div role=\"alertdialog\" aria-labelledby=\"visit-switch-confirm\"", "</div>\n        )}");
    expect(question).toContain("onClick={() => changeEntry(!report.entryAllowed)}");
    expect(visitCode.match(/changeEntry\(/g)).toHaveLength(1);
    expect(visitCode.match(/setEntryPermission\(/g)).toHaveLength(1);
    expect(en["visit.switch.allow.note"]).toContain("it is recorded and you are told at once");
    expect(en["visit.switch.allow.note"]).toContain("You can take this back until the work starts.");
  });
});

/* ------------------------------------------------------------------ */

describe("\"Call student\"", () => {
  const wishes = { visitNotify: "phone", hasPhone: true };
  const calling = (over: Record<string, unknown> = {}) => ({ status: "assigned", assignedToId: "t1" as string | null, ...over });

  it("FR-TEC-11: the number is for the technician of the job, when the student chose \"by phone\" and has a number, while the repair is not finished", () => {
    expect(callProblem(tomas, calling(), wishes)).toBeNull();
    expect(callProblem(tomas, calling({ status: "in-progress" }), wishes)).toBeNull();
    expect(canCallStudent(tomas, calling(), wishes)).toBe(true);
    // Nobody else, whatever their role. (An administrator has their own way, with a reason: FR-STU.)
    for (const other of [rasa, admin, asta, warden]) expect(callProblem(other, calling(), wishes), other.role).toMatch(/Only the technician of this report/);
    expect(callProblem({ ...rasa, name: "Tomas Technician" }, calling(), wishes)).toMatch(/Only the technician/);
    expect(callProblem(tomas, calling({ assignedToId: null }), wishes)).toMatch(/Only the technician/);
    // Not before a technician works on it, and not after the repair.
    for (const status of ["open", "resolved", "closed"]) expect(callProblem(tomas, calling({ status }), wishes), status).toBe("The telephone number is shown only while the repair is not finished.");
    // The student decides: "in the app", or no choice at all, means no call.
    for (const visitNotify of ["app", null, undefined, "", "PHONE"]) expect(canCallStudent(tomas, calling(), { visitNotify, hasPhone: true }), String(visitNotify)).toBe(false);
    expect(canCallStudent(tomas, calling(), { visitNotify: "phone", hasPhone: false })).toBe(false);
  });
  it("FR-TEC-11: a student who did not ask to be called and a student without a number get the same answer", () => {
    const notAsked = callProblem(tomas, calling(), { visitNotify: "app", hasPhone: true });
    const noNumber = callProblem(tomas, calling(), { visitNotify: "phone", hasPhone: false });
    expect(notAsked).toBe("The student did not ask to be called, or has given no telephone number.");
    expect(noNumber).toBe(notAsked);
  });
  it("FR-TEC-11: no report and no list carries the number: a report says only whether \"Call student\" is offered", () => {
    expect(between(server, "const toReport = (row: any): ReportDTO => ({", "\n});\n")).toContain("canCall: false,");
    const wish = between(server, "async function withBestTimes", "\n}\n");
    // Only for a technician, only for a job the technician may see, and from the server's own records.
    expect(wish).toContain("if (viewer.role !== \"technician\" || reports.length === 0) return reports;");
    expect(wish).toContain("call: { visitNotify: (row.visitNotify as string | null) ?? null, hasPhone: typeof row.phoneEnc === \"string\" && row.phoneEnc.length > 0 },");
    // Changed on purpose on 2026-12-11 (docs/partly-plan.md, items 4 and 7): the ticks for visits, the home address and the further emergency contacts.
    expect(wish).toContain("return { ...r, bestVisitTime: wish.best, visitSlots: wish.slots, canCall: canCallStudent(viewer, r, wish.call) };");
    // The file that builds every report never reads the stored number: it has no way to decrypt it.
    expect(server).not.toMatch(/decryptField|storedPhoneOf|crypto/);
    expect(server.match(/phoneEnc/g)).toHaveLength(2);
    expect(between(server, "export type ReportDTO = {", "\n};\n")).not.toMatch(/phone/i);
  });
  it("FR-TEC-11: each look is written to the security event log before the number is sent, and the student can read it", () => {
    const look = between(callServer, "export async function phoneForJob", "\n}\n");
    // The report is read as this caller may see it; then the rule; then the limit; then the log; then the number.
    expect(look.indexOf("await getReportFor(actor, reportId)")).toBeLessThan(look.indexOf("callProblem(actor, report, wishes)"));
    expect(look.indexOf("callProblem(actor, report, wishes)")).toBeLessThan(look.indexOf("phoneLookLimitProblem(total)"));
    expect(look.indexOf("phoneLookLimitProblem(total)")).toBeLessThan(look.indexOf("type: \"phone-viewed\", outcome: \"ok\""));
    expect(look.indexOf("type: \"phone-viewed\", outcome: \"ok\"")).toBeLessThan(look.indexOf("return { phone };"));
    // The entry is part of a transaction: if it cannot be saved the request fails and no number leaves the server.
    const logged = between(look, "await inTransaction(async (transactionId) => {", "});\n    return { phone };");
    expect(logged).toContain("subjectId: report.studentId,");
    expect(logged).toContain("}, request, transactionId);");
    // The number is in no log line, no event and no notification: the entry's text is fixed, with nothing put into it.
    expect(callServer).not.toMatch(/console\.\w+\(/);
    expect(logged).toContain("detail: \"To call about the repair visit. You chose to be told by phone.\",");
    expect(logged).not.toContain("${");
    expect(callServer).not.toContain("notify(");
    // The student reads the entry under "Access to your data", and reads that it was the technician, not which one.
    expect(SECURITY_EVENT_TYPES).toContain("phone-viewed");
    expect(OWNER_VISIBLE_TYPES).toContain("phone-viewed");
    expect(SECURITY_EVENT_LABEL["phone-viewed"]).toBe("Telephone number of a student viewed by the technician of their report");
    const stored: StoredSecurityEvent = { id: "e1", type: "phone-viewed", outcome: "ok", actorId: "t1", actorRole: "technician", subjectId: "s1", targetType: "report", targetId: "r1", detail: "To call about the repair visit. You chose to be told by phone.", addressHash: null, createdAt: "2026-12-01T10:00:00.000Z" };
    const own = eventForSubject(stored);
    expect(own.by).toBe("The technician of your report");
    expect(JSON.stringify(own)).not.toMatch(/t1|Tomas/);
    expect(eventForSubject({ ...stored, type: "contact-viewed", actorRole: "admin" }).by).toBe("The dormitory office");
  });
  it("FR-TEC-11: one technician can look at ten numbers in an hour, and the number is in the settings file", () => {
    expect(SETTINGS.phoneLooksPerHour).toBe(10);
    expect(PHONE_LOOKS_PER_HOUR).toBe(SETTINGS.phoneLooksPerHour);
    expect(phoneLookLimitProblem(0)).toBeNull();
    expect(phoneLookLimitProblem(PHONE_LOOKS_PER_HOUR - 1)).toBeNull();
    expect(phoneLookLimitProblem(PHONE_LOOKS_PER_HOUR)).toMatch(/At most 10 looks at telephone numbers are allowed in an hour/);
    const look = between(callServer, "export async function phoneForJob", "\n}\n");
    expect(look).toContain("return oneAtATime(\"phone-look\", actor.id, async () => {");
    expect(look).toContain("Query.equal(\"type\", \"phone-viewed\"), Query.equal(\"actorId\", actor.id), Query.greaterThan(\"createdAt\", since)");
    expect(look).toContain("type: \"rate-limited\", outcome: \"refused\"");
    expect(look).toContain("throw new HttpError(429, over);");
  });
  it("FR-TEC-11: the address lets in technicians only, changes nothing but the log, and passes the same-origin check", () => {
    expect(phoneRoute).toContain("const guard = await requireCaller(request, [\"technician\"]);");
    expect(phoneRoute).toContain("export async function POST(");
    expect(phoneRoute).not.toMatch(/export async function (GET|PUT|PATCH|DELETE)/);
    // Nothing from the request decides whose number it is: only the report's ID in the address.
    expect(phoneRoute).not.toContain("readJson");
    expect(phoneRoute).toContain("return ok(await phoneForJob(guard.caller, (await params).id, request));");
    // Every answer of the site is marked so that no cache keeps it.
    expect(read("lib/server/http.ts")).toContain("NextResponse.json(data, { status, headers: { \"Cache-Control\": \"no-store\" } });");
  });
  it("FR-TEC-11: the page asks for the number only on a click, says before it that the look is recorded, and offers a link a phone can dial", () => {
    expect(screen).toContain("{selected.canCall && (");
    expect(callStudent).toContain("if (!report.canCall) return null;");
    // The number is fetched in one place, the button's own handler; nothing loads it when the job opens.
    expect(callStudent.match(/fetchStudentPhone\(/g)).toHaveLength(1);
    expect(callStudent).not.toContain("useEffect");
    expect(callStudent).toContain("onClick={show} aria-describedby=\"job-call-note\"");
    expect(en["job.call.note"]).toContain("Each look at the number is recorded, and the student can see that it happened.");
    expect(callStudent).toContain("<a href={telHref(phone)}");
    expect(telHref("+370 600 00000")).toBe("tel:+37060000000");
    expect(telHref(" 8 (600) 00-000 ")).toBe("tel:860000000");
    expect(telHref("600 00000\" onclick=\"x")).toBe("tel:60000000");
    // The number is kept only in the box; another job gets a new box.
    expect(screen).toContain("<CallStudent key={selected.id} report={selected} />");
    expect(callStudent).not.toMatch(/localStorage|sessionStorage/);
  });
  it("FR-TEC-11: the student's profile says what \"by phone\" means before they choose it", () => {
    expect(profilePage).toContain("<Field label={t(\"profile.visit.notify\")} htmlFor=\"visit-notify\" hint={t(\"profile.visit.notify.hint\")}>");
    expect(en["profile.visit.notify.hint"]).toContain("the technician of your report can see your telephone number to call you about the visit");
    expect(en["profile.visit.notify.hint"]).toContain("Access to your data");
    expect(lt["profile.visit.notify.hint"]).not.toBe(en["profile.visit.notify.hint"]);
    expect(read("app/notifications/screen.tsx")).toContain("{message(\"events.own.intro\")}");
    expect(en["events.own.intro"]).toContain("only if you chose to be told by phone");
  });
});

/* ------------------------------------------------------------------ */

describe("the pages, the words and the database", () => {
  const NEW_PREFIXES = ["job.parts.", "job.call.", "visit.switch.", "mine.parts", "queue.parts", "history.parts", "history.entry", "next.waiting-parts.", "status.staff.waiting-parts", "status.resident.waiting-parts", "visit.error.switch", "profile.visit.notify.hint", "events.own.intro"];
  const own = (Object.keys(en) as MessageKey[]).filter((key) => NEW_PREFIXES.some((prefix) => key.startsWith(prefix)));

  it("FR-TEC-12: every word of the new boxes comes from the language files, in English and in the Lithuanian draft", () => {
    for (const [name, text] of Object.entries({ jobParts, callStudent, visitCode })) {
      expect(text, name).toContain("useWords()");
      const keys = keysIn(text);
      expect(keys.length, name).toBeGreaterThanOrEqual(5);
      for (const key of keys) {
        expect(en[key as MessageKey], `${name}: ${key}`).toBeTruthy();
        expect(lt[key as MessageKey], `${name}: ${key} (lt)`).toBeTruthy();
      }
      // No sentence is written in the box itself.
      expect(text, name).not.toMatch(/>\s*[A-Z][a-z]+ [a-z]+[^<{]*</);
    }
    expect(own.length).toBe(42);
    for (const key of own) {
      expect(lt[key], key).toBeTruthy();
      expect(lt[key], key).not.toBe(en[key]);
      expect(placeholdersOf(lt[key]), key).toEqual(placeholdersOf(en[key]));
    }
  });
  it("FR-TEC-12: every word made for this step is used on a page or in a rule", () => {
    const all = [screen, jobParts, callStudent, visitCode, studentPage, profilePage, panel, read("app/notifications/screen.tsx"), read("lib/history-words.ts"), read("lib/plain-words.ts")].join("\n");
    // The status words are put together from the shown status ("status.staff." + "waiting-parts").
    const viaValue = (key: string) => key === "status.staff.waiting-parts";
    for (const key of own) expect(all.includes(`"${key}"`) || viaValue(key), key).toBe(true);
    for (const page of ["app/technician/screen.tsx", "app/admin/screen.tsx", "app/warden/reports/screen.tsx"]) expect(read(page), page).toContain("word(\"status.staff\", shownStatus(");
  });
  it("FR-TEC-12: \"Need parts\" and \"Parts arrived\" first ask, and nothing is sent before \"yes\"", () => {
    // Each is called in one place only: inside the change that waits for "yes".
    expect(jobParts.match(/needParts\(/g)).toHaveLength(1);
    expect(jobParts.match(/partsArrived\(/g)).toHaveLength(1);
    expect(jobParts).toContain("apply: () => needParts(id, why, d, tm) });");
    expect(jobParts).toContain("apply: () => partsArrived(id) });");
    expect(jobParts).toContain("<div role=\"alertdialog\" aria-labelledby=\"job-parts-confirm\"");
    expect(jobParts.match(/pending\.apply/g)).toHaveLength(1);
    expect(jobParts).toContain("onClick={() => send(pending.apply)}");
    // The button stays off until the reason is long enough and the time is one the server will take.
    expect(jobParts).toContain("const ready = reason.trim().length >= PARTS_REASON_MIN && !!typed && !fault;");
    expect(jobParts).toContain("disabled={busy || !ready}");
    // The box is on the page in its two places: while the work is in progress, and while the job waits for parts.
    expect(screen.match(/<JobParts key=\{selected\.id\} report=\{selected\} busy=\{busy\} run=\{run\} \/>/g)).toHaveLength(2);
    expect(jobParts).toContain("if (!waiting && report.status !== \"in-progress\") return null;");
  });
  it("FR-TEC-12: every field has a visible label, and every button is at least 44 px tall", () => {
    for (const id of ["job-parts-reason", "job-parts-day", "job-parts-time"]) {
      expect(jobParts, id).toContain(`<label htmlFor="${id}"`);
      expect(jobParts, id).toContain(`id="${id}"`);
    }
    // Every button and link of the new boxes takes its size from the shared button styles, which are 44 px tall.
    for (const [name, text] of Object.entries({ jobParts, callStudent })) {
      const buttons = [...text.matchAll(/<(button|a) [^>]*>/g)].map((m) => m[0]);
      expect(buttons.length, name).toBeGreaterThan(0);
      for (const button of buttons) expect(button, name).toMatch(/btn\.(primary|secondary|ghost)/);
    }
    const switchBox = between(visitCode, "<h4 id=\"visit-switch\"", "</section>");
    for (const button of [...switchBox.matchAll(/<button [^>]*>/g)].map((m) => m[0])) expect(button).toMatch(/btn\.(primary|secondary|ghost)/);
    const ui = read("components/ui.tsx");
    for (const kind of ["primary", "secondary", "ghost"]) expect(between(ui, `  ${kind}:`, "\",\n"), kind).toContain("min-h-11");
  });
  it("FR-TEC-12: the set-up script adds two columns and three kinds of history entry, and changes nothing that exists", () => {
    expect(setup).toContain("date(\"partsNeededAt\"),");
    expect(setup).toContain("text(\"partsNote\", 300),");
    for (const type of ["parts-needed", "parts-arrived", "entry-permission"]) expect(listIn("LOG_TYPES"), type).toContain(type);
    // Every kind of entry the server writes is one the database accepts.
    const written = [...between(server, "export type LogInput = {", "};").matchAll(/"([a-z-]+)"/g)].map((m) => m[1]);
    // Changed on purpose on 2026-12-08 (Group C, item 8): 20, one more than before: "asked-again" (FR-REP-27).
    // Changed on purpose on 2026-12-08 (Group E, item 14): 21, one more: "merged" (FR-REP-29).
    expect(written.length).toBe(21);
    for (const type of written) expect(listIn("LOG_TYPES"), type).toContain(type);
    // A technician's look at a number needs no new column: the event log stores the kind of event as text.
    expect(between(setup, "id: \"security_events\"", "indexes:")).toContain("text(\"type\", 40, true),");
    expect("phone-viewed".length).toBeLessThanOrEqual(40);
  });
});
