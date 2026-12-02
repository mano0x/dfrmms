import { describe, expect, it } from "vitest";
import type { Actor } from "../../lib/access";
import {
  AREA_CHANGES_PER_HOUR, CLEANING_KINDS, LATE_MINUTES, MARKS_PER_HOUR, WEEKDAYS, areaEventDetail, areaInputSchema, areaLimitProblem, areaName, canDoRounds,
  canManageCleaning, couldNotTitle, countsOf, daysFromText, daysLabel, daysToText, isPlannedOn, markInputSchema, markLimitProblem, markProblem, plannedMoment,
  removeAreaSchema, roundRowId, roundState, roundsOf, scheduleInputSchema, todayOf, weekdayOf, type AreaFacts, type RoundMark,
} from "../../lib/cleaning";
import { CATEGORY_VALUES } from "../../lib/maintenance";
import { en } from "../../lib/messages/en";
import { lt } from "../../lib/messages/lt";
import { SETTINGS } from "../../lib/settings";

/**
 * Fast mode, section 7: the rules of Cleaning (docs/cleaning.md).
 * Requirements FR-CLN-01 to FR-CLN-06. Decision D84. Every name below is
 * made up.
 */
const admin: Actor = { id: "a1", name: "Ona Admin", role: "admin" };
const cleaner: Actor = { id: "c1", name: "Rasa Cleaner", role: "cleaner" };
const otherCleaner: Actor = { id: "c2", name: "Olga Cleaner", role: "cleaner" };
const others: Actor[] = [
  { id: "t1", name: "Tomas Technician", role: "technician" }, { id: "s1", name: "Asta Student", role: "student" }, { id: "w1", name: "Vida Warden", role: "warden", dormitoryId: "d1" },
];

/** Wednesday 2 December 2026. In winter the dormitory's clock is two hours ahead of UTC. */
const WEDNESDAY = "2026-12-02";
const at = (time: string) => new Date(`${WEDNESDAY}T${time}:00.000Z`);
const area = (over: Partial<AreaFacts> = {}): AreaFacts => ({ id: "area1", dormitoryId: "d1", kind: "kitchen", label: "floor 1", days: [1, 2, 3, 4, 5, 6, 7], plannedTime: "08:00", cleanerId: "c1", removedAt: null, ...over });
const mark = (over: Partial<RoundMark> = {}): RoundMark => ({ areaId: "area1", day: WEDNESDAY, outcome: "done", note: null, markedAt: "2026-12-02T06:25:00.000Z", ...over });
const good = { dormitoryId: "d1", kind: "kitchen", label: "floor 1", days: [1, 3, 5], plannedTime: "08:00", cleanerId: "c1" };

describe("who does what", () => {
  it("FR-CLN-01: only an administrator sets up the areas, and only a cleaner marks rounds", () => {
    expect(canManageCleaning(admin)).toBe(true);
    expect(canDoRounds(cleaner)).toBe(true);
    // Not even the administrator marks a round, and a cleaner sets up nothing.
    expect(canDoRounds(admin)).toBe(false);
    expect(canManageCleaning(cleaner)).toBe(false);
    for (const actor of others) {
      expect(canManageCleaning(actor), actor.role).toBe(false);
      expect(canDoRounds(actor), actor.role).toBe(false);
    }
  });
});

