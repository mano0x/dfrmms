/**
 * The photo of the finished repair (Group E of the order of 2026-12-07,
 * item 20; requirement FR-16 of the first list). Pure (no Appwrite, no
 * Next.js, no React) so every rule can be unit tested.
 *
 * The technician of a job can add one photo that shows the repaired place,
 * while the work is in progress or after it is marked as done, until the
 * report is closed. The photo goes through the same checks as a student's
 * photo of a fault (lib/server/uploads.ts): the type is read from the
 * content, the picture is written anew without hidden data, and it is
 * stored in the private bucket under a name that records who uploaded it.
 * Everybody who may see the report may see the photo, and nobody else.
 *
 * A photo can be replaced. The one before it is then attached to nothing,
 * and the daily job removes such files, as it does for every upload that
 * was never attached.
 */
import { z } from "zod";
import type { Actor } from "./access";
import { isAssignedTo } from "./maintenance";

/** How the history entry of a photo is told apart from a resolution note: both are of the kind "note". */
export const COMPLETION_PHOTO_MARK = "completion-photo";
/** How often the photo of one report can be set. Each time is a line in the history. */
export const COMPLETION_PHOTOS_PER_REPORT = 5;

export const completionPhotoSchema = z.object({ photoFileId: z.string().regex(/^[A-Za-z0-9._-]{1,36}$/, "Upload the photo again.") });

/** The parts of a report these rules need. */
export type PhotoReport = { status: string; assignedTo?: string | null; assignedToId?: string | null };

/** Only the technician the report is assigned to adds the photo. */
export const canAddCompletionPhoto = (actor: Actor, report: PhotoReport): boolean =>
  actor.role === "technician" && isAssignedTo(report, { uid: actor.id, name: actor.name });

/** While the work is in progress, or after it is marked as done and before the report is closed. */
export const completionPhotoOpen = (status: string): boolean => status === "in-progress" || status === "resolved";

export const NOT_YOUR_JOB_MESSAGE = "Only the technician of the job can add the photo of the finished repair.";
export const NOT_NOW_MESSAGE = "The photo of the finished repair can be added while the work is in progress or after it is marked as done, until the report is closed.";

export const completionPhotoLimitProblem = (photosSoFar: number): string | null =>
  photosSoFar >= COMPLETION_PHOTOS_PER_REPORT ? `The photo of one report can be set at most ${COMPLETION_PHOTOS_PER_REPORT} times.` : null;

/** Whether a history entry is the entry of a photo of the finished repair. */
export const isCompletionPhotoEntry = (entry: { type?: string | null; to?: string | null }): boolean => entry.type === "note" && entry.to === COMPLETION_PHOTO_MARK;
