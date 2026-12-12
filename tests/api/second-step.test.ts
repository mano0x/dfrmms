/**
 * A second step at sign-in for staff (item 26 of the order of 2026-12-07;
 * FR-06, SEC-18), over HTTP against a running server.
 *
 * Written on 2026-12-09 and first run on 2026-12-12 (no separate test
 * project exists yet). The test makes staff accounts of its own (made-up
 * technicians) and removes them at the end, so no shared test account is
 * ever left with a second step that the other test files cannot pass.
 *
 * What the first runs showed: the identity service has a limit of its own
 * on how often a code may be asked for one account in an hour. The tests
 * before the last one use most of it up, so the last test (five wrong
 * codes) has an account of its own. Reaching the limit of the service is
 * answered "429", not "500" (lib/second-step.ts, isServiceLimit).
 *
 * The codes of the "app" are calculated here from the key, as a phone app
 * does (RFC 6238: SHA-1, 30 seconds, 6 digits). A code is used once: the
 * test waits for the next 30 seconds before it needs another.
 */
import { createHash, createHmac } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { Query } from "node-appwrite";
import { MAX_FAILED_ATTEMPTS } from "../../lib/auth-rules";
import { BASE, RUN_STARTED, call, removeTestEvents, signIn, tablesDB, users } from "./helpers";

const DB = "dfrmms";
const suffix = Date.now().toString(36);
const STAFF_ID = `test-2step-${suffix}`.slice(0, 36);
const EMAIL = `dfrmms.test.second-step-${suffix}@example.com`;
const PASSWORD = `second-step-${suffix}-password`;
// The account of the last test only (see the note at the top).
const STAFF2_ID = `test-2stepb-${suffix}`.slice(0, 36);
const EMAIL2 = `dfrmms.test.second-step-b-${suffix}@example.com`;

/* ---------------- the "app" ---------------- */
const BASE32 = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";
function fromBase32(text: string): Buffer {
  let bits = "";
  for (const ch of text.replace(/=+$/, "").toUpperCase()) bits += BASE32.indexOf(ch).toString(2).padStart(5, "0");
  const bytes = bits.match(/.{8}/g) ?? [];
  return Buffer.from(bytes.map((b) => parseInt(b, 2)));
}
const stepNow = () => Math.floor(Date.now() / 30000);
function codeAt(key: string, step: number): string {
  const counter = Buffer.alloc(8);
  counter.writeBigUInt64BE(BigInt(step));
  const mac = createHmac("sha1", fromBase32(key)).update(counter).digest();
  const at = mac[mac.length - 1] & 0x0f;
  return String((mac.readUInt32BE(at) & 0x7fffffff) % 1_000_000).padStart(6, "0");
}
let lastStep = 0;
/** A code that was not used before: waits for the next 30 seconds when needed. */
async function freshCode(key: string): Promise<string> {
  while (stepNow() <= lastStep) await new Promise((resolve) => setTimeout(resolve, 1000));
  lastStep = stepNow();
  return codeAt(key, lastStep);
}
/** A code that is certainly wrong now: the right one with its last digit changed. */
const wrongCode = (key: string) => {
  const right = codeAt(key, stepNow());
  return right.slice(0, 5) + String((Number(right[5]) + 5) % 10);
};

/* ---------------- sign-in by hand ---------------- */
const cookiesOf = (res: Response) => res.headers.getSetCookie();
const cookieNamed = (res: Response, name: string) => cookiesOf(res).find((c) => c.startsWith(`${name}=`)) ?? null;
const login = (password = PASSWORD, email = EMAIL) =>
  fetch(`${BASE}/api/auth/login`, { method: "POST", headers: { "Content-Type": "application/json", Origin: BASE }, body: JSON.stringify({ email, password }) });
const sendCode = (pending: string | null, code: string, origin: string = BASE) =>
  fetch(`${BASE}/api/auth/second-step`, { method: "POST", headers: { "Content-Type": "application/json", Origin: origin, ...(pending ? { Cookie: pending } : {}) }, body: JSON.stringify({ code }) });

