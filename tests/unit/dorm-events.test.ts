/**
 * Events for students (Group G of the order of 2026-12-07, item 28;
 * docs/dorm-events.md). The rules of lib/dorm-events.ts, and checks of the
 * server code, the routes and the pages that a rule alone cannot show.
 */
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import type { Actor } from "../../lib/access";
import {
  EVENT_CAPACITY_MAX, EVENT_DAYS_AHEAD, EVENT_PROPOSALS_PER_DAY, EVENT_REASON_MAX, EVENT_STAFF_CHANGES_PER_HOUR, EVENT_TEXT_MAX, EVENT_TITLE_MAX, STAFF_EVENT_ACTIONS, STUDENT_EVENT_ACTIONS,
  canProposeEvent, canRunEvents, createdDetail, decidedEventDetail, eventActionSchema, eventClock, eventMoments, eventProposalSchema, giveBackProblem, groupForStaff, hasEnded, hasStarted, isFull,
  mayUseEventAction, proposalLimitProblem, proposedDetail, reminderDue, reminderWindow, runsDormitory, staffEventSchema, staffLimitProblem, staffProblem, takeProblem, withdrawProblem,
  type EventStatus,
} from "../../lib/dorm-events";
import { en, placeholdersOf, type MessageKey } from "../../lib/messages/en";
import { lt } from "../../lib/messages/lt";
import { ROLES, mayOpen, moreFor, tabsFor, type Role } from "../../lib/roles";
import { SECURITY_EVENT_LABEL, SECURITY_EVENT_TYPES } from "../../lib/security-events";
import { placeRowId } from "../../lib/server/dorm-events";

const read = (path: string) => readFileSync(path, "utf8").replace(/\r\n/g, "\n");
const actor = (role: Actor["role"], dormitoryId?: string): Actor => ({ id: "u1", name: "Somebody", role, dormitoryId });
const tabsOf = (role: Role) => tabsFor(role).flatMap((group) => group.tabs);
// 10 December 2026, 12:00 in Vilnius (winter time, UTC+2).
const NOW = new Date("2026-12-10T10:00:00.000Z");
const input = { title: "Board games night", description: "Bring a game, or play one of ours.", place: "Common room, floor 1", date: "2026-12-12", from: "18:00", until: "21:00", capacity: 12 };
const event = (status: EventStatus, startsAt = "2026-12-12T16:00:00.000Z", endsAt = "2026-12-12T19:00:00.000Z", capacity: number | null = 2) => ({ status, startsAt, endsAt, capacity });

