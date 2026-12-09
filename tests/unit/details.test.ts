import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { ADDRESS_PLACEHOLDERS, WHERE, describeDetails, detailLines, hasAddress, openDetails, openSettings, settingNow } from "../../lib/details";
import { SETTINGS, UNCONFIRMED_SETTINGS } from "../../lib/settings";

/**
 * The list of the real details of the dormitory that are still not entered
 * (item 27 of the order of 2026-12-07; FR-SET-02). The rows below are made
 * up; no project is read by these tests.
 */
const read = (path: string): string => readFileSync(path, "utf8").replace(/\r\n/g, "\n");

const complete = {
  dormitories: [{ $id: "d1", name: "Dormitory A", address: "Made-up street 1", officeTimes: "1:09:00-17:00", dutyPhone: "+370 000 00000", active: true }],
  roomTypes: [{ $id: "rt-single", name: "Single", rentCents: 20000, active: true }],
  rooms: [{ $id: "r1", needsReview: false, active: true }],
  settings: openSettings(SETTINGS, UNCONFIRMED_SETTINGS),
};

describe("the list of details that are still to be entered", () => {
  it("FR-SET-02: a dormitory has three details: address, office times and duty telephone, each entered or not", () => {
    const lines = detailLines({ ...complete, dormitories: [{ $id: "d1", name: "Dormitory A", active: true }] }).filter((line) => line.group === "Dormitory");
    expect(lines.map((line) => [line.what, line.state])).toEqual([["Address", "not entered"], ["Office times", "not entered"], ["Duty telephone", "not entered"]]);
    const done = detailLines(complete).filter((line) => line.group === "Dormitory");
    expect(done.every((line) => line.state === "entered")).toBe(true);
  });
  it("FR-SET-02: the text that stands in for an address is not an address", () => {
    expect(ADDRESS_PLACEHOLDERS).toContain("address not entered yet");
    expect(hasAddress("Address not entered yet")).toBe(false);
    expect(hasAddress("  ")).toBe(false);
    expect(hasAddress(null)).toBe(false);
    expect(hasAddress("Made-up street 1")).toBe(true);
  });
  it("FR-SET-02: a room type without a rent typed by an administrator is shown as \"default amount\"", () => {
    const lines = detailLines({ ...complete, roomTypes: [{ $id: "rt-single", name: "Single", active: true }, { $id: "rt-double", name: "Double", rentCents: 14000, active: true }] }).filter((line) => line.group === "Room type");
    expect(lines.map((line) => [line.subject, line.state])).toEqual([["Double", "entered"], ["Single", "default amount"]]);
    expect(lines[1].where).toBe(WHERE.rent);
    // A rent of 0 was typed by somebody: it is entered.
    expect(detailLines({ ...complete, roomTypes: [{ $id: "x", name: "Free", rentCents: 0 }] }).find((line) => line.group === "Room type")!.state).toBe("entered");
  });
  it("FR-SET-02: rooms still marked \"to review\" are counted; a dormitory, room type or room that is switched off is left out", () => {
    const lines = detailLines({
      settings: [],
      dormitories: [...complete.dormitories, { $id: "d2", name: "Closed house", active: false }],
      roomTypes: [...complete.roomTypes, { $id: "old", name: "Old type", active: false }],
      rooms: [{ $id: "r1", needsReview: true }, { $id: "r2", needsReview: true }, { $id: "r3", needsReview: false }, { $id: "r4", needsReview: true, active: false }],
    });
    expect(lines.some((line) => line.subject === "Closed house" || line.subject === "Old type")).toBe(false);
    const rooms = lines.find((line) => line.group === "Rooms")!;
    expect(rooms.subject).toBe("3 rooms");
    expect(rooms.what).toContain("2 rooms still marked");
    expect(rooms.state).toBe("not entered");
    expect(detailLines(complete).find((line) => line.group === "Rooms")!.state).toBe("entered");
  });
  it("FR-SET-02: every value of the settings file that no dormitory has confirmed is on the list, with what it is now", () => {
    const lines = detailLines(complete).filter((line) => line.group === "Settings file");
    expect(lines.map((line) => line.subject)).toEqual(UNCONFIRMED_SETTINGS.map((setting) => setting.name));
    for (const line of lines) {
      expect(line.state).toBe("default amount");
      expect(line.where).toBe(WHERE.file);
      expect(line.what).toContain("Now: ");
    }
    expect(settingNow("rentDueDay", SETTINGS.rentDueDay)).toBe("10");
    expect(settingNow("keyReplacementFeeCents", SETTINGS.keyReplacementFeeCents)).toBe("10.00 EUR");
    expect(settingNow("responseHours", SETTINGS.responseHours)).toBe("emergency: 1 h, urgent: 8 h, normal: 48 h");
    expect(settingNow("rentCentsByRoomType", SETTINGS.rentCentsByRoomType)).toContain("rt-single: 220.00 EUR");
    // A value of another shape is still shown in plain words.
    expect(settingNow("other", { a: 1, b: 2 })).toBe("a: 1, b: 2");
  });
  it("FR-SET-02: the printed list marks what is open, says where it is typed, and counts", () => {
    const lines = detailLines({ ...complete, dormitories: [{ $id: "d1", name: "Dormitory A", address: "Made-up street 1", active: true }] });
    const text = describeDetails(lines);
    expect(text).toContain("DORMITORY\n  [x] Dormitory A - Address: entered\n  [ ] Dormitory A - Office times: not entered\n        where: " + WHERE.officeTimes);
    expect(openDetails(lines)).toBe(2 + UNCONFIRMED_SETTINGS.length);
    expect(text).toContain(`${2 + UNCONFIRMED_SETTINGS.length} of ${lines.length} details are still open.`);
  });
  it("FR-SET-02: the list never holds a telephone number or anything about a person", () => {
    const text = describeDetails(detailLines(complete)) + JSON.stringify(detailLines(complete));
    expect(text).not.toContain("+370 000 00000");
    expect(text).not.toContain("09:00");
    const source = read("lib/details.ts");
    expect(source).not.toMatch(/email|studentName|residentId|phoneEnc/);
  });
  it("FR-SET-02: the command only reads: three tables, and no call that creates, changes or removes anything", () => {
    const script = read("scripts/details-check.mjs");
    const code = script.split("\n").filter((line) => !line.trim().startsWith("//")).join("\n");
    expect(code).not.toMatch(/\.(create|update|upsert|delete|increment|decrement)[A-Z]\w*\(/);
    expect([...code.matchAll(/\bdb\.(\w+)\(/g)].map((m) => m[1])).toEqual(["listRows"]);
    expect([...code.matchAll(/all\("([a-z_]+)"\)/g)].map((m) => m[1])).toEqual(["dormitories", "room_types", "rooms"]);
    // Every page the list points to exists.
    for (const page of ["app/admin/accommodation/page.tsx", "app/admin/notices/page.tsx", "app/admin/payments/page.tsx"]) expect(() => read(page), page).not.toThrow();
  });
});
