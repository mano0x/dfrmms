/**
 * Which beds a room has. Pure, and free of imports so the one-time script
 * that gives the existing rooms their beds (scripts/beds-create.mjs) can
 * load it with Node directly.
 *
 * A room has a number of places. Its beds are lettered A, B, C and so on,
 * one for each place. Beds are never typed in by hand and never deleted:
 * when a room gets fewer places, the beds that are no longer needed are
 * retired (kept, marked as not in use); when it gets more, they come back.
 */

export const BED_LETTERS = ["A", "B", "C", "D", "E", "F", "G", "H", "I", "J", "K", "L"] as const;
/** The most beds a room can have. The same number as the most places of a room (lib/accommodation.ts). */
export const MAX_BEDS = BED_LETTERS.length;

/** The letters of the beds of a room with this many places. */
export const bedLetters = (places: number): string[] =>
  BED_LETTERS.slice(0, Math.max(0, Math.min(MAX_BEDS, Number.isFinite(places) ? Math.floor(places) : 0)));

/** A short hash of a text, as eight hexadecimal digits (FNV-1a). Not for secrets: only for building row IDs. */
const hash = (text: string, seed: number): string => {
  let h = seed >>> 0;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 16777619) >>> 0;
  }
  return h.toString(16).padStart(8, "0");
};

/**
 * The row ID of a bed. It is worked out from the room and the letter, so
 * creating the same bed twice gives the same ID and the database refuses
 * the second one. Always 22 characters, whatever the room's ID looks like.
 */
export const bedIdOf = (roomId: string, letter: string): string =>
  `bed-${hash(roomId, 2166136261)}${hash(`${roomId}#`, 40389)}-${letter.toLowerCase()}`;

export type StoredBed = { letter: string; active: boolean };
/** What has to happen so that the room's beds in use are exactly the beds for its places. Letters only. */
export type BedPlan = { create: string[]; reactivate: string[]; retire: string[] };

export function planBeds(places: number, existing: readonly StoredBed[]): BedPlan {
  const wanted = bedLetters(places);
  const stored = new Map(existing.map((bed) => [bed.letter, bed]));
  return {
    create: wanted.filter((letter) => !stored.has(letter)),
    reactivate: wanted.filter((letter) => stored.get(letter)?.active === false),
    retire: existing.filter((bed) => bed.active && !wanted.includes(bed.letter)).map((bed) => bed.letter),
  };
}

/** Nothing to do for this room. */
export const planIsEmpty = (plan: BedPlan): boolean => !plan.create.length && !plan.reactivate.length && !plan.retire.length;
