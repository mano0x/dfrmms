/**
 * Onboarding (Group G of the order of 2026-12-07, item 33), tested against
 * the running application (Appwrite backend). Run with:
 *   npm run test:api -- tests/api/onboarding.test.ts
 *
 * Test accounts only. The test administrator publishes a checklist named
 * "API-TEST" for Dormitory A; the students of Dormitory A may see it on
 * their first page for the minute the file runs. The welcome mark of test
 * student 4 is set by the file and put back as it was afterwards. The
 * file removes the checklist, the ticks of the test students and the log
 * entries of the run. Requirements FR-UX-05, FR-UX-09, FR-UX-18, FR-UX-21
 * (docs/onboarding.md).
 */
import { Query } from "node-appwrite";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { MyOnboarding } from "../../lib/onboarding";
import { checklistShown } from "../../lib/onboarding";
import { clockParts } from "../../lib/visit-time";
import { BASE, RUN_STARTED, call, persistently, removeTestEvents, signIn, tablesDB } from "./helpers";

const DB = "dfrmms";
const MARK = "API-TEST";
const TEST_STUDENTS = ["test-student1", "test-student2", "test-student3", "test-student4", "test-roomless1"];
const DORM_A = "dorm-dormitory-a";
const CHECKLIST = { dormitoryId: DORM_A, kind: "checklist", title: `${MARK} checklist`, body: "Made-up item one of the tests\nMade-up item two of the tests\nMade-up item three of the tests" };
let student2 = "", student4 = "", tech1 = "", admin = "", warden = "";
let welcomeBefore: string | null = null;
let stayStart = "";

const all = async (tableId: string, queries: string[] = []) => (await tablesDB.listRows({ databaseId: DB, tableId, queries: [...queries, Query.limit(500)] })).rows;
const drop = (tableId: string, rowId: string) => tablesDB.deleteRow({ databaseId: DB, tableId, rowId }).catch(() => {});
const mine = async (cookie: string) => (await call("/api/onboarding", { cookie })).data as MyOnboarding;
const tick = (cookie: string, body: Record<string, unknown>) => call("/api/onboarding/tick", { method: "POST", cookie, body });

async function cleanUp() {
  for (const doc of await all("dorm_documents", [Query.startsWith("title", MARK)])) await drop("dorm_documents", doc.$id);
  for (const row of await all("checklist_ticks", [Query.equal("studentId", TEST_STUDENTS)])) await drop("checklist_ticks", row.$id);
}

beforeAll(async () => {
  [student2, student4, tech1, admin, warden] = await Promise.all(["student2", "student4", "tech1", "admin", "warden"].map((name) => signIn(name)));
  await persistently(cleanUp);
  welcomeBefore = (await tablesDB.getRow({ databaseId: DB, tableId: "users", rowId: "test-student4" })).welcomeDoneAt ?? null;
  stayStart = String((await all("allocations", [Query.equal("residentId", "test-student4"), Query.equal("status", "active")]))[0]?.startDate ?? "");
}, 120_000);

afterAll(async () => {
  await persistently(cleanUp);
  // The welcome mark of the test student is put back as it was before the file ran.
  await persistently(() => tablesDB.updateRow({ databaseId: DB, tableId: "users", rowId: "test-student4", data: { welcomeDoneAt: welcomeBefore } as Record<string, string | null> }));
  await persistently(() => removeTestEvents(RUN_STARTED));
});

describe("onboarding: the public pages", () => {
  it("FR-UX-05: \"New here?\" opens without signing in and names the dormitories", async () => {
    const res = await fetch(`${BASE}/new-here`);
    expect(res.status).toBe(200);
    const html = await res.text();
    expect(html).toContain("Dormitory A");
    expect(html).not.toMatch(/test-student|@example\.com/);
  });
  it("FR-UX-18: \"See how it works\" opens without signing in", async () => {
    const res = await fetch(`${BASE}/how-it-works`);
    expect(res.status).toBe(200);
  });
});

describe("onboarding: the student", () => {
  it("FR-UX-21: only a student has welcome cards; \"Done\" keeps the time on the student's record", async () => {
    expect((await call("/api/onboarding")).status).toBe(401);
    for (const [name, cookie] of [["technician", tech1], ["administrator", admin], ["warden", warden]] as const) {
      expect((await call("/api/onboarding", { cookie })).status, name).toBe(403);
      expect((await call("/api/onboarding/welcome", { method: "POST", cookie, body: {} })).status, name).toBe(403);
    }
    expect((await call("/api/onboarding/welcome", { method: "POST", cookie: student4, body: {}, origin: "https://evil.example" })).status).toBe(403);
    expect((await call("/api/onboarding/welcome", { method: "POST", cookie: student4, body: {} })).status).toBe(200);
    expect((await mine(student4)).welcomeDone).toBe(true);
    expect((await tablesDB.getRow({ databaseId: DB, tableId: "users", rowId: "test-student4" })).welcomeDoneAt).toBeTruthy();
  });
  it("FR-UX-09: a student of the dormitory ticks the checklist in the first 30 days of the stay; only their own ticks; unknown items are not found", async () => {
    expect((await call("/api/documents", { method: "POST", cookie: admin, body: CHECKLIST })).status).toBe(201);
    const today = clockParts(new Date()).date;
    const seen = await mine(student4);
    if (!checklistShown(stayStart, today)) {
      // The stay of the test student began more than 30 days ago: the checklist is not shown, and a tick is refused.
      expect(seen.checklist).toBeNull();
      expect((await tick(student4, { itemKey: "0123456789abcdef", done: true })).status).toBe(404);
      return;
    }
    expect(seen.checklist?.items.map((item) => item.text)).toEqual(["Made-up item one of the tests", "Made-up item two of the tests", "Made-up item three of the tests"]);
    expect(seen.checklist?.items.every((item) => !item.done)).toBe(true);
    const first = seen.checklist!.items[0].key;
    expect((await tick(student4, { itemKey: "x", done: true })).status).toBe(400);
    expect((await tick(student4, { itemKey: "0123456789abcdef", done: true })).status).toBe(404);
    expect((await tick(student4, { itemKey: first, done: true })).status).toBe(200);
    expect((await mine(student4)).checklist?.items[0].done).toBe(true);
    expect((await tick(student4, { itemKey: first, done: false })).status).toBe(200);
    expect((await mine(student4)).checklist?.items[0].done).toBe(false);
    expect((await all("checklist_ticks", [Query.equal("studentId", "test-student4")])).length).toBe(1);
    // A student of another dormitory does not get this checklist, and cannot tick its items.
    expect((await mine(student2)).checklist?.items.map((item) => item.key) ?? []).not.toContain(first);
    expect((await tick(student2, { itemKey: first, done: true })).status).toBe(404);
  });
});
