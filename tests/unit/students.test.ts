import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import type { Actor } from "../../lib/access";
import { ROLES } from "../../lib/roles";
import { OWNER_VISIBLE_TYPES, SECURITY_EVENT_LABEL, SECURITY_EVENT_TYPES } from "../../lib/security-events";
import { SETTINGS } from "../../lib/settings";
import {
  CHANGE_PASSWORD_PAGE, MUST_CHANGE_LABEL, STUDENT_LIMITS, STUDENT_LIMIT_WINDOW_MS, studentLimitProblem, accountStatusOf, canManageStudents, canUseOwnProfile, contactReasonSchema, dayLabel, moveInputSchema, newStudentSchema,
  noteInputSchema, ownProfileInputSchema, passwordChangeSchema, phoneSchema, placeLine, placementProblem, roommateNames, startingPasswordSchema, studentMatches,
  studentNumberSchema, suspendInputSchema, type StudentRow,
} from "../../lib/students";

const actor = (role: Actor["role"]): Actor => ({ id: `${role}-1`, name: role, role });
const row = (over: Partial<StudentRow> = {}): StudentRow => ({
  id: "s1", name: "Jonas Jonaitis", email: "jonas@example.com", studentNumber: "S-1001", dormitoryId: "dorm-a", dormitoryName: "Dormitory A", roomNumber: "204",
  bedLetter: "A", reports: 2, status: "active", stayEnds: "2027-06-30", ...over,
});
const student = { name: "Jonas Jonaitis", studentNumber: "s-1001", email: " Jonas@Example.com ", password: "starting-password" };
const server = readFileSync("lib/server/students.ts", "utf8");
const between = (text: string, from: string, to: string) => text.slice(text.indexOf(from), text.indexOf(to, text.indexOf(from)));

describe("the student ID", () => {
  it("FR-STU-02: a student ID is stored in capital letters without spaces around it, so two spellings are one ID", () => {
    expect(studentNumberSchema.parse("  s-1001 ")).toBe("S-1001");
    expect(studentNumberSchema.parse("ab/12.c")).toBe("AB/12.C");
  });
  it("FR-STU-02: a student ID has 3 to 20 letters, digits and . / - and nothing else", () => {
    for (const bad of ["", "ab", "x".repeat(21), "S 1001", "-S1", "S#1", "<b>", { $ne: "" }, 1001, null]) expect(studentNumberSchema.safeParse(bad).success, String(bad)).toBe(false);
    expect(studentNumberSchema.safeParse("x".repeat(20)).success).toBe(true);
  });
});

