/**
 * Reads of the "Me too" table that the report module itself needs. Kept in
 * a file of their own, so that the report module does not depend on the
 * module that builds on it (lib/server/me-too.ts). Server only.
 */
import { Query } from "node-appwrite";
import { adminServices } from "../appwrite/server";
import { DATABASE_ID, TABLES } from "../appwrite/config";

export const followerTable = { databaseId: DATABASE_ID, tableId: TABLES.reportFollowers };

/** At most this many students are told about one change. Far above what one dormitory can produce. */
const MAX_TOLD = 500;

/**
 * The account IDs of the students who joined a report. Used to tell them
 * that its status changed. If the table cannot be read, nobody is told and
 * the change itself still goes through: a missing notification must never
 * stop a repair from being recorded.
 */
export async function followerIdsOf(reportId: string): Promise<string[]> {
  try {
    const { rows } = await adminServices().tablesDB.listRows({ ...followerTable, queries: [Query.equal("reportId", reportId), Query.limit(MAX_TOLD)] });
    return rows.map((row) => String(row.followerId));
  } catch (err) {
    console.error("The students who joined a report could not be read:", (err as { type?: string })?.type ?? "connection failure");
    return [];
  }
}

/** How many students joined a report, counted by the database. */
export async function followerCount(reportId: string): Promise<number> {
  return (await adminServices().tablesDB.listRows({ ...followerTable, queries: [Query.equal("reportId", reportId), Query.limit(1)] })).total;
}
