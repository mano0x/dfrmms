import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import type { Actor } from "../../lib/access";
import {
  GUEST_DAYS_AHEAD, GUEST_MARKS_PER_HOUR, GUEST_NAME_MAX, GUEST_REASON_MAX, GUEST_REGISTRATIONS_PER_DAY, GUEST_STATUSES, STUDENT_GUEST_ACTIONS, WARDEN_GUEST_ACTIONS, afterAgreement, answeredDetail,
  canRegisterGuest, canRunGuests, cancelProblem, decidedDetail, doorDetail, groupForWarden, guestActionSchema, guestDayLabel, guestInputSchema, guestTimeProblem, isAskedRoommate, isInside, isOver, isTime,
  joinIds, lastDayOf, markLimitProblem, mayUseGuestAction, parseIds, plusDays, registeredDetail, registrationLimitProblem, roommateProblem, roommatesWaitedFor, shouldHaveLeft, startStatus, wardenProblem,
} from "../../lib/guests";
import { en, placeholdersOf, type MessageKey } from "../../lib/messages/en";
import { lt } from "../../lib/messages/lt";
import { ROLES, mayOpen, tabsFor, type Role } from "../../lib/roles";
import { SECURITY_EVENT_LABEL, SECURITY_EVENT_TYPES } from "../../lib/security-events";

const read = (path: string) => readFileSync(path, "utf8").replace(/\r\n/g, "\n");
const actor = (role: Actor["role"], dormitoryId?: string): Actor => ({ id: "u1", name: "Somebody", role, dormitoryId });
const tabsOf = (role: Role) => tabsFor(role).flatMap((group) => group.tabs);
const ON = "2026-12-10";
const input = { guestName: "Jonas Jonaitis", date: ON, from: "14:00", until: "18:00", overnight: false };
const visit = { status: "approved", visitDate: ON, overnight: false, untilTime: "18:00", checkedInAt: null as string | null, checkedOutAt: null as string | null };
const asked = { status: "waiting-roommate", roommateIds: ["r1", "r2"], agreedIds: [] as string[] };

