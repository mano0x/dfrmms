/**
 * Server-side operations on reference data: dormitories, room types, rooms
 * and the allocation of residents to rooms. Each function authorises the
 * caller and applies the rules in lib/accommodation.ts. Server only.
 *
 * Where a resident lives is never stored on the profile. `residenceFor`
 * works it out from the resident's allocations and today's date; every
 * permission decision that depends on the dormitory uses its result.
 *
 * Allocating is the operation where two requests can compete for the last
 * place in a room, or give one resident two rooms. Both are decided by lock
 * rows with fixed IDs, one for the resident and one for the room: the
 * database refuses a second row with the same ID, so only one request at a
 * time checks the capacity and writes. The locks are removed afterwards.
 *
 * Phase 2 of the upgrade adds beds. A room and its beds are written in one
 * transaction; which bed a resident has is a field of their allocation and
 * is changed under the room's lock, so one bed never gets two residents.
 */
import { createHash } from "node:crypto";
import { ID, Query } from "node-appwrite";
import { adminServices } from "../appwrite/server";
import { DATABASE_ID, TABLES } from "../appwrite/config";
import type { Actor } from "../access";
import {
  CREATION_LIMITS, CREATION_WINDOW_MS, allocationInputSchema, allocationProblem, allocationState, canBeAllocated,
  canCancelAllocation, canManageReferenceData, capacityProblem, dormitoryInputSchema, endProblem, isDay, lockIsStale,
  holdsPlace, overCreationLimit, peakOccupancy, residenceOf, roomInputSchema, roomNumberKey, roomRangeInputSchema, roomStatusOf, roomTypeInputSchema, roomView, sameName,
  startDateProblem, today,
  type Allocation, type AllocationView, type CreationKind, type Dormitory, type OwnAllocationView, type Room, type RoomExtras, type RoomStatus, type RoomType, type RoomView,
} from "../accommodation";
import { bedIdOf, bedLetters, planBeds, type BedPlan } from "../bed-plan";
import { moveInputSchema } from "../students";
import {
  NOT_A_BED_OF_THIS_ROOM, bedChoiceInputSchema, bedChoiceProblem, bedStateOf, blockInputSchema, blockProblem, faultsByRoom, faultsBySharedArea, holderOf, retireProblem, roomNumbersInRange,
  type Bed, type BedState, type FaultMark, type SharedAreaRow,
} from "../beds";
import { currentNames } from "./names";
import { HttpError } from "./http";
import { inTransaction } from "./transaction";
import { notify } from "./notifications";
import { roleFromLabels } from "./session";
import { recordEvent } from "./events";

type Target = { databaseId: string; tableId: string };
const table = (tableId: string): Target => ({ databaseId: DATABASE_ID, tableId });
const dormitoryTable = table(TABLES.dormitories);
const roomTypeTable = table(TABLES.roomTypes);
const roomTable = table(TABLES.rooms);
const allocationTable = table(TABLES.allocations);
const bedTable = table(TABLES.beds);
const reportTable = table(TABLES.reports);
const lockTable = table(TABLES.allocationLocks);
const profileTable = table(TABLES.users);

const KIND_TABLE: Record<CreationKind, string> = {
  dormitories: TABLES.dormitories, roomTypes: TABLES.roomTypes, rooms: TABLES.rooms, allocations: TABLES.allocations,
};

/* eslint-disable @typescript-eslint/no-explicit-any */
const toDormitory = (row: any): Dormitory => ({
  id: row.$id, name: row.name, address: row.address ?? null, latitude: row.latitude ?? null, longitude: row.longitude ?? null, active: row.active !== false,
});
const toRoomType = (row: any): RoomType => ({ id: row.$id, name: row.name, active: row.active !== false });
const toRoom = (row: any): Room & RoomExtras => ({
  id: row.$id, dormitoryId: row.dormitoryId, number: row.number, floor: row.floor ?? null, roomTypeId: row.roomTypeId,
  capacity: Number(row.capacity), needsReview: row.needsReview === true, active: row.active !== false,
  status: roomStatusOf({ active: row.active !== false, status: row.status }), ownBathroom: row.ownBathroom === true, ownKitchen: row.ownKitchen === true, note: row.note ?? null,
});
/** An allocation as stored, with the bed chosen for it (null: none chosen). */
type StoredAllocation = Allocation & { bedId: string | null };
const toAllocation = (row: any): StoredAllocation => ({
  id: row.$id, residentId: row.residentId, roomId: row.roomId, dormitoryId: row.dormitoryId, startDate: row.startDate,
  endDate: row.endDate ?? null, status: row.status, rentOverrideCents: row.rentOverrideCents ?? null, bedId: row.bedId ?? null,
});
const toBed = (row: any): Bed => ({
  id: row.$id, roomId: row.roomId, dormitoryId: row.dormitoryId, letter: row.letter, blocked: row.blocked === true,
  blockedReason: row.blockedReason ?? null, active: row.active !== false,
});
const toFault = (row: any): FaultMark => ({
  roomId: row.roomId ?? null, dormitoryId: row.dormitoryId ?? null, category: row.category, status: row.status,
  locationType: row.locationType ?? null, area: row.area ?? null, createdAt: row.createdAt,
});

/** Every row of a table that matches the queries, read page by page. */
async function allRows(target: Target, queries: string[] = []): Promise<any[]> {
  const { tablesDB } = adminServices();
  const rows: any[] = [];
  for (let cursor: string | null = null; ; ) {
    const page: { rows: any[] } = await tablesDB.listRows({ ...target, queries: [...queries, Query.limit(100), ...(cursor ? [Query.cursorAfter(cursor)] : [])] });
    rows.push(...page.rows);
    if (page.rows.length < 100) return rows;
    cursor = page.rows[page.rows.length - 1].$id;
  }
}

/** Validate a request body with a Zod schema; the first problem becomes the error message. */
function parse<T>(schema: { safeParse: (v: unknown) => any }, body: unknown): T {
  const parsed = schema.safeParse(body);
  if (!parsed.success) throw new HttpError(400, parsed.error.issues[0]?.message ?? "Invalid request.");
  return parsed.data as T;
}
/* eslint-enable @typescript-eslint/no-explicit-any */

const isConflict = (err: unknown) => (err as { code?: number })?.code === 409;

function requireAdmin(actor: Actor) {
  if (!canManageReferenceData(actor)) throw new HttpError(403, "You do not have permission to do this.");
}

