/**
 * Applications for a room (2026-12-09), tested against the running
 * application (Appwrite backend). Run with:
 *   npm run test:api -- tests/api/applications.test.ts
 *
 * The form is sent without any account, with made-up people. Every
 * application of this file has a name that starts with a mark, and comes
 * from a made-up network address of the range kept for documentation
 * (203.0.113.x), sent in a header that a local server believes. The test
 * administrator decides them. Afterwards the file removes, with the server
 * key (the application itself never deletes an application): the
 * applications with that mark, the notifications about them (every
 * administrator is told about a new application, also a real one, so those
 * rows are found by the exact time of the application and not by the
 * account), and the log entries of the run.
 * Requirements FR-APP-01 to FR-APP-06 (docs/applications.md).
 */
import { createHash } from "node:crypto";
import { Query } from "node-appwrite";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { APPLICATIONS_PER_ADDRESS_PER_DAY, normaliseCode, type ApplicationAnswer, type ApplicationsBoard } from "../../lib/applications";
import { BASE, RUN_STARTED, call, persistently, removeTestEvents, signIn, tablesDB, users } from "./helpers";

const DB = "dfrmms";
const TABLE = "room_applications";
const OTHER_SITE = "https://evil.example";
const MARK = "API-TEST applicant";
const RUN = Date.now().toString(36);
const NAME = `${MARK} ${RUN}`;
const EMAIL = `applicant.${RUN}@example.com`;
const PHONE = "+370 600 00000";
/** A made-up address for each purpose, different in every run. */
const base = 1 + (Date.now() % 200);
const address = (n: number) => `203.0.113.${(base + n) % 250}`;
let admin = "", student1 = "", tech1 = "", warden = "", cleaner = "";
let dormitory: { id: string; name: string } | null = null;
let code = "", id = "", second = "";

const inDays = (days: number) => new Date(Date.now() + days * 24 * 60 * 60 * 1000).toISOString().slice(0, 10);
const good = () => ({ fullName: NAME, email: EMAIL.toUpperCase(), phone: PHONE, dormitoryId: "", moveInDate: inDays(30), message: "A made-up application of the tests.", language: "lt", privacyRead: true });
const rowIdOf = (typed: string) => createHash("sha256").update(`dfrmms.room-application.v1:${normaliseCode(typed)}`).digest("hex").slice(0, 32);

/** Send the form as a browser without a session would, from a made-up address. */
async function send(body: unknown, from: string, origin: string | null = BASE, cookie?: string) {
  const headers: Record<string, string> = { "Content-Type": "application/json", "X-Real-IP": from };
  if (origin !== null) headers.Origin = origin;
  if (cookie) headers.Cookie = cookie;
  const res = await fetch(`${BASE}/api/applications`, { method: "POST", headers, body: typeof body === "string" ? body : JSON.stringify(body), redirect: "manual" });
  return { status: res.status, data: await res.json().catch(() => null) };
}
const answerFor = (typed: unknown, origin?: string) => call("/api/applications/status", { method: "POST", body: { code: typed }, origin });
const decide = (cookie: string | undefined, applicationId: string, body: Record<string, unknown>, origin?: string) => call(`/api/applications/${applicationId}`, { method: "PATCH", cookie, body, origin });
const board = async () => (await call("/api/applications", { cookie: admin })).data as ApplicationsBoard;
const row = (applicationId: string) => tablesDB.getRow({ databaseId: DB, tableId: TABLE, rowId: applicationId });
const marked = async () => (await tablesDB.listRows({ databaseId: DB, tableId: TABLE, queries: [Query.startsWith("fullName", MARK), Query.limit(200)] })).rows;
const events = async (type: string, targetId: string) =>
  (await tablesDB.listRows({ databaseId: DB, tableId: "security_events", queries: [Query.equal("type", type), Query.equal("targetId", targetId), Query.limit(10)] })).rows;
const notesAt = async (createdAt: string) =>
  (await tablesDB.listRows({ databaseId: DB, tableId: "notifications", queries: [Query.equal("type", "application-new"), Query.equal("createdAt", createdAt), Query.limit(100)] })).rows;

