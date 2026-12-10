/**
 * Rules, agreement and residence confirmation (Group G of the order of
 * 2026-12-07, items 29 and 34), tested against the running application
 * (Appwrite backend). Run with:
 *   npm run test:api -- tests/api/dorm-documents.test.ts
 *
 * Test accounts only. The test administrator publishes texts named
 * "API-TEST" for Dormitory A, where the test students 3 and 4 live; test
 * student 2 lives in Dormitory B. While the file runs, the students of
 * Dormitory A may see these texts and the band on their first page.
 *
 * Afterwards the file removes every text it published, every acceptance and
 * confirmation of the test students, the notifications of the run and the
 * log entries of the run. Requirements FR-R-01 to FR-R-04 and FR-G-01 to
 * FR-G-04 (docs/dorm-documents.md).
 */
import { Query } from "node-appwrite";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { ConfirmationRequest, DocumentAdminView, StudentDocuments } from "../../lib/dorm-documents";
import { RUN_STARTED, call, persistently, removeTestEvents, signIn, tablesDB } from "./helpers";

const DB = "dfrmms";
const OTHER_SITE = "https://evil.example";
const MARK = "API-TEST";
const TEST_STUDENTS = ["test-student1", "test-student2", "test-student3", "test-student4", "test-roomless1"];
const DORM_A = "dorm-dormitory-a";
const RULES = { dormitoryId: DORM_A, kind: "rules", title: `${MARK} rules`, body: "A made-up rule of the server tests.\n\nNothing here is a real rule." };
const AGREEMENT = { dormitoryId: DORM_A, kind: "agreement", title: `${MARK} agreement`, body: "A made-up agreement of the server tests. It is not a real agreement." };
const CONFIRMATION = { dormitoryId: DORM_A, kind: "confirmation", title: `${MARK} confirmation`, body: "Made-up text of the tests: {name} ({studentNumber}) lives in {dormitory}, room {room}, since {since}. {date}." };
let student2 = "", student3 = "", student4 = "", roomless = "", tech1 = "", admin = "", warden = "";
let rulesV1 = "", rulesV2 = "", firstVersion = 0, requestId = "";

const all = async (tableId: string, queries: string[] = []) => (await tablesDB.listRows({ databaseId: DB, tableId, queries: [...queries, Query.limit(500)] })).rows;
const drop = (tableId: string, rowId: string) => tablesDB.deleteRow({ databaseId: DB, tableId, rowId }).catch(() => {});
const publish = (cookie: string | undefined, body: Record<string, unknown>, origin?: string) => call("/api/documents", { method: "POST", cookie, body, origin });
const accept = (cookie: string, body: Record<string, unknown>) => call("/api/documents/accept", { method: "POST", cookie, body });
const mine = async (cookie: string) => (await call("/api/documents/mine", { cookie })).data as StudentDocuments;
const adminView = async (kind: string) => (await call(`/api/documents?dormitoryId=${DORM_A}&kind=${kind}`, { cookie: admin })).data as DocumentAdminView;
const ask = (cookie: string, body: Record<string, unknown> = {}) => call("/api/confirmations", { method: "POST", cookie, body });
const answer = (cookie: string, id: string, body: Record<string, unknown>) => call(`/api/confirmations/${id}`, { method: "PATCH", cookie, body });
const notices = async (type: string, userId: string) => all("notifications", [Query.equal("type", type), Query.equal("userId", userId), Query.greaterThan("createdAt", RUN_STARTED)]);

async function cleanUp() {
  for (const doc of await all("dorm_documents", [Query.startsWith("title", MARK)])) await drop("dorm_documents", doc.$id);
  for (const row of await all("document_acceptances", [Query.equal("studentId", TEST_STUDENTS)])) await drop("document_acceptances", row.$id);
  for (const row of await all("residence_confirmations", [Query.equal("studentId", TEST_STUDENTS)])) await drop("residence_confirmations", row.$id);
  for (const n of await all("notifications", [Query.startsWith("type", "confirmation-"), Query.greaterThan("createdAt", RUN_STARTED)])) await drop("notifications", n.$id);
}

beforeAll(async () => {
  [student2, student3, student4, roomless, tech1, admin, warden] = await Promise.all(["student2", "student3", "student4", "roomless1", "tech1", "admin", "warden"].map((name) => signIn(name)));
  await persistently(cleanUp);
}, 120_000);

afterAll(async () => {
  await persistently(cleanUp);
  await persistently(() => removeTestEvents(RUN_STARTED));
});

