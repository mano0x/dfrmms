import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { MAX_ROOM_CAPACITY, allocationProblem, roomInputSchema, roomRangeInputSchema, roomStatusOf, roomView, type Room } from "../../lib/accommodation";
import { BED_LETTERS, MAX_BEDS, bedIdOf, bedLetters, planBeds, planIsEmpty } from "../../lib/bed-plan";
import {
  MAX_ROOMS_IN_RANGE, NOT_A_BED_OF_THIS_ROOM, bedChoiceInputSchema, bedChoiceProblem, bedStateOf, blockInputSchema, blockProblem, faultsByRoom,
  byUsualPlaces, faultsBySharedArea, freeBedsOf, holderOf, occupancyByType, occupancyOf, retireProblem, roomBedsOf, roomMatches, roomNumbersInRange, usualPlaces,
  type Bed, type FaultMark, type RoomBeds, type Stay,
} from "../../lib/beds";
import { SETTINGS } from "../../lib/settings";

const ON = "2026-11-29";
const NOW = new Date("2026-11-29T10:00:00.000Z");

const bed = (letter: string, over: Partial<Bed> = {}): Bed => ({
  id: bedIdOf("room-1", letter), roomId: "room-1", dormitoryId: "dorm-a", letter, blocked: false, blockedReason: null, active: true, ...over,
});
const stay = (id: string, bedLetter: string | null, over: Partial<Stay> = {}): Stay => ({
  id, residentId: `resident-${id}`, roomId: "room-1", status: "active", startDate: "2026-09-01", endDate: null, bedId: bedLetter ? bedIdOf("room-1", bedLetter) : null, ...over,
});
const room = (over: Partial<RoomBeds> = {}): RoomBeds => ({ status: "available", places: 2, blocked: 0, filled: 0, ...over });
const fault = (over: Partial<FaultMark> = {}): FaultMark => ({
  roomId: "room-1", dormitoryId: "dorm-a", category: "plumbing", status: "closed", locationType: "room", area: null, createdAt: "2026-11-20T08:00:00.000Z", ...over,
});

describe("the beds of a room", () => {
  it("FR-BED-01: a room has one bed for each place, lettered A, B, C and so on", () => {
    expect(bedLetters(1)).toEqual(["A"]);
    expect(bedLetters(2)).toEqual(["A", "B"]);
    expect(bedLetters(3)).toEqual(["A", "B", "C"]);
    expect(bedLetters(6)).toEqual(["A", "B", "C", "D", "E", "F"]);
  });
  it("FR-BED-01: there is a letter for every place a room can have, and no bed for a number that is not a number of places", () => {
    expect(MAX_BEDS).toBe(MAX_ROOM_CAPACITY);
    expect(bedLetters(MAX_ROOM_CAPACITY)).toHaveLength(MAX_ROOM_CAPACITY);
    expect(new Set(BED_LETTERS).size).toBe(BED_LETTERS.length);
    for (const odd of [0, -1, Number.NaN, Number.POSITIVE_INFINITY]) expect(bedLetters(odd)).toEqual([]);
    expect(bedLetters(99)).toHaveLength(MAX_BEDS);
    expect(bedLetters(2.9)).toEqual(["A", "B"]);
  });
  it("FR-BED-01: the ID of a bed comes from its room and its letter, so the same bed cannot be created twice", () => {
    expect(bedIdOf("room-1", "A")).toBe(bedIdOf("room-1", "A"));
    expect(bedIdOf("room-1", "A")).not.toBe(bedIdOf("room-1", "B"));
    expect(bedIdOf("room-1", "A")).not.toBe(bedIdOf("room-2", "A"));
  });
  it("FR-BED-01: a bed ID fits a row ID whatever the room's ID looks like", () => {
    const roomIds = ["r", "room-dormitory-a-204", "x".repeat(36), "6929f1c2001a3b4c5d6e", "room.with_odd-chars.1"];
    const ids = roomIds.flatMap((roomId) => BED_LETTERS.map((letter) => bedIdOf(roomId, letter)));
    for (const id of ids) expect(id).toMatch(/^[a-z0-9-]{22}$/);
    expect(new Set(ids).size).toBe(ids.length);
  });
  it("FR-BED-01: a new room gets all its beds", () => {
    expect(planBeds(3, [])).toEqual({ create: ["A", "B", "C"], reactivate: [], retire: [] });
  });
  it("FR-BED-01: a room whose beds are right needs nothing", () => {
    const plan = planBeds(2, [{ letter: "A", active: true }, { letter: "B", active: true }]);
    expect(plan).toEqual({ create: [], reactivate: [], retire: [] });
    expect(planIsEmpty(plan)).toBe(true);
  });
  it("FR-BED-01: more places add beds; fewer places retire beds and delete none", () => {
    expect(planBeds(3, [{ letter: "A", active: true }, { letter: "B", active: true }])).toEqual({ create: ["C"], reactivate: [], retire: [] });
    expect(planBeds(1, [{ letter: "A", active: true }, { letter: "B", active: true }, { letter: "C", active: true }])).toEqual({ create: [], reactivate: [], retire: ["B", "C"] });
  });
  it("FR-BED-01: a retired bed comes back when the room gets its place back", () => {
    const plan = planBeds(2, [{ letter: "A", active: true }, { letter: "B", active: false }]);
    expect(plan).toEqual({ create: [], reactivate: ["B"], retire: [] });
    expect(planIsEmpty(plan)).toBe(false);
  });
  it("FR-BED-01: the plan for beds needs nothing but the number of places: the file imports nothing", () => {
    expect(readFileSync("lib/bed-plan.ts", "utf8")).not.toMatch(/^\s*import\s/m);
  });
});