async function getOr404<T>(target: Target, rowId: string, convert: (row: unknown) => T, what: string): Promise<T> {
  // A value that is not a plain row ID cannot exist; it is answered like any other unknown ID.
  if (!/^[A-Za-z0-9._-]{1,36}$/.test(rowId)) throw new HttpError(404, `${what} not found.`);
  try {
    return convert(await adminServices().tablesDB.getRow({ ...target, rowId }));
  } catch {
    throw new HttpError(404, `${what} not found.`);
  }
}

const liveAllocations = (column: "roomId" | "residentId", value: string) =>
  allRows(allocationTable, [Query.equal(column, value), Query.equal("status", "active")]).then((rows) => rows.map(toAllocation));

/* ------------------------------------------------------------------ */
/* Where a resident lives                                              */
/* ------------------------------------------------------------------ */

export type ResidenceInfo = { dormitoryId: string; roomId: string; allocationId: string; dormitoryName: string; roomNumber: string };

/**
 * The dormitory a resident lives in today, or null. This is what decides
 * which dormitory's notices and free items a resident may see.
 */
export async function currentDormitoryId(residentId: string): Promise<string | null> {
  return residenceOf(await liveAllocations("residentId", residentId), today())?.dormitoryId ?? null;
}

/** The resident's dormitory and room today, with their names, or null when they have no current allocation. */
export async function residenceFor(residentId: string): Promise<ResidenceInfo | null> {
  const residence = residenceOf(await liveAllocations("residentId", residentId), today());
  if (!residence) return null;
  const { tablesDB } = adminServices();
  const [dormitory, room] = await Promise.all([
    tablesDB.getRow({ ...dormitoryTable, rowId: residence.dormitoryId }).catch(() => null),
    tablesDB.getRow({ ...roomTable, rowId: residence.roomId }).catch(() => null),
  ]);
  return { ...residence, dormitoryName: dormitory?.name ?? "", roomNumber: room?.number ?? "" };
}

/**
 * The letter of the bed a resident has today, or null: no room today, no
 * bed chosen for the stay, or a bed that is no longer in use. This is what
 * "my bed area" on a fault report is filled in from (Phase 4): the bed is
 * read from the records here and never taken from a request.
 */
export async function bedLetterOfResident(residentId: string): Promise<string | null> {
  const residence = residenceOf(await liveAllocations("residentId", residentId), today());
  if (!residence) return null;
  const { tablesDB } = adminServices();
  const stay = await tablesDB.getRow({ ...allocationTable, rowId: residence.allocationId }).catch(() => null);
  if (!stay?.bedId) return null;
  const bed = await tablesDB.getRow({ ...bedTable, rowId: stay.bedId }).then(toBed, () => null);
  return bed && bed.active && bed.roomId === residence.roomId ? bed.letter : null;
}

/** Today's dormitory and room of every resident who has one, by account ID. */
export async function allResidences(): Promise<Map<string, ResidenceInfo>> {
  const [allocations, rooms, dormitories] = await Promise.all([
    allRows(allocationTable, [Query.equal("status", "active")]), allRows(roomTable), allRows(dormitoryTable),
  ]);
  const roomNumber = new Map(rooms.map((r) => [r.$id, r.number as string]));
  const dormitoryName = new Map(dormitories.map((d) => [d.$id, d.name as string]));
  const byResident = new Map<string, Allocation[]>();
  for (const a of allocations.map(toAllocation)) byResident.set(a.residentId, [...(byResident.get(a.residentId) ?? []), a]);
  const on = today();
  const result = new Map<string, ResidenceInfo>();
  for (const [residentId, list] of byResident) {
    const residence = residenceOf(list, on);
    if (residence) result.set(residentId, { ...residence, dormitoryName: dormitoryName.get(residence.dormitoryId) ?? "", roomNumber: roomNumber.get(residence.roomId) ?? "" });
  }
  return result;
}

/**
 * Gives stored notices, listings and similar records the current name of
 * their dormitory. The stored name is only a fallback for a record the data
 * migration has not reached.
 */
export async function withDormitoryNames<T extends { dormitory: string; dormitoryId: string | null }>(items: T[]): Promise<T[]> {
  if (!items.some((i) => i.dormitoryId)) return items;
  const names = new Map((await allRows(dormitoryTable)).map((d) => [d.$id as string, d.name as string]));
  return items.map((i) => {
    const name = i.dormitoryId ? names.get(i.dormitoryId) : undefined;
    return name && name !== i.dormitory ? { ...i, dormitory: name } : i;
  });
}

/* ------------------------------------------------------------------ */
/* Reading                                                             */
/* ------------------------------------------------------------------ */

export type ResidentOption = { id: string; name: string; room: string | null };

/** One bed as the administrator's page shows it today. */
export type BedView = { id: string; letter: string; state: BedState; blockedReason: string | null; residentName: string | null; allocationId: string | null };
/** A room with its beds, the residents who have no bed yet, and the marks for faults. */
export type RoomBoardView = RoomView & {
  beds: BedView[];
  withoutBed: { allocationId: string; residentName: string }[];
  /** Faults in this room that are not finished. */
  openFaults: number;
  /** Fault reports about this room in the last 60 days. */
  reports60: number;
  /** Kinds of fault reported in this room more than once in the last 60 days. */
  repeatFaults: string[];
};
export type AccommodationData = {
  today: string;
  dormitories: Dormitory[];
  roomTypes: RoomType[];
  rooms: RoomBoardView[];
  allocations: AllocationView[];
  residents: ResidentOption[];
  /** Shared areas with an unfinished or a repeated fault. */
  sharedAreas: (SharedAreaRow & { dormitoryName: string })[];
};

/** A project where the database step of Phase 2 has not been run has no beds yet: that is "none", not an error. */
const noneIfMissing = (err: unknown): never[] => {
  if ((err as { code?: number })?.code === 404) return [];
  throw err;
};

/** The fault reports the marks need: everything not finished, and everything of the last 60 days. Only the fields of the place and the kind are read. */
const faultMarks = (now: Date): Promise<FaultMark[]> =>
  allRows(reportTable, [
    Query.or([Query.equal("status", ["open", "assigned", "in-progress"]), Query.greaterThan("createdAt", new Date(now.getTime() - 61 * 24 * 60 * 60 * 1000).toISOString())]),
    Query.select(["roomId", "dormitoryId", "category", "status", "locationType", "area", "createdAt"]),
  ]).then((rows) => rows.map(toFault));

