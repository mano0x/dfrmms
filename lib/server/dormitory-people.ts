/**
 * Who lives where in one dormitory today. Server only.
 *
 * The warden's pages of Group D (guests, keys, incidents) need the rooms
 * of the warden's own dormitory, the beds of each room and the students
 * who live there today. All of it is read from the stays (allocations),
 * never from anything a browser sends. A stay that has not started yet
 * or has ended does not count.
 */
import { Query } from "node-appwrite";
import { adminServices } from "../appwrite/server";
import { DATABASE_ID, TABLES } from "../appwrite/config";
import { allocationState, today, type Day } from "../accommodation";
import { currentNames } from "./names";

export type RoomResident = { allocationId: string; residentId: string; name: string | null; bedId: string | null };
export type RoomBed = { id: string; letter: string };
export type RoomPeople = { id: string; number: string; beds: RoomBed[]; residents: RoomResident[] };

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Row = any;

/** Every row of a table that matches the queries, read page by page. */
export async function allRows(tableId: string, queries: string[]): Promise<Row[]> {
  const { tablesDB } = adminServices();
  const rows: Row[] = [];
  for (let cursor: string | null = null; ; ) {
    const page: { rows: Row[] } = await tablesDB.listRows({ databaseId: DATABASE_ID, tableId, queries: [...queries, Query.limit(100), ...(cursor ? [Query.cursorAfter(cursor)] : [])] });
    rows.push(...page.rows);
    if (page.rows.length < 100) return rows;
    cursor = page.rows[page.rows.length - 1].$id;
  }
}

const isCurrent = (row: Row, on: Day): boolean => allocationState({ status: row.status, startDate: row.startDate, endDate: row.endDate ?? null }, on) === "current";

/** The rooms in use of one dormitory, each with its beds in use and the students who live there today. Sorted by room number. */
export async function dormitoryPeople(dormitoryId: string, on: Day = today()): Promise<RoomPeople[]> {
  const [rooms, beds, stays, names] = await Promise.all([
    allRows(TABLES.rooms, [Query.equal("dormitoryId", dormitoryId)]),
    allRows(TABLES.beds, [Query.equal("dormitoryId", dormitoryId)]),
    allRows(TABLES.allocations, [Query.equal("dormitoryId", dormitoryId), Query.equal("status", "active")]),
    currentNames(),
  ]);
  return rooms
    // The filter is applied again here: what a warden gets never depends on the query alone.
    .filter((room) => room.dormitoryId === dormitoryId && room.active !== false)
    .map((room): RoomPeople => ({
      id: room.$id,
      number: String(room.number ?? ""),
      beds: beds.filter((bed) => bed.roomId === room.$id && bed.active !== false).map((bed) => ({ id: bed.$id as string, letter: String(bed.letter ?? "") })).sort((a, b) => a.letter.localeCompare(b.letter)),
      residents: stays
        .filter((stay) => stay.roomId === room.$id && stay.dormitoryId === dormitoryId && isCurrent(stay, on))
        .map((stay) => ({ allocationId: stay.$id as string, residentId: stay.residentId as string, name: names.get(stay.residentId) ?? null, bedId: (stay.bedId as string | null) ?? null }))
        .sort((a, b) => (a.name ?? "").localeCompare(b.name ?? "")),
    }))
    .sort((a, b) => a.number.localeCompare(b.number, undefined, { numeric: true }));
}

/** The other students who live in this room today: account IDs, for the server's own use only. */
export async function roommateIdsOf(studentId: string, roomId: string, on: Day = today()): Promise<string[]> {
  const stays = await allRows(TABLES.allocations, [Query.equal("roomId", roomId), Query.equal("status", "active")]);
  return [...new Set(stays.filter((stay) => stay.roomId === roomId && isCurrent(stay, on) && stay.residentId !== studentId).map((stay) => stay.residentId as string))];
}