describe("an area and its schedule", () => {
  it("FR-CLN-02: an area has a dormitory, a kind, days and a time; the name and the cleaner may be empty", () => {
    expect(areaInputSchema.parse(good)).toEqual(good);
    expect(areaInputSchema.parse({ dormitoryId: "d1", kind: "bathroom", days: [7, 1], plannedTime: "23:59" })).toEqual({ dormitoryId: "d1", kind: "bathroom", label: "", days: [1, 7], plannedTime: "23:59", cleanerId: null });
    // "Nobody yet" is sent as an empty text by the form.
    expect(areaInputSchema.parse({ ...good, cleanerId: "", label: "  floor 2  " })).toMatchObject({ cleanerId: null, label: "floor 2" });
    // The kinds are the shared areas a fault report can name.
    expect([...CLEANING_KINDS]).toEqual([...SETTINGS.sharedAreas]);
    for (const kind of CLEANING_KINDS) expect(areaInputSchema.safeParse({ ...good, kind }).success, kind).toBe(true);
  });
  it("FR-CLN-02: an area without a day, with a day twice, with a time that is none, or of an unknown kind is refused", () => {
    for (const bad of [
      { days: [] }, { days: [1, 1] }, { days: [0] }, { days: [8] }, { days: [1.5] }, { days: "135" }, { days: undefined },
      { plannedTime: "24:00" }, { plannedTime: "8:00" }, { plannedTime: "08:60" }, { plannedTime: "" }, { plannedTime: undefined },
      { kind: "garage" }, { kind: undefined }, { dormitoryId: "" }, { dormitoryId: "bad id!" }, { dormitoryId: undefined },
      { label: "x".repeat(61) }, { cleanerId: "bad id!" },
    ]) expect(areaInputSchema.safeParse({ ...good, ...bad }).success, JSON.stringify(bad)).toBe(false);
  });
  it("FR-CLN-02: afterwards the name, the days, the time and the cleaner can be changed; the dormitory and the kind cannot", () => {
    const changed = scheduleInputSchema.parse({ label: "floor 3", days: [6, 2], plannedTime: "14:30", cleanerId: null, dormitoryId: "d2", kind: "laundry", removedAt: "2000-01-01" });
    expect(changed).toEqual({ label: "floor 3", days: [2, 6], plannedTime: "14:30", cleanerId: null });
    expect(scheduleInputSchema.safeParse({ days: [], plannedTime: "14:30" }).success).toBe(false);
  });
  it("FR-CLN-02: removing an area needs a reason of 3 to 200 characters", () => {
    expect(removeAreaSchema.parse({ reason: "  The kitchen is closed for good.  " })).toEqual({ reason: "The kitchen is closed for good." });
    for (const bad of [{}, { reason: "" }, { reason: "ab" }, { reason: "   " }, { reason: "x".repeat(201) }]) expect(removeAreaSchema.safeParse(bad).success, JSON.stringify(bad)).toBe(false);
  });
  it("FR-CLN-02: sixty changes of areas an hour for one administrator, and sixty marks an hour for one cleaner; both numbers are settings", () => {
    expect([AREA_CHANGES_PER_HOUR, MARKS_PER_HOUR]).toEqual([SETTINGS.cleaningAreaChangesPerHour, SETTINGS.cleaningMarksPerHour]);
    expect([AREA_CHANGES_PER_HOUR, MARKS_PER_HOUR]).toEqual([60, 60]);
    expect(areaLimitProblem(59)).toBeNull();
    expect(areaLimitProblem(60)).toMatch(/At most 60 changes/);
    expect(markLimitProblem(59)).toBeNull();
    expect(markLimitProblem(60)).toMatch(/At most 60 rounds/);
  });
  it("FR-CLN-03: the days are stored as the digits 1 (Monday) to 7 (Sunday), in order and each once", () => {
    expect([...WEEKDAYS]).toEqual([1, 2, 3, 4, 5, 6, 7]);
    expect(daysToText([5, 1, 3])).toBe("135");
    expect(daysToText([7, 7, 1, 9, 0])).toBe("17");
    expect(daysFromText("135")).toEqual([1, 3, 5]);
    expect(daysFromText("7a1 13")).toEqual([1, 3, 7]);
    for (const none of ["", null, undefined, "089"]) expect(daysFromText(none), String(none)).toEqual([]);
  });
  it("FR-CLN-03: a calendar day has its day of the week, and \"today\" is the day on the dormitory's clock", () => {
    expect(weekdayOf("2026-11-30")).toBe(1);
    expect(weekdayOf(WEDNESDAY)).toBe(3);
    expect(weekdayOf("2026-12-05")).toBe(6);
    expect(weekdayOf("2026-12-06")).toBe(7);
    expect(todayOf(at("10:00"))).toBe(WEDNESDAY);
    // Half past ten in the evening in UTC is already Thursday in Vilnius.
    expect(todayOf(at("22:30"))).toBe("2026-12-03");
  });
  it("FR-CLN-03: an area is cleaned on the days of its schedule, and a removed area on none", () => {
    const some = area({ days: [1, 3, 6] });
    expect(isPlannedOn(some, WEDNESDAY)).toBe(true);
    expect(isPlannedOn(some, "2026-12-03")).toBe(false);
    expect(isPlannedOn(some, "2026-12-05")).toBe(true);
    expect(isPlannedOn(area({ removedAt: "2026-12-01T10:00:00.000Z" }), WEDNESDAY)).toBe(false);
  });
  it("FR-CLN-03: the days are said in words, in both languages", () => {
    expect(daysLabel([1, 2, 3, 4, 5, 6, 7], en)).toBe("Every day");
    expect(daysLabel([6, 1, 3], en)).toBe("Mon, Wed, Sat");
    expect(daysLabel([2, 6], en)).toBe("Tue, Sat");
    expect(daysLabel([1, 2, 3, 4, 5, 6, 7], lt)).toBe("Kasdien");
    expect(daysLabel([6, 1, 3], lt)).toBe("Pr, Tr, Št");
    expect(areaName({ kind: "kitchen", label: "floor 1" }, en)).toBe("Kitchen, floor 1");
    expect(areaName({ kind: "bathroom", label: "" }, en)).toBe("Bathroom");
    expect(areaName({ kind: "kitchen", label: "" }, lt)).not.toBe("Kitchen");
  });
});

