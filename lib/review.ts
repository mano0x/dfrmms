/**
 * The warden's check of a new fault report (Phase 5 of the upgrade, Step
 * A). Pure (no Appwrite, no Next.js, no React) so every rule can be unit
 * tested.
 *
 * A warden runs ONE dormitory on site (lib/roles.ts). For the reports of
 * that dormitory, and no other, the warden can do two things with a NEW
 * report:
 *   - say that it is a real fault ("checked");
 *   - say that it is not a fault, with a reason the student reads (the
 *     rejection of lib/closing.ts).
 * The warden assigns nobody: the administrator chooses the technician
 * (owner's decision D72), and can do so whether a report is checked or not.
 *
 * Which dormitory a warden runs is read by the server from the warden's own
 * record and put on the actor. Nothing a browser sends can set it.
 *
 * "Checked" is shown as a status and stored as a mark on a report that is
 * still "open", like "Rejected" is a mark on a closed one (D71).
 */
import type { Actor } from "./access";

/** The parts of a report these rules need. */
export type Reviewable = { status: string; dormitoryId?: string | null; reviewedAt?: string | null };

/** True when this warden runs the dormitory the report is from. A warden without a known dormitory runs none; a report without a stored dormitory belongs to none. */
export const isWardenOf = (actor: Actor, report: Pick<Reviewable, "dormitoryId">): boolean =>
  actor.role === "warden" && !!actor.dormitoryId && !!report.dormitoryId && actor.dormitoryId === report.dormitoryId;

/** A report is "new" for the warden while nobody is assigned and work has not begun. */
export const isNewReport = (status: string): boolean => status === "open";

/** Shown as "Checked by the warden": a report that was checked and still waits for a technician. */
export const isChecked = (report: Reviewable): boolean => report.status === "open" && !!report.reviewedAt;

/** Still to be looked at by the warden: new and not checked. */
export const awaitsCheck = (report: Reviewable): boolean => isNewReport(report.status) && !report.reviewedAt;

/** Why this person cannot mark this report as checked, or null. */
export function reviewProblem(actor: Actor, report: Reviewable): string | null {
  if (actor.role !== "warden") return "Only the warden of the dormitory checks a report.";
  if (!isWardenOf(actor, report)) return "This report is not from your dormitory.";
  if (!isNewReport(report.status)) return "Only a new report can be checked. This one is already with a technician or finished.";
  if (report.reviewedAt) return "This report is already checked.";
  return null;
}

/** The two things a warden can decide about a new report. */
export const REVIEW_DECISIONS = ["checked", "not-a-fault"] as const;
export type ReviewDecision = (typeof REVIEW_DECISIONS)[number];
export const isReviewDecision = (value: unknown): value is ReviewDecision => typeof value === "string" && (REVIEW_DECISIONS as readonly string[]).includes(value);

/** The views of the warden's list: what still waits for the check, everything that is not finished, everything. */
export const WARDEN_VIEWS = ["to-check", "active", "all"] as const;
export type WardenView = (typeof WARDEN_VIEWS)[number];

/** The filter the server applies for a view (lib/report-list.ts). The dormitory is not in it: the server adds the warden's own. */
export function wardenViewFilter(view: WardenView): { unchecked?: "1"; active?: "1" } {
  if (view === "to-check") return { unchecked: "1" };
  if (view === "active") return { active: "1" };
  return {};
}