/** Everything the administrator's page shows. Administrators only. */
export async function listAccommodation(actor: Actor): Promise<AccommodationData> {
  requireAdmin(actor);
  const now = new Date();
  const [dormitoryRows, typeRows, roomRows, allocationRows, profiles, names, bedRows, faults] = await Promise.all([
    allRows(dormitoryTable), allRows(roomTypeTable), allRows(roomTable), allRows(allocationTable),
    allRows(profileTable, [Query.equal("role", "student")]), currentNames(),
    allRows(bedTable).catch(noneIfMissing), faultMarks(now),
  ]);
  const on = today();
  const beds = bedRows.map(toBed);
  const roomFaults = faultsByRoom(faults, now);
  const dormitories = dormitoryRows.map(toDormitory).sort((a, b) => a.name.localeCompare(b.name));
  const roomTypes = typeRows.map(toRoomType).sort((a, b) => a.name.localeCompare(b.name));
  const rooms = roomRows.map(toRoom);
  const allocations = allocationRows.map(toAllocation);
  const dormitoryName = new Map(dormitories.map((d) => [d.id, d.name]));
  const typeName = new Map(roomTypes.map((t) => [t.id, t.name]));
  const roomById = new Map(rooms.map((r) => [r.id, r]));
  const nameOf = (id: string): string => names.get(id) || profiles.find((p) => p.$id === id)?.name || "Unknown account";

  const views = allocations
    .map((a): AllocationView => ({
      id: a.id, residentId: a.residentId, residentName: nameOf(a.residentId), roomId: a.roomId, roomNumber: roomById.get(a.roomId)?.number ?? "",
      dormitoryId: a.dormitoryId, dormitoryName: dormitoryName.get(a.dormitoryId) ?? "", startDate: a.startDate, endDate: a.endDate, state: allocationState(a, on),
    }))
    .sort((a, b) => b.startDate.localeCompare(a.startDate) || a.residentName.localeCompare(b.residentName));
  const current = new Map(views.filter((v) => v.state === "current").map((v) => [v.residentId, `${v.dormitoryName}, room ${v.roomNumber}`]));

  return {
    today: on,
    dormitories,
    roomTypes,
    rooms: rooms
      .map((r): RoomBoardView => {
        const stays = allocations.filter((a) => a.roomId === r.id);
        const roomBeds = beds.filter((b) => b.roomId === r.id && b.active).sort((a, b) => a.letter.localeCompare(b.letter));
        const marks = roomFaults.get(r.id);
        return {
          ...roomView(r, typeName.get(r.roomTypeId) ?? "", stays, on),
          beds: roomBeds.map((b) => {
            const holder = holderOf(b, stays, on);
            return { id: b.id, letter: b.letter, state: bedStateOf(b, stays, on), blockedReason: b.blocked ? b.blockedReason : null, residentName: holder ? nameOf(holder.residentId) : null, allocationId: holder?.id ?? null };
          }),
          withoutBed: stays
            .filter((s) => allocationState(s, on) === "current" && !roomBeds.some((b) => b.id === s.bedId))
            .map((s) => ({ allocationId: s.id, residentName: nameOf(s.residentId) })),
          openFaults: marks?.open ?? 0,
          reports60: marks?.recent ?? 0,
          repeatFaults: marks?.repeat ?? [],
        };
      })
      .sort((a, b) => (dormitoryName.get(a.dormitoryId) ?? "").localeCompare(dormitoryName.get(b.dormitoryId) ?? "") || a.number.localeCompare(b.number, undefined, { numeric: true })),
    allocations: views,
    residents: profiles.map((p) => ({ id: p.$id as string, name: nameOf(p.$id), room: current.get(p.$id) ?? null })).sort((a, b) => a.name.localeCompare(b.name)),
    sharedAreas: faultsBySharedArea(faults, now).map((row) => ({ ...row, dormitoryName: dormitoryName.get(row.dormitoryId) ?? "" })),
  };
}

/** The caller's own allocations, newest first. A resident reads this also when they have no room now. */
export async function listOwnAllocations(actor: Actor): Promise<OwnAllocationView[]> {
  if (actor.role !== "student") throw new HttpError(403, "You do not have permission to do this.");
  const rows = await allRows(allocationTable, [Query.equal("residentId", actor.id)]);
  if (!rows.length) return [];
  const [rooms, dormitories] = await Promise.all([allRows(roomTable), allRows(dormitoryTable)]);
  const roomNumber = new Map(rooms.map((r) => [r.$id, r.number as string]));
  const dormitoryName = new Map(dormitories.map((d) => [d.$id, d.name as string]));
  const on = today();
  return rows
    .map(toAllocation)
    .map((a) => ({ id: a.id, startDate: a.startDate, endDate: a.endDate, roomNumber: roomNumber.get(a.roomId) ?? "", dormitoryName: dormitoryName.get(a.dormitoryId) ?? "", state: allocationState(a, on) }))
    .sort((a, b) => b.startDate.localeCompare(a.startDate));
}

/* ------------------------------------------------------------------ */
/* Limits and locks                                                    */
/* ------------------------------------------------------------------ */

/** Refuses when the hourly limit is reached, or would be passed by adding `adding` rows at once. */
async function checkCreationLimit(kind: CreationKind, adding = 1) {
  const since = new Date(Date.now() - CREATION_WINDOW_MS).toISOString();
  const { total: stored } = await adminServices().tablesDB.listRows({ ...table(KIND_TABLE[kind]), queries: [Query.greaterThan("createdAt", since), Query.limit(1)] });
  const total = stored + adding - 1;
  if (overCreationLimit(kind, total)) await recordEvent({ type: "rate-limited", outcome: "refused", targetType: kind, detail: `Hourly limit of ${CREATION_LIMITS[kind]} reached.` });
  if (overCreationLimit(kind, total)) throw new HttpError(429, `At most ${CREATION_LIMITS[kind]} can be created in one hour. Please try again later.`);
}

/** Lock row IDs are hashes, so any room or account ID fits the 36 characters of a row ID. */
const lockId = (kind: "room" | "resident", id: string) => createHash("sha256").update(`${kind}:${id}`).digest("hex").slice(0, 32);

