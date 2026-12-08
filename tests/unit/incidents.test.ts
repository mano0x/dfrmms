import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import type { Actor } from "../../lib/access";
import {
  INCIDENTS_PER_HOUR, INCIDENT_ACTION_MAX, INCIDENT_DAYS_BACK, INCIDENT_REPLIES_MAX, INCIDENT_REPLY_MAX, INCIDENT_STUDENTS_MAX, INCIDENT_WHAT_MAX, canReadOwnIncidents, canRecordIncident, earliestIncidentDay,
  happenedOnProblem, incidentDayLabel, incidentInputSchema, incidentReplySchema, isConcerned, recordLimitProblem, recordedDetail, repliedDetail, replyProblem,
} from "../../lib/incidents";
import { en, placeholdersOf, type MessageKey } from "../../lib/messages/en";
import { lt } from "../../lib/messages/lt";
import { ROLES, tabsFor, type Role } from "../../lib/roles";

const read = (path: string) => readFileSync(path, "utf8").replace(/\r\n/g, "\n");
const actor = (role: Actor["role"], dormitoryId?: string): Actor => ({ id: "u1", name: "Somebody", role, dormitoryId });
const tabsOf = (role: Role) => tabsFor(role).flatMap((group) => group.tabs);
const ON = "2026-12-10";
const input = { roomId: "room-204", allocationIds: ["stay-1", "stay-2"], happenedOn: ON, what: "Loud music after midnight in the room.", action: "Spoken warning." };