describe("the state of a bed", () => {
  it("FR-BED-02: a bed nobody sleeps in is free", () => {
    expect(bedStateOf(bed("A"), [], ON)).toBe("free");
    expect(bedStateOf(bed("A"), [stay("1", "B")], ON)).toBe("free");
  });
  it("FR-BED-02: a bed is occupied by the resident who lives in it today", () => {
    const stays = [stay("1", "A")];
    expect(bedStateOf(bed("A"), stays, ON)).toBe("occupied");
    expect(holderOf(bed("A"), stays, ON)?.residentId).toBe("resident-1");
  });
  it("FR-BED-02: a stay that is over, cancelled or not started does not occupy the bed today", () => {
    expect(bedStateOf(bed("A"), [stay("1", "A", { endDate: "2026-11-28" })], ON)).toBe("free");
    expect(bedStateOf(bed("A"), [stay("1", "A", { status: "cancelled" })], ON)).toBe("free");
    expect(bedStateOf(bed("A"), [stay("1", "A", { status: "ended" })], ON)).toBe("free");
    expect(bedStateOf(bed("A"), [stay("1", "A", { startDate: "2026-12-01" })], ON)).toBe("free");
    expect(bedStateOf(bed("A"), [stay("1", "A", { endDate: ON })], ON)).toBe("occupied"); // the last day counts
  });
  it("FR-BED-02: a blocked bed without a resident is blocked", () => {
    expect(bedStateOf(bed("A", { blocked: true, blockedReason: "Broken frame" }), [], ON)).toBe("blocked");
  });
  it("FR-BED-02: a resident is never hidden: a bed marked blocked that has a resident is shown as occupied", () => {
    expect(bedStateOf(bed("A", { blocked: true }), [stay("1", "A")], ON)).toBe("occupied");
  });
});

