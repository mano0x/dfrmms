import { describe, expect, it } from "vitest";
import type { Actor } from "../../lib/access";
import {
  PRICE_CHANGES_PER_HOUR, RENT_MAX_CENTS, centsFromText, centsToText, changeDetail, priceDetail, priceLimitProblem, rentInputSchema, rentSource,
  CHARGE_RUNS_PER_HOUR, MARKS_PER_HOUR, MONTHS_SHOWN, RENT_CENTS, RENT_DUE_DAY, canManagePayments, canSeeOwnRent, chargeRunDetail, chargeRunLimitProblem, chargeState,
  chargedStays, dayLabel, daysOverdue, dueDayOf, isMonth, markDetail, markInputSchema, markLimitProblem, markProblem, moneyLabel, monthBefore, monthInputSchema, monthLabel,
  monthOf, monthPeriod, monthProblem, monthsOffered, rentFor, staysIn, totalsOf, type ChargeFacts, type Stay,
} from "../../lib/payments";
import { SETTINGS } from "../../lib/settings";

/**
 * Fast mode, section 8: the rules of Payments (docs/payments.md).
 * Requirements FR-PAY-01 to FR-PAY-05. Decision D85. Every name and every
 * amount below is made up; the rents are the default amounts of the
 * settings file.
 */
const admin: Actor = { id: "a1", name: "Ona Admin", role: "admin" };
const student: Actor = { id: "s1", name: "Asta Student", role: "student" };
const others: Actor[] = [
  { id: "t1", name: "Tomas Technician", role: "technician" }, { id: "w1", name: "Vida Warden", role: "warden", dormitoryId: "d1" }, { id: "c1", name: "Rasa Cleaner", role: "cleaner" },
];
/** The middle of December 2026 on the dormitory's clock. */
const NOW = new Date("2026-12-15T10:00:00.000Z");
const stay = (over: Partial<Stay> = {}): Stay => ({ residentId: "s1", roomId: "room1", dormitoryId: "d1", status: "active", startDate: "2026-09-01", endDate: null, rentOverrideCents: null, ...over });
const charge = (over: Partial<ChargeFacts> = {}): ChargeFacts => ({ month: "2026-12", amountCents: 14000, dueDate: "2026-12-10", paidAt: null, ...over });

describe("who does what", () => {
  it("FR-PAY-04: only an administrator creates and marks charges; FR-PAY-05: only a student reads their own", () => {
    expect(canManagePayments(admin)).toBe(true);
    expect(canSeeOwnRent(student)).toBe(true);
    expect(canManagePayments(student)).toBe(false);
    expect(canSeeOwnRent(admin)).toBe(false);
    for (const actor of others) {
      expect(canManagePayments(actor), actor.role).toBe(false);
      expect(canSeeOwnRent(actor), actor.role).toBe(false);
    }
  });
});

