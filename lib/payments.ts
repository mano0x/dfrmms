/**
 * Payments (fast mode, section 8; the owner's prototype
 * "parked-phase10-payments"). Pure (no Appwrite, no Next.js, no React) so
 * every rule can be unit tested. Module document: docs/payments.md.
 *
 * Tracking only. The system takes no money and talks to no bank. It keeps
 * a list: one rent charge for each student for each month, with its amount
 * and its due day, and the administrator marks a charge as paid when the
 * money has arrived. The student sees what is due.
 *
 * The rent of a room type is set by an administrator on the Payments page
 * (2026-12-05, FR-PAY-07). Until somebody sets it, the amount of the
 * settings file is used, and the page marks it "Default amount". The day rent
 * is due is a value of the settings file, too. An administrator can
 * correct the amount of one charge and cancel a charge that should not
 * exist, each with a reason (FR-PAY-08, FR-PAY-09). No deposits, no
 * deductions and no refunds.
 *
 * Since 2026-12-08 (Group C, item 10) a student can press "I have paid"
 * on a charge that is due (FR-PAY-10). The charge then waits for
 * confirmation. Only the administrator marks it as paid, or answers that
 * the money was not received, with a reason the student reads (FR-PAY-11).
 * The press moves no money and marks nothing as paid.
 *
 * Money is whole cents, always. Nothing here divides or rounds an amount.
 */
import { z } from "zod";
import type { Actor } from "./access";
import { isDay, periodsOverlap, type Day, type Period } from "./accommodation";
import { SETTINGS } from "./settings";
import { clockParts } from "./visit-time";

/** Monthly rent in whole cents, by the ID of the room type. */
export const RENT_CENTS: Readonly<Record<string, number>> = SETTINGS.rentCentsByRoomType;
/** The day of the month rent is due. */
export const RENT_DUE_DAY = SETTINGS.rentDueDay;
/** How many months the page offers: this month and the ones before it. */
export const MONTHS_SHOWN = SETTINGS.rentMonthsShown;
/** How often one administrator can press "Create charges" in any 60 minutes. */
export const CHARGE_RUNS_PER_HOUR = SETTINGS.rentChargeRunsPerHour;
/** How many charges one administrator can mark in any 60 minutes. */
export const MARKS_PER_HOUR = SETTINGS.rentMarksPerHour;
export const PAYMENT_WINDOW_MS = 60 * 60 * 1000;
export const UNPAID_REASON_MIN = 3;
export const UNPAID_REASON_MAX = 200;
/** How often one administrator can set a rent, or correct, cancel or restore a charge, in any 60 minutes. */
export const PRICE_CHANGES_PER_HOUR = 30;
/** The largest rent or amount that is taken, in whole cents. A guard against a slip of the hand (a missing comma), not a price. */
export const RENT_MAX_CENTS = 500_000;
/** How many months of their own charges a student is shown. */
export const MY_MONTHS_SHOWN = 24;
/** How often one student can press "I have paid" in any 24 hours. */
export const CLAIMS_PER_DAY = 5;
export const CLAIM_WINDOW_MS = 24 * 60 * 60 * 1000;

/** Only an administrator creates charges and marks them. */
export const canManagePayments = (actor: Actor): boolean => actor.role === "admin";
/** A student reads their own charges, and nobody else's. */
export const canSeeOwnRent = (actor: Actor): boolean => actor.role === "student";
/** Only a student says "I have paid", and only about a charge of their own. */
export const canClaimPayment = (actor: Actor): boolean => actor.role === "student";

/* ------------------------------------------------------------------ */
/* Months                                                              */
/* ------------------------------------------------------------------ */

/** A month as "2026-12". */
export type Month = string;

/** True for a real month in the form YYYY-MM. */
export const isMonth = (value: unknown): value is Month => typeof value === "string" && /^\d{4}-(0[1-9]|1[0-2])$/.test(value);

/** The present month on the dormitory's clock. */
export const monthOf = (now: Date = new Date()): Month => clockParts(now).date.slice(0, 7);

/** The month that many months before (or, with a negative number, after) the given one. */
export function monthBefore(month: Month, count = 1): Month {
  const [year, number] = month.split("-").map(Number);
  const moved = new Date(Date.UTC(year, number - 1 - count, 1));
  return moved.toISOString().slice(0, 7);
}

/** The months the page offers: the present one first, then the ones before it. */
export const monthsOffered = (now: Date = new Date()): Month[] => Array.from({ length: MONTHS_SHOWN }, (_, back) => monthBefore(monthOf(now), back));

