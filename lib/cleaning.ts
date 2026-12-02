/**
 * Cleaning of the shared areas (fast mode, section 7; the owner's prototype
 * "parked-phase8-cleaning"). Pure (no Appwrite, no Next.js, no React) so
 * every rule can be unit tested. Module document: docs/cleaning.md.
 *
 * The simple version: areas, a weekly schedule, today's rounds. An area is
 * a shared place of one dormitory (a kitchen, the bathrooms of a floor)
 * with the days of the week it is cleaned, a planned time and a cleaner.
 * A round is one area on one day. The cleaner marks it done, or "could not
 * clean" with a reason, which creates a fault report for that area.
 *
 * A round is stored only when it is marked. Whether an unmarked round is
 * "due" or "late" follows from the schedule and the clock.
 */
import { z } from "zod";
import type { Actor } from "./access";
import { CATEGORY_VALUES } from "./maintenance";
import { message, type Messages } from "./messages/en";
import { NOTICE_AREA_VALUES } from "./neighbour";
import { valueWord } from "./queue-words";
import { SETTINGS } from "./settings";
import { clockParts, clockToUtc } from "./visit-time";

const MINUTE_MS = 60_000;

/** The kinds of area that are cleaned: the shared areas a fault report can name, so a round that could not be cleaned becomes a report about the same place. */
export const CLEANING_KINDS = NOTICE_AREA_VALUES;
export type CleaningKind = (typeof CLEANING_KINDS)[number];

/** The days of the week, Monday first: 1 to 7. */
export const WEEKDAYS = [1, 2, 3, 4, 5, 6, 7] as const;
export type Weekday = (typeof WEEKDAYS)[number];

export const AREA_LABEL_MAX = 60;
export const CLEANING_REASON_MIN = 5;
export const CLEANING_REASON_MAX = 300;
export const REMOVE_REASON_MIN = 3;
export const REMOVE_REASON_MAX = 200;
/** A round is late when it is not marked this many minutes after its planned time. */
export const LATE_MINUTES = SETTINGS.cleaningLateMinutes;
/** How often one administrator can add, change or remove areas in any 60 minutes. */
export const AREA_CHANGES_PER_HOUR = SETTINGS.cleaningAreaChangesPerHour;
/** How many rounds one cleaner can mark in any 60 minutes. */
export const MARKS_PER_HOUR = SETTINGS.cleaningMarksPerHour;
export const CLEANING_WINDOW_MS = 60 * 60 * 1000;

const id = z.string().regex(/^[A-Za-z0-9._-]{1,36}$/, "Choose from the list.");
const days = z
  .array(z.number().int().min(1).max(7), { message: "Choose at least one day." })
  .min(1, "Choose at least one day.")
  .max(7, "Choose each day once.")
  .refine((list) => new Set(list).size === list.length, "Choose each day once.")
  .transform((list) => [...list].sort((a, b) => a - b) as Weekday[]);
const plannedTime = z.string({ message: "Choose a time." }).regex(/^([01]\d|2[0-3]):[0-5]\d$/, "Choose a time.");
const label = z.string().trim().max(AREA_LABEL_MAX, `The name must be at most ${AREA_LABEL_MAX} characters.`).optional().transform((value) => value || "");
/** The cleaner of the area, or nobody yet (null, also an empty text). */
const cleanerId = z.union([z.null(), z.literal(""), id]).optional().transform((value) => value || null);

/** What a new area needs. The server checks that the dormitory and the cleaner exist. */
export const areaInputSchema = z.object({
  dormitoryId: id,
  kind: z.enum(CLEANING_KINDS, { message: "Choose a kind of area." }),
  label,
  days,
  plannedTime,
  cleanerId,
});
export type AreaInput = z.infer<typeof areaInputSchema>;

/** What can be changed on an area afterwards: its name, its days, its time and its cleaner. The dormitory and the kind stay. */
export const scheduleInputSchema = z.object({ label, days, plannedTime, cleanerId });
export type ScheduleInput = z.infer<typeof scheduleInputSchema>;

export const removeAreaSchema = z.object({
  reason: z.string({ message: "Say why the area is removed." }).trim().min(REMOVE_REASON_MIN, `Give a reason of at least ${REMOVE_REASON_MIN} characters.`).max(REMOVE_REASON_MAX, `The reason must be at most ${REMOVE_REASON_MAX} characters.`),
});

