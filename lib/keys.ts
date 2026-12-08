/**
 * Keys (Group D of the owner's order of 2026-12-07, item 12). Pure (no
 * Appwrite, no Next.js, no React) so every rule can be unit tested.
 * Module document: docs/keys.md.
 *
 * The simple version: every bed has one key. The warden of the dormitory
 * hands it over to the student of that bed, takes it back, and gives a
 * replacement when it is lost. What happened is a list of events that is
 * only added to; where a key is today is worked out from the newest event
 * of its bed and is not stored. A replacement makes a fee, which the
 * student reads on the Payments page and only an administrator marks as
 * paid or cancels with a reason.
 */
import { z } from "zod";
import type { Actor } from "./access";
import { SETTINGS } from "./settings";

export const KEY_EVENT_TYPES = ["handed-over", "taken-back", "replaced"] as const;
export type KeyEventType = (typeof KEY_EVENT_TYPES)[number];

/** What a student pays for a replaced key, in whole cents (lib/settings.ts). */
export const KEY_REPLACEMENT_FEE_CENTS = SETTINGS.keyReplacementFeeCents;
export const KEY_CHANGES_PER_HOUR = SETTINGS.keyChangesPerHour;
export const KEY_CHANGE_WINDOW_MS = 60 * 60 * 1000;
/** How many of the newest events the warden's page lists. */
export const KEY_HISTORY_SHOWN = 20;
export const KEY_FEE_REASON_MIN = 3;
export const KEY_FEE_REASON_MAX = 200;
/** How many fees an administrator can mark as paid or cancel in any 60 minutes. */
export const KEY_FEE_MARKS_PER_HOUR = 60;

const id = (what: string) => z.string({ message: `Choose ${what}.` }).regex(/^[A-Za-z0-9._-]{1,36}$/, `Choose ${what}.`);

/**
 * What the warden's page sends. The student is chosen by the ID of their
 * stay in that room, never by the ID of an account.
 */
export const keyActionSchema = z.discriminatedUnion("action", [
  z.object({ action: z.literal("hand-over"), bedId: id("the bed"), allocationId: id("the student") }),
  z.object({ action: z.literal("take-back"), bedId: id("the bed") }),
  z.object({ action: z.literal("replace"), bedId: id("the bed") }),
], { message: "Unknown action." });
export type KeyAction = z.infer<typeof keyActionSchema>;

/** Only a warden who has a dormitory handles its keys. */
export const canRunKeys = (actor: Actor): boolean => actor.role === "warden" && !!actor.dormitoryId;
/** A student reads their own fees; an administrator reads all of them. */
export const canSeeKeyFees = (actor: Actor): boolean => actor.role === "student" || actor.role === "admin";
/** Only an administrator marks a fee as paid or cancels it. The warden does not handle money. */
export const canMarkKeyFee = (actor: Actor): boolean => actor.role === "admin";

export type KeyEvent = { bedId: string; type: string; studentId: string; copy: number; createdAt: string };
/** Where the key of one bed is: with a student (since when) or at the office, and which copy it is. */
export type KeyState = { holderId: string | null; copy: number; since: string | null };

const moment = (iso: string): number => new Date(iso).getTime();

/** Where a key is, from the events of its bed in any order. No event: the first copy is at the office. */
export function keyStateOf(events: readonly KeyEvent[]): KeyState {
  let newest: KeyEvent | null = null;
  for (const event of events) if (!newest || moment(event.createdAt) >= moment(newest.createdAt)) newest = event;
  if (!newest) return { holderId: null, copy: 1, since: null };
  // After a replacement the student holds the new copy.
  return newest.type === "taken-back" ? { holderId: null, copy: newest.copy, since: null } : { holderId: newest.studentId, copy: newest.copy, since: newest.createdAt };
}

/** The state of every bed that has events, by the ID of the bed. */
export function keyStatesByBed(events: readonly KeyEvent[]): Map<string, KeyState> {
  const byBed = new Map<string, KeyEvent[]>();
  for (const event of events) byBed.set(event.bedId, [...(byBed.get(event.bedId) ?? []), event]);
  return new Map([...byBed].map(([bedId, list]) => [bedId, keyStateOf(list)]));
}

/**
 * Who can get the key of a bed: the student whose stay has this bed. When
 * nobody has this bed, the students of the room who have no bed chosen
 * yet. A student who has another bed gets the key of that bed.
 */
export function receiversOf<T extends { bedId: string | null }>(bedId: string, residents: readonly T[]): T[] {
  const own = residents.filter((resident) => resident.bedId === bedId);
  return own.length > 0 ? own : residents.filter((resident) => resident.bedId === null);
}

/** Why the key cannot be handed over, or null. */
export function handOverProblem(state: KeyState, facts: { livesInRoom: boolean; mayReceive: boolean; holdsAnotherKey: boolean }): string | null {
  if (state.holderId) return "This key is already with a student. Take it back first.";
  if (!facts.livesInRoom) return "This student does not live in this room today.";
  if (!facts.mayReceive) return "This bed belongs to another student.";
  if (facts.holdsAnotherKey) return "This student already has a key. Take it back first.";
  return null;
}