describe("incidents: the warden records what happened", () => {
  it("FR-WAR-15: only a warden who has a dormitory records an incident", () => {
    for (const role of ROLES) expect(canRecordIncident(actor(role, "dorm-a")), role).toBe(role === "warden");
    expect(canRecordIncident(actor("warden"))).toBe(false);
    expect(read("app/api/incidents/route.ts").match(/requireCaller\(request, \["warden"\]\)/g)).toHaveLength(2);
    expect(read("app/warden/incidents/page.tsx")).toContain("requirePage(\"/warden/incidents\")");
  });
  it("FR-WAR-15: an incident has the room, the students, the day, what happened and the action taken", () => {
    expect(incidentInputSchema.safeParse(input).success).toBe(true);
    expect(incidentInputSchema.parse({ ...input, what: `  ${input.what}  `, action: `  ${input.action}  ` })).toEqual(input);
    for (const bad of [
      { roomId: "" }, { roomId: "../x" }, { allocationIds: [] }, { allocationIds: "stay-1" }, { allocationIds: Array.from({ length: INCIDENT_STUDENTS_MAX + 1 }, (_, i) => `stay-${i}`) },
      { happenedOn: "10.12.2026" }, { what: "Too short" }, { what: "x".repeat(INCIDENT_WHAT_MAX + 1) }, { action: "no" }, { action: "x".repeat(INCIDENT_ACTION_MAX + 1) },
    ]) expect(incidentInputSchema.safeParse({ ...input, ...bad }).success, JSON.stringify(bad).slice(0, 60)).toBe(false);
    // Whatever else a request carries is dropped: the dormitory, the students' accounts and who records are the server's to know.
    expect(incidentInputSchema.parse({ ...input, dormitoryId: "d9", studentIds: "s9", createdById: "w9" })).toEqual(input);
  });
  it("FR-WAR-15: the day is not in the future and at most 30 days back", () => {
    expect(INCIDENT_DAYS_BACK).toBe(30);
    expect(happenedOnProblem(ON, ON)).toBeNull();
    expect(happenedOnProblem("2026-12-11", ON)).toBe("The day of an incident cannot be in the future.");
    expect(earliestIncidentDay(ON)).toBe("2026-11-10");
    expect(happenedOnProblem("2026-11-10", ON)).toBeNull();
    expect(happenedOnProblem("2026-11-09", ON)).toBe("An incident can be recorded at most 30 days after it happened.");
  });
  it("FR-WAR-15: the students are found from the stays of the chosen room, never taken from the request", () => {
    const server = read("lib/server/incidents.ts");
    const fn = server.slice(server.indexOf("export async function recordIncident("), server.indexOf("export async function myIncidents("));
    expect(fn).toContain("const room = rooms.find((r) => r.id === input.roomId);");
    expect(fn).toContain("if (!room) throw new HttpError(404, ROOM_NOT_FOUND);");
    expect(fn).toContain("room.residents.find((resident) => resident.allocationId === allocationId)");
    expect(fn).toContain("if (chosen.some((resident) => !resident)) throw new HttpError(409,");
    expect(fn).toContain("const studentIds = [...new Set(chosen.map((resident) => resident!.residentId))];");
  });
  it("FR-WAR-15: an incident is saved with its log entry and the notices together, and is never changed or deleted", () => {
    const server = read("lib/server/incidents.ts");
    const fn = server.slice(server.indexOf("export async function recordIncident("), server.indexOf("export async function myIncidents("));
    expect(fn).toContain("await inTransaction(async (transactionId) => {");
    expect(fn).toContain("permissions: []");
    expect(fn).toContain("type: \"incident-recorded\"");
    expect(server).not.toMatch(/updateRow|deleteRow/);
    // The log and the notice say that there is something to read, never what happened.
    expect(recordedDetail("Dormitory A · Room 204", 2)).toBe("Incident recorded for Dormitory A · Room 204; students concerned: 2.");
    expect(fn).toContain("title: \"The warden recorded an incident\", body: \"It concerns you. Open it to read it and to reply.\"");
    expect(fn).not.toMatch(/detail: [^,]*input\.what|body: [^,]*input\.what/);
  });
  it("FR-WAR-15: at most 30 incidents of one warden in an hour", () => {
    expect(INCIDENTS_PER_HOUR).toBe(30);
    expect(recordLimitProblem(29)).toBeNull();
    expect(recordLimitProblem(30)).toBe("At most 30 incidents can be recorded in an hour. Please try again later.");
    expect(read("lib/server/incidents.ts")).toContain("return oneAtATime(\"incident\", actor.id, async () => {");
  });
  it("FR-WAR-15: the form has a label for every field, and recording first asks", () => {
    const page = read("app/warden/incidents/screen.tsx");
    for (const field of ["incident-room", "incident-day", "incident-what", "incident-action"]) expect(page, field).toContain(`htmlFor="${field}"`);
    expect(page).toContain("<legend className=\"mb-1.5 block text-sm font-medium text-ink\">{t(\"incidents.field.students\")}");
    expect(page).toContain("if (ready && !busy) setAsking(true);");
    expect(page.match(/<ConfirmAsk/g)).toHaveLength(1);
    expect(page.match(/recordIncident\(/g)).toHaveLength(1);
    expect(en["incidents.send.confirm.note"]).toContain("cannot be changed or deleted");
    expect(tabsOf("warden").map((tab) => tab.href)).toContain("/warden/incidents");
  });
  it("FR-WAR-17: a warden gets only the incidents of their own dormitory, with names and never an account ID", () => {
    const server = read("lib/server/incidents.ts");
    const board = server.slice(server.indexOf("export async function incidentBoard("), server.indexOf("export async function recordIncident("));
    expect(board).toContain("if (!canRecordIncident(actor) || !actor.dormitoryId) throw new HttpError(403, NO_PERMISSION);");
    expect(board).toContain("rows.map(toStored).filter((incident) => incident.dormitoryId === dormitoryId);");
    expect(board).toContain("students: incident.studentIds.map((studentId) => names.get(studentId) ?? null)");
    expect(board).not.toMatch(/studentIds: incident\.studentIds|createdById: |studentId: reply\.studentId|residentId: /);
  });
});

describe("incidents: the student concerned reads and replies", () => {
  it("FR-WAR-16: only a student reads the incidents that name them", () => {
    for (const role of ROLES) expect(canReadOwnIncidents(actor(role)), role).toBe(role === "student");
    expect(read("app/api/incidents/mine/route.ts")).toContain("requireCaller(request, [\"student\"])");
    expect(read("app/api/incidents/[id]/reply/route.ts")).toContain("requireCaller(request, [\"student\"])");
    expect(read("app/student/incidents/page.tsx")).toContain("requirePage(\"/student/incidents\")");
    expect(isConcerned({ studentIds: ["s1", "s2"] }, "s1")).toBe(true);
    // A part of an ID is not the ID.
    expect(isConcerned({ studentIds: ["test-student12"] }, "test-student1")).toBe(false);
    expect(isConcerned({ studentIds: [] }, "s1")).toBe(false);
  });
  it("FR-WAR-16: the student does not learn who else is named, who recorded it, or what others replied", () => {
    const server = read("lib/server/incidents.ts");
    const fn = server.slice(server.indexOf("export async function myIncidents("), server.indexOf("export async function replyToIncident("));
    // The query finds a part of a text; the exact check decides.
    expect(fn).toContain("const incidents = rows.map(toStored).filter((incident) => isConcerned(incident, actor.id));");
    expect(fn).toContain("const replies = own.rows.map(toReply).filter((reply) => reply.studentId === actor.id);");
    expect(fn).toContain("others: incident.studentIds.length - 1");
    const answer = fn.slice(fn.indexOf("return {"));
    expect(answer).not.toMatch(/studentIds: |createdById|recordedByName|studentName|names\.get/);
    const page = read("app/student/incidents/screen.tsx");
    expect(page).toContain("{incident.others > 0 && <p className=\"mt-1 text-xs text-ink-2\">{t(\"incidents.my.others\", { count: incident.others })}</p>}");
  });
  it("FR-WAR-16: a reply is 2 to 500 characters and nothing else", () => {
    expect(incidentReplySchema.parse({ text: "  I was not in the room that night.  " })).toEqual({ text: "I was not in the room that night." });
    expect(incidentReplySchema.safeParse({ text: "x" }).success).toBe(false);
    expect(incidentReplySchema.safeParse({ text: "x".repeat(INCIDENT_REPLY_MAX + 1) }).success).toBe(false);
    expect(incidentReplySchema.safeParse({}).success).toBe(false);
    expect(incidentReplySchema.parse({ text: "My reply.", studentId: "s9", incidentId: "i9" })).toEqual({ text: "My reply." });
  });
  it("FR-WAR-16: a student replies at most 3 times to one incident", () => {
    expect(INCIDENT_REPLIES_MAX).toBe(3);
    expect(replyProblem(2)).toBeNull();
    expect(replyProblem(3)).toBe("You can reply at most 3 times to one incident. Please talk to the warden.");
    const server = read("lib/server/incidents.ts");
    expect(server).toContain("return oneAtATime(\"incident-reply\", actor.id, async () => {");
    expect(server).toContain("repliesLeft: Math.max(0, INCIDENT_REPLIES_MAX - mine.length)");
  });
  it("FR-WAR-16: an incident that does not name the caller is \"not found\"; a reply is saved with its log entry and tells the wardens without the text", () => {
    const server = read("lib/server/incidents.ts");
    const fn = server.slice(server.indexOf("export async function replyToIncident("));
    expect(fn).toContain("if (!isConcerned(incident, actor.id)) throw new HttpError(404, NOT_FOUND);");
    expect(fn).toContain("data: { incidentId: incident.id, studentId: actor.id, text, createdAt: at }");
    expect(fn).toContain("await inTransaction(async (transactionId) => {");
    expect(fn).toContain("type: \"incident-replied\"");
    expect(fn).toContain("title: \"A student replied to an incident\", body: `${incident.place}.`");
    expect(repliedDetail("Dormitory A · Room 204")).toBe("A student concerned replied to an incident of Dormitory A · Room 204.");
  });
  it("FR-WAR-16: the student's page is opened from My profile, the reply has a label, and sending first asks", () => {
    expect(read("app/student/profile/screen.tsx")).toContain("<Link href=\"/student/incidents\"");
    const page = read("app/student/incidents/screen.tsx");
    expect(page).toContain("<label htmlFor={`incident-reply-${incident.id}`}");
    expect(page.match(/<ConfirmAsk/g)).toHaveLength(1);
    expect(page.match(/replyToIncident\(/g)).toHaveLength(1);
    expect(page).toContain("if (ready && !busy) { setNote(null); setAsking(incident.id); }");
    expect(en["incidents.my.reply.confirm.note"]).toBe("It cannot be changed or taken back.");
  });
  it("FR-UX-04: every text of incidents exists in English and Lithuanian, with the same placeholders", () => {
    const sources = [read("app/warden/incidents/screen.tsx"), read("app/student/incidents/screen.tsx"), read("app/student/profile/screen.tsx")].join("\n");
    const keys = [...new Set([...sources.matchAll(/"((?:profile\.)?incidents\.[A-Za-z.]+)"/g)].map((m) => m[1]))];
    expect(keys.length).toBeGreaterThanOrEqual(45);
    for (const key of keys) {
      expect(en[key as MessageKey], key).toBeTruthy();
      expect(lt[key as MessageKey], key).toBeTruthy();
      expect(placeholdersOf(lt[key as MessageKey]), key).toEqual(placeholdersOf(en[key as MessageKey]));
    }
    expect(incidentDayLabel("2026-12-10")).toBe("10 December 2026");
    expect(incidentDayLabel("2026-12-10", "lt-LT")).toContain("2026");
    expect(incidentDayLabel("not a day")).toBe("");
  });
});
