/**
 * Where a fault is: at the resident's own bed, in their room as a whole, or
 * in a shared area of their dormitory. Pure (no Appwrite, no Next.js, no
 * React) so every rule can be unit tested.
 *
 * The shared areas are the list the neighbour notices already use, so the
 * two parts of the application speak of the same places.
 *
 * The dormitory, the room and the bed are never chosen by the resident:
 * they are where the resident lives today, taken from the server's own
 * records. A resident can therefore not report a fault in another
 * dormitory, another room or at somebody else's bed.
 */
import { z } from "zod";
import { NOTICE_AREA_LABEL, NOTICE_AREA_VALUES, type NoticeArea } from "./neighbour";

/** "bed" was added in Phase 4 of the upgrade. It is a place inside the resident's room, so everything about entering the room applies to it. */
export const LOCATION_VALUES = ["bed", "room", "shared"] as const;
export type LocationType = (typeof LOCATION_VALUES)[number];

export const FAULT_AREA_VALUES = NOTICE_AREA_VALUES;
export type FaultArea = NoticeArea;

export const LOCATION_LABEL: Record<LocationType, string> = { bed: "My bed area", room: "The whole room", shared: "A shared area" };

/** The two fields of the report form. A report without them is about the resident's room, as every report was before module B5. */
export const locationFields = {
  location: z.enum(LOCATION_VALUES, { message: "Say whether the fault is at your bed, in your room or in a shared area." }).optional().default("room"),
  area: z.enum(FAULT_AREA_VALUES, { message: "Choose a valid shared area." }).nullish(),
};

export type LocationInput = { location: LocationType; area?: FaultArea | null };

/** Why this combination cannot be accepted, or null. A shared area must be named. */
export function locationProblem(input: LocationInput): string | null {
  if (input.location === "shared" && !input.area) return "Choose the shared area where the fault is.";
  return null;
}

export const NO_BED = "Your bed is not set yet, so choose \"The whole room\". The dormitory office sets your bed.";

/**
 * "My bed area" needs a bed. `bedLetter` is the letter of the bed the
 * resident has today in the server's records, or null. Returns the problem,
 * or null.
 */
export const bedProblem = (location: LocationType, bedLetter: string | null | undefined): string | null => (location === "bed" && !bedLetter ? NO_BED : null);

/** What is stored. For a fault in the room, or at the resident's bed in it, no area is kept, whatever was sent. */
export function storedLocation(input: LocationInput): { locationType: LocationType; area: FaultArea | null } {
  if (input.location === "shared") return { locationType: "shared", area: input.area ?? null };
  return { locationType: input.location === "bed" ? "bed" : "room", area: null };
}

/**
 * The bed letter that is stored with a report: only for "my bed area", and
 * only the letter the server read from its own records. For every other
 * place it is null, whatever letter is passed in.
 */
export const storedBed = (location: LocationType, bedLetter: string | null | undefined): string | null => (location === "bed" && bedLetter ? bedLetter : null);

/** The parts of a stored report these rules need. Reports from before B5 have none of the three last fields. */
export type Located = { dormitory: string; roomNumber: string; locationType?: string | null; area?: string | null; bedLetter?: string | null };

/** True for a fault in a shared area. Anything else, also a missing or unknown value, is treated as the resident's room: the stricter case for entering. */
export const isSharedArea = (report: Pick<Located, "locationType" | "area">): boolean => report.locationType === "shared" && !!report.area;

/** The letter of the bed the fault is at, or null: only for "my bed area" with a known bed. */
export const bedOf = (report: Pick<Located, "locationType" | "bedLetter">): string | null => (report.locationType === "bed" && report.bedLetter ? report.bedLetter : null);

export const areaLabel = (area: string | null | undefined): string => NOTICE_AREA_LABEL[area as FaultArea] ?? "Shared area";

/** The place of the fault as shown to staff: "Dormitory A, room 204", "Dormitory A, room 204, bed B" or "Dormitory A, kitchen (shared area)". */
export function placeLabel(report: Located): string {
  if (isSharedArea(report)) {
    const known = NOTICE_AREA_LABEL[report.area as FaultArea];
    return known ? `${report.dormitory}, ${known.toLowerCase()} (shared area)` : `${report.dormitory}, shared area`;
  }
  const bed = bedOf(report);
  return `${report.dormitory}, room ${report.roomNumber}${bed ? `, bed ${bed}` : ""}`;
}

/** The same, short, for a line in a list: "Room 204", "Room 204, bed B" or "Kitchen". */
export function placeShort(report: Located): string {
  if (isSharedArea(report)) return areaLabel(report.area);
  const bed = bedOf(report);
  return `Room ${report.roomNumber}${bed ? `, bed ${bed}` : ""}`;
}