describe("adding a student", () => {
  it("FR-STU-03: a name, a student ID, an e-mail address and a starting password are enough", () => {
    const parsed = newStudentSchema.parse(student);
    expect(parsed).toMatchObject({ name: "Jonas Jonaitis", studentNumber: "S-1001", email: "jonas@example.com" });
    expect(placementProblem(parsed)).toBeNull();
  });
  it("FR-STU-03: each of the four is required", () => {
    for (const missing of ["name", "studentNumber", "email", "password"] as const) {
      const input: Record<string, unknown> = { ...student };
      delete input[missing];
      expect(newStudentSchema.safeParse(input).success, missing).toBe(false);
    }
    expect(newStudentSchema.safeParse({ ...student, email: "not-an-address" }).success).toBe(false);
    expect(newStudentSchema.safeParse({ ...student, password: "short" }).success).toBe(false);
    expect(newStudentSchema.safeParse({ ...student, name: "J" }).success).toBe(false);
  });
  it("FR-STU-03: the telephone, the university and the language may be left empty, and an empty box is nothing", () => {
    const parsed = newStudentSchema.parse({ ...student, phone: "  ", university: "", preferredLanguage: null });
    expect([parsed.phone, parsed.university, parsed.preferredLanguage]).toEqual([null, null, null]);
    expect(newStudentSchema.parse({ ...student, phone: "+370 600 00000", university: " Vilnius University ", preferredLanguage: "lt" })).toMatchObject({ phone: "+370 600 00000", university: "Vilnius University", preferredLanguage: "lt" });
    expect(newStudentSchema.safeParse({ ...student, preferredLanguage: "de" }).success).toBe(false);
    expect(newStudentSchema.safeParse({ ...student, university: "x".repeat(81) }).success).toBe(false);
  });
  it("FR-STU-03: a bed, a move-in day and a contract end need a room, and the contract cannot end before it starts", () => {
    expect(placementProblem({ bedId: "bed-1" })).toBe("Choose the room before the bed.");
    expect(placementProblem({ startDate: "2026-12-01" })).toBe("A move-in day needs a room.");
    expect(placementProblem({ endDate: "2027-06-30" })).toBe("A contract end needs a room.");
    expect(placementProblem({ roomId: "room-1", startDate: "2026-12-01", endDate: "2026-11-30" })).toBe("The contract cannot end before the move-in day.");
    expect(placementProblem({ roomId: "room-1", bedId: "bed-1", startDate: "2026-12-01", endDate: "2026-12-01" })).toBeNull();
  });
  it("SEC-07: a room, a bed and a day that are not what they should be are refused", () => {
    for (const bad of [{ roomId: "a b" }, { bedId: { $ne: "" } }, { roomId: "x".repeat(37) }, { startDate: "1 December" }, { endDate: "2026-13-45x" }]) {
      expect(newStudentSchema.safeParse({ ...student, ...bad }).success, JSON.stringify(bad)).toBe(false);
    }
  });
  it("FR-STU-03: nothing but the fields of the form is read: a role, a status or a flag sent along is dropped", () => {
    const parsed = newStudentSchema.parse({ ...student, role: "admin", status: "active", mustChangePassword: false, suspendedAt: null, labels: ["admin"] });
    for (const extra of ["role", "status", "mustChangePassword", "suspendedAt", "labels"]) expect(extra in parsed, extra).toBe(false);
  });
  it("FR-STU-10: moving a student needs a room, and may name a bed", () => {
    expect(moveInputSchema.safeParse({ roomId: "room-2" }).success).toBe(true);
    expect(moveInputSchema.safeParse({ roomId: "room-2", bedId: null }).success).toBe(true);
    for (const bad of [{}, { roomId: "" }, { roomId: "a b" }, { roomId: "room-2", bedId: "x y" }]) expect(moveInputSchema.safeParse(bad).success).toBe(false);
  });
});

describe("the starting password", () => {
  it("FR-STU-04: the mark for \"must change the password\" is a label a sign-in account can carry beside its role", () => {
    expect(MUST_CHANGE_LABEL).toMatch(/^[a-z0-9]{1,36}$/);
    expect((ROLES as readonly string[]).includes(MUST_CHANGE_LABEL)).toBe(false);
    expect(CHANGE_PASSWORD_PAGE).toBe("/change-password");
  });
  it("FR-STU-04: somebody with a starting password is refused by every server route that asks for a role", () => {
    const session = readFileSync("lib/server/session.ts", "utf8");
    const guard = between(session, "export async function requireCaller", "\n}\n");
    expect(guard).toContain("if (caller.mustChangePassword) return { response: fail(403, MUST_CHANGE_MESSAGE) };");
    // The refusal comes before the role is looked at, so no role is exempt.
    expect(guard.indexOf("caller.mustChangePassword")).toBeLessThan(guard.indexOf("allowed.includes(caller.role)"));
    expect(session).toContain("mustChangePassword: user.labels?.includes(MUST_CHANGE_LABEL) === true");
  });
  it("FR-STU-04: every page sends such a person to the page where the password is replaced", () => {
    const guard = readFileSync("lib/server/page-guard.ts", "utf8");
    expect(guard).toContain("if (caller?.mustChangePassword && path !== CHANGE_PASSWORD_PAGE) redirect(CHANGE_PASSWORD_PAGE);");
    expect(guard.indexOf("caller?.mustChangePassword")).toBeLessThan(guard.indexOf("if (mayOpen(role, path)) return"));
  });
  it("FR-STU-04: every account an administrator creates with a typed password carries the mark", () => {
    expect(readFileSync("app/api/users/route.ts", "utf8")).toContain("labels: [role, MUST_CHANGE_LABEL]");
    expect(server).toContain("labels: [\"student\", MUST_CHANGE_LABEL]");
  });
  it("FR-STU-14: changing a password needs the current one, and the new one must be 8 to 128 characters and different", () => {
    expect(passwordChangeSchema.safeParse({ current: "old-password", next: "new-password" }).success).toBe(true);
    for (const bad of [{ current: "", next: "new-password" }, { current: "old-password", next: "short" }, { current: "same-password", next: "same-password" }, { next: "new-password" }, { current: "old-password", next: "x".repeat(129) }]) {
      expect(passwordChangeSchema.safeParse(bad).success, JSON.stringify(bad).slice(0, 40)).toBe(false);
    }
  });
  it("FR-STU-14: the route counts wrong tries like wrong sign-ins, ends every session, and never writes a password anywhere", () => {
    const route = readFileSync("app/api/auth/password/route.ts", "utf8");
    expect(route).toContain("isSameOrigin(request)");
    expect(route).toContain("recordFailedAttempt(caller.email, attempts)");
    expect(route).toContain("users.deleteSessions({ userId: caller.id })");
    expect(route).toContain("clearSessionCookie()");
    // Neither password is put into a log line, an event or the answer.
    expect(route).not.toMatch(/console\.\w+\([^)]*\b(current|next|password)\b[^)]*\)/);
    // A fixed sentence may say "current password"; the value of either password is never put into a text.
    expect(route).not.toMatch(/\$\{\s*(current|next|parsed\.data)\b/);
    expect(route).toContain("return ok({ changed: true });");
  });
  it("FR-STU-09: a new starting password from an administrator follows the password rule", () => {
    expect(startingPasswordSchema.safeParse({ password: "a-new-start" }).success).toBe(true);
    expect(startingPasswordSchema.safeParse({ password: "short" }).success).toBe(false);
    expect(startingPasswordSchema.safeParse({}).success).toBe(false);
  });
});