describe("the rent and the month", () => {
  it("FR-PAY-01: the rent of a room type comes from the settings file, in whole cents; a room type without a rent gets no charge", () => {
    expect(RENT_CENTS).toBe(SETTINGS.rentCentsByRoomType);
    expect(rentFor("rt-single")).toBe(22000);
    expect(rentFor("rt-double")).toBe(14000);
    expect(rentFor("rt-triple")).toBe(11000);
    // No rent is made up for a room type the file does not list.
    for (const unknown of ["rt-suite", "", null, undefined]) expect(rentFor(unknown), String(unknown)).toBeNull();
  });
  it("FR-PAY-01: a rent agreed for one stay is used instead of the rent of the room type", () => {
    expect(rentFor("rt-double", 12500)).toBe(12500);
    expect(rentFor("rt-double", 0)).toBe(0);
    expect(rentFor("rt-suite", 9900)).toBe(9900);
    // Anything that is not a whole number of cents is not an agreed rent.
    for (const bad of [null, undefined, -1, 140.5, Number.NaN]) expect(rentFor("rt-double", bad as number | null), String(bad)).toBe(14000);
  });
  it("FR-PAY-01: money is whole cents; it becomes a decimal number only when it is shown", () => {
    expect(moneyLabel(14000, "en-GB")).toBe("€140.00");
    expect(moneyLabel(22050, "en-GB")).toBe("€220.50");
    expect(moneyLabel(0, "en-GB")).toBe("€0.00");
    expect(moneyLabel(14000, "lt-LT")).toMatch(/140,00\s€/);
    // Sums stay whole numbers, however many charges there are.
    const many = Array.from({ length: 333 }, () => charge({ amountCents: 14033 }));
    const totals = totalsOf(many, "2026-12-01");
    expect(totals.expectedCents).toBe(333 * 14033);
    expect(Number.isInteger(totals.expectedCents)).toBe(true);
  });
  it("FR-PAY-02: a month is written \"2026-12\", and the present month is that of the dormitory's clock", () => {
    for (const month of ["2026-12", "2027-01", "1999-09"]) expect(isMonth(month), month).toBe(true);
    for (const bad of ["2026-13", "2026-00", "2026-1", "26-12", "2026-12-01", "December", "", null, 202612]) expect(isMonth(bad), String(bad)).toBe(false);
    expect(monthOf(NOW)).toBe("2026-12");
    // Half past midnight on 1 December in Vilnius is still 30 November in UTC.
    expect(monthOf(new Date("2026-11-30T22:30:00.000Z"))).toBe("2026-12");
    expect(monthOf(new Date("2026-11-30T21:30:00.000Z"))).toBe("2026-11");
    expect(monthBefore("2026-12")).toBe("2026-11");
    expect(monthBefore("2026-01")).toBe("2025-12");
    expect(monthBefore("2026-03", 14)).toBe("2025-01");
    expect(monthBefore("2026-12", -1)).toBe("2027-01");
  });
  it("FR-PAY-02: the page offers the present month and the eleven before it, and charges are created for none other", () => {
    expect(MONTHS_SHOWN).toBe(12);
    const offered = monthsOffered(NOW);
    expect(offered).toHaveLength(12);
    expect([offered[0], offered[1], offered[11]]).toEqual(["2026-12", "2026-11", "2026-01"]);
    for (const month of offered) expect(monthProblem(month, NOW), month).toBeNull();
    // Not for a month to come, and not for one longer ago.
    for (const month of ["2027-01", "2025-12", "2020-05"]) expect(monthProblem(month, NOW), month).toBe("Choose a month from the list.");
    expect(monthInputSchema.safeParse({ month: "2026-12", amountCents: 1, residentId: "s9" }).data).toEqual({ month: "2026-12" });
    for (const bad of [{}, { month: "" }, { month: "2026-13" }, { month: 202612 }]) expect(monthInputSchema.safeParse(bad).success, JSON.stringify(bad)).toBe(false);
  });
  it("FR-PAY-02: a month runs from its first to its last day, and its rent is due on the day the settings file names", () => {
    expect(monthPeriod("2026-12")).toEqual({ startDate: "2026-12-01", endDate: "2026-12-31" });
    expect(monthPeriod("2026-11").endDate).toBe("2026-11-30");
    expect(monthPeriod("2027-02").endDate).toBe("2027-02-28");
    expect(monthPeriod("2028-02").endDate).toBe("2028-02-29");
    expect(RENT_DUE_DAY).toBe(SETTINGS.rentDueDay);
    expect(dueDayOf("2026-12")).toBe("2026-12-10");
    expect(dueDayOf("2027-02")).toBe("2027-02-10");
    expect(monthLabel("2026-12", "en-GB")).toBe("December 2026");
    expect(monthLabel("2026-12", "lt-LT")).not.toBe("December 2026");
    expect(dayLabel("2026-12-10", "en-GB")).toBe("10 December");
    expect(dayLabel("not a day", "en-GB")).toBe("");
  });
});