describe("giving a resident a bed", () => {
  const wanted = { startDate: "2026-11-29", endDate: null };

  it("FR-BED-03: a free bed of the room can be given", () => {
    expect(bedChoiceProblem(bed("A"), { id: "room-1" }, [], wanted, ON)).toBeNull();
    expect(bedChoiceProblem(bed("B"), { id: "room-1" }, [stay("1", "A")], wanted, ON)).toBeNull();
  });
  it("FR-BED-03: one bed has one resident at a time", () => {
    expect(bedChoiceProblem(bed("A"), { id: "room-1" }, [stay("1", "A")], wanted, ON)).toBe("Bed A is taken in that period.");
  });
  it("FR-BED-03: a bed promised to somebody who moves in later is taken for a stay that would still be there", () => {
    const coming = [stay("1", "A", { startDate: "2027-01-10" })];
    expect(bedChoiceProblem(bed("A"), { id: "room-1" }, coming, wanted, ON)).toBe("Bed A is taken in that period.");
    expect(bedChoiceProblem(bed("A"), { id: "room-1" }, coming, { startDate: "2026-11-29", endDate: "2027-01-09" }, ON)).toBeNull();
  });
  it("FR-BED-03: a bed whose resident has left, or whose stay was cancelled, can be given again", () => {
    expect(bedChoiceProblem(bed("A"), { id: "room-1" }, [stay("1", "A", { endDate: "2026-11-28" })], wanted, ON)).toBeNull();
    expect(bedChoiceProblem(bed("A"), { id: "room-1" }, [stay("1", "A", { status: "cancelled" })], wanted, ON)).toBeNull();
  });
  it("FR-BED-03: a resident's own bed does not stand in their own way", () => {
    expect(bedChoiceProblem(bed("A"), { id: "room-1" }, [stay("1", "A")], { ...wanted, stayId: "1" }, ON)).toBeNull();
  });
  it("FR-BED-03: a bed of another room, a retired bed and no bed at all are refused", () => {
    expect(bedChoiceProblem(bed("A", { roomId: "room-2" }), { id: "room-1" }, [], wanted, ON)).toBe(NOT_A_BED_OF_THIS_ROOM);
    expect(bedChoiceProblem(bed("C", { active: false }), { id: "room-1" }, [], wanted, ON)).toBe(NOT_A_BED_OF_THIS_ROOM);
    expect(bedChoiceProblem(null, { id: "room-1" }, [], wanted, ON)).toBe(NOT_A_BED_OF_THIS_ROOM);
  });
  it("FR-BED-05: a blocked bed cannot be given", () => {
    expect(bedChoiceProblem(bed("A", { blocked: true }), { id: "room-1" }, [], wanted, ON)).toBe("Bed A is blocked.");
  });
  it("SEC-07: the bed sent with a request must be an ID or nothing", () => {
    expect(bedChoiceInputSchema.safeParse({ bedId: bedIdOf("room-1", "A") }).success).toBe(true);
    expect(bedChoiceInputSchema.safeParse({ bedId: null }).success).toBe(true);
    for (const bad of [{}, { bedId: "" }, { bedId: "a b" }, { bedId: { $ne: "" } }, { bedId: "x".repeat(37) }, { bedId: 7 }]) expect(bedChoiceInputSchema.safeParse(bad).success).toBe(false);
  });
});

describe("blocking and retiring a bed", () => {
  it("FR-BED-05: a free bed can be blocked", () => {
    expect(blockProblem(bed("B"), [stay("1", "A")], ON)).toBeNull();
  });
  it("FR-BED-04: a bed with a resident, now or coming, cannot be blocked", () => {
    expect(blockProblem(bed("A"), [stay("1", "A")], ON)).toBe("Bed A has a resident. Move the resident to another bed first.");
    expect(blockProblem(bed("A"), [stay("1", "A", { startDate: "2026-12-15" })], ON)).toMatch(/has a resident/);
    expect(blockProblem(bed("A"), [stay("1", "A", { endDate: "2026-11-01" })], ON)).toBeNull();
  });
  it("FR-BED-05: blocking needs a reason in words; unblocking needs none", () => {
    expect(blockInputSchema.safeParse({ blocked: true, reason: "Broken frame" }).success).toBe(true);
    expect(blockInputSchema.safeParse({ blocked: false }).success).toBe(true);
    for (const bad of [{ blocked: true }, { blocked: true, reason: "  " }, { blocked: true, reason: "ab" }, { blocked: "yes", reason: "Broken" }, { reason: "Broken" }, { blocked: true, reason: "x".repeat(201) }]) {
      expect(blockInputSchema.safeParse(bad).success).toBe(false);
    }
  });
  it("FR-BED-04: a room cannot lose a bed that has a resident", () => {
    const beds = [bed("A"), bed("B"), bed("C")];
    expect(retireProblem(2, beds, [stay("1", "C")], ON)).toBe("Bed C has a resident. Move the resident to another bed first.");
    expect(retireProblem(2, beds, [stay("1", "A")], ON)).toBeNull();
    expect(retireProblem(3, beds, [stay("1", "C")], ON)).toBeNull();
  });
  it("FR-BED-04: a bed that is already retired, or whose resident has left, does not stop the change", () => {
    expect(retireProblem(1, [bed("A"), bed("B", { active: false })], [stay("1", "B", { status: "ended" })], ON)).toBeNull();
    expect(retireProblem(1, [bed("A"), bed("B")], [stay("1", "B", { endDate: "2026-10-01" })], ON)).toBeNull();
  });
});

