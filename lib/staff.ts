/**
 * Staff: the wardens and the technicians as the administrator sees them,
 * and "on leave" (fast mode, section 4; the owner's prototype
 * "parked-phase6-staff"). Pure (no Appwrite, no Next.js, no React) so every
 * rule can be unit tested. Module document: docs/staff.md.
 *
 * The simple version: one list by role, with the dormitory a person covers,
 * their open tasks and whether they are on leave. A person on leave gets no
 * new work: a report cannot be assigned to a technician who is on leave.
 * Leave does not take away work a person already has, and it does not close
 * their account.
 */
import { z } from "zod";
import type { Actor } from "./access";
import { isUnfinishedJob } from "./queue-extras";
import { SETTINGS } from "./settings";

/** The roles the Staff page lists. The cleaner joins them when the Cleaning section is built. */
export const STAFF_ROLES = ["technician", "warden"] as const;
export type StaffRole = (typeof STAFF_ROLES)[number];
export const isStaffRole = (role: unknown): role is StaffRole => typeof role === "string" && (STAFF_ROLES as readonly string[]).includes(role);

/** Only an administrator sees the list and marks somebody as on leave. */
export const canManageStaff = (actor: Actor): boolean => actor.role === "admin";

/** How many of a person's tasks the page lists under "Current work". */
export const STAFF_JOBS_SHOWN = 5;
/** How often one administrator can change somebody's leave in any 60 minutes. Each change tells the person and is logged. */
export const LEAVE_CHANGES_PER_HOUR = SETTINGS.staffLeaveChangesPerHour;
export const LEAVE_WINDOW_MS = 60 * 60 * 1000;

/* ------------------------------------------------------------------ */
/* On leave                                                            */
/* ------------------------------------------------------------------ */

/** A person is on leave from the moment that is stored, until the mark is taken away. */
export const isOnLeave = (person: { onLeaveAt?: string | null }): boolean => !!person.onLeaveAt;

export const leaveInputSchema = z.object({
  onLeave: z.boolean({ message: "Say whether the person is on leave." }),
});

/**
 * Why this person cannot change the leave of that account, or null. Only an
 * administrator, and only for a warden or a technician: a student has no
 * leave, and an administrator is not marked by another one here.
 */
export function leaveProblem(actor: Actor, target: { role: string | null | undefined }): string | null {
  if (!canManageStaff(actor)) return "Only an administrator can mark staff as on leave.";
  if (!isStaffRole(target.role)) return "Only a warden or a technician can be marked as on leave.";
  return null;
}

export const leaveLimitProblem = (changesInLastHour: number): string | null =>
  changesInLastHour >= LEAVE_CHANGES_PER_HOUR ? `At most ${LEAVE_CHANGES_PER_HOUR} changes of leave are allowed in an hour. Please try again later.` : null;

export const ON_LEAVE_MESSAGE = "This technician is on leave. Choose somebody else, or mark them as available first.";

/**
 * Why a report cannot be given to this technician, or null. A technician on
 * leave gets no new work. Leaving a report with the technician it already
 * has is not new work, so it is not refused.
 */
export function assignOnLeaveProblem(technician: { id: string; onLeaveAt?: string | null }, assignedNowId: string | null | undefined): string | null {
  if (!isOnLeave(technician) || technician.id === assignedNowId) return null;
  return ON_LEAVE_MESSAGE;
}

/** What the person is told. No name of an administrator is in it. */
export const leaveNotice = (onLeave: boolean): { type: string; title: string; body: string } =>
  onLeave
    ? { type: "staff-leave", title: "You were marked as on leave", body: "The dormitory office marked you as on leave. No new work is given to you. The work you already have stays with you until the office gives it to somebody else." }
    : { type: "staff-leave", title: "You were marked as available again", body: "The dormitory office marked you as available. New work can be given to you again." };

/** What the security event log says. */
export const leaveDetail = (onLeave: boolean): string => (onLeave ? "Marked as on leave." : "Marked as available again.");

/* ------------------------------------------------------------------ */
/* The list                                                            */
/* ------------------------------------------------------------------ */

/** One task under "Current work": a report, as a short line without the name of a student. */
export type StaffJob = { id: string; title: string; status: string; priority: string; dormitory: string; roomNumber: string; locationType: string; area: string | null; bedLetter: string | null };

/** One person of the list, as the administrator sees them. */
export type StaffPerson = {
  id: string;
  name: string;
  role: StaffRole;
  email: string;
  /** For a technician: their kind of work, as the administrator typed it. */
  specialization: string | null;
  /** For a warden: the one dormitory they run. A technician covers all dormitories. */
  dormitoryName: string | null;
  onLeaveAt: string | null;
  /** All open tasks, counted by the server. */
  openTasks: number;
  /** The newest few of them, for "Current work". */
  jobs: StaffJob[];
};

/** The parts of a report these rules need. */
export type TaskReport = { status: string; assignedToId?: string | null; dormitoryId?: string | null; reviewedAt?: string | null };

/**
 * Whether a report is an open task of this person:
 *   - for a technician, a report assigned to them that waits for the visit
 *     or is in progress;
 *   - for a warden, a new report of their dormitory that is not checked yet.
 */
export function isOpenTaskOf(person: { id: string; role: StaffRole; wardenDormitoryId?: string | null }, report: TaskReport): boolean {
  if (person.role === "technician") return report.assignedToId === person.id && isUnfinishedJob(report.status);
  return !!person.wardenDormitoryId && report.dormitoryId === person.wardenDormitoryId && report.status === "open" && !report.reviewedAt;
}

/** The order of the list: technicians, then wardens (as in the prototype); by name within a role. */
export function sortStaff<T extends { role: StaffRole; name: string }>(people: readonly T[]): T[] {
  return [...people].sort((a, b) => STAFF_ROLES.indexOf(a.role) - STAFF_ROLES.indexOf(b.role) || a.name.localeCompare(b.name));
}

/** The numbers under the title: how many people, and how many of each role. */
export function staffSummary(people: readonly { role: StaffRole; onLeaveAt?: string | null }[]): { total: number; technicians: number; wardens: number; onLeave: number } {
  return {
    total: people.length,
    technicians: people.filter((p) => p.role === "technician").length,
    wardens: people.filter((p) => p.role === "warden").length,
    onLeave: people.filter(isOnLeave).length,
  };
}