let staffCookie = "";
let adminCookie = "";
let studentCookie = "";
let key = "";
let recoveryCodes: string[] = [];
const own = (body: Record<string, unknown>, cookie = staffCookie) => call("/api/auth/second-factor", { method: "POST", cookie, body });

/** A made-up technician: the sign-in account and its record. */
async function makeStaff(id: string, email: string) {
  await users.create({ userId: id, email, password: PASSWORD, name: "Test Second Step" });
  await users.updateLabels({ userId: id, labels: ["technician"] });
  await tablesDB.createRow({ databaseId: DB, tableId: "users", rowId: id, permissions: [], data: { name: "Test Second Step", email, role: "technician", createdAt: new Date().toISOString() } });
}

beforeAll(async () => {
  await makeStaff(STAFF_ID, EMAIL);
  const res = await login();
  expect(res.status).toBe(200);
  staffCookie = (cookieNamed(res, "dfrmms_session") ?? "").split(";")[0];
  adminCookie = await signIn("admin", "admin");
  studentCookie = await signIn("student1", "student");
});

afterAll(async () => {
  for (const [id, email] of [[STAFF_ID, EMAIL], [STAFF2_ID, EMAIL2]]) {
    await tablesDB.deleteRow({ databaseId: DB, tableId: "users", rowId: id }).catch(() => {});
    await users.delete({ userId: id }).catch(() => {});
    // The count of failed sign-ins of the made-up address (wrong codes are counted there).
    await tablesDB.deleteRow({ databaseId: DB, tableId: "auth_attempts", rowId: createHash("sha256").update(email).digest("hex").slice(0, 32) }).catch(() => {});
    // Lines about the made-up account, also those with the administrator as the actor.
    const about = await tablesDB.listRows({ databaseId: DB, tableId: "security_events", queries: [Query.equal("subjectId", id), Query.limit(100)] });
    for (const row of about.rows) await tablesDB.deleteRow({ databaseId: DB, tableId: "security_events", rowId: row.$id }).catch(() => {});
  }
  await removeTestEvents(RUN_STARTED, [STAFF_ID, STAFF2_ID]);
});

describe("who can have a second step", () => {
  it("FR-06: a student cannot read or start one, and a visitor is not signed in", async () => {
    expect((await call("/api/auth/second-factor", { cookie: studentCookie })).status).toBe(403);
    expect((await own({ action: "start" }, studentCookie)).status).toBe(403);
    expect((await call("/api/auth/second-factor")).status).toBe(401);
    expect((await call("/api/auth/second-factor", { method: "POST", body: { action: "start" } })).status).toBe(401);
  });
  it("FR-06: a staff member starts with it switched off", async () => {
    const state = await call("/api/auth/second-factor", { cookie: staffCookie });
    expect(state.status).toBe(200);
    expect(state.data).toEqual({ available: true, on: false });
  });
});

describe("switching it on", () => {
  it("FR-06: the key is given once, a wrong code is refused, and the right code gives the recovery codes; it is still off", async () => {
    const started = await own({ action: "start" });
    expect(started.status).toBe(200);
    key = started.data.key;
    expect(key).toMatch(/^[A-Z2-7]{16,}$/);
    expect(started.data.link).toContain("otpauth://totp/DFRMMS");
    // "On" before the app was confirmed: refused.
    expect((await own({ action: "on" })).status).toBe(409);
    expect((await own({ action: "confirm", code: wrongCode(key) })).status).toBe(400);
    expect((await own({ action: "confirm", code: "12" })).status).toBe(400);
    const confirmed = await own({ action: "confirm", code: await freshCode(key) });
    expect(confirmed.status).toBe(200);
    recoveryCodes = confirmed.data.recoveryCodes;
    expect(recoveryCodes.length).toBeGreaterThanOrEqual(4);
    expect((await call("/api/auth/second-factor", { cookie: staffCookie })).data).toEqual({ available: true, on: false });
  });
  it("FR-06: after \"on\" it is on, and the change is in the security event log without the key or a code", async () => {
    const on = await own({ action: "on" });
    expect(on.status).toBe(200);
    expect(on.data).toEqual({ available: true, on: true });
    const { rows } = await tablesDB.listRows({ databaseId: DB, tableId: "security_events", queries: [Query.equal("type", "second-step-on"), Query.equal("actorId", STAFF_ID), Query.limit(5)] });
    expect(rows).toHaveLength(1);
    const text = JSON.stringify(rows[0]);
    expect(text).not.toContain(key);
    for (const code of recoveryCodes) expect(text).not.toContain(code);
  });
});

