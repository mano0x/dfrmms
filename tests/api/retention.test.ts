/**
 * Group F of the order of 2026-12-07, item 25: how long data is kept, and
 * anonymising a student who left. HTTP-level tests against a running site
 * (see tests/api/auth.test.ts for how to run them).
 *
 * Written on 2026-12-09. They need the two columns `anonymisedAt` and
 * `anonymisedById` of the table "users", which are in the database since
 * 2026-12-10. They passed on 2026-12-11 and in the full run of 2026-12-12
 * (docs/retention.md, section 10). This comment was corrected on
 * 2026-12-13: until then it said that the tests were not run yet.
 *
 * The tests add two made-up students without a room (e-mail addresses that
 * start with dfrmms.rettest.), anonymise one of them, and remove all of it
 * afterwards: the accounts, their profiles, the rows made for them and the
 * log entries. No account that existed before is changed: the test student
 * who has a room is only used for a request that must be refused.
 *
 * The daily job is started once. What it does depends on the setting
 * RETENTION_MODE of the server under test, so the test reads the mode from
 * the server first and expects what that mode promises. In the default mode
 * ("report") the job removes nothing.
 */
import { Query } from "node-appwrite";
import { createHash } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { RETENTION_MODES, RETENTION_RULE_IDS } from "../../lib/retention";
import { SETTINGS } from "../../lib/settings";
import { BASE, RUN_STARTED, call, persistently, removeTestEvents, signIn, tablesDB, users } from "./helpers";

const DB = "dfrmms";
const RUN = Date.now().toString(36);
const EMAIL_PREFIX = "dfrmms.rettest.";
const emailOf = (who: string) => `${EMAIL_PREFIX}${RUN}.${who}@example.com`;
const passwordOf = (who: string) => `Begin-${RUN}-${who}9!`; // made up; it exists only for the minutes of this run
const REASON = "Made-up reason: left the dormitory and asked for it.";
const SECRET = process.env.CRON_SECRET!;
const OLD_NOTE = `ret-test-${RUN}`;

let admin = "", tech = "", student1 = "", warden = "";
let gone = "", other = ""; // the IDs of the two made-up students
const createdIds: string[] = [];
const visitId = `ret-visit-${RUN}`;

const all = async (tableId: string, queries: string[] = []) => (await tablesDB.listRows({ databaseId: DB, tableId, queries: [...queries, Query.limit(500)] })).rows;
const drop = (tableId: string, rowId: string) => tablesDB.deleteRow({ databaseId: DB, tableId, rowId }).catch(() => {});
const rowOf = (tableId: string, rowId: string) => tablesDB.getRow({ databaseId: DB, tableId, rowId }).catch(() => null);
const post = (path: string, cookie: string | undefined, body: unknown, origin?: string) => call(path, { method: "POST", cookie, body, origin });
const student = (who: string) => ({ name: `Rettest ${who}`, studentNumber: `r${RUN}-${who}`, email: emailOf(who), password: passwordOf(who), university: "Made-up University" });

/** Remove everything these tests create. */
async function cleanUp() {
  const made = await all("users", [Query.startsWith("email", EMAIL_PREFIX)]);
  const ids = [...new Set([...made.map((p) => p.$id as string), ...createdIds])];
  for (const id of ids) {
    for (const n of await all("notifications", [Query.equal("userId", id)])) await drop("notifications", n.$id);
    for (const v of await all("guest_visits", [Query.equal("hostId", id)])) await drop("guest_visits", v.$id);
    await drop("users", id);
    await users.delete({ userId: id }).catch(() => {});
    if (await users.get({ userId: id }).then(() => true, () => false)) throw new Error("A made-up student could not be removed.");
  }
  await drop("notifications", OLD_NOTE);
  return ids;
}

