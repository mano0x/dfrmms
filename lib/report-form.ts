/**
 * The student's report form (Phase 4 of the upgrade, Step A): what the form
 * offers, what it checks before sending, and the small counts above it.
 * Pure (no Appwrite, no React), so every rule has a unit test.
 *
 * The form's own checks only save a round trip and give the message in the
 * reader's language. The server checks everything again with its own schema
 * (lib/maintenance.ts) and takes the dormitory, the room and the bed from
 * its own records, never from the form.
 */
import { CATEGORY_VALUES, CLASSIFICATION_VALUES, MAX_PHOTO_BYTES, type Classification } from "./maintenance";
import { FAULT_AREA_VALUES, LOCATION_VALUES, type LocationType } from "./fault-location";
import type { MessageKey } from "./messages/en";
import { SETTINGS } from "./settings";

/* ------------------------------------------------------------------ */
/* How urgent is it?                                                   */
/* ------------------------------------------------------------------ */

/** The three choices in the order they are shown: the calmest first, the emergency last. */
export const URGENCY_ORDER: readonly Classification[] = ["normal", "urgent", "emergency"];

/** Hours within which the dormitory office first reacts to a report of this urgency. From the settings file; no dormitory has confirmed the values. */
export const responseHours = (urgency: Classification): number => SETTINGS.responseHours[urgency];

/** The number a resident is told to call when somebody is in danger. From the settings file. */
export const EMERGENCY_NUMBER = SETTINGS.emergencyNumber;

/** The address of the "Call" button: digits and a leading + only, so nothing else can be put into the link. */
export const callLink = (number: string = EMERGENCY_NUMBER): string => `tel:${number.replace(/[^0-9+]/g, "")}`;

/** The warning with the "Call" button is shown for an emergency and for nothing else. */
export const showsEmergencyWarning = (urgency: string): boolean => urgency === "emergency";

/* ------------------------------------------------------------------ */
/* The counts above the form                                           */
/* ------------------------------------------------------------------ */

export type StudentCounts = { total: number; waiting: number; inProgress: number; resolved: number; closed: number };

/**
 * The five numbers of the small row: all reports, and the four groups they
 * fall into. "Waiting" is a report nobody has started yet, with or without a
 * technician. The four groups always add up to the total, because the total
 * is their sum.
 */
export function studentCounts(summary: { open: number; assigned: number; inProgress: number; resolved: number; closed: number }): StudentCounts {
  const waiting = summary.open + summary.assigned;
  return { total: waiting + summary.inProgress + summary.resolved + summary.closed, waiting, inProgress: summary.inProgress, resolved: summary.resolved, closed: summary.closed };
}

/* ------------------------------------------------------------------ */
/* What the form checks before sending                                 */
/* ------------------------------------------------------------------ */

const PHOTO_TYPES = ["image/jpeg", "image/png", "image/webp"];

export type ReportFormValues = {
  title: string;
  /** Empty until the resident chooses one: the form does not choose for them. */
  category: string;
  /** Empty until the resident chooses one. */
  urgency: string;
  location: LocationType;
  area: string;
  /** null until the resident answers. Asked only for a fault inside the room. */
  entryAllowed: boolean | null;
  description: string;
  photo?: { type: string; size: number } | null;
};

/** A new, empty form. Nothing is chosen for the resident except "the whole room", which is where most faults are. */
export const emptyReportForm = (): ReportFormValues => ({ title: "", category: "", urgency: "", location: "room", area: "", entryAllowed: null, description: "", photo: null });

/** A fault in the room, or at the resident's bed in it, is behind the room's door: the question about entering is asked. */
export const asksAboutEntry = (location: string): boolean => location !== "shared";

/**
 * The first thing that is missing or wrong, as the key of its message, in
 * the order of the form; null when the form can be sent. `hasBed` says
 * whether the resident's bed is known, which "my bed area" needs.
 */
export function reportFormProblem(form: ReportFormValues, hasBed: boolean): MessageKey | null {
  const title = form.title.trim();
  if (title.length < 5 || title.length > 120) return "report.error.title";
  if (!(CATEGORY_VALUES as readonly string[]).includes(form.category)) return "report.error.category";
  if (!(CLASSIFICATION_VALUES as readonly string[]).includes(form.urgency)) return "report.error.urgency";
  if (!(LOCATION_VALUES as readonly string[]).includes(form.location)) return "report.error.where";
  if (form.location === "bed" && !hasBed) return "report.where.bed.none";
  if (form.location === "shared" && !(FAULT_AREA_VALUES as readonly string[]).includes(form.area)) return "report.error.area";
  if (asksAboutEntry(form.location) && form.entryAllowed === null) return "report.error.entry";
  const description = form.description.trim();
  if (description.length < 10 || description.length > 2000) return "report.error.description";
  if (form.photo) {
    if (!PHOTO_TYPES.includes(form.photo.type)) return "report.error.photo.type";
    if (form.photo.size > MAX_PHOTO_BYTES) return "report.error.photo.size";
  }
  return null;
}

/** What is sent to the server for a form that passed `reportFormProblem`. The place itself (dormitory, room, bed) is not in it. */
export function reportRequest(form: ReportFormValues) {
  return {
    title: form.title.trim(),
    category: form.category,
    urgency: form.urgency,
    description: form.description.trim(),
    location: form.location,
    area: form.location === "shared" ? form.area : null,
    entryAllowed: asksAboutEntry(form.location) && form.entryAllowed === true,
  };
}