describe("what a student may change", () => {
  it("FR-STU-11: a student changes their telephone, their emergency contact and their visit preferences", () => {
    const parsed = ownProfileInputSchema.parse({ phone: "+370 600 00000", emergency: { name: "Ona Jonaitienė", phone: "8 600 11111", relation: "mother" }, entryWhenOut: true, bestVisitTime: " weekdays after 16:00 ", visitNotify: "phone" });
    expect(parsed).toEqual({ phone: "+370 600 00000", emergency: { name: "Ona Jonaitienė", phone: "8 600 11111", relation: "mother" }, entryWhenOut: true, bestVisitTime: "weekdays after 16:00", visitNotify: "phone" });
  });
  it("FR-STU-11: name, e-mail address, student ID, role, room and bed are not the student's to set: they are dropped", () => {
    const parsed = ownProfileInputSchema.parse({ phone: "+370 600 00000", name: "Somebody Else", email: "other@example.com", studentNumber: "X-1", role: "admin", roomId: "room-9", bedId: "bed-9", suspendedAt: null, wardenDormitoryId: "dorm-a" });
    expect(Object.keys(parsed)).toEqual(["phone"]);
  });
  it("FR-STU-11: an empty telephone removes it, and no emergency contact is allowed", () => {
    expect(ownProfileInputSchema.parse({ phone: "", emergency: null })).toEqual({ phone: null, emergency: null });
    expect(ownProfileInputSchema.parse({})).toEqual({});
  });
  it("FR-STU-11: an emergency contact needs a name and a telephone", () => {
    expect(ownProfileInputSchema.safeParse({ emergency: { name: "Ona", phone: "" } }).success).toBe(false);
    expect(ownProfileInputSchema.safeParse({ emergency: { name: "", phone: "8 600 11111" } }).success).toBe(false);
    expect(ownProfileInputSchema.parse({ emergency: { name: "Ona Jonaitienė", phone: "8 600 11111" } }).emergency).toEqual({ name: "Ona Jonaitienė", phone: "8 600 11111", relation: "" });
  });
  it("SEC-07: a telephone number has 6 to 15 digits and only digits, spaces and + ( ) -", () => {
    for (const good of ["860011111", "+370 600 11111", "(8 5) 211 1111", "8-600-11111"]) expect(phoneSchema.safeParse(good).success, good).toBe(true);
    for (const bad of ["12345", "1".repeat(16), "phone me", "8600<script>", "+370 600 11111 ext 2", "", { $ne: "" }]) expect(phoneSchema.safeParse(bad).success, String(bad)).toBe(false);
    expect(phoneSchema.parse("+370   600  11111")).toBe("+370 600 11111");
  });
  it("SEC-07: the visit preferences are a yes or no, at most 80 characters and one of two ways to be told", () => {
    for (const bad of [{ entryWhenOut: "yes" }, { bestVisitTime: "x".repeat(81) }, { visitNotify: "sms" }, { visitNotify: { $ne: "" } }]) expect(ownProfileInputSchema.safeParse(bad).success, JSON.stringify(bad).slice(0, 40)).toBe(false);
  });
});