describe("who is charged", () => {
  it("FR-PAY-02: a student is charged for a month when they have a room on at least one day of it", () => {
    expect(staysIn(stay(), "2026-12")).toBe(true);
    // Moved out on the first day of the month: that day counts.
    expect(staysIn(stay({ endDate: "2026-12-01", status: "ended" }), "2026-12")).toBe(true);
    expect(staysIn(stay({ endDate: "2026-11-30", status: "ended" }), "2026-12")).toBe(false);
    // Moves in on the last day, or only next month.
    expect(staysIn(stay({ startDate: "2026-12-31" }), "2026-12")).toBe(true);
    expect(staysIn(stay({ startDate: "2027-01-01" }), "2026-12")).toBe(false);
    // A cancelled stay never happened.
    expect(staysIn(stay({ status: "cancelled" }), "2026-12")).toBe(false);
  });
  it("FR-PAY-02: each student is charged once for a month, also after moving to another room in it", () => {
    const stays = [
      stay({ residentId: "s2" }),
      // s1 moved on 15 December from room1 to room2: one charge, for the room they moved into.
      stay({ residentId: "s1", roomId: "room1", endDate: "2026-12-14", status: "ended" }),
      stay({ residentId: "s1", roomId: "room2", startDate: "2026-12-15", rentOverrideCents: 12500 }),
      stay({ residentId: "s3", status: "cancelled" }),
      stay({ residentId: "s4", startDate: "2027-01-01" }),
    ];
    const charged = chargedStays(stays, "2026-12");
    expect(charged.map((one) => [one.residentId, one.roomId])).toEqual([["s1", "room2"], ["s2", "room1"]]);
    expect(charged[0].rentOverrideCents).toBe(12500);
    // In November s1 was still in room1, and in January s4 is charged too.
    expect(chargedStays(stays, "2026-11").map((one) => [one.residentId, one.roomId])).toEqual([["s1", "room1"], ["s2", "room1"]]);
    expect(chargedStays(stays, "2027-01").map((one) => one.residentId)).toEqual(["s1", "s2", "s4"]);
    expect(chargedStays([], "2026-12")).toEqual([]);
  });
});

