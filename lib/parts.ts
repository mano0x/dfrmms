/**
 * Waiting for parts (Phase 5 of the upgrade, Step B, second part). Pure (no
 * Appwrite, no Next.js, no React) so every rule can be unit tested.
 *
 * The technician has started the work and finds that a part is missing.
 * "Need parts" records what is missing and when the technician comes again.
 * From then on the report waits for that visit.
 *
 * How it is stored: the status goes back to "assigned" (the report waits for
 * the technician's visit) and a mark is put beside it: when "Need parts" was
 * pressed, and the reason. To the people who read the report it is SHOWN as
 * "Waiting for parts" (lib/closing.ts, shownStatus). Nothing new is added to
 * the five stored statuses, so every rule the site has for a report that
 * waits for a visit holds without being written a second time: the next
 * visit to a room is proven at the door with a new code, "nobody was there"
 * can be recorded, and the student can allow entry without them.
 *
 * "Parts arrived" removes the mark. The mark also ends by itself when the
 * report stops waiting for the visit: when work starts again, or when the
 * report is closed or taken away from its technician.
 */
import { z } from "zod";
import type { Actor } from "./access";
import { SETTINGS } from "./settings";
import { visitTimeSchema } from "./visit-time";

export const PARTS_REASON_MIN = 5;
export const PARTS_REASON_MAX = 300;

/** "Need parts" can be recorded this often for one report in any 24 hours. */
export const MAX_PARTS_PER_DAY = SETTINGS.partsRequestsPerDay;

/** What the technician sends with "Need parts": what is missing, and the day and time of the next visit as the dormitory's clock shows them. */
export const partsInputSchema = z.object({
  reason: z
    .string({ message: "Say what is missing. The student reads it." })
    .trim()
    .min(PARTS_REASON_MIN, `Say what is missing in at least ${PARTS_REASON_MIN} characters. The student reads it.`)
    .max(PARTS_REASON_MAX, `The reason must be at most ${PARTS_REASON_MAX} characters.`),
  ...visitTimeSchema.shape,
});
export type PartsInput = z.infer<typeof partsInputSchema>;

/** The parts of a report these rules need. */
export type Parted = {
  status: string;
  assignedToId?: string | null;
  /** When "Need parts" was last pressed, while the report still waits for them. */
  partsNeededAt?: string | null;
};

/** By account ID only, as for the visit itself (lib/visit.ts). */
const isTechnicianOf = (actor: Actor, report: Pick<Parted, "assignedToId">): boolean =>
  actor.role === "technician" && !!report.assignedToId && report.assignedToId === actor.id;

/** True while the report waits for parts: it waits for the technician's visit and carries the mark. */
export const isWaitingForParts = (report: Parted): boolean => report.status === "assigned" && !!report.partsNeededAt;

/**
 * Why this person cannot record "Need parts" on this report, or null. Only
 * the technician of the report, and only while the work is in progress: a
 * technician learns that a part is missing by starting the work.
 */
export function needPartsProblem(actor: Actor, report: Parted): string | null {
  if (!isTechnicianOf(actor, report)) return "Only the technician of this report can record that parts are needed.";
  if (report.status !== "in-progress") return "\"Need parts\" can be recorded only while the work is in progress.";
  return null;
}

/** Why this person cannot record "Parts arrived" on this report, or null. Only the technician of the report, while it waits for parts. */
export function partsArrivedProblem(actor: Actor, report: Parted): string | null {
  if (!isTechnicianOf(actor, report)) return "Only the technician of this report can record that the parts arrived.";
  if (!isWaitingForParts(report)) return "This report is not waiting for parts.";
  return null;
}

/**
 * Whether a change to a report ends its wait for parts. The mark belongs to
 * a report that waits for the technician's visit; in any other status it
 * says nothing true. A new technician keeps it: the part is still missing,
 * whoever fits it.
 */
export const partsEnd = (before: Parted, nextStatus: string): boolean => !!before.partsNeededAt && nextStatus !== "assigned";