/** Why the key cannot be taken back or replaced, or null: both need a student who has it. */
export function withStudentProblem(state: KeyState, action: "take-back" | "replace"): string | null {
  if (state.holderId) return null;
  return action === "take-back" ? "This key is at the office. There is nothing to take back." : "This key is at the office. A replacement is given to the student who lost the key.";
}

/** The event that a change writes: its type, the student and the copy of the key. */
export function nextKeyEvent(state: KeyState, action: KeyAction["action"], studentId: string): { type: KeyEventType; studentId: string; copy: number } {
  if (action === "hand-over") return { type: "handed-over", studentId, copy: state.copy };
  if (action === "take-back") return { type: "taken-back", studentId, copy: state.copy };
  return { type: "replaced", studentId, copy: state.copy + 1 };
}

export const keyLimitProblem = (changesInLastHour: number): string | null =>
  changesInLastHour >= KEY_CHANGES_PER_HOUR ? `At most ${KEY_CHANGES_PER_HOUR} key changes can be made in an hour. Please try again later.` : null;
export const feeMarkLimitProblem = (marksInLastHour: number): string | null =>
  marksInLastHour >= KEY_FEE_MARKS_PER_HOUR ? `At most ${KEY_FEE_MARKS_PER_HOUR} key fees can be marked in an hour. Please try again later.` : null;

/** "Room 204, bed A". */
export const keyPlace = (roomNumber: string, bedLetter: string): string => `Room ${roomNumber}, bed ${bedLetter}`;

/** What the security event log says: the room, the bed and the copy. Never a name. */
export function keyDetail(type: KeyEventType, place: string, copy: number): string {
  const what = type === "handed-over" ? "handed over" : type === "taken-back" ? "taken back" : "replaced after a loss";
  return `Key of ${place} ${what} (copy ${copy}).`;
}

/* ------------------------------------------------------------------ */
/* The replacement fee                                                 */
/* ------------------------------------------------------------------ */

const reason = z.string({ message: "Write the reason." }).trim()
  .min(KEY_FEE_REASON_MIN, `The reason must be at least ${KEY_FEE_REASON_MIN} characters.`)
  .max(KEY_FEE_REASON_MAX, `The reason must be at most ${KEY_FEE_REASON_MAX} characters.`);

export const keyFeeActionSchema = z.discriminatedUnion("action", [
  z.object({ action: z.literal("paid") }),
  z.object({ action: z.literal("cancel"), reason }),
], { message: "Unknown action." });
export type KeyFeeAction = z.infer<typeof keyFeeActionSchema>;

export type KeyFeeState = "open" | "paid" | "cancelled";
export const keyFeeStateOf = (fee: { paidAt: string | null; cancelledAt: string | null }): KeyFeeState => (fee.cancelledAt ? "cancelled" : fee.paidAt ? "paid" : "open");

/** Why this fee cannot be marked, or null. A fee is decided once. */
export function keyFeeProblem(fee: { paidAt: string | null; cancelledAt: string | null }): string | null {
  const state = keyFeeStateOf(fee);
  return state === "paid" ? "This fee is already marked as paid." : state === "cancelled" ? "This fee is already cancelled." : null;
}

export const keyFeeDetail = (action: KeyFeeAction["action"], amountCents: number): string =>
  `Key replacement fee of ${(amountCents / 100).toFixed(2)} EUR ${action === "paid" ? "marked as paid" : "cancelled, with a reason"}.`;

/* ------------------------------------------------------------------ */
/* What the pages get                                                  */
/* ------------------------------------------------------------------ */

/** A student the key of a bed can be handed to: the ID of their stay and their name. */
export type KeyReceiver = { allocationId: string; name: string | null };
export type KeyBedView = { bedId: string; letter: string; holderName: string | null; withStudent: boolean; since: string | null; copy: number; receivers: KeyReceiver[] };
export type KeyRoomView = { roomId: string; number: string; beds: KeyBedView[] };
export type KeyEventView = { id: string; type: KeyEventType; place: string; studentName: string | null; copy: number; at: string };
export type KeyBoard = { dormitory: string; feeCents: number; rooms: KeyRoomView[]; withStudents: number; atOffice: number; recent: KeyEventView[] };

/** A fee as the student reads it: no ID of any account. */
export type MyKeyFee = { id: string; place: string; amountCents: number; createdAt: string; state: KeyFeeState; paidAt: string | null; cancelledAt: string | null; cancelReason: string | null };
/** A fee as the office reads it: with the student's name. */
export type OfficeKeyFee = MyKeyFee & { studentName: string | null };
export type KeyFees<T> = { fees: T[]; openCents: number };

export const openCentsOf = (fees: readonly { amountCents: number; state: KeyFeeState }[]): number => fees.filter((fee) => fee.state === "open").reduce((sum, fee) => sum + fee.amountCents, 0);