describe("a charge", () => {
  it("FR-PAY-03: a charge is due until its due day has passed, then overdue; a paid charge is paid, whenever it was paid", () => {
    expect(chargeState(charge(), "2026-12-01")).toBe("due");
    expect(chargeState(charge(), "2026-12-10")).toBe("due");
    expect(chargeState(charge(), "2026-12-11")).toBe("overdue");
    expect(chargeState(charge({ paidAt: "2026-12-20T09:00:00.000Z" }), "2026-12-28")).toBe("paid");
    expect(daysOverdue(charge(), "2026-12-10")).toBe(0);
    expect(daysOverdue(charge(), "2026-12-11")).toBe(1);
    expect(daysOverdue(charge(), "2026-12-28")).toBe(18);
    expect(daysOverdue(charge(), "2027-01-10")).toBe(31);
    expect(daysOverdue(charge({ paidAt: "2026-12-20T09:00:00.000Z" }), "2026-12-28")).toBe(0);
  });
  it("FR-PAY-03: the numbers of a month are sums of whole cents: expected, received, still to come, overdue", () => {
    const charges = [
      charge({ amountCents: 14000, paidAt: "2026-12-05T09:00:00.000Z" }), charge({ amountCents: 22000, paidAt: "2026-12-12T09:00:00.000Z" }),
      charge({ amountCents: 14000 }), charge({ amountCents: 11000 }),
    ];
    // Changed on purpose on 2026-12-05 (FR-PAY-09): the totals also say how many charges are cancelled. The sums are as before.
    expect(totalsOf(charges, "2026-12-08")).toEqual({ expectedCents: 61000, receivedCents: 36000, overdueCents: 0, openCents: 25000, charges: 4, paid: 2, overdue: 0, cancelled: 0 });
    expect(totalsOf(charges, "2026-12-28")).toEqual({ expectedCents: 61000, receivedCents: 36000, overdueCents: 25000, openCents: 25000, charges: 4, paid: 2, overdue: 2, cancelled: 0 });
    expect(totalsOf([], "2026-12-28")).toEqual({ expectedCents: 0, receivedCents: 0, overdueCents: 0, openCents: 0, charges: 0, paid: 0, overdue: 0, cancelled: 0 });
  });
  it("FR-PAY-04: a charge is marked as paid, or as not paid after all with a reason; nothing else is taken from the request", () => {
    expect(markInputSchema.parse({ action: "paid", amountCents: 1, paidAt: "2000-01-01", residentId: "s9" })).toEqual({ action: "paid" });
    expect(markInputSchema.parse({ action: "unpaid", reason: "  Marked for the wrong student.  ", amountCents: 1 })).toEqual({ action: "unpaid", reason: "Marked for the wrong student." });
    for (const bad of [{}, { action: "refund" }, { action: "delete" }, { action: "unpaid" }, { action: "unpaid", reason: "ab" }, { action: "unpaid", reason: "x".repeat(201) }]) {
      expect(markInputSchema.safeParse(bad).success, JSON.stringify(bad).slice(0, 40)).toBe(false);
    }
    expect(markProblem(charge(), "paid")).toBeNull();
    expect(markProblem(charge({ paidAt: "2026-12-05T09:00:00.000Z" }), "paid")).toBe("This charge is already marked as paid.");
    expect(markProblem(charge({ paidAt: "2026-12-05T09:00:00.000Z" }), "unpaid")).toBeNull();
    expect(markProblem(charge(), "unpaid")).toBe("This charge is not marked as paid.");
  });
  it("FR-PAY-04: creating and marking have hourly limits from the settings file, and the log entries name no person", () => {
    expect([CHARGE_RUNS_PER_HOUR, MARKS_PER_HOUR]).toEqual([SETTINGS.rentChargeRunsPerHour, SETTINGS.rentMarksPerHour]);
    expect([CHARGE_RUNS_PER_HOUR, MARKS_PER_HOUR]).toEqual([10, 200]);
    expect(chargeRunLimitProblem(9)).toBeNull();
    expect(chargeRunLimitProblem(10)).toMatch(/at most 10 times/);
    expect(markLimitProblem(199)).toBeNull();
    expect(markLimitProblem(200)).toMatch(/At most 200 charges/);
    expect(chargeRunDetail("2026-12", 7, 2, 1)).toBe("Rent charges for 2026-12: 7 created, 2 already there, 1 without a rent for the room type.");
    expect(markDetail("paid", "2026-12", 14000)).toBe("Rent charge for 2026-12 (14000 cents) marked as paid.");
    expect(markDetail("unpaid", "2026-12", 14000)).toBe("Rent charge for 2026-12 (14000 cents) marked as not paid.");
  });
});

/**
 * 2026-12-05: the rent set by an administrator (FR-PAY-07), a corrected
 * amount (FR-PAY-08) and a cancelled or restored charge (FR-PAY-09).
 * Decision D88.
 */
