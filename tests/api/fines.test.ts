/**
 * Fines and appeals (Group G of the order of 2026-12-07, item 35), tested
 * against the running application (Appwrite backend). Run with:
 *   npm run test:api -- tests/api/fines.test.ts
 *
 * Test accounts only: the test administrator fines test students 3 and 4.
 * Afterwards the file removes every fine of the test students, the
 * notifications of the run and the log entries of the run. Requirements
 * FR-C-01 to FR-C-04 (docs/fines.md).
 */
import { Query } from "node-appwrite";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { MyFine, OfficeFines } from "../../lib/fines";
import { RUN_STARTED, call, persistently, removeTestEvents, signIn, tablesDB } from "./helpers";

const DB = "dfrmms";
const OTHER_SITE = "https://evil.example";
const TEST_STUDENTS = ["test-student1", "test-student2", "test-student3", "test-student4", "test-roomless1"];
const FINE = { studentId: "test-student4", amountCents: 1000, rule: "Made-up rule of the tests", reason: "A made-up reason of the server tests." };
let student3 = "", student4 = "", tech1 = "", admin = "", warden = "";
let fineId = "";

const all = async (tableId: string, queries: string[] = []) => (await tablesDB.listRows({ databaseId: DB, tableId, queries: [...queries, Query.limit(500)] })).rows;
const drop = (tableId: string, rowId: string) => tablesDB.deleteRow({ databaseId: DB, tableId, rowId }).catch(() => {});
const give = (cookie: string | undefined, body: Record<string, unknown>, origin?: string) => call("/api/fines", { method: "POST", cookie, body, origin });
const act = (cookie: string, id: string, body: Record<string, unknown>) => call(`/api/fines/${id}`, { method: "PATCH", cookie, body });
const mine = async (cookie: string) => (await call("/api/fines/mine", { cookie })).data as { fines: MyFine[]; openCents: number };
const row = (id: string) => tablesDB.getRow({ databaseId: DB, tableId: "fines", rowId: id });
const notices = async (type: string, userId: string) => all("notifications", [Query.equal("type", type), Query.equal("userId", userId), Query.greaterThan("createdAt", RUN_STARTED)]);

async function cleanUp() {
  for (const fine of await all("fines", [Query.equal("studentId", TEST_STUDENTS)])) await drop("fines", fine.$id);
  for (const n of await all("notifications", [Query.startsWith("type", "fine-"), Query.greaterThan("createdAt", RUN_STARTED)])) await drop("notifications", n.$id);
}

beforeAll(async () => {
  [student3, student4, tech1, admin, warden] = await Promise.all(["student3", "student4", "tech1", "admin", "warden"].map((name) => signIn(name)));
  await persistently(cleanUp);
}, 120_000);

afterAll(async () => {
  await persistently(cleanUp);
  await persistently(() => removeTestEvents(RUN_STARTED));
});