describe("dormitory texts: publishing", () => {
  it("FR-R-01: only an administrator publishes, from this site, with fields that can be; versions count up and need a note from version 2", async () => {
    for (const [name, cookie] of [["student", student4], ["technician", tech1], ["warden", warden]] as const) expect((await publish(cookie, RULES)).status, name).toBe(403);
    expect((await publish(undefined, RULES)).status).toBe(401);
    expect((await publish(admin, RULES, OTHER_SITE)).status).toBe(403);
    for (const bad of [{ ...RULES, kind: "poem" }, { ...RULES, body: "short" }, { ...RULES, title: "x" }, { ...RULES, dormitoryId: "no-such-dormitory" }, { ...RULES, version: 1 }]) {
      expect((await publish(admin, bad)).status, JSON.stringify(bad).slice(0, 70)).toBe(400);
    }
    const before = (await adminView("rules")).current?.version ?? 0;
    const first = await publish(admin, RULES);
    expect(first.status).toBe(201);
    firstVersion = first.data.version;
    expect(firstVersion).toBe(before + 1);
    rulesV1 = first.data.id;
    if (firstVersion > 1) expect((await publish(admin, { ...RULES, body: `${RULES.body}\n\nOne more line.` })).status).toBe(400);
    const second = await publish(admin, { ...RULES, body: `${RULES.body}\n\nOne more line.`, changeNote: "One line added (made up)." });
    expect(second.status).toBe(201);
    expect(second.data.version).toBe(firstVersion + 1);
    rulesV2 = second.data.id;
    const row = await tablesDB.getRow({ databaseId: DB, tableId: "dorm_documents", rowId: rulesV2 });
    expect(row.changeNote).toBe("One line added (made up).");
    expect(row.sha256).toMatch(/^[0-9a-f]{64}$/);
    expect(row.publishedById).toBe("test-admin");
    const logged = await all("security_events", [Query.equal("type", "document-published"), Query.equal("actorId", "test-admin"), Query.greaterThan("createdAt", RUN_STARTED)]);
    expect(logged.length).toBe(2);
    for (const e of logged) expect(e.detail).not.toContain("made-up rule");
  });
  it("FR-G-04: a confirmation text with an unknown placeholder or without {name} is refused", async () => {
    expect((await publish(admin, { ...CONFIRMATION, body: "Made-up text: {name} lives in {city}, the tests say." })).status).toBe(400);
    expect((await publish(admin, { ...CONFIRMATION, body: "Made-up text of the tests without any name in it." })).status).toBe(400);
  });
});

describe("dormitory texts: the students", () => {
  it("FR-R-02: a student of the dormitory confirms the newest version once; an older version and another dormitory are refused", async () => {
    const seen = await mine(student4);
    expect(seen.rules.current?.id).toBe(rulesV2);
    expect(seen.rules.acceptedAt).toBeNull();
    expect((await accept(student4, { documentId: rulesV1 })).status).toBe(409);
    expect((await accept(student2, { documentId: rulesV2 })).status).toBe(404);
    expect((await accept(student4, { documentId: rulesV2, studentId: "test-student3" })).status).toBe(400);
    expect((await accept(student4, { documentId: rulesV2 })).status).toBe(201);
    expect((await accept(student4, { documentId: rulesV2 })).status).toBe(409);
    expect((await mine(student4)).rules.acceptedAt).toBeTruthy();
    expect((await mine(student2)).rules.current?.id ?? null).not.toBe(rulesV2);
    for (const [name, cookie] of [["administrator", admin], ["warden", warden]] as const) expect((await call("/api/documents/mine", { cookie })).status, name).toBe(403);
  });
  it("FR-R-03: the administrator sees how many students of today confirmed, and the names of the others, without account IDs", async () => {
    const view = await adminView("rules");
    expect(view.current?.id).toBe(rulesV2);
    expect(view.readers!.accepted).toBeGreaterThanOrEqual(1);
    expect(view.readers!.total).toBeGreaterThanOrEqual(view.readers!.accepted);
    expect(view.readers!.notYet).not.toContain("Test Student Four");
    expect(JSON.stringify(view)).not.toMatch(/test-student|test-admin/);
    expect(view.versions.map((v) => v.version).slice(0, 2)).toEqual([firstVersion + 1, firstVersion]);
    expect((await call(`/api/documents?dormitoryId=${DORM_A}&kind=rules`, { cookie: student4 })).status).toBe(403);
  });
  it("FR-G-02: the agreement shows the facts of the stay and is accepted only with the full name of the account", async () => {
    const made = await publish(admin, AGREEMENT);
    expect(made.status).toBe(201);
    const seen = await mine(student4);
    expect(seen.agreement.current?.id).toBe(made.data.id);
    expect(seen.agreement.facts).toContain("room 412");
    expect(seen.accountName).toBe("Test Student Four");
    expect((await accept(student4, { documentId: made.data.id })).status).toBe(409);
    expect((await accept(student4, { documentId: made.data.id, typedName: "Test Student" })).status).toBe(409);
    expect((await accept(student4, { documentId: made.data.id, typedName: "  test student   FOUR " })).status).toBe(201);
    const row = (await all("document_acceptances", [Query.equal("documentId", made.data.id), Query.equal("studentId", "test-student4")]))[0];
    expect(row.typedName).toBe("test student   FOUR");
    expect(row.facts).toContain("room 412");
    expect(row.sha256).toMatch(/^[0-9a-f]{64}$/);
    expect(row.sha256).not.toBe((await tablesDB.getRow({ databaseId: DB, tableId: "dorm_documents", rowId: made.data.id })).sha256);
  });
});