describe("events: a student proposes an event", () => {
  it("FR-EV-01: only a student proposes; the form gives the name, the text, the place, the day, the times and the places, and nothing else", () => {
    for (const role of ROLES) expect(canProposeEvent(actor(role)), role).toBe(role === "student");
    expect(eventProposalSchema.safeParse(input).success).toBe(true);
    expect(eventProposalSchema.safeParse({ ...input, capacity: null }).success).toBe(true);
    for (const bad of [
      { title: "Hi" }, { title: "x".repeat(EVENT_TITLE_MAX + 1) }, { description: "Short" }, { description: "x".repeat(EVENT_TEXT_MAX + 1) }, { place: "x" },
      { date: "12.12.2026" }, { from: "18" }, { until: "25:00" }, { capacity: 0 }, { capacity: 2.5 }, { capacity: EVENT_CAPACITY_MAX + 1 }, { capacity: "12" },
    ]) expect(eventProposalSchema.safeParse({ ...input, ...bad }).success, JSON.stringify(bad)).toBe(false);
    // A student cannot name a dormitory or a state: the schema refuses every other field.
    for (const extra of [{ dormitoryId: "d9" }, { status: "published" }, { proposedById: "s2" }]) expect(eventProposalSchema.safeParse({ ...input, ...extra }).success, JSON.stringify(extra)).toBe(false);
    const server = read("lib/server/dorm-events.ts");
    const propose = server.slice(server.indexOf("export async function proposeEvent"), server.indexOf("async function checkStaffLimit"));
    // The dormitory is the one the student lives in today, from the stays.
    expect(propose).toContain("const residence = await residenceFor(actor.id);");
    expect(propose).toContain("dormitoryId: residence.dormitoryId,");
    expect(propose).toContain("status: \"proposed\", proposedById: actor.id, proposedByRole: \"student\"");
  });
  it("FR-EV-01: an event is on one day, ends after it starts, is not in the past and at most 90 days ahead; the times are the dormitory's clock", () => {
    const ok = eventMoments(input, NOW);
    expect(ok).toEqual({ startsAt: new Date("2026-12-12T16:00:00.000Z"), endsAt: new Date("2026-12-12T19:00:00.000Z") });
    // In summer Vilnius is UTC+3.
    expect(eventMoments({ ...input, date: "2027-06-02" }, new Date("2027-06-01T09:00:00.000Z"))).toEqual({ startsAt: new Date("2027-06-02T15:00:00.000Z"), endsAt: new Date("2027-06-02T18:00:00.000Z") });
    expect(eventMoments({ ...input, date: "2027-03-10" }, NOW)).toEqual({ startsAt: new Date("2027-03-10T16:00:00.000Z"), endsAt: new Date("2027-03-10T19:00:00.000Z") });
    expect(eventMoments({ ...input, date: "2027-03-11" }, NOW)).toEqual({ problem: `An event can be planned at most ${EVENT_DAYS_AHEAD} days ahead.` });
    expect(eventMoments({ ...input, date: "2026-12-09" }, NOW)).toEqual({ problem: "The day of the event cannot be in the past." });
    expect(eventMoments({ ...input, until: "18:00" }, NOW)).toEqual({ problem: "The event must end after it starts, on the same day." });
    expect(eventMoments({ ...input, date: "2026-12-10", from: "11:00", until: "13:00" }, NOW)).toEqual({ problem: "This time has already passed. Choose a later time." });
    expect(eventMoments({ ...input, date: "2026-12-10", from: "12:30", until: "13:00" }, NOW)).toEqual({ startsAt: new Date("2026-12-10T10:30:00.000Z"), endsAt: new Date("2026-12-10T11:00:00.000Z") });
    expect(eventClock({ startsAt: "2026-12-12T16:00:00.000Z", endsAt: "2026-12-12T19:00:00.000Z" })).toEqual({ date: "2026-12-12", from: "18:00", until: "21:00" });
  });
  it("FR-EV-01: at most 3 proposals in 24 hours, counted one at a time for one student; a refusal is logged", () => {
    expect(proposalLimitProblem(EVENT_PROPOSALS_PER_DAY - 1)).toBeNull();
    expect(proposalLimitProblem(EVENT_PROPOSALS_PER_DAY)).toBe("At most 3 events can be proposed in 24 hours. Please try again later.");
    const server = read("lib/server/dorm-events.ts");
    expect(server).toContain("return oneAtATime(\"dorm-event\", actor.id, async () => {");
    expect(server).toContain("type: \"rate-limited\", outcome: \"refused\", actorId: actor.id, actorRole: actor.role, targetType: \"dorm-event\", detail: `Daily limit of ${EVENT_PROPOSALS_PER_DAY} event proposals reached.`");
  });
  it("FR-EV-01: the student who proposed it may withdraw it while it waits, nobody else", () => {
    expect(withdrawProblem(event("proposed"))).toBeNull();
    for (const status of ["published", "refused", "cancelled"] as const) expect(withdrawProblem(event(status)), status).toBe("Only a proposal that waits for an answer can be withdrawn.");
    const server = read("lib/server/dorm-events.ts");
    expect(server).toContain("if (event.proposedById !== actor.id) throw new HttpError(404, NOT_FOUND);");
  });
  it("FR-EV-01: the wardens of the dormitory are told about a proposal, or the administrators when it has none; the log names the day only", () => {
    const server = read("lib/server/dorm-events.ts");
    expect(server).toContain("const wardens = await wardenIdsOf(dormitoryId);");
    expect(server).toContain("return { ids: await administratorIds().catch(() => []), link: ADMIN_PAGE };");
    expect(proposedDetail("2026-12-12")).toBe("Event proposed for 2026-12-12.");
    expect(createdDetail("2026-12-12")).toBe("Event made and published for 2026-12-12.");
  });
});