describe("how full a dormitory is", () => {
  it("FR-BED-06: the numbers of a room come from its beds and its residents", () => {
    const beds = [bed("A"), bed("B"), bed("C", { blocked: true }), bed("D", { active: false })];
    const stays = [stay("1", "A"), stay("2", null), stay("3", "B", { status: "ended" })];
    expect(roomBedsOf("available", beds, stays, ON)).toEqual({ status: "available", places: 3, blocked: 1, filled: 2, withoutBed: 1 });
  });
  it("FR-BED-06: a resident without a chosen bed still fills a place (D58)", () => {
    expect(freeBedsOf(room({ places: 2, filled: 1 }))).toBe(1);
    expect(freeBedsOf(room({ places: 2, filled: 2 }))).toBe(0);
  });
  it("FR-BED-06: a blocked bed is not free", () => {
    expect(freeBedsOf(room({ places: 3, blocked: 1, filled: 1 }))).toBe(1);
    expect(freeBedsOf(room({ places: 2, blocked: 2 }))).toBe(0);
  });
  it("FR-BED-07: a room under repair and a closed room have no free bed", () => {
    expect(freeBedsOf(room({ status: "under-repair", places: 2 }))).toBe(0);
    expect(freeBedsOf(room({ status: "closed", places: 2 }))).toBe(0);
  });
  it("FR-BED-06: free beds are never negative, also when the data is odd", () => {
    expect(freeBedsOf(room({ places: 2, blocked: 1, filled: 3 }))).toBe(0);
  });
  it("FR-BED-06: \"9 of 17 beds filled, 8 free\" is worked out from the rooms", () => {
    const rooms = [
      ...Array.from({ length: 4 }, () => room({ places: 2, filled: 2 })), // 8 beds, 8 filled
      room({ places: 3, filled: 1 }), // 3 beds, 1 filled, 2 free
      ...Array.from({ length: 3 }, () => room({ places: 2, filled: 0 })), // 6 beds, 6 free
    ];
    expect(occupancyOf(rooms)).toEqual({ rooms: 8, beds: 17, filled: 9, free: 8, blocked: 0, percent: 53 });
  });
  it("FR-BED-06: closed rooms are left out; rooms under repair count as beds that are not free", () => {
    const rooms = [room({ places: 2, filled: 1 }), room({ status: "closed", places: 4, filled: 0 }), room({ status: "under-repair", places: 2, filled: 1 })];
    expect(occupancyOf(rooms)).toEqual({ rooms: 2, beds: 4, filled: 2, free: 1, blocked: 0, percent: 50 });
  });
  it("FR-BED-06: filled, free and blocked beds never add up to more than the beds there are", () => {
    const rooms = [room({ places: 2, filled: 5 }), room({ places: 3, blocked: 1, filled: 1 }), room({ places: 1, blocked: 1 })];
    const o = occupancyOf(rooms);
    expect(o.filled + o.free + o.blocked).toBeLessThanOrEqual(o.beds);
    expect(o.percent).toBeLessThanOrEqual(100);
  });
  it("FR-BED-06: no rooms give zero everywhere, not a division by zero", () => {
    expect(occupancyOf([])).toEqual({ rooms: 0, beds: 0, filled: 0, free: 0, blocked: 0, percent: 0 });
  });
  it("FR-BED-06: one line per room type, by name, with the same numbers", () => {
    const rooms = [
      { ...room({ places: 2, filled: 2 }), roomTypeId: "t2", roomTypeName: "Double" },
      { ...room({ places: 2, filled: 0 }), roomTypeId: "t2", roomTypeName: "Double" },
      { ...room({ places: 1, filled: 1 }), roomTypeId: "t1", roomTypeName: "Single" },
      { ...room({ status: "closed", places: 3 }), roomTypeId: "t3", roomTypeName: "Triple" },
    ];
    const rows = occupancyByType(rooms);
    expect(rows.map((row) => row.name)).toEqual(["Double", "Single"]);
    expect(rows[0]).toMatchObject({ rooms: 2, beds: 4, filled: 2, free: 2, percent: 50 });
    expect(rows.reduce((sum, row) => sum + row.beds, 0)).toBe(occupancyOf(rooms).beds);
  });
});

