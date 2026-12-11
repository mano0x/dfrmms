/**
 * Events for students (Group G of the owner's order of 2026-12-07, item 28).
 * Pure (no Appwrite, no Next.js, no React) so every rule can be unit tested.
 * Module document: docs/dorm-events.md.
 *
 * The simple version: a student proposes an event in their own dormitory
 * (what, where in the building, the day, from, until, how many places). The
 * warden of that dormitory or an administrator publishes it or refuses it
 * with a reason; staff can also make an event that is published at once.
 * The students of that dormitory see the published events that have not
 * ended, take a place and give it back. A published event can be cancelled
 * with a reason; everybody with a place is told. On the day before, the
 * daily job reminds everybody with a place.
 *
 * Nothing is deleted: "refused" and "cancelled" are states of an event, and
 * a place that is given back keeps its row with the time it was given back.
 * The word "events" alone means the security event log in this code base
 * (lib/events.ts), so this module says "dormitory events".
 */
import { z } from "zod";
import type { Actor } from "./access";
import { isDay, today, type Day } from "./accommodation";
import { isTime, plusDays } from "./guests";
import { clockParts, clockToUtc } from "./visit-time";

export const EVENT_STATUSES = ["proposed", "published", "refused", "cancelled"] as const;
export type EventStatus = (typeof EVENT_STATUSES)[number];

export const EVENT_TITLE_MIN = 3;
export const EVENT_TITLE_MAX = 80;
export const EVENT_TEXT_MIN = 10;
export const EVENT_TEXT_MAX = 1000;
export const EVENT_PLACE_MIN = 2;
export const EVENT_PLACE_MAX = 80;
export const EVENT_CAPACITY_MAX = 500;
export const EVENT_REASON_MIN = 3;
export const EVENT_REASON_MAX = 200;
/** How far ahead an event can be planned. */
export const EVENT_DAYS_AHEAD = 90;
/** How many events one student can propose in any 24 hours. */
export const EVENT_PROPOSALS_PER_DAY = 3;
export const EVENT_PROPOSAL_WINDOW_MS = 24 * 60 * 60 * 1000;
/** How many events, answers and cancellations one member of staff can make in any 60 minutes. */
export const EVENT_STAFF_CHANGES_PER_HOUR = 60;
export const EVENT_STAFF_WINDOW_MS = 60 * 60 * 1000;
/** How many events that are over, or own proposals, the pages show. */
export const EVENT_PAST_SHOWN = 20;

const reason = z.string({ message: "Write the reason." }).trim()
  .min(EVENT_REASON_MIN, `The reason must be at least ${EVENT_REASON_MIN} characters.`)
  .max(EVENT_REASON_MAX, `The reason must be at most ${EVENT_REASON_MAX} characters.`);

const eventFields = {
  title: z.string({ message: "Write the name of the event." }).trim()
    .min(EVENT_TITLE_MIN, `The name must be at least ${EVENT_TITLE_MIN} characters.`)
    .max(EVENT_TITLE_MAX, `The name must be at most ${EVENT_TITLE_MAX} characters.`),
  description: z.string({ message: "Say what happens at the event." }).trim()
    .min(EVENT_TEXT_MIN, `The description must be at least ${EVENT_TEXT_MIN} characters.`)
    .max(EVENT_TEXT_MAX, `The description must be at most ${EVENT_TEXT_MAX} characters.`),
  place: z.string({ message: "Say where in the building it takes place." }).trim()
    .min(EVENT_PLACE_MIN, `The place must be at least ${EVENT_PLACE_MIN} characters.`)
    .max(EVENT_PLACE_MAX, `The place must be at most ${EVENT_PLACE_MAX} characters.`),
  date: z.string({ message: "Choose the day of the event." }).refine(isDay, "Choose the day of the event."),
  from: z.string({ message: "Choose the time the event starts." }).refine(isTime, "Choose the time the event starts."),
  until: z.string({ message: "Choose the time the event ends." }).refine(isTime, "Choose the time the event ends."),
  // Empty (null): no limit on places.
  capacity: z.number({ message: "The number of places must be a whole number." }).int("The number of places must be a whole number.")
    .min(1, "An event has at least 1 place, or no limit.").max(EVENT_CAPACITY_MAX, `An event has at most ${EVENT_CAPACITY_MAX} places.`).nullable(),
};

/** A student's proposal. The dormitory is the student's own, from the server's records. */
export const eventProposalSchema = z.object(eventFields).strict();
export type EventProposal = z.infer<typeof eventProposalSchema>;

/** An event made by staff, published at once. An administrator names the dormitory; a warden's is their own (the field is then ignored). */
export const staffEventSchema = z.object({ ...eventFields, dormitoryId: z.string().trim().max(36).optional() }).strict();
export type StaffEventInput = z.infer<typeof staffEventSchema>;