describe("who may see students and profiles", () => {
  it("FR-STU-01: only an administrator sees the list of students and a student's page", () => {
    for (const role of ROLES) expect(canManageStudents(actor(role)), role).toBe(role === "admin");
  });
  it("FR-STU-11: only a student has a profile of their own to read and change", () => {
    for (const role of ROLES) expect(canUseOwnProfile(actor(role)), role).toBe(role === "student");
  });
  it("FR-STU-11: the profile a student reads and changes is always the caller's own record", () => {
    for (const name of ["getOwnProfile", "updateOwnProfile"]) {
      const body = between(server, `export async function ${name}`, "\n}\n");
      expect(body, name).toContain("studentRow(actor.id)");
      expect(body, name).toContain("if (!canUseOwnProfile(actor)) throw new HttpError(403");
    }
  });
  it("FR-STU-01: a line of the list carries no telephone number and no emergency contact", () => {
    const type = between(readFileSync("lib/students.ts", "utf8"), "export type StudentRow = {", "};");
    expect(type).not.toMatch(/phone|emergency/i);
    expect(between(server, "export async function listStudents", "\n}\n")).not.toMatch(/readSecret|decryptField|phoneEnc|emergencyEnc/);
  });
});

describe("the telephone and the emergency contact", () => {
  it("FR-STU-06: a student's page says only whether they are stored; it never reads the values", () => {
    const body = between(server, "export async function getStudent", "\n}\n");
    expect(body).toContain("contact: { hasPhone: !!row.phoneEnc, hasEmergency: !!row.emergencyEnc }");
    expect(body).not.toMatch(/readSecret|readEmergency|decryptField/);
  });
  it("FR-STU-06: an administrator must give a reason of at least 10 characters to see them", () => {
    expect(contactReasonSchema.safeParse({ reason: "The student is in hospital and the family must be told." }).success).toBe(true);
    for (const bad of [{}, { reason: "" }, { reason: "because" }, { reason: "         x" }, { reason: "x".repeat(301) }, { reason: { $ne: "" } }]) expect(contactReasonSchema.safeParse(bad).success, JSON.stringify(bad).slice(0, 30)).toBe(false);
  });
  it("FR-STU-06: the look is written to the log before anything is returned, with the reason and the student as the person it concerns", () => {
    const body = between(server, "export async function revealContact", "\n}\n");
    expect(body.indexOf("requireAdmin(actor)")).toBeLessThan(body.indexOf("recordEvent("));
    expect(body.indexOf("recordEvent(")).toBeLessThan(body.indexOf("return { phone:"));
    // In a transaction: a failed write fails the request, so a look that is not recorded does not happen.
    expect(body).toContain("await inTransaction(async (transactionId) => {");
    expect(body).toContain("}, request, transactionId);");
    expect(body).toContain("type: \"contact-viewed\"");
    expect(body).toContain("subjectId: row.$id");
    expect(body).toContain("detail: `Reason given: ${reason}`");
  });
  it("FR-STU-06: the student can read that somebody looked", () => {
    expect(OWNER_VISIBLE_TYPES).toContain("contact-viewed");
    expect(SECURITY_EVENT_TYPES).toContain("contact-viewed");
    expect(SECURITY_EVENT_LABEL["contact-viewed"]).toMatch(/emergency contact/i);
  });
  it("FR-STU-06: both values are stored encrypted, each bound to its own student and field", () => {
    expect(server).toContain("phoneEnc: encryptField(input.phone, phoneContext(userId))");
    expect(server).toContain("encryptField(JSON.stringify(input.emergency), emergencyContext(row.$id))");
    expect(server).toContain("const phoneContext = (studentId: string) => `users.phone.${studentId}`;");
    expect(server).toContain("const emergencyContext = (studentId: string) => `users.emergency.${studentId}`;");
    // The plain values are never written to a profile row.
    expect(server).not.toMatch(/data: \{[^}]*\bphone: /);
  });
});

