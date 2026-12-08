/**
 * Guests (Group D of the owner's order of 2026-12-07, item 11). Pure (no
 * Appwrite, no Next.js, no React) so every rule can be unit tested.
 * Module document: docs/guests.md.
 *
 * The simple version: a student who has a room registers a guest before
 * the visit: the name, the day, from, until, and whether the guest stays
 * the night. For an overnight stay every roommate agrees first. Then the
 * warden of the dormitory approves or refuses with a reason. On the day
 * the warden checks the guest in and out, and sees who is in the building.
 * Only an approved visit can be checked in, and only on its day: a guest
 * without permission may not enter.
 *
 * Nothing is deleted: "refused" and "cancelled" are states of a visit.
 */
import { z } from "zod";
import type { Actor } from "./access";
import { isDay, today, type Day } from "./accommodation";

export const GUEST_STATUSES = ["waiting-roommate", "waiting-warden", "approved", "refused", "cancelled"] as const;
export type GuestStatus = (typeof GUEST_STATUSES)[number];

export const GUEST_NAME_MIN = 2;
export const GUEST_NAME_MAX = 80;
/** How far ahead a visit can be registered. */
export const GUEST_DAYS_AHEAD = 30;
/** How many guests one student can register in any 24 hours. */
export const GUEST_REGISTRATIONS_PER_DAY = 5;
export const GUEST_WINDOW_MS = 24 * 60 * 60 * 1000;
/** How many answers and marks at the door one warden can give in any 60 minutes. */
export const GUEST_MARKS_PER_HOUR = 120;
export const GUEST_MARK_WINDOW_MS = 60 * 60 * 1000;
export const GUEST_REASON_MIN = 3;
export const GUEST_REASON_MAX = 200;
/** How many visits that are over the pages show. */
export const GUEST_PAST_SHOWN = 20;

/** A time of day on the dormitory's clock, "HH:MM". */
export const isTime = (value: unknown): value is string => typeof value === "string" && /^([01]\d|2[0-3]):[0-5]\d$/.test(value);

/** A new visit, as the form sends it. Who the host is and where they live come from the server's records. */
export const guestInputSchema = z.object({
  guestName: z.string({ message: "Write the guest's name." }).trim()
    .min(GUEST_NAME_MIN, `The name must be at least ${GUEST_NAME_MIN} characters.`)
    .max(GUEST_NAME_MAX, `The name must be at most ${GUEST_NAME_MAX} characters.`),
  date: z.string({ message: "Choose the day of the visit." }).refine(isDay, "Choose the day of the visit."),
  from: z.string({ message: "Choose the time the visit starts." }).refine(isTime, "Choose the time the visit starts."),
  until: z.string({ message: "Choose the time the visit ends." }).refine(isTime, "Choose the time the visit ends."),
  overnight: z.boolean({ message: "Say whether the guest stays the night." }),
});
export type GuestInput = z.infer<typeof guestInputSchema>;

const reason = z.string({ message: "Write the reason." }).trim()
  .min(GUEST_REASON_MIN, `The reason must be at least ${GUEST_REASON_MIN} characters.`)
  .max(GUEST_REASON_MAX, `The reason must be at most ${GUEST_REASON_MAX} characters.`);

/** What can be done with one visit. The server decides from the caller's role which of these the caller may use. */
export const guestActionSchema = z.discriminatedUnion("action", [
  z.object({ action: z.literal("agree") }),
  z.object({ action: z.literal("disagree") }),
  z.object({ action: z.literal("cancel") }),
  z.object({ action: z.literal("approve") }),
  z.object({ action: z.literal("refuse"), reason }),
  z.object({ action: z.literal("check-in") }),
  z.object({ action: z.literal("check-out") }),
], { message: "Unknown action." });
export type GuestAction = z.infer<typeof guestActionSchema>;
export const STUDENT_GUEST_ACTIONS = ["agree", "disagree", "cancel"] as const;
export const WARDEN_GUEST_ACTIONS = ["approve", "refuse", "check-in", "check-out"] as const;

/** Only a student registers a guest, answers as a roommate and reads their own visits. */
export const canRegisterGuest = (actor: Actor): boolean => actor.role === "student";
/** Only a warden who has a dormitory runs its guests. */
export const canRunGuests = (actor: Actor): boolean => actor.role === "warden" && !!actor.dormitoryId;
/** May this caller use this action at all? Whether it fits the visit is checked after it. */
export const mayUseGuestAction = (actor: Actor, action: GuestAction["action"]): boolean =>
  canRegisterGuest(actor) ? (STUDENT_GUEST_ACTIONS as readonly string[]).includes(action) : canRunGuests(actor) && (WARDEN_GUEST_ACTIONS as readonly string[]).includes(action);

export const plusDays = (day: Day, days: number): Day => {
  const date = new Date(`${day}T00:00:00.000Z`);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
};