describe("fines", () => {
  it("FR-C-01: only an administrator gives a fine, from this site, to a student, with fields that can be; the student is told", async () => {
    for (const [name, cookie] of [["student", student4], ["technician", tech1], ["warden", warden]] as const) expect((await give(cookie, FINE)).status, name).toBe(403);
    expect((await give(undefined, FINE)).status).toBe(401);
    expect((await give(admin, FINE, OTHER_SITE)).status).toBe(403);
    for (const bad of [{ ...FINE, amountCents: 0 }, { ...FINE, amountCents: 100_001 }, { ...FINE, reason: "short" }, { ...FINE, studentId: "test-tech1" }, { ...FINE, incidentId: "no-such-incident" }, { ...FINE, paidAt: "now" }]) {
      expect((await give(admin, bad)).status, JSON.stringify(bad).slice(0, 80)).toBe(400);
    }
    const made = await give(admin, FINE);
    expect(made.status).toBe(201);
    fineId = made.data.id;
    const stored = await row(fineId);
    expect(stored).toMatchObject({ studentId: "test-student4", amountCents: 1000, createdById: "test-admin", dormitoryId: "dorm-dormitory-a" });
    expect((await notices("fine-given", "test-student4")).length).toBe(1);
    const logged = await all("security_events", [Query.equal("type", "fine-given"), Query.equal("actorId", "test-admin"), Query.greaterThan("createdAt", RUN_STARTED)]);
    expect(logged.map((e) => e.detail)).toEqual(["Fine of 10.00 EUR given."]);
  });
  it("FR-C-02: the student sees only their own fines; the office sees every fine and the students who can be fined", async () => {
    const own = await mine(student4);
    expect(own.fines.find((f) => f.id === fineId)).toMatchObject({ amountCents: 1000, state: "open", canAppeal: true });
    expect(own.openCents).toBeGreaterThanOrEqual(1000);
    expect(JSON.stringify(own)).not.toMatch(/test-admin|test-student4/);
    expect((await mine(student3)).fines.map((f) => f.id)).not.toContain(fineId);
    const office = (await call("/api/fines", { cookie: admin })).data as OfficeFines;
    expect(office.fines.find((f) => f.id === fineId)).toMatchObject({ studentName: "Test Student Four", appealWaits: false });
    expect(office.students.map((s) => s.name)).toContain("Test Student Four");
    for (const [name, cookie] of [["student", student4], ["warden", warden]] as const) expect((await call("/api/fines", { cookie })).status, name).toBe(403);
    expect((await call("/api/fines/mine", { cookie: admin })).status).toBe(403);
  });
  it("FR-C-03: the student of the fine appeals once with a reason; another student gets \"not found\"; the office is told", async () => {
    expect((await act(student3, fineId, { action: "appeal", text: "A made-up appeal of the tests." })).status).toBe(404);
    expect((await act(student4, fineId, { action: "appeal", text: "short" })).status).toBe(400);
    expect((await act(student4, fineId, { action: "paid" })).status).toBe(403);
    const appealed = await act(student4, fineId, { action: "appeal", text: "A made-up appeal of the tests." });
    expect(appealed.status).toBe(200);
    expect(appealed.data.appealedAt).toBeTruthy();
    expect((await act(student4, fineId, { action: "appeal", text: "A second made-up appeal." })).status).toBe(409);
    expect((await notices("fine-appealed", "test-admin")).length).toBe(1);
    expect((await act(admin, fineId, { action: "paid" })).status).toBe(409);
  });
  it("FR-C-04: the administrator decides the appeal once, with a reason; a lower amount must be lower and the amount before is kept", async () => {
    expect((await act(admin, fineId, { action: "lower", amountCents: 500 })).status).toBe(400);
    expect((await act(admin, fineId, { action: "lower", amountCents: 1000, reason: "Made-up reason." })).status).toBe(409);
    const lowered = await act(admin, fineId, { action: "lower", amountCents: 500, reason: "Made-up reason of the tests." });
    expect(lowered.status).toBe(200);
    expect(lowered.data).toMatchObject({ amountCents: 500, amountBeforeCents: 1000, appealDecision: "lowered" });
    expect(await row(fineId)).toMatchObject({ amountCents: 500, amountBeforeCents: 1000, appealDecision: "lowered", appealDecidedById: "test-admin" });
    expect((await act(admin, fineId, { action: "keep", reason: "Made-up reason." })).status).toBe(409);
    expect((await notices("fine-appeal-decided", "test-student4")).length).toBe(1);
  });
  it("FR-C-02: the office marks the fine paid, takes the mark back and cancels it with a reason; nothing is deleted", async () => {
    expect((await act(admin, fineId, { action: "paid" })).status).toBe(200);
    expect((await act(admin, fineId, { action: "paid" })).status).toBe(409);
    expect((await act(admin, fineId, { action: "unpaid" })).status).toBe(200);
    expect((await act(admin, fineId, { action: "cancel" })).status).toBe(400);
    expect((await act(admin, fineId, { action: "cancel", reason: "Made-up reason of the tests." })).status).toBe(200);
    expect((await mine(student4)).fines.find((f) => f.id === fineId)?.state).toBe("cancelled");
    expect((await notices("fine-cancelled", "test-student4")).length).toBe(1);
    expect((await row(fineId)).cancelReason).toBe("Made-up reason of the tests.");
  });
  it("FR-C-03: an appeal after 14 days is refused", async () => {
    const made = await give(admin, { ...FINE, studentId: "test-student3" });
    expect(made.status).toBe(201);
    // Made older with the server key: this row is test data of this file.
    await tablesDB.updateRow({ databaseId: DB, tableId: "fines", rowId: made.data.id, data: { createdAt: new Date(Date.now() - 15 * 24 * 60 * 60 * 1000).toISOString() } });
    const late = await act(student3, made.data.id, { action: "appeal", text: "A made-up appeal of the tests." });
    expect(late.status).toBe(409);
    expect(late.data.error).toBe("An appeal must be sent within 14 days of the fine.");
  });
});
