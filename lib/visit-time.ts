/**
 * Rules for the planned time of a technician's visit. Pure (no Appwrite, no
 * Next.js, no React) so every rule can be unit tested.
 *
 * The dormitory office sets a day and a time for a report that has a
 * technician. The student and the technician are told and see it on the
 * report. It is a plan and nothing more: the work still starts only through
 * the visit itself (the code at the door, lib/visit.ts).
 *
 * The time is typed as the dormitory's clock shows it (Europe/Vilnius) and
 * stored in UTC. A plan holds only for the status and the technician it
 * was made for: when either changes, the server removes it.
 */
import { z } from "zod";
import type { Actor } from "./access";
import { isAssignedTo } from "./maintenance";
import { zoneOffsetMs } from "./security-events";
import { SETTINGS } from "./settings";

export const VISIT_ZONE = "Europe/Vilnius";
/** A visit can be planned at most this many days ahead. */
export const VISIT_MAX_DAYS = SETTINGS.visitPlanMaxDays;

const DAY_MS = 24 * 60 * 60 * 1000;

/** The day and the time as they are typed: "2026-12-02" and "14:30". */
export const visitTimeSchema = z.object({
  date: z.string({ message: "Choose a day." }).regex(/^\d{4}-\d{2}-\d{2}$/, "Choose a day."),
  time: z.string({ message: "Choose a time." }).regex(/^([01]\d|2[0-3]):[0-5]\d$/, "Choose a time."),
});
export type VisitTimeInput = z.infer<typeof visitTimeSchema>;

/** The day and the time a moment has on the dormitory's clock. */
export function clockParts(at: Date, timeZone: string = VISIT_ZONE): VisitTimeInput {
  const shown = new Date(at.getTime() + zoneOffsetMs(at, timeZone)).toISOString();
  return { date: shown.slice(0, 10), time: shown.slice(11, 16) };
}

/**
 * The moment (UTC) at which the dormitory's clock shows this day and time,
 * or null when it never does: a day that does not exist (31 February), or
 * the hour that is skipped when the clocks go forward.
 */
export function clockToUtc(date: string, time: string, timeZone: string = VISIT_ZONE): Date | null {
  const wall = new Date(`${date}T${time}:00.000Z`);
  if (Number.isNaN(wall.getTime())) return null;
  // The offset is looked up twice, because it can differ on the day the clocks change.
  const first = new Date(wall.getTime() - zoneOffsetMs(wall, timeZone));
  const at = new Date(wall.getTime() - zoneOffsetMs(first, timeZone));
  const back = clockParts(at, timeZone);
  return back.date === date && back.time === time ? at : null;
}

/** The parts of a report these rules need. */
export type Visited = {
  status: string;
  assignedTo?: string | null;
  assignedToId?: string | null;
  visitAt?: string | null;
};

/** A plan makes sense while a technician is named and the repair is not finished. */
const awaitsVisit = (report: Visited): boolean =>
  (report.status === "assigned" || report.status === "in-progress") && !!(report.assignedToId || report.assignedTo);

/**
 * What about the report itself stands in the way of a plan, or null:
 * "technician" when nobody is assigned, "finished" when the repair is done
 * (or has not begun to be arranged). The page uses this to say why the
 * fields are not offered; the server uses it through planProblem.
 */
export type PlanObstacle = "technician" | "finished";

export function planObstacle(report: Visited): PlanObstacle | null {
  if (report.status === "resolved" || report.status === "closed") return "finished";
  if (!(report.assignedToId || report.assignedTo)) return "technician";
  return awaitsVisit(report) ? null : "finished";
}

const OBSTACLE_TEXT: Record<PlanObstacle, string> = {
  technician: "Assign a technician first. A visit time needs somebody who comes.",
  finished: "A visit time can be set only while the repair is not finished.",
};

/**
 * Why this person cannot set, move or remove the visit time of this report,
 * or null. An administrator can, and since Phase 5, Step B the technician
 * the report is assigned to: it is their visit.
 */
export function planProblem(actor: Actor, report: Visited): string | null {
  const ownJob = actor.role === "technician" && isAssignedTo(report, { uid: actor.id, name: actor.name });
  if (actor.role !== "admin" && !ownJob) return "Only the dormitory office or the technician of this report can set a visit time.";
  const obstacle = planObstacle(report);
  return obstacle ? OBSTACLE_TEXT[obstacle] : null;
}

/**
 * What is wrong with a moment as a visit time, or null: "missing" (the day
 * or time does not exist), "past", or "far" (more than the allowed days
 * ahead). `at` is the result of clockToUtc.
 */
export type TimeFault = "missing" | "past" | "far";

export function timeFault(at: Date | null, now: Date = new Date()): TimeFault | null {
  if (!at) return "missing";
  if (at.getTime() <= now.getTime()) return "past";
  if (at.getTime() - now.getTime() > VISIT_MAX_DAYS * DAY_MS) return "far";
  return null;
}

const FAULT_TEXT: Record<TimeFault, string> = {
  missing: "That day or time does not exist. Choose another one.",
  past: "Choose a time that is still to come.",
  far: `Choose a time within the next ${VISIT_MAX_DAYS} days.`,
};

/** The same as a sentence, for the server's answer. */
export function timeProblem(at: Date | null, now: Date = new Date()): string | null {
  const fault = timeFault(at, now);
  return fault ? FAULT_TEXT[fault] : null;
}

/**
 * What a report's page says about the visit: "none" when no time is
 * planned (or the plan no longer applies), "planned" while the time is
 * still to come, "passed" when it is over and work has not started.
 */
export type VisitState = "none" | "planned" | "passed";

export function visitState(report: Visited, now: Date = new Date()): VisitState {
  if (!report.visitAt || !awaitsVisit(report)) return "none";
  const at = new Date(report.visitAt);
  if (Number.isNaN(at.getTime())) return "none";
  return at.getTime() > now.getTime() ? "planned" : "passed";
}

/**
 * Whether a change to a report ends its plan. The plan was made for one
 * status and one technician; it does not pass to another.
 */
export function planEnds(before: Visited, after: { status: string; assignedToId?: string | null }): boolean {
  if (!before.visitAt) return false;
  return after.status !== before.status || (after.assignedToId ?? null) !== (before.assignedToId ?? null);
}