/** The first and the last day of a month, as a stay that covers it. */
export function monthPeriod(month: Month): Period & { endDate: Day } {
  const [year, number] = month.split("-").map(Number);
  return { startDate: `${month}-01`, endDate: new Date(Date.UTC(year, number, 0)).toISOString().slice(0, 10) };
}

/** The day the rent of a month is due. */
export const dueDayOf = (month: Month): Day => `${month}-${String(RENT_DUE_DAY).padStart(2, "0")}`;

/** A month in words, "December 2026", in the way of the given language. */
export const monthLabel = (month: Month, dateLocale = "en-GB"): string =>
  new Intl.DateTimeFormat(dateLocale, { month: "long", year: "numeric", timeZone: "UTC" }).format(new Date(`${month}-15T12:00:00.000Z`));

/** A calendar day in words, "10 December", in the way of the given language. */
export const dayLabel = (day: Day, dateLocale = "en-GB"): string =>
  isDay(day) ? new Intl.DateTimeFormat(dateLocale, { day: "numeric", month: "long", timeZone: "UTC" }).format(new Date(`${day}T12:00:00.000Z`)) : "";

/* ------------------------------------------------------------------ */
/* Amounts                                                             */
/* ------------------------------------------------------------------ */

const isCents = (value: unknown): value is number => typeof value === "number" && Number.isInteger(value) && value >= 0;

/**
 * The monthly rent of one student, in whole cents: the rent agreed for
 * their own stay when there is one, otherwise the rent of the room type.
 * Null when no rent is set for the room type: no charge is made up.
 */
export function rentFor(roomTypeId: string | null | undefined, overrideCents?: number | null, setCents?: number | null): number | null {
  if (isCents(overrideCents)) return overrideCents;
  // The rent an administrator set for the room type comes before the default amount of the settings file.
  if (isCents(setCents)) return setCents;
  const rent = roomTypeId ? RENT_CENTS[roomTypeId] : undefined;
  return isCents(rent) ? rent : null;
}

/** Where the rent of a room type comes from: an administrator set it, or it is the default amount of the settings file, or there is none. */
export type RentSource = "set" | "sample" | "none";
export function rentSource(roomTypeId: string, setCents?: number | null): RentSource {
  if (isCents(setCents)) return "set";
  return isCents(RENT_CENTS[roomTypeId]) ? "sample" : "none";
}

/**
 * Euros as a person types them ("140", "140.5", "140,50") in whole cents,
 * or null for anything else. The text is read digit by digit: no decimal
 * number is made on the way, so nothing can be rounded wrongly.
 */
export function centsFromText(text: string): number | null {
  const match = /^\s*(\d{1,5})(?:[.,](\d{1,2}))?\s*$/.exec(text);
  if (!match) return null;
  const cents = Number(match[1]) * 100 + Number((match[2] ?? "").padEnd(2, "0"));
  return cents <= RENT_MAX_CENTS ? cents : null;
}

/** Whole cents as the text of a field: 14000 is "140.00". */
export const centsToText = (cents: number): string => `${Math.floor(cents / 100)}.${String(cents % 100).padStart(2, "0")}`;

/** An amount in whole cents as money, "€140.00" or "140,00 €", in the way of the given language. The only place cents become a decimal number, and only to be shown. */
export const moneyLabel = (cents: number, dateLocale = "en-GB"): string => new Intl.NumberFormat(dateLocale, { style: "currency", currency: "EUR" }).format(cents / 100);

/* ------------------------------------------------------------------ */
/* Who is charged                                                      */
/* ------------------------------------------------------------------ */

/** The parts of a stay the rules need. */
export type Stay = Period & { residentId: string; roomId: string; dormitoryId: string; status: string; rentOverrideCents?: number | null };

/** True when the stay counts for the month: it was not cancelled and it has at least one day in the month. */
export const staysIn = (stay: Pick<Stay, "status" | "startDate" | "endDate">, month: Month): boolean => stay.status !== "cancelled" && periodsOverlap(stay, monthPeriod(month));

/**
 * The stay each student is charged for in a month: one for each student who
 * has a room on at least one day of it. A student who moved in the month is
 * charged once, for the room they moved into (the stay that started last).
 */