async function takeLock(rowId: string, heldBy: string): Promise<boolean> {
  const { tablesDB } = adminServices();
  const create = () => tablesDB.createRow({ ...lockTable, rowId, permissions: [], data: { heldBy, createdAt: new Date().toISOString() } });
  try {
    await create();
    return true;
  } catch (err) {
    if (!isConflict(err)) throw err;
  }
  // A lock left behind by a request that failed half-way is taken over once it is old.
  const lock = await tablesDB.getRow({ ...lockTable, rowId }).catch(() => null);
  if (!lock || !lockIsStale(lock.createdAt)) return false;
  await tablesDB.deleteRow({ ...lockTable, rowId }).catch(() => {});
  try {
    await create();
    return true;
  } catch (err) {
    if (isConflict(err)) return false;
    throw err;
  }
}

/** Run `work` while holding all the given locks; none of it runs if one of them is held by another request. */
async function withLocks<T>(lockIds: string[], heldBy: string, work: () => Promise<T>): Promise<T> {
  const { tablesDB } = adminServices();
  const taken: string[] = [];
  try {
    for (const id of lockIds) {
      if (!(await takeLock(id, heldBy))) throw new HttpError(409, "Another change to this room or resident is being saved. Please try again.");
      taken.push(id);
    }
    return await work();
  } finally {
    for (const id of taken) await tablesDB.deleteRow({ ...lockTable, rowId: id }).catch(() => {});
  }
}

/* ------------------------------------------------------------------ */
/* Dormitories and room types                                          */
/* ------------------------------------------------------------------ */

/** Every change to reference data is written to the security event log, with who made it. */
const referenceChanged = (actor: Actor, targetType: string, targetId: string, detail: string) =>
  recordEvent({ type: "reference-data-changed", outcome: "ok", actorId: actor.id, actorRole: actor.role, targetType, targetId, detail });

type DormitoryFields = { name: string; address?: string | null; latitude?: number | null; longitude?: number | null; active: boolean };
type RoomTypeFields = { name: string; active: boolean };
type RoomFacts = { status?: RoomStatus; ownBathroom: boolean; ownKitchen: boolean; note?: string | null };
type RoomFields = { dormitoryId: string; number: string; floor?: number | null; roomTypeId: string; capacity: number; active: boolean } & RoomFacts;
type RoomRangeFields = { dormitoryId: string; from: string; to: string; floor?: number | null; roomTypeId: string; capacity: number; ownBathroom: boolean; ownKitchen: boolean; underRepair: boolean; note?: string | null };
type AllocationFields = { residentId: string; roomId: string; startDate: string; endDate?: string | null; rentOverrideCents?: number | null; bedId?: string | null };

async function refuseSameName(target: Target, name: string, exceptId: string | null, what: string) {
  const rows = await allRows(target);
  if (rows.some((r) => r.$id !== exceptId && sameName(r.name, name))) throw new HttpError(409, `${what} with this name already exists.`);
}

const dormitoryData = (input: DormitoryFields) => ({
  name: input.name, address: input.address || null, latitude: input.latitude ?? null, longitude: input.longitude ?? null, active: input.active,
});

export async function createDormitory(actor: Actor, body: unknown): Promise<Dormitory> {
  requireAdmin(actor);
  const input = parse<DormitoryFields>(dormitoryInputSchema, body);
  await refuseSameName(dormitoryTable, input.name, null, "A dormitory");
  await checkCreationLimit("dormitories");
  const at = new Date().toISOString();
  try {
    const row = await adminServices().tablesDB.createRow({ ...dormitoryTable, rowId: ID.unique(), permissions: [], data: { ...dormitoryData(input), createdAt: at, updatedAt: at } });
    await referenceChanged(actor, "dormitory", row.$id, "Added.");
    return toDormitory(row);
  } catch (err) {
    if (isConflict(err)) throw new HttpError(409, "A dormitory with this name already exists.");
    throw err;
  }
}

export async function updateDormitory(actor: Actor, dormitoryId: string, body: unknown): Promise<Dormitory> {
  requireAdmin(actor);
  const dormitory = await getOr404(dormitoryTable, dormitoryId, toDormitory, "Dormitory");
  const input = parse<DormitoryFields>(dormitoryInputSchema, body);
  await refuseSameName(dormitoryTable, input.name, dormitory.id, "A dormitory");
  try {
    const row = await adminServices().tablesDB.updateRow({ ...dormitoryTable, rowId: dormitory.id, data: { ...dormitoryData(input), updatedAt: new Date().toISOString() } });
    await referenceChanged(actor, "dormitory", row.$id, "Changed.");
    return toDormitory(row);
  } catch (err) {
    if (isConflict(err)) throw new HttpError(409, "A dormitory with this name already exists.");
    throw err;
  }
}

export async function createRoomType(actor: Actor, body: unknown): Promise<RoomType> {
  requireAdmin(actor);
  const input = parse<RoomTypeFields>(roomTypeInputSchema, body);
  await refuseSameName(roomTypeTable, input.name, null, "A room type");
  await checkCreationLimit("roomTypes");
  try {
    const row = await adminServices().tablesDB.createRow({ ...roomTypeTable, rowId: ID.unique(), permissions: [], data: { name: input.name, active: input.active, createdAt: new Date().toISOString() } });
    await referenceChanged(actor, "room type", row.$id, "Added.");
    return toRoomType(row);
  } catch (err) {
    if (isConflict(err)) throw new HttpError(409, "A room type with this name already exists.");
    throw err;
  }
}

export async function updateRoomType(actor: Actor, roomTypeId: string, body: unknown): Promise<RoomType> {
  requireAdmin(actor);
  const roomType = await getOr404(roomTypeTable, roomTypeId, toRoomType, "Room type");
  const input = parse<RoomTypeFields>(roomTypeInputSchema, body);
  await refuseSameName(roomTypeTable, input.name, roomType.id, "A room type");
  try {
    const row = await adminServices().tablesDB.updateRow({ ...roomTypeTable, rowId: roomType.id, data: { name: input.name, active: input.active } });
    await referenceChanged(actor, "room type", row.$id, "Changed.");
    return toRoomType(row);
  } catch (err) {
    if (isConflict(err)) throw new HttpError(409, "A room type with this name already exists.");
    throw err;
  }
}

/* ------------------------------------------------------------------ */
/* Rooms                                                               */
/* ------------------------------------------------------------------ */

async function roomTypeFor(roomTypeId: string, mustBeActive: boolean): Promise<RoomType> {
  const roomType = await getOr404(roomTypeTable, roomTypeId, toRoomType, "Room type").catch(() => null);
  if (!roomType) throw new HttpError(400, "Choose a room type from the list.");
  if (mustBeActive && !roomType.active) throw new HttpError(400, "This room type is not in use.");
  return roomType;
}

