/**
 * Guests (Group D of the owner's order of 2026-12-07, item 11), tested
 * against the running application (Appwrite backend). Run with:
 *   npm run test:api -- tests/api/guests.test.ts
 *
 * Test accounts only. The fourth test student, who lives alone in a room
 * of Dormitory A, registers the guests; the test warden runs Dormitory A.
 * No test registers an overnight guest for a test student who shares a
 * room with a real student: the roommates would be told. The rules for
 * roommates are tested on visits this file writes for itself with the
 * server key, whose only "roommates" are test accounts.
 *
 * Afterwards the file removes every visit of the test students, the
 * notices of the run and the log entries of the run.
 * Requirements FR-WAR-09 to FR-WAR-12 and FR-WAR-17 (docs/guests.md).
 */
import { ID, Query } from "node-appwrite";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { GuestBoard, MyGuests } from "../../lib/guests";
import { clockParts } from "../../lib/visit-time";
import { RUN_STARTED, call, persistently, removeTestEvents, signIn, tablesDB } from "./helpers";

const DB = "dfrmms";
const OTHER_SITE = "https://evil.example";
const HOSTS = ["test-student1", "test-student2", "test-student3", "test-student4"];
const NOTICE_TYPES = ["guest-asked", "guest-new", "guest-approved", "guest-refused"];
const DORM_A = "dorm-dormitory-a";
const ROOM_OF_FOURTH = "room-dormitory-a-412";
const NOW = clockParts(new Date());
const day = (offset: number) => {
  const d = new Date(`${NOW.date}T00:00:00.000Z`);
  d.setUTCDate(d.getUTCDate() + offset);
  return d.toISOString().slice(0, 10);
};
const TOMORROW = day(1);
const GUEST = "Made-up Guest (test)";
const REASON = "Too many guests this week. (A made-up reason of the tests.)";
const visitToday = { guestName: GUEST, date: NOW.date, from: "00:01", until: "23:59", overnight: false };
const visitTomorrow = { ...visitToday, date: TOMORROW, from: "14:00", until: "18:00" };
let student1 = "", student2 = "", student3 = "", student4 = "", roomless = "", tech1 = "", admin = "", warden = "", cleaner = "";
let todayId = "", tomorrowId = "", refusedId = "", cancelledId = "", otherDormId = "";

const all = async (tableId: string, queries: string[] = []) => (await tablesDB.listRows({ databaseId: DB, tableId, queries: [...queries, Query.limit(500)] })).rows;
const drop = (tableId: string, rowId: string) => tablesDB.deleteRow({ databaseId: DB, tableId, rowId }).catch(() => {});
const register = (cookie: string | undefined, body: Record<string, unknown>, origin?: string) => call("/api/guests", { method: "POST", cookie, body, origin });
const act = (cookie: string | undefined, id: string, body: Record<string, unknown>, origin?: string) => call(`/api/guests/${id}`, { method: "PATCH", cookie, body, origin });
const mine = async (cookie: string) => (await call("/api/guests/mine", { cookie })).data as MyGuests;
const board = async () => (await call("/api/guests", { cookie: warden })).data as GuestBoard;
const row = (id: string) => tablesDB.getRow({ databaseId: DB, tableId: "guest_visits", rowId: id });
const events = async (type: string, actorId: string) => all("security_events", [Query.equal("type", type), Query.equal("actorId", actorId), Query.greaterThan("createdAt", RUN_STARTED), Query.orderAsc("createdAt")]);
const notices = async (type: string, userId: string) => all("notifications", [Query.equal("type", type), Query.equal("userId", userId), Query.greaterThan("createdAt", RUN_STARTED)]);
/** An overnight visit this file writes for itself: the first test student is the host, and the "roommates" are test accounts. */
async function writeAsked(roommateIds: string[]): Promise<string> {
  const id = ID.unique();
  await tablesDB.createRow({
    databaseId: DB, tableId: "guest_visits", rowId: id, permissions: [],
    data: {
      hostId: "test-student1", dormitoryId: DORM_A, roomId: ROOM_OF_FOURTH, place: "Dormitory A · 412", guestName: GUEST, visitDate: TOMORROW, fromTime: "20:00", untilTime: "09:00",
      overnight: true, status: "waiting-roommate", roommateIds: roommateIds.join(","), agreedIds: "", createdAt: new Date().toISOString(),
    },
  });
  return id;
}

async function cleanUp() {
  for (const visit of await all("guest_visits", [Query.equal("hostId", HOSTS)])) await drop("guest_visits", visit.$id);
  for (const notice of await all("notifications", [Query.equal("type", NOTICE_TYPES), Query.greaterThan("createdAt", RUN_STARTED)])) await drop("notifications", notice.$id);
}

