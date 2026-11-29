/**
 * Beds: who sleeps where inside a room, how full the dormitories are, and
 * which rooms keep having the same fault. Pure (no Appwrite, no React), so
 * every rule has a unit test. Phase 2 of the upgrade (docs/rooms-and-beds.md).
 *
 * A resident is still given a ROOM for a period (lib/accommodation.ts); that
 * decides which dormitory they belong to and is unchanged. A bed is a second,
 * smaller choice inside that room, made by hand by the administrator
 * (decision D58). A resident who has a room and no bed yet still fills one
 * place of the room.
 *
 * Nothing here is typed in or stored as a number: free beds, occupancy and
 * the marks for faults are all worked out from the rows.
 */
import { z } from "zod";
import { allocationState, holdsPlace, periodsOverlap, type Allocation, type Day, type Period, type RoomStatus } from "./accommodation";
import { bedLetters } from "./bed-plan";
import { isActiveStatus } from "./maintenance";
import { SETTINGS } from "./settings";

export type Bed = {
  id: string;
  roomId: string;
  dormitoryId: string;
  letter: string;
  blocked: boolean;
  blockedReason: string | null;
  /** False for a bed that was retired when its room got fewer places. */
  active: boolean;
};

/** A stay in a room, with the bed chosen for it (null: no bed chosen yet). */
export type Stay = Pick<Allocation, "id" | "residentId" | "roomId" | "status" | "startDate" | "endDate"> & { bedId: string | null };

/* ------------------------------------------------------------------ */
/* The state of one bed                                                */
/* ------------------------------------------------------------------ */

export type BedState = "free" | "occupied" | "blocked";

/** The stay of the resident who sleeps in this bed today, or null. */
export const holderOf = (bed: Pick<Bed, "id">, stays: readonly Stay[], on: Day): Stay | null =>
  stays.find((stay) => stay.bedId === bed.id && allocationState(stay, on) === "current") ?? null;

/** A bed with a resident is shown as occupied even if it is also marked blocked: a person is never hidden. */
export function bedStateOf(bed: Pick<Bed, "id" | "blocked">, stays: readonly Stay[], on: Day): BedState {
  if (holderOf(bed, stays, on)) return "occupied";
  return bed.blocked ? "blocked" : "free";
}

/** True when a stay that holds a place now or later has this bed. */
const hasResident = (bed: Pick<Bed, "id">, stays: readonly Stay[], on: Day, exceptStayId?: string): boolean =>
  stays.some((stay) => stay.id !== exceptStayId && stay.bedId === bed.id && holdsPlace(stay, on));

/* ------------------------------------------------------------------ */
/* Choosing, blocking and retiring a bed                               */
/* ------------------------------------------------------------------ */

export const NOT_A_BED_OF_THIS_ROOM = "Choose a bed of this room.";

/**
 * Why this bed cannot be given to a stay for its period, or null when it
 * can. `stays` must hold every stay of the room that is not over. The server
 * calls this while holding the room's lock, so two requests cannot both get
 * the same bed.
 */
export function bedChoiceProblem(
  bed: Bed | null,
  room: { id: string },
  stays: readonly Stay[],
  wanted: Period & { stayId?: string },
  on: Day,
): string | null {
  if (!bed || bed.roomId !== room.id || !bed.active) return NOT_A_BED_OF_THIS_ROOM;
  if (bed.blocked) return `Bed ${bed.letter} is blocked.`;
  const taken = stays.some((stay) => stay.id !== wanted.stayId && stay.bedId === bed.id && holdsPlace(stay, on) && periodsOverlap(stay, wanted));
  return taken ? `Bed ${bed.letter} is taken in that period.` : null;
}

const MOVE_FIRST = (letter: string) => `Bed ${letter} has a resident. Move the resident to another bed first.`;

/** Why a bed cannot be blocked, or null. A bed with a resident, now or coming, is not blocked under them. */
export function blockProblem(bed: Bed, stays: readonly Stay[], on: Day): string | null {
  if (!bed.active) return NOT_A_BED_OF_THIS_ROOM;
  return hasResident(bed, stays, on) ? MOVE_FIRST(bed.letter) : null;
}

/**
 * Why a room cannot go down to `places` places, or null. The beds beyond
 * the new number would be retired, and a bed with a resident cannot be.
 * (That the room keeps enough places for its residents is a separate rule,
 * `capacityProblem` in lib/accommodation.ts.)
 */
export function retireProblem(places: number, beds: readonly Bed[], stays: readonly Stay[], on: Day): string | null {
  const kept = bedLetters(places);
  const blocking = beds.find((bed) => bed.active && !kept.includes(bed.letter) && hasResident(bed, stays, on));
  return blocking ? MOVE_FIRST(blocking.letter) : null;
}

export const blockInputSchema = z
  .object({
    blocked: z.boolean({ message: "Say whether the bed is blocked." }),
    reason: z.string().trim().max(200, "The reason must be at most 200 characters.").nullish(),
  })
  .refine((input) => !input.blocked || (input.reason ?? "").length >= 3, "Say in a few words why the bed is blocked.");