describe("limits against misuse", () => {
  it("SEC-13: the three limits come from the settings file and are counted over one hour", () => {
    expect(STUDENT_LIMITS).toEqual({ students: SETTINGS.studentsAddedPerHour, notes: SETTINGS.staffNotesPerHour, contactLooks: SETTINGS.contactLooksPerHour });
    expect(STUDENT_LIMIT_WINDOW_MS).toBe(60 * 60 * 1000);
    for (const value of Object.values(STUDENT_LIMITS)) expect(Number.isInteger(value) && value > 0).toBe(true);
  });
  it("SEC-13: below a limit there is no refusal; at the limit there is one, in words", () => {
    for (const kind of ["students", "notes", "contactLooks"] as const) {
      expect(studentLimitProblem(kind, 0)).toBeNull();
      expect(studentLimitProblem(kind, STUDENT_LIMITS[kind] - 1)).toBeNull();
      expect(studentLimitProblem(kind, STUDENT_LIMITS[kind])).toMatch(/^At most \d+ .+ in one hour\. Please try again later\.$/);
      expect(studentLimitProblem(kind, STUDENT_LIMITS[kind] + 5)).not.toBeNull();
    }
    expect(studentLimitProblem("contactLooks", SETTINGS.contactLooksPerHour)).toBe(`At most ${SETTINGS.contactLooksPerHour} looks at contact details are allowed in one hour. Please try again later.`);
  });
  it("SEC-13: adding a student, adding a note, looking at contact details and moving a student are each counted on the server before anything is written", () => {
    const before = (name: string, check: string, write: string) => {
      const body = between(server, `export async function ${name}`, "\n}\n");
      expect(body, name).toContain(check);
      expect(body.indexOf(check), name).toBeLessThan(body.indexOf(write));
    };
    before("createStudent", "await checkLimit(\"students\", actor, request);", "users.create(");
    before("addNote", "await checkLimit(\"notes\", actor);", "tablesDB.createRow(");
    before("revealContact", "await checkLimit(\"contactLooks\", actor, request);", "recordEvent(");
    // The count is of stored rows, by the server's own clock.
    const check = between(server, "async function checkLimit", "\n}\n");
    expect(check).toContain("Query.greaterThan(\"createdAt\", since)");
    expect(check).toContain("throw new HttpError(429, problem);");
    const move = readFileSync("lib/server/accommodation.ts", "utf8");
    const moveBody = between(move, "export async function moveResident", "\n}\n");
    expect(moveBody.indexOf("await checkCreationLimit(\"allocations\");")).toBeGreaterThan(-1);
    expect(moveBody.indexOf("await checkCreationLimit(\"allocations\");")).toBeLessThan(moveBody.indexOf("inTransaction("));
  });
});