describe("events: staff answer, make and cancel", () => {
  it("FR-EV-02: an administrator runs the events of every dormitory, a warden only those of their own, nobody else any", () => {
    expect(canRunEvents(actor("admin"))).toBe(true);
    expect(canRunEvents(actor("warden", "dorm-a"))).toBe(true);
    expect(canRunEvents(actor("warden"))).toBe(false);
    for (const role of ["student", "technician", "cleaner"] as const) expect(canRunEvents(actor(role, "dorm-a")), role).toBe(false);
    expect(runsDormitory(actor("admin"), "dorm-b")).toBe(true);
    expect(runsDormitory(actor("warden", "dorm-a"), "dorm-a")).toBe(true);
    expect(runsDormitory(actor("warden", "dorm-a"), "dorm-b")).toBe(false);
    expect(runsDormitory(actor("student", "dorm-a"), "dorm-a")).toBe(false);
  });
  it("FR-EV-02: each role uses only its own actions", () => {
    for (const action of STUDENT_EVENT_ACTIONS) {
      expect(mayUseEventAction(actor("student"), action), action).toBe(true);
      expect(mayUseEventAction(actor("admin"), action), action).toBe(false);
    }
    for (const action of STAFF_EVENT_ACTIONS) {
      expect(mayUseEventAction(actor("warden", "dorm-a"), action), action).toBe(true);
      expect(mayUseEventAction(actor("admin"), action), action).toBe(true);
      expect(mayUseEventAction(actor("student"), action), action).toBe(false);
      expect(mayUseEventAction(actor("technician"), action), action).toBe(false);
    }
    expect(eventActionSchema.safeParse({ action: "refuse" }).success).toBe(false);
    expect(eventActionSchema.safeParse({ action: "refuse", reason: "x".repeat(EVENT_REASON_MAX + 1) }).success).toBe(false);
    expect(eventActionSchema.safeParse({ action: "cancel", reason: "The room is being painted." }).success).toBe(true);
    expect(eventActionSchema.safeParse({ action: "delete" }).success).toBe(false);
  });
  it("FR-EV-02: only a waiting proposal is answered, and one whose time has passed is not published", () => {
    expect(staffProblem(event("proposed"), "publish", NOW)).toBeNull();
    expect(staffProblem(event("proposed"), "refuse", NOW)).toBeNull();
    expect(staffProblem(event("published"), "publish", NOW)).toBe("This event does not wait for an answer.");
    expect(staffProblem(event("proposed", "2026-12-10T09:00:00.000Z", "2026-12-10T11:00:00.000Z"), "publish", NOW)).toBe("The time of this event has passed. It cannot be published.");
    expect(staffProblem(event("proposed", "2026-12-10T09:00:00.000Z", "2026-12-10T11:00:00.000Z"), "refuse", NOW)).toBeNull();
  });
  it("FR-EV-02: staff make an event that is published at once; a warden's dormitory is their own, whatever the form says", () => {
    expect(staffEventSchema.safeParse({ ...input, dormitoryId: "dorm-a" }).success).toBe(true);
    expect(staffEventSchema.safeParse({ ...input, status: "proposed" }).success).toBe(false);
    const server = read("lib/server/dorm-events.ts");
    expect(server).toContain("const dormitoryId = actor.role === \"warden\" ? actor.dormitoryId! : (input.dormitoryId ?? \"\");");
    expect(server).toContain("if (!(await usableDormitory(dormitoryId))) throw new HttpError(400, \"Choose a dormitory that is in use.\");");
    expect(server).toContain("capacity: input.capacity, status: \"published\", proposedById: actor.id, proposedByRole: actor.role, decidedAt: at, decidedById: actor.id, createdAt: at,");
  });
  it("FR-EV-02: at most 60 events and answers an hour for one member of staff", () => {
    expect(staffLimitProblem(EVENT_STAFF_CHANGES_PER_HOUR - 1)).toBeNull();
    expect(staffLimitProblem(EVENT_STAFF_CHANGES_PER_HOUR)).toBe("At most 60 events and answers can be made in an hour. Please try again later.");
  });
  it("FR-EV-02: an event of a dormitory the caller does not run is \"not found\", also in the lists", () => {
    const server = read("lib/server/dorm-events.ts");
    expect(server).toContain("if (!runsDormitory(actor, event.dormitoryId)) throw new HttpError(404, NOT_FOUND);");
    expect(server).toContain("if (runsDormitory(actor, event.dormitoryId)) byId.set(event.id, event);");
    expect(server).toContain("const scope = actor.role === \"warden\" ? [Query.equal(\"dormitoryId\", actor.dormitoryId!)] : [];");
    // A read failure of the database is an error, not "not found".
    expect(server).toContain("if ((err as { code?: number })?.code === 404) return null;\n      throw err;");
  });
  it("FR-EV-02: the routes let in only the roles of each part", () => {
    const list = read("app/api/dorm-events/route.ts");
    expect(list.slice(list.indexOf("export async function GET"), list.indexOf("export async function POST"))).toContain("requireCaller(request, [\"warden\", \"admin\"])");
    expect(list.slice(list.indexOf("export async function POST"))).toContain("requireCaller(request, [\"student\", \"warden\", \"admin\"])");
    expect(list).toContain("guard.caller.role === \"student\" ? await proposeEvent(guard.caller, body, request) : await makeEvent(guard.caller, body, request)");
    expect(read("app/api/dorm-events/mine/route.ts")).toContain("requireCaller(request, [\"student\"])");
    expect(read("app/api/dorm-events/[id]/route.ts")).toContain("requireCaller(request, [\"student\", \"warden\", \"admin\"])");
  });
});

