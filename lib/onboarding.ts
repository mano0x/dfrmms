/**
 * Onboarding (Group G of the owner's order of 2026-12-07, item 33). Pure
 * (no Appwrite, no Next.js, no React) so every rule can be unit tested.
 * Module document: docs/onboarding.md.
 *
 * Four pieces:
 * - "New here?" (FR-UX-05), a public page: each dormitory in use with its
 *   address, office times, a map link and the welcome text an administrator
 *   writes (a text of `dorm_documents`, kind "welcome");
 * - welcome cards (FR-UX-21) at a student's first sign-in: report a problem,
 *   follow it, confirm it is fixed; "Skip" or "Done" hides them for good and
 *   Help shows them again;
 * - the first-week checklist (FR-UX-09): the items an administrator writes
 *   for a dormitory (kind "checklist"), ticked by the student during the
 *   first 30 days of their stay; only the student sees the ticks;
 * - "See how it works" (FR-UX-18): a pretend fault from "sent" to "fixed" in
 *   five steps on screen; nothing is saved and no account is made.
 */
import { z } from "zod";
import type { Actor } from "./access";
import type { Day } from "./accommodation";
import type { WeekTimes } from "./office-times";

/** For how many days after the first day of a stay the checklist is shown. */
export const CHECKLIST_DAYS = 30;
/** The steps of "See how it works". */
export const WALKTHROUGH_STEPS = ["sent", "checked", "assigned", "visit", "fixed"] as const;
export type WalkthroughStep = (typeof WALKTHROUGH_STEPS)[number];
/** The three welcome cards. */
export const WELCOME_CARDS = ["report", "follow", "confirm"] as const;

/** Only a student has welcome cards and a checklist. */
export const hasOnboarding = (actor: Actor): boolean => actor.role === "student";

const dayNumber = (day: Day): number => Math.floor(new Date(`${day}T00:00:00.000Z`).getTime() / 86_400_000);
/** True while the checklist is shown: from the first day of the stay until 30 days after it. */
export const checklistShown = (stayStart: Day, on: Day): boolean => dayNumber(on) >= dayNumber(stayStart) && dayNumber(on) - dayNumber(stayStart) <= CHECKLIST_DAYS;

/** A tick, as the page sends it. The item is named by its key, which the server made from its words. */
export const tickSchema = z.object({
  itemKey: z.string({ message: "Choose the item." }).regex(/^[0-9a-f]{16}$/, "Choose the item."),
  done: z.boolean({ message: "Say whether it is done." }),
}).strict();

/** A link to a public map at the coordinates of a dormitory, or null when they are not set. No map is drawn inside the site. */
export function mapLink(latitude: number | null | undefined, longitude: number | null | undefined): string | null {
  if (typeof latitude !== "number" || typeof longitude !== "number" || !Number.isFinite(latitude) || !Number.isFinite(longitude)) return null;
  if (latitude < -90 || latitude > 90 || longitude < -180 || longitude > 180) return null;
  const lat = latitude.toFixed(5);
  const lon = longitude.toFixed(5);
  return `https://www.openstreetmap.org/?mlat=${lat}&mlon=${lon}#map=17/${lat}/${lon}`;
}

/** One dormitory on "New here?". Nothing about any person. */
export type NewHereDormitory = {
  name: string; address: string | null; officeDays: WeekTimes | null; officeNote: string | null; map: string | null;
  welcome: { title: string; body: string; version: number } | null;
};
/** One item of the checklist as the student sees it. */
export type ChecklistItem = { key: string; text: string; done: boolean };
/** What the student's first page needs. */
export type MyOnboarding = { welcomeDone: boolean; checklist: { dormitory: string; version: number; items: ChecklistItem[] } | null; map?: { dormitory: string; link: string } | null };
