/**
 * The daily job: housekeeping that runs once a day without a signed-in
 * user. Server only.
 *
 * Who may start it. Vercel calls the route with the header
 * "Authorization: Bearer <CRON_SECRET>". Nothing else is accepted: not a
 * session cookie, not an administrator. Without the secret configured the
 * route refuses every call.
 *
 * What every task must be. Vercel's documentation says a scheduled run can
 * be missed and can also arrive twice, and that a second run may start while
 * the first is still going. So every task here only removes or repairs what
 * is already out of date ("remove locks that expired"), never "do X once
 * more". Running it twice, or not at all for a day, changes nothing that
 * matters.
 *
 * This file deletes only rows that carry no information: locks that were
 * left behind, and visit codes that expired more than a day ago (a keyed
 * hash nobody can use any more). It is also the only place that deletes
 * files: photos that were uploaded more than a day ago and never attached
 * to a report or an item. What it did is written to the security event log.
 *
 * The retention rules run last (Group F, item 25; lib/server/retention.ts).
 * That file is the only other place that deletes rows. It removes nothing
 * unless the setting RETENTION_MODE is "on"; by default it only counts.
 */
import { timingSafeEqual } from "node:crypto";
import { Query } from "node-appwrite";
import { adminServices } from "../appwrite/server";
import { DATABASE_ID, FREE_PHOTO_BUCKET_ID, PHOTO_BUCKET_ID, TABLES } from "../appwrite/config";
import { sendEventReminders } from "./dorm-events";
import { recordEvent } from "./events";
import { closeUnanswered, photoIsAttached } from "./reports";
import { runRetention } from "./retention";
import { listingPhotoIsAttached } from "./sharing";
import { removeUnattachedUploads } from "./uploads";

/** True when the Authorization header carries exactly the configured secret. Compared in constant time. */
export function isCronCall(authorization: string | null, secret: string | undefined = process.env.CRON_SECRET): boolean {
  if (!secret || secret.length < 16 || !authorization) return false;
  const given = Buffer.from(authorization, "utf8");
  const wanted = Buffer.from(`Bearer ${secret}`, "utf8");
  return given.length === wanted.length && timingSafeEqual(given, wanted);
}

/** A lock row is removed only when it is far older than any request can last, so a running request never loses its lock. */
export const LEFTOVER_LOCK_AGE_MS = 10 * 60 * 1000;

export const leftoverBefore = (now: Date = new Date()): string => new Date(now.getTime() - LEFTOVER_LOCK_AGE_MS).toISOString();

/** A visit code is valid for ten minutes; its row is kept for a day so that the hourly limit and any question about it can still be answered. */
export const VISIT_CODE_KEEP_MS = 24 * 60 * 60 * 1000;

export type DailyResult = { limitLocksRemoved: number; allocationLocksRemoved: number; reportsClosed: number; visitCodesRemoved: number; faultPhotosRemoved: number; freePhotosRemoved: number };

async function removeOlderThan(tableId: string, column: "createdAt" | "expiresAt", before: string): Promise<number> {
  const { tablesDB } = adminServices();
  const target = { databaseId: DATABASE_ID, tableId };
  let removed = 0;
  // At most ten rounds of a hundred: a table of locks is normally empty.
  for (let round = 0; round < 10; round++) {
    const { rows } = await tablesDB.listRows({ ...target, queries: [Query.lessThan(column, before), Query.limit(100)] });
    if (!rows.length) break;
    for (const row of rows) {
      // Another run may have removed it a moment ago; that is fine.
      await tablesDB.deleteRow({ ...target, rowId: row.$id }).then(() => removed++).catch(() => {});
    }
  }
  return removed;
}

/** Run every daily task and record what was done. */
export async function runDailyJob(now: Date = new Date()): Promise<DailyResult> {
  const before = leftoverBefore(now);
  const result: DailyResult = {
    // Rows of the limit table say themselves when they stop being of use; a lock row there expires 30 seconds after it was made.
    limitLocksRemoved: await removeOlderThan(TABLES.limitPlaces, "expiresAt", before),
    allocationLocksRemoved: await removeOlderThan(TABLES.allocationLocks, "createdAt", before),
    // Resolved reports nobody answered within seven days: the closing every reader already sees is written down.
    reportsClosed: await closeUnanswered(now),
    visitCodesRemoved: await removeOlderThan(TABLES.visitCodes, "expiresAt", new Date(now.getTime() - VISIT_CODE_KEEP_MS).toISOString()),
    // Photos uploaded more than a day ago that no report and no item refers to.
    faultPhotosRemoved: await removeUnattachedUploads(PHOTO_BUCKET_ID, photoIsAttached, now),
    freePhotosRemoved: await removeUnattachedUploads(FREE_PHOTO_BUCKET_ID, listingPhotoIsAttached, now),
  };
  await recordEvent({
    type: "job-run", outcome: "ok", targetType: "daily-job",
    detail: `Leftover locks removed: ${result.limitLocksRemoved} for limits, ${result.allocationLocksRemoved} for room allocation. Unanswered reports closed: ${result.reportsClosed}. Expired visit codes removed: ${result.visitCodesRemoved}. Unattached photos removed: ${result.faultPhotosRemoved} of faults, ${result.freePhotosRemoved} of free items.`,
  });
  // Group G, item 28: one reminder to everybody with a place at an event of tomorrow. The events are marked, so a second run
  // on the same day reminds nobody twice. A failure here is not a failure of the tasks above.
  await sendEventReminders(now).catch((err) => console.error("The event reminders could not be sent:", (err as { type?: string })?.type ?? "unknown error"));
  // The retention rules come last and write their own line to the log. Nothing is removed unless RETENTION_MODE is "on".
  // A failure there is not a failure of the tasks above, so it is noted and the job still reports what it did.
  await runRetention(now).catch((err) => console.error("The retention rules could not be run:", (err as { type?: string })?.type ?? "unknown error"));
  return result;
}