describe("events: the students of the dormitory and their places", () => {
  it("FR-EV-03: a student gets the published events of their own dormitory that have not ended, with the count of places and no names or account IDs", () => {
    const server = read("lib/server/dorm-events.ts");
    const list = server.slice(server.indexOf("export async function studentEvents"), server.indexOf("export async function staffEvents"));
    expect(list).toContain("Query.equal(\"dormitoryId\", residence.dormitoryId), Query.equal(\"status\", \"published\"), Query.greaterThan(\"endsAt\", now.toISOString())");
    expect(list).toContain("filter((e) => residence && e.dormitoryId === residence.dormitoryId && e.status === \"published\" && !hasEnded(e, now))");
    for (const field of ["proposedById", "studentId", "dormitoryId", "decidedById"]) expect(list.slice(list.indexOf("return {\n      id: e.id")), field).not.toContain(`${field}:`);
    // The staff list names who proposed an event, never the account.
    expect(server).toContain("proposedBy: names.get(e.proposedById) ?? null,");
  });
  it("FR-EV-04: a place is taken until the event starts, once, and never beyond the number of places", () => {
    expect(takeProblem(event("published"), 1, false, NOW)).toBeNull();
    expect(takeProblem(event("published"), 2, false, NOW)).toBe("There are no free places left at this event.");
    expect(takeProblem(event("published", "2026-12-12T16:00:00.000Z", "2026-12-12T19:00:00.000Z", null), 400, false, NOW)).toBeNull();
    expect(takeProblem(event("published"), 0, true, NOW)).toBe("You already have a place at this event.");
    expect(takeProblem(event("proposed"), 0, false, NOW)).toBe("This event is not open for places.");
    expect(takeProblem(event("cancelled"), 0, false, NOW)).toBe("This event is not open for places.");
    expect(takeProblem(event("published", "2026-12-10T09:00:00.000Z", "2026-12-10T12:00:00.000Z"), 0, false, NOW)).toBe("This event has already started.");
    expect(isFull({ capacity: 2 }, 2) && !isFull({ capacity: null }, 9999)).toBe(true);
  });
  it("FR-EV-04: a place is given back before the start, or at any time when the event was cancelled", () => {
    expect(giveBackProblem(event("published"), true, NOW)).toBeNull();
    expect(giveBackProblem(event("published"), false, NOW)).toBe("You have no place at this event.");
    expect(giveBackProblem(event("published", "2026-12-10T09:00:00.000Z", "2026-12-10T12:00:00.000Z"), true, NOW)).toBe("This event has already started.");
    expect(giveBackProblem(event("cancelled", "2026-12-10T09:00:00.000Z", "2026-12-10T12:00:00.000Z"), true, NOW)).toBeNull();
  });
  it("FR-EV-04: places change one at a time for one event, a student has one row per event, and a place of another dormitory is \"not found\"", () => {
    const server = read("lib/server/dorm-events.ts");
    expect(server).toContain("return oneAtATime(\"dorm-event-change\", eventId, async () => {");
    expect(server).toContain("if (!residence || residence.dormitoryId !== event.dormitoryId || (event.status !== \"published\" && event.status !== \"cancelled\")) throw new HttpError(404, NOT_FOUND);");
    // Giving a place back keeps the row: nothing is deleted.
    expect(server).toContain("await tablesDB.updateRow({ ...placeTable, rowId, data: { givenBackAt: at } });");
    expect(server).not.toMatch(/deleteRow/);
    expect(placeRowId("e1", "s1")).toBe(placeRowId("e1", "s1"));
    expect(placeRowId("e1", "s1")).not.toBe(placeRowId("e1", "s2"));
    expect(placeRowId("e1", "s1")).toMatch(/^[0-9a-f]{32}$/);
  });
  it("FR-EV-05: only a published event that has not ended is cancelled, with a reason; everybody with a place is told, in chunks", () => {
    expect(staffProblem(event("published"), "cancel", NOW)).toBeNull();
    expect(staffProblem(event("proposed"), "cancel", NOW)).toBe("Only a published event can be cancelled.");
    expect(staffProblem(event("published", "2026-12-09T09:00:00.000Z", "2026-12-09T12:00:00.000Z"), "cancel", NOW)).toBe("This event is over.");
    const server = read("lib/server/dorm-events.ts");
    expect(server).toContain("const told = act.action === \"cancel\" ? [...new Set([...holders, ...(event.proposedByRole === \"student\" ? [event.proposedById] : [])])] : [];");
    expect(server).toContain("const [first, ...rest] = inChunks(told);");
    expect(decidedEventDetail("cancel", "2026-12-12")).toBe("Event of 2026-12-12 cancelled, with a reason.");
    // The reason is never written into the log.
    for (const action of ["publish", "refuse", "cancel", "withdraw"] as const) expect(decidedEventDetail(action, "2026-12-12")).not.toMatch(/painted/);
  });
  it("FR-EV-06: the daily job reminds once about an event of tomorrow on the dormitory's clock", () => {
    expect(reminderWindow(NOW)).toEqual({ from: "2026-12-10T22:00:00.000Z", until: "2026-12-11T22:00:00.000Z" });
    const tomorrow = { ...event("published", "2026-12-11T16:00:00.000Z", "2026-12-11T18:00:00.000Z"), remindedAt: null };
    expect(reminderDue(tomorrow, NOW)).toBe(true);
    expect(reminderDue({ ...tomorrow, remindedAt: "2026-12-10T02:45:00.000Z" }, NOW)).toBe(false);
    expect(reminderDue({ ...tomorrow, status: "cancelled" }, NOW)).toBe(false);
    expect(reminderDue({ ...event("published"), remindedAt: null }, NOW)).toBe(false);
    expect(reminderDue({ ...event("published", "2026-12-10T16:00:00.000Z", "2026-12-10T18:00:00.000Z"), remindedAt: null }, NOW)).toBe(false);
    const jobs = read("lib/server/jobs.ts");
    expect(jobs).toContain("await sendEventReminders(now).catch(");
    expect(jobs.indexOf("await sendEventReminders(now)")).toBeLessThan(jobs.indexOf("await runRetention(now)"));
    const server = read("lib/server/dorm-events.ts");
    expect(server).toContain("await adminServices().tablesDB.updateRow({ ...table, rowId: event.id, transactionId, data: { remindedAt: at } });");
    expect(hasStarted({ startsAt: "2026-12-10T10:00:00.000Z" }, NOW) && hasEnded({ endsAt: "2026-12-10T10:00:00.000Z" }, NOW)).toBe(true);
  });
  it("FR-EV-03: the staff page groups waiting proposals, coming events and the rest", () => {
    const all = [
      { ...event("proposed"), createdAt: "1", id: "p" },
      { ...event("published"), createdAt: "2", id: "c" },
      { ...event("published", "2026-12-01T16:00:00.000Z", "2026-12-01T19:00:00.000Z"), createdAt: "3", id: "old" },
      { ...event("refused"), createdAt: "4", id: "r" },
    ];
    const groups = groupForStaff(all, NOW);
    expect(groups.waiting.map((e) => e.id)).toEqual(["p"]);
    expect(groups.coming.map((e) => e.id)).toEqual(["c"]);
    expect(groups.past.map((e) => e.id).sort()).toEqual(["old", "r"]);
  });
});