/** The status to store for a room: the one sent, or what the older "in use" switch means. */
const statusFor = (input: { status?: RoomStatus; active: boolean }): RoomStatus => input.status ?? (input.active ? "available" : "closed");

/** The stored fields of a room that an administrator can set. "Closed" and "not active" are kept the same. */
function roomData(input: { number: string; floor?: number | null; capacity: number; active: boolean } & RoomFacts, roomTypeId: string) {
  const status = statusFor(input);
  return {
    number: input.number, numberKey: roomNumberKey(input.number), floor: input.floor ?? null, roomTypeId, capacity: input.capacity, needsReview: false,
    active: status !== "closed", status, ownBathroom: input.ownBathroom, ownKitchen: input.ownKitchen, note: input.note || null,
  };
}

const newBedData = (roomId: string, dormitoryId: string, letter: string, at: string) => ({ roomId, dormitoryId, letter, blocked: false, active: true, createdAt: at, updatedAt: at });

/**
 * Write one room and its beds, one bed for each place, in one transaction:
 * a room never exists without its beds. The unique index on dormitory and
 * room number decides when two requests add the same room.
 */
async function addRoom(dormitory: Dormitory, roomType: RoomType, input: { number: string; floor?: number | null; capacity: number; active: boolean } & RoomFacts): Promise<Room & RoomExtras> {
  const { tablesDB } = adminServices();
  const at = new Date().toISOString();
  const id = ID.unique();
  const data = { dormitoryId: dormitory.id, ...roomData(input, roomType.id), createdAt: at, updatedAt: at };
  await inTransaction(async (transactionId) => {
    await tablesDB.createRow({ ...roomTable, rowId: id, transactionId, permissions: [], data });
    for (const letter of bedLetters(input.capacity)) {
      await tablesDB.createRow({ ...bedTable, rowId: bedIdOf(id, letter), transactionId, permissions: [], data: newBedData(id, dormitory.id, letter, at) });
    }
  });
  return toRoom({ $id: id, ...data });
}

async function usableDormitoryFor(dormitoryId: string): Promise<Dormitory> {
  const dormitory = await getOr404(dormitoryTable, dormitoryId, toDormitory, "Dormitory").catch(() => null);
  if (!dormitory) throw new HttpError(400, "Choose a dormitory from the list.");
  if (!dormitory.active) throw new HttpError(400, "This dormitory is not in use.");
  return dormitory;
}

const ROOM_EXISTS = "This dormitory already has a room with that number.";

export async function createRoom(actor: Actor, body: unknown): Promise<RoomView> {
  requireAdmin(actor);
  const input = parse<RoomFields>(roomInputSchema, body);
  const dormitory = await usableDormitoryFor(input.dormitoryId);
  const roomType = await roomTypeFor(input.roomTypeId, true);
  await checkCreationLimit("rooms");
  try {
    const room = await addRoom(dormitory, roomType, input);
    await referenceChanged(actor, "room", room.id, `Added with ${input.capacity} bed${input.capacity === 1 ? "" : "s"}.`);
    return roomView(room, roomType.name, [], today());
  } catch (err) {
    // The unique index on dormitory and room number decides, also for two simultaneous requests.
    if (isConflict(err)) throw new HttpError(409, ROOM_EXISTS);
    throw err;
  }
}

/**
 * Add the rooms numbered from `from` to `to` on one floor, all of one type
 * and with the same number of places. A number the dormitory already has is
 * skipped and reported, never changed. Administrators only.
 */
export async function createRoomRange(actor: Actor, body: unknown): Promise<{ created: string[]; skipped: string[] }> {
  requireAdmin(actor);
  const input = parse<RoomRangeFields>(roomRangeInputSchema, body);
  const range = roomNumbersInRange(input.from, input.to);
  if ("problem" in range) throw new HttpError(400, range.problem);
  const dormitory = await usableDormitoryFor(input.dormitoryId);
  const roomType = await roomTypeFor(input.roomTypeId, true);
  const taken = new Set((await allRows(roomTable, [Query.equal("dormitoryId", dormitory.id)])).map((row) => row.numberKey as string));
  const wanted = range.numbers.filter((number) => !taken.has(roomNumberKey(number)));
  if (wanted.length) await checkCreationLimit("rooms", wanted.length);

  const created: string[] = [];
  const skipped = range.numbers.filter((number) => taken.has(roomNumberKey(number)));
  for (const number of wanted) {
    try {
      await addRoom(dormitory, roomType, {
        number, floor: input.floor, capacity: input.capacity, active: true, status: input.underRepair ? "under-repair" : "available",
        ownBathroom: input.ownBathroom, ownKitchen: input.ownKitchen, note: input.note,
      });
      created.push(number);
    } catch (err) {
      // Somebody added this number in the meantime: it is there, which is what was asked for.
      if (!isConflict(err)) throw err;
      skipped.push(number);
    }
  }
  await referenceChanged(actor, "dormitory", dormitory.id, `Rooms ${input.from} to ${input.to}: ${created.length} added, ${skipped.length} already there.`);
  return { created, skipped };
}

/** Carry out a plan for the beds of a room inside a transaction: add, bring back, retire. Nothing is deleted. */
async function applyBedPlan(room: Pick<Room, "id" | "dormitoryId">, plan: BedPlan, transactionId: string, at: string) {
  const { tablesDB } = adminServices();
  for (const letter of plan.create) {
    await tablesDB.createRow({ ...bedTable, rowId: bedIdOf(room.id, letter), transactionId, permissions: [], data: newBedData(room.id, room.dormitoryId, letter, at) });
  }
  for (const letter of plan.reactivate) await tablesDB.updateRow({ ...bedTable, rowId: bedIdOf(room.id, letter), transactionId, data: { active: true, updatedAt: at } });
  for (const letter of plan.retire) await tablesDB.updateRow({ ...bedTable, rowId: bedIdOf(room.id, letter), transactionId, data: { active: false, updatedAt: at } });
}

const bedsOfRoom = (roomId: string): Promise<Bed[]> => allRows(bedTable, [Query.equal("roomId", roomId)]).then((rows) => rows.map(toBed));