describe("the status and the facts of a room", () => {
  const plain: Room = { id: "room-1", dormitoryId: "dorm-a", number: "204", floor: 2, roomTypeId: "t2", capacity: 2, needsReview: false, active: true };

  it("FR-BED-07: a room saved before Phase 2 is available, and a room that is not in use is closed", () => {
    expect(roomStatusOf({ active: true })).toBe("available");
    expect(roomStatusOf({ active: false })).toBe("closed");
    expect(roomStatusOf({ active: false, status: "available" })).toBe("closed");
    expect(roomStatusOf({ active: true, status: "under-repair" })).toBe("under-repair");
    expect(roomStatusOf({ active: true, status: "nonsense" })).toBe("available");
  });
  it("FR-BED-07: what is sent of a room has its status and its facts, with plain defaults", () => {
    expect(roomView(plain, "Double", [], ON)).toMatchObject({ status: "available", ownBathroom: false, ownKitchen: false, note: null });
    expect(roomView({ ...plain, status: "under-repair", ownBathroom: true, note: "Window" }, "Double", [], ON)).toMatchObject({ status: "under-repair", ownBathroom: true, ownKitchen: false, note: "Window" });
  });
  it("FR-BED-07: a room under repair takes no new resident; its residents stay", () => {
    const wanted = { residentId: "r9", startDate: ON, endDate: null };
    expect(allocationProblem({ ...plain, status: "under-repair" }, [], wanted, ON)).toBe("This room is under repair. It takes no new resident.");
    expect(allocationProblem({ ...plain, status: "available" }, [], wanted, ON)).toBeNull();
    expect(allocationProblem(plain, [], wanted, ON)).toBeNull();
  });
  it("FR-BED-07: a room can be saved with a status, a bathroom, a kitchen and a note of at most 300 characters", () => {
    const input = { dormitoryId: "dorm-a", number: "204", roomTypeId: "t2", capacity: 2 };
    expect(roomInputSchema.safeParse(input).data).toMatchObject({ ownBathroom: false, ownKitchen: false, active: true });
    expect(roomInputSchema.safeParse({ ...input, status: "under-repair", ownBathroom: true, ownKitchen: true, note: "  Leaks  " }).data).toMatchObject({ status: "under-repair", ownBathroom: true, note: "Leaks" });
    expect(roomInputSchema.safeParse({ ...input, status: "demolished" }).success).toBe(false);
    expect(roomInputSchema.safeParse({ ...input, note: "x".repeat(301) }).success).toBe(false);
    expect(roomInputSchema.safeParse({ ...input, ownBathroom: "yes" }).success).toBe(false);
  });
});

describe("adding a range of rooms", () => {
  it("FR-BED-08: 401 to 420 gives twenty room numbers", () => {
    const range = roomNumbersInRange("401", "420");
    expect("numbers" in range && range.numbers).toHaveLength(20);
    expect("numbers" in range && [range.numbers[0], range.numbers[19]]).toEqual(["401", "420"]);
  });
  it("FR-BED-08: one number is a range of one, and leading zeros are kept", () => {
    expect(roomNumbersInRange("7", "7")).toEqual({ numbers: ["7"] });
    expect(roomNumbersInRange("001", "003")).toEqual({ numbers: ["001", "002", "003"] });
    expect(roomNumbersInRange(" 9 ", "11")).toEqual({ numbers: ["9", "10", "11"] });
  });
  it("FR-BED-08: a range that runs backwards, is too long, or is not made of whole numbers is refused in words", () => {
    expect(roomNumbersInRange("420", "401")).toEqual({ problem: "The last room number cannot be smaller than the first." });
    expect(roomNumbersInRange("1", String(MAX_ROOMS_IN_RANGE + 1))).toEqual({ problem: `At most ${MAX_ROOMS_IN_RANGE} rooms can be added at once.` });
    expect("numbers" in roomNumbersInRange("1", String(MAX_ROOMS_IN_RANGE))).toBe(true);
    for (const [from, to] of [["12A", "14"], ["", "5"], ["1.5", "3"], ["-2", "3"], ["1", "1e3"], ["1234567", "1234568"]]) {
      expect("problem" in roomNumbersInRange(from, to), `${from}-${to}`).toBe(true);
    }
  });
  it("FR-BED-08: the request for a range is checked like a room: dormitory, type and 1 to 12 places", () => {
    const input = { dormitoryId: "dorm-a", from: "401", to: "420", floor: 4, roomTypeId: "t2", capacity: 2 };
    expect(roomRangeInputSchema.safeParse(input).data).toMatchObject({ ownBathroom: false, ownKitchen: false, underRepair: false });
    expect(roomRangeInputSchema.safeParse({ ...input, underRepair: true, note: "  North wing  " }).data).toMatchObject({ underRepair: true, note: "North wing" });
    expect(roomRangeInputSchema.safeParse({ ...input, note: "x".repeat(301) }).success).toBe(false);
    for (const bad of [{ ...input, capacity: 0 }, { ...input, capacity: MAX_ROOM_CAPACITY + 1 }, { ...input, dormitoryId: "a b" }, { ...input, from: "" }, { ...input, to: "1234567" }, { ...input, floor: 1.5 }]) {
      expect(roomRangeInputSchema.safeParse(bad).success).toBe(false);
    }
  });
});