beforeAll(async () => {
  [student1, student2, student3, student4, roomless, tech1, admin, warden, cleaner] = await Promise.all(
    ["student1", "student2", "student3", "student4", "roomless1", "tech1", "admin", "warden", "cleaner"].map((name) => signIn(name)),
  );
  await persistently(cleanUp);
}, 120_000);

afterAll(async () => {
  await persistently(cleanUp);
  await persistently(() => removeTestEvents(RUN_STARTED));
});

describe("guests: the student registers", () => {
  it("FR-WAR-09: only a student registers a guest, from this site, with a name, a day and times that can be", async () => {
    for (const [name, cookie] of [["technician", tech1], ["warden", warden], ["cleaner", cleaner], ["administrator", admin]] as const) expect((await register(cookie, visitTomorrow)).status, name).toBe(403);
    expect((await register(undefined, visitTomorrow)).status).toBe(401);
    expect((await register(student4, visitTomorrow, OTHER_SITE)).status).toBe(403);
    for (const bad of [{}, { ...visitTomorrow, guestName: "J" }, { ...visitTomorrow, date: "tomorrow" }, { ...visitTomorrow, from: "25:00" }, { ...visitTomorrow, overnight: "no" }]) {
      expect((await register(student4, bad)).status, JSON.stringify(bad).slice(0, 60)).toBe(400);
    }
    const past = await register(student4, { ...visitTomorrow, date: day(-1) });
    expect(past.status).toBe(400);
    expect(past.data.error).toBe("The day of the visit cannot be in the past.");
    expect((await register(student4, { ...visitTomorrow, date: day(31) })).status).toBe(400);
    expect((await register(student4, { ...visitTomorrow, until: "14:00" })).status).toBe(400);
    // A student without a room has nowhere to receive a guest.
    const noRoom = await register(roomless, visitTomorrow);
    expect(noRoom.status).toBe(409);
    expect(noRoom.data.error).toBe("You need a room in a dormitory to register a guest.");
    expect(await all("guest_visits", [Query.equal("hostId", HOSTS)])).toHaveLength(0);
  });

  it("FR-WAR-09: a registered visit is stored with the host and the room from the server's records, and waits for the warden", async () => {
    // The request also carries a host, a room and a state of its own: all three are ignored.
    const made = await register(student4, { ...visitToday, hostId: "test-student1", roomId: "room-dormitory-a-204", dormitoryId: "dorm-dormitory-b", status: "approved" });
    expect(made.status).toBe(201);
    expect(made.data.status).toBe("waiting-warden");
    todayId = made.data.id;
    const stored = await row(todayId);
    expect([stored.hostId, stored.dormitoryId, stored.roomId, stored.status, stored.guestName, stored.visitDate, stored.overnight]).toEqual(["test-student4", DORM_A, ROOM_OF_FOURTH, "waiting-warden", GUEST, NOW.date, false]);
    expect(stored.$permissions).toEqual([]);
    // The log says the day, never the guest's name.
    const logged = await events("guest-registered", "test-student4");
    expect(logged).toHaveLength(1);
    expect(logged[0].detail).toBe(`Guest registered for ${NOW.date}.`);
    expect([logged[0].targetType, logged[0].targetId]).toEqual(["guest-visit", todayId]);
    // The warden of the dormitory is told the place and the day, never the guest's name.
    const told = await notices("guest-new", "test-warden");
    expect(told).toHaveLength(1);
    expect(`${told[0].title} ${told[0].body}`).not.toContain(GUEST);
    expect(told[0].link).toBe("/warden/guests");
  });

  it("FR-WAR-09: a student sees only their own visits, without the ID of any account", async () => {
    const own = await mine(student4);
    expect(own.hasRoom).toBe(true);
    expect(own.visits.map((v) => v.id)).toEqual([todayId]);
    expect(own.visits[0]).toMatchObject({ guestName: GUEST, visitDate: NOW.date, from: "00:01", until: "23:59", overnight: false, status: "waiting-warden", canCancel: true, waitingFor: 0 });
    expect(JSON.stringify(own)).not.toMatch(/hostId|roommateIds|agreedIds|decidedById|test-student|test-warden|@/);
    // Another student does not see it, and cannot cancel it: for them it does not exist.
    expect((await mine(student1)).visits).toEqual([]);
    expect((await act(student1, todayId, { action: "cancel" })).status).toBe(404);
    expect((await call("/api/guests/mine", { cookie: warden })).status).toBe(403);
    expect((await call("/api/guests/mine")).status).toBe(401);
  });

  it("FR-WAR-09: the host cancels a visit before the guest is checked in, once", async () => {
    const made = await register(student4, visitTomorrow);
    expect(made.status).toBe(201);
    cancelledId = made.data.id;
    expect((await act(student4, cancelledId, { action: "cancel" }, OTHER_SITE)).status).toBe(403);
    const cancelled = await act(student4, cancelledId, { action: "cancel" });
    expect(cancelled.status).toBe(200);
    expect(cancelled.data.status).toBe("cancelled");
    const again = await act(student4, cancelledId, { action: "cancel" });
    expect(again.status).toBe(409);
    expect(again.data.error).toBe("This visit is already refused or cancelled.");
    // Nothing is deleted: the visit is still there, as cancelled.
    expect((await row(cancelledId)).status).toBe("cancelled");
    expect((await mine(student4)).visits.find((v) => v.id === cancelledId)).toMatchObject({ status: "cancelled", canCancel: false });
  });
});