/** Change a room. It stays in its dormitory. Saving it also confirms a room the data migration created. */
export async function updateRoom(actor: Actor, roomId: string, body: unknown): Promise<RoomView> {
  requireAdmin(actor);
  const room = await getOr404(roomTable, roomId, toRoom, "Room");
  const input = parse<RoomFields>(roomInputSchema, body);
  if (input.dormitoryId !== room.dormitoryId) throw new HttpError(400, "A room cannot be moved to another dormitory.");
  const roomType = await roomTypeFor(input.roomTypeId, input.roomTypeId !== room.roomTypeId);

  // The places are checked under the room's lock, so they cannot be lowered while a resident is being placed or given a bed.
  return withLocks([lockId("room", room.id)], actor.id, async () => {
    const [placed, beds] = await Promise.all([liveAllocations("roomId", room.id), bedsOfRoom(room.id)]);
    const problem = capacityProblem(input.capacity, placed, today()) ?? retireProblem(input.capacity, beds, placed, today());
    if (problem) throw new HttpError(409, problem);
    const at = new Date().toISOString();
    const data = { ...roomData(input, roomType.id), updatedAt: at };
    try {
      // The room and its beds change together or not at all.
      await inTransaction(async (transactionId) => {
        await adminServices().tablesDB.updateRow({ ...roomTable, rowId: room.id, transactionId, data });
        await applyBedPlan(room, planBeds(input.capacity, beds), transactionId, at);
      });
      await referenceChanged(actor, "room", room.id, `Changed. Places: ${input.capacity}. Status: ${data.status}.`);
      return roomView(toRoom({ $id: room.id, dormitoryId: room.dormitoryId, ...data }), roomType.name, placed, today());
    } catch (err) {
      if (isConflict(err)) throw new HttpError(409, ROOM_EXISTS);
      throw err;
    }
  });
}

/* ------------------------------------------------------------------ */
/* Allocations                                                         */
/* ------------------------------------------------------------------ */

const NOTIFICATION_PAGE = "/notifications";

async function shapedAllocation(allocation: Allocation, room: Room, dormitory: Dormitory): Promise<AllocationView> {
  const names = await currentNames();
  return {
    id: allocation.id, residentId: allocation.residentId, residentName: names.get(allocation.residentId) ?? "Unknown account", roomId: room.id, roomNumber: room.number,
    dormitoryId: dormitory.id, dormitoryName: dormitory.name, startDate: allocation.startDate, endDate: allocation.endDate, state: allocationState(allocation, today()),
  };
}

/** The resident must be an existing, active account with the resident role. The role is read from the account, not from the request. */
async function requireResident(residentId: string) {
  const account = await adminServices().users.get({ userId: residentId }).catch(() => null);
  const role = account ? roleFromLabels(account.labels) : null;
  if (!account || !role) throw new HttpError(404, "Resident not found.");
  if (!canBeAllocated(role)) throw new HttpError(400, "Only residents can be given a room.");
  if (account.status === false) throw new HttpError(400, "This account is deactivated.");
}

/**
 * Give a resident a room from a first day. Administrators only.
 *
 * Under the locks of the resident and of the room, the rules are checked
 * against what is stored and the allocation is written. As a second check
 * the room is counted again after the write; an allocation that would put
 * the room over its capacity is cancelled.
 */
export async function allocate(actor: Actor, body: unknown): Promise<AllocationView> {
  requireAdmin(actor);
  const input = parse<AllocationFields>(allocationInputSchema, body);
  const dateProblem = startDateProblem(input.startDate);
  if (dateProblem) throw new HttpError(400, dateProblem);
  await requireResident(input.residentId);
  const room = await getOr404(roomTable, input.roomId, toRoom, "Room");
  const dormitory = await getOr404(dormitoryTable, room.dormitoryId, toDormitory, "Dormitory");
  if (!dormitory.active) throw new HttpError(400, "This dormitory is not in use.");
  await checkCreationLimit("allocations");

  const { tablesDB } = adminServices();
  const wanted = { residentId: input.residentId, startDate: input.startDate, endDate: input.endDate ?? null };
  const id = ID.unique();
  const on = today();
  const at = new Date().toISOString();
  const data = {
    residentId: input.residentId, roomId: room.id, dormitoryId: dormitory.id, startDate: wanted.startDate, endDate: wanted.endDate, status: "active",
    rentOverrideCents: input.rentOverrideCents ?? null, createdById: actor.id, createdAt: at, updatedAt: at,
    // A bed is stored only when one was chosen; without one the resident has the room and no bed yet (D58).
    ...(input.bedId ? { bedId: input.bedId } : {}),
  };

  await withLocks([lockId("resident", input.residentId), lockId("room", room.id)], actor.id, async () => {
    const [inRoom, ofResident] = await Promise.all([liveAllocations("roomId", room.id), liveAllocations("residentId", input.residentId)]);
    const existing = [...inRoom, ...ofResident.filter((a) => a.roomId !== room.id)];
    const problem = allocationProblem(room, existing, wanted, on);
    if (problem) throw new HttpError(409, problem);
    if (input.bedId) {
      const bed = (await bedsOfRoom(room.id)).find((b) => b.id === input.bedId) ?? null;
      const bedProblem = bedChoiceProblem(bed, room, inRoom, wanted, on);
      if (bedProblem) throw new HttpError(bedProblem === NOT_A_BED_OF_THIS_ROOM ? 400 : 409, bedProblem);
    }

    await inTransaction(async (transactionId) => {
      await tablesDB.createRow({ ...allocationTable, rowId: id, transactionId, permissions: [], data });
      // The old text on the profile is kept in step for an allocation that starts today. Nothing reads it to decide access.
      if (wanted.startDate <= on) {
        await tablesDB.updateRow({ ...profileTable, rowId: input.residentId, transactionId, data: { dormitory: dormitory.name, roomNumber: room.number } });
      }
      await recordEvent({
        type: "allocation-created", outcome: "ok", actorId: actor.id, actorRole: actor.role, subjectId: input.residentId,
        targetType: "allocation", targetId: id, detail: `Room ${room.id} from ${wanted.startDate}${wanted.endDate ? ` to ${wanted.endDate}` : ""}.`,
      }, undefined, transactionId);
      await notify(transactionId, input.residentId, {
        type: "allocation-created", title: "You have been given a room",
        body: `${dormitory.name}, room ${room.number}, from ${wanted.startDate}${wanted.endDate ? ` to ${wanted.endDate}` : ""}.`, link: NOTIFICATION_PAGE,
      }, at);
    });

    // Second check, after the write: the room must still be within its capacity.
    const after = (await liveAllocations("roomId", room.id)).filter((a) => allocationState(a, on) !== "past");
    if (peakOccupancy(after, wanted) > room.capacity) {
      await tablesDB.updateRow({ ...allocationTable, rowId: id, data: { status: "cancelled", endedById: "system", updatedAt: new Date().toISOString() } });
      throw new HttpError(409, "This room is full in that period.");
    }
  });
  return shapedAllocation(toAllocation({ $id: id, ...data }), room, dormitory);
}