/** Why a visit cannot be registered for this day and these times, or null. `nowTime` is the time on the dormitory's clock. */
export function guestTimeProblem(input: { date: Day; from: string; until: string; overnight: boolean }, on: Day = today(), nowTime = "00:00"): string | null {
  if (input.date < on) return "The day of the visit cannot be in the past.";
  if (input.date > plusDays(on, GUEST_DAYS_AHEAD)) return `A visit can be registered at most ${GUEST_DAYS_AHEAD} days ahead.`;
  // An overnight guest leaves on the next day, so "until" may be any time.
  if (!input.overnight && input.until <= input.from) return "The visit must end after it starts. For a guest who stays the night, choose \"Stays overnight\".";
  if (!input.overnight && input.date === on && input.until <= nowTime) return "This time has already passed. A guest is registered before the visit.";
  return null;
}

export const registrationLimitProblem = (registeredInLastDay: number): string | null =>
  registeredInLastDay >= GUEST_REGISTRATIONS_PER_DAY ? `At most ${GUEST_REGISTRATIONS_PER_DAY} guests can be registered in 24 hours. Please try again later.` : null;
export const markLimitProblem = (marksInLastHour: number): string | null =>
  marksInLastHour >= GUEST_MARKS_PER_HOUR ? `At most ${GUEST_MARKS_PER_HOUR} answers and marks can be given in an hour. Please try again later.` : null;

/** Account IDs kept in one text column, with commas. */
export const parseIds = (text: string | null | undefined): string[] => (text ?? "").split(",").map((id) => id.trim()).filter(Boolean);
export const joinIds = (ids: readonly string[]): string => [...new Set(ids)].join(",");

/** Where a new visit starts: an overnight stay in a shared room waits for the roommates, everything else for the warden. */
export const startStatus = (overnight: boolean, roommates: number): GuestStatus => (overnight && roommates > 0 ? "waiting-roommate" : "waiting-warden");

type RoommateFacts = { status: string; roommateIds: readonly string[]; agreedIds: readonly string[] };

/** True when this student is one of the roommates the visit waits for. */
export const isAskedRoommate = (visit: RoommateFacts, studentId: string): boolean => visit.roommateIds.includes(studentId);

/** Why this roommate cannot answer now, or null. */
export function roommateProblem(visit: RoommateFacts, studentId: string): string | null {
  if (visit.status !== "waiting-roommate") return "This visit no longer waits for a roommate's answer.";
  if (visit.agreedIds.includes(studentId)) return "You have already agreed.";
  return null;
}

/** After one roommate agreed: who has agreed, and whether the visit now goes to the warden (when all of them have). */
export function afterAgreement(visit: RoommateFacts, studentId: string): { agreedIds: string[]; status: GuestStatus } {
  const agreedIds = [...new Set([...visit.agreedIds, studentId])];
  return { agreedIds, status: visit.roommateIds.every((id) => agreedIds.includes(id)) ? "waiting-warden" : "waiting-roommate" };
}

/** How many roommates have not answered yet. */
export const roommatesWaitedFor = (visit: RoommateFacts): number => (visit.status === "waiting-roommate" ? visit.roommateIds.filter((id) => !visit.agreedIds.includes(id)).length : 0);

type DoorFacts = { status: string; visitDate: Day; overnight: boolean; untilTime: string; checkedInAt: string | null; checkedOutAt: string | null };

/** Why the host cannot cancel this visit now, or null. A visit is cancelled before the guest is checked in. */
export function cancelProblem(visit: DoorFacts): string | null {
  if (visit.status === "refused" || visit.status === "cancelled") return "This visit is already refused or cancelled.";
  if (visit.checkedInAt) return "The guest has already been checked in.";
  return null;
}

/** The last day on which the guest may be in the building: the day of the visit, or the day after it for an overnight stay. */
export const lastDayOf = (visit: Pick<DoorFacts, "visitDate" | "overnight">): Day => (visit.overnight ? plusDays(visit.visitDate, 1) : visit.visitDate);

/**
 * Why the warden cannot do this with the visit now, or null.
 *
 * The rule of the door: only an approved visit is checked in, and only
 * on its day. A guest without permission may not enter.
 */
export function wardenProblem(visit: DoorFacts, action: (typeof WARDEN_GUEST_ACTIONS)[number], on: Day = today()): string | null {
  if (action === "approve" || action === "refuse") {
    if (visit.status !== "waiting-warden") return "This visit does not wait for your answer.";
    if (action === "approve" && visit.visitDate < on) return "The day of this visit has passed.";
    return null;
  }
  if (action === "check-in") {
    if (visit.status !== "approved") return "This guest has no permission. A guest without permission may not enter.";
    if (visit.checkedInAt) return "This guest is already checked in.";
    if (visit.visitDate > on) return `This visit is on ${visit.visitDate}. The guest can be checked in on that day.`;
    if (visit.visitDate < on) return "The day of this visit has passed. A guest without permission for today may not enter.";
    return null;
  }
  if (!visit.checkedInAt) return "This guest is not checked in.";
  if (visit.checkedOutAt) return "This guest is already checked out.";
  return null;
}