describe("guests: an overnight stay and the roommates", () => {
  it("FR-WAR-10: a student who lives alone needs no roommate: the overnight visit goes straight to the warden", async () => {
    const made = await register(student4, { ...visitTomorrow, from: "20:00", until: "09:00", overnight: true });
    expect(made.status).toBe(201);
    expect(made.data.status).toBe("waiting-warden");
    const stored = await row(made.data.id);
    expect([stored.overnight, stored.roommateIds ?? "", stored.agreedIds ?? ""]).toEqual([true, "", ""]);
    expect(await notices("guest-asked", "test-student4")).toHaveLength(0);
  });

  it("FR-WAR-10: a roommate who was asked sees who asks, who comes and when; nobody else does", async () => {
    const id = await writeAsked(["test-student4", "test-student3"]);
    const asked = (await mine(student4)).asked;
    expect(asked).toEqual([{ id, hostName: "Test Student One", guestName: GUEST, visitDate: TOMORROW, from: "20:00", until: "09:00" }]);
    // The second test student lives in another dormitory and was not asked.
    expect((await mine(student2)).asked).toEqual([]);
    for (const action of ["agree", "disagree"]) {
      expect((await act(student2, id, { action })).status, action).toBe(404);
      // The host does not answer their own question.
      expect((await act(student1, id, { action })).status, action).toBe(404);
    }
    // A warden does not answer for a roommate, and a roommate does not answer for the warden.
    expect((await act(warden, id, { action: "agree" })).status).toBe(403);
    expect((await act(student4, id, { action: "approve" })).status).toBe(403);
    expect((await act(student4, id, { action: "agree" }, OTHER_SITE)).status).toBe(403);
    expect((await row(id)).status).toBe("waiting-roommate");
  });

  it("FR-WAR-10: the visit goes to the warden only when every roommate has agreed, and each roommate answers once", async () => {
    const [visit] = await all("guest_visits", [Query.equal("hostId", "test-student1"), Query.equal("status", "waiting-roommate")]);
    const first = await act(student4, visit.$id, { action: "agree" });
    expect(first.status).toBe(200);
    expect(first.data.status).toBe("waiting-roommate");
    expect((await mine(student1)).visits.find((v) => v.id === visit.$id)).toMatchObject({ status: "waiting-roommate", waitingFor: 1 });
    const twice = await act(student4, visit.$id, { action: "agree" });
    expect(twice.status).toBe(409);
    expect(twice.data.error).toBe("You have already agreed.");
    // It is no longer asked of the one who agreed.
    expect((await mine(student4)).asked).toEqual([]);
    const before = (await notices("guest-new", "test-warden")).length;
    const second = await act(student3, visit.$id, { action: "agree" });
    expect(second.status).toBe(200);
    expect(second.data.status).toBe("waiting-warden");
    expect((await row(visit.$id)).agreedIds.split(",").sort()).toEqual(["test-student3", "test-student4"]);
    // Now the warden is told.
    expect((await notices("guest-new", "test-warden")).length).toBe(before + 1);
    const late = await act(student3, visit.$id, { action: "disagree" });
    expect(late.status).toBe(409);
    expect(late.data.error).toBe("This visit no longer waits for a roommate's answer.");
    const logged = await events("guest-answered", "test-student3");
    expect(logged.map((e) => e.detail)).toEqual([`A roommate agreed to the overnight guest of ${TOMORROW}.`]);
  });

  it("FR-WAR-10: one roommate who does not agree refuses the visit, and the host is told without a name", async () => {
    const id = await writeAsked(["test-student4"]);
    const no = await act(student4, id, { action: "disagree" });
    expect(no.status).toBe(200);
    expect(no.data.status).toBe("refused");
    const stored = await row(id);
    expect([stored.status, stored.refusedBy]).toEqual(["refused", "roommate"]);
    const told = await notices("guest-refused", "test-student1");
    expect(told).toHaveLength(1);
    expect(told[0].body).toBe(`A roommate did not agree to the night of ${TOMORROW}.`);
    expect((await mine(student1)).visits.find((v) => v.id === id)).toMatchObject({ status: "refused", refusedBy: "roommate", canCancel: false });
    // The warden cannot approve what a roommate refused.
    expect((await act(warden, id, { action: "approve" })).status).toBe(409);
  });
});

