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
 * The rent of a room type and the day it is due come from the settings
 * file, where they are SAMPLE values until the owner sets the real ones.
 * No deposits, no deductions and no refunds.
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
/** How many months of their own charges a student is shown. */
export const MY_MONTHS_SHOWN = 24;

/** Only an administrator creates charges and marks them. */
export const canManagePayments = (actor: Actor): boolean => actor.role === "admin";
/** A student reads their own charges, and nobody else's. */
export const canSeeOwnRent = (actor: Actor): boolean => actor.role === "student";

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
export function rentFor(roomTypeId: string | null | undefined, overrideCents?: number | null): number | null {
  if (isCents(overrideCents)) return overrideCents;
  const rent = roomTypeId ? RENT_CENTS[roomTypeId] : undefined;
  return isCents(rent) ? rent : null;
}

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

export type ChargeFacts = { month: Month; amountCents: number; dueDate: Day; paidAt: string | null };
export type ChargeState = "paid" | "due" | "overdue";

/** Where a charge stands today: paid, still due, or overdue once its due day has passed. */
export function chargeState(charge: Pick<ChargeFacts, "dueDate" | "paidAt">, today: Day): ChargeState {
  if (charge.paidAt) return "paid";
  return today > charge.dueDate ? "overdue" : "due";
}

/** How many whole days a charge is overdue; 0 when it is not. */
export function daysOverdue(charge: Pick<ChargeFacts, "dueDate" | "paidAt">, today: Day): number {
  if (chargeState(charge, today) !== "overdue") return 0;
  return Math.round((new Date(`${today}T00:00:00.000Z`).getTime() - new Date(`${charge.dueDate}T00:00:00.000Z`).getTime()) / (24 * 60 * 60 * 1000));
}

export type Totals = { expectedCents: number; receivedCents: number; overdueCents: number; openCents: number; charges: number; paid: number; overdue: number };

/** The numbers at the top of the page: sums of whole cents. */
export function totalsOf(charges: readonly ChargeFacts[], today: Day): Totals {
  const sum = (list: readonly ChargeFacts[]) => list.reduce((total, charge) => total + charge.amountCents, 0);
  const paid = charges.filter((charge) => chargeState(charge, today) === "paid");
  const overdue = charges.filter((charge) => chargeState(charge, today) === "overdue");
  return {
    expectedCents: sum(charges), receivedCents: sum(paid), overdueCents: sum(overdue), openCents: sum(charges) - sum(paid),
    charges: charges.length, paid: paid.length, overdue: overdue.length,
  };
}

/** What the administrator sends to mark a charge: paid, or not paid after all, with a reason. */
export const markInputSchema = z.discriminatedUnion("action", [
  z.object({ action: z.literal("paid") }),
  z.object({
    action: z.literal("unpaid"),
    reason: z.string({ message: "Say why the charge is not paid after all." }).trim().min(UNPAID_REASON_MIN, `Give a reason of at least ${UNPAID_REASON_MIN} characters.`).max(UNPAID_REASON_MAX, `The reason must be at most ${UNPAID_REASON_MAX} characters.`),
  }),
], { message: "Choose \"paid\" or \"not paid\"." });
export type MarkInput = z.infer<typeof markInputSchema>;

/** The month for which charges are created. The server also checks that it is one the page offers. */
export const monthInputSchema = z.object({ month: z.string({ message: "Choose a month." }).refine(isMonth, "Choose a month.") });

/** Why charges cannot be created for this month, or null: only for the present month and the ones the page offers, never for a month to come. */
export const monthProblem = (month: Month, now: Date = new Date()): string | null => (monthsOffered(now).includes(month) ? null : "Choose a month from the list.");

/** Why this charge cannot be marked this way, or null. */
export function markProblem(charge: Pick<ChargeFacts, "paidAt">, action: MarkInput["action"]): string | null {
  if (action === "paid" && charge.paidAt) return "This charge is already marked as paid.";
  if (action === "unpaid" && !charge.paidAt) return "This charge is not marked as paid.";
  return null;
}

export const chargeRunLimitProblem = (runsInLastHour: number): string | null =>
  runsInLastHour >= CHARGE_RUNS_PER_HOUR ? `Charges can be created at most ${CHARGE_RUNS_PER_HOUR} times in an hour. Please try again later.` : null;
export const markLimitProblem = (marksInLastHour: number): string | null =>
  marksInLastHour >= MARKS_PER_HOUR ? `At most ${MARKS_PER_HOUR} charges can be marked in an hour. Please try again later.` : null;

/** What is written to the security event log. Amounts and counts, no name of a person. */
export const chargeRunDetail = (month: Month, created: number, existing: number, noRent: number): string =>
  `Rent charges for ${month}: ${created} created, ${existing} already there, ${noRent} without a rent for the room type.`;
export const markDetail = (action: MarkInput["action"], month: Month, amountCents: number): string =>
  `Rent charge for ${month} (${amountCents} cents) marked as ${action === "paid" ? "paid" : "not paid"}.`;

/* ------------------------------------------------------------------ */
/* What the pages get                                                  */
/* ------------------------------------------------------------------ */

/** One charge as the administrator's page shows it. The student is a name; the ID is that of the charge. */
export type ChargeLine = { id: string; studentName: string; place: string; roomType: string; amountCents: number; dueDate: Day; paidAt: string | null; state: ChargeState; daysOverdue: number };
export type PaymentsBoard = {
  month: Month;
  months: Month[];
  today: Day;
  dueDate: Day;
  totals: Totals;
  charges: ChargeLine[];
  /** Students who have a room in the month and no charge yet. */
  withoutCharge: number;
  /** Of those, the students whose room type has no rent in the settings file: no charge can be created for them. */
  withoutRent: number;
  rents: { roomType: string; cents: number | null }[];
};
/** One of the student's own charges. No ID: a student changes nothing about a charge. */
export type MyCharge = { month: Month; amountCents: number; dueDate: Day; paidAt: string | null; state: ChargeState; daysOverdue: number };
export type MyRent = { today: Day; charges: MyCharge[] };