describe("the rounds of a day", () => {
  it("FR-CLN-04: a round is due until one hour after its planned time, and late from then on", () => {
    expect(LATE_MINUTES).toBe(60);
    expect(LATE_MINUTES).toBe(SETTINGS.cleaningLateMinutes);
    // 08:00 on the dormitory's clock is 06:00 UTC in December.
    expect(plannedMoment(WEDNESDAY, "08:00")?.toISOString()).toBe("2026-12-02T06:00:00.000Z");
    expect(roundState(area(), null, WEDNESDAY, at("05:00"))).toBe("due");
    expect(roundState(area(), null, WEDNESDAY, at("06:30"))).toBe("due");
    expect(roundState(area(), null, WEDNESDAY, at("07:00"))).toBe("due");
    expect(roundState(area(), null, WEDNESDAY, new Date("2026-12-02T07:00:00.001Z"))).toBe("late");
    expect(roundState(area(), null, WEDNESDAY, at("15:00"))).toBe("late");
  });
  it("FR-CLN-04: a marked round is \"done\" or \"could not clean\", however late it was marked", () => {
    expect(roundState(area(), mark(), WEDNESDAY, at("15:00"))).toBe("done");
    expect(roundState(area(), mark({ outcome: "could-not", note: "The drain is blocked." }), WEDNESDAY, at("15:00"))).toBe("could-not");
  });
  it("FR-CLN-04: today's rounds are the areas planned for today, in the order of their times, each with its mark", () => {
    const areas = [
      area({ id: "late", plannedTime: "09:00" }), area({ id: "done", plannedTime: "08:00" }), area({ id: "not", plannedTime: "10:00" }), area({ id: "due", plannedTime: "14:00" }),
      area({ id: "other-day", days: [4] }), area({ id: "removed", removedAt: "2026-12-01T10:00:00.000Z" }),
    ];
    const marks = [
      mark({ areaId: "done" }), mark({ areaId: "not", outcome: "could-not", note: "No water.", markedAt: "2026-12-02T08:10:00.000Z" }),
      // A mark of yesterday does not count for today.
      mark({ areaId: "late", day: "2026-12-01" }),
    ];
    const rounds = roundsOf(areas, marks, WEDNESDAY, at("10:30"));
    expect(rounds.map((round) => [round.area.id, round.state])).toEqual([["done", "done"], ["late", "late"], ["not", "could-not"], ["due", "due"]]);
    expect(rounds[0]).toMatchObject({ day: WEDNESDAY, markedAt: "2026-12-02T06:25:00.000Z", note: null });
    expect(rounds[2]).toMatchObject({ note: "No water." });
    expect(rounds[1]).toMatchObject({ markedAt: null, note: null });
    expect(countsOf(rounds)).toEqual({ cleaned: 1, due: 1, late: 1, couldNot: 1 });
    expect(countsOf([])).toEqual({ cleaned: 0, due: 0, late: 0, couldNot: 0 });
  });
});