/** The applications of the tests (found by their mark, also those of an earlier run that broke off) and the notifications about them. */
const removeMine = async () => {
  for (const one of await marked()) {
    for (const note of await notesAt(String(one.createdAt))) await tablesDB.deleteRow({ databaseId: DB, tableId: "notifications", rowId: note.$id });
    await tablesDB.deleteRow({ databaseId: DB, tableId: TABLE, rowId: one.$id });
  }
};

beforeAll(async () => {
  [admin, student1, tech1, warden, cleaner] = await Promise.all([signIn("admin"), signIn("student1"), signIn("tech1"), signIn("warden"), signIn("cleaner")]);
  await removeMine();
  const { rows } = await tablesDB.listRows({ databaseId: DB, tableId: "dormitories", queries: [Query.limit(100)] });
  const open = rows.filter((one) => one.active !== false).sort((a, b) => String(a.name).localeCompare(String(b.name)))[0];
  dormitory = open ? { id: open.$id, name: String(open.name) } : null;
});
afterAll(async () => {
  await persistently(removeMine);
  await persistently(() => removeTestEvents(RUN_STARTED));
});

describe("sending an application without an account", () => {
  it("FR-APP-01: a form with a wrong or missing field, or with a field the form does not have, is refused and nothing is stored", async () => {
    const bad: Record<string, unknown>[] = [
      {}, { ...good(), fullName: "ab" }, { ...good(), email: "not-an-address" }, { ...good(), moveInDate: inDays(-1) }, { ...good(), moveInDate: inDays(400) }, { ...good(), moveInDate: "2027-02-30" },
      { ...good(), privacyRead: false }, { ...good(), phone: "call me" }, { ...good(), message: "x".repeat(1001) }, { ...good(), dormitoryId: "no-such-dormitory" },
      { ...good(), status: "accepted" }, { ...good(), decidedById: "test-admin" }, { ...good(), createdAt: "2000-01-01T00:00:00.000Z" },
    ];
    for (const body of bad) expect((await send(body, address(0))).status, JSON.stringify(body).slice(0, 60)).toBe(400);
    expect((await send("not json", address(0))).status).toBe(400);
    expect((await marked()).filter((one) => one.fullName === NAME)).toHaveLength(0);
  });
  it("FR-APP-03: the form is taken only from this site", async () => {
    expect((await send(good(), address(0), OTHER_SITE)).status).toBe(403);
    expect((await send(good(), address(0), null)).status).toBe(403);
    expect((await marked()).filter((one) => one.fullName === NAME)).toHaveLength(0);
  });
  it("FR-APP-01, FR-APP-02: anybody sends the form and gets a code; the application waits, with the telephone number encrypted and the code stored nowhere", async () => {
    const res = await send(good(), address(1));
    expect(res.status).toBe(201);
    code = res.data.code as string;
    expect(code).toMatch(/^[A-HJ-NP-Z2-9]{4}-[A-HJ-NP-Z2-9]{4}-[A-HJ-NP-Z2-9]{4}$/);
    expect(Object.keys(res.data)).toEqual(["code"]);
    id = rowIdOf(code);
    const stored = await row(id);
    expect(stored).toMatchObject({ fullName: NAME, email: EMAIL, dormitoryId: null, moveInDate: inDays(30), message: "A made-up application of the tests.", language: "lt", status: "waiting", decisionText: null, decidedAt: null, decidedById: null });
    expect(String(stored.createdAt) > RUN_STARTED).toBe(true);
    expect(String(stored.addressHash)).toMatch(/^[0-9a-f]{32}$/);
    // The telephone number is not readable in the table, and neither the code nor the address is in any column.
    expect(String(stored.phoneEnc)).not.toContain("600");
    expect(String(stored.phoneEnc).length).toBeGreaterThan(40);
    const everything = JSON.stringify(stored);
    expect(everything).not.toContain(normaliseCode(code)!);
    expect(everything).not.toContain(code);
    expect(everything).not.toContain(address(1));
    expect(stored.$permissions).toEqual([]);
  });
  it("FR-APP-01: a session changes nothing, and a dormitory in use is stored by the server's own record of it", async () => {
    if (!dormitory) return; // no dormitory in this project: nothing to choose
    const res = await send({ ...good(), dormitoryId: dormitory.id, phone: "", message: "" }, address(2), BASE, student1);
    expect(res.status).toBe(201);
    second = rowIdOf(res.data.code as string);
    const stored = await row(second);
    expect(stored).toMatchObject({ fullName: NAME, dormitoryId: dormitory.id, phoneEnc: null, message: null, status: "waiting" });
    // Nothing of the student who happened to be signed in is on the application.
    expect(JSON.stringify(stored)).not.toContain("test-student1");
  });
  it("FR-APP-03: the fourth application from one address in 24 hours is refused and the refusal is logged; another address still gets through", async () => {
    const from = address(3);
    const made: string[] = [];
    for (let n = 0; n < APPLICATIONS_PER_ADDRESS_PER_DAY; n++) {
      const res = await send({ ...good(), message: `Limit test ${n + 1}.` }, from);
      expect(res.status, `application ${n + 1}`).toBe(201);
      made.push(rowIdOf(res.data.code as string));
    }
    const refused = await send({ ...good(), message: "Limit test, one too many." }, from);
    expect(refused.status).toBe(429);
    expect(String(refused.data.error)).toMatch(/At most 3 applications/);
    expect((await marked()).filter((one) => one.message === "Limit test, one too many.")).toHaveLength(0);
    const { rows } = await tablesDB.listRows({ databaseId: DB, tableId: "security_events", queries: [Query.equal("type", "rate-limited"), Query.equal("targetType", "room-application"), Query.greaterThan("createdAt", RUN_STARTED), Query.limit(10)] });
    expect(rows.length).toBeGreaterThanOrEqual(1);
    expect(rows[0].actorId ?? null).toBeNull();
    expect(JSON.stringify(rows[0])).not.toMatch(/API-TEST|example\.com|203\.0\.113/);
    expect((await send({ ...good(), message: "From another address." }, address(4))).status).toBe(201);
    expect(made).toHaveLength(APPLICATIONS_PER_ADDRESS_PER_DAY);
  });
});

