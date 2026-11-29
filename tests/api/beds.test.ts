/**
 * Phase 2 of the upgrade: beds, room facts, room ranges and the marks for
 * faults that come back. HTTP-level tests against a running site (see
 * tests/api/auth.test.ts for how to run them).
 *
 * Everything is created under names that start with BED-TEST, with the test
 * accounts only, and is removed again afterwards. Needs the database step
 * of Phase 2 (npm run appwrite:setup).
 */
import { Query } from "node-appwrite";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { today } from "../../lib/accommodation";
import { bedIdOf } from "../../lib/bed-plan";
import { RUN_STARTED, call, removeReport, removeTestEvents, signIn, tablesDB } from "./helpers";

const DB = "dfrmms";
const MARK = "BED-TEST";
const RUN = Date.now().toString(36);
const ROOMLESS = ["test-roomless1", "test-roomless2", "test-roomless3", "test-roomless4"];
const TODAY = today();
const day = (offset: number) => {
  const d = new Date(`${TODAY}T00:00:00.000Z`);
  d.setUTCDate(d.getUTCDate() + offset);
  return d.toISOString().slice(0, 10);
};

type BedView = { id: string; letter: string; state: string; blockedReason: string | null; residentName: string | null; allocationId: string | null };
type RoomView = {
  id: string; number: string; capacity: number; status: string; ownBathroom: boolean; ownKitchen: boolean; note: string | null; occupiedToday: number;
  beds: BedView[]; withoutBed: { allocationId: string; residentName: string }[]; openFaults: number; repeatFaults: string[]; dormitoryId: string;
};

let admin = "", tech = "", student = "", warden = "", student4 = "";
let dormId = "", typeId = "", roomId = "", otherRoomId = "";
const createdReports: string[] = [];
const stay: Record<string, string> = {}; // account ID -> allocation ID

const post = (path: string, cookie: string | undefined, body: unknown, origin?: string) => call(`/api/accommodation/${path}`, { method: "POST", cookie, body, origin });
const patch = (path: string, cookie: string | undefined, body: unknown, origin?: string) => call(`/api/accommodation/${path}`, { method: "PATCH", cookie, body, origin });
const all = async (tableId: string, queries: string[] = []) => (await tablesDB.listRows({ databaseId: DB, tableId, queries: [...queries, Query.limit(500)] })).rows;
const drop = (tableId: string, rowId: string) =>
  tablesDB.deleteRow({ databaseId: DB, tableId, rowId }).catch(() => tablesDB.deleteRow({ databaseId: DB, tableId, rowId }).catch(() => {}));
const board = async () => (await call("/api/accommodation", { cookie: admin })).data as { rooms: RoomView[]; sharedAreas: { dormitoryId: string; dormitoryName: string; area: string; open: number; repeat: string[] }[] };
const roomOf = async (id: string) => (await board()).rooms.find((r) => r.id === id)!;
const bedOf = (room: RoomView, letter: string) => room.beds.find((b) => b.letter === letter)!;
const storedBeds = (id: string) => all("beds", [Query.equal("roomId", id)]);
const roomBody = (number: string, over: Record<string, unknown> = {}) => ({ dormitoryId: dormId, number, floor: 4, roomTypeId: typeId, capacity: 3, ...over });
const chooseBed = (allocationId: string, bedId: unknown, cookie: string | undefined = admin, origin?: string) => patch(`allocations/${allocationId}`, cookie, { action: "bed", bedId }, origin);
const place = async (residentId: string, room: string, extra: Record<string, unknown> = {}) => {
  const res = await post("allocations", admin, { residentId, roomId: room, startDate: TODAY, endDate: null, ...extra });
  if (res.status === 201) stay[residentId] = res.data.allocation.id;
  return res;
};