export const bedChoiceInputSchema = z.object({
  // null takes the resident out of their bed: they keep the room and have no bed chosen.
  bedId: z.string().regex(/^[A-Za-z0-9._-]{1,36}$/, NOT_A_BED_OF_THIS_ROOM).nullable(),
});

/* ------------------------------------------------------------------ */
/* How full                                                            */
/* ------------------------------------------------------------------ */

/** What the numbers need to know about one room on one day. */
export type RoomBeds = {
  status: RoomStatus;
  /** Beds in use (not retired). */
  places: number;
  /** Beds marked blocked that have no resident. */
  blocked: number;
  /** Residents living in the room today, with or without a bed chosen. */
  filled: number;
};

export function roomBedsOf(status: RoomStatus, beds: readonly Bed[], stays: readonly Stay[], on: Day): RoomBeds & { withoutBed: number } {
  const inUse = beds.filter((bed) => bed.active);
  const living = stays.filter((stay) => allocationState(stay, on) === "current");
  return {
    status,
    places: inUse.length,
    blocked: inUse.filter((bed) => bedStateOf(bed, stays, on) === "blocked").length,
    filled: living.length,
    withoutBed: living.filter((stay) => !inUse.some((bed) => bed.id === stay.bedId)).length,
  };
}

/**
 * Free beds of a room: beds a new resident could be given today. A closed
 * room and a room under repair have none. A resident without a chosen bed
 * still takes one.
 */
export const freeBedsOf = (room: RoomBeds): number => (room.status === "available" ? Math.max(0, room.places - room.blocked - room.filled) : 0);

export type Occupancy = { rooms: number; beds: number; filled: number; free: number; blocked: number; percent: number };

/** The numbers for a set of rooms. Closed rooms are left out: they are not part of what the dormitory offers. */
export function occupancyOf(rooms: readonly RoomBeds[]): Occupancy {
  const open = rooms.filter((room) => room.status !== "closed");
  const beds = open.reduce((sum, room) => sum + room.places, 0);
  const filled = open.reduce((sum, room) => sum + Math.min(room.filled, room.places), 0);
  return {
    rooms: open.length,
    beds,
    filled,
    free: open.reduce((sum, room) => sum + freeBedsOf(room), 0),
    blocked: open.reduce((sum, room) => sum + room.blocked, 0),
    percent: beds ? Math.round((filled / beds) * 100) : 0,
  };
}

export type TypeRow = Occupancy & { roomTypeId: string; name: string };

/** One line per room type, by name. */
export function occupancyByType(rooms: readonly (RoomBeds & { roomTypeId: string; roomTypeName: string })[]): TypeRow[] {
  const ids = [...new Set(rooms.map((room) => room.roomTypeId))];
  return ids
    .map((roomTypeId) => {
      const ofType = rooms.filter((room) => room.roomTypeId === roomTypeId);
      return { roomTypeId, name: ofType[0]?.roomTypeName ?? "", ...occupancyOf(ofType) };
    })
    .filter((row) => row.rooms > 0)
    .sort((a, b) => a.name.localeCompare(b.name));
}

/* ------------------------------------------------------------------ */
/* Finding rooms                                                       */
/* ------------------------------------------------------------------ */

export type RoomFilter = { dormitoryId?: string; roomTypeId?: string; freeBed?: boolean; q?: string };

/** Does a room pass the filters of the page? The search looks at the room number, the name of the dormitory and the names of the residents. */
export function roomMatches(
  room: RoomBeds & { dormitoryId: string; roomTypeId: string; number: string; residentNames: readonly string[]; dormitoryName?: string },
  filter: RoomFilter,
): boolean {
  if (filter.dormitoryId && room.dormitoryId !== filter.dormitoryId) return false;
  if (filter.roomTypeId && room.roomTypeId !== filter.roomTypeId) return false;
  if (filter.freeBed && freeBedsOf(room) === 0) return false;
  const q = (filter.q ?? "").trim().toLowerCase();
  if (!q) return true;
  return [room.number, room.dormitoryName ?? "", ...room.residentNames].some((text) => text.toLowerCase().includes(q));
}

/**
 * The number of beds a room of this type usually has, for filling in the
 * form and for the words "2 beds" beside a type. Taken from the rooms of
 * the type that exist: the number most of them have. A type without rooms
 * is read from its name (single, double, triple, quad). Null when neither
 * says anything. This only suggests: the administrator sets the number,
 * and the server stores what was sent.
 */
export function usualPlaces(typeName: string, placesOfRooms: readonly number[]): number | null {
  if (placesOfRooms.length) {
    const counts = new Map<number, number>();
    for (const places of placesOfRooms) counts.set(places, (counts.get(places) ?? 0) + 1);
    return [...counts].sort((a, b) => b[1] - a[1] || a[0] - b[0])[0][0];
  }
  const words: [RegExp, number][] = [[/\b(single|one)\b/i, 1], [/\b(double|twin|two)\b/i, 2], [/\b(triple|three)\b/i, 3], [/\b(quad|four)\b/i, 4]];
  return words.find(([word]) => word.test(typeName))?.[1] ?? null;
}

