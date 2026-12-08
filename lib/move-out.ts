/**
 * Moving out (Group C of the owner's order of 2026-12-07, item 9). Pure
 * (no Appwrite, no Next.js, no React) so every rule can be unit tested.
 * Module document: docs/move-out.md.
 *
 * The simple version: a student who has a room presses "I am moving out"
 * and gives the day. Every administrator sees the request and confirms it
 * or refuses it with a reason. On confirmation the stay ends, the bed is
 * free and the account is suspended, all at once: so a request can be
 * confirmed only from the day of moving out on, never before it.
 *
 * One request waits at a time. Nothing is edited and nothing is deleted:
 * after a refusal the student can send a new request.
 */
import { z } from "zod";
import type { Actor } from "./access";
import { isDay, today, type Day } from "./accommodation";

export const MOVE_OUT_STATUSES = ["waiting", "confirmed", "refused"] as const;
export type MoveOutStatus = (typeof MOVE_OUT_STATUSES)[number];

/** How far ahead the day of moving out can be. */
export const MOVE_OUT_MAX_DAYS_AHEAD = 365;
/** How many requests one student can send in any 24 hours. */
export const MOVE_OUT_REQUESTS_PER_DAY = 3;
export const MOVE_OUT_WINDOW_MS = 24 * 60 * 60 * 1000;
/** How many requests one administrator can decide in any 60 minutes. */
export const MOVE_OUT_DECISIONS_PER_HOUR = 60;
export const MOVE_OUT_DECISION_WINDOW_MS = 60 * 60 * 1000;
export const MOVE_OUT_REASON_MIN = 3;
export const MOVE_OUT_REASON_MAX = 200;
/** How many decided requests the office's page shows under the waiting ones. */
export const MOVE_OUT_DECIDED_SHOWN = 20;

/** A new request. Only the day is taken from the form; who asks and which stay it is come from the server's records. */
export const moveOutInputSchema = z.object({
  date: z.string({ message: "Choose the day you move out." }).refine(isDay, "Choose the day you move out."),
});

/** The office's decision. */
export const moveOutDecisionSchema = z.discriminatedUnion("action", [
  z.object({ action: z.literal("confirm") }),
  z.object({
    action: z.literal("refuse"),
    reason: z.string({ message: "Write the reason." }).trim()
      .min(MOVE_OUT_REASON_MIN, `The reason must be at least ${MOVE_OUT_REASON_MIN} characters.`)
      .max(MOVE_OUT_REASON_MAX, `The reason must be at most ${MOVE_OUT_REASON_MAX} characters.`),
  }),
], { message: "Unknown action." });
export type MoveOutDecision = z.infer<typeof moveOutDecisionSchema>;

/** Only a student asks to move out and reads their own request. */
export const canAskToMoveOut = (actor: Actor): boolean => actor.role === "student";
/** Only an administrator reads all requests and decides them. */
export const canDecideMoveOut = (actor: Actor): boolean => actor.role === "admin";

const plusDays = (day: Day, days: number): Day => {
  const date = new Date(`${day}T00:00:00.000Z`);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
};

/** Why this day cannot be the day of moving out of this stay, or null. */
export function moveOutDateProblem(date: Day, stay: { startDate: Day; endDate: Day | null }, on: Day = today()): string | null {
  if (date < on) return "The day of moving out cannot be in the past.";
  if (date < stay.startDate) return "The day of moving out cannot be before the first day of your stay.";
  if (stay.endDate !== null && date > stay.endDate) return `Your stay already ends on ${stay.endDate}. Choose that day or an earlier one.`;
  if (date > plusDays(on, MOVE_OUT_MAX_DAYS_AHEAD)) return `The day of moving out can be at most ${MOVE_OUT_MAX_DAYS_AHEAD} days ahead.`;
  return null;
}

/** Why this student cannot send a request now, or null: they need a room, and only one request waits at a time. */
export function askProblem(facts: { hasStay: boolean; waiting: boolean }): string | null {
  if (!facts.hasStay) return "You have no room at the moment, so there is nothing to move out of.";
  if (facts.waiting) return "You already have a request that waits for an answer.";
  return null;
}

export const askLimitProblem = (sentInLastDay: number): string | null =>
  sentInLastDay >= MOVE_OUT_REQUESTS_PER_DAY ? `At most ${MOVE_OUT_REQUESTS_PER_DAY} requests to move out can be sent in 24 hours. Please try again later.` : null;
