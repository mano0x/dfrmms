/**
 * The requirement rows that were "Partly" until 11 December 2026
 * (docs/partly-plan.md), tested against the running application (Appwrite
 * backend). Run with:
 *   npm run test:api -- tests/api/partly.test.ts
 *
 * Test accounts and made-up people only:
 *   - test student 4 saves a home address, two more emergency contacts and
 *     the times they are usually in the room; the three columns are put back
 *     afterwards as they were (FR-E-01, FR-E-02, FR-UX-08);
 *   - test student 4 asks for a community role, the test administrator
 *     answers, and an event of an organiser is published at once
 *     (FR-P-01 to FR-P-04);
 *   - a made-up person applies for a room from a made-up network address of
 *     a range kept for documentation (198.51.100.x), is put on the waiting
 *     list and withdraws with the code (FR-A-01, FR-A-02).
 * "Accept and add the student" (FR-A-03) sends an invitation e-mail, so its
 * full way runs only when DFRMMS_SEND_TEST_INVITES is "yes"; without it only
 * the refusals are tested, and they make nothing.
 *
 * Afterwards the file removes, with the server key: the role requests of
 * the test students, the events and applications with this file's marks,
 * the notifications about them (every administrator is told about a role
 * request and a withdrawal, also a real one, so those rows are found by
 * their kind and the time of this run), an account the last part made, and
 * the log entries of the run.
 */
import { createHash } from "node:crypto";
import { Query } from "node-appwrite";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { normaliseCode, type ApplicationAnswer, type ApplicationsBoard } from "../../lib/applications";
import type { MyCommunityRole, OfficeCommunityRole } from "../../lib/community-roles";
import { clockParts } from "../../lib/visit-time";
import { BASE, RUN_STARTED, call, persistently, removeTestEvents, signIn, tablesDB, users } from "./helpers";