/**
 * End a running allocation on a last day, or cancel one that has not
 * started. Administrators only. Nothing is deleted: the row stays as the
 * record of the stay. The body names one action:
 *   { action: "end", lastDay: "YYYY-MM-DD" } | { action: "cancel" }
 */
export async function changeAllocation(actor: Actor, allocationId: string, body: Record<string, unknown> | null): Promise<AllocationView> {
  requireAdmin(actor);
  const allocation = await getOr404(allocationTable, allocationId, toAllocation, "Allocation");
  const [room, dormitory] = await Promise.all([
    getOr404(roomTable, allocation.roomId, toRoom, "Room"), getOr404(dormitoryTable, allocation.dormitoryId, toDormitory, "Dormitory"),
  ]);
  const { tablesDB } = adminServices();
  const on = today();
  const at = new Date().toISOString();
  let data: { endDate?: string; status?: string; endedById: string; updatedAt: string };
  let message: string;

  if (body?.action === "end") {
    const lastDay = body.lastDay;
    if (!isDay(lastDay)) throw new HttpError(400, "Enter a valid last day.");
    const problem = endProblem(allocation, lastDay, on);
    if (problem) throw new HttpError(400, problem);
    // A stay can be shortened but not lengthened here: a longer stay could meet a later resident of the room.
    if (allocation.endDate !== null && lastDay > allocation.endDate) throw new HttpError(400, "The last day can only be made earlier. For a longer stay, add a new allocation.");
    data = { endDate: lastDay, endedById: actor.id, updatedAt: at };
    message = `Your stay in ${dormitory.name}, room ${room.number}, ends on ${lastDay}.`;
  } else if (body?.action === "cancel") {
    if (!canCancelAllocation(allocation, on)) throw new HttpError(400, "Only an allocation that has not started can be cancelled. End it instead.");
    data = { status: "cancelled", endedById: actor.id, updatedAt: at };
    message = `The allocation of ${dormitory.name}, room ${room.number}, from ${allocation.startDate} was cancelled.`;
  } else {
    throw new HttpError(400, "Unknown action.");
  }

  await inTransaction(async (transactionId) => {
    await tablesDB.updateRow({ ...allocationTable, rowId: allocation.id, transactionId, data });
    await recordEvent({
      type: "allocation-changed", outcome: "ok", actorId: actor.id, actorRole: actor.role, subjectId: allocation.residentId,
      targetType: "allocation", targetId: allocation.id, detail: body?.action === "end" ? `Ended on ${data.endDate}.` : "Cancelled before it started.",
    }, undefined, transactionId);
    await notify(transactionId, allocation.residentId, { type: "allocation-changed", title: "Your room allocation changed", body: message, link: NOTIFICATION_PAGE }, at);
  });
  return shapedAllocation({ ...allocation, endDate: data.endDate ?? allocation.endDate, status: data.status ?? allocation.status }, room, dormitory);
}

/* ------------------------------------------------------------------ */
/* Beds                                                                */
/* ------------------------------------------------------------------ */

/**
 * Give the resident of an allocation one of the beds of their room, move
 * them to another bed of it, or (with `bedId: null`) take them out of their
 * bed. Administrators only; chosen by hand (decision D58).
 *
 * Checked and written under the room's lock, so two requests cannot put two
 * residents into one bed. The change is recorded with who made it, and the
 * resident is told.
 */
export async function assignBed(actor: Actor, allocationId: string, body: unknown): Promise<AllocationView> {
  requireAdmin(actor);
  const { bedId } = parse<{ bedId: string | null }>(bedChoiceInputSchema, body);
  const allocation = await getOr404(allocationTable, allocationId, toAllocation, "Allocation");
  const [room, dormitory] = await Promise.all([
    getOr404(roomTable, allocation.roomId, toRoom, "Room"), getOr404(dormitoryTable, allocation.dormitoryId, toDormitory, "Dormitory"),
  ]);
  const on = today();
  if (!holdsPlace(allocation, on)) throw new HttpError(400, "This allocation is already over.");
  const { tablesDB } = adminServices();
  const at = new Date().toISOString();

  await withLocks([lockId("room", room.id)], actor.id, async () => {
    const [stays, beds] = await Promise.all([liveAllocations("roomId", room.id), bedsOfRoom(room.id)]);
    const bed = bedId ? beds.find((b) => b.id === bedId) ?? null : null;
    if (bedId) {
      const problem = bedChoiceProblem(bed, room, stays, { startDate: allocation.startDate, endDate: allocation.endDate, stayId: allocation.id }, on);
      // A bed of another room and a retired bed are answered like a bed that does not exist.
      if (problem) throw new HttpError(problem === NOT_A_BED_OF_THIS_ROOM ? 400 : 409, problem);
    }
    const place = `${dormitory.name}, room ${room.number}`;
    await inTransaction(async (transactionId) => {
      await tablesDB.updateRow({ ...allocationTable, rowId: allocation.id, transactionId, data: { bedId, updatedAt: at } });
      await recordEvent({
        type: "allocation-changed", outcome: "ok", actorId: actor.id, actorRole: actor.role, subjectId: allocation.residentId,
        targetType: "allocation", targetId: allocation.id, detail: bed ? `Bed ${bed.letter}.` : "Taken out of the bed; no bed is chosen.",
      }, undefined, transactionId);
      await notify(transactionId, allocation.residentId, {
        type: "allocation-changed", title: bed ? "Your bed was chosen" : "Your bed was changed",
        body: bed ? `${place}, bed ${bed.letter}.` : `${place}: no bed is chosen for you at the moment.`, link: NOTIFICATION_PAGE,
      }, at);
    });
  });
  return shapedAllocation(allocation, room, dormitory);
}

/**
 * Block one bed with a reason, or unblock it. The room stays in use.
 * Administrators only. A bed with a resident, now or coming, is not blocked
 * under them. Body: { blocked: true, reason: "..." } | { blocked: false }
 */