export function chargedStays<S extends Stay>(stays: readonly S[], month: Month): S[] {
  const chosen = new Map<string, S>();
  for (const stay of stays) {
    if (!staysIn(stay, month)) continue;
    const before = chosen.get(stay.residentId);
    if (!before || stay.startDate > before.startDate) chosen.set(stay.residentId, stay);
  }
  return [...chosen.values()].sort((a, b) => a.residentId.localeCompare(b.residentId));
}

/* ------------------------------------------------------------------ */
/* A charge                                                            */
/* ------------------------------------------------------------------ */

/** `cancelledAt` is set while the charge is cancelled (FR-PAY-09); it is left out by code that knows no cancelled charge. */
export type ChargeFacts = {
  month: Month; amountCents: number; dueDate: Day; paidAt: string | null; cancelledAt?: string | null;
  /** When the student last pressed "I have paid", and when the office last answered that the money was not received (FR-PAY-10, FR-PAY-11). */
  claimedAt?: string | null; claimRefusedAt?: string | null;
};
export type ChargeState = "paid" | "due" | "overdue" | "cancelled";

/** Where a charge stands today: cancelled, paid, still due, or overdue once its due day has passed. */
export function chargeState(charge: Pick<ChargeFacts, "dueDate" | "paidAt" | "cancelledAt">, today: Day): ChargeState {
  if (charge.cancelledAt) return "cancelled";
  if (charge.paidAt) return "paid";
  return today > charge.dueDate ? "overdue" : "due";
}

/**
 * True while a charge waits for confirmation: the student pressed "I have
 * paid", and the office has neither marked the charge as paid nor answered
 * since then that the money was not received. A cancelled charge waits for
 * nothing. The charge stays due or overdue underneath: no money is counted
 * as received before the administrator marks it.
 */
export function claimWaits(charge: Pick<ChargeFacts, "paidAt" | "cancelledAt" | "claimedAt" | "claimRefusedAt">): boolean {
  if (charge.paidAt || charge.cancelledAt || !charge.claimedAt) return false;
  return !charge.claimRefusedAt || charge.claimRefusedAt < charge.claimedAt;
}

/** True when the last thing that happened to an unpaid charge is the office's answer "money not received": the student is shown the reason. */
export function claimRefused(charge: Pick<ChargeFacts, "paidAt" | "cancelledAt" | "claimedAt" | "claimRefusedAt">): boolean {
  return !charge.paidAt && !charge.cancelledAt && !!charge.claimedAt && !!charge.claimRefusedAt && charge.claimRefusedAt >= charge.claimedAt;
}

/** Why the student cannot press "I have paid" on this charge now, or null. */
export function claimProblem(charge: Pick<ChargeFacts, "paidAt" | "cancelledAt" | "claimedAt" | "claimRefusedAt">): string | null {
  if (charge.cancelledAt) return "This charge was cancelled. There is nothing to pay.";
  if (charge.paidAt) return "This charge is already marked as paid.";
  if (claimWaits(charge)) return "You already said that this charge is paid. The office has not answered yet.";
  return null;
}

/** How many whole days a charge is overdue; 0 when it is not. */
export function daysOverdue(charge: Pick<ChargeFacts, "dueDate" | "paidAt" | "cancelledAt">, today: Day): number {
  if (chargeState(charge, today) !== "overdue") return 0;
  return Math.round((new Date(`${today}T00:00:00.000Z`).getTime() - new Date(`${charge.dueDate}T00:00:00.000Z`).getTime()) / (24 * 60 * 60 * 1000));
}

export type Totals = { expectedCents: number; receivedCents: number; overdueCents: number; openCents: number; charges: number; paid: number; overdue: number; cancelled: number };

/** The numbers at the top of the page: sums of whole cents. A cancelled charge counts for nothing; only how many there are is told. */
export function totalsOf(all: readonly ChargeFacts[], today: Day): Totals {
  const charges = all.filter((charge) => !charge.cancelledAt);
  const sum = (list: readonly ChargeFacts[]) => list.reduce((total, charge) => total + charge.amountCents, 0);
  const paid = charges.filter((charge) => chargeState(charge, today) === "paid");
  const overdue = charges.filter((charge) => chargeState(charge, today) === "overdue");
  return {
    expectedCents: sum(charges), receivedCents: sum(paid), overdueCents: sum(overdue), openCents: sum(charges) - sum(paid),
    charges: charges.length, paid: paid.length, overdue: overdue.length, cancelled: all.length - charges.length,
  };
}

const reasonOf = (missing: string) =>
  z.string({ message: missing }).trim().min(UNPAID_REASON_MIN, `Give a reason of at least ${UNPAID_REASON_MIN} characters.`).max(UNPAID_REASON_MAX, `The reason must be at most ${UNPAID_REASON_MAX} characters.`);
