/**
 * Merging duplicate reports (Group E of the order of 2026-12-07, item 14).
 * Pure (no Appwrite, no Next.js, no React) so every rule can be unit tested.
 *
 * Two students sometimes report the same fault. The administrator then
 * merges the later report into the one that is kept:
 *   - the merged report is closed with the kind "duplicate" (lib/closing.ts)
 *     and remembers the report that is kept;
 *   - nothing is deleted, and nothing is copied from one report to the
 *     other: each keeps its own text, photo, messages and history;
 *   - the student of the merged report is told at once, and told again when
 *     the kept report is marked as repaired;
 *   - an administrator can open a merged report again; it then forgets the
 *     report it was merged into.
 *
 * Only an administrator merges. A report can be merged only before work on
 * it has started, and only into an unfinished report of the same
 * dormitory that is not itself a duplicate.
 */
import { z } from "zod";
import type { Actor } from "./access";
import { canBeRejected, closingFields } from "./closing";

/** How many reports the list "Keep this report" offers at most. */
export const DUPLICATE_CANDIDATES_SHOWN = 20;
/** How many duplicates of one report are told that it was repaired. */
export const DUPLICATES_TOLD_MAX = 50;

const reportId = z.string().regex(/^[A-Za-z0-9._-]{1,36}$/, "Choose the report to keep from the list.");
export const mergeSchema = z.object({ intoId: reportId });

/** The parts of a report these rules need. */
export type MergeReport = { id: string; status: string; dormitoryId?: string | null; duplicateOfId?: string | null; closeKind?: string | null };

/** A report that is not finished: waiting, with a technician, or being repaired. */
export const isUnfinished = (status: string): boolean => status === "open" || status === "assigned" || status === "in-progress";

export const isDuplicate = (report: { status: string; closeKind?: string | null }): boolean => report.status === "closed" && report.closeKind === "duplicate";

/** Whether `other` can be the report that is kept when `source` is merged. */
export function isCandidate(source: MergeReport, other: MergeReport): boolean {
  return other.id !== source.id && isUnfinished(other.status) && !other.duplicateOfId && !!source.dormitoryId && other.dormitoryId === source.dormitoryId;
}

/**
 * Why this person cannot merge `source` into `target`, or null. The first
 * two answers are about the person and the report itself; the others are
 * about the report that was chosen.
 */
export function mergeProblem(actor: Actor, source: MergeReport, target: MergeReport | null): string | null {
  if (actor.role !== "admin") return "Only an administrator can merge reports.";
  if (!canBeRejected(source.status)) return "A report can be merged only before work on it has started.";
  if (!target) return "Choose the report to keep from the list.";
  if (target.id === source.id) return "A report cannot be merged into itself.";
  if (!isUnfinished(target.status)) return "The report to keep must still be unfinished.";
  if (target.duplicateOfId) return "The report to keep was itself merged into another one.";
  if (!source.dormitoryId || target.dormitoryId !== source.dormitoryId) return "Both reports must be from the same dormitory.";
  return null;
}

/** The parts of a report the list of candidates is sorted by. */
export type CandidateReport = MergeReport & { category: string; roomNumber?: string | null; locationType?: string | null; area?: string | null; createdAt: string };

/** True when both reports are about the same room, or the same shared area. */
export function samePlace(a: Pick<CandidateReport, "roomNumber" | "locationType" | "area">, b: Pick<CandidateReport, "roomNumber" | "locationType" | "area">): boolean {
  const shared = (r: typeof a) => r.locationType === "shared";
  if (shared(a) !== shared(b)) return false;
  return shared(a) ? !!a.area && a.area === b.area : !!a.roomNumber && a.roomNumber === b.roomNumber;
}

/**
 * The reports the administrator can keep, the most likely first: the same
 * place and the same kind of fault, then the same place, then the same
 * kind, then the rest; the newest first within each.
 */
export function sortCandidates<T extends CandidateReport>(source: CandidateReport, others: readonly T[]): T[] {
  const score = (other: T) => (samePlace(source, other) ? 2 : 0) + (other.category === source.category ? 1 : 0);
  return others.filter((other) => isCandidate(source, other)).sort((a, b) => score(b) - score(a) || b.createdAt.localeCompare(a.createdAt));
}

/**
 * What is written to the merged report. No reason is stored: what the
 * student reads is the sentence for this kind of ending, in their own
 * language (the texts "closing.student.duplicate").
 */
export const duplicateFields = (targetId: string) => ({ ...closingFields("duplicate", null), duplicateOfId: targetId });

/** What the history of the kept report says. No name and no text of the other report is in it. */
export const KEPT_NOTE = "Another report about the same fault was merged into this one.";

const quoted = (title: string): string => `"${title.length > 80 ? `${title.slice(0, 77)}...` : title}"`;

/** What the student of a merged report is told when the kept report is marked as repaired. */
export const repairedNotice = (title: string): { type: string; title: string; body: string; link: string } => ({
  type: "fault-duplicate-repaired",
  title: "The fault you reported was repaired",
  body: `${quoted(title)} was merged into an earlier report about the same fault. That report is now marked as repaired. If the fault is still there, send a new report.`,
  link: "/student",
});

/**
 * What else happened to the kept report that the students of the merged reports are told about (FR-UX-12, since
 * 11 December 2026): a technician was assigned, a visit was planned, or it was closed. "Repaired" has its own notice
 * above. Nothing else (a note, a priority) is told.
 */
export type KeptChange = "assigned" | "visit-planned" | "closed";
type KeptFacts = { status: string; assignedToId?: string | null; visitAt?: string | null };
export function keptChangeOf(before: KeptFacts, after: KeptFacts): KeptChange | null {
  // A report that is closed after it was repaired says nothing new: its students already heard "repaired".
  if (after.status === "closed" && before.status !== "closed") return before.status === "resolved" ? null : "closed";
  if (after.status === "closed") return null;
  if (after.status === "resolved") return null;
  if (after.assignedToId && after.assignedToId !== (before.assignedToId ?? null)) return "assigned";
  if (after.visitAt && after.visitAt !== (before.visitAt ?? null)) return "visit-planned";
  return null;
}

const KEPT_WORDS: Record<KeptChange, { title: string; what: string }> = {
  assigned: { title: "A technician was assigned to the fault you reported", what: "A technician was assigned to that report." },
  "visit-planned": { title: "A visit is planned for the fault you reported", what: "A visit of the technician is planned for that report." },
  closed: { title: "The report about the fault you reported was closed", what: "That report is now closed. If the fault is still there, send a new report." },
};

/** The notice for one of those changes. It names the student's own report only: never the other report, its sender, the technician or a time. */
export const keptNotice = (change: KeptChange, title: string): { type: string; title: string; body: string; link: string } => ({
  type: `fault-duplicate-${change}`,
  title: KEPT_WORDS[change].title,
  body: `${quoted(title)} was merged into an earlier report about the same fault. ${KEPT_WORDS[change].what}`,
  link: "/student",
});
