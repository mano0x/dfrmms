/**
 * When a student is usually in the room (the "partly" rows of 11 December
 * 2026, item 7; FR-UX-08). Pure (no Appwrite, no Next.js, no React).
 *
 * A student ticks, for each day of the week, the parts of the day when they
 * are usually in: morning, afternoon, evening. A tick is a short code: the
 * day, 1 (Monday) to 7 (Sunday), and the part, "m", "a" or "e". The ticks
 * are a help for planning a visit, not a promise: the technician of the job
 * and the administrator see them beside the student's own words, and the
 * visit code still decides whether somebody enters.
 */
import { message, type MessageKey, type Messages } from "./messages/en";

export const VISIT_DAYS = [1, 2, 3, 4, 5, 6, 7] as const;
export const VISIT_PARTS = ["m", "a", "e"] as const;
export type VisitPart = (typeof VISIT_PARTS)[number];
/** Every tick there can be: 7 days of 3 parts. */
export const VISIT_SLOTS_MAX = VISIT_DAYS.length * VISIT_PARTS.length;

export const isVisitSlot = (value: unknown): value is string => typeof value === "string" && /^[1-7][mae]$/.test(value);
export const slotOf = (day: number, part: VisitPart): string => `${day}${part}`;

const PART_ORDER: Record<string, number> = { m: 0, a: 1, e: 2 };
const bySlot = (a: string, b: string): number => Number(a[0]) - Number(b[0]) || PART_ORDER[a[1]] - PART_ORDER[b[1]];

/** The ticks as they are stored: each once, by day and part of the day, with commas. Anything that is not a tick is dropped. */
export const slotsToText = (slots: readonly unknown[]): string => [...new Set(slots.filter(isVisitSlot))].sort(bySlot).join(",");
/** The ticks of a stored text. An empty or unknown text has none. */
export const slotsFromText = (stored: unknown): string[] => (typeof stored === "string" ? stored.split(",").map((s) => s.trim()).filter(isVisitSlot).sort(bySlot) : []);

/** The ticks in words, by day: "Mon: morning, evening; Wed: afternoon". Empty when there is none. */
export function slotsLabel(slots: readonly string[], messages: Messages): string {
  const t = (key: MessageKey) => message(key, {}, messages);
  const clean = slotsFromText(slotsToText(slots));
  return VISIT_DAYS
    .map((day) => ({ day, parts: clean.filter((slot) => Number(slot[0]) === day).map((slot) => t(`slots.part.${slot[1] as VisitPart}`)) }))
    .filter((line) => line.parts.length > 0)
    .map((line) => `${t(`cleaning.day.${line.day}`)}: ${line.parts.join(", ")}`)
    .join("; ");
}