/** What can be done with one event. The server decides from the caller's role which of these the caller may use. */
export const eventActionSchema = z.discriminatedUnion("action", [
  z.object({ action: z.literal("take") }),
  z.object({ action: z.literal("give-back") }),
  z.object({ action: z.literal("withdraw") }),
  z.object({ action: z.literal("publish") }),
  z.object({ action: z.literal("refuse"), reason }),
  z.object({ action: z.literal("cancel"), reason }),
], { message: "Unknown action." });
export type EventAction = z.infer<typeof eventActionSchema>;
export const STUDENT_EVENT_ACTIONS = ["take", "give-back", "withdraw"] as const;
export const STAFF_EVENT_ACTIONS = ["publish", "refuse", "cancel"] as const;

/** Only a student proposes an event, takes a place and gives it back. */
export const canProposeEvent = (actor: Actor): boolean => actor.role === "student";
/** Staff who run events: an administrator, and a warden who has a dormitory. */
export const canRunEvents = (actor: Actor): boolean => actor.role === "admin" || (actor.role === "warden" && !!actor.dormitoryId);
/** Does this member of staff run the events of this dormitory? An administrator runs all of them, a warden only their own. */
export const runsDormitory = (actor: Actor, dormitoryId: string): boolean => actor.role === "admin" || (actor.role === "warden" && !!actor.dormitoryId && actor.dormitoryId === dormitoryId);
/** May this caller use this action at all? Whether it fits the event is checked after it. */
export const mayUseEventAction = (actor: Actor, action: EventAction["action"]): boolean =>
  canProposeEvent(actor) ? (STUDENT_EVENT_ACTIONS as readonly string[]).includes(action) : canRunEvents(actor) && (STAFF_EVENT_ACTIONS as readonly string[]).includes(action);

/** The two moments of an event, from the day and the times on the dormitory's clock, or the problem in words. */
export function eventMoments(input: { date: Day; from: string; until: string }, now: Date = new Date()): { startsAt: Date; endsAt: Date } | { problem: string } {
  const on = today(now);
  if (input.date < on) return { problem: "The day of the event cannot be in the past." };
  if (input.date > plusDays(on, EVENT_DAYS_AHEAD)) return { problem: `An event can be planned at most ${EVENT_DAYS_AHEAD} days ahead.` };
  if (input.until <= input.from) return { problem: "The event must end after it starts, on the same day." };
  const startsAt = clockToUtc(input.date, input.from);
  const endsAt = clockToUtc(input.date, input.until);
  if (!startsAt || !endsAt) return { problem: "This time does not exist on that day. Choose another time." };
  if (startsAt.getTime() <= now.getTime()) return { problem: "This time has already passed. Choose a later time." };
  return { startsAt, endsAt };
}

export const proposalLimitProblem = (proposedInLastDay: number): string | null =>
  proposedInLastDay >= EVENT_PROPOSALS_PER_DAY ? `At most ${EVENT_PROPOSALS_PER_DAY} events can be proposed in 24 hours. Please try again later.` : null;
export const staffLimitProblem = (changesInLastHour: number): string | null =>
  changesInLastHour >= EVENT_STAFF_CHANGES_PER_HOUR ? `At most ${EVENT_STAFF_CHANGES_PER_HOUR} events and answers can be made in an hour. Please try again later.` : null;

/** What the rules need to know of an event. */
export type EventFacts = { status: EventStatus; startsAt: string; endsAt: string; capacity: number | null };

export const hasEnded = (event: Pick<EventFacts, "endsAt">, now: Date = new Date()): boolean => new Date(event.endsAt).getTime() <= now.getTime();
export const hasStarted = (event: Pick<EventFacts, "startsAt">, now: Date = new Date()): boolean => new Date(event.startsAt).getTime() <= now.getTime();
/** True when every place is taken. An event without a limit is never full. */
export const isFull = (event: Pick<EventFacts, "capacity">, taken: number): boolean => event.capacity !== null && taken >= event.capacity;

/** Why a student cannot take a place now, or null. Places are taken until the event starts. */
export function takeProblem(event: EventFacts, taken: number, hasPlace: boolean, now: Date = new Date()): string | null {
  if (event.status !== "published") return "This event is not open for places.";
  if (hasStarted(event, now)) return "This event has already started.";
  if (hasPlace) return "You already have a place at this event.";
  if (isFull(event, taken)) return "There are no free places left at this event.";
  return null;
}

/** Why a student cannot give their place back now, or null. */
export function giveBackProblem(event: EventFacts, hasPlace: boolean, now: Date = new Date()): string | null {
  if (!hasPlace) return "You have no place at this event.";
  if (event.status === "published" && hasStarted(event, now)) return "This event has already started.";
  return null;
}

/** Why the student who proposed an event cannot withdraw it now, or null. Only a proposal that waits for an answer can be withdrawn. */
export const withdrawProblem = (event: EventFacts): string | null => (event.status === "proposed" ? null : "Only a proposal that waits for an answer can be withdrawn.");

