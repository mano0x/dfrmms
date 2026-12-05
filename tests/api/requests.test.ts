/**
 * Requests to the office (2026-12-06), tested against the running
 * application (Appwrite backend). Run with:
 *   npm run test:api -- tests/api/requests.test.ts
 *
 * Test accounts only: the first test student sends a request, the test
 * administrator answers it. Every request of this file has a subject that
 * starts with a mark of this run. Afterwards the file removes, with the
 * server key (the application itself never deletes a request): the
 * requests with that mark, the notifications about them (every
 * administrator is told about a new request, also a real one, so those
 * rows are found by the mark and not by the account), and the log entries
 * of the run.
 * Requirements FR-REQ-01 to FR-REQ-05 (docs/requests.md).
 */
import { ID, Query } from "node-appwrite";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { REQUESTS_PER_DAY, type MyRequests, type RequestsBoard } from "../../lib/requests";
import { RUN_STARTED, call, persistently, removeTestEvents, signIn, tablesDB } from "./helpers";

const DB = "dfrmms";
const OTHER_SITE = "https://evil.example";
const MARK = `API-TEST request ${Date.now().toString(36)}`;
const SUBJECT = `${MARK} certificate`;
const BODY = "I need a certificate that I live in the dormitory. (A made-up request of the tests.)";
let student1 = "", student2 = "", tech1 = "", admin = "", warden = "", cleaner = "";
let id = "";

const send = (cookie: string | undefined, body: Record<string, unknown>, origin?: string) => call("/api/requests", { method: "POST", cookie, body, origin });
const answer = (cookie: string | undefined, requestId: string, body: Record<string, unknown>, origin?: string) => call(`/api/requests/${requestId}`, { method: "PATCH", cookie, body, origin });
const mine = async (cookie: string) => (await call("/api/requests/mine", { cookie })).data as MyRequests;
const board = async () => (await call("/api/requests", { cookie: admin })).data as RequestsBoard;
const row = (requestId: string) => tablesDB.getRow({ databaseId: DB, tableId: "office_requests", rowId: requestId });
const marked = async () => (await tablesDB.listRows({ databaseId: DB, tableId: "office_requests", queries: [Query.startsWith("subject", "API-TEST request"), Query.limit(200)] })).rows;
const notes = async (type: string) =>
  (await tablesDB.listRows({ databaseId: DB, tableId: "notifications", queries: [Query.equal("type", type), Query.greaterThan("createdAt", RUN_STARTED), Query.limit(200)] })).rows.filter((n) => String(n.body ?? "").startsWith(MARK));
const events = async (type: string, actorId: string) =>
  (await tablesDB.listRows({ databaseId: DB, tableId: "security_events", queries: [Query.equal("type", type), Query.equal("actorId", actorId), Query.greaterThan("createdAt", RUN_STARTED), Query.orderAsc("createdAt"), Query.limit(50)] })).rows;
/** The requests of the tests (found by their mark, also those of an earlier run that broke off) and the notifications about them. */
const removeMine = async () => {
  for (const one of await marked()) if (String(one.senderId).startsWith("test-")) await tablesDB.deleteRow({ databaseId: DB, tableId: "office_requests", rowId: one.$id });
  for (const type of ["request-new", "request-answered"]) {
    const { rows } = await tablesDB.listRows({ databaseId: DB, tableId: "notifications", queries: [Query.equal("type", type), Query.limit(500)] });
    for (const n of rows) if (String(n.body ?? "").startsWith("API-TEST request")) await tablesDB.deleteRow({ databaseId: DB, tableId: "notifications", rowId: n.$id });
  }
};

beforeAll(async () => {
  [student1, student2, tech1, admin, warden, cleaner] = await Promise.all([signIn("student1"), signIn("student2"), signIn("tech1"), signIn("admin"), signIn("warden"), signIn("cleaner")]);
  await removeMine();
});
afterAll(async () => {
  await persistently(removeMine);
  await persistently(() => removeTestEvents(RUN_STARTED));
});

