/**
 * How a fault report ends, and who ended it (Phase 4 of the upgrade, Step
 * D). Pure (no Appwrite, no Next.js, no React) so every rule can be unit
 * tested.
 *
 * A report ends in one of five ways:
 *   - "student":  the student confirmed the repair ("Yes, it is fixed");
 *   - "system":   nobody answered within the days of the settings file and
 *                 the report closed by itself;
 *   - "admin":    an administrator closed it, with a reason the student reads;
 *   - "rejected": an administrator rejected it as not a fault, with a
 *                 reason the student reads;
 *   - "duplicate": an administrator merged it into an earlier report about
 *                 the same fault (lib/duplicates.ts; since Group E of the
 *                 order of 2026-12-07).
 *
 * All five are stored as the status "closed" with the kind beside it. So
 * every rule the site already has for a closed report (no more messages,
 * no visit, no joining, it counts as closed) holds for a rejected one
 * without being written a second time. To the people who read the report,
 * "Rejected" is shown as its status.
 *
 * An administrator never closes or rejects a report without a reason.
 */
import { z } from "zod";
import type { Actor } from "./access";
import type { MessageKey } from "./messages/en";

export const CLOSE_KINDS = ["student", "system", "admin", "rejected", "duplicate"] as const;
export type CloseKind = (typeof CLOSE_KINDS)[number];

const isCloseKind = (value: unknown): value is CloseKind => typeof value === "string" && (CLOSE_KINDS as readonly string[]).includes(value);

export const CLOSE_REASON_MIN = 5;
export const CLOSE_REASON_MAX = 300;

/** The reason an administrator gives for closing or rejecting. The student reads it. */
export const closeReasonSchema = z
  .string({ message: "Give a reason. The student reads it." })
  .trim()
  .min(CLOSE_REASON_MIN, `Give a reason of at least ${CLOSE_REASON_MIN} characters. The student reads it.`)
  .max(CLOSE_REASON_MAX, `The reason must be at most ${CLOSE_REASON_MAX} characters.`);

/** True when this change of status needs a reason: an administrator closing a report. Reopening and every other change need none. */
export const closingNeedsReason = (role: string | null | undefined, to: string): boolean => role === "admin" && to === "closed";

/** A report can be rejected as "not a fault" before any work on it has started. */
export const canBeRejected = (status: string): boolean => status === "open" || status === "assigned";

/**
 * Why this person cannot reject this report, or null. An administrator
 * rejects any report before work has started. A warden rejects only a new
 * report (nobody assigned yet) of the one dormitory they run (Phase 5).
 */
export function rejectProblem(actor: Actor, report: { status: string; dormitoryId?: string | null }): string | null {
  if (actor.role === "warden") {
    if (!actor.dormitoryId || !report.dormitoryId || actor.dormitoryId !== report.dormitoryId) return "This report is not from your dormitory.";
    return report.status === "open" ? null : "A warden can reject only a new report. For this one, ask the dormitory office.";
  }
  if (actor.role !== "admin") return "Only an administrator can reject a report.";
  if (!canBeRejected(report.status)) return "A report can be rejected only before work on it has started. Close it with a reason instead.";
  return null;
}

/** The parts of a report these rules need. */
export type Ended = {
  status: string;
  closeKind?: string | null;
  closedAt?: string | null;
  confirmedAt?: string | null;
  /** True when the report is shown as closed because the days for an answer ran out, before the daily job has written that down. */
  autoClosed?: boolean;
};

/**
 * How a closed report ended: the stored kind, or, for a report that was
 * closed before the kind was stored, what its other fields show (a
 * confirmation by the student, or the automatic closing). Null for a report
 * that is not closed, and for an older closed report that shows neither.
 */
export function closeKindOf(report: Ended): CloseKind | null {
  if (report.status !== "closed") return null;
  if (isCloseKind(report.closeKind)) return report.closeKind;
  if (report.autoClosed) return "system";
  if (report.confirmedAt) return "student";
  return null;
}

export const isRejected = (report: Ended): boolean => closeKindOf(report) === "rejected";

/** What is written beside the status when a report is closed. The time is added by the server at the moment of writing. */
export const closingFields = (kind: CloseKind, reason: string | null = null): { status: "closed"; closeKind: CloseKind; closeReason: string | null } => ({
  status: "closed",
  closeKind: kind,
  closeReason: reason,
});

/**
 * What is cleared when a closed report is opened again: how it ended no
 * longer holds (the history keeps it). Only for a report whose closing was
 * written with these fields; for an older one nothing is written.
 */
export function reopeningFields(report: Ended, nextStatus: string): { closeKind: null; closeReason: null; closedAt: null } | Record<string, never> {
  return report.status === "closed" && nextStatus !== "closed" && report.closedAt ? { closeKind: null, closeReason: null, closedAt: null } : {};
}

/** The sentence that says how a report ended: for the student who sent it, or for staff. */
export const closingKey = (kind: CloseKind | null, reader: "student" | "staff"): MessageKey =>
  (reader === "student" ? `closing.student.${kind ?? "unknown"}` : `queue.closed.${kind ?? "unknown"}`) as MessageKey;

/**
 * The word for the status of a report as people read it: "rejected" for a
 * rejected one, "checked" for a new report the warden has checked (Phase
 * 5, lib/review.ts), "waiting-parts" for a report that waits for the
 * technician's visit because a part is missing (lib/parts.ts), otherwise
 * the stored status.
 */
export const shownStatus = (report: Ended & { reviewedAt?: string | null; partsNeededAt?: string | null }): string => {
  if (isRejected(report)) return "rejected";
  if (report.status === "open" && report.reviewedAt) return "checked";
  if (report.status === "assigned" && report.partsNeededAt) return "waiting-parts";
  return report.status;
};