describe("the usual number of beds of a room type", () => {
  it("FR-BED-08: the number most rooms of the type have is suggested", () => {
    expect(usualPlaces("Family room", [2, 3, 3, 3, 4])).toBe(3);
    expect(usualPlaces("Double", [2])).toBe(2);
  });
  it("FR-BED-08: when two numbers are as common, the smaller is suggested", () => {
    expect(usualPlaces("Mixed", [3, 2, 3, 2])).toBe(2);
  });
  it("FR-BED-08: the rooms that exist count more than the name of the type", () => {
    expect(usualPlaces("Single", [2, 2])).toBe(2);
  });
  it("FR-BED-08: a type without rooms is read from its name, and an unknown name suggests nothing", () => {
    expect(usualPlaces("Single (SAMPLE)", [])).toBe(1);
    expect(usualPlaces("double room", [])).toBe(2);
    expect(usualPlaces("Triple", [])).toBe(3);
    expect(usualPlaces("Quad", [])).toBe(4);
    expect(usualPlaces("Studio", [])).toBeNull();
    expect(usualPlaces("Singleton hall", [])).toBeNull();
  });
});

describe("the order of the room types", () => {
  it("FR-BED-10: room types are listed with the fewest beds first, then by name, and an unknown type last", () => {
    const types = [{ name: "Triple" }, { name: "Studio" }, { name: "Double" }, { name: "Single" }, { name: "Twin" }];
    expect(byUsualPlaces(types, (type) => usualPlaces(type.name, [])).map((type) => type.name)).toEqual(["Single", "Double", "Twin", "Triple", "Studio"]);
  });
  it("FR-BED-10: ordering changes nothing in the list it was given", () => {
    const types = [{ name: "Triple" }, { name: "Single" }];
    byUsualPlaces(types, (type) => usualPlaces(type.name, []));
    expect(types.map((type) => type.name)).toEqual(["Triple", "Single"]);
  });
});

