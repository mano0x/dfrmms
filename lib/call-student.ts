/**
 * "Call student" (Phase 5 of the upgrade, Step B, second part; decision
 * D73). Pure (no Appwrite, no Next.js, no React) so every rule can be unit
 * tested.
 *
 * A student's telephone number is stored encrypted and is not part of any
 * report or list. The technician of a job can ask to see it, to call about
 * the visit, only when all of this holds:
 *   - the student chose "by phone" as the way to be told before a visit;
 *   - the student has a telephone number stored;
 *   - the repair is not finished (the job waits for the visit or is in
 *     progress).
 * Each look is written to the security event log before the number is sent,
 * and the student can read that entry under "Access to your data".
 */
import type { Actor } from "./access";
import { SETTINGS } from "./settings";

/** How often one technician can look at students' telephone numbers in any 60 minutes. */
export const PHONE_LOOKS_PER_HOUR = SETTINGS.phoneLooksPerHour;
export const PHONE_LOOK_WINDOW_MS = 60 * 60 * 1000;

/** What the server knows about the student's wishes. The number itself is not needed to decide. */
export type CallWishes = {
  /** The student's choice in their profile: "app" or "phone". */
  visitNotify: string | null | undefined;
  /** Whether a telephone number is stored. */
  hasPhone: boolean;
};

/** The parts of a report these rules need. */
export type Callable = { status: string; assignedToId?: string | null };

/** By account ID only: a number is never shown to a technician known just by name. */
const isTechnicianOf = (actor: Actor, report: Callable): boolean =>
  actor.role === "technician" && !!report.assignedToId && report.assignedToId === actor.id;

const repairNotFinished = (status: string): boolean => status === "assigned" || status === "in-progress";

/**
 * Why this person cannot see the student's telephone number for this
 * report, or null. A student who did not ask to be called and a student
 * without a number get the same answer: the technician learns no more than
 * the button on the page already says.
 */
export function callProblem(actor: Actor, report: Callable, wishes: CallWishes): string | null {
  if (!isTechnicianOf(actor, report)) return "Only the technician of this report can see the student's telephone number.";
  if (!repairNotFinished(report.status)) return "The telephone number is shown only while the repair is not finished.";
  if (wishes.visitNotify !== "phone" || !wishes.hasPhone) return "The student did not ask to be called, or has given no telephone number.";
  return null;
}

/** Whether the job's page offers "Call student". The server decides again when the number is asked for. */
export const canCallStudent = (actor: Actor, report: Callable, wishes: CallWishes): boolean => callProblem(actor, report, wishes) === null;

/** What is said when the hourly limit of looks is reached. */
export const phoneLookLimitProblem = (looksInLastHour: number): string | null =>
  looksInLastHour >= PHONE_LOOKS_PER_HOUR ? `At most ${PHONE_LOOKS_PER_HOUR} looks at telephone numbers are allowed in an hour. Please try again later.` : null;

/** A telephone number as a link a phone can dial: the digits, with a leading + kept. Anything else is dropped. */
export const telHref = (phone: string): string => `tel:${phone.trim().startsWith("+") ? "+" : ""}${phone.replace(/\D/g, "")}`;