/** True while the guest is in the building: checked in and not checked out. */
export const isInside = (visit: Pick<DoorFacts, "checkedInAt" | "checkedOutAt">): boolean => !!visit.checkedInAt && !visit.checkedOutAt;

/** True when a guest who is still inside should have left: the end of the visit has passed on the dormitory's clock. */
export function shouldHaveLeft(visit: DoorFacts, on: Day, nowTime: string): boolean {
  if (!isInside(visit)) return false;
  const last = lastDayOf(visit);
  return on > last || (on === last && nowTime > visit.untilTime);
}

/** What the grouping of a board needs to know of a visit. */
type BoardFacts = Pick<DoorFacts, "status" | "visitDate" | "checkedInAt" | "checkedOutAt">;

/** A visit is over when it was refused or cancelled, when the guest left, or when its day passed without the guest being checked in. */
export const isOver = (visit: BoardFacts, on: Day): boolean =>
  visit.status === "refused" || visit.status === "cancelled" || !!visit.checkedOutAt || (!visit.checkedInAt && visit.visitDate < on);

/** What the security event log says. Never the guest's name and never a reason: the log is not the place for them. */
export const registeredDetail = (date: Day, overnight: boolean): string => `Guest registered for ${date}${overnight ? ", overnight" : ""}.`;
export const answeredDetail = (action: (typeof STUDENT_GUEST_ACTIONS)[number], date: Day): string =>
  action === "agree" ? `A roommate agreed to the overnight guest of ${date}.` : action === "disagree" ? `A roommate did not agree to the overnight guest of ${date}.` : `The visit of ${date} was cancelled by the host.`;
export const decidedDetail = (action: "approve" | "refuse", date: Day): string => (action === "approve" ? `Guest visit of ${date} approved.` : `Guest visit of ${date} refused, with a reason.`);
export const doorDetail = (action: "check-in" | "check-out", date: Day): string => (action === "check-in" ? `Guest of the visit of ${date} checked in.` : `Guest of the visit of ${date} checked out.`);

/** A visit as its host sees it: no ID of any account, and not which warden answered. */
export type MyGuest = {
  id: string; guestName: string; visitDate: Day; from: string; until: string; overnight: boolean; status: GuestStatus;
  refusedBy: "roommate" | "warden" | null; reason: string | null; checkedInAt: string | null; checkedOutAt: string | null; createdAt: string;
  /** How many roommates have not answered yet. */
  waitingFor: number; canCancel: boolean;
};
/** An overnight visit a roommate is asked about: who asks, who comes and when. */
export type AskedOfMe = { id: string; hostName: string | null; guestName: string; visitDate: Day; from: string; until: string };
export type MyGuests = { hasRoom: boolean; place: string; roommates: number; visits: MyGuest[]; asked: AskedOfMe[] };

/** A visit as the warden of the dormitory sees it: with the host's name and room, never an ID of an account. */
export type WardenGuest = {
  id: string; hostName: string | null; place: string; guestName: string; visitDate: Day; from: string; until: string; overnight: boolean; status: GuestStatus;
  refusedBy: "roommate" | "warden" | null; reason: string | null; checkedInAt: string | null; checkedOutAt: string | null; createdAt: string; late: boolean;
};
export type GuestBoard = { dormitory: string; today: Day; visits: WardenGuest[] };

type Grouped<T> = { waiting: T[]; inside: T[]; today: T[]; upcoming: T[]; past: T[] };

/**
 * The warden's page in groups: what waits for an answer; who is in the
 * building now; today's approved guests who have not come yet; approved
 * visits of later days; and what is over, the newest first.
 */
export function groupForWarden<T extends BoardFacts & { createdAt: string }>(visits: readonly T[], on: Day): Grouped<T> {
  const byDay = (a: T, b: T) => a.visitDate.localeCompare(b.visitDate) || a.createdAt.localeCompare(b.createdAt);
  const inside = visits.filter(isInside);
  const open = visits.filter((v) => !isInside(v) && !isOver(v, on));
  return {
    waiting: open.filter((v) => v.status === "waiting-warden").sort(byDay),
    inside: [...inside].sort(byDay),
    today: open.filter((v) => v.status === "approved" && v.visitDate === on).sort(byDay),
    upcoming: open.filter((v) => (v.status === "approved" && v.visitDate !== on) || v.status === "waiting-roommate").sort(byDay),
    past: visits.filter((v) => !isInside(v) && isOver(v, on)).sort((a, b) => b.visitDate.localeCompare(a.visitDate) || b.createdAt.localeCompare(a.createdAt)).slice(0, GUEST_PAST_SHOWN),
  };
}

/** A calendar day in words, "10 December 2026", in the way of the given language. */
export const guestDayLabel = (day: Day, dateLocale = "en-GB"): string =>
  isDay(day) ? new Intl.DateTimeFormat(dateLocale, { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" }).format(new Date(`${day}T12:00:00.000Z`)) : "";