beforeAll(async () => {
  await cleanUp(); // leftovers from an interrupted run
  [admin, tech, student1, warden] = await Promise.all([signIn("admin"), signIn("tech1"), signIn("student1"), signIn("warden")]);
  gone = (await post("/api/students", admin, student("gone"))).data.student.id;
  other = (await post("/api/students", admin, student("other"))).data.student.id;
  createdIds.push(gone, other);
  // What a student leaves behind: a notification, and a guest with a name. Both rows are made up.
  await tablesDB.createRow({ databaseId: DB, tableId: "notifications", rowId: `ret-note-${RUN}`, permissions: [], data: { userId: gone, type: "office-message", title: "Made-up notification", read: false, createdAt: new Date().toISOString() } });
  await tablesDB.createRow({
    databaseId: DB, tableId: "guest_visits", rowId: visitId, permissions: [],
    data: { hostId: gone, dormitoryId: "ret-test", roomId: "ret-test", guestName: "Made-up Guest", visitDate: "2026-11-01", fromTime: "10:00", untilTime: "12:00", overnight: false, status: "cancelled", createdAt: new Date().toISOString() },
  });
});
afterAll(async () => {
  let ids: string[] = [];
  await persistently(async () => { ids = await cleanUp(); });
  // Added on 2026-12-11: the refused sign-in of the anonymised made-up student leaves one row of the sign-in limit, under a
  // key made from the made-up address (lib/server/throttle.ts). Exactly that row is removed, so a run leaves nothing behind.
  await tablesDB.deleteRow({ databaseId: DB, tableId: "auth_attempts", rowId: createHash("sha256").update(emailOf("gone")).digest("hex").slice(0, 32) }).catch(() => {});
  await removeTestEvents(RUN_STARTED, ids);
});

describe("the rules, as an administrator reads them", () => {
  it("SEC-04: the rules are refused without a session, and to a student, a technician and a warden", async () => {
    expect((await call("/api/retention")).status).toBe(401);
    for (const [who, cookie] of [["student", student1], ["technician", tech], ["warden", warden]] as const) expect((await call("/api/retention", { cookie })).status, who).toBe(403);
  });
  it("FR-RET-03: an administrator gets every rule with its periods, the mode, and how many rows are due as numbers", async () => {
    const res = await call("/api/retention", { cookie: admin });
    expect(res.status).toBe(200);
    expect(RETENTION_MODES).toContain(res.data.mode);
    expect(res.data.confirmed).toBe(false);
    // Changed on purpose on 2026-12-11 (docs/partly-plan.md, item 2; FR-34): two more rules, about the photos of closed reports and closed reports.
    expect(res.data.caps).toEqual({ rowsPerRule: 200, studentsPerRun: 10, reportsPerRun: 25 });
    expect(res.data.rules.map((rule: { id: string }) => rule.id)).toEqual([...RETENTION_RULE_IDS]);
    const months = SETTINGS.retentionMonths;
    expect(res.data.rules.map((rule: { periods: { months: number }[] }) => rule.periods.map((period) => period.months))).toEqual([
      [months.securityEvents], [months.notifications], [months.applicationsDecided, months.applicationsUndecided], [months.registeredVisits], [months.formerStudents], [months.reportPhotos], [months.closedReports],
    ]);
    for (const rule of res.data.rules) expect(rule.due === null || (Number.isInteger(rule.due) && rule.due >= 0), rule.id).toBe(true);
    // Numbers only: no row, no account ID and no address.
    expect(JSON.stringify(res.data)).not.toMatch(/@|test-student|dfrmms\./);
  });
  it("FR-RET-03: the route only reads", async () => {
    for (const method of ["POST", "PUT", "PATCH", "DELETE"]) expect((await call("/api/retention", { method, cookie: admin, body: {} })).status, method).toBe(405);
  });
});