describe("guests: the student registers a guest", () => {
  it("FR-WAR-09: only a student registers a guest", () => {
    for (const role of ROLES) expect(canRegisterGuest(actor(role)), role).toBe(role === "student");
    expect(read("app/api/guests/mine/route.ts")).toContain("requireCaller(request, [\"student\"])");
    const route = read("app/api/guests/route.ts");
    expect(route.slice(route.indexOf("export async function POST"))).toContain("requireCaller(request, [\"student\"])");
  });
  it("FR-WAR-09: the form gives the name, the day, from, until and overnight or not, and nothing else", () => {
    expect(guestInputSchema.safeParse(input).success).toBe(true);
    expect(guestInputSchema.parse({ ...input, guestName: "  Jonas Jonaitis  " }).guestName).toBe("Jonas Jonaitis");
    for (const bad of [{ guestName: "J" }, { guestName: "x".repeat(GUEST_NAME_MAX + 1) }, { date: "10.12.2026" }, { date: "2026-02-30" }, { from: "25:00" }, { from: "9:00" }, { until: "18.00" }, { overnight: "yes" }, { overnight: undefined }]) {
      expect(guestInputSchema.safeParse({ ...input, ...bad }).success, JSON.stringify(bad)).toBe(false);
    }
    // Whatever else a request carries is dropped: who the host is, where they live and the state are the server's to know.
    expect(guestInputSchema.parse({ ...input, hostId: "s2", roomId: "r9", dormitoryId: "d9", status: "approved", roommateIds: "" })).toEqual(input);
    expect(isTime("00:00") && isTime("23:59")).toBe(true);
    expect(isTime("24:00") || isTime("7:30") || isTime(730)).toBe(false);
  });
  it("FR-WAR-09: a guest is registered before the visit: not for a past day, not for a time that has passed, at most 30 days ahead", () => {
    expect(guestTimeProblem(input, ON, "09:00")).toBeNull();
    expect(guestTimeProblem({ ...input, date: "2026-12-09" }, ON, "09:00")).toBe("The day of the visit cannot be in the past.");
    expect(GUEST_DAYS_AHEAD).toBe(30);
    expect(guestTimeProblem({ ...input, date: plusDays(ON, 30) }, ON, "09:00")).toBeNull();
    expect(guestTimeProblem({ ...input, date: plusDays(ON, 31) }, ON, "09:00")).toBe("A visit can be registered at most 30 days ahead.");
    expect(guestTimeProblem({ ...input, until: "14:00" }, ON, "09:00")).toContain("The visit must end after it starts.");
    expect(guestTimeProblem(input, ON, "18:00")).toBe("This time has already passed. A guest is registered before the visit.");
    // Tomorrow the time of today does not matter.
    expect(guestTimeProblem({ ...input, date: plusDays(ON, 1) }, ON, "23:00")).toBeNull();
    // An overnight guest leaves on the next day, so "until" may be earlier than "from".
    expect(guestTimeProblem({ ...input, from: "20:00", until: "09:00", overnight: true }, ON, "21:00")).toBeNull();
    expect(plusDays("2026-12-31", 1)).toBe("2027-01-01");
  });
  it("FR-WAR-09: at most 5 registrations of one student in 24 hours", () => {
    expect(GUEST_REGISTRATIONS_PER_DAY).toBe(5);
    expect(registrationLimitProblem(4)).toBeNull();
    expect(registrationLimitProblem(5)).toBe("At most 5 guests can be registered in 24 hours. Please try again later.");
    const server = read("lib/server/guests.ts");
    const fn = server.slice(server.indexOf("export async function registerGuest("), server.indexOf("export async function myGuests("));
    expect(fn).toContain("return oneAtATime(\"guest\", actor.id, async () => {");
    expect(fn).toContain("type: \"rate-limited\", outcome: \"refused\"");
    expect(fn).toContain("throw new HttpError(429, over);");
  });
  it("FR-WAR-09: the host and the room come from the server's records, and the visit is saved with its log entry and notices together", () => {
    const server = read("lib/server/guests.ts");
    const fn = server.slice(server.indexOf("export async function registerGuest("), server.indexOf("export async function myGuests("));
    expect(fn).toContain("const residence = await residenceFor(actor.id);");
    expect(fn).toContain("if (!residence) throw new HttpError(409, NO_ROOM);");
    expect(fn).toContain("hostId: actor.id, dormitoryId: residence.dormitoryId, roomId: residence.roomId, place,");
    expect(fn).toContain("await inTransaction(async (transactionId) => {");
    expect(fn).toContain("permissions: []");
    expect(fn).toContain("type: \"guest-registered\"");
    // A notice says the day and the place, never the guest's name.
    expect(fn).not.toMatch(/notify\([^)]*guestName/);
    expect(registeredDetail(ON, false)).toBe("Guest registered for 2026-12-10.");
    expect(registeredDetail(ON, true)).toBe("Guest registered for 2026-12-10, overnight.");
  });
  it("FR-WAR-09: the student gets only their own visits, without the ID of any account, and cancels before the guest is checked in", () => {
    const server = read("lib/server/guests.ts");
    expect(server).toContain("const visits = own.rows.map(toStored).filter((v) => v.hostId === actor.id).map(forHost);");
    const forHost = server.slice(server.indexOf("const forHost = "), server.indexOf("/** Register a guest."));
    expect(forHost).not.toMatch(/hostId|roommateIds|agreedIds|decidedById|checkedInById|dormitoryId|roomId/);
    expect(cancelProblem(visit)).toBeNull();
    expect(cancelProblem({ ...visit, status: "waiting-warden" })).toBeNull();
    expect(cancelProblem({ ...visit, status: "refused" })).toBe("This visit is already refused or cancelled.");
    expect(cancelProblem({ ...visit, status: "cancelled" })).toBe("This visit is already refused or cancelled.");
    expect(cancelProblem({ ...visit, checkedInAt: "2026-12-10T12:00:00.000Z" })).toBe("The guest has already been checked in.");
    // Somebody else's visit is "not found".
    expect(server).toContain("if (visit.hostId !== actor.id) throw new HttpError(404, NOT_FOUND);");
    expect(answeredDetail("cancel", ON)).toBe("The visit of 2026-12-10 was cancelled by the host.");
  });
  it("FR-WAR-09: the student's page has the form with labels, and every change first asks", () => {
    const page = read("app/student/guests/screen.tsx");
    for (const field of ["guest-name", "guest-date", "guest-from", "guest-until"]) expect(page, field).toContain(`htmlFor="${field}"`);
    expect(page).toContain("if (ready && !busy) setSending(true);");
    expect(page.match(/<ConfirmAsk/g)).toHaveLength(3);
    expect(page.match(/registerGuest\(/g)).toHaveLength(1);
    expect(page.match(/actOnGuest\(/g)).toHaveLength(1);
    expect(read("app/student/guests/page.tsx")).toContain("requirePage(\"/student/guests\")");
    expect(tabsOf("student").map((tab) => tab.href)).toContain("/student/guests");
    const ask = read("components/ConfirmAsk.tsx");
    expect(ask).toContain("role=\"alertdialog\" aria-labelledby={id}");
    expect(ask).toContain("t(\"queue.confirm.cancel\")");
  });
});

describe("guests: an overnight stay needs the roommates", () => {
  it("FR-WAR-10: an overnight stay in a shared room waits for the roommates; everything else goes to the warden", () => {
    expect(startStatus(true, 2)).toBe("waiting-roommate");
    expect(startStatus(true, 0)).toBe("waiting-warden");
    expect(startStatus(false, 2)).toBe("waiting-warden");
    expect([...GUEST_STATUSES]).toEqual(["waiting-roommate", "waiting-warden", "approved", "refused", "cancelled"]);
    const server = read("lib/server/guests.ts");
    // The roommates are read from the stays of the room, never taken from the request.
    expect(server).toContain("const roommates = await roommateIdsOf(actor.id, residence.roomId);");
    expect(read("lib/server/dormitory-people.ts")).toContain("stay.roomId === roomId && isCurrent(stay, on) && stay.residentId !== studentId");
  });
  it("FR-WAR-10: the visit goes to the warden only when every roommate has agreed", () => {
    expect(roommatesWaitedFor(asked)).toBe(2);
    const first = afterAgreement(asked, "r1");
    expect(first).toEqual({ agreedIds: ["r1"], status: "waiting-roommate" });
    expect(roommatesWaitedFor({ ...asked, ...first })).toBe(1);
    expect(afterAgreement({ ...asked, agreedIds: ["r1"] }, "r2")).toEqual({ agreedIds: ["r1", "r2"], status: "waiting-warden" });
    // Agreeing twice does not count twice.
    expect(afterAgreement({ ...asked, agreedIds: ["r1"] }, "r1")).toEqual({ agreedIds: ["r1"], status: "waiting-roommate" });
    expect(roommatesWaitedFor({ ...asked, status: "waiting-warden" })).toBe(0);
  });
  it("FR-WAR-10: only a roommate who was asked answers, once, and while the visit still waits", () => {
    expect(isAskedRoommate(asked, "r1")).toBe(true);
    expect(isAskedRoommate(asked, "someone-else")).toBe(false);
    expect(roommateProblem(asked, "r1")).toBeNull();
    expect(roommateProblem({ ...asked, agreedIds: ["r1"] }, "r1")).toBe("You have already agreed.");
    for (const status of ["waiting-warden", "approved", "refused", "cancelled"]) expect(roommateProblem({ ...asked, status }, "r1")).toBe("This visit no longer waits for a roommate's answer.");
    const server = read("lib/server/guests.ts");
    // For the host and for anybody who was not asked the visit is "not found".
    expect(server).toContain("if (visit.hostId === actor.id || !isAskedRoommate(visit, actor.id)) throw new HttpError(404, NOT_FOUND);");
  });
  it("FR-WAR-10: one roommate who does not agree refuses the visit, and the host is told without a name", () => {
    const server = read("lib/server/guests.ts");
    expect(server).toContain("data: { status: \"refused\", refusedBy: \"roommate\", decidedAt: at, decidedById: actor.id }");
    expect(server).toContain("title: \"Your overnight guest cannot come\", body: `A roommate did not agree to the night of ${visit.visitDate}.`");
    expect(answeredDetail("agree", ON)).toBe("A roommate agreed to the overnight guest of 2026-12-10.");
    expect(answeredDetail("disagree", ON)).toBe("A roommate did not agree to the overnight guest of 2026-12-10.");
  });
  it("FR-WAR-10: the account IDs of roommates are kept as one text and read back the same", () => {
    expect(joinIds(["a", "b", "a"])).toBe("a,b");
    expect(parseIds("a, b,,c")).toEqual(["a", "b", "c"]);
    expect(parseIds("")).toEqual([]);
    expect(parseIds(null)).toEqual([]);
  });
  it("FR-WAR-10: the roommate sees who asks, who comes and when, and both answers ask first", () => {
    const server = read("lib/server/guests.ts");
    expect(server).toContain(".filter((v) => v.hostId !== actor.id && isAskedRoommate(v, actor.id) && roommateProblem(v, actor.id) === null)");
    expect(server).toContain(".map((v) => ({ id: v.id, hostName: names.get(v.hostId) ?? null, guestName: v.guestName, visitDate: v.visitDate, from: v.fromTime, until: v.untilTime }));");
    const page = read("app/student/guests/screen.tsx");
    expect(page).toContain("onClick={() => setAsking({ id: a.id, action: \"agree\" })}");
    expect(page).toContain("onClick={() => setAsking({ id: a.id, action: \"disagree\" })}");
    expect(en["guests.disagree.note"]).toContain("refused");
  });
});

describe("guests: the warden answers and keeps the door", () => {
  it("FR-WAR-11: only a warden who has a dormitory runs its guests", () => {
    for (const role of ROLES) expect(canRunGuests(actor(role, "dorm-a")), role).toBe(role === "warden");
    expect(canRunGuests(actor("warden"))).toBe(false);
    const route = read("app/api/guests/route.ts");
    expect(route.slice(route.indexOf("export async function GET"), route.indexOf("export async function POST"))).toContain("requireCaller(request, [\"warden\"])");
    expect(read("app/api/guests/[id]/route.ts")).toContain("requireCaller(request, [\"student\", \"warden\"])");
  });
  it("FR-WAR-11: each role may use only its own actions on a visit", () => {
    expect([...STUDENT_GUEST_ACTIONS]).toEqual(["agree", "disagree", "cancel"]);
    expect([...WARDEN_GUEST_ACTIONS]).toEqual(["approve", "refuse", "check-in", "check-out"]);
    for (const action of STUDENT_GUEST_ACTIONS) {
      expect(mayUseGuestAction(actor("student"), action)).toBe(true);
      expect(mayUseGuestAction(actor("warden", "dorm-a"), action)).toBe(false);
    }
    for (const action of WARDEN_GUEST_ACTIONS) {
      expect(mayUseGuestAction(actor("warden", "dorm-a"), action)).toBe(true);
      expect(mayUseGuestAction(actor("student"), action)).toBe(false);
      expect(mayUseGuestAction(actor("warden"), action)).toBe(false);
    }
    for (const role of ["admin", "technician", "cleaner"] as const) for (const action of [...STUDENT_GUEST_ACTIONS, ...WARDEN_GUEST_ACTIONS]) expect(mayUseGuestAction(actor(role), action)).toBe(false);
  });
  it("FR-WAR-11: a refusal needs a reason of 3 to 200 characters; the other actions take nothing else", () => {
    for (const action of ["agree", "disagree", "cancel", "approve", "check-in", "check-out"]) expect(guestActionSchema.safeParse({ action }).success, action).toBe(true);
    expect(guestActionSchema.parse({ action: "refuse", reason: "  Too many guests this week.  " })).toEqual({ action: "refuse", reason: "Too many guests this week." });
    expect(guestActionSchema.safeParse({ action: "refuse" }).success).toBe(false);
    expect(guestActionSchema.safeParse({ action: "refuse", reason: "no" }).success).toBe(false);
    expect(guestActionSchema.safeParse({ action: "refuse", reason: "x".repeat(GUEST_REASON_MAX + 1) }).success).toBe(false);
    expect(guestActionSchema.safeParse({ action: "delete" }).success).toBe(false);
    expect(guestActionSchema.safeParse({}).success).toBe(false);
    // Whatever else a request carries is dropped.
    expect(guestActionSchema.parse({ action: "approve", status: "approved", hostId: "s9" })).toEqual({ action: "approve" });
  });
  it("FR-WAR-11: the warden answers a visit once, and only when it waits for the warden", () => {
    const waiting = { ...visit, status: "waiting-warden" };
    expect(wardenProblem(waiting, "approve", ON)).toBeNull();
    expect(wardenProblem(waiting, "refuse", ON)).toBeNull();
    for (const status of ["waiting-roommate", "approved", "refused", "cancelled"]) {
      expect(wardenProblem({ ...visit, status }, "approve", ON)).toBe("This visit does not wait for your answer.");
      expect(wardenProblem({ ...visit, status }, "refuse", ON)).toBe("This visit does not wait for your answer.");
    }
    // A visit whose day has passed can only be refused.
    expect(wardenProblem({ ...waiting, visitDate: "2026-12-09" }, "approve", ON)).toBe("The day of this visit has passed.");
    expect(wardenProblem({ ...waiting, visitDate: "2026-12-09" }, "refuse", ON)).toBeNull();
    expect(decidedDetail("approve", ON)).toBe("Guest visit of 2026-12-10 approved.");
    expect(decidedDetail("refuse", ON)).toBe("Guest visit of 2026-12-10 refused, with a reason.");
  });
  it("FR-WAR-11: the answer, its log entry and the notice to the host are saved together; the reason is not in the notice or the log", () => {
    const server = read("lib/server/guests.ts");
    const fn = server.slice(server.indexOf("export async function actOnGuest("));
    expect(fn).toContain("data: refused ? { status: \"refused\", refusedBy: \"warden\", reason: act.reason, decidedAt: at, decidedById: actor.id } : { status: \"approved\", decidedAt: at, decidedById: actor.id },");
    expect(fn).toContain("type: \"guest-decided\", subjectId: visit.hostId, detail: decidedDetail(act.action, visit.visitDate)");
    expect(fn).toContain("title: \"Your guest was refused\", body: `The visit of ${visit.visitDate}. Open Guests to read the reason.`");
    expect(fn).toContain("title: \"Your guest was approved\"");
    expect(fn).not.toMatch(/detail: [^,]*act\.reason|body: [^,]*act\.reason/);
    // One change at a time for one visit.
    expect(fn).toContain("return oneAtATime(\"guest-visit\", visitId, async () => {");
  });
  it("FR-WAR-12: a guest without permission may not enter: only a visit approved for today is checked in", () => {
    expect(wardenProblem(visit, "check-in", ON)).toBeNull();
    for (const status of ["waiting-roommate", "waiting-warden", "refused", "cancelled"]) {
      expect(wardenProblem({ ...visit, status }, "check-in", ON), status).toBe("This guest has no permission. A guest without permission may not enter.");
    }
    expect(wardenProblem({ ...visit, visitDate: "2026-12-11" }, "check-in", ON)).toBe("This visit is on 2026-12-11. The guest can be checked in on that day.");
    expect(wardenProblem({ ...visit, visitDate: "2026-12-09" }, "check-in", ON)).toBe("The day of this visit has passed. A guest without permission for today may not enter.");
    expect(wardenProblem({ ...visit, checkedInAt: "2026-12-10T12:00:00.000Z" }, "check-in", ON)).toBe("This guest is already checked in.");
  });
  it("FR-WAR-12: a guest is checked out once, and only after being checked in", () => {
    expect(wardenProblem(visit, "check-out", ON)).toBe("This guest is not checked in.");
    const inside = { ...visit, checkedInAt: "2026-12-10T12:00:00.000Z" };
    expect(wardenProblem(inside, "check-out", ON)).toBeNull();
    // A guest who stayed too long can still be checked out on a later day.
    expect(wardenProblem(inside, "check-out", "2026-12-12")).toBeNull();
    expect(wardenProblem({ ...inside, checkedOutAt: "2026-12-10T16:00:00.000Z" }, "check-out", ON)).toBe("This guest is already checked out.");
    expect(doorDetail("check-in", ON)).toBe("Guest of the visit of 2026-12-10 checked in.");
    expect(doorDetail("check-out", ON)).toBe("Guest of the visit of 2026-12-10 checked out.");
    const server = read("lib/server/guests.ts");
    expect(server).toContain("data: checkIn ? { checkedInAt: at, checkedInById: actor.id } : { checkedOutAt: at, checkedOutById: actor.id }");
    expect(server).toContain("type: \"guest-checked\"");
  });
  it("FR-WAR-12: the warden sees who is in the building, and who should have left", () => {
    const inside = { ...visit, checkedInAt: "2026-12-10T12:00:00.000Z" };
    expect(isInside(visit)).toBe(false);
    expect(isInside(inside)).toBe(true);
    expect(isInside({ ...inside, checkedOutAt: "2026-12-10T16:00:00.000Z" })).toBe(false);
    expect(shouldHaveLeft(inside, ON, "17:59")).toBe(false);
    expect(shouldHaveLeft(inside, ON, "18:01")).toBe(true);
    expect(shouldHaveLeft(inside, "2026-12-11", "00:01")).toBe(true);
    // An overnight guest may stay until the time of the next day.
    const night = { ...inside, overnight: true, untilTime: "09:00" };
    expect(lastDayOf(night)).toBe("2026-12-11");
    expect(shouldHaveLeft(night, ON, "23:59")).toBe(false);
    expect(shouldHaveLeft(night, "2026-12-11", "08:59")).toBe(false);
    expect(shouldHaveLeft(night, "2026-12-11", "09:01")).toBe(true);
    expect(shouldHaveLeft(visit, ON, "23:59")).toBe(false);
  });
  it("FR-WAR-12: the board is in groups: waiting, in the building, expected today, later, over", () => {
    const base = { ...visit, createdAt: "2026-12-01T10:00:00.000Z" };
    const list = [
      { ...base, id: "waits", status: "waiting-warden" },
      { ...base, id: "inside", checkedInAt: "2026-12-10T12:00:00.000Z" },
      { ...base, id: "still-inside", visitDate: "2026-12-08", checkedInAt: "2026-12-08T12:00:00.000Z" },
      { ...base, id: "today" },
      { ...base, id: "later", visitDate: "2026-12-12" },
      { ...base, id: "roommates", status: "waiting-roommate", visitDate: "2026-12-12" },
      { ...base, id: "left", checkedInAt: "2026-12-10T10:00:00.000Z", checkedOutAt: "2026-12-10T11:00:00.000Z" },
      { ...base, id: "refused", status: "refused" },
      { ...base, id: "missed", visitDate: "2026-12-09" },
    ];
    const groups = groupForWarden(list, ON);
    const ids = (group: { id: string }[]) => group.map((v) => v.id).sort();
    expect(ids(groups.waiting)).toEqual(["waits"]);
    expect(ids(groups.inside)).toEqual(["inside", "still-inside"]);
    expect(ids(groups.today)).toEqual(["today"]);
    expect(ids(groups.upcoming)).toEqual(["later", "roommates"]);
    expect(ids(groups.past)).toEqual(["left", "missed", "refused"]);
    expect(isOver({ ...base, visitDate: "2026-12-09" }, ON)).toBe(true);
    expect(isOver(base, ON)).toBe(false);
  });
  it("FR-WAR-12: the warden's page offers \"Check in\" only for a visit approved for today, and every change first asks", () => {
    const page = read("app/warden/guests/screen.tsx");
    expect(page).toContain("groups.waiting, [\"approve\", \"refuse\"], true)");
    expect(page).toContain("groups.inside, [\"check-out\"], true)");
    expect(page).toContain("groups.today, [\"check-in\"], true)");
    expect(page).toContain("groups.upcoming, [], false)");
    expect(page).toContain("groups.past, [], false)");
    expect(page.match(/<ConfirmAsk/g)).toHaveLength(1);
    expect(page.match(/actOnGuest\(/g)).toHaveLength(1);
    expect(page).toContain("<label htmlFor={`guest-reason-${v.id}`}");
    expect(read("app/warden/guests/page.tsx")).toContain("requirePage(\"/warden/guests\")");
    expect(en["guests.board.lead"]).toContain("A guest without permission may not enter.");
  });
  it("FR-WAR-12: at most 120 answers and marks of one warden in an hour", () => {
    expect(GUEST_MARKS_PER_HOUR).toBe(120);
    expect(markLimitProblem(119)).toBeNull();
    expect(markLimitProblem(120)).toBe("At most 120 answers and marks can be given in an hour. Please try again later.");
    expect(read("lib/server/guests.ts")).toContain("Query.equal(\"type\", [\"guest-decided\", \"guest-checked\"]), Query.equal(\"actorId\", actor.id)");
  });
  it("FR-WAR-17: a warden gets only the visits of their own dormitory; a visit of another dormitory is \"not found\"", () => {
    const server = read("lib/server/guests.ts");
    expect(server).toContain("if (!canRunGuests(actor) || !actor.dormitoryId) throw new HttpError(403, NO_PERMISSION);");
    expect(server).toContain("if (visit.dormitoryId === dormitoryId) byId.set(visit.id, visit);");
    expect(server).toContain("if (!actor.dormitoryId || visit.dormitoryId !== actor.dormitoryId) throw new HttpError(404, NOT_FOUND);");
    // The board carries names and the room, never the ID of an account.
    const board = server.slice(server.indexOf("export async function guestBoard("), server.indexOf(" * Do one thing with one visit."));
    expect(board).toContain("hostName: names.get(v.hostId) ?? null");
    expect(board).not.toMatch(/hostId: v\.hostId|decidedById|checkedInById|roommateIds: /);
  });
  it("FR-WAR-17: the three pages of the warden's work are the warden's, and the student's pages are the student's", () => {
    for (const path of ["/warden/guests", "/warden/keys", "/warden/incidents"]) {
      for (const role of ROLES) expect(mayOpen(role, path), `${role} ${path}`).toBe(role === "warden");
      expect(tabsOf("warden").map((tab) => tab.href)).toContain(path);
    }
    for (const path of ["/student/guests", "/student/incidents"]) for (const role of ROLES) expect(mayOpen(role, path), `${role} ${path}`).toBe(role === "student");
  });
  it("FR-WAR-17: the log has a kind and a label for everything the warden's work writes", () => {
    for (const type of ["guest-registered", "guest-answered", "guest-decided", "guest-checked", "key-changed", "key-fee-marked", "incident-recorded", "incident-replied"] as const) {
      expect(SECURITY_EVENT_TYPES).toContain(type);
      expect(SECURITY_EVENT_LABEL[type].length).toBeGreaterThan(10);
    }
  });
  it("FR-UX-04: every text of guests exists in English and Lithuanian, with the same placeholders", () => {
    const sources = [read("app/student/guests/screen.tsx"), read("app/warden/guests/screen.tsx")].join("\n");
    const keys = [...new Set([...sources.matchAll(/"(guests\.[A-Za-z.-]+)"/g)].map((m) => m[1]))];
    expect(keys.length).toBeGreaterThanOrEqual(70);
    for (const key of [...keys, "nav.guests", "nav.keys", "nav.incidents"]) {
      expect(en[key as MessageKey], key).toBeTruthy();
      expect(lt[key as MessageKey], key).toBeTruthy();
      expect(placeholdersOf(lt[key as MessageKey]), key).toEqual(placeholdersOf(en[key as MessageKey]));
    }
    // A day is said with its year, in the reader's language.
    expect(guestDayLabel("2026-12-10")).toBe("10 December 2026");
    expect(guestDayLabel("2026-12-10", "lt-LT")).toContain("2026");
    expect(guestDayLabel("not a day")).toBe("");
  });
});
