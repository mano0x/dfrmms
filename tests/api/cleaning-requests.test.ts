/**
 * Cleaning for students and supplies for cleaners (Group G of the order of
 * 2026-12-07, item 31), tested against the running application (Appwrite
 * backend). Run with:
 *   npm run test:api -- tests/api/cleaning-requests.test.ts
 *
 * Test accounts only. The file writes one cleaning area of its own in
 * Dormitory A with the server key ("API-TEST", the test cleaner), so the
 * students of Dormitory A may see it in their schedule for the minute the
 * file runs. Afterwards it removes that area, every complaint and request of
 * the test accounts, the notifications of the run and the log entries of
 * the run. Requirements FR-CLN-08 to FR-CLN-10 (docs/cleaning-requests.md).
 */
import { ID, Query } from "node-appwrite";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { MyCleaning, OfficeCleaningRequest } from "../../lib/cleaning-requests";
import { RUN_STARTED, call, persistently, removeTestEvents, signIn, tablesDB } from "./helpers";

const DB = "dfrmms";
const OTHER_SITE = "https://evil.example";
const MARK = "API-TEST";
const AUTHORS = ["test-student1", "test-student2", "test-student3", "test-student4", "test-roomless1", "test-cleaner"];
const DORM_A = "dorm-dormitory-a";
let student2 = "", student4 = "", roomless = "", cleaner = "", tech1 = "", admin = "";
let areaId = "", complaintId = "", suppliesId = "";

const all = async (tableId: string, queries: string[] = []) => (await tablesDB.listRows({ databaseId: DB, tableId, queries: [...queries, Query.limit(500)] })).rows;
const drop = (tableId: string, rowId: string) => tablesDB.deleteRow({ databaseId: DB, tableId, rowId }).catch(() => {});
const send = (cookie: string | undefined, body: Record<string, unknown>, origin?: string) => call("/api/cleaning/requests", { method: "POST", cookie, body, origin });
const answer = (cookie: string, id: string, body: Record<string, unknown>) => call(`/api/cleaning/requests/${id}`, { method: "PATCH", cookie, body });
const mine = async (cookie: string) => (await call("/api/cleaning/requests/mine", { cookie })).data as MyCleaning;
const notices = async (type: string, userId: string) => all("notifications", [Query.equal("type", type), Query.equal("userId", userId), Query.greaterThan("createdAt", RUN_STARTED)]);

async function cleanUp() {
  for (const r of await all("cleaning_requests", [Query.equal("authorId", AUTHORS)])) await drop("cleaning_requests", r.$id);
  for (const a of await all("cleaning_areas", [Query.startsWith("label", MARK)])) await drop("cleaning_areas", a.$id);
  for (const n of await all("notifications", [Query.startsWith("type", "cleaning-"), Query.greaterThan("createdAt", RUN_STARTED)])) await drop("notifications", n.$id);
}

beforeAll(async () => {
  [student2, student4, roomless, cleaner, tech1, admin] = await Promise.all(["student2", "student4", "roomless1", "cleaner", "tech1", "admin"].map((name) => signIn(name)));
  await persistently(cleanUp);
  // One area of this file, written with the server key: it is test data and is removed afterwards.
  areaId = ID.unique();
  await tablesDB.createRow({
    databaseId: DB, tableId: "cleaning_areas", rowId: areaId, permissions: [],
    data: { dormitoryId: DORM_A, kind: "kitchen", label: `${MARK} floor 9`, days: "1234567", plannedTime: "23:58", cleanerId: "test-cleaner", createdAt: new Date().toISOString(), createdById: "test-admin" },
  });
}, 120_000);

afterAll(async () => {
  await persistently(cleanUp);
  await persistently(() => removeTestEvents(RUN_STARTED));
});