describe("signing in with a second step", () => {
  let pending: string | null = null;

  it("SEC-18: the right password alone signs nobody in: no session cookie, nothing about the account, and no page opens", async () => {
    const res = await login();
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ secondStep: true });
    expect(cookieNamed(res, "dfrmms_session")).toBeNull();
    const waiting = cookieNamed(res, "dfrmms_second_step");
    expect(waiting).toMatch(/HttpOnly/i);
    expect(waiting).toMatch(/SameSite=Strict/i);
    expect(waiting).toMatch(/Path=\/api\/auth\/second-step/i);
    pending = waiting!.split(";")[0];
    // The waiting session, used as if it were a session cookie, opens nothing.
    const asSession = pending.replace("dfrmms_second_step=", "dfrmms_session=");
    expect((await call("/api/auth/me", { cookie: asSession })).data).toEqual({ user: null });
    expect((await call("/api/reports", { cookie: asSession })).status).toBe(401);
    expect((await call("/api/auth/second-factor", { cookie: asSession })).status).toBe(401);
  });
  it("SEC-18: without the waiting sign-in, from another site, or with something that is not a code: refused", async () => {
    expect((await sendCode(null, "123456")).status).toBe(401);
    expect((await sendCode(pending, "123456", "https://attacker.example")).status).toBe(403);
    expect((await sendCode(pending, "abc")).status).toBe(400);
  });
  it("SEC-18: a wrong code is refused and logged; the right code signs in and answers with the person's own data", async () => {
    const wrong = await sendCode(pending, wrongCode(key));
    expect(wrong.status).toBe(401);
    expect(cookieNamed(wrong, "dfrmms_session")).toBeNull();
    const failed = await tablesDB.listRows({ databaseId: DB, tableId: "security_events", queries: [Query.equal("type", "second-step-failed"), Query.equal("actorId", STAFF_ID), Query.limit(10)] });
    expect(failed.total).toBeGreaterThanOrEqual(1);

    const right = await sendCode(pending, await freshCode(key));
    expect(right.status).toBe(200);
    const body = await right.json();
    expect(body.user).toMatchObject({ uid: STAFF_ID, email: EMAIL, role: "technician", mustChangePassword: false });
    const session = cookieNamed(right, "dfrmms_session");
    expect(session).toMatch(/HttpOnly/i);
    staffCookie = session!.split(";")[0];
    expect((await call("/api/auth/me", { cookie: staffCookie })).data.user.uid).toBe(STAFF_ID);
  });
  it("SEC-18: a recovery code signs in once and not a second time", async () => {
    const first = await login();
    const waiting = cookieNamed(first, "dfrmms_second_step")!.split(";")[0];
    const used = await sendCode(waiting, recoveryCodes[0]);
    expect(used.status).toBe(200);
    const second = await login();
    const waitingAgain = cookieNamed(second, "dfrmms_second_step")!.split(";")[0];
    expect((await sendCode(waitingAgain, recoveryCodes[0])).status).toBe(401);
    // "Back to the password" ends the waiting sign-in.
    expect((await fetch(`${BASE}/api/auth/second-step`, { method: "DELETE", headers: { Origin: BASE, Cookie: waitingAgain } })).status).toBe(200);
    expect((await sendCode(waitingAgain, await freshCode(key))).status).toBe(401);
  });
});