/** An amount of money in a request: whole cents, never a decimal number, never negative, never beyond the guard. */
const centsOf = (missing: string) =>
  z.number({ message: missing }).int("Give the amount in whole cents.").min(0, "The amount cannot be less than nothing.").max(RENT_MAX_CENTS, `The amount can be at most ${RENT_MAX_CENTS / 100} euros.`);

/**
 * What the administrator sends about one charge: paid; not paid after all,
 * with a reason; a corrected amount, with a reason (FR-PAY-08); cancelled,
 * with a reason; or restored (FR-PAY-09).
 */
export const markInputSchema = z.discriminatedUnion("action", [
  z.object({ action: z.literal("paid") }),
  z.object({ action: z.literal("unpaid"), reason: reasonOf("Say why the charge is not paid after all.") }),
  z.object({ action: z.literal("amount"), amountCents: centsOf("Enter the new amount."), reason: reasonOf("Say why the amount is changed.") }),
  z.object({ action: z.literal("cancel"), reason: reasonOf("Say why the charge is cancelled.") }),
  z.object({ action: z.literal("restore") }),
  // The answer to a student's "I have paid" when the money did not arrive (FR-PAY-11). The student reads the reason.
  z.object({ action: z.literal("not-received"), reason: reasonOf("Say why the payment is not confirmed.") }),
], { message: "Choose what to do with the charge." });
export type MarkInput = z.infer<typeof markInputSchema>;

/** What the administrator sends to set the rent of a room type: whole cents a month. */
export const rentInputSchema = z.object({ rentCents: centsOf("Enter the rent.") });

/** What a student sends with "I have paid": the month of the charge, and nothing else. Whose charge it is comes from the session. */
export const claimInputSchema = z.object({ month: z.string({ message: "Choose a charge." }).refine(isMonth, "Choose a charge.") });

/** The month for which charges are created. The server also checks that it is one the page offers. */
export const monthInputSchema = z.object({ month: z.string({ message: "Choose a month." }).refine(isMonth, "Choose a month.") });

/** Why charges cannot be created for this month, or null: only for the present month and the ones the page offers, never for a month to come. */
export const monthProblem = (month: Month, now: Date = new Date()): string | null => (monthsOffered(now).includes(month) ? null : "Choose a month from the list.");

/**
 * Why this cannot be done with the charge, or null. A cancelled charge can
 * only be restored. A paid charge is not corrected or cancelled: the "paid"
 * mark is taken back first, so that the log shows each step.
 */
export function markProblem(charge: Pick<ChargeFacts, "paidAt" | "cancelledAt" | "claimedAt" | "claimRefusedAt"> & { amountCents?: number }, action: MarkInput["action"], amountCents?: number): string | null {
  if (action === "restore") return charge.cancelledAt ? null : "This charge is not cancelled.";
  if (charge.cancelledAt) return "This charge is cancelled. Restore it first.";
  // "Money not received" answers a student's "I have paid": there must be one that waits.
  if (action === "not-received") return claimWaits(charge) ? null : "No \"I have paid\" of the student waits for an answer on this charge.";
  if (action === "paid" && charge.paidAt) return "This charge is already marked as paid.";
  if (action === "unpaid" && !charge.paidAt) return "This charge is not marked as paid.";
  if ((action === "amount" || action === "cancel") && charge.paidAt) return "This charge is marked as paid. Mark it as not paid first.";
  if (action === "amount" && amountCents === charge.amountCents) return "The charge already has this amount.";
  return null;
}

export const chargeRunLimitProblem = (runsInLastHour: number): string | null =>
  runsInLastHour >= CHARGE_RUNS_PER_HOUR ? `Charges can be created at most ${CHARGE_RUNS_PER_HOUR} times in an hour. Please try again later.` : null;
export const markLimitProblem = (marksInLastHour: number): string | null =>
  marksInLastHour >= MARKS_PER_HOUR ? `At most ${MARKS_PER_HOUR} charges can be marked in an hour. Please try again later.` : null;
export const claimLimitProblem = (claimsInLastDay: number): string | null =>
  claimsInLastDay >= CLAIMS_PER_DAY ? `"I have paid" can be pressed at most ${CLAIMS_PER_DAY} times in 24 hours. Please try again later.` : null;