/** Remove everything these tests create. Only rows of test accounts and rows named BED-TEST are touched. */
async function cleanUp() {
  for (const id of createdReports.splice(0)) await removeReport(id);
  const dormitories = (await all("dormitories")).filter((d) => String(d.name).startsWith(MARK));
  const rooms = dormitories.length ? await all("rooms", [Query.equal("dormitoryId", dormitories.map((d) => d.$id))]) : [];
  for (const a of await all("allocations", [Query.equal("residentId", ROOMLESS)])) await drop("allocations", a.$id);
  if (rooms.length) {
    for (const a of await all("allocations", [Query.equal("roomId", rooms.map((r) => r.$id))])) await drop("allocations", a.$id);
    for (const b of await all("beds", [Query.equal("roomId", rooms.map((r) => r.$id))])) await drop("beds", b.$id);
  }
  for (const r of rooms) await drop("rooms", r.$id);
  for (const d of dormitories) await drop("dormitories", d.$id);
  for (const t of (await all("room_types")).filter((t) => String(t.name).startsWith(MARK))) await drop("room_types", t.$id);
  for (const n of await all("notifications", [Query.equal("userId", ROOMLESS)])) await drop("notifications", n.$id);
  for (const id of ROOMLESS) await tablesDB.updateRow({ databaseId: DB, tableId: "users", rowId: id, data: { dormitory: null, roomNumber: null } }).catch(() => {});
}

beforeAll(async () => {
  await cleanUp(); // leftovers from an interrupted run
  [admin, tech, student, warden, student4] = await Promise.all([signIn("admin"), signIn("tech1"), signIn("student1"), signIn("warden"), signIn("student4")]);
  dormId = (await post("dormitories", admin, { name: `${MARK} House ${RUN}`, address: "SAMPLE address" })).data.dormitory.id;
  typeId = (await post("room-types", admin, { name: `${MARK} Triple ${RUN}` })).data.roomType.id;
});
afterAll(async () => {
  await cleanUp();
  await removeTestEvents(RUN_STARTED);
});

describe("a room and its beds", () => {
  it("FR-BED-01: a new room gets one bed for each place, lettered from A, and nothing has to be typed", async () => {
    const res = await post("rooms", admin, roomBody("401"));
    expect(res.status).toBe(201);
    roomId = res.data.room.id;
    const room = await roomOf(roomId);
    expect(room.beds.map((b) => b.letter)).toEqual(["A", "B", "C"]);
    expect(room.beds.every((b) => b.state === "free" && b.residentName === null)).toBe(true);
    const stored = await storedBeds(roomId);
    expect(stored.map((b) => b.$id).sort()).toEqual(["A", "B", "C"].map((l) => bedIdOf(roomId, l)).sort());
    // The browser is granted nothing on a bed row.
    expect(stored.every((b) => b.$permissions.length === 0 && b.dormitoryId === dormId && b.active === true)).toBe(true);
  });
  it("FR-BED-01: more places add a bed; fewer places retire beds and delete none", async () => {
    expect((await patch(`rooms/${roomId}`, admin, roomBody("401", { capacity: 4 }))).status).toBe(200);
    expect((await roomOf(roomId)).beds.map((b) => b.letter)).toEqual(["A", "B", "C", "D"]);
    expect((await patch(`rooms/${roomId}`, admin, roomBody("401", { capacity: 2 }))).status).toBe(200);
    expect((await roomOf(roomId)).beds.map((b) => b.letter)).toEqual(["A", "B"]);
    const stored = await storedBeds(roomId);
    expect(stored).toHaveLength(4);
    expect(stored.filter((b) => b.active === false).map((b) => b.letter).sort()).toEqual(["C", "D"]);
  });
  it("FR-BED-01: when the place comes back, the same bed comes back", async () => {
    expect((await patch(`rooms/${roomId}`, admin, roomBody("401", { capacity: 3 }))).status).toBe(200);
    expect((await roomOf(roomId)).beds.map((b) => b.id)).toEqual(["A", "B", "C"].map((l) => bedIdOf(roomId, l)));
    expect(await storedBeds(roomId)).toHaveLength(4);
  });
  it("FR-BED-07: a room carries a status, a bathroom, a kitchen and a note", async () => {
    const res = await patch(`rooms/${roomId}`, admin, roomBody("401", { status: "under-repair", ownBathroom: true, ownKitchen: true, note: "Window frame" }));
    expect(res.status).toBe(200);
    expect(await roomOf(roomId)).toMatchObject({ status: "under-repair", ownBathroom: true, ownKitchen: true, note: "Window frame" });
  });
  it("FR-BED-07: a room under repair takes no new resident", async () => {
    const res = await place(ROOMLESS[0], roomId);
    expect(res.status).toBe(409);
    expect(res.data.error).toBe("This room is under repair. It takes no new resident.");
    expect((await patch(`rooms/${roomId}`, admin, roomBody("401", { status: "available" }))).status).toBe(200);
    expect(await roomOf(roomId)).toMatchObject({ status: "available", ownBathroom: false, note: null });
  });
  it("SEC-07: a status that does not exist, a note that is too long and a bathroom that is not yes or no are refused", async () => {
    for (const bad of [{ status: "demolished" }, { note: "x".repeat(301) }, { ownBathroom: "yes" }, { status: { $ne: "" } }]) {
      expect((await patch(`rooms/${roomId}`, admin, roomBody("401", bad))).status, JSON.stringify(bad).slice(0, 40)).toBe(400);
    }
    expect((await roomOf(roomId)).status).toBe("available");
  });
});

