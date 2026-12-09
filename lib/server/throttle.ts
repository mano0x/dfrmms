/**
 * Brute-force protection for sign-in. Failed attempts are counted per email
 * address in the `auth_attempts` table (the policy itself is in
 * lib/auth-rules.ts). The row ID is a hash of the address, so the table holds
 * no email addresses and works for addresses that have no account.
 *
 * The same table also keeps the counts of decision D119 (SEC-02, SEC-13):
 * failed sign-ins per network address, and requests for a password-reset
 * e-mail per e-mail address and per network address. Their rows have the
 * same three columns; the row ID is made from the kind of count and a keyed
 * hash of the value, so the table holds neither the network address nor the
 * e-mail address, and without the server's key nobody can find the row of a
 * given address by trying addresses. No column was added for this.
 */
import { createHash } from "node:crypto";
import { adminServices } from "../appwrite/server";
import { DATABASE_ID, TABLES } from "../appwrite/config";
import { afterCounted, afterFailedAttempt, isLoopbackAddress, type AttemptState, type CountPolicy } from "../auth-rules";
import { addressOf } from "./events";
import { keyedHash } from "./crypto";

const rowIdFor = (email: string) => createHash("sha256").update(email.trim().toLowerCase()).digest("hex").slice(0, 32);

const target = (rowId: string) => ({ databaseId: DATABASE_ID, tableId: TABLES.loginAttempts, rowId });

async function readState(rowId: string): Promise<AttemptState | null> {
  try {
    const row = await adminServices().tablesDB.getRow(target(rowId));
    return {
      failedCount: Number(row.failedCount) || 0,
      windowStart: new Date(row.windowStart),
      lockedUntil: row.lockedUntil ? new Date(row.lockedUntil) : null,
    };
  } catch {
    return null; // nothing counted yet
  }
}

async function writeState(rowId: string, next: AttemptState): Promise<void> {
  await adminServices().tablesDB.upsertRow({
    ...target(rowId),
    data: {
      failedCount: next.failedCount,
      windowStart: next.windowStart.toISOString(),
      lockedUntil: next.lockedUntil ? next.lockedUntil.toISOString() : null,
    },
    permissions: [],
  });
}

export async function getAttemptState(email: string): Promise<AttemptState | null> {
  return readState(rowIdFor(email));
}

/** Record one failed sign-in and return the new counter. */
export async function recordFailedAttempt(email: string, previous: AttemptState | null): Promise<AttemptState> {
  const next = afterFailedAttempt(previous);
  await writeState(rowIdFor(email), next);
  return next;
}

/** Forget failed attempts after a successful sign-in. */
export async function clearAttempts(email: string) {
  await adminServices().tablesDB.deleteRow(target(rowIdFor(email))).catch(() => {});
}

/* ------------------------------------------------------------------ */
/* Counts per network address and per e-mail address (D119)            */
/* ------------------------------------------------------------------ */

/** What a count of D119 counts. */
export type CountKind = "sign-in-address" | "reset-email" | "reset-address";

/** The row ID of one count, made from its kind and a keyed hash; null when there is nothing to count by. */
export function countRowId(kind: CountKind, keyedValue: string | null): string | null {
  if (!keyedValue) return null;
  return createHash("sha256").update(`${kind}:${keyedValue}`).digest("hex").slice(0, 32);
}

let warnedAboutKey = false;
function keyed(value: string): string | null {
  try {
    return keyedHash(value);
  } catch {
    if (!warnedAboutKey) console.error("SECURITY_HASH_KEY is not set: the limits per network address and on reset requests are not kept.");
    warnedAboutKey = true;
    return null;
  }
}

/**
 * The keyed hash of the network address of a request, or null: when the
 * address is unknown, when it is the computer itself (lib/auth-rules.ts,
 * `isLoopbackAddress`) or when the key is missing. Then nothing is counted
 * per network address and only the count per e-mail address applies.
 */
export function networkKey(request: Request): string | null {
  const address = addressOf(request);
  if (!address || isLoopbackAddress(address)) return null;
  return keyed(address);
}

/** The keyed hash of an e-mail address, or null when the key is missing. */
export const emailKey = (email: string): string | null => keyed(email.trim().toLowerCase());

/** The present count of one row; null when nothing is counted (no row, or no row ID). */
export async function getCount(rowId: string | null): Promise<AttemptState | null> {
  return rowId ? readState(rowId) : null;
}

/**
 * Count one more event and return the new state. A failure to write is
 * reported in the server log and does not fail the request: these counts
 * come on top of the count per e-mail address, and a sign-in must not depend
 * on them. Simultaneous requests can each read the same count, so a few more
 * than the limit can pass at the same moment.
 */
export async function recordCount(rowId: string | null, previous: AttemptState | null, policy: CountPolicy): Promise<AttemptState | null> {
  if (!rowId) return null;
  const next = afterCounted(previous, policy);
  try {
    await writeState(rowId, next);
  } catch (err) {
    console.error("A count of D119 could not be written:", (err as { type?: string })?.type ?? err);
  }
  return next;
}