/** What the cleaner sends for a round: done, or "could not clean" with what is wrong and why. */
export const markInputSchema = z.discriminatedUnion("outcome", [
  z.object({ outcome: z.literal("done") }),
  z.object({
    outcome: z.literal("could-not"),
    category: z.enum(CATEGORY_VALUES, { message: "Choose what is wrong." }),
    reason: z.string({ message: "Say why the area could not be cleaned." }).trim().min(CLEANING_REASON_MIN, `Write at least ${CLEANING_REASON_MIN} characters.`).max(CLEANING_REASON_MAX, `Write at most ${CLEANING_REASON_MAX} characters.`),
  }),
], { message: "Choose \"done\" or \"could not clean\"." });
export type MarkInput = z.infer<typeof markInputSchema>;

/** Only an administrator sets up areas and the schedule, and sees all rounds. */
export const canManageCleaning = (actor: Actor): boolean => actor.role === "admin";
/** Only a cleaner marks rounds, and only their own. */
export const canDoRounds = (actor: Actor): boolean => actor.role === "cleaner";

export const areaLimitProblem = (changesInLastHour: number): string | null =>
  changesInLastHour >= AREA_CHANGES_PER_HOUR ? `At most ${AREA_CHANGES_PER_HOUR} changes to the cleaning areas can be made in an hour. Please try again later.` : null;
export const markLimitProblem = (marksInLastHour: number): string | null =>
  marksInLastHour >= MARKS_PER_HOUR ? `At most ${MARKS_PER_HOUR} rounds can be marked in an hour. Please try again later.` : null;

/* ------------------------------------------------------------------ */
/* Days                                                                */
/* ------------------------------------------------------------------ */

/** The days as they are stored: the digits 1 (Monday) to 7 (Sunday), in order. "135" is Monday, Wednesday, Friday. */
export const daysToText = (list: readonly number[]): string => [...new Set(list)].filter((day) => day >= 1 && day <= 7).sort((a, b) => a - b).join("");
/** The stored days as a list. Anything that is not a digit from 1 to 7 is dropped. */
export const daysFromText = (stored: string | null | undefined): Weekday[] => daysToText([...(stored ?? "")].map(Number).filter((day) => Number.isInteger(day))).split("").map(Number) as Weekday[];

/** The day of the week of a calendar day ("2026-12-02"): 1 for Monday to 7 for Sunday. */
export function weekdayOf(day: string): Weekday {
  const weekday = new Date(`${day}T00:00:00.000Z`).getUTCDay();
  return (weekday === 0 ? 7 : weekday) as Weekday;
}

/** Today as a calendar day on the dormitory's clock. */
export const todayOf = (now: Date = new Date()): string => clockParts(now).date;

/** The days of an area in words: "Every day", or "Mon, Wed, Sat". */
export function daysLabel(list: readonly number[], messages: Messages): string {
  const sorted = daysFromText(daysToText(list));
  if (sorted.length === 7) return message("cleaning.days.every", {}, messages);
  return sorted.map((day) => message(`cleaning.day.${day}`, {}, messages)).join(", ");
}

/* ------------------------------------------------------------------ */
/* Areas and rounds                                                    */
/* ------------------------------------------------------------------ */

/** The parts of a stored area the rules need. */
export type AreaFacts = { id: string; dormitoryId: string; kind: string; label: string; days: readonly number[]; plannedTime: string; cleanerId: string | null; removedAt?: string | null };
/** A stored mark of one round. */
export type RoundMark = { areaId: string; day: string; outcome: "done" | "could-not"; note: string | null; markedAt: string };

export type RoundState = "due" | "late" | "done" | "could-not";

/** The name of an area as people read it: "Kitchen", or "Bathroom, floor 2". */
export const areaName = (area: Pick<AreaFacts, "kind" | "label">, messages: Messages): string => {
  const kind = valueWord(messages, "area", area.kind);
  return area.label ? `${kind}, ${area.label}` : kind;
};

/** True when the area is cleaned on this calendar day: it is not removed and the day of the week is one of its days. */
export const isPlannedOn = (area: Pick<AreaFacts, "days" | "removedAt">, day: string): boolean => !area.removedAt && area.days.includes(weekdayOf(day));

/** The moment a round is planned for, or null for a time the clock never shows on that day. */
export const plannedMoment = (day: string, time: string): Date | null => clockToUtc(day, time);

