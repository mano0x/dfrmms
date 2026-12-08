/**
 * Office times (Group C of the owner's order of 2026-12-07, item 7). Pure
 * (no Appwrite, no Next.js, no React) so every rule can be unit tested.
 * Module document: docs/office-times.md.
 *
 * The simple version: for each dormitory an administrator sets, for the
 * seven days of the week, whether somebody is in the office and from when
 * to when, and one note such as "Closed on 24 December". A student sees the
 * times of the dormitory they live in on their first page and in Help.
 *
 * One span of time for a day. An office that closes for lunch says so in
 * the note. Times are those of the dormitory's clock (Europe/Vilnius); they
 * are words for people, and no rule of the system depends on them.
 */
import { z } from "zod";
import type { Actor } from "./access";
import { clockParts } from "./visit-time";

/** The days of the week, Monday first. The names are keys of the texts ("office.day.mon"). */
export const WEEK_DAYS = ["mon", "tue", "wed", "thu", "fri", "sat", "sun"] as const;
export type WeekDay = (typeof WEEK_DAYS)[number];

/** One day: from when to when somebody is in the office ("09:00"), or null when nobody is. */
export type DayTimes = { from: string; to: string } | null;
/** Seven days, Monday first. */
export type WeekTimes = DayTimes[];

export const OFFICE_NOTE_MAX = 300;
/** How often one administrator can save office times in any 60 minutes. */
export const OFFICE_TIMES_CHANGES_PER_HOUR = 30;
export const OFFICE_TIMES_WINDOW_MS = 60 * 60 * 1000;

const CLOCK = /^([01]\d|2[0-3]):[0-5]\d$/;
const clock = z.string({ message: "Enter a time, for example 09:00." }).regex(CLOCK, "Enter a time, for example 09:00.");
const day = z.union([z.null(), z.object({ from: clock, to: clock })], { message: "For each day, say closed or give two times." });

/** Why these seven days cannot be saved, or null. A day that is open must close after it opens. */
export function weekProblem(days: readonly DayTimes[]): string | null {
  if (days.length !== WEEK_DAYS.length) return "Give all seven days of the week.";
  for (const times of days) if (times && times.from >= times.to) return "The closing time must be after the opening time.";
  return null;
}

/** What the administrator sends: the seven days and the note. Which dormitory is named in the address, and checked by the server. */
export const officeTimesInputSchema = z
  .object({
    days: z.array(day, { message: "Give all seven days of the week." }).length(WEEK_DAYS.length, "Give all seven days of the week."),
    note: z.string({ message: "The note must be text." }).trim().max(OFFICE_NOTE_MAX, `The note must be at most ${OFFICE_NOTE_MAX} characters.`).optional().transform((value) => value ?? ""),
  })
  .superRefine((input, context) => {
    const problem = weekProblem(input.days);
    if (problem) context.addIssue({ code: "custom", message: problem, path: ["days"] });
  });
export type OfficeTimesInput = z.infer<typeof officeTimesInputSchema>;

/** Only an administrator sets office times. */
export const canSetOfficeTimes = (actor: Actor): boolean => actor.role === "admin";
/** An administrator reads them to set them; a student reads them to know when to come. */
export const canReadOfficeTimes = (actor: Actor): boolean => actor.role === "admin" || actor.role === "student";

/** The seven days as the one short text the database keeps: "09:00-17:00;09:00-17:00;-;…", a "-" for a closed day. */
export const encodeWeek = (days: readonly DayTimes[]): string => days.map((times) => (times ? `${times.from}-${times.to}` : "-")).join(";");

/** The stored text as seven days, or null when nothing is stored or the text is not what `encodeWeek` writes: the page then says "Not entered yet". */
export function decodeWeek(stored: string | null | undefined): WeekTimes | null {
  if (!stored) return null;
  const parts = stored.split(";");
  if (parts.length !== WEEK_DAYS.length) return null;
  const days: WeekTimes = [];
  for (const part of parts) {
    if (part === "-") {
      days.push(null);
      continue;
    }
    const [from, to, more] = part.split("-");
    if (more !== undefined || !CLOCK.test(from ?? "") || !CLOCK.test(to ?? "")) return null;
    days.push({ from, to });
  }
  return weekProblem(days) ? null : days;
}

/** Which day of the week it is on the dormitory's clock: 0 for Monday to 6 for Sunday. */
export function weekDayIndex(now: Date = new Date()): number {
  const sundayFirst = new Date(`${clockParts(now).date}T12:00:00.000Z`).getUTCDay();
  return (sundayFirst + 6) % 7;
}

/** Today's times on the dormitory's clock, and whether somebody is in the office at this moment. */
export function officeToday(days: readonly DayTimes[], now: Date = new Date()): { day: number; times: DayTimes; openNow: boolean } {
  const index = weekDayIndex(now);
  const times = days[index] ?? null;
  const time = clockParts(now).time;
  return { day: index, times, openNow: !!times && time >= times.from && time < times.to };
}

export const officeTimesLimitProblem = (savedInLastHour: number): string | null =>
  savedInLastHour >= OFFICE_TIMES_CHANGES_PER_HOUR ? `Office times can be saved at most ${OFFICE_TIMES_CHANGES_PER_HOUR} times in an hour. Please try again later.` : null;

/** What the security event log says: the dormitory, on how many days the office is open, and whether a note is set. Never the text of the note. */
export const officeTimesDetail = (dormitoryName: string, days: readonly DayTimes[], note: string): string =>
  `Office times of "${dormitoryName}" set: open on ${days.filter(Boolean).length} of 7 days, ${note ? "with a note" : "no note"}.`;

/** The office times of one dormitory as a student gets them: no account of anybody. `days` is null while nobody has set them. */
export type OfficeTimes = { dormitoryId: string; dormitoryName: string; days: WeekTimes | null; note: string | null; setAt: string | null };
/** The same for the administrator, with the name of the administrator who set them. */
export type OfficeTimesForAdmin = OfficeTimes & { setByName: string | null };
/** What a page gets. `own` is true when the list is the one dormitory the student lives in. */
export type OfficeTimesList<T extends OfficeTimes = OfficeTimes> = { offices: T[]; own: boolean };