describe("residence confirmations", () => {
  it("FR-G-04: a student asks once at a time; without the dormitory's text the request cannot be issued", async () => {
    expect((await ask(roomless)).status).toBe(409);
    expect((await ask(student4, { purpose: "x".repeat(121) })).status).toBe(400);
    expect((await ask(student4, { dormitoryId: DORM_A })).status).toBe(400);
    for (const [name, cookie] of [["administrator", admin], ["warden", warden]] as const) expect((await ask(cookie)).status, name).toBe(403);
    const asked = await ask(student4, { purpose: "For a made-up office of the tests" });
    expect(asked.status).toBe(201);
    requestId = asked.data.id;
    expect((await ask(student4)).status).toBe(409);
    expect((await notices("confirmation-requested", "test-admin")).length).toBe(1);
    const listed = ((await call("/api/confirmations", { cookie: admin })).data.requests as ConfirmationRequest[]).find((r) => r.id === requestId);
    expect(listed).toMatchObject({ status: "waiting", studentName: "Test Student Four", hasText: false });
    expect(JSON.stringify(listed)).not.toContain("test-student4");
    expect((await call("/api/confirmations", { cookie: student4 })).status).toBe(403);
    expect((await answer(admin, requestId, { action: "issue", signerName: "Made-up Signer", signerPosition: "Made-up position" })).status).toBe(409);
  });
  it("FR-G-04: an administrator issues it with the signer; the facts are filled in from the records; the student is told", async () => {
    expect((await publish(admin, CONFIRMATION)).status).toBe(201);
    expect((await answer(student4, requestId, { action: "issue", signerName: "Made-up Signer", signerPosition: "Made-up position" })).status).toBe(403);
    expect((await answer(admin, requestId, { action: "issue", signerName: "AB", signerPosition: "Made-up position" })).status).toBe(400);
    const issued = await answer(admin, requestId, { action: "issue", signerName: "Made-up Signer", signerPosition: "Made-up position" });
    expect(issued.status).toBe(200);
    expect(issued.data.status).toBe("issued");
    const row = await tablesDB.getRow({ databaseId: DB, tableId: "residence_confirmations", rowId: requestId });
    expect(row.issuedText).toContain("Test Student Four");
    expect(row.issuedText).toContain("room 412");
    expect(row.issuedText).not.toMatch(/\{\w+\}/);
    expect((await answer(admin, requestId, { action: "refuse", reason: "Made-up reason of the tests." })).status).toBe(409);
    expect((await notices("confirmation-issued", "test-student4")).length).toBe(1);
    const own = (await mine(student4)).confirmations.find((c) => c.id === requestId);
    expect(own).toMatchObject({ status: "issued", signerName: "Made-up Signer" });
  });
  it("FR-G-04: a refusal needs a reason, which the student reads", async () => {
    const asked = await ask(student3);
    expect(asked.status).toBe(201);
    expect((await answer(admin, asked.data.id, { action: "refuse" })).status).toBe(400);
    expect((await answer(admin, asked.data.id, { action: "refuse", reason: "Made-up reason of the tests." })).status).toBe(200);
    expect((await mine(student3)).confirmations.find((c) => c.id === asked.data.id)).toMatchObject({ status: "refused", reason: "Made-up reason of the tests." });
    expect((await notices("confirmation-refused", "test-student3")).length).toBe(1);
    for (const e of await all("security_events", [Query.equal("type", "confirmation-decided"), Query.greaterThan("createdAt", RUN_STARTED)])) expect(e.detail).not.toContain("Made-up reason");
  });
  it("FR-G-03: the print page is a student's page and is refused without signing in", async () => {
    expect((await call("/student/documents/print?what=agreement")).status).toBe(307);
    expect((await call("/student/documents/print?what=agreement", { cookie: admin })).status).toBe(307);
  });
});
