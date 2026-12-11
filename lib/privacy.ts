/**
 * The sections of the privacy notice and the texts each one shows. Pure.
 *
 * The notice is a draft that states facts of the system, taken from
 * docs/data-inventory.md. Three sections cannot be written by the system:
 * who is responsible, how long data is kept, and how to make a request.
 * Their texts start with "Not entered yet" or "Not decided yet" (since
 * 2026-12-06 no longer with "SAMPLE"), and a unit test keeps it that way.
 */
import type { MessageKey } from "./messages/en";

export type PrivacySection = { id: string; points: readonly MessageKey[] };

export const PRIVACY_SECTIONS: readonly PrivacySection[] = [
  { id: "who", points: ["privacy.who.body"] },
  {
    id: "what",
    points: ["privacy.what.account", "privacy.what.student", "privacy.what.reports", "privacy.what.community", "privacy.what.rent", "privacy.what.requests", "privacy.what.guests", "privacy.what.keys", "privacy.what.incidents", "privacy.what.applications", "privacy.what.events", "privacy.what.roles", "privacy.what.documents", "privacy.what.fines", "privacy.what.cleaning", "privacy.what.staff", "privacy.what.log", "privacy.what.photos"],
  },
  { id: "read", points: ["privacy.read.you", "privacy.read.office", "privacy.read.technician", "privacy.read.warden", "privacy.read.students", "privacy.read.phone"] },
  { id: "where", points: ["privacy.where.body"] },
  { id: "browser", points: ["privacy.browser.body"] },
  { id: "long", points: ["privacy.long.body"] },
  { id: "other", points: ["privacy.other.body"] },
  { id: "rights", points: ["privacy.rights.body"] },
];

/** The sections only the organisation can write. Until it does, their text says that it is not entered or not decided yet. */
export const PRIVACY_TO_FILL_IN: readonly string[] = ["who", "long", "rights"];
