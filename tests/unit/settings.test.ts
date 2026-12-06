import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { EMERGENCY_REPORT_LIMIT, PHOTO_UPLOAD_LIMIT, REPORT_LIMIT } from "../../lib/abuse-limits";
import { NEW_HOURS } from "../../lib/admin-today";
import { AUTO_CLOSE_DAYS, MAX_NOT_FIXED } from "../../lib/confirmation";
import { CATEGORY_VALUES, CLASSIFICATION_VALUES, PRIORITY_VALUES, TARGET_HOURS, dueDate } from "../../lib/maintenance";
import { NOTICE_AREA_VALUES } from "../../lib/neighbour";
import { SETTINGS, UNCONFIRMED_SETTINGS } from "../../lib/settings";
import { CODE_TTL_MINUTES, MAX_CODES_PER_HOUR, MAX_WRONG_ATTEMPTS } from "../../lib/visit";

const source = readFileSync("lib/settings.ts", "utf8");

describe("the one settings file", () => {
  it("FR-SET-01: the rules take their values from the settings file, not from numbers of their own", () => {
    expect(TARGET_HOURS).toBe(SETTINGS.targetHours);
    expect(CATEGORY_VALUES).toBe(SETTINGS.faultCategories);
    expect(NOTICE_AREA_VALUES).toBe(SETTINGS.sharedAreas);
    expect(AUTO_CLOSE_DAYS).toBe(SETTINGS.autoCloseDays);
    expect(MAX_NOT_FIXED).toBe(SETTINGS.notFixedLimit);
    expect(NEW_HOURS).toBe(SETTINGS.newReportHours);
    expect(REPORT_LIMIT).toBe(SETTINGS.reportsPerDay);
    expect(EMERGENCY_REPORT_LIMIT).toBe(SETTINGS.emergencyReportsPerDay);
    expect(PHOTO_UPLOAD_LIMIT).toBe(SETTINGS.photoUploadsPerDay);
    expect(CODE_TTL_MINUTES).toBe(SETTINGS.visitCodeMinutes);
    expect(MAX_WRONG_ATTEMPTS).toBe(SETTINGS.visitCodeWrongGuesses);
    expect(MAX_CODES_PER_HOUR).toBe(SETTINGS.visitCodesPerHour);
  });
  it("FR-SET-01: the due date of a report follows the target time in the settings", () => {
    const reported = new Date("2026-11-29T08:00:00.000Z");
    for (const priority of PRIORITY_VALUES) {
      expect(dueDate(reported, priority).getTime() - reported.getTime()).toBe(SETTINGS.targetHours[priority] * 60 * 60 * 1000);
    }
  });
  it("FR-SET-01: every priority has a target time and every urgency a response time, all above zero", () => {
    expect(Object.keys(SETTINGS.targetHours).sort()).toEqual([...PRIORITY_VALUES].sort());
    expect(Object.keys(SETTINGS.responseHours).sort()).toEqual([...CLASSIFICATION_VALUES].sort());
    for (const hours of [...Object.values(SETTINGS.targetHours), ...Object.values(SETTINGS.responseHours)]) {
      expect(Number.isInteger(hours) && hours > 0).toBe(true);
    }
  });
  it("FR-SET-01: a more urgent fault never has a longer target than a less urgent one", () => {
    const t = SETTINGS.targetHours;
    expect(t.critical).toBeLessThanOrEqual(t.high);
    expect(t.high).toBeLessThanOrEqual(t.medium);
    expect(t.medium).toBeLessThanOrEqual(t.low);
    const r = SETTINGS.responseHours;
    expect(r.emergency).toBeLessThanOrEqual(r.urgent);
    expect(r.urgent).toBeLessThanOrEqual(r.normal);
  });
  it("FR-SET-01: the counts and limits are whole numbers above zero, and an emergency is allowed at least as often as a routine report", () => {
    const numbers = [
      SETTINGS.autoCloseDays, SETTINGS.notFixedLimit, SETTINGS.newReportHours, SETTINGS.reportsPerDay, SETTINGS.emergencyReportsPerDay,
      SETTINGS.photoUploadsPerDay, SETTINGS.visitCodeMinutes, SETTINGS.visitCodeWrongGuesses, SETTINGS.visitCodesPerHour, SETTINGS.noAccessPerDay,
    ];
    for (const n of numbers) expect(Number.isInteger(n) && n > 0).toBe(true);
    expect(SETTINGS.emergencyReportsPerDay).toBeGreaterThanOrEqual(SETTINGS.reportsPerDay);
  });
  it("FR-SET-01: the only emergency number is 112; no other telephone number is in the file", () => {
    expect(SETTINGS.emergencyNumber).toBe("112");
    // Nothing that looks like a telephone number (seven or more digits, with or without spaces) is written anywhere in the file.
    expect(source).not.toMatch(/\+?\d[\d ()-]{6,}\d/);
  });
  it("FR-SET-01: every value no dormitory has confirmed is named in the list of unconfirmed settings and marked NOT CONFIRMED in the file", () => {
    expect(UNCONFIRMED_SETTINGS.length).toBeGreaterThan(0);
    for (const entry of UNCONFIRMED_SETTINGS) {
      expect(entry.name in SETTINGS, entry.name).toBe(true);
      expect(entry.needs.length).toBeGreaterThan(10);
      // The comment right above the value says NOT CONFIRMED. Changed on purpose on 2026-12-06 (D91): until then the mark was SAMPLE.
      const at = source.indexOf(`  ${entry.name}:`);
      expect(at, entry.name).toBeGreaterThan(0);
      expect(source.slice(source.lastIndexOf("/**", at), at), entry.name).toContain("NOT CONFIRMED");
    }
  });
  it("FR-SET-01: no setting is marked NOT CONFIRMED without being in the list of unconfirmed settings", () => {
    const body = source.slice(source.indexOf("export const SETTINGS"), source.indexOf("} as const;"));
    const marked = [...body.matchAll(/\/\*\*(?:(?!\*\/)[\s\S])*NOT CONFIRMED(?:(?!\*\/)[\s\S])*\*\/\s*(\w+):/g)].map((m) => m[1]);
    expect(marked.sort()).toEqual(UNCONFIRMED_SETTINGS.map((entry) => entry.name).sort());
  });
  it("FR-SET-01: the file holds no secret and reads none: it imports nothing and does not touch the environment", () => {
    expect(source).not.toMatch(/^\s*import\s/m);
    expect(source).not.toMatch(/process\.env|API_KEY|SECRET=|password\s*[:=]/i);
  });
  it("FR-SET-01: values for the parked phases are not invented", () => {
    const body = source.slice(source.indexOf("export const SETTINGS"), source.indexOf("} as const;"));
    // Changed on purpose in fast mode, section 8 (D85): the owner's order of that day asks for "rent per room type from
    // settings", so "rent" is no longer in this list. Deposits, bank details and the guest rules stay out.
    for (const word of ["deposit", "bank", "iban", "guest", "overnight", "deskHours"]) expect(body.toLowerCase(), word).not.toContain(word.toLowerCase());
  });
  it("FR-PAY-01: the rent of a room type and the day it is due are in the settings file, in whole cents, and marked as NOT CONFIRMED", () => {
    expect(SETTINGS.rentCentsByRoomType).toEqual({ "rt-single": 22000, "rt-double": 14000, "rt-triple": 11000 });
    for (const cents of Object.values(SETTINGS.rentCentsByRoomType)) expect(Number.isInteger(cents) && cents > 0).toBe(true);
    // A day every month has.
    expect(SETTINGS.rentDueDay).toBeGreaterThanOrEqual(1);
    expect(SETTINGS.rentDueDay).toBeLessThanOrEqual(28);
    // No dormitory has confirmed the amounts: both values are in the list of unconfirmed settings.
    expect(UNCONFIRMED_SETTINGS.map((entry) => entry.name)).toEqual(expect.arrayContaining(["rentCentsByRoomType", "rentDueDay"]));
  });
});
