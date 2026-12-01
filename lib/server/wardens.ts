/**
 * The dormitory a warden runs. Server only.
 *
 * A warden runs exactly one dormitory (lib/roles.ts). Which one is written
 * on the warden's profile row by an administrator, and is always read from
 * there: never from anything a browser sends. When it cannot be read, the
 * answer is "none", so a warden without a known dormitory gets nothing.
 */
import { Query } from "node-appwrite";
import { adminServices } from "../appwrite/server";
import { DATABASE_ID, TABLES } from "../appwrite/config";

export type WardenDormitory = { id: string; name: string };

const dormitories = { databaseId: DATABASE_ID, tableId: TABLES.dormitories };

/** The dormitory with this ID, if it exists and is in use; otherwise null. */
export async function usableDormitory(dormitoryId: string): Promise<WardenDormitory | null> {
  try {
    const row = await adminServices().tablesDB.getRow({ ...dormitories, rowId: dormitoryId });
    return row.active === false ? null : { id: row.$id, name: String(row.name) };
  } catch {
    return null;
  }
}

/** The dormitory this warden runs, or null (not a warden, none set, or it could not be read). */
export async function wardenDormitoryOf(userId: string): Promise<WardenDormitory | null> {
  const { tablesDB } = adminServices();
  try {
    const profile = await tablesDB.getRow({ databaseId: DATABASE_ID, tableId: TABLES.users, rowId: userId });
    if (profile.role !== "warden" || !profile.wardenDormitoryId) return null;
    const row = await tablesDB.getRow({ ...dormitories, rowId: String(profile.wardenDormitoryId) });
    return { id: row.$id, name: String(row.name) };
  } catch {
    return null;
  }
}

/**
 * The account IDs of the wardens who run this dormitory, for telling them
 * that a student wrote about a report. If they cannot be read, nobody is
 * told: a missing notification must not stop a message from being saved.
 */
export async function wardenIdsOf(dormitoryId: string | null | undefined): Promise<string[]> {
  if (!dormitoryId) return [];
  try {
    const { rows } = await adminServices().tablesDB.listRows({
      databaseId: DATABASE_ID, tableId: TABLES.users,
      queries: [Query.equal("role", "warden"), Query.equal("wardenDormitoryId", dormitoryId), Query.limit(50)],
    });
    return rows.map((row) => row.$id);
  } catch (err) {
    console.error("The wardens of a dormitory could not be read:", (err as { type?: string })?.type ?? "connection failure");
    return [];
  }
}

/** The names of all dormitories by ID, for showing which one each warden runs. */
export async function dormitoryNames(): Promise<Map<string, string>> {
  const { rows } = await adminServices().tablesDB.listRows({ ...dormitories, queries: [Query.limit(100)] });
  return new Map(rows.map((row) => [row.$id, String(row.name)]));
}