/** Where a round stands: marked done or "could not clean", or still due, or late once an hour has passed since its planned time. */
export function roundState(area: Pick<AreaFacts, "plannedTime">, mark: Pick<RoundMark, "outcome"> | null | undefined, day: string, now: Date = new Date()): RoundState {
  if (mark) return mark.outcome;
  const planned = plannedMoment(day, area.plannedTime);
  return planned && now.getTime() > planned.getTime() + LATE_MINUTES * MINUTE_MS ? "late" : "due";
}

export type Round<A extends AreaFacts = AreaFacts> = { area: A; day: string; state: RoundState; markedAt: string | null; note: string | null };

/** The rounds of one day: every area that is cleaned on it, with its state, in the order of the planned times. */
export function roundsOf<A extends AreaFacts>(areas: readonly A[], marks: readonly RoundMark[], day: string, now: Date = new Date()): Round<A>[] {
  const marked = new Map(marks.filter((mark) => mark.day === day).map((mark) => [mark.areaId, mark]));
  return areas
    .filter((area) => isPlannedOn(area, day))
    .map((area) => {
      const mark = marked.get(area.id) ?? null;
      return { area, day, state: roundState(area, mark, day, now), markedAt: mark?.markedAt ?? null, note: mark?.note ?? null };
    })
    .sort((a, b) => a.area.plannedTime.localeCompare(b.area.plannedTime) || a.area.id.localeCompare(b.area.id));
}

export type RoundCounts = { cleaned: number; due: number; late: number; couldNot: number };

/** The four numbers at the top of the page. */
export const countsOf = (rounds: readonly { state: RoundState }[]): RoundCounts => ({
  cleaned: rounds.filter((round) => round.state === "done").length,
  due: rounds.filter((round) => round.state === "due").length,
  late: rounds.filter((round) => round.state === "late").length,
  couldNot: rounds.filter((round) => round.state === "could-not").length,
});

/**
 * Why this person cannot mark this round, or null. Only the cleaner of the
 * area marks it, only on a day it is planned for, and only once.
 */
export function markProblem(actor: Actor, area: Pick<AreaFacts, "cleanerId" | "days" | "removedAt">, alreadyMarked: boolean, day: string): string | null {
  if (!canDoRounds(actor)) return "Only a cleaner can mark a round.";
  if (area.removedAt || area.cleanerId !== actor.id) return "This area is not one of yours.";
  if (!isPlannedOn(area, day)) return "This area is not planned for today.";
  if (alreadyMarked) return "This round is already marked.";
  return null;
}

/** The ID of the stored mark of a round: one area on one day can have only one. Letters, digits and a dash; at most 36 characters. */
export const roundRowId = (areaId: string, day: string): string => `${areaId}-${day.replace(/-/g, "")}`.slice(0, 36);

/** The title of the fault report that "could not clean" creates. In English: it is stored, and staff of both languages read it. */
export const couldNotTitle = (area: Pick<AreaFacts, "kind" | "label">, messages: Messages): string => `Could not clean: ${areaName(area, messages)}`.slice(0, 120);

/** What is written to the history of an area change in the security event log. No name of a person. */
export const areaEventDetail = (what: "added" | "changed" | "removed", area: Pick<AreaFacts, "kind" | "label">, messages: Messages): string => `Cleaning area ${what}: ${areaName(area, messages)}.`;

/* ------------------------------------------------------------------ */
/* What the pages get                                                  */
/* ------------------------------------------------------------------ */

/** One round of today as the administrator's page shows it. The cleaner is a name; no account ID of a cleaner is in a round. */
export type RoundLine = {
  areaId: string; dormitory: string; kind: string; label: string; plannedTime: string; cleanerName: string | null;
  state: RoundState; markedAt: string | null; note: string | null;
  /** The fault report that "could not clean" created, for the administrator. Null otherwise. */
  reportId: string | null;
};
/** One area of the weekly schedule. The administrator chooses its cleaner, so the cleaner's ID is sent with it. */
export type AreaLine = { id: string; dormitoryId: string; dormitory: string; kind: string; label: string; days: Weekday[]; plannedTime: string; cleanerId: string | null; cleanerName: string | null };
export type CleaningBoard = {
  day: string;
  counts: RoundCounts;
  rounds: RoundLine[];
  areas: AreaLine[];
  cleaners: { id: string; name: string }[];
  dormitories: { id: string; name: string }[];
  lateMinutes: number;
};
/** One of the cleaner's own rounds of today. */
export type MyRound = { areaId: string; dormitory: string; kind: string; label: string; plannedTime: string; state: RoundState; markedAt: string | null; note: string | null };
export type MyRounds = { day: string; rounds: MyRound[] };