export const decisionLimitProblem = (decidedInLastHour: number): string | null =>
  decidedInLastHour >= MOVE_OUT_DECISIONS_PER_HOUR ? `At most ${MOVE_OUT_DECISIONS_PER_HOUR} requests to move out can be decided in an hour. Please try again later.` : null;

/**
 * Why this request cannot be decided this way now, or null. A request is
 * decided once. It can be refused at any time; it can be confirmed only
 * from the day of moving out on, because confirming ends the stay, frees
 * the bed and suspends the account at once.
 */
export function decisionProblem(request: { status: string; moveOutDate: Day }, action: "confirm" | "refuse", on: Day = today()): string | null {
  if (request.status !== "waiting") return "This request already has an answer.";
  if (action === "confirm" && on < request.moveOutDate) return `This can be confirmed from ${request.moveOutDate} on. Confirming ends the stay and suspends the account at once.`;
  return null;
}

/** True when the office can confirm the request today. */
export const canConfirmOn = (request: { status: string; moveOutDate: Day }, on: Day = today()): boolean => decisionProblem(request, "confirm", on) === null;

/**
 * The last day of the stay after a confirmation: the day of moving out,
 * or the day the stay already ended on when that is earlier. A stay is
 * never made longer here. It is also never ended before its first day:
 * that matters when the office moved the student to another room after
 * the day the student gave.
 */
export function lastDayAfter(moveOutDate: Day, stayEndDate: Day | null, stayStartDate?: Day): Day {
  const day = stayEndDate !== null && stayEndDate < moveOutDate ? stayEndDate : moveOutDate;
  return stayStartDate !== undefined && day < stayStartDate ? stayStartDate : day;
}

/** What the security event log says. Never the reason of a refusal: the log is not the place for what a person wrote. */
export const askedDetail = (date: Day): string => `Request to move out on ${date} sent.`;
export const decidedDetail = (action: "confirm" | "refuse", date: Day): string =>
  action === "confirm" ? `Request to move out on ${date} confirmed: the stay ended and the account was suspended.` : `Request to move out on ${date} refused, with a reason.`;
/** The reason written on the suspended account. */
export const suspensionReason = (date: Day): string => `Moved out on ${date} (request confirmed by the office).`;

/**
 * The order of the office's list: the requests that wait first, the
 * earliest day of moving out on top; then the decided ones, the newest
 * decision first.
 */
export function sortForOffice<T extends { status: string; moveOutDate: Day; createdAt: string; decidedAt: string | null }>(requests: readonly T[]): T[] {
  return [...requests].sort((a, b) => {
    const waitA = a.status === "waiting", waitB = b.status === "waiting";
    if (waitA !== waitB) return waitA ? -1 : 1;
    if (waitA) return a.moveOutDate.localeCompare(b.moveOutDate) || a.createdAt.localeCompare(b.createdAt);
    return (b.decidedAt ?? "").localeCompare(a.decidedAt ?? "");
  });
}

/** A request as the student who sent it sees it: no ID of any account, and not which administrator decided. */
export type MyMoveOut = { id: string; moveOutDate: Day; place: string; status: MoveOutStatus; createdAt: string; decidedAt: string | null; reason: string | null };
/** A request as the office sees it: with the student's present name, and who decided. */
export type OfficeMoveOut = MyMoveOut & { studentName: string | null; decidedByName: string | null; canConfirm: boolean };

/** What the student's page gets: whether they have a room to move out of, until when the stay runs, and their newest request. */
export type MyMoveOutState = { hasStay: boolean; place: string; stayEnds: Day | null; latest: MyMoveOut | null };
export type MoveOutBoard = { requests: OfficeMoveOut[]; waiting: number };
/** The answer to a decision: `suspended` is false when the stay ended but the account could not be suspended. */
export type MoveOutDecided = { status: MoveOutStatus; suspended: boolean };

/** A calendar day in words with its year, "10 December 2026", in the way of the given language. */
export const moveOutDayLabel = (day: Day, dateLocale = "en-GB"): string =>
  isDay(day) ? new Intl.DateTimeFormat(dateLocale, { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" }).format(new Date(`${day}T12:00:00.000Z`)) : "";