describe("reading the answer with the code", () => {
  it("FR-APP-02: the code shows the state and nothing about the person, however it is typed; a wrong code is not found", async () => {
    const res = await answerFor(code);
    expect(res.status).toBe(200);
    const answer = res.data as ApplicationAnswer;
    // Changed on purpose on 2026-12-11 (docs/partly-plan.md, item 5): the answer also says since when the application is on the waiting list and when it was withdrawn.
    expect(Object.keys(answer).sort()).toEqual(["answer", "decidedAt", "dormitoryName", "listedAt", "moveInDate", "sentAt", "status", "withdrawnAt"]);
    expect(answer).toMatchObject({ status: "waiting", moveInDate: inDays(30), dormitoryName: null, answer: null, decidedAt: null, listedAt: null, withdrawnAt: null });
    expect(JSON.stringify(answer)).not.toMatch(/API-TEST|example\.com|600/);
    expect((await answerFor(` ${code.toLowerCase().replace(/-/g, " ")} `)).status).toBe(200);
    const wrong = `${code.slice(0, -1)}${code.endsWith("A") ? "B" : "A"}`;
    for (const typed of [wrong, "", "ABCD", "ABCD-EFGH-IJKL", null, 5, { $ne: "" }, id]) expect((await answerFor(typed)).status, String(typed)).toBe(404);
    expect((await answerFor(code, OTHER_SITE)).status).toBe(403);
    // The address answers no reading request: the code never travels in an address.
    expect((await call(`/api/applications/status?code=${encodeURIComponent(code)}`)).status).toBe(405);
  });
});