describe("cleaning: students and cleaners", () => {
  it("FR-CLN-08: a student sees the schedule of their own dormitory without the cleaner; other roles do not get it", async () => {
    const seen = await mine(student4);
    expect(seen.dormitory).toBe("Dormitory A");
    const line = seen.schedule.find((l) => l.areaId === areaId);
    expect(line).toEqual({ areaId, kind: "kitchen", label: `${MARK} floor 9`, days: [1, 2, 3, 4, 5, 6, 7], plannedTime: "23:58" });
    expect(JSON.stringify(seen)).not.toMatch(/test-cleaner|Test Cleaner/);
    expect((await mine(student2)).schedule.map((l) => l.areaId)).not.toContain(areaId);
    for (const [name, cookie] of [["technician", tech1], ["administrator", admin]] as const) expect((await call("/api/cleaning/requests/mine", { cookie })).status, name).toBe(403);
    expect((await call("/api/cleaning/requests/mine")).status).toBe(401);
  });
  it("FR-CLN-09: a student complains about an area of their own dormitory only; the office is told", async () => {
    expect((await send(student2, { areaId, text: "A made-up complaint of the tests." })).status).toBe(404);
    expect((await send(roomless, { areaId, text: "A made-up complaint of the tests." })).status).toBe(409);
    expect((await send(student4, { areaId, text: "Bad" })).status).toBe(400);
    expect((await send(student4, { dormitoryId: DORM_A, text: "A made-up complaint of the tests." })).status).toBe(400);
    expect((await send(student4, { areaId, text: "A made-up complaint of the tests." }, OTHER_SITE)).status).toBe(403);
    for (const [name, cookie] of [["technician", tech1], ["administrator", admin]] as const) expect((await send(cookie, { areaId, text: "A made-up complaint of the tests." })).status, name).toBe(403);
    const made = await send(student4, { areaId, text: "A made-up complaint of the tests." });
    expect(made.status).toBe(201);
    complaintId = made.data.id;
    expect((await notices("cleaning-complaint", "test-admin")).length).toBe(1);
    const own = (await mine(student4)).mine.find((r) => r.id === complaintId);
    expect(own).toMatchObject({ kind: "complaint", status: "open", area: { kind: "kitchen", label: `${MARK} floor 9` } });
  });
  it("FR-CLN-10: a cleaner asks for supplies for a dormitory where they clean", async () => {
    expect((await mine(cleaner)).dormitories.map((d) => d.id)).toContain(DORM_A);
    expect((await send(cleaner, { dormitoryId: "no-such-dormitory", text: "Made-up supplies of the tests" })).status).toBe(400);
    expect((await send(cleaner, { areaId, text: "Made-up supplies of the tests" })).status).toBe(400);
    const made = await send(cleaner, { dormitoryId: DORM_A, text: "Made-up supplies of the tests" });
    expect(made.status).toBe(201);
    suppliesId = made.data.id;
    expect((await notices("cleaning-supplies", "test-admin")).length).toBe(1);
  });
  it("FR-CLN-10: the office answers each once; the author is told and reads the answer", async () => {
    const list = (await call("/api/cleaning/requests", { cookie: admin })).data.requests as OfficeCleaningRequest[];
    expect(list.find((r) => r.id === complaintId)).toMatchObject({ author: "Test Student Four", status: "open" });
    expect(list.find((r) => r.id === suppliesId)).toMatchObject({ author: "Test Cleaner", status: "open" });
    expect((await call("/api/cleaning/requests", { cookie: student4 })).status).toBe(403);
    expect((await answer(student4, complaintId, { status: "done", answer: "Made-up answer." })).status).toBe(403);
    expect((await answer(admin, complaintId, { status: "done" })).status).toBe(400);
    expect((await answer(admin, complaintId, { status: "done", answer: "Made-up answer of the tests." })).status).toBe(200);
    expect((await answer(admin, complaintId, { status: "refused", answer: "Made-up answer of the tests." })).status).toBe(409);
    expect((await answer(admin, suppliesId, { status: "refused", answer: "Made-up reason of the tests." })).status).toBe(200);
    expect((await mine(student4)).mine.find((r) => r.id === complaintId)).toMatchObject({ status: "done", answer: "Made-up answer of the tests." });
    expect((await mine(cleaner)).mine.find((r) => r.id === suppliesId)).toMatchObject({ status: "refused" });
    for (const who of ["test-student4", "test-cleaner"]) expect((await notices("cleaning-answered", who)).length, who).toBe(1);
    for (const e of await all("security_events", [Query.startsWith("type", "cleaning-request"), Query.greaterThan("createdAt", RUN_STARTED)])) expect(e.detail).not.toMatch(/Made-up/);
  });
  it("FR-CLN-09: at most 3 complaints in 24 hours", async () => {
    expect((await send(student4, { areaId, text: "A second made-up complaint." })).status).toBe(201);
    expect((await send(student4, { areaId, text: "A third made-up complaint." })).status).toBe(201);
    expect((await send(student4, { areaId, text: "A fourth made-up complaint." })).status).toBe(429);
  });
});