/** Room types in the order people expect: the fewest beds first (single, double, triple), then by name. A type nothing is known about comes last. */
export function byUsualPlaces<T extends { name: string }>(types: readonly T[], placesOf: (type: T) => number | null): T[] {
  return [...types].sort((a, b) => (placesOf(a) ?? Number.MAX_SAFE_INTEGER) - (placesOf(b) ?? Number.MAX_SAFE_INTEGER) || a.name.localeCompare(b.name));
}

/* ------------------------------------------------------------------ */
/* Faults that come back                                               */
/* ------------------------------------------------------------------ */

/** What these rules need of a fault report. */
export type FaultMark = {
  roomId: string | null;
  dormitoryId: string | null;
  category: string;
  status: string;
  locationType: string | null;
  area: string | null;
  createdAt: string;
};

const DAY_MS = 24 * 60 * 60 * 1000;
const isShared = (fault: FaultMark): boolean => fault.locationType === "shared";
const isRecent = (fault: FaultMark, now: Date): boolean => new Date(fault.createdAt).getTime() > now.getTime() - SETTINGS.repeatFaultDays * DAY_MS;

/** The categories reported more than once among these faults. */
const repeated = (faults: readonly FaultMark[]): string[] => {
  const counts = new Map<string, number>();
  for (const fault of faults) counts.set(fault.category, (counts.get(fault.category) ?? 0) + 1);
  return [...counts].filter(([, count]) => count > 1).map(([category]) => category).sort();
};

export type RoomFaults = { open: number; recent: number; repeat: string[] };

/**
 * For every room with a fault: how many are not finished, how many were
 * reported in the last 60 days, and which kinds of fault were reported
 * there more than once in that time (the "repeat fault" of the upgrade
 * document). Faults in shared areas are not counted against a room.
 */
export function faultsByRoom(faults: readonly FaultMark[], now: Date): Map<string, RoomFaults> {
  const byRoom = new Map<string, FaultMark[]>();
  for (const fault of faults) {
    if (isShared(fault) || !fault.roomId) continue;
    byRoom.set(fault.roomId, [...(byRoom.get(fault.roomId) ?? []), fault]);
  }
  const result = new Map<string, RoomFaults>();
  for (const [roomId, list] of byRoom) {
    const recent = list.filter((fault) => isRecent(fault, now));
    const marks = { open: list.filter((fault) => isActiveStatus(fault.status)).length, recent: recent.length, repeat: repeated(recent) };
    if (marks.open || marks.recent) result.set(roomId, marks);
  }
  return result;
}

export type SharedAreaRow = { dormitoryId: string; area: string; open: number; recent: number; repeat: string[] };

/** The same for the shared areas: one line per dormitory and area that has an unfinished fault or a report in the last 60 days. */
export function faultsBySharedArea(faults: readonly FaultMark[], now: Date): SharedAreaRow[] {
  const byPlace = new Map<string, FaultMark[]>();
  for (const fault of faults) {
    if (!isShared(fault) || !fault.dormitoryId || !fault.area) continue;
    const key = `${fault.dormitoryId}\n${fault.area}`;
    byPlace.set(key, [...(byPlace.get(key) ?? []), fault]);
  }
  return [...byPlace]
    .map(([key, list]) => {
      const [dormitoryId, area] = key.split("\n");
      const recent = list.filter((fault) => isRecent(fault, now));
      return { dormitoryId, area, open: list.filter((fault) => isActiveStatus(fault.status)).length, recent: recent.length, repeat: repeated(recent) };
    })
    .filter((row) => row.open || row.recent)
    .sort((a, b) => a.dormitoryId.localeCompare(b.dormitoryId) || a.area.localeCompare(b.area));
}

/* ------------------------------------------------------------------ */
/* Adding a range of rooms                                             */
/* ------------------------------------------------------------------ */

/** The most rooms one request may add. */
export const MAX_ROOMS_IN_RANGE = 50;

/**
 * The room numbers from `from` to `to`, both included, for example 401 to
 * 420. Both must be whole numbers written in digits. Leading zeros of the
 * first number are kept ("001" to "003" gives 001, 002, 003).
 */
export function roomNumbersInRange(from: string, to: string): { numbers: string[] } | { problem: string } {
  const [first, last] = [from.trim(), to.trim()];
  if (!/^\d{1,6}$/.test(first) || !/^\d{1,6}$/.test(last)) return { problem: "For a range, the first and the last room number must be whole numbers, for example 401 and 420." };
  const [a, b] = [Number(first), Number(last)];
  if (b < a) return { problem: "The last room number cannot be smaller than the first." };
  if (b - a + 1 > MAX_ROOMS_IN_RANGE) return { problem: `At most ${MAX_ROOMS_IN_RANGE} rooms can be added at once.` };
  const width = first.startsWith("0") ? first.length : 0;
  return { numbers: Array.from({ length: b - a + 1 }, (_, i) => String(a + i).padStart(width, "0")) };
}
