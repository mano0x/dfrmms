/**
 * "Ask again" (Group C of the owner's order of 2026-12-07, item 8). Pure
 * (no Appwrite, no Next.js, no React) so every rule can be unit tested.
 * Module document: docs/ask-again.md.
 *
 * The simple version: when a report has waited longer than the system
 * promised, the student who sent it can press "Ask again", once in 24
 * hours for one report. Every administrator and the warden of the
 * dormitory are told, the press is written into the history of the
 * report, and the report comes first in the queue until the office
 * answers.
 *
 * The promised time is one the system already shows:
 *   - while nobody has taken the report (status "open"): the time within
 *     which the office reacts, by the urgency the student chose
 *     (`responseHours` of the settings file, shown on the report form);
 *   - once a technician has it ("assigned", "in progress"): the time within
 *     which a fault of its priority should be repaired (`targetHours`).
 * A report that is repaired or closed waits for nothing.
 */
import type { Actor } from "./access";
import { TARGET_HOURS, type Priority } from "./maintenance";
import { SETTINGS } from "./settings";

/** How long after one "Ask again" the next one is possible for the same report. */
export const ASK_AGAIN_HOURS = 24;
const HOUR_MS = 60 * 60 * 1000;
/** A report still waits in these statuses. */
export const WAITING_STATUSES = ["open", "assigned", "in-progress"] as const;
/** How many reports that wait after "Ask again" the queue puts in front. */
export const ASKED_FIRST_SHOWN = 50;

/** The parts of a report these rules need. */
export type AskFacts = { status: string; urgency: string; priority: string; createdAt: string; askedAgainAt?: string | null; askAgainWaiting?: boolean | null };

const stillWaits = (status: string): boolean => (WAITING_STATUSES as readonly string[]).includes(status);

/** The moment the promised time of a report ends, or null when the report waits for nothing (repaired, closed) or has no readable date. */
export function promisedUntil(report: Pick<AskFacts, "status" | "urgency" | "priority" | "createdAt">): Date | null {
  if (!stillWaits(report.status)) return null;
  const created = new Date(report.createdAt).getTime();
  if (Number.isNaN(created)) return null;
  const response = SETTINGS.responseHours as Record<string, number>;
  const hours = report.status === "open" ? response[report.urgency] ?? response.normal : TARGET_HOURS[report.priority as Priority] ?? TARGET_HOURS.low;
  return new Date(created + hours * HOUR_MS);
}

/**
 * Where "Ask again" stands for a report now:
 *   "none"   the report waits for nothing, or the promised time has not passed: nothing is offered;
 *   "can"    the promised time has passed and the student has not asked in the last 24 hours;
 *   "asked"  the student asked less than 24 hours ago; `next` is when they can ask once more.
 * `promised` is the end of the promised time, when there is one.
 */
export type AskAgainState = { state: "none" | "can" | "asked"; promised: Date | null; next: Date | null };

export function askAgainState(report: AskFacts, now: Date = new Date()): AskAgainState {
  const promised = promisedUntil(report);
  if (!promised || now.getTime() <= promised.getTime()) return { state: "none", promised, next: null };
  const asked = report.askedAgainAt ? new Date(report.askedAgainAt).getTime() : Number.NaN;
  if (!Number.isNaN(asked) && now.getTime() - asked < ASK_AGAIN_HOURS * HOUR_MS) return { state: "asked", promised, next: new Date(asked + ASK_AGAIN_HOURS * HOUR_MS) };
  return { state: "can", promised, next: null };
}

/**
 * Why this person cannot ask again about this report now, or null. Only
 * the student who sent the report asks; `status` is the answer of the
 * server (403 not theirs to ask, 409 nothing to ask about, 429 asked in
 * the last 24 hours).
 */
export function askAgainProblem(actor: Actor, report: AskFacts & { studentId: string }, now: Date = new Date()): { status: 403 | 409 | 429; message: string } | null {
  if (actor.role !== "student" || report.studentId !== actor.id) return { status: 403, message: "Only the student who sent the report can ask again." };
  if (!stillWaits(report.status)) return { status: 409, message: "This report does not wait for a repair any more." };
  const { state } = askAgainState(report, now);
  if (state === "none") return { status: 409, message: "The promised time has not passed yet." };
  if (state === "asked") return { status: 429, message: `You can ask again once in ${ASK_AGAIN_HOURS} hours for one report. Please try again later.` };
  return null;
}

/** True while a report waits after "Ask again": such a report comes first in the queue. */
export const comesFirst = (report: Pick<AskFacts, "status" | "askAgainWaiting">): boolean => report.askAgainWaiting === true && stillWaits(report.status);

/** The queues that put such reports first: the administrator's and the warden's. */
export const putsAskedFirst = (actor: Actor): boolean => actor.role === "admin" || actor.role === "warden";

/**
 * Whether a change to a report is the office's answer to "Ask again": the
 * status changed, or the report went to another technician (or to one at
 * all). The mark is then taken away. A message of the office is an answer
 * too; the server takes the mark away where the message is saved.
 */
export function askAgainEnds(before: { status: string; assignedToId: string | null; askAgainWaiting?: boolean | null }, after: { status: string; assignedToId: string | null }): boolean {
  return before.askAgainWaiting === true && (before.status !== after.status || before.assignedToId !== after.assignedToId);
}