describe("giving a bed by hand", () => {
  it("FR-BED-03: a resident placed in a room has no bed until the administrator gives one (D58)", async () => {
    expect((await place(ROOMLESS[0], roomId)).status).toBe(201);
    const room = await roomOf(roomId);
    expect(room.occupiedToday).toBe(1);
    expect(room.beds.every((b) => b.state === "free")).toBe(true);
    expect(room.withoutBed).toEqual([{ allocationId: stay[ROOMLESS[0]], residentName: "Test Roomless One" }]);
  });
  it("FR-BED-03: the administrator gives the resident a bed; it is stored, recorded and the resident is told", async () => {
    const res = await chooseBed(stay[ROOMLESS[0]], bedIdOf(roomId, "A"));
    expect(res.status).toBe(200);
    const room = await roomOf(roomId);
    expect(bedOf(room, "A")).toMatchObject({ state: "occupied", residentName: "Test Roomless One", allocationId: stay[ROOMLESS[0]] });
    expect(room.withoutBed).toEqual([]);
    expect((await tablesDB.getRow({ databaseId: DB, tableId: "allocations", rowId: stay[ROOMLESS[0]] })).bedId).toBe(bedIdOf(roomId, "A"));
    const told = await all("notifications", [Query.equal("userId", ROOMLESS[0]), Query.equal("title", "Your bed was chosen")]);
    expect(told).toHaveLength(1);
    expect(told[0].body).toMatch(/room 401, bed A\.$/);
    const logged = await all("security_events", [Query.equal("targetId", stay[ROOMLESS[0]]), Query.equal("type", "allocation-changed")]);
    expect(logged.some((e) => e.detail === "Bed A." && e.actorId === "test-admin" && e.subjectId === ROOMLESS[0])).toBe(true);
  });
  it("FR-BED-03: one bed has one resident: a second resident cannot be given a bed that is taken", async () => {
    expect((await place(ROOMLESS[1], roomId)).status).toBe(201);
    const res = await chooseBed(stay[ROOMLESS[1]], bedIdOf(roomId, "A"));
    expect(res.status).toBe(409);
    expect(res.data.error).toBe("Bed A is taken in that period.");
    expect((await chooseBed(stay[ROOMLESS[1]], bedIdOf(roomId, "B"))).status).toBe(200);
    expect(bedOf(await roomOf(roomId), "B").residentName).toBe("Test Roomless Two");
  });
  it("FR-BED-03: a resident can be moved to another bed of the room, and taken out of a bed", async () => {
    expect((await chooseBed(stay[ROOMLESS[0]], bedIdOf(roomId, "C"))).status).toBe(200);
    let room = await roomOf(roomId);
    expect([bedOf(room, "A").state, bedOf(room, "C").residentName]).toEqual(["free", "Test Roomless One"]);
    expect((await chooseBed(stay[ROOMLESS[0]], null)).status).toBe(200);
    room = await roomOf(roomId);
    expect(bedOf(room, "C").state).toBe("free");
    expect(room.withoutBed.map((r) => r.residentName)).toEqual(["Test Roomless One"]);
    expect(room.occupiedToday).toBe(2); // out of the bed, still in the room
  });
  it("FR-BED-03: two requests for one bed at the same moment give it to exactly one resident", async () => {
    expect((await chooseBed(stay[ROOMLESS[1]], null)).status).toBe(200);
    const results = await Promise.all([chooseBed(stay[ROOMLESS[0]], bedIdOf(roomId, "A")), chooseBed(stay[ROOMLESS[1]], bedIdOf(roomId, "A"))]);
    expect(results.map((r) => r.status).sort()).toEqual([200, 409]);
    const holders = (await all("allocations", [Query.equal("roomId", roomId), Query.equal("bedId", bedIdOf(roomId, "A"))])).map((a) => a.residentId);
    expect(holders).toHaveLength(1);
    expect(bedOf(await roomOf(roomId), "A").state).toBe("occupied");
  });
  it("FR-BED-03: a bed of another room, a bed that does not exist and a retired bed are refused in the same words", async () => {
    otherRoomId = (await post("rooms", admin, roomBody("402"))).data.room.id;
    const target = stay[ROOMLESS[0]];
    for (const bedId of [bedIdOf(otherRoomId, "A"), "no-such-bed", bedIdOf(roomId, "D")]) {
      const res = await chooseBed(target, bedId);
      expect(res.status, bedId).toBe(400);
      expect(res.data.error, bedId).toBe("Choose a bed of this room.");
    }
  });
  it("SEC-07: a bed value that is not an ID is refused", async () => {
    const target = stay[ROOMLESS[0]];
    for (const bad of [{ $ne: "" }, ["x"], "a b", "x".repeat(40), 7, undefined]) expect((await chooseBed(target, bad)).status, JSON.stringify(bad)).toBe(400);
  });
  it("FR-BED-03: a room and a bed can be given in one step, and a taken bed refuses the whole step", async () => {
    const taken = await place(ROOMLESS[2], roomId, { bedId: bedIdOf(roomId, "A") });
    expect(taken.status).toBe(409);
    expect((await all("allocations", [Query.equal("residentId", ROOMLESS[2])])).length).toBe(0);
    const ok = await place(ROOMLESS[2], roomId, { bedId: bedIdOf(roomId, "C") });
    expect(ok.status).toBe(201);
    expect(bedOf(await roomOf(roomId), "C").residentName).toBe("Test Roomless Three");
  });
  it("SEC-04: only an administrator chooses a bed", async () => {
    const target = stay[ROOMLESS[2]];
    for (const cookie of [student, tech, warden]) expect((await chooseBed(target, null, cookie)).status).toBe(403);
    expect((await call(`/api/accommodation/allocations/${target}`, { method: "PATCH", body: { action: "bed", bedId: null } })).status).toBe(401);
    expect((await chooseBed(target, null, admin, "https://evil.example")).status).toBe(403);
    expect(bedOf(await roomOf(roomId), "C").residentName).toBe("Test Roomless Three");
  });
  it("SEC-04: an allocation that does not exist is \"not found\", and one that is over gets no bed", async () => {
    expect((await chooseBed("no-such-allocation", bedIdOf(roomId, "A"))).status).toBe(404);
    const later = await post("allocations", admin, { residentId: ROOMLESS[3], roomId: otherRoomId, startDate: day(5), endDate: null });
    expect(later.status).toBe(201);
    expect((await patch(`allocations/${later.data.allocation.id}`, admin, { action: "cancel" })).status).toBe(200);
    const res = await chooseBed(later.data.allocation.id, bedIdOf(otherRoomId, "A"));
    expect(res.status).toBe(400);
    expect(res.data.error).toBe("This allocation is already over.");
  });
});