describe("an administrator and the second step of a staff member", () => {
  const path = `/api/staff/${STAFF_ID}/second-step`;
  it("SEC-18: only an administrator can ask or switch it off, a reason is required, and a student's ID is \"not found\"", async () => {
    expect((await call(path, { cookie: staffCookie })).status).toBe(403);
    expect((await call(path, { cookie: studentCookie })).status).toBe(403);
    expect((await call(path)).status).toBe(401);
    expect((await call(path, { cookie: adminCookie })).data).toEqual({ on: true });
    expect((await call(path, { method: "POST", cookie: adminCookie, body: {} })).status).toBe(400);
    expect((await call(path, { method: "POST", cookie: adminCookie, body: { reason: "x" } })).status).toBe(400);
    expect((await call("/api/staff/test-student1/second-step", { cookie: adminCookie })).status).toBe(404);
    expect((await call("/api/staff/test-admin/second-step", { method: "POST", cookie: adminCookie, body: { reason: "My own account" } })).status).toBe(403);
  });
  it("SEC-18: the administrator switches it off with a reason; it is logged with both people, and the password alone signs in again", async () => {
    const off = await call(path, { method: "POST", cookie: adminCookie, body: { reason: "API-TEST lost phone" } });
    expect(off.status).toBe(200);
    expect(off.data).toEqual({ on: false, changed: true });
    const { rows } = await tablesDB.listRows({ databaseId: DB, tableId: "security_events", queries: [Query.equal("type", "second-step-reset"), Query.equal("subjectId", STAFF_ID), Query.limit(5)] });
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ actorId: "test-admin", actorRole: "admin", outcome: "ok", detail: "API-TEST lost phone" });
    const res = await login();
    expect(res.status).toBe(200);
    expect((await res.json()).user.uid).toBe(STAFF_ID);
    staffCookie = cookieNamed(res, "dfrmms_session")!.split(";")[0];
    // A second time changes nothing.
    expect((await call(path, { method: "POST", cookie: adminCookie, body: { reason: "API-TEST lost phone" } })).data).toEqual({ on: false, changed: false });
  });
});

describe("switching it off oneself, and wrong codes at sign-in", () => {
  it("FR-06: the person switches it on again with a new key, and off only with a code", async () => {
    key = (await own({ action: "start" })).data.key;
    recoveryCodes = (await own({ action: "confirm", code: await freshCode(key) })).data.recoveryCodes;
    expect((await own({ action: "on" })).data).toEqual({ available: true, on: true });
    expect((await own({ action: "off" })).status).toBe(400);
    expect((await own({ action: "off", code: wrongCode(key) })).status).toBe(400);
    const off = await own({ action: "off", code: await freshCode(key) });
    // The session that switched it on may itself be asked for a code first; then this answer is 401 and the test must sign in with a code.
    expect(off.status).toBe(200);
    expect(off.data).toEqual({ available: true, on: false });
  });
  it("SEC-18: five wrong codes block the sign-in of that account, as wrong passwords do", async () => {
    expect(MAX_FAILED_ATTEMPTS).toBe(5);
    // An account of its own: the tests above have used most of what the identity service allows the first account in an hour.
    await makeStaff(STAFF2_ID, EMAIL2);
    const first = await login(PASSWORD, EMAIL2);
    expect(first.status).toBe(200);
    const cookie = (cookieNamed(first, "dfrmms_session") ?? "").split(";")[0];
    key = (await own({ action: "start" }, cookie)).data.key;
    expect((await own({ action: "confirm", code: await freshCode(key) }, cookie)).status).toBe(200);
    expect((await own({ action: "on" }, cookie)).status).toBe(200);
    const statuses: number[] = [];
    for (let i = 0; i < MAX_FAILED_ATTEMPTS; i++) {
      const res = await login(PASSWORD, EMAIL2);
      if (res.status === 429) { statuses.push(429); break; }
      const waiting = cookieNamed(res, "dfrmms_second_step")!.split(";")[0];
      statuses.push((await sendCode(waiting, wrongCode(key))).status);
    }
    // Four times "wrong code", and the fifth blocks: the block of this system, not the limit of the service.
    expect(statuses).toEqual([401, 401, 401, 401, 429]);
    // Now even the right password is answered "blocked", before any code is asked.
    expect((await login(PASSWORD, EMAIL2)).status).toBe(429);
  });
});