/** Why staff cannot do this with the event now, or null. */
export function staffProblem(event: EventFacts, action: (typeof STAFF_EVENT_ACTIONS)[number], now: Date = new Date()): string | null {
  if (action === "publish" || action === "refuse") {
    if (event.status !== "proposed") return "This event does not wait for an answer.";
    if (action === "publish" && hasStarted(event, now)) return "The time of this event has passed. It cannot be published.";
    return null;
  }
  if (event.status !== "published") return "Only a published event can be cancelled.";
  if (hasEnded(event, now)) return "This event is over.";
  return null;
}

/** The moments between which an event starts that is reminded about today: the whole of tomorrow on the dormitory's clock. */
export function reminderWindow(now: Date = new Date()): { from: string; until: string } {
  const tomorrow = plusDays(clockParts(now).date, 1);
  const from = clockToUtc(tomorrow, "00:00") ?? new Date(`${tomorrow}T00:00:00.000Z`);
  const until = clockToUtc(plusDays(tomorrow, 1), "00:00") ?? new Date(`${plusDays(tomorrow, 1)}T00:00:00.000Z`);
  return { from: from.toISOString(), until: until.toISOString() };
}

/** True when the daily job should remind about this event now: published, not reminded yet, and starting tomorrow. */
export function reminderDue(event: EventFacts & { remindedAt: string | null }, now: Date = new Date()): boolean {
  if (event.status !== "published" || event.remindedAt) return false;
  const window = reminderWindow(now);
  return event.startsAt >= window.from && event.startsAt < window.until;
}

/** The day and the times of an event on the dormitory's clock, for a page or a notification. */
export const eventClock = (event: Pick<EventFacts, "startsAt" | "endsAt">): { date: Day; from: string; until: string } => {
  const start = clockParts(new Date(event.startsAt));
  return { date: start.date, from: start.time, until: clockParts(new Date(event.endsAt)).time };
};

/** What the security event log says. Never the text of a reason: the log is not the place for it. */
export const proposedDetail = (date: Day): string => `Event proposed for ${date}.`;
export const createdDetail = (date: Day): string => `Event made and published for ${date}.`;
/** The line for an event of an approved event organiser: it is published without a review (decision D7). */
export const organiserDetail = (date: Day): string => `Event proposed for ${date} and published at once: the student is an event organiser.`;
export const decidedEventDetail = (action: "publish" | "refuse" | "cancel" | "withdraw", date: Day): string =>
  action === "publish" ? `Event of ${date} published.` : action === "refuse" ? `Event of ${date} refused, with a reason.` : action === "cancel" ? `Event of ${date} cancelled, with a reason.` : `Proposal of the event of ${date} withdrawn by the student.`;

/** A published event as a student of the dormitory sees it: no ID of any account and no names of the others who come. */
export type StudentEvent = {
  id: string; title: string; description: string; place: string; startsAt: string; endsAt: string; capacity: number | null; taken: number;
  mine: boolean; canTake: boolean; canGiveBack: boolean;
};
/** A student's own proposal and its answer. */
export type MyProposal = { id: string; title: string; startsAt: string; endsAt: string; status: EventStatus; reason: string | null; canWithdraw: boolean };
export type StudentEvents = { hasRoom: boolean; dormitory: string; events: StudentEvent[]; proposals: MyProposal[] };

/** An event as staff see it: the dormitory and the name of the person who proposed it, never an ID of an account. */
export type StaffEvent = {
  id: string; dormitory: string; title: string; description: string; place: string; startsAt: string; endsAt: string; capacity: number | null; taken: number;
  status: EventStatus; reason: string | null; proposedBy: string | null; proposedByRole: string; createdAt: string;
};
export type StaffEvents = { dormitories: { id: string; name: string }[]; events: StaffEvent[] };

type Grouped<T> = { waiting: T[]; coming: T[]; past: T[] };

/** The staff page in groups: proposals that wait for an answer, published events that have not ended, and the rest, the newest first. */
export function groupForStaff<T extends EventFacts & { createdAt: string }>(events: readonly T[], now: Date = new Date()): Grouped<T> {
  const byStart = (a: T, b: T) => a.startsAt.localeCompare(b.startsAt) || a.createdAt.localeCompare(b.createdAt);
  const waiting = events.filter((e) => e.status === "proposed" && !hasEnded(e, now)).sort(byStart);
  const coming = events.filter((e) => e.status === "published" && !hasEnded(e, now)).sort(byStart);
  const shown = new Set([...waiting, ...coming]);
  const past = events.filter((e) => !shown.has(e)).sort((a, b) => b.startsAt.localeCompare(a.startsAt)).slice(0, EVENT_PAST_SHOWN);
  return { waiting, coming, past };
}
