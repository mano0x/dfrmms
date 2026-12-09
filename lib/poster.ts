/**
 * The poster and the monthly summary to print (Group E of the owner's order
 * of 2026-12-07, item 22; requirements FR-UX-19 and FR-UX-15). Pure (no
 * Appwrite, no Next.js, no React) so every rule can be unit tested. Module
 * document: docs/poster.md.
 *
 * The poster is one page for A4: the address of the system in big letters,
 * three steps to report a fault in English and in Lithuanian, and the
 * emergency numbers. It has no QR code (the owner's order: "DO NOT BUILD
 * QR codes").
 *
 * The monthly summary is the Statistics of one month of the calendar on a
 * page that prints well. It names no student and no technician.
 */
import type { MessageKey } from "./messages/en";
import { clockParts } from "./visit-time";

/** The three steps of the poster, in the order they are done. */
export const POSTER_STEPS: readonly MessageKey[] = ["poster.step.one", "poster.step.two", "poster.step.three"];

/**
 * The address of the site as it is printed on the poster: the name of the
 * host the visitor asked for, and nothing else. Anything that is not a
 * plain host name (letters, digits, dots, dashes, and a port) gives an
 * empty address, and the poster then prints none.
 */
export function siteAddress(host: string | null | undefined): string {
  const value = (host ?? "").trim().toLowerCase();
  return /^[a-z0-9]([a-z0-9.-]{0,98}[a-z0-9])?(:\d{1,5})?$/.test(value) ? value : "";
}

/** How many months the monthly summary offers: this month and the eleven before it. */
export const SUMMARY_MONTHS = 12;

/** One month of the calendar: its name as a value ("2026-11"), and its first and last day. */
export type SummaryMonth = { value: string; from: string; to: string };

const two = (n: number): string => String(n).padStart(2, "0");

/** A month of the calendar by its year and its number (1 to 12; 0 is December of the year before). */
function monthOf(year: number, month: number): SummaryMonth {
  const first = new Date(Date.UTC(year, month - 1, 1));
  const last = new Date(Date.UTC(first.getUTCFullYear(), first.getUTCMonth() + 1, 0));
  const value = `${first.getUTCFullYear()}-${two(first.getUTCMonth() + 1)}`;
  return { value, from: `${value}-01`, to: `${value}-${two(last.getUTCDate())}` };
}

/** The months the summary offers, the newest first: this month on the dormitory's clock and the months before it. */
export function summaryMonths(now: Date = new Date(), count: number = SUMMARY_MONTHS): SummaryMonth[] {
  const [year, month] = clockParts(now).date.split("-").map(Number);
  return Array.from({ length: count }, (_, back) => monthOf(year, month - back));
}

/** The name of a month as people read it: "November 2026", "2026 m. lapkritis". */
export function monthName(value: string, dateLocale: string): string {
  const [year, month] = value.split("-").map(Number);
  return new Intl.DateTimeFormat(dateLocale, { month: "long", year: "numeric", timeZone: "UTC" }).format(new Date(Date.UTC(year, month - 1, 1)));
}
