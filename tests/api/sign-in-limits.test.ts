/**
 * Decision D119 (9 December 2026): the limit per network address on failed
 * sign-ins (SEC-02) and the limits on requests for a password-reset e-mail
 * (SEC-13). HTTP-level tests against a running server (see
 * tests/api/auth.test.ts for how to run them).
 *
 * WRITTEN ON 2026-12-09 AND NOT RUN YET.
 *
 * The tests pretend to come from made-up network addresses of the range
 * 203.0.113.0/24, which is reserved for documentation (RFC 5737), by sending
 * the header x-vercel-forwarded-for. Only a server on this computer takes
 * that header from the caller; the hosting platform sets it itself. So the
 * file runs only against a local server and is skipped otherwise: against
 * the public address it would block the tester's own network address.
 *
 * Only made-up e-mail addresses without an account are tried, so no account
 * is locked and no reset e-mail is sent; the one real test account is only
 * used for a right password that must be refused, and once from another
 * address, where it must pass. Afterwards the rows that the tests made in
 * the table `auth_attempts` and their log entries are removed.
 */
import { createHash } from "node:crypto";
import { afterAll, describe, expect, it } from "vitest";
import { countRowId } from "../../lib/server/throttle";
import { keyedHash } from "../../lib/server/crypto";
import { BASE, RUN_STARTED, account, persistently, removeTestEvents, tablesDB } from "./helpers";

const LOCAL = /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?\/?$/.test(BASE);
const PASSWORD = process.env.TEST_USER_PASSWORD!;
const RUN = Date.now().toString(36);
const part = () => 1 + Math.floor(Math.random() * 250);
const base = part();
const [ADDRESS_A, ADDRESS_B, ADDRESS_C, ADDRESS_D] = [0, 1, 2, 3].map((i) => `203.0.113.${((base + i) % 254) + 1}`);
const madeUp = (what: string) => `dfrmms.limtest.${RUN}.${what}@example.com`;

const signInEmails: string[] = [];
const resetEmails: string[] = [];
const addressRows: string[] = [];

async function post(path: string, body: unknown, address: string, cookie?: string) {
  const res = await fetch(BASE + path, {
    method: "POST",
    headers: { "Content-Type": "application/json", Origin: BASE, "x-vercel-forwarded-for": address, ...(cookie ? { Cookie: cookie } : {}) },
    body: JSON.stringify(body),
    redirect: "manual",
  });
  const setCookie = res.headers.get("set-cookie") ?? "";
  return { status: res.status, data: await res.json().catch(() => null), setCookie, cookie: setCookie.split(";")[0] };
}

const signInFrom = (address: string, email: string, password: string) => post("/api/auth/login", { email, password }, address);
const resetFrom = (address: string, email: string) => {
  resetEmails.push(email);
  return post("/api/auth/recovery", { email }, address);
};

afterAll(async () => {
  if (!LOCAL) return;
  const rows = [
    ...signInEmails.map((e) => createHash("sha256").update(e).digest("hex").slice(0, 32)),
    ...[...new Set(resetEmails)].map((e) => countRowId("reset-email", keyedHash(e))!),
    ...addressRows,
  ];
  for (const rowId of rows) await persistently(() => tablesDB.deleteRow({ databaseId: "dfrmms", tableId: "auth_attempts", rowId }).catch((err) => { if (err?.code !== 404) throw err; }));
  await persistently(() => removeTestEvents(RUN_STARTED));
});

describe.skipIf(!LOCAL)("limits per network address (D119)", () => {
  it("SEC-02: 30 failed sign-ins from one network address block it, also for the right password, and another address is not affected", async () => {
    addressRows.push(countRowId("sign-in-address", keyedHash(ADDRESS_A))!);
    const statuses: number[] = [];
    for (let i = 0; i < 30; i++) {
      const email = madeUp(`signin${i}`);
      signInEmails.push(email);
      statuses.push((await signInFrom(ADDRESS_A, email, `Wrong-${RUN}-${i}`)).status);
    }
    expect(statuses).toEqual([...Array(29).fill(401), 429]);

    const blocked = await signInFrom(ADDRESS_A, account("student1"), PASSWORD);
    expect(blocked.status).toBe(429);
    expect(blocked.data.error).toMatch(/^Too many failed sign-ins from this network\. Try again in \d+ minutes?\.$/);
    expect(blocked.setCookie).toBe("");

    const elsewhere = await signInFrom(ADDRESS_B, account("student1"), PASSWORD);
    expect(elsewhere.status).toBe(200);
    await post("/api/auth/logout", {}, ADDRESS_B, elsewhere.cookie);
  });

  it("SEC-13: the fourth reset request for one e-mail address within an hour is refused, another address still passes", async () => {
    addressRows.push(countRowId("reset-address", keyedHash(ADDRESS_C))!);
    const email = madeUp("reset");
    const statuses: number[] = [];
    for (let i = 0; i < 4; i++) statuses.push((await resetFrom(ADDRESS_C, email)).status);
    expect(statuses).toEqual([200, 200, 200, 429]);
    const refused = await resetFrom(ADDRESS_C, email);
    expect(refused.data.error).toMatch(/^Too many requests for a reset link\. Try again in \d+ minutes?\.$/);
    const other = await resetFrom(ADDRESS_C, madeUp("reset-other"));
    expect(other.status).toBe(200);
    expect(other.data.message).toMatch(/If that address has an account/);
  });

  it("SEC-13: the eleventh reset request from one network address within an hour is refused, whatever addresses were asked for", async () => {
    addressRows.push(countRowId("reset-address", keyedHash(ADDRESS_D))!);
    const statuses: number[] = [];
    for (let i = 0; i < 11; i++) statuses.push((await resetFrom(ADDRESS_D, madeUp(`many${i}`))).status);
    expect(statuses).toEqual([...Array(10).fill(200), 429]);
  });
});