describe("blocking a bed and keeping beds that have a resident", () => {
  it("FR-BED-04: a room cannot get fewer places than it has residents", async () => {
    const res = await patch(`rooms/${roomId}`, admin, roomBody("401", { capacity: 2 }));
    expect(res.status).toBe(409);
    expect(res.data.error).toMatch(/3 residents allocated/);
    expect((await roomOf(roomId)).beds).toHaveLength(3);
  });
  it("FR-BED-04: a room cannot lose a bed that has a resident, also when it has places enough", async () => {
    // One resident in the last bed of a room with three places: two places would be enough, but bed C would go.
    expect((await place(ROOMLESS[3], otherRoomId, { bedId: bedIdOf(otherRoomId, "C") })).status).toBe(201);
    const res = await patch(`rooms/${otherRoomId}`, admin, roomBody("402", { capacity: 2 }));
    expect(res.status).toBe(409);
    expect(res.data.error).toBe("Bed C has a resident. Move the resident to another bed first.");
    expect((await roomOf(otherRoomId)).beds.map((b) => b.letter)).toEqual(["A", "B", "C"]);
  });
  it("FR-BED-04: a bed with a resident cannot be blocked", async () => {
    const res = await patch(`beds/${bedIdOf(otherRoomId, "C")}`, admin, { blocked: true, reason: "Broken frame" });
    expect(res.status).toBe(409);
    expect(res.data.error).toBe("Bed C has a resident. Move the resident to another bed first.");
    expect(bedOf(await roomOf(otherRoomId), "C").state).toBe("occupied");
  });
  it("FR-BED-05: one bed is blocked with a reason while the room stays in use", async () => {
    const res = await patch(`beds/${bedIdOf(otherRoomId, "B")}`, admin, { blocked: true, reason: "Broken frame" });
    expect(res.status).toBe(200);
    expect(res.data.bed).toMatchObject({ letter: "B", blocked: true, blockedReason: "Broken frame" });
    const room = await roomOf(otherRoomId);
    expect(bedOf(room, "B")).toMatchObject({ state: "blocked", blockedReason: "Broken frame" });
    expect(room.status).toBe("available");
    expect([bedOf(room, "A").state, bedOf(room, "C").state]).toEqual(["free", "occupied"]);
  });
  it("FR-BED-05: a blocked bed cannot be given, and it is free again once it is unblocked", async () => {
    const res = await chooseBed(stay[ROOMLESS[3]], bedIdOf(otherRoomId, "B"));
    expect(res.status).toBe(409);
    expect(res.data.error).toBe("Bed B is blocked.");
    expect(bedOf(await roomOf(otherRoomId), "C").residentName).toBe("Test Roomless Four");
    expect((await patch(`beds/${bedIdOf(otherRoomId, "B")}`, admin, { blocked: false })).status).toBe(200);
    expect(bedOf(await roomOf(otherRoomId), "B")).toMatchObject({ state: "free", blockedReason: null });
  });
  it("FR-BED-05: blocking needs a reason in words", async () => {
    for (const body of [{ blocked: true }, { blocked: true, reason: "  " }, { blocked: true, reason: "x".repeat(201) }, { blocked: "yes", reason: "Broken" }, {}]) {
      expect((await patch(`beds/${bedIdOf(otherRoomId, "A")}`, admin, body)).status, JSON.stringify(body).slice(0, 40)).toBe(400);
    }
    expect(bedOf(await roomOf(otherRoomId), "A").state).toBe("free");
  });
  it("SEC-04: only an administrator blocks a bed, and a bed that does not exist is \"not found\"", async () => {
    const path = `beds/${bedIdOf(otherRoomId, "A")}`;
    const body = { blocked: true, reason: "Broken frame" };
    for (const cookie of [student, tech, warden]) expect((await patch(path, cookie, body)).status).toBe(403);
    expect((await patch(path, undefined, body)).status).toBe(401);
    expect((await patch(path, admin, body, "https://evil.example")).status).toBe(403);
    expect((await patch("beds/no-such-bed", admin, body)).status).toBe(404);
    expect((await patch(`beds/${bedIdOf(roomId, "D")}`, admin, body)).status).toBe(404); // a retired bed
    expect(bedOf(await roomOf(otherRoomId), "A").state).toBe("free");
  });
});