export async function setBedBlocked(actor: Actor, bedId: string, body: unknown): Promise<{ id: string; letter: string; blocked: boolean; blockedReason: string | null }> {
  requireAdmin(actor);
  const input = parse<{ blocked: boolean; reason?: string | null }>(blockInputSchema, body);
  const found = await getOr404(bedTable, bedId, toBed, "Bed");
  return withLocks([lockId("room", found.roomId)], actor.id, async () => {
    const bed = await getOr404(bedTable, bedId, toBed, "Bed");
    if (!bed.active) throw new HttpError(404, "Bed not found.");
    if (input.blocked) {
      const problem = blockProblem(bed, await liveAllocations("roomId", bed.roomId), today());
      if (problem) throw new HttpError(409, problem);
    }
    const data = { blocked: input.blocked, blockedReason: input.blocked ? input.reason ?? null : null, updatedAt: new Date().toISOString() };
    await adminServices().tablesDB.updateRow({ ...bedTable, rowId: bed.id, data });
    // The reason is on the bed; the log says only that it happened and who did it.
    await referenceChanged(actor, "bed", bed.id, input.blocked ? `Bed ${bed.letter} blocked.` : `Bed ${bed.letter} unblocked.`);
    return { id: bed.id, letter: bed.letter, blocked: data.blocked, blockedReason: data.blockedReason };
  });
}

/* ------------------------------------------------------------------ */
/* Moving to another room                                              */
/* ------------------------------------------------------------------ */

/** The calendar day after `day`. */
const dayAfter = (day: string): string => {
  const date = new Date(`${day}T00:00:00.000Z`);
  date.setUTCDate(date.getUTCDate() + 1);
  return date.toISOString().slice(0, 10);
};

/**
 * Move a resident to another room in one step (Phase 3). Two stays of one
 * resident must not share a day, so the stay in the present room ends today
 * and the stay in the new room starts tomorrow, with the same last day as
 * before. Both changes are written in one transaction, under the locks of
 * the resident and of the new room, after the same rules as for any new
 * stay. Administrators only. Nothing is deleted: the old stay remains as
 * the record of where the resident lived.
 */
export async function moveResident(actor: Actor, residentId: string, body: unknown): Promise<AllocationView> {
  requireAdmin(actor);
  const input = parse<{ roomId: string; bedId?: string | null }>(moveInputSchema, body);
  await requireResident(residentId);
  // A move creates a stay, so it counts towards the same hourly limit as any new stay.
  await checkCreationLimit("allocations");
  const on = today();
  const tomorrow = dayAfter(on);
  const room = await getOr404(roomTable, input.roomId, toRoom, "Room");
  const dormitory = await getOr404(dormitoryTable, room.dormitoryId, toDormitory, "Dormitory");
  if (!dormitory.active) throw new HttpError(400, "This dormitory is not in use.");
  const { tablesDB } = adminServices();
  const newId = ID.unique();
  const at = new Date().toISOString();
  let moved: StoredAllocation | null = null;

  await withLocks([lockId("resident", residentId), lockId("room", room.id)], actor.id, async () => {
    const [inRoom, ofResident] = await Promise.all([liveAllocations("roomId", room.id), liveAllocations("residentId", residentId)]);
    const present = ofResident.find((a) => allocationState(a, on) === "current") ?? null;
    if (!present) throw new HttpError(409, "This resident has no room today. Give them a room instead.");
    if (present.roomId === room.id) throw new HttpError(400, "The resident already lives in this room. To change the bed, open the room.");
    if (present.endDate !== null && present.endDate <= on) throw new HttpError(409, "The stay in the present room ends today already.");
    const wanted = { residentId, startDate: tomorrow, endDate: present.endDate };
    // The present stay is judged as it will be: ending today.
    const existing = [...inRoom, ...ofResident.filter((a) => a.roomId !== room.id)].map((a) => (a.id === present.id ? { ...a, endDate: on } : a));
    const problem = allocationProblem(room, existing, wanted, on);
    if (problem) throw new HttpError(409, problem);
    if (input.bedId) {
      const bed = (await bedsOfRoom(room.id)).find((b) => b.id === input.bedId) ?? null;
      const bedProblem = bedChoiceProblem(bed, room, inRoom, wanted, on);
      if (bedProblem) throw new HttpError(bedProblem === NOT_A_BED_OF_THIS_ROOM ? 400 : 409, bedProblem);
    }
    const data = {
      residentId, roomId: room.id, dormitoryId: dormitory.id, startDate: tomorrow, endDate: present.endDate, status: "active",
      rentOverrideCents: null, createdById: actor.id, createdAt: at, updatedAt: at, ...(input.bedId ? { bedId: input.bedId } : {}),
    };
    await inTransaction(async (transactionId) => {
      await tablesDB.updateRow({ ...allocationTable, rowId: present.id, transactionId, data: { endDate: on, endedById: actor.id, updatedAt: at } });
      await tablesDB.createRow({ ...allocationTable, rowId: newId, transactionId, permissions: [], data });
      await recordEvent({
        type: "allocation-changed", outcome: "ok", actorId: actor.id, actorRole: actor.role, subjectId: residentId,
        targetType: "allocation", targetId: present.id, detail: `Ended on ${on}: moved to another room.`,
      }, undefined, transactionId);
      await recordEvent({
        type: "allocation-created", outcome: "ok", actorId: actor.id, actorRole: actor.role, subjectId: residentId,
        targetType: "allocation", targetId: newId, detail: `Room ${room.id} from ${tomorrow}${present.endDate ? ` to ${present.endDate}` : ""}.`,
      }, undefined, transactionId);
      await notify(transactionId, residentId, {
        type: "allocation-changed", title: "You move to another room",
        body: `From ${tomorrow} you live in ${dormitory.name}, room ${room.number}. Your stay in the present room ends today.`, link: NOTIFICATION_PAGE,
      }, at);
    });
    // Second check, after the write, as for every new stay: the room must still be within its places.
    const after = (await liveAllocations("roomId", room.id)).filter((a) => allocationState(a, on) !== "past");
    if (peakOccupancy(after, wanted) > room.capacity) {
      await tablesDB.updateRow({ ...allocationTable, rowId: newId, data: { status: "cancelled", endedById: "system", updatedAt: new Date().toISOString() } });
      await tablesDB.updateRow({ ...allocationTable, rowId: present.id, data: { endDate: present.endDate, endedById: null, updatedAt: new Date().toISOString() } });
      throw new HttpError(409, "This room is full in that period.");
    }
    moved = toAllocation({ $id: newId, ...data });
  });
  return shapedAllocation(moved!, room, dormitory);
}