describe("sending a request", () => {
  it("FR-REQ-01: only a student sends a request, from this site, with a topic from the list, a subject and a message", async () => {
    const good = { topic: "document", subject: SUBJECT, body: BODY };
    for (const [name, cookie] of [["technician", tech1], ["warden", warden], ["cleaner", cleaner], ["administrator", admin]] as const) expect((await send(cookie, good)).status, name).toBe(403);
    expect((await send(undefined, good)).status).toBe(401);
    expect((await send(student1, good, OTHER_SITE)).status).toBe(403);
    for (const bad of [{}, { ...good, topic: "fault" }, { ...good, subject: "ab" }, { ...good, body: "short" }, { ...good, body: "x".repeat(2001) }, { ...good, subject: "x".repeat(121) }, { ...good, topic: null }]) {
      expect((await send(student1, bad)).status, JSON.stringify(bad).slice(0, 50)).toBe(400);
    }
    expect((await marked()).filter((one) => one.subject === SUBJECT)).toHaveLength(0);
    expect(await events("office-request-sent", "test-student1")).toHaveLength(0);
  });
  it("FR-REQ-01: the request is stored with the sender and their room from the server's records, whatever the form says", async () => {
    const before = (await mine(student1)).left;
    const res = await send(student1, { topic: "document", subject: `  ${SUBJECT}  `, body: BODY, senderId: "test-student2", place: "Dormitory Z · 999", dormitoryId: "made-up", status: "answered", answer: "Yes", answeredById: "test-admin", createdAt: "2000-01-01T00:00:00.000Z" });
    expect(res.status).toBe(201);
    id = res.data.id as string;
    expect(id).toMatch(/^[A-Za-z0-9._-]{1,36}$/);
    const stored = await row(id);
    expect(stored).toMatchObject({ senderId: "test-student1", place: "Dormitory A · 204", topic: "document", subject: SUBJECT, body: BODY, status: "open" });
    expect(stored.answer ?? null).toBeNull();
    expect(stored.answeredAt ?? null).toBeNull();
    expect(stored.answeredById ?? null).toBeNull();
    expect(stored.dormitoryId).not.toBe("made-up");
    expect(stored.$permissions).toEqual([]);
    expect(Math.abs(Date.now() - new Date(stored.createdAt).getTime())).toBeLessThan(5 * 60_000);
    expect((await mine(student1)).left).toBe(before - 1);
  });
  it("FR-REQ-05: sending is logged without the text, and every administrator is told with the subject only", async () => {
    const [event] = await events("office-request-sent", "test-student1");
    expect(event).toMatchObject({ outcome: "ok", actorRole: "student", targetType: "office-request", targetId: id, detail: "Request to the office sent (topic: document)." });
    const told = await notes("request-new");
    expect(told.length).toBeGreaterThanOrEqual(1);
    expect(told.map((n) => n.userId)).toContain("test-admin");
    for (const n of told) expect(n).toMatchObject({ title: "New request to the office", body: SUBJECT, link: "/admin/requests", read: false });
    // No student is told about somebody's request.
    expect(told.some((n) => String(n.userId).startsWith("test-student"))).toBe(false);
  });
});

describe("reading requests", () => {
  it("FR-REQ-02: the student sees their own request, with no ID of an account; another student does not see it", async () => {
    const own = (await mine(student1)).requests.find((one) => one.id === id);
    expect(own).toMatchObject({ topic: "document", subject: SUBJECT, body: BODY, status: "open", answer: null, answeredAt: null });
    expect(Object.keys(own!).sort()).toEqual(["answer", "answeredAt", "body", "createdAt", "id", "status", "subject", "topic"]);
    expect((await mine(student2)).requests.some((one) => one.id === id || one.subject === SUBJECT)).toBe(false);
    // A request cannot ask for somebody else's list.
    const asked = await call("/api/requests/mine?senderId=test-student1&all=1", { cookie: student2 });
    expect((asked.data as MyRequests).requests.some((one) => one.id === id)).toBe(false);
    expect(asked.headers.get("cache-control")).toBe("no-store");
    for (const [name, cookie] of [["technician", tech1], ["warden", warden], ["cleaner", cleaner], ["administrator", admin]] as const) expect((await call("/api/requests/mine", { cookie })).status, name).toBe(403);
    expect((await call("/api/requests/mine", {})).status).toBe(401);
  });
  it("FR-REQ-03: only an administrator sees all requests, with the sender's name and room and no ID or e-mail address", async () => {
    for (const [name, cookie] of [["student", student1], ["technician", tech1], ["warden", warden], ["cleaner", cleaner]] as const) expect((await call("/api/requests", { cookie })).status, name).toBe(403);
    expect((await call("/api/requests", {})).status).toBe(401);
    const all = await board();
    const shown = all.requests.find((one) => one.id === id);
    expect(shown).toMatchObject({ senderName: "Test Student One", place: "Dormitory A · 204", topic: "document", subject: SUBJECT, body: BODY, status: "open", answer: null, answeredByName: null });
    expect(all.open).toBeGreaterThanOrEqual(1);
    // What waits for an answer stands before what is answered.
    const firstAnswered = all.requests.findIndex((one) => one.status === "answered");
    if (firstAnswered >= 0) expect(all.requests.slice(firstAnswered).every((one) => one.status === "answered")).toBe(true);
    expect(JSON.stringify(all)).not.toMatch(/test-student|test-admin|senderId|answeredById|@example\.com/);
  });
});