const DB = "dfrmms";
const OTHER_SITE = "https://evil.example";
const SEND = process.env.DFRMMS_SEND_TEST_INVITES === "yes";
const RUN = Date.now().toString(36);
const TEST_STUDENTS = ["test-student1", "test-student2", "test-student3", "test-student4", "test-roomless1"];
const EVENT_MARK = "API-TEST-ROLE";
const APPLICANT_MARK = "API-TEST waiting";
const EMAIL_PREFIX = "dfrmms.test.partly.";
const REASON = "A made-up reason of the server tests.";
const HOME = "Made-up street 1, Made-up town";
const CONTACTS = [{ name: "Made-up Contact Two", phone: "+370 600 00002", relation: "aunt" }, { name: "Made-up Contact Three", phone: "+370 600 00003", relation: "" }];
const base = 1 + (Date.now() % 200);
const address = (n: number) => `198.51.100.${(base + n) % 250}`;
const today = clockParts(new Date()).date;
const inDays = (days: number) => {
  const d = new Date(`${today}T00:00:00.000Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
};
let student3 = "", student4 = "", roomless = "", tech1 = "", admin = "", warden = "";
let before: Record<string, unknown> = {};
let roleId = "", code = "", applicationId = "", secondCode = "";
const made: string[] = [];

const all = async (tableId: string, queries: string[] = []) => (await tablesDB.listRows({ databaseId: DB, tableId, queries: [...queries, Query.limit(500)] })).rows;
const drop = (tableId: string, rowId: string) => tablesDB.deleteRow({ databaseId: DB, tableId, rowId }).catch(() => {});
const row = (tableId: string, rowId: string) => tablesDB.getRow({ databaseId: DB, tableId, rowId });
const save = (cookie: string | undefined, body: Record<string, unknown>, origin?: string) => call("/api/profile", { method: "PATCH", cookie, body, origin });
const ask = (cookie: string | undefined, body: Record<string, unknown>, origin?: string) => call("/api/community-roles", { method: "POST", cookie, body, origin });
const decide = (cookie: string | undefined, id: string, body: Record<string, unknown>, origin?: string) => call(`/api/community-roles/${id}`, { method: "PATCH", cookie, body, origin });
const myRoles = async (cookie: string) => (await call("/api/community-roles/mine", { cookie })).data.roles as MyCommunityRole[];
const propose = (cookie: string, title: string) =>
  call("/api/dorm-events", { method: "POST", cookie, body: { title: `${EVENT_MARK} ${title}`, description: "A made-up event of the server tests.", place: "Common room, floor 1", date: inDays(60), from: "18:00", until: "20:00", capacity: 2 } });
const rowIdOf = (typed: string) => createHash("sha256").update(`dfrmms.room-application.v1:${normaliseCode(typed)}`).digest("hex").slice(0, 32);
const applicant = (who: string) => ({ fullName: `${APPLICANT_MARK} ${RUN} ${who}`, email: `${EMAIL_PREFIX}${RUN}.${who}@example.com`, phone: "", dormitoryId: "", moveInDate: inDays(30), message: "A made-up application of the tests.", language: "en", privacyRead: true });
/** Send the application form as a browser without a session would, from a made-up address. */
async function apply(who: string, from: string) {
  const res = await fetch(`${BASE}/api/applications`, { method: "POST", headers: { "Content-Type": "application/json", "X-Real-IP": from, Origin: BASE }, body: JSON.stringify(applicant(who)), redirect: "manual" });
  return { status: res.status, data: await res.json().catch(() => null) };
}
const answerFor = async (typed: string) => (await call("/api/applications/status", { method: "POST", body: { code: typed } })).data as ApplicationAnswer;
const list = (cookie: string | undefined, id: string, body: Record<string, unknown> = {}, origin?: string) => call(`/api/applications/${id}/list`, { method: "POST", cookie, body, origin });
const withdraw = (typed: unknown, origin?: string) => call("/api/applications/withdraw", { method: "POST", body: { code: typed }, origin });
const add = (cookie: string | undefined, id: string, body: Record<string, unknown>, origin?: string) => call(`/api/applications/${id}/student`, { method: "POST", cookie, body, origin });
/** The database and the server write the same moment in two ways ("+00:00" and "Z"): compare the moments, not the letters. */
const moment = (value: unknown) => Date.parse(String(value));
const logged = async (type: string, queries: string[]) => all("security_events", [Query.equal("type", type), Query.greaterThan("createdAt", RUN_STARTED), ...queries]);

/** The three columns of test student 4 that this file writes, as they were before. */
const putBack = () => tablesDB.updateRow({ databaseId: DB, tableId: "users", rowId: "test-student4", data: { visitSlots: before.visitSlots ?? null, homeAddressEnc: before.homeAddressEnc ?? null, emergencyMoreEnc: before.emergencyMoreEnc ?? null } });

async function cleanUp() {
  for (const one of await all("community_roles", [Query.equal("studentId", TEST_STUDENTS)])) await drop("community_roles", one.$id);
  for (const event of await all("dorm_events", [Query.startsWith("title", EVENT_MARK)])) await drop("dorm_events", event.$id);
  for (const one of await all("room_applications", [Query.startsWith("fullName", APPLICANT_MARK)])) {
    for (const note of await all("notifications", [Query.equal("type", "application-new"), Query.equal("createdAt", String(one.createdAt))])) await drop("notifications", note.$id);
    await drop("room_applications", one.$id);
  }
  // Whoever they went to: the notifications of this run about a role, a withdrawal, or an event with this file's mark.
  for (const type of ["community-role-asked", "community-role-decided", "application-withdrawn"]) {
    for (const note of await all("notifications", [Query.equal("type", type), Query.greaterThan("createdAt", RUN_STARTED)])) await drop("notifications", note.$id);
  }
  for (const note of await all("notifications", [Query.startsWith("type", "event-"), Query.greaterThan("createdAt", RUN_STARTED)])) {
    if (String(note.body ?? "").includes(EVENT_MARK) || String(note.title ?? "").includes(EVENT_MARK)) await drop("notifications", note.$id);
  }
  // An account that "Accept and add the student" made (only with DFRMMS_SEND_TEST_INVITES=yes), also of a run that broke off.
  const profiles = await all("users", [Query.startsWith("email", EMAIL_PREFIX)]);
  for (const id of new Set([...profiles.map((p) => p.$id as string), ...made])) {
    for (const n of await all("notifications", [Query.equal("userId", id)])) await drop("notifications", n.$id);
    await drop("users", id);
    await users.delete({ userId: id }).catch(() => users.delete({ userId: id }).catch(() => {}));
  }
}

beforeAll(async () => {
  [student3, student4, roomless, tech1, admin, warden] = await Promise.all(["student3", "student4", "roomless1", "tech1", "admin", "warden"].map((name) => signIn(name)));
  before = await row("users", "test-student4");
  await persistently(cleanUp);
}, 120_000);

afterAll(async () => {
  await persistently(putBack);
  await persistently(cleanUp);
  await persistently(() => removeTestEvents(RUN_STARTED, made));
});

describe("the profile: when the student is in the room, a home address, more emergency contacts", () => {
  it("FR-UX-08: a student ticks the times of the week they are usually in the room; a time that is not on the list is refused", async () => {
    expect((await save(undefined, { visitSlots: ["1m"] })).status).toBe(401);
    expect((await save(student4, { visitSlots: ["1m"] }, OTHER_SITE)).status).toBe(403);
    for (const bad of [["8m"], ["1x"], ["monday morning"], [1]]) expect((await save(student4, { visitSlots: bad })).status, JSON.stringify(bad)).toBe(400);
    const saved = await save(student4, { visitSlots: ["1m", "3e", "7a"] });
    expect(saved.status).toBe(200);
    expect([...saved.data.profile.visit.visitSlots].sort()).toEqual(["1m", "3e", "7a"]);
    expect([...(await call("/api/profile", { cookie: student4 })).data.profile.visit.visitSlots].sort()).toEqual(["1m", "3e", "7a"]);
    // The administrator reads the ticks on the student's page.
    const office = await call("/api/students/test-student4", { cookie: admin });
    expect([...office.data.visit.visitSlots].sort()).toEqual(["1m", "3e", "7a"]);
  });
  it("FR-E-01: a student saves a home address; it is stored encrypted and the office sees only that there is one", async () => {
    expect((await save(student4, { homeAddress: "x".repeat(201) })).status).toBe(400);
    const saved = await save(student4, { homeAddress: HOME });
    expect(saved.status).toBe(200);
    expect(saved.data.profile.homeAddress).toBe(HOME);
    const stored = await row("users", "test-student4");
    expect(String(stored.homeAddressEnc)).not.toContain("Made-up");
    expect(String(stored.homeAddressEnc).length).toBeGreaterThan(40);
    const office = await call("/api/students/test-student4", { cookie: admin });
    expect(office.data.contact).toMatchObject({ hasHomeAddress: true });
    expect(JSON.stringify(office.data)).not.toContain("Made-up street");
  });
  it("FR-E-02: a student saves a second and a third emergency contact, and not a fourth; they are stored encrypted", async () => {
    expect((await save(student4, { moreContacts: [...CONTACTS, CONTACTS[0]] })).status).toBe(400);
    expect((await save(student4, { moreContacts: [{ name: "x", phone: "+370 600 00002" }] })).status).toBe(400);
    const saved = await save(student4, { moreContacts: CONTACTS });
    expect(saved.status).toBe(200);
    expect(saved.data.profile.moreContacts).toEqual(CONTACTS);
    // Saving them changed nothing else of the profile.
    expect(saved.data.profile.homeAddress).toBe(HOME);
    const stored = await row("users", "test-student4");
    expect(String(stored.emergencyMoreEnc)).not.toMatch(/Made-up|600 00002/);
    const office = await call("/api/students/test-student4", { cookie: admin });
    expect(office.data.contact).toMatchObject({ hasMoreContacts: true });
    expect(JSON.stringify(office.data)).not.toMatch(/Made-up Contact|600 00002/);
  });
  it("FR-E-01, FR-E-02: only an administrator reads them, with a reason, and the look is in the log", async () => {
    const look = (cookie: string | undefined, body: Record<string, unknown>) => call("/api/students/test-student4/contact", { method: "POST", cookie, body });
    expect((await look(undefined, { reason: REASON })).status).toBe(401);
    for (const [name, cookie] of [["student", student3], ["technician", tech1], ["warden", warden]] as const) expect((await look(cookie, { reason: REASON })).status, name).toBe(403);
    expect((await look(admin, {})).status).toBe(400);
    const seen = await look(admin, { reason: REASON });
    expect(seen.status).toBe(200);
    expect(seen.data.contact.homeAddress).toBe(HOME);
    expect(seen.data.contact.moreContacts).toEqual(CONTACTS);
    const lines = await logged("contact-viewed", [Query.equal("actorId", "test-admin"), Query.equal("subjectId", "test-student4")]);
    expect(lines).toHaveLength(1);
    expect(String(lines[0].detail)).not.toMatch(/Made-up street|Made-up Contact/);
  });
  it("FR-E-01, FR-E-02, FR-UX-08: the student removes them again", async () => {
    const cleared = await save(student4, { homeAddress: "", moreContacts: [], visitSlots: [] });
    expect(cleared.status).toBe(200);
    expect(cleared.data.profile).toMatchObject({ homeAddress: null, moreContacts: [] });
    expect(cleared.data.profile.visit.visitSlots).toEqual([]);
    const office = await call("/api/students/test-student4", { cookie: admin });
    expect(office.data.contact).toMatchObject({ hasHomeAddress: false, hasMoreContacts: false });
  });
});

describe("community roles", () => {
  it("FR-P-01: only a student who lives in a dormitory asks, from this site, for a role of the list; one request waits at a time", async () => {
    expect((await ask(undefined, { role: "event-organiser" })).status).toBe(401);
    for (const [name, cookie] of [["technician", tech1], ["warden", warden], ["administrator", admin]] as const) expect((await ask(cookie, { role: "event-organiser" })).status, name).toBe(403);
    expect((await ask(student4, { role: "event-organiser" }, OTHER_SITE)).status).toBe(403);
    for (const bad of [{}, { role: "president" }, { role: "event-organiser", status: "approved" }, { role: "event-organiser", studentId: "test-student3" }]) expect((await ask(student4, bad)).status, JSON.stringify(bad)).toBe(400);
    expect((await ask(roomless, { role: "event-organiser" })).status).toBe(409);
    const asked = await ask(student4, { role: "event-organiser" });
    expect(asked.status).toBe(201);
    roleId = asked.data.id;
    expect(await row("community_roles", roleId)).toMatchObject({ studentId: "test-student4", role: "event-organiser", status: "asked", reason: null, decidedById: null, $permissions: [] });
    expect((await ask(student4, { role: "event-organiser" })).status).toBe(409);
    expect((await all("notifications", [Query.equal("type", "community-role-asked"), Query.equal("userId", "test-admin"), Query.greaterThan("createdAt", RUN_STARTED)])).length).toBe(1);
    const lines = await logged("community-role-asked", [Query.equal("actorId", "test-student4")]);
    expect(lines.map((e) => e.targetId)).toEqual([roleId]);
  });
  it("FR-P-02: a student sees only their own requests; only an administrator gets the list of all, with the names", async () => {
    const mine = await myRoles(student4);
    expect(mine.find((r) => r.id === roleId)).toMatchObject({ role: "event-organiser", status: "asked" });
    expect(JSON.stringify(mine)).not.toMatch(/test-student4|test-admin/);
    expect((await myRoles(student3)).map((r) => r.id)).not.toContain(roleId);
    const office = (await call("/api/community-roles", { cookie: admin })).data.roles as OfficeCommunityRole[];
    expect(office.find((r) => r.id === roleId)).toMatchObject({ student: "Test Student Four", status: "asked" });
    for (const [name, cookie] of [["student", student4], ["warden", warden], ["technician", tech1]] as const) expect((await call("/api/community-roles", { cookie })).status, name).toBe(403);
    expect((await call("/api/community-roles/mine", { cookie: admin })).status).toBe(403);
    expect((await call("/api/community-roles/mine")).status).toBe(401);
  });
  it("FR-P-03: only an administrator answers, once; a refusal and an ending need a reason; the student is told", async () => {
    expect((await decide(undefined, roleId, { action: "approve" })).status).toBe(401);
    for (const [name, cookie] of [["student", student4], ["warden", warden]] as const) expect((await decide(cookie, roleId, { action: "approve" })).status, name).toBe(403);
    expect((await decide(admin, roleId, { action: "approve" }, OTHER_SITE)).status).toBe(403);
    for (const bad of [{}, { action: "refuse" }, { action: "refuse", reason: "short" }, { action: "end" }, { action: "delete" }]) expect((await decide(admin, roleId, bad)).status, JSON.stringify(bad)).toBe(400);
    expect((await decide(admin, "no-such-request", { action: "approve" })).status).toBe(404);
    // A role that was not approved cannot be ended.
    expect((await decide(admin, roleId, { action: "end", reason: REASON })).status).toBe(409);
    const approved = await decide(admin, roleId, { action: "approve" });
    expect(approved.status).toBe(200);
    expect(approved.data.status).toBe("approved");
    expect(await row("community_roles", roleId)).toMatchObject({ status: "approved", decidedById: "test-admin", reason: null });
    expect((await decide(admin, roleId, { action: "approve" })).status).toBe(409);
    expect((await decide(admin, roleId, { action: "refuse", reason: REASON })).status).toBe(409);
    expect((await myRoles(student4)).find((r) => r.id === roleId)).toMatchObject({ status: "approved" });
    expect((await all("notifications", [Query.equal("type", "community-role-decided"), Query.equal("userId", "test-student4"), Query.greaterThan("createdAt", RUN_STARTED)])).length).toBe(1);
    const lines = await logged("community-role-decided", [Query.equal("actorId", "test-admin")]);
    expect(lines.map((e) => [e.targetId, e.subjectId])).toEqual([[roleId, "test-student4"]]);
  });
  it("FR-P-04: an event of an approved event organiser is published at once; of another student it waits; after the role ends it waits again", async () => {
    const byOrganiser = await propose(student4, "Organiser");
    expect(byOrganiser.status).toBe(201);
    expect(byOrganiser.data.status).toBe("published");
    expect(await row("dorm_events", byOrganiser.data.id)).toMatchObject({ status: "published", proposedById: "test-student4", decidedById: "test-student4" });
    const byOther = await propose(student3, "Other student");
    expect(byOther.status).toBe(201);
    expect(byOther.data.status).toBe("proposed");
    const ended = await decide(admin, roleId, { action: "end", reason: REASON });
    expect(ended.status).toBe(200);
    expect(await row("community_roles", roleId)).toMatchObject({ status: "ended", reason: REASON, endedById: "test-admin" });
    const afterwards = await propose(student4, "After the role");
    expect(afterwards.status).toBe(201);
    expect(afterwards.data.status).toBe("proposed");
    // The student reads why the role ended, and can ask again.
    expect((await myRoles(student4)).find((r) => r.id === roleId)).toMatchObject({ status: "ended", reason: REASON });
  });
});

describe("applications: the waiting list and withdrawing", () => {
  it("FR-A-01: only an administrator puts a waiting application on the waiting list, once; the applicant reads it with the code", async () => {
    const sent = await apply("one", address(1));
    expect(sent.status).toBe(201);
    code = sent.data.code as string;
    applicationId = rowIdOf(code);
    expect((await list(undefined, applicationId)).status).toBe(401);
    for (const [name, cookie] of [["student", student4], ["warden", warden], ["technician", tech1]] as const) expect((await list(cookie, applicationId)).status, name).toBe(403);
    expect((await list(admin, applicationId, {}, OTHER_SITE)).status).toBe(403);
    expect((await list(admin, "no-such-application")).status).toBe(404);
    const listed = await list(admin, applicationId, { text: "A made-up note of the tests." });
    expect(listed.status).toBe(200);
    const stored = await row("room_applications", applicationId);
    expect(stored).toMatchObject({ status: "waiting", listedById: "test-admin", decisionText: "A made-up note of the tests.", decidedAt: null });
    expect(moment(stored.listedAt)).toBe(moment(listed.data.listedAt));
    expect((await list(admin, applicationId)).status).toBe(409);
    const answer = await answerFor(code);
    expect(answer).toMatchObject({ status: "waiting", withdrawnAt: null });
    expect(moment(answer.listedAt)).toBe(moment(listed.data.listedAt));
    expect(JSON.stringify(answer)).not.toMatch(/test-admin|API-TEST|example\.com/);
    const board = (await call("/api/applications", { cookie: admin })).data as ApplicationsBoard;
    const onBoard = board.applications.find((a) => a.id === applicationId);
    expect(onBoard).toMatchObject({ status: "waiting" });
    expect(moment(onBoard?.listedAt)).toBe(moment(listed.data.listedAt));
    const lines = await logged("room-application-listed", [Query.equal("targetId", applicationId)]);
    expect(lines.map((e) => e.detail)).toEqual(["Application for a room put on the waiting list."]);
  });
  it("FR-A-02: the applicant withdraws with the code, from this site, once; the office is told without the name and cannot decide it any more", async () => {
    expect((await withdraw(code, OTHER_SITE)).status).toBe(403);
    for (const wrong of ["AAAA-BBBB-CCCC", "", 12, null]) expect((await withdraw(wrong)).status, String(wrong)).toBe(404);
    const done = await withdraw(code.toLowerCase());
    expect(done.status).toBe(200);
    expect(done.data.status).toBe("withdrawn");
    const stored = await row("room_applications", applicationId);
    expect(stored).toMatchObject({ status: "withdrawn", decidedAt: null, decidedById: null });
    expect(moment(stored.withdrawnAt)).toBe(moment(done.data.withdrawnAt));
    expect((await withdraw(code)).status).toBe(409);
    const answer = await answerFor(code);
    expect(answer).toMatchObject({ status: "withdrawn" });
    expect(moment(answer.withdrawnAt)).toBe(moment(done.data.withdrawnAt));
    // Nothing is decided, listed or added after a withdrawal.
    expect((await call(`/api/applications/${applicationId}`, { method: "PATCH", cookie: admin, body: { action: "accept" } })).status).toBe(409);
    expect((await list(admin, applicationId)).status).toBe(409);
    expect((await add(admin, applicationId, { studentNumber: `P${RUN}` })).status).toBe(409);
    const lines = await logged("room-application-withdrawn", [Query.equal("targetId", applicationId)]);
    expect(lines.map((e) => [e.actorId ?? null, e.detail])).toEqual([[null, "Application for a room withdrawn by the applicant with the code."]]);
    const notes = await all("notifications", [Query.equal("type", "application-withdrawn"), Query.equal("userId", "test-admin"), Query.greaterThan("createdAt", RUN_STARTED)]);
    expect(notes).toHaveLength(1);
    expect(`${notes[0].title} ${notes[0].body}`).not.toMatch(/API-TEST|example\.com/);
  });
  it("FR-A-03: \"Accept and add the student\" is for an administrator only, from this site, with a student ID, and for an application the server knows", async () => {
    const sent = await apply("two", address(2));
    expect(sent.status).toBe(201);
    secondCode = sent.data.code as string;
    const id = rowIdOf(secondCode);
    expect((await add(undefined, id, { studentNumber: `P${RUN}` })).status).toBe(401);
    for (const [name, cookie] of [["student", student4], ["warden", warden], ["technician", tech1]] as const) expect((await add(cookie, id, { studentNumber: `P${RUN}` })).status, name).toBe(403);
    expect((await add(admin, id, { studentNumber: `P${RUN}` }, OTHER_SITE)).status).toBe(403);
    for (const bad of [{}, { studentNumber: "" }, { studentNumber: "x".repeat(60) }]) expect((await add(admin, id, bad)).status, JSON.stringify(bad)).toBe(400);
    expect((await add(admin, "no-such-application", { studentNumber: `P${RUN}` })).status).toBe(404);
    // None of the refusals made an account or changed the application.
    expect(await row("room_applications", id)).toMatchObject({ status: "waiting", studentId: null, decidedAt: null });
    expect(await all("users", [Query.startsWith("email", EMAIL_PREFIX)])).toHaveLength(0);
  });
});

describe.skipIf(!SEND)("applications: accept and add the student, with an invitation e-mail (only with DFRMMS_SEND_TEST_INVITES=yes)", () => {
  it("FR-A-03: the account is made from the stored application, the application is accepted and points to the account", async () => {
    const id = rowIdOf(secondCode);
    const done = await add(admin, id, { studentNumber: `P${RUN}`.slice(0, 20), text: "A made-up answer of the tests." });
    expect(done.status).toBe(201);
    made.push(done.data.studentId);
    expect(done.data).toMatchObject({ status: "accepted", invitationSent: true });
    expect(await row("room_applications", id)).toMatchObject({ status: "accepted", studentId: done.data.studentId, decidedById: "test-admin", decisionText: "A made-up answer of the tests." });
    expect(await row("users", done.data.studentId)).toMatchObject({ role: "student", name: applicant("two").fullName, email: applicant("two").email });
    // The applicant reads the answer with the code, and the application cannot be accepted twice.
    expect(await answerFor(secondCode)).toMatchObject({ status: "accepted" });
    expect((await add(admin, id, { studentNumber: `Q${RUN}`.slice(0, 20) })).status).toBe(409);
  });
});
