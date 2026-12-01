/**
 * Words for the reports queue: how a stored value, a place and a moment
 * are said in the reader's language. Pure (no Appwrite, no React), so each
 * has a unit test. The texts themselves are in lib/messages.
 */
import { placeParts } from "./admin-today";
import { bedOf } from "./fault-location";
import { message, type MessageKey, type Messages } from "./messages/en";

/** The groups of stored values that have words in the language files. */
export type ValueGroup = "category" | "priority" | "classification" | "area" | "status.staff";

/**
 * The word for a stored value (a category, a priority, the student's
 * choice, a shared area, a status) in the given language. A value without
 * a word is shown as it is stored; no value at all is a dash.
 */
export function valueWord(messages: Messages, group: ValueGroup, value: string | null | undefined): string {
  if (!value) return "—";
  const key = `${group}.${value}`;
  return key in messages ? message(key as MessageKey, {}, messages) : value;
}

/**
 * Where the fault is, in one line: "Dormitory A · Room 204", "Dormitory A ·
 * Room 204, bed B" for a fault at the resident's bed, "Dormitory A ·
 * Kitchen", the dormitory alone when no room is known, or "No location".
 * Never a lone dot.
 */
export function placeLine(messages: Messages, report: { dormitory?: string | null; roomNumber?: string | null; locationType?: string | null; area?: string | null; bedLetter?: string | null }): string {
  const { dormitory, room, area } = placeParts(report);
  if (!dormitory) return message("queue.noLocation", {}, messages);
  if (area) return `${dormitory} · ${valueWord(messages, "area", area)}`;
  if (!room) return dormitory;
  const bed = bedOf(report);
  return `${dormitory} · ${bed ? message("place.roomBed", { number: room, letter: bed }, messages) : message("place.room", { number: room }, messages)}`;
}

/**
 * A moment as people read it, "30 Nov, 14:05", in the dormitory's time
 * zone and the way of the given language. The year is added when it is not
 * this year, so an old report cannot be mistaken for a new one. An
 * unreadable value is a dash.
 */
export function momentLabel(at: Date | string | null | undefined, dateLocale = "en-GB", now: Date = new Date()): string {
  const date = at ? new Date(at) : null;
  if (!date || Number.isNaN(date.getTime())) return "—";
  const yearOf = (d: Date) => new Intl.DateTimeFormat("en-GB", { timeZone: "Europe/Vilnius", year: "numeric" }).format(d);
  return new Intl.DateTimeFormat(dateLocale, {
    timeZone: "Europe/Vilnius", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", hour12: false,
    ...(yearOf(date) !== yearOf(now) ? { year: "numeric" as const } : {}),
  }).format(date);
}