describe("notes and suspension", () => {
  it("FR-STU-07: a note has 3 to 1000 characters", () => {
    expect(noteInputSchema.parse({ text: "  Third heating report this term.  " })).toEqual({ text: "Third heating report this term." });
    for (const bad of [{}, { text: "" }, { text: "ab" }, { text: "x".repeat(1001) }]) expect(noteInputSchema.safeParse(bad).success).toBe(false);
  });
  it("FR-STU-07: notes are only added: the application has nothing that changes or removes one", () => {
    expect(server.match(/\.\.\.notes,/g)).toHaveLength(1);
    expect(between(server, "export async function addNote", "\n}\n")).toContain("tablesDB.createRow({ ...notes,");
    expect(server).not.toMatch(/(updateRow|deleteRow)\(\{ \.\.\.notes/);
  });
  it("FR-STU-08: suspending needs a reason in words; reactivating needs none", () => {
    expect(suspendInputSchema.safeParse({ suspended: true, reason: "Repeated damage to the kitchen." }).success).toBe(true);
    expect(suspendInputSchema.safeParse({ suspended: false }).success).toBe(true);
    for (const bad of [{ suspended: true }, { suspended: true, reason: "  " }, { suspended: "yes", reason: "Damage" }, { reason: "Damage" }, { suspended: true, reason: "x".repeat(201) }]) expect(suspendInputSchema.safeParse(bad).success).toBe(false);
  });
  it("FR-STU-08: a suspended account cannot sign in and loses its sessions; the event log names who did it", () => {
    const body = between(server, "export async function setSuspended", "\n}\n");
    expect(body).toContain("users.updateStatus({ userId: row.$id, status: !input.suspended })");
    expect(body).toContain("if (input.suspended) await users.deleteSessions({ userId: row.$id })");
    expect(body).toContain("\"account-suspended\" : \"account-reactivated\"");
    // If the record cannot be written, the sign-in account goes back to what it was: the two never disagree.
    expect(body).toContain("await users.updateStatus({ userId: row.$id, status: input.suspended }).catch(() => {});");
    expect(body.indexOf("status: input.suspended })")).toBeLessThan(body.indexOf("recordEvent("));
    // No stay is touched: the room and the bed stay as they are.
    expect(body).not.toMatch(/updateRow\(\{ \.\.\.allocations/);
  });
  it("FR-STU-09: a new starting password signs the student out everywhere and sets the mark again", () => {
    const body = between(server, "export async function setStartingPassword", "\n}\n");
    expect(body).toContain("users.updatePassword({ userId: row.$id, password })");
    expect(body).toContain("labels: [\"student\", MUST_CHANGE_LABEL]");
    expect(body).toContain("users.deleteSessions({ userId: row.$id })");
    expect(body).not.toMatch(/detail: [^,}]*password\b[^"]/);
  });
});

describe("the state of an account", () => {
  it("FR-STU-13: a student with a room is active, and so is a new student who has none yet", () => {
    expect(accountStatusOf({ suspended: false, hasStay: true, hadStay: true })).toBe("active");
    expect(accountStatusOf({ suspended: false, hasStay: false, hadStay: false })).toBe("active");
  });
  it("FR-STU-13: a student who had a room and has none now or coming has moved out", () => {
    expect(accountStatusOf({ suspended: false, hasStay: false, hadStay: true })).toBe("moved-out");
  });
  it("FR-STU-13: suspended comes first, whatever the room says", () => {
    for (const hasStay of [true, false]) for (const hadStay of [true, false]) expect(accountStatusOf({ suspended: true, hasStay, hadStay })).toBe("suspended");
  });
});

describe("what is shown", () => {
  it("FR-STU-01: where a student lives reads as in the owner's list", () => {
    expect(placeLine(row())).toBe("Dormitory A · 204, bed A");
    expect(placeLine(row({ bedLetter: null }))).toBe("Dormitory A · 204");
    expect(placeLine(row({ roomNumber: null, dormitoryName: null, bedLetter: null }))).toBe("");
  });
  it("FR-STU-01: the list is searched by name, student ID, room number and e-mail address, whatever the case", () => {
    for (const q of ["jonai", "s-1001", "204", "JONAS@EXAMPLE", "  jonas  "]) expect(studentMatches(row(), { q }), q).toBe(true);
    expect(studentMatches(row(), { q: "petras" })).toBe(false);
    expect(studentMatches(row({ studentNumber: null, roomNumber: null }), { q: "204" })).toBe(false);
  });
  it("FR-STU-01: the list is narrowed to one dormitory and to one state of account", () => {
    expect(studentMatches(row(), { dormitoryId: "dorm-a", status: "active" })).toBe(true);
    expect(studentMatches(row(), { dormitoryId: "dorm-b" })).toBe(false);
    expect(studentMatches(row({ status: "suspended" }), { status: "active" })).toBe(false);
    expect(studentMatches(row(), { status: "", dormitoryId: "", q: "" })).toBe(true);
  });
  it("FR-STU-05: a day reads \"30 Jun 2027\", and a calendar day is not moved by a time zone", () => {
    expect(dayLabel("2027-06-30")).toBe("30 Jun 2027");
    expect(dayLabel("2026-01-01")).toBe("1 Jan 2026");
    expect(dayLabel("2026-11-29T22:30:00.000Z")).toBe("30 Nov 2026"); // half past midnight in Vilnius
    expect(dayLabel(null)).toBe("");
    expect(dayLabel("not a day")).toBe("");
  });
  it("FR-STU-12: roommates are the other people living in the same room today, by name", () => {
    const stays = [
      { residentId: "s1", roomId: "room-1", current: true }, { residentId: "s2", roomId: "room-1", current: true },
      { residentId: "s3", roomId: "room-1", current: false }, { residentId: "s4", roomId: "room-2", current: true },
    ];
    const nameOf = (id: string) => ({ s2: "Petras Petraitis", s3: "Moved Out", s4: "Next Door" })[id] ?? id;
    expect(roommateNames(stays, "s1", nameOf)).toEqual(["Petras Petraitis"]);
    expect(roommateNames(stays, "s4", nameOf)).toEqual([]);
    expect(roommateNames(stays, "s3", nameOf)).toEqual([]); // no room today, so no roommates
  });
  it("FR-STU-12: what a student is told about a roommate is a name and nothing else", () => {
    const body = between(server, "export async function getOwnProfile", "\n}\n");
    expect(body).toContain("roommates: stay.roommates.map((r) => r.name)");
  });
});