describe("events: the pages", () => {
  it("FR-EV-03: the student and the warden have a tab \"Events\", the administrator a link in the More menu, and each page is checked on the server", () => {
    expect(tabsOf("student").map((tab) => tab.href)).toContain("/student/events");
    expect(tabsOf("warden").map((tab) => tab.href)).toContain("/warden/events");
    expect(moreFor("admin").map((tab) => tab.href)).toContain("/admin/student-events");
    for (const [page, role] of [["/student/events", "student"], ["/warden/events", "warden"], ["/admin/student-events", "admin"]] as const) {
      for (const other of ROLES) expect(mayOpen(other, page), `${other} ${page}`).toBe(other === role);
      expect(read(`app${page}/page.tsx`)).toContain(`requirePage("${page}")`);
    }
  });
  it("FR-EV-04: every change on the pages first asks, and refusing or cancelling needs a reason", () => {
    const student = read("app/student/events/screen.tsx");
    const board = read("components/EventsBoard.tsx");
    const form = read("components/EventForm.tsx");
    for (const source of [student, board, form]) expect(source).toContain("<ConfirmAsk");
    expect(board).toContain("disabled={asking.action !== \"publish\" && reason.trim().length < EVENT_REASON_MIN}");
    // The student's page never sends a dormitory.
    expect(student).not.toContain("dormitoryId");
  });
  it("FR-EV-01: every text of the events is in English and in Lithuanian with the same placeholders, and the log has the three new kinds", () => {
    const keys = Object.keys(en).filter((key) => key.startsWith("dormEvents.") || key === "nav.dormEvents") as MessageKey[];
    expect(keys.length).toBeGreaterThan(80);
    for (const key of keys) {
      expect(lt[key], key).toBeTruthy();
      expect(placeholdersOf(lt[key]), key).toEqual(placeholdersOf(en[key]));
    }
    for (const type of ["event-proposed", "event-made", "event-decided"] as const) {
      expect(SECURITY_EVENT_TYPES).toContain(type);
      expect(SECURITY_EVENT_LABEL[type].length).toBeGreaterThan(10);
    }
  });
});