describe("adding a range of rooms", () => {
  const range = (from: string, to: string, over: Record<string, unknown> = {}) => ({ dormitoryId: dormId, from, to, floor: 5, roomTypeId: typeId, capacity: 2, ...over });

  it("FR-BED-08: a range adds every room of it, each with its beds", async () => {
    const res = await post("rooms/range", admin, range("501", "505"));
    expect(res.status).toBe(201);
    expect(res.data).toEqual({ created: ["501", "502", "503", "504", "505"], skipped: [] });
    const rooms = (await board()).rooms.filter((r) => r.dormitoryId === dormId && r.number.startsWith("50"));
    expect(rooms).toHaveLength(5);
    expect(rooms.every((r) => r.capacity === 2 && r.beds.map((b) => b.letter).join("") === "AB" && r.status === "available")).toBe(true);
  });
  it("FR-BED-08: a number the dormitory already has is skipped and left as it is", async () => {
    const res = await post("rooms/range", admin, range("504", "507", { capacity: 1 }));
    expect(res.status).toBe(201);
    expect(res.data).toEqual({ created: ["506", "507"], skipped: ["504", "505"] });
    const rooms = (await board()).rooms.filter((r) => r.dormitoryId === dormId);
    expect(rooms.find((r) => r.number === "504")!.capacity).toBe(2);
    expect(rooms.find((r) => r.number === "506")!.beds.map((b) => b.letter)).toEqual(["A"]);
  });
  it("FR-BED-08: a range that runs backwards, is too long or is not made of whole numbers is refused and adds nothing", async () => {
    const before = (await all("rooms", [Query.equal("dormitoryId", dormId)])).length;
    for (const [from, to] of [["520", "510"], ["600", "660"], ["12A", "14"], ["", "5"]]) expect((await post("rooms/range", admin, range(from, to))).status, `${from}-${to}`).toBe(400);
    expect((await post("rooms/range", admin, range("601", "602", { capacity: 13 }))).status).toBe(400);
    expect((await post("rooms/range", admin, range("601", "602", { dormitoryId: "no-such-dormitory" }))).status).toBe(400);
    expect((await all("rooms", [Query.equal("dormitoryId", dormId)])).length).toBe(before);
  });
  it("SEC-04: only an administrator adds a range of rooms", async () => {
    for (const cookie of [student, tech, warden]) expect((await post("rooms/range", cookie, range("701", "702"))).status).toBe(403);
    expect((await post("rooms/range", undefined, range("701", "702"))).status).toBe(401);
    expect((await post("rooms/range", admin, range("701", "702"), "https://evil.example")).status).toBe(403);
    expect((await board()).rooms.some((r) => r.dormitoryId === dormId && r.number === "701")).toBe(false);
  });
});