describe("guests: the warden answers and keeps the door", () => {
  it("FR-WAR-11: only the warden reads the board, and only the warden answers a visit", async () => {
    for (const [name, cookie] of [["student", student4], ["technician", tech1], ["cleaner", cleaner], ["administrator", admin]] as const) {
      expect((await call("/api/guests", { cookie })).status, name).toBe(403);
      if (name !== "student") expect((await act(cookie, todayId, { action: "approve" })).status, name).toBe(403);
    }
    expect((await call("/api/guests")).status).toBe(401);
    expect((await act(undefined, todayId, { action: "approve" })).status).toBe(401);
    expect((await act(warden, todayId, { action: "approve" }, OTHER_SITE)).status).toBe(403);
    for (const bad of [{}, { action: "delete" }, { action: "refuse" }, { action: "refuse", reason: "no" }]) expect((await act(warden, todayId, bad)).status, JSON.stringify(bad)).toBe(400);
    expect((await act(warden, "no-such-visit", { action: "approve" })).status).toBe(404);
    expect((await row(todayId)).status).toBe("waiting-warden");
  });

  it("FR-WAR-12: a guest without permission may not enter: a visit that is not approved cannot be checked in", async () => {
    const early = await act(warden, todayId, { action: "check-in" });
    expect(early.status).toBe(409);
    expect(early.data.error).toBe("This guest has no permission. A guest without permission may not enter.");
    const cancelled = await act(warden, cancelledId, { action: "check-in" });
    expect(cancelled.status).toBe(409);
    expect((await row(todayId)).checkedInAt ?? null).toBeNull();
  });

  it("FR-WAR-11: the warden approves once; the host is told", async () => {
    const waiting = (await board()).visits.find((v) => v.id === todayId);
    expect(waiting).toMatchObject({ hostName: "Test Student Four", guestName: GUEST, status: "waiting-warden", late: false });
    const approved = await act(warden, todayId, { action: "approve" });
    expect(approved.status).toBe(200);
    expect(approved.data.status).toBe("approved");
    const stored = await row(todayId);
    expect([stored.status, stored.decidedById]).toEqual(["approved", "test-warden"]);
    const again = await act(warden, todayId, { action: "refuse", reason: REASON });
    expect(again.status).toBe(409);
    expect(again.data.error).toBe("This visit does not wait for your answer.");
    expect(await notices("guest-approved", "test-student4")).toHaveLength(1);
    const logged = await events("guest-decided", "test-warden");
    expect(logged.map((e) => [e.detail, e.subjectId, e.targetId])).toEqual([[`Guest visit of ${NOW.date} approved.`, "test-student4", todayId]]);
    expect((await mine(student4)).visits.find((v) => v.id === todayId)).toMatchObject({ status: "approved" });
  });

  it("FR-WAR-11: a refusal has a reason that the host reads; it is not in the notice or the log", async () => {
    const made = await register(student4, visitTomorrow);
    expect(made.status).toBe(201);
    refusedId = made.data.id;
    const refused = await act(warden, refusedId, { action: "refuse", reason: REASON });
    expect(refused.status).toBe(200);
    expect(refused.data.status).toBe("refused");
    expect((await mine(student4)).visits.find((v) => v.id === refusedId)).toMatchObject({ status: "refused", refusedBy: "warden", reason: REASON, canCancel: false });
    const told = await notices("guest-refused", "test-student4");
    expect(told).toHaveLength(1);
    expect(`${told[0].title} ${told[0].body}`).not.toContain("Too many guests");
    const logged = await events("guest-decided", "test-warden");
    expect(logged.map((e) => e.detail)).toContain(`Guest visit of ${TOMORROW} refused, with a reason.`);
    expect(JSON.stringify(logged)).not.toContain("Too many guests");
    // A refused guest may not enter.
    expect((await act(warden, refusedId, { action: "check-in" })).status).toBe(409);
  });

  it("FR-WAR-12: an approved guest is checked in only on the day of the visit", async () => {
    const made = await register(student4, visitTomorrow);
    expect(made.status).toBe(201);
    tomorrowId = made.data.id;
    expect((await act(warden, tomorrowId, { action: "approve" })).status).toBe(200);
    const early = await act(warden, tomorrowId, { action: "check-in" });
    expect(early.status).toBe(409);
    expect(early.data.error).toBe(`This visit is on ${TOMORROW}. The guest can be checked in on that day.`);
    expect((await board()).visits.find((v) => v.id === tomorrowId)).toMatchObject({ status: "approved", checkedInAt: null });
  });

  it("FR-WAR-12: the warden checks the guest in and out, once each, and sees who is in the building", async () => {
    const out = await act(warden, todayId, { action: "check-out" });
    expect(out.status).toBe(409);
    expect(out.data.error).toBe("This guest is not checked in.");
    const checkedIn = await act(warden, todayId, { action: "check-in" });
    expect(checkedIn.status).toBe(200);
    expect(checkedIn.data.checkedInAt).toBeTruthy();
    expect((await act(warden, todayId, { action: "check-in" })).status).toBe(409);
    const inside = (await board()).visits.filter((v) => v.checkedInAt && !v.checkedOutAt);
    expect(inside.map((v) => v.id)).toEqual([todayId]);
    expect((await row(todayId)).checkedInById).toBe("test-warden");
    // The host can no longer cancel, and reads that the guest is inside.
    const late = await act(student4, todayId, { action: "cancel" });
    expect(late.status).toBe(409);
    expect(late.data.error).toBe("The guest has already been checked in.");
    expect((await mine(student4)).visits.find((v) => v.id === todayId)?.checkedInAt).toBeTruthy();
    const checkedOut = await act(warden, todayId, { action: "check-out" });
    expect(checkedOut.status).toBe(200);
    expect(checkedOut.data.checkedOutAt).toBeTruthy();
    const again = await act(warden, todayId, { action: "check-out" });
    expect(again.status).toBe(409);
    expect(again.data.error).toBe("This guest is already checked out.");
    expect((await board()).visits.filter((v) => v.checkedInAt && !v.checkedOutAt)).toEqual([]);
    const logged = await events("guest-checked", "test-warden");
    expect(logged.map((e) => e.detail)).toEqual([`Guest of the visit of ${NOW.date} checked in.`, `Guest of the visit of ${NOW.date} checked out.`]);
  });

  it("FR-WAR-09: the sixth registration of one student in 24 hours is refused and logged", async () => {
    // The fourth test student has registered five guests in this file.
    expect(await all("guest_visits", [Query.equal("hostId", "test-student4")])).toHaveLength(5);
    const sixth = await register(student4, visitTomorrow);
    expect(sixth.status).toBe(429);
    expect(sixth.data.error).toBe("At most 5 guests can be registered in 24 hours. Please try again later.");
    expect(await all("guest_visits", [Query.equal("hostId", "test-student4")])).toHaveLength(5);
    const refused = (await events("rate-limited", "test-student4")).filter((e) => e.targetType === "guest-visit");
    expect(refused).toHaveLength(1);
    expect(refused[0].outcome).toBe("refused");
  });

  it("FR-WAR-17: the warden of one dormitory does not see or answer a visit of another dormitory", async () => {
    // The second test student lives in Dormitory B, which has no warden.
    const made = await register(student2, visitTomorrow);
    expect(made.status).toBe(201);
    otherDormId = made.data.id;
    expect((await row(otherDormId)).dormitoryId).toBe("dorm-dormitory-b");
    const seen = await board();
    expect(seen.dormitory).toBe("Dormitory A");
    expect(seen.visits.some((v) => v.id === otherDormId)).toBe(false);
    for (const action of ["approve", "check-in", "check-out"]) expect((await act(warden, otherDormId, { action })).status, action).toBe(404);
    expect((await act(warden, otherDormId, { action: "refuse", reason: REASON })).status).toBe(404);
    expect((await row(otherDormId)).status).toBe("waiting-warden");
    // What the board sends holds names and rooms, never the ID of an account or an e-mail address.
    expect(JSON.stringify(seen)).not.toMatch(/hostId|roommateIds|agreedIds|decidedById|checkedInById|dormitoryId|roomId|test-student|test-warden|@/);
    expect(seen.visits.every((v) => v.place.startsWith("Dormitory A"))).toBe(true);
  });
});