describe("who may anonymise", () => {
  it("SEC-04: asking and doing are refused without a session, and to a student, a technician and a warden", async () => {
    const path = `/api/students/${gone}/anonymise`;
    expect((await call(path)).status).toBe(401);
    expect((await post(path, "", { reason: REASON })).status).toBe(401);
    for (const [who, cookie] of [["student", student1], ["technician", tech], ["warden", warden]] as const) {
      expect((await call(path, { cookie })).status, who).toBe(403);
      expect((await post(path, cookie, { reason: REASON })).status, who).toBe(403);
    }
    expect((await rowOf("users", gone))?.name).toBe("Rettest gone");
  });
  it("SEC-06: a request from another site is refused", async () => {
    expect((await post(`/api/students/${gone}/anonymise`, admin, { reason: REASON }, "https://example.org")).status).toBe(403);
    expect((await rowOf("users", gone))?.anonymisedAt ?? null).toBeNull();
  });
  it("SEC-17: a reason is required, and it must not name the student", async () => {
    const path = `/api/students/${gone}/anonymise`;
    for (const body of [{}, { reason: "short" }, { reason: "x".repeat(201) }]) expect((await post(path, admin, body)).status, JSON.stringify(body).slice(0, 40)).toBe(400);
    const named = await post(path, admin, { reason: "Rettest left the dormitory last year." });
    expect(named.status).toBe(400);
    expect(named.data.error).toContain("Do not write the student's name");
    expect((await rowOf("users", gone))?.name).toBe("Rettest gone");
  });
  it("SEC-17: a student who has a room is refused, and so is anything that is not a student", async () => {
    const state = await call("/api/students/test-student1/anonymise", { cookie: admin });
    expect(state.status).toBe(200);
    expect(state.data).toMatchObject({ state: "blocked" });
    const refused = await post("/api/students/test-student1/anonymise", admin, { reason: REASON });
    expect(refused.status).toBe(409);
    expect(refused.data.error).toContain("has a room");
    expect((await rowOf("users", "test-student1"))?.anonymisedAt ?? null).toBeNull();
    expect(await users.get({ userId: "test-student1" }).then(() => true, () => false)).toBe(true);
    for (const id of ["test-admin", "test-tech1", "no-such-student"]) {
      expect((await call(`/api/students/${id}/anonymise`, { cookie: admin })).status, id).toBe(404);
      expect((await post(`/api/students/${id}/anonymise`, admin, { reason: REASON })).status, id).toBe(404);
    }
  });
});

describe("anonymising a student who has left", () => {
  it("SEC-17: the server says that it is possible for a student without a room", async () => {
    expect((await call(`/api/students/${gone}/anonymise`, { cookie: admin })).data).toEqual({ state: "possible" });
  });
  it("SEC-17: the name, the addresses and the sign-in account are removed; the profile row stays, marked with the day and the administrator", async () => {
    const res = await post(`/api/students/${gone}/anonymise`, admin, { reason: REASON });
    expect(res.status).toBe(200);
    expect(res.data.state).toBe("done");
    const row = await rowOf("users", gone);
    expect(row).toMatchObject({
      role: "student", name: "Former resident", email: `former-resident.${gone}@anonymised.invalid`, phoneEnc: null, emergencyEnc: null, studentNumber: null, university: null,
      bestVisitTime: null, dormitory: null, roomNumber: null, anonymisedById: "test-admin",
    });
    expect(Date.parse(String(row?.anonymisedAt))).toBeGreaterThan(Date.parse(RUN_STARTED));
    expect(await users.get({ userId: gone }).then(() => true, () => false)).toBe(false);
  });
  it("SEC-17: the student's notifications are removed, and the guest the student registered has no name any more", async () => {
    expect(await all("notifications", [Query.equal("userId", gone)])).toHaveLength(0);
    expect(await rowOf("guest_visits", visitId)).toMatchObject({ hostId: gone, guestName: "Guest", visitDate: "2026-11-01" });
  });
  it("SEC-17: the student can no longer sign in", async () => {
    const res = await call("/api/auth/login", { method: "POST", body: { email: emailOf("gone"), password: passwordOf("gone") } });
    expect(res.status).not.toBe(200);
    expect(res.headers.get("set-cookie") ?? "").not.toMatch(/session=[^;]+/i);
  });
  it("FR-29: one log line says who did it and why, and holds neither the old name nor the old address", async () => {
    const lines = await all("security_events", [Query.equal("type", "account-anonymised"), Query.equal("subjectId", gone)]);
    expect(lines).toHaveLength(1);
    expect(lines[0]).toMatchObject({ outcome: "ok", actorId: "test-admin", actorRole: "admin", targetType: "account", targetId: gone, detail: `By an administrator. Reason given: ${REASON}` });
    expect(JSON.stringify(lines)).not.toMatch(/Rettest|dfrmms\.rettest/);
  });
  it("SEC-17: the administrator's page shows \"Former resident\", and the student cannot be anonymised twice", async () => {
    const page = await call(`/api/students/${gone}`, { cookie: admin });
    expect(page.status).toBe(200);
    expect(page.data.student).toMatchObject({ name: "Former resident", studentNumber: null, university: null });
    // Changed on purpose on 2026-12-11 (docs/partly-plan.md, items 4 and 7): two more marks, for the further contacts and the home address. An anonymised student has neither.
    expect(page.data.contact).toEqual({ hasPhone: false, hasEmergency: false, hasMoreContacts: false, hasHomeAddress: false });
    const state = await call(`/api/students/${gone}/anonymise`, { cookie: admin });
    expect(state.data.state).toBe("done");
    const again = await post(`/api/students/${gone}/anonymise`, admin, { reason: REASON });
    expect(again.status).toBe(409);
    expect(again.data.error).toBe("This student is already anonymised.");
  });
  it("SEC-17: the other made-up student is not touched", async () => {
    expect(await rowOf("users", other)).toMatchObject({ name: "Rettest other", email: emailOf("other"), anonymisedAt: null });
    expect(await users.get({ userId: other }).then(() => true, () => false)).toBe(true);
  });
});