describe("the rent set by an administrator, a corrected amount, a cancelled charge", () => {
  it("FR-PAY-07: the rent agreed for a stay comes first, then the rent an administrator set, then the default amount of the settings file", () => {
    expect(rentFor("rt-double", null, 15500)).toBe(15500);
    expect(rentFor("rt-double", 9900, 15500)).toBe(9900);
    // Nobody has set one: the default amount, as before.
    expect(rentFor("rt-double", null, null)).toBe(SETTINGS.rentCentsByRoomType["rt-double"]);
    expect(rentFor("rt-double", null)).toBe(SETTINGS.rentCentsByRoomType["rt-double"]);
    // A room type the settings file does not know has a rent once it is set, and none before.
    expect(rentFor("rt-made-up", null, null)).toBeNull();
    expect(rentFor("rt-made-up", null, 18000)).toBe(18000);
    // Free is an amount; a broken value is not.
    expect(rentFor("rt-made-up", null, 0)).toBe(0);
    for (const bad of [-1, 140.5, Number.NaN]) expect(rentFor("rt-made-up", null, bad)).toBeNull();
    expect(rentSource("rt-double", 15500)).toBe("set");
    expect(rentSource("rt-double", null)).toBe("sample");
    expect(rentSource("rt-made-up", null)).toBe("none");
    expect(rentSource("rt-made-up", 0)).toBe("set");
  });
  it("FR-PAY-07: euros are read into whole cents digit by digit, with a dot or a comma, and anything else is refused", () => {
    expect(centsFromText("140")).toBe(14000);
    expect(centsFromText("140.5")).toBe(14050);
    expect(centsFromText("140,50")).toBe(14050);
    expect(centsFromText(" 0,05 ")).toBe(5);
    expect(centsFromText("0")).toBe(0);
    // Amounts that a decimal number gets wrong are right here.
    expect(centsFromText("0.29")).toBe(29);
    expect(centsFromText("1.15")).toBe(115);
    expect(centsFromText("4.35")).toBe(435);
    expect(centsFromText("5000")).toBe(RENT_MAX_CENTS);
    for (const bad of ["", " ", "abc", "-5", "140.505", "1,2,3", "1 400", "€140", "140 €", "1e3", "5000.01", "123456", ".50", "140."]) expect(centsFromText(bad), bad).toBeNull();
    expect(centsToText(14000)).toBe("140.00");
    expect(centsToText(5)).toBe("0.05");
    expect(centsToText(14050)).toBe("140.50");
    for (const cents of [0, 1, 99, 100, 14050, RENT_MAX_CENTS]) expect(centsFromText(centsToText(cents))).toBe(cents);
  });
  it("FR-PAY-07: a rent in a request is whole cents within the guard; nothing else is taken from the request", () => {
    expect(rentInputSchema.parse({ rentCents: 15500, roomType: "x", rentSetById: "a9" })).toEqual({ rentCents: 15500 });
    expect(rentInputSchema.parse({ rentCents: 0 })).toEqual({ rentCents: 0 });
    for (const bad of [{}, { rentCents: "15500" }, { rentCents: 155.5 }, { rentCents: -1 }, { rentCents: RENT_MAX_CENTS + 1 }, { rentCents: null }, { rentCents: Number.NaN }]) {
      expect(rentInputSchema.safeParse(bad).success, JSON.stringify(bad)).toBe(false);
    }
    expect(priceDetail("Double", null, 15500)).toBe("Monthly rent of room type \"Double\" set to 15500 cents (before: not set).");
    expect(priceDetail("Double", 14000, 15500)).toBe("Monthly rent of room type \"Double\" set to 15500 cents (before: 14000 cents).");
    expect(priceLimitProblem(PRICE_CHANGES_PER_HOUR - 1)).toBeNull();
    expect(priceLimitProblem(PRICE_CHANGES_PER_HOUR)).toMatch(/^At most 30 rents and charges can be changed in an hour\./);
  });
  it("FR-PAY-08: an amount is corrected with a new amount in whole cents and a reason; a paid or a cancelled charge is not corrected", () => {
    expect(markInputSchema.parse({ action: "amount", amountCents: 12000, reason: "  Agreed discount for December.  ", residentId: "s9" })).toEqual({ action: "amount", amountCents: 12000, reason: "Agreed discount for December." });
    for (const bad of [{ action: "amount" }, { action: "amount", amountCents: 12000 }, { action: "amount", amountCents: 12000, reason: "ab" }, { action: "amount", amountCents: 120.5, reason: "A reason" },
      { action: "amount", amountCents: -1, reason: "A reason" }, { action: "amount", amountCents: RENT_MAX_CENTS + 1, reason: "A reason" }, { action: "amount", amountCents: "12000", reason: "A reason" }]) {
      expect(markInputSchema.safeParse(bad).success, JSON.stringify(bad).slice(0, 60)).toBe(false);
    }
    expect(markProblem(charge(), "amount", 12000)).toBeNull();
    expect(markProblem(charge(), "amount", 14000)).toBe("The charge already has this amount.");
    expect(markProblem(charge({ paidAt: "2026-12-05T09:00:00.000Z" }), "amount", 12000)).toBe("This charge is marked as paid. Mark it as not paid first.");
    expect(markProblem(charge({ cancelledAt: "2026-12-06T09:00:00.000Z" }), "amount", 12000)).toBe("This charge is cancelled. Restore it first.");
    expect(changeDetail("amount", "2026-12", 14000, 12000)).toBe("Rent charge for 2026-12: amount changed from 14000 to 12000 cents.");
  });
  it("FR-PAY-09: a charge is cancelled with a reason and can be restored; while it is cancelled nothing else can be done with it", () => {
    expect(markInputSchema.parse({ action: "cancel", reason: "The student moved out in November." })).toEqual({ action: "cancel", reason: "The student moved out in November." });
    expect(markInputSchema.parse({ action: "restore", reason: "ignored", amountCents: 1 })).toEqual({ action: "restore" });
    for (const bad of [{ action: "cancel" }, { action: "cancel", reason: "ab" }, { action: "cancel", reason: "x".repeat(201) }, { action: "delete" }, { action: "remove" }]) {
      expect(markInputSchema.safeParse(bad).success, JSON.stringify(bad).slice(0, 40)).toBe(false);
    }
    const cancelled = charge({ cancelledAt: "2026-12-06T09:00:00.000Z" });
    expect(markProblem(charge(), "cancel")).toBeNull();
    expect(markProblem(charge({ paidAt: "2026-12-05T09:00:00.000Z" }), "cancel")).toBe("This charge is marked as paid. Mark it as not paid first.");
    expect(markProblem(cancelled, "restore")).toBeNull();
    expect(markProblem(charge(), "restore")).toBe("This charge is not cancelled.");
    for (const action of ["paid", "unpaid", "amount", "cancel"] as const) expect(markProblem(cancelled, action, 1), action).toBe("This charge is cancelled. Restore it first.");
    expect(changeDetail("cancel", "2026-12", 14000)).toBe("Rent charge for 2026-12 (14000 cents) cancelled.");
    expect(changeDetail("restore", "2026-12", 14000)).toBe("Rent charge for 2026-12 (14000 cents) restored.");
  });
  it("FR-PAY-09: a cancelled charge is neither due nor overdue and counts for no sum; the totals say how many there are", () => {
    const cancelled = charge({ amountCents: 22000, cancelledAt: "2026-12-06T09:00:00.000Z" });
    expect(chargeState(cancelled, "2026-12-08")).toBe("cancelled");
    expect(chargeState(cancelled, "2026-12-28")).toBe("cancelled");
    expect(daysOverdue(cancelled, "2026-12-28")).toBe(0);
    // Cancelled wins over a "paid" mark that an older row might still carry.
    expect(chargeState({ ...cancelled, paidAt: "2026-12-05T09:00:00.000Z" }, "2026-12-08")).toBe("cancelled");
    const charges = [charge({ amountCents: 14000, paidAt: "2026-12-05T09:00:00.000Z" }), charge({ amountCents: 11000 }), cancelled];
    expect(totalsOf(charges, "2026-12-28")).toEqual({ expectedCents: 25000, receivedCents: 14000, overdueCents: 11000, openCents: 11000, charges: 2, paid: 1, overdue: 1, cancelled: 1 });
    // A charge that knows nothing of cancelling (an older row) is as it always was.
    expect(chargeState(charge(), "2026-12-08")).toBe("due");
    expect(chargeState(charge(), "2026-12-11")).toBe("overdue");
  });
});
