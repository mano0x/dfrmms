/**
 * Emergency help without signing in (Group E of the owner's order of
 * 2026-12-07, item 21; requirement FR-UX-03). Pure (no Appwrite, no
 * Next.js, no React) so every rule can be unit tested. Module document:
 * docs/emergency.md.
 *
 * The simple version: a page anybody can open, which says "Emergency? Call
 * 112" and lists the duty telephone number of each dormitory that has one.
 * An administrator sets that number, one for a dormitory. The page gets the
 * name of the dormitory and the number, and nothing else: no account, no
 * name of a person, no time.
 *
 * The only number the system itself knows is 112 (lib/settings.ts). A duty
 * number is whatever the administrator typed; the page says that the office
 * entered it.
 */
import { z } from "zod";
import type { Actor } from "./access";
import { SETTINGS } from "./settings";

/** The number everybody is told to call in an emergency. */
export const EMERGENCY_NUMBER = SETTINGS.emergencyNumber;
export const DUTY_PHONE_MAX = 30;
/** How often one administrator can set duty numbers in any 60 minutes. */
export const DUTY_PHONE_CHANGES_PER_HOUR = SETTINGS.dutyPhoneChangesPerHour;
export const DUTY_PHONE_WINDOW_MS = 60 * 60 * 1000;
/** For how long the public page uses the numbers it read last, so that many visitors do not mean many readings of the database. */
export const DUTY_CACHE_MS = SETTINGS.dutyNumbersCacheSeconds * 1000;

const digitsOf = (value: string): number => value.replace(/\D/g, "").length;

/**
 * What the administrator sends: the number as people write it (digits,
 * spaces and + ( ) - with 3 to 15 digits in all), or nothing, which takes
 * the number off the page. Which dormitory is named in the address.
 */
export const dutyPhoneSchema = z.object({
  phone: z
    .string({ message: "Enter a telephone number, or leave the field empty." })
    .trim()
    .max(DUTY_PHONE_MAX, `The telephone number must be at most ${DUTY_PHONE_MAX} characters.`)
    .refine((value) => value === "" || /^\+?[0-9 ()-]+$/.test(value), "A telephone number may contain digits, spaces and + ( ) - only.")
    .refine((value) => value === "" || (digitsOf(value) >= 3 && digitsOf(value) <= 15), "A telephone number has 3 to 15 digits."),
});

/** Only an administrator sets a duty number. */
export const canSetDutyPhone = (actor: Actor): boolean => actor.role === "admin";

export const dutyPhoneLimitProblem = (setInLastHour: number): string | null =>
  setInLastHour >= DUTY_PHONE_CHANGES_PER_HOUR ? `Duty numbers can be set at most ${DUTY_PHONE_CHANGES_PER_HOUR} times in an hour. Please try again later.` : null;

/** What the security event log says: the dormitory, and whether a number was set or taken off. Never the number. */
export const dutyPhoneDetail = (dormitoryName: string, phone: string): string =>
  `Duty telephone number of "${dormitoryName}" ${phone ? "set" : "removed"}.`;

/** A number as the address of a telephone link: "tel:+37060000000". Only digits and a "+" at the start are kept. */
export const telHref = (phone: string): string => `tel:${phone.trim().startsWith("+") ? "+" : ""}${phone.replace(/\D/g, "")}`;

/** What the public page gets about one dormitory: its name and its duty number. */
export type DutyNumber = { dormitory: string; phone: string };
/** What the administrator's editor gets: every dormitory in use, with or without a number, and who set it. */
export type DutyPhoneForAdmin = { dormitoryId: string; dormitoryName: string; phone: string | null; setAt: string | null; setByName: string | null };

/**
 * The numbers for the public page: the dormitories in use that have a duty
 * number, by name. Only the name and the number leave this function.
 */
export function publicNumbers(dormitories: readonly { name?: string | null; active?: boolean | null; dutyPhone?: string | null }[]): DutyNumber[] {
  return dormitories
    .filter((d) => d.active !== false && !!d.name?.trim() && !!d.dutyPhone?.trim())
    .map((d) => ({ dormitory: d.name!.trim(), phone: d.dutyPhone!.trim() }))
    .sort((a, b) => a.dormitory.localeCompare(b.dormitory));
}