describe("faults that come back", () => {
  it("FR-BED-09: the rule is \"more than once in 60 days\", from the settings file", () => {
    expect(SETTINGS.repeatFaultDays).toBe(60);
  });
  it("FR-BED-09: the same kind of fault twice in one room within 60 days is a repeat fault", () => {
    const marks = faultsByRoom([fault({ createdAt: "2026-10-15T08:00:00.000Z" }), fault({ createdAt: "2026-11-20T08:00:00.000Z" })], NOW);
    expect(marks.get("room-1")).toEqual({ open: 0, recent: 2, repeat: ["plumbing"] });
  });
  it("FR-BED-09: once is not a repeat, two different kinds are not a repeat, and an old fault does not count", () => {
    expect(faultsByRoom([fault()], NOW).get("room-1")).toEqual({ open: 0, recent: 1, repeat: [] });
    expect(faultsByRoom([fault(), fault({ category: "electrical" })], NOW).get("room-1")).toEqual({ open: 0, recent: 2, repeat: [] });
    expect(faultsByRoom([fault({ createdAt: "2026-09-29T09:00:00.000Z" }), fault()], NOW).get("room-1")).toEqual({ open: 0, recent: 1, repeat: [] }); // the first is 61 days old
    expect(faultsByRoom([fault({ createdAt: "2026-09-30T11:00:00.000Z" }), fault()], NOW).get("room-1")?.repeat).toEqual(["plumbing"]); // inside 60 days
  });
  it("FR-BED-09: the same kind of fault in two different rooms is not a repeat", () => {
    const marks = faultsByRoom([fault(), fault({ roomId: "room-2" })], NOW);
    expect([...marks.values()].every((room) => room.repeat.length === 0 && room.recent === 1)).toBe(true);
  });
  it("FR-BED-09: a room with a fault that is not finished is counted, whatever its age", () => {
    const marks = faultsByRoom([fault({ status: "open", createdAt: "2026-01-05T08:00:00.000Z" }), fault({ status: "in-progress", category: "electrical" }), fault({ status: "resolved", category: "hvac" })], NOW);
    expect(marks.get("room-1")).toEqual({ open: 2, recent: 2, repeat: [] });
  });
  it("FR-BED-09: a fault in a shared area is not counted against a room", () => {
    const shared = fault({ locationType: "shared", area: "kitchen", status: "open" });
    expect(faultsByRoom([shared, shared], NOW).size).toBe(0);
  });
  it("FR-BED-09: the number of reports in 60 days is counted for the room, and a room with only old, finished reports has no entry", () => {
    expect(faultsByRoom([fault(), fault({ category: "hvac" }), fault({ createdAt: "2026-05-01T08:00:00.000Z" })], NOW).get("room-1")?.recent).toBe(2);
    expect(faultsByRoom([fault({ createdAt: "2026-05-01T08:00:00.000Z" })], NOW).size).toBe(0);
  });
  it("FR-BED-09: a report without a room is left out", () => {
    expect(faultsByRoom([fault({ roomId: null, status: "open" })], NOW).size).toBe(0);
  });
  it("FR-BED-11: shared areas get the same marks, one line per dormitory and area", () => {
    const kitchen = (over: Partial<FaultMark> = {}) => fault({ locationType: "shared", area: "kitchen", roomId: "room-1", ...over });
    const rows = faultsBySharedArea([kitchen({ status: "open" }), kitchen(), kitchen({ dormitoryId: "dorm-b", status: "assigned", category: "electrical" }), fault({ status: "open" })], NOW);
    expect(rows).toEqual([
      { dormitoryId: "dorm-a", area: "kitchen", open: 1, recent: 2, repeat: ["plumbing"] },
      { dormitoryId: "dorm-b", area: "kitchen", open: 1, recent: 1, repeat: [] },
    ]);
  });
  it("FR-BED-11: an area with a finished report in the last 60 days is listed with nothing to do; an area with only old, finished reports has no line", () => {
    expect(faultsBySharedArea([fault({ locationType: "shared", area: "laundry" })], NOW)).toEqual([{ dormitoryId: "dorm-a", area: "laundry", open: 0, recent: 1, repeat: [] }]);
    expect(faultsBySharedArea([fault({ locationType: "shared", area: "laundry", createdAt: "2026-05-01T08:00:00.000Z" })], NOW)).toEqual([]);
  });
});

describe("finding rooms", () => {
  const listed = { ...room({ places: 2, filled: 1 }), dormitoryId: "dorm-a", roomTypeId: "t2", number: "204", residentNames: ["Jonas Jonaitis"] };

  it("FR-BED-10: without a filter every room is shown", () => {
    expect(roomMatches(listed, {})).toBe(true);
  });
  it("FR-BED-10: rooms can be narrowed to a dormitory, a type and those with a free bed", () => {
    expect(roomMatches(listed, { dormitoryId: "dorm-a", roomTypeId: "t2", freeBed: true })).toBe(true);
    expect(roomMatches(listed, { dormitoryId: "dorm-b" })).toBe(false);
    expect(roomMatches(listed, { roomTypeId: "t1" })).toBe(false);
    expect(roomMatches({ ...listed, filled: 2 }, { freeBed: true })).toBe(false);
    expect(roomMatches({ ...listed, status: "under-repair" }, { freeBed: true })).toBe(false);
  });
  it("FR-BED-10: the search also finds the rooms of a dormitory by its name", () => {
    expect(roomMatches({ ...listed, dormitoryName: "Dormitory A" }, { q: "dormitory a" })).toBe(true);
    expect(roomMatches({ ...listed, dormitoryName: "Dormitory A" }, { q: "dormitory b" })).toBe(false);
  });
  it("FR-BED-10: the search finds a room by its number or by the name of a resident, whatever the case", () => {
    expect(roomMatches(listed, { q: "20" })).toBe(true);
    expect(roomMatches(listed, { q: " JONAIT " })).toBe(true);
    expect(roomMatches(listed, { q: "petras" })).toBe(false);
    expect(roomMatches(listed, { q: "   " })).toBe(true);
  });
});