describe("the office", () => {
  it("FR-APP-04: only an administrator gets the applications, with what the office needs to answer", async () => {
    for (const [name, cookie] of [["student", student1], ["technician", tech1], ["warden", warden], ["cleaner", cleaner]] as const) expect((await call("/api/applications", { cookie })).status, name).toBe(403);
    expect((await call("/api/applications")).status).toBe(401);
    const list = await board();
    const mine = list.applications.find((a) => a.id === id)!;
    expect(mine).toMatchObject({ fullName: NAME, email: EMAIL, phone: PHONE, dormitoryName: null, moveInDate: inDays(30), language: "lt", status: "waiting", answer: null, decidedAt: null, decidedByName: null });
    expect(list.waiting).toBeGreaterThanOrEqual(1);
    if (dormitory) expect(list.applications.find((a) => a.id === second)).toMatchObject({ dormitoryName: dormitory.name, phone: null });
    // Waiting applications stand first.
    const states = list.applications.map((a) => a.status);
    expect(states.lastIndexOf("waiting")).toBeLessThan(states.findIndex((s) => s !== "waiting") === -1 ? states.length : states.findIndex((s) => s !== "waiting"));
    expect(JSON.stringify(list)).not.toMatch(/addressHash|phoneEnc|decidedById/);
  });
  it("FR-APP-05: only an administrator decides, from this site; a rejection needs a reason", async () => {
    const reject = { action: "reject", text: "No free place this term. (A made-up answer of the tests.)" };
    for (const [name, cookie] of [["student", student1], ["technician", tech1], ["warden", warden], ["cleaner", cleaner]] as const) expect((await decide(cookie, id, reject)).status, name).toBe(403);
    expect((await decide(undefined, id, reject)).status).toBe(401);
    expect((await decide(admin, id, reject, OTHER_SITE)).status).toBe(403);
    for (const bad of [{}, { action: "reject" }, { action: "reject", text: "  " }, { action: "reject", text: "x".repeat(501) }, { action: "delete" }, { action: "accept", status: "rejected" }]) {
      expect((await decide(admin, id, bad)).status, JSON.stringify(bad).slice(0, 40)).toBe(400);
    }
    expect((await decide(admin, "no-such-application", reject)).status).toBe(404);
    expect((await row(id)).status).toBe("waiting");
  });
  it("FR-APP-05: an application is rejected once, with the reason; the applicant reads it with the code; nothing changes it afterwards", async () => {
    const reason = "No free place this term. (A made-up answer of the tests.)";
    const res = await decide(admin, id, { action: "reject", text: `  ${reason}  ` });
    expect(res.status).toBe(200);
    expect(res.data.status).toBe("rejected");
    const stored = await row(id);
    expect(stored).toMatchObject({ status: "rejected", decisionText: reason, decidedById: "test-admin" });
    expect(String(stored.decidedAt) > String(stored.createdAt)).toBe(true);
    expect((await answerFor(code)).data).toMatchObject({ status: "rejected", answer: reason, decidedAt: stored.decidedAt });
    for (const again of [{ action: "accept" }, { action: "reject", text: "Another reason." }]) expect((await decide(admin, id, again)).status).toBe(409);
    expect(await row(id)).toMatchObject({ status: "rejected", decisionText: reason, decidedAt: stored.decidedAt });
    const mine = (await board()).applications.find((a) => a.id === id)!;
    expect(mine).toMatchObject({ status: "rejected", answer: reason, decidedByName: "Test Administrator" });
  });
  it("FR-APP-05: accepting needs no note and makes no account", async () => {
    if (!dormitory) return;
    const res = await decide(admin, second, { action: "accept" });
    expect(res.status).toBe(200);
    expect(await row(second)).toMatchObject({ status: "accepted", decisionText: null, decidedById: "test-admin" });
    expect((await users.list({ queries: [Query.equal("email", EMAIL)] })).total).toBe(0);
  });
  it("FR-APP-06: sending and deciding are in the security event log without the name; every administrator was told without the name", async () => {
    const sent = await events("room-application-sent", id);
    expect(sent).toHaveLength(1);
    expect(sent[0]).toMatchObject({ outcome: "ok", actorId: null, targetType: "room-application", detail: "Application for a room sent (any dormitory)." });
    const decided = await events("room-application-decided", id);
    expect(decided).toHaveLength(1);
    expect(decided[0]).toMatchObject({ outcome: "ok", actorId: "test-admin", actorRole: "admin", detail: "Application for a room rejected." });
    expect(JSON.stringify([...sent, ...decided])).not.toMatch(/API-TEST|example\.com/);
    const notes = await notesAt(String((await row(id)).createdAt));
    expect(notes.some((n) => n.userId === "test-admin")).toBe(true);
    for (const note of notes) {
      expect(note).toMatchObject({ title: "New application for a room", link: "/admin/applications", body: `Any dormitory, from ${inDays(30)}` });
      expect(JSON.stringify(note)).not.toMatch(/API-TEST|example\.com/);
    }
  });
});