describe("answering a request", () => {
  it("FR-REQ-04: only an administrator answers, from this site, with a text; a request that does not exist is not found", async () => {
    for (const [name, cookie] of [["student", student1], ["technician", tech1], ["warden", warden], ["cleaner", cleaner]] as const) expect((await answer(cookie, id, { answer: "Come to the office." })).status, name).toBe(403);
    expect((await answer(undefined, id, { answer: "Come to the office." })).status).toBe(401);
    expect((await answer(admin, id, { answer: "Come to the office." }, OTHER_SITE)).status).toBe(403);
    for (const bad of [{}, { answer: "" }, { answer: "ok" }, { answer: "x".repeat(2001) }, { answer: 7 }]) expect((await answer(admin, id, bad)).status, JSON.stringify(bad).slice(0, 40)).toBe(400);
    for (const none of ["no-such-request", "bad%20id"]) expect((await answer(admin, none, { answer: "Come to the office." })).status, none).toBe(404);
    for (const method of ["DELETE", "PUT", "POST"]) expect((await call(`/api/requests/${id}`, { method, cookie: admin })).status, method).toBe(405);
    expect(await row(id)).toMatchObject({ status: "open" });
    expect(await events("office-request-answered", "test-admin")).toHaveLength(0);
  });
  it("FR-REQ-04: the answer is stored with who answered and when; the student sees it and is told; a second answer is refused", async () => {
    const TEXT = "Come to the office on Monday between 9 and 12. (A made-up answer of the tests.)";
    const res = await answer(admin, id, { answer: `  ${TEXT}  `, answeredById: "test-student1", status: "open", senderId: "test-student2", subject: "Changed" });
    expect(res.status).toBe(200);
    const stored = await row(id);
    expect(stored).toMatchObject({ senderId: "test-student1", subject: SUBJECT, body: BODY, status: "answered", answer: TEXT, answeredById: "test-admin" });
    expect(Math.abs(Date.now() - new Date(stored.answeredAt).getTime())).toBeLessThan(5 * 60_000);
    // The same moment; the database writes it in another form than the answer of the application does.
    expect(new Date(res.data.answeredAt as string).getTime()).toBe(new Date(stored.answeredAt).getTime());

    const own = (await mine(student1)).requests.find((one) => one.id === id);
    expect(own).toMatchObject({ status: "answered", answer: TEXT, answeredAt: stored.answeredAt });
    // The student is not told which administrator answered.
    expect(JSON.stringify(own)).not.toMatch(/Test Admin|test-admin|answeredBy/);
    expect((await board()).requests.find((one) => one.id === id)).toMatchObject({ status: "answered", answer: TEXT });
    expect((await board()).requests.find((one) => one.id === id)!.answeredByName).toBeTruthy();

    const again = await answer(admin, id, { answer: "A second answer." });
    expect(again.status).toBe(409);
    expect(again.data.error).toBe("This request is already answered.");
    expect((await row(id)).answer).toBe(TEXT);

    const [event, ...more] = await events("office-request-answered", "test-admin");
    expect(more).toHaveLength(0);
    expect(event).toMatchObject({ outcome: "ok", actorRole: "admin", subjectId: "test-student1", targetType: "office-request", targetId: id, detail: "Request to the office answered (topic: document)." });
    const told = await notes("request-answered");
    expect(told).toHaveLength(1);
    expect(told[0]).toMatchObject({ userId: "test-student1", title: "The office answered your request", body: SUBJECT, link: "/student/requests", read: false });
  });
});

describe("the limit", () => {
  it("FR-REQ-01: a student sends at most five requests in 24 hours; the sixth is refused and the refusal is logged", async () => {
    // The second test student has sent none. Four are put into the table for them with the server key, as if sent today
    // (so that real administrators are not told five times); the fifth goes through the application, the sixth is refused.
    expect((await mine(student2)).left).toBe(REQUESTS_PER_DAY);
    const now = new Date().toISOString();
    for (let n = 1; n < REQUESTS_PER_DAY; n++) {
      await tablesDB.createRow({ databaseId: DB, tableId: "office_requests", rowId: ID.unique(), permissions: [], data: { senderId: "test-student2", place: "", topic: "other", subject: `${MARK} limit ${n}`, body: BODY, status: "open", createdAt: now } });
    }
    expect((await mine(student2)).left).toBe(1);
    const fifth = await send(student2, { topic: "other", subject: `${MARK} limit 5`, body: BODY });
    expect(fifth.status).toBe(201);
    expect((await row(fifth.data.id as string)).place).toBe("Dormitory B · 117");
    expect((await mine(student2)).left).toBe(0);
    const sixth = await send(student2, { topic: "other", subject: `${MARK} limit 6`, body: BODY });
    expect(sixth.status).toBe(429);
    expect(sixth.data.error).toBe("At most 5 requests can be sent in 24 hours. Please try again later.");
    expect((await marked()).filter((one) => one.subject === `${MARK} limit 6`)).toHaveLength(0);
    const refused = await events("rate-limited", "test-student2");
    expect(refused.at(-1)).toMatchObject({ outcome: "refused", targetType: "office-request", detail: "Daily limit of 5 requests reached." });
    // The first student's limit is their own.
    expect((await mine(student1)).left).toBe(REQUESTS_PER_DAY - 1);
  });
});