describe("the numbers and the marks", () => {
  it("FR-BED-06: what is sent of a room agrees with the rows in the database", async () => {
    const rooms = (await board()).rooms.filter((r) => r.dormitoryId === dormId);
    for (const room of rooms) {
      const beds = (await storedBeds(room.id)).filter((b) => b.active !== false);
      const living = (await all("allocations", [Query.equal("roomId", room.id), Query.equal("status", "active")])).filter((a) => a.startDate <= TODAY && (!a.endDate || a.endDate >= TODAY));
      expect(room.beds.length, room.number).toBe(beds.length);
      expect(room.occupiedToday, room.number).toBe(living.length);
      expect(room.beds.filter((b) => b.state === "occupied").length + room.withoutBed.length, room.number).toBe(living.length);
    }
  });
  it("FR-BED-06: residents see nothing of the board: the list of rooms is for administrators", async () => {
    for (const cookie of [student, tech, warden]) expect((await call("/api/accommodation", { cookie })).status).toBe(403);
  });
  it("FR-BED-09: the same kind of fault twice in one room within 60 days marks the room, and unfinished faults are counted", async () => {
    // The room the fourth test student lives in. The place of a report comes from the reporter's own allocation.
    const myRoomId = (await all("allocations", [Query.equal("residentId", "test-student4"), Query.equal("status", "active")]))[0].roomId as string;
    const mine = async () => (await board()).rooms.find((r) => r.id === myRoomId)!;
    const before = await mine();
    for (const title of ["tap drips", "tap drips again"]) {
      const res = await call("/api/reports", { method: "POST", cookie: student4, body: { title: `${MARK} ${title}`, category: "plumbing", urgency: "normal", description: "The tap in the room drips all night." } });
      expect(res.status).toBe(201);
      createdReports.push(res.data.report.id);
    }
    const after = await mine();
    expect(after.repeatFaults).toContain("plumbing");
    expect(after.openFaults).toBe(before.openFaults + 2);
  });
  it("FR-BED-11: a shared area with an unfinished and a repeated fault gets a line of its own, not a mark on a room", async () => {
    const myRoomId = (await all("allocations", [Query.equal("residentId", "test-student4"), Query.equal("status", "active")]))[0].roomId as string;
    const roomBefore = (await board()).rooms.find((r) => r.id === myRoomId)!;
    for (const title of ["laundry socket", "laundry socket again"]) {
      const res = await call("/api/reports", { method: "POST", cookie: student4, body: { title: `${MARK} ${title}`, category: "electrical", urgency: "normal", description: "The socket in the laundry room sparks.", location: "shared", area: "laundry" } });
      expect(res.status).toBe(201);
      createdReports.push(res.data.report.id);
    }
    const data = await board();
    const line = data.sharedAreas.find((row) => row.dormitoryId === roomBefore.dormitoryId && row.area === "laundry")!;
    expect(line.open).toBeGreaterThanOrEqual(2);
    expect(line.repeat).toContain("electrical");
    expect(line.dormitoryName.length).toBeGreaterThan(0);
    const roomAfter = data.rooms.find((r) => r.id === myRoomId)!;
    expect(roomAfter.openFaults).toBe(roomBefore.openFaults);
    expect(roomAfter.repeatFaults).not.toContain("electrical");
  });
});