export const priceLimitProblem = (changesInLastHour: number): string | null =>
  changesInLastHour >= PRICE_CHANGES_PER_HOUR ? `At most ${PRICE_CHANGES_PER_HOUR} rents and charges can be changed in an hour. Please try again later.` : null;

/** What is written to the security event log. Amounts and counts, no name of a person. */
export const chargeRunDetail = (month: Month, created: number, existing: number, noRent: number): string =>
  `Rent charges for ${month}: ${created} created, ${existing} already there, ${noRent} without a rent for the room type.`;
export const markDetail = (action: MarkInput["action"], month: Month, amountCents: number): string =>
  `Rent charge for ${month} (${amountCents} cents) marked as ${action === "paid" ? "paid" : "not paid"}.`;
/** A student's "I have paid", and the office's answer that the money was not received, for the log. The reason is in the charge itself, not in the log. */
export const claimDetail = (month: Month, amountCents: number): string => `Rent charge for ${month} (${amountCents} cents): the student said it is paid. It waits for confirmation.`;
export const notReceivedDetail = (month: Month, amountCents: number): string => `Rent charge for ${month} (${amountCents} cents): the office answered that the money was not received.`;
/** A corrected amount, a cancelled charge or a restored one, for the log. The reason is in the charge itself, not in the log. */
export function changeDetail(action: "amount" | "cancel" | "restore", month: Month, amountCents: number, newCents?: number): string {
  if (action === "amount") return `Rent charge for ${month}: amount changed from ${amountCents} to ${newCents} cents.`;
  return `Rent charge for ${month} (${amountCents} cents) ${action === "cancel" ? "cancelled" : "restored"}.`;
}
/** A rent set for a room type, for the log. `beforeCents` is null when no administrator had set one. */
export const priceDetail = (roomType: string, beforeCents: number | null, cents: number): string =>
  `Monthly rent of room type "${roomType}" set to ${cents} cents (before: ${beforeCents === null ? "not set" : `${beforeCents} cents`}).`;

/* ------------------------------------------------------------------ */
/* What the pages get                                                  */
/* ------------------------------------------------------------------ */

/** One charge as the administrator's page shows it. The student is a name; the ID is that of the charge. */
export type ChargeLine = {
  id: string; studentName: string; place: string; roomType: string; amountCents: number; dueDate: Day; paidAt: string | null; state: ChargeState; daysOverdue: number;
  /** What the amount was before it was corrected, and why; null when it never was. */
  amountBeforeCents: number | null;
  amountReason: string | null;
  /** Why the charge is cancelled; null when it is not. */
  cancelReason: string | null;
  /** True while the student's "I have paid" waits for the office's answer, and when it was pressed (FR-PAY-10). */
  waiting: boolean;
  claimedAt: string | null;
};

/**
 * The order of the administrator's list: the charges that wait for
 * confirmation first, the one that has waited longest on top; then the
 * others by the name of the student.
 */
export function waitingFirst<T extends { id: string; studentName: string; waiting: boolean; claimedAt: string | null }>(lines: readonly T[]): T[] {
  return [...lines].sort((a, b) => {
    if (a.waiting !== b.waiting) return a.waiting ? -1 : 1;
    if (a.waiting) return (a.claimedAt ?? "").localeCompare(b.claimedAt ?? "") || a.id.localeCompare(b.id);
    return a.studentName.localeCompare(b.studentName) || a.id.localeCompare(b.id);
  });
}
export type PaymentsBoard = {
  month: Month;
  months: Month[];
  today: Day;
  dueDate: Day;
  totals: Totals;
  /** How many charges of the month wait for confirmation after "I have paid". */
  waiting: number;
  charges: ChargeLine[];
  /** Students who have a room in the month and no charge yet. */
  withoutCharge: number;
  /** Of those, the students whose room type has no rent in the settings file: no charge can be created for them. */
  withoutRent: number;
  /** The rent of each room type. `id` is that of the room type. `sample` is true while no administrator has set it and the amount is the default one of the settings file. */
  rents: { id: string; roomType: string; cents: number | null; sample: boolean }[];
};
/**
 * One of the student's own charges. No ID: the student names a charge by
 * its month. `waiting` is true after "I have paid" until the office
 * answers; `refusedReason` is the office's answer when the money was not
 * received.
 */
export type MyCharge = { month: Month; amountCents: number; dueDate: Day; paidAt: string | null; state: ChargeState; daysOverdue: number; waiting: boolean; claimedAt: string | null; refusedAt: string | null; refusedReason: string | null };
export type MyRent = { today: Day; charges: MyCharge[] };
