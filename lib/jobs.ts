/**
 * The technician's page "My jobs" (Phase 5 of the upgrade, Step B): what
 * it counts, which views it has and what the technician can do next with a
 * job. Pure (no Appwrite, no Next.js, no React) so every rule can be unit
 * tested.
 *
 * A technician sees only the reports assigned to them. That is decided on
 * the server (lib/access.ts, lib/server/reports.ts); nothing here widens it.
 * The page asks the server for a view and nothing else.
 */
import { allowedNextStatuses, isOverdue } from "./maintenance";

/** The numbers above the list: all jobs, and the groups they fall into. */
export type JobCounts = { total: number; waiting: number; inProgress: number; resolved: number; overdue: number };

/** What the server counts for a technician (lib/server/reports.ts). */
export type MineCounts = { total: number; open: number; assigned: number; inProgress: number; resolved: number; overdue: number };

/**
 * The counts of the page. "Waiting" is a job that waits for the visit (the
 * status "assigned"; "open" can only be a report from before that status
 * existed). Closed jobs are in the total and in no group. "Overdue" is not a
 * group of its own: an overdue job is also waiting or in progress.
 */
export function jobCounts(mine: MineCounts | null | undefined): JobCounts {
  if (!mine) return { total: 0, waiting: 0, inProgress: 0, resolved: 0, overdue: 0 };
  return { total: mine.total, waiting: mine.open + mine.assigned, inProgress: mine.inProgress, resolved: mine.resolved, overdue: mine.overdue };
}

/** The views of the list: the jobs that are not closed (the first), or all of the technician's jobs. */
export const JOB_VIEWS = ["active", "all"] as const;
export type JobView = (typeof JOB_VIEWS)[number];

/**
 * The filter the server applies for a view. No technician is named in it:
 * the server knows whose jobs to list. The jobs that are not closed come
 * most urgent first, and the oldest first among equally urgent ones
 * (FR-UX-14); "all" is the server's usual order, the newest first.
 */
export const jobViewFilter = (view: JobView): { active?: "1"; sort?: "urgent" } => (view === "active" ? { active: "1", sort: "urgent" } : {});

/**
 * What the technician does next with a job:
 *   "visit"     the job waits for the visit (the code at the door, or another way the report allows);
 *   "done"      work has started and can be marked as done;
 *   "take-back" the job is marked as done and the technician can take it back for a new visit;
 *   null        nothing: the job is closed.
 * This only chooses the buttons. The server decides again for every change.
 */
export type JobStep = "visit" | "done" | "take-back" | null;

export function nextStep(job: { status: string; assignedTo?: string | null; assignedToId?: string | null }): JobStep {
  const hasTechnician = !!(job.assignedToId || job.assignedTo);
  if (job.status === "assigned" && hasTechnician) return "visit";
  const next = allowedNextStatuses("technician", job.status, hasTechnician);
  if (job.status === "in-progress" && next.includes("resolved")) return "done";
  if (job.status === "resolved" && next.includes("assigned")) return "take-back";
  return null;
}

/** True when the job is past its target time and not repaired yet: the card says so. */
export const jobIsOverdue = (job: { createdAt: string; priority: string; status: string }, now: Date = new Date()): boolean => {
  const created = new Date(job.createdAt);
  return !Number.isNaN(created.getTime()) && isOverdue(created, job.priority, job.status, now);
};