describe("the daily job and the retention rules", () => {
  it("FR-RET-02: the job counts in every mode but \"off\", removes only in mode \"on\", and writes one line with the mode and the numbers", async () => {
    const mode = (await call("/api/retention", { cookie: admin })).data.mode as string;
    // A notification that is far older than its period, for a test account. Made up; removed again below.
    await tablesDB.createRow({ databaseId: DB, tableId: "notifications", rowId: OLD_NOTE, permissions: [], data: { userId: "test-student1", type: "office-message", title: "Made-up old notification", read: true, createdAt: "2024-01-01T08:00:00.000Z" } });
    const started = new Date(Date.now() - 1000).toISOString();
    const res = await fetch(`${BASE}/api/jobs/daily`, { headers: { Authorization: `Bearer ${SECRET}` } });
    expect(res.status).toBe(200);
    // What the job reports about itself is unchanged: the retention rules write their own line.
    expect(Object.keys(await res.json()).sort()).toEqual(["allocationLocksRemoved", "faultPhotosRemoved", "freePhotosRemoved", "limitLocksRemoved", "ok", "reportsClosed", "visitCodesRemoved"]);
    const lines = await all("security_events", [Query.equal("type", "retention-run"), Query.greaterThan("createdAt", started)]);
    if (mode === "off") {
      expect(lines).toHaveLength(0);
      expect(await rowOf("notifications", OLD_NOTE)).not.toBeNull();
      return;
    }
    expect(lines).toHaveLength(1);
    expect(lines[0]).toMatchObject({ outcome: "ok", targetType: "daily-job", actorId: null });
    expect(String(lines[0].detail)).toContain(`Retention, mode "${mode}".`);
    const notifications = /notifications (\d+)\/(\d+)/.exec(String(lines[0].detail));
    expect(Number(notifications?.[1])).toBeGreaterThanOrEqual(1);
    if (mode === "report") {
      expect(Number(notifications?.[2])).toBe(0);
      expect(String(lines[0].detail)).not.toMatch(/\/[1-9]/); // nothing was removed for any rule
      expect(await rowOf("notifications", OLD_NOTE)).not.toBeNull();
    } else {
      expect(await rowOf("notifications", OLD_NOTE)).toBeNull();
    }
    // The line holds numbers only.
    expect(String(lines[0].detail)).not.toMatch(/@|test-student|Rettest/);
  });
});