describe("marking a round", () => {
  it("FR-CLN-05: only the cleaner of the area marks its round, on a day it is planned for, and once", () => {
    expect(markProblem(cleaner, area(), false, WEDNESDAY)).toBeNull();
    expect(markProblem(otherCleaner, area(), false, WEDNESDAY)).toBe("This area is not one of yours.");
    expect(markProblem(cleaner, area({ cleanerId: null }), false, WEDNESDAY)).toBe("This area is not one of yours.");
    expect(markProblem(cleaner, area({ removedAt: "2026-12-01T10:00:00.000Z" }), false, WEDNESDAY)).toBe("This area is not one of yours.");
    expect(markProblem(cleaner, area({ days: [4] }), false, WEDNESDAY)).toBe("This area is not planned for today.");
    expect(markProblem(cleaner, area(), true, WEDNESDAY)).toBe("This round is already marked.");
    for (const actor of [admin, ...others]) expect(markProblem(actor, area({ cleanerId: actor.id }), false, WEDNESDAY), actor.role).toBe("Only a cleaner can mark a round.");
  });
  it("FR-CLN-05: the stored mark of a round is named by its area and its day, so a round can have only one", () => {
    expect(roundRowId("area1", WEDNESDAY)).toBe("area1-20261202");
    expect(roundRowId("area1", WEDNESDAY)).toBe(roundRowId("area1", WEDNESDAY));
    expect(roundRowId("area1", "2026-12-03")).not.toBe(roundRowId("area1", WEDNESDAY));
    expect(roundRowId("area2", WEDNESDAY)).not.toBe(roundRowId("area1", WEDNESDAY));
    // An ID of the database has twenty characters; with the day it stays within the 36 the database allows.
    const long = roundRowId("a".repeat(20), WEDNESDAY);
    expect(long).toHaveLength(29);
    expect(long).toMatch(/^[A-Za-z0-9._-]{1,36}$/);
  });
  it("FR-CLN-06: the cleaner sends \"done\", or \"could not clean\" with what is wrong and why; nothing else is taken from the request", () => {
    expect(markInputSchema.parse({ outcome: "done", areaId: "x", cleanerId: "c2", day: "2020-01-01" })).toEqual({ outcome: "done" });
    expect(markInputSchema.parse({ outcome: "could-not", category: "plumbing", reason: "  The drain is blocked and the floor is under water.  ", reportId: "r1" }))
      .toEqual({ outcome: "could-not", category: "plumbing", reason: "The drain is blocked and the floor is under water." });
    for (const category of CATEGORY_VALUES) expect(markInputSchema.safeParse({ outcome: "could-not", category, reason: "No water at all." }).success, category).toBe(true);
    for (const bad of [
      {}, { outcome: "late" }, { outcome: "due" }, { outcome: "could-not" }, { outcome: "could-not", category: "plumbing" }, { outcome: "could-not", category: "plumbing", reason: "abcd" },
      { outcome: "could-not", category: "plumbing", reason: "x".repeat(301) }, { outcome: "could-not", category: "magic", reason: "No water at all." }, { outcome: "could-not", reason: "No water at all." },
    ]) expect(markInputSchema.safeParse(bad).success, JSON.stringify(bad).slice(0, 60)).toBe(false);
  });
  it("FR-CLN-06: the fault report is named after the area, and the log entry of an area names no person", () => {
    expect(couldNotTitle({ kind: "kitchen", label: "floor 1" }, en)).toBe("Could not clean: Kitchen, floor 1");
    expect(couldNotTitle({ kind: "laundry", label: "" }, en)).toBe("Could not clean: Laundry room");
    expect(couldNotTitle({ kind: "kitchen", label: "x".repeat(60) }, en).length).toBeLessThanOrEqual(120);
    expect(areaEventDetail("added", { kind: "kitchen", label: "floor 1" }, en)).toBe("Cleaning area added: Kitchen, floor 1.");
    expect(areaEventDetail("removed", { kind: "bathroom", label: "" }, en)).toBe("Cleaning area removed: Bathroom.");
    for (const what of ["added", "changed", "removed"] as const) expect(areaEventDetail(what, { kind: "kitchen", label: "floor 1" }, en)).not.toMatch(/Rasa|Ona|c1|a1/);
  });
});
