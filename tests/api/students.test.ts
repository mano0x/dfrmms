/**
 * Phase 3 of the upgrade: students and their profiles. HTTP-level tests
 * against a running site (see tests/api/auth.test.ts for how to run them).
 *
 * The tests add three made-up students (e-mail addresses that start with
 * dfrmms.stutest.) in a dormitory of their own named STU-TEST, and remove
 * all of it afterwards: the accounts, their profiles, stays, notes and
 * notifications, the rooms and the log entries. No account that existed
 * before is changed. Needs the database step of Phase 3
 * (npm run appwrite:setup).
 */
import { createHash } from "node:crypto";
import { Query } from "node-appwrite";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { today } from "../../lib/accommodation";
import { bedIdOf } from "../../lib/bed-plan";
import { SETTINGS } from "../../lib/settings";
import { BASE, RUN_STARTED, call, persistently, removeTestEvents, signIn, tablesDB, users } from "./helpers";

const DB = "dfrmms";
const MARK = "STU-TEST";
const RUN = Date.now().toString(36);
const EMAIL_PREFIX = "dfrmms.stutest.";
const emailOf = (who: string) => `${EMAIL_PREFIX}${RUN}.${who}@example.com`;
const numberOf = (who: string) => `t${RUN}-${who}`; // typed in small letters on purpose; stored in capitals
const TODAY = today();
const day = (offset: number) => {
  const d = new Date(`${TODAY}T00:00:00.000Z`);
  d.setUTCDate(d.getUTCDate() + offset);
  return d.toISOString().slice(0, 10);
};
/**
 * No session at all. Written as an empty text and not as `undefined`: the helpers below use the
 * administrator when no cookie is given, and `undefined` would silently mean exactly that.
 */
const NOBODY = "";
const MUST_CHANGE = "Choose your own password first. The one you have was set for you.";
// Made-up values. The passwords exist only for the minutes of this run.
const PASSWORD = { a: `Begin-${RUN}-Aa1!`, aOwn: `Mine-${RUN}-Bb2!`, aAgain: `Again-${RUN}-Cc3!`, b: `Begin-${RUN}-Dd4!`, c: `Begin-${RUN}-Ee5!` };
const PHONE = { a: "+370 600 00001", aNew: "+370 600 00002", contact: "+370 600 00003" };
const CONTACT = { name: "Stutest Contact", phone: PHONE.contact, relation: "Aunt" };
const REASON = "The student did not answer the door and a pipe is leaking.";

let admin = "", tech = "", student1 = "", warden = "";
let dormId = "", typeId = "", room1 = "", room2 = "";
let a = "", b = "", c = ""; // the IDs of the three students
let cookieA = "", cookieB = "";
const createdIds: string[] = [];

const all = async (tableId: string, queries: string[] = []) => (await tablesDB.listRows({ databaseId: DB, tableId, queries: [...queries, Query.limit(500)] })).rows;
const drop = (tableId: string, rowId: string) =>
  tablesDB.deleteRow({ databaseId: DB, tableId, rowId }).catch(() => tablesDB.deleteRow({ databaseId: DB, tableId, rowId }).catch(() => {}));
const post = (path: string, cookie: string | undefined, body: unknown, origin?: string) => call(path, { method: "POST", cookie, body, origin });
const patch = (path: string, cookie: string | undefined, body: unknown, origin?: string) => call(path, { method: "PATCH", cookie, body, origin });
const accountsWithEmail = async (email: string) => (await users.list({ queries: [Query.equal("email", [email])] })).total;
const profilesWithEmail = async (email: string) => (await all("users", [Query.equal("email", email)])).length;
const pathOf = (location: string | null) => (location ? new URL(location, BASE).pathname : null);
const staysOf = (id: string) => all("allocations", [Query.equal("residentId", id)]);
const eventsOf = (type: string, subjectId: string) => all("security_events", [Query.equal("type", type), Query.equal("subjectId", subjectId)]);
const student = (who: string, over: Record<string, unknown> = {}) => ({
  name: `${MARK} ${who.toUpperCase()}`, studentNumber: numberOf(who), email: emailOf(who), password: `Begin-${RUN}-${who}9!`, ...over,
});
/** Sign in with an e-mail address and a password; returns the status, the body and the session cookie. */
async function signInWith(email: string, password: string) {
  const res = await call("/api/auth/login", { method: "POST", body: { email, password } });
  return { status: res.status, user: res.data?.user ?? null, cookie: (res.headers.get("set-cookie") ?? "").split(";")[0] };
}
const clearLockout = (email: string) => drop("auth_attempts", createHash("sha256").update(email).digest("hex").slice(0, 32));

/** Remove everything these tests create: the made-up students and the dormitory named STU-TEST. */
async function cleanUp() {
  const made = await all("users", [Query.startsWith("email", EMAIL_PREFIX)]);
  // Also the sign-in accounts themselves: an account whose profile row is already gone must not stay behind.
  const orphans: string[] = [];
  for (let offset = 0; offset < 5000; offset += 100) {
    const page = await users.list({ queries: [Query.limit(100), Query.offset(offset)] });
    orphans.push(...page.users.filter((u) => u.email.startsWith(EMAIL_PREFIX) && u.email.endsWith("@example.com")).map((u) => u.$id));
    if (page.users.length < 100) break;
  }
  const ids = [...new Set([...made.map((p) => p.$id as string), ...createdIds, ...orphans])];
  for (const id of ids) {
    for (const s of await staysOf(id)) await drop("allocations", s.$id);
    for (const n of await all("staff_notes", [Query.equal("studentId", id)])) await drop("staff_notes", n.$id);
    for (const n of await all("notifications", [Query.equal("userId", id)])) await drop("notifications", n.$id);
    await drop("users", id);
    // Tried twice; an account that still exists afterwards fails the clean-up, so it is run again (see `persistently`).
    await users.delete({ userId: id }).catch(() => users.delete({ userId: id }).catch(() => {}));
    if (await users.get({ userId: id }).then(() => true, () => false)) throw new Error("A made-up student could not be removed.");
  }
  for (const p of made) await clearLockout(p.email as string);
  const dormitories = (await all("dormitories")).filter((d) => String(d.name).startsWith(MARK));
  const rooms = dormitories.length ? await all("rooms", [Query.equal("dormitoryId", dormitories.map((d) => d.$id))]) : [];
  if (rooms.length) {
    for (const s of await all("allocations", [Query.equal("roomId", rooms.map((r) => r.$id))])) await drop("allocations", s.$id);
    for (const bed of await all("beds", [Query.equal("roomId", rooms.map((r) => r.$id))])) await drop("beds", bed.$id);
  }
  for (const r of rooms) await drop("rooms", r.$id);
  for (const d of dormitories) await drop("dormitories", d.$id);
  for (const t of (await all("room_types")).filter((t) => String(t.name).startsWith(MARK))) await drop("room_types", t.$id);
  for (const e of await all("security_events", [Query.equal("detail", `${MARK} filler`)])) await drop("security_events", e.$id);
  return ids;
}

beforeAll(async () => {
  await cleanUp(); // leftovers from an interrupted run
  [admin, tech, student1, warden] = await Promise.all([signIn("admin"), signIn("tech1"), signIn("student1"), signIn("warden")]);
  dormId = (await post("/api/accommodation/dormitories", admin, { name: `${MARK} House ${RUN}`, address: "SAMPLE address" })).data.dormitory.id;
  typeId = (await post("/api/accommodation/room-types", admin, { name: `${MARK} Double ${RUN}` })).data.roomType.id;
  const room = (number: string) => post("/api/accommodation/rooms", admin, { dormitoryId: dormId, number, floor: 5, roomTypeId: typeId, capacity: 2 });
  room1 = (await room("501")).data.room.id;
  room2 = (await room("502")).data.room.id;
});
afterAll(async () => {
  let ids: string[] = [];
  await persistently(async () => { ids = await cleanUp(); });
  await removeTestEvents(RUN_STARTED, ids);
});

describe("the list of students", () => {
  it("FR-STU-01: an administrator sees every student with their place, their reports and the state of the account", async () => {
    const res = await call("/api/students", { cookie: admin });
    expect(res.status).toBe(200);
    const list = res.data.students as { id: string; name: string; dormitoryName: string | null; roomNumber: string | null; reports: number; status: string }[];
    expect(list.find((s) => s.id === "test-student1")).toMatchObject({ name: "Test Student One", dormitoryName: "Dormitory A", roomNumber: "204", status: "active" });
    // Staff are not students.
    for (const staff of ["test-admin", "test-tech1", "test-warden"]) expect(list.some((s) => s.id === staff), staff).toBe(false);
    expect(res.data.dormitories.some((d: { id: string }) => d.id === dormId)).toBe(true);
  });
  it("FR-STU-01: a line of the list has no telephone number, no emergency contact and no stored secret", async () => {
    const text = JSON.stringify((await call("/api/students", { cookie: admin })).data);
    expect(text).not.toMatch(/phone|emergency|password|label/i);
  });
  it("SEC-04: the list is refused without a session, and to a student, a technician and a warden", async () => {
    expect((await call("/api/students")).status).toBe(401);
    for (const [who, cookie] of [["student", student1], ["technician", tech], ["warden", warden]] as const) expect((await call("/api/students", { cookie })).status, who).toBe(403);
  });
});

describe("adding a student", () => {
  it("FR-STU-03: an administrator adds a student with a room, a bed and a contract; the starting password is not sent back", async () => {
    const body = student("a", { password: PASSWORD.a, phone: PHONE.a, university: "SAMPLE University", preferredLanguage: "lt", roomId: room1, bedId: bedIdOf(room1, "A"), startDate: TODAY, endDate: day(200) });
    const res = await post("/api/students", admin, body);
    expect(res.status).toBe(201);
    a = res.data.student.id;
    createdIds.push(a);
    expect(res.data.student).toEqual({ id: a, name: `${MARK} A`, email: emailOf("a") });
    expect(JSON.stringify(res.data)).not.toContain(PASSWORD.a);

    const stored = await tablesDB.getRow({ databaseId: DB, tableId: "users", rowId: a });
    expect(stored).toMatchObject({ role: "student", studentNumber: numberOf("a").toUpperCase(), university: "SAMPLE University", preferredLanguage: "lt", entryWhenOut: false });
    expect(stored.$permissions).toEqual([]); // the browser is granted nothing
    const [stay] = await staysOf(a);
    expect(stay).toMatchObject({ roomId: room1, bedId: bedIdOf(room1, "A"), startDate: TODAY, endDate: day(200), status: "active" });
  });
  it("SEC-19: the telephone number is stored encrypted, not as typed", async () => {
    const stored = await tablesDB.getRow({ databaseId: DB, tableId: "users", rowId: a });
    expect(typeof stored.phoneEnc).toBe("string");
    // The shape of an encrypted value: version, key name, a 12-byte start value, a 16-byte seal and the data, each in base64url.
    expect(stored.phoneEnc).toMatch(/^v1\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]{16}\.[A-Za-z0-9_-]{22}\.[A-Za-z0-9_-]+$/);
    // Not the number in another spelling. (Three digits alone can stand in such a value by chance; the whole number cannot.)
    expect(stored.phoneEnc).not.toContain(PHONE.a.replace(/\D/g, ""));
    expect(JSON.stringify(stored)).not.toContain(PHONE.a);
  });
  it("FR-STU-04: the new account carries the role and the mark that the starting password must be replaced", async () => {
    expect((await users.get({ userId: a })).labels).toEqual(["student", "mustchangepw"]);
  });
  it("FR-STU-05: the student's page shows who they are and where they live, and says only whether contact details are stored", async () => {
    const res = await call(`/api/students/${a}`, { cookie: admin });
    expect(res.status).toBe(200);
    expect(res.data.student).toMatchObject({ id: a, name: `${MARK} A`, email: emailOf("a"), studentNumber: numberOf("a").toUpperCase(), university: "SAMPLE University", status: "active", mustChangePassword: true });
    expect(res.data.stay).toMatchObject({ dormitoryName: `${MARK} House ${RUN}`, roomNumber: "501", bedLetter: "A", startDate: TODAY, endDate: day(200), current: true, roommates: [] });
    // Changed on purpose on 2026-12-11 (docs/partly-plan.md, items 4 and 7): the further contacts and the home address are part of the same marks and of the same look. This student stored neither.
    expect(res.data.contact).toEqual({ hasPhone: true, hasEmergency: false, hasMoreContacts: false, hasHomeAddress: false });
    expect(res.data.reportCounts).toEqual({ total: 0, inProgress: 0, resolved: 0, closed: 0 });
    expect(JSON.stringify(res.data)).not.toContain(PHONE.a);
  });
  it("FR-STU-02: the same student ID in another spelling is refused, and no account is left behind", async () => {
    const res = await post("/api/students", admin, student("dup", { studentNumber: ` ${numberOf("a").toUpperCase()} ` }));
    expect(res.status).toBe(409);
    expect(res.data.error).toBe("A student with this student ID already exists.");
    expect(await accountsWithEmail(emailOf("dup"))).toBe(0);
    expect(await profilesWithEmail(emailOf("dup"))).toBe(0);
  });
  it("FR-STU-02: the same e-mail address is refused", async () => {
    const res = await post("/api/students", admin, student("other", { email: emailOf("a").toUpperCase() }));
    expect(res.status).toBe(409);
    expect(res.data.error).toBe("An account with this email already exists.");
    expect(await accountsWithEmail(emailOf("a"))).toBe(1);
  });
  it("FR-BED-04: a bed that somebody has is refused, and no account is left behind", async () => {
    const res = await post("/api/students", admin, student("bed", { roomId: room1, bedId: bedIdOf(room1, "A"), startDate: TODAY }));
    expect(res.status).toBe(409);
    expect(await accountsWithEmail(emailOf("bed"))).toBe(0);
    expect(await profilesWithEmail(emailOf("bed"))).toBe(0);
    expect(await staysOf(a)).toHaveLength(1);
  });
  it("SEC-07: a form that is not right is refused, and nothing is created", async () => {
    const bad: Record<string, unknown>[] = [
      { name: "" }, { name: "x".repeat(81) }, { studentNumber: "" }, { studentNumber: "a b" }, { studentNumber: "x".repeat(21) }, { email: "not-an-address" },
      { password: "short" }, { password: "x".repeat(129) }, { phone: "call me" }, { phone: "12345" }, { preferredLanguage: "fr" }, { university: "x".repeat(81) },
      { roomId: "../rooms" }, { bedId: bedIdOf(room1, "B") }, { startDate: TODAY }, { roomId: room1, startDate: "tomorrow" }, { roomId: room1, startDate: day(10), endDate: day(5) },
      { roomId: "no-such-room" }, { email: { $ne: "" } }, { name: ["x"] },
    ];
    for (const over of bad) expect((await post("/api/students", admin, student("bad", over))).status, JSON.stringify(over).slice(0, 50)).toBe(400);
    expect((await call("/api/students", { method: "POST", cookie: admin, body: "not an object" })).status).toBe(400);
    expect(await accountsWithEmail(emailOf("bad"))).toBe(0);
  });
  it("SEC-04: adding a student is refused without a session and to a student, a technician and a warden", async () => {
    expect((await post("/api/students", undefined, student("anon"))).status).toBe(401);
    for (const [who, cookie] of [["student", student1], ["technician", tech], ["warden", warden]] as const) expect((await post("/api/students", cookie, student("anon"))).status, who).toBe(403);
    expect(await accountsWithEmail(emailOf("anon"))).toBe(0);
  });
  it("SEC-06: adding a student from another site is refused", async () => {
    expect((await post("/api/students", admin, student("anon"), "https://evil.example")).status).toBe(403);
    expect(await accountsWithEmail(emailOf("anon"))).toBe(0);
  });
  it("FR-STU-03: a role, a label or a status sent along with the form is ignored: the account is a student", async () => {
    const res = await post("/api/students", admin, student("c", { password: PASSWORD.c, role: "admin", labels: ["admin"], status: "suspended", suspendedAt: "2026-01-01T00:00:00.000Z", id: "test-admin" }));
    expect(res.status).toBe(201);
    c = res.data.student.id;
    createdIds.push(c);
    expect(c).not.toBe("test-admin");
    expect((await users.get({ userId: c })).labels).toEqual(["student", "mustchangepw"]);
    const stored = await tablesDB.getRow({ databaseId: DB, tableId: "users", rowId: c });
    expect(stored).toMatchObject({ role: "student", studentNumber: numberOf("c").toUpperCase() });
    expect(stored.suspendedAt ?? null).toBeNull();
    expect(stored.phoneEnc ?? null).toBeNull();
    // No room was chosen, so there is no stay.
    expect(await staysOf(c)).toHaveLength(0);
    expect((await call(`/api/students/${c}`, { cookie: admin })).data).toMatchObject({ stay: null, student: { status: "active" } });
  });
});

describe("the starting password", () => {
  it("FR-STU-04: a new student signs in and is told that the password must be replaced", async () => {
    const signedIn = await signInWith(emailOf("a"), PASSWORD.a);
    expect(signedIn.status).toBe(200);
    expect(signedIn.user).toMatchObject({ role: "student", mustChangePassword: true });
    cookieA = signedIn.cookie;
    expect((await call("/api/auth/me", { cookie: cookieA })).data.user).toMatchObject({ uid: a, mustChangePassword: true });
  });
  it("FR-STU-04: until then every route that asks for a role refuses them", async () => {
    const refused: [string, string, unknown?][] = [
      ["GET", "/api/profile"], ["PATCH", "/api/profile", { phone: PHONE.aNew }], ["GET", "/api/reports"], ["GET", "/api/notifications"], ["GET", "/api/security-events/mine"],
      ["POST", "/api/reports", { title: "Should not be created", description: "Refused before anything is read.", category: "other", urgency: "normal" }],
    ];
    for (const [method, path, body] of refused) {
      const res = await call(path, { method, cookie: cookieA, body });
      expect(res.status, `${method} ${path}`).toBe(403);
      expect(res.data.error, `${method} ${path}`).toBe(MUST_CHANGE);
    }
    expect(await all("fault_reports", [Query.equal("studentId", a)])).toHaveLength(0);
  });
  it("FR-STU-04: every page sends them to the page where the password is replaced, and that page opens", async () => {
    for (const page of ["/student", "/student/profile", "/notifications", "/help"]) {
      const res = await call(page, { cookie: cookieA });
      expect(res.status, page).toBe(307);
      expect(pathOf(res.headers.get("location")), page).toBe("/change-password");
    }
    expect((await call("/change-password", { cookie: cookieA })).status).toBe(200);
  });
  it("FR-STU-14: a password change needs a session, this site, the right current password and a new one that is long enough and different", async () => {
    const change = (body: unknown, cookie: string | undefined = cookieA, origin?: string) => post("/api/auth/password", cookie, body, origin);
    expect((await change({ current: PASSWORD.a, next: PASSWORD.aOwn }, NOBODY)).status).toBe(401);
    expect((await change({ current: PASSWORD.a, next: PASSWORD.aOwn }, cookieA, "https://evil.example")).status).toBe(403);
    for (const bad of [{}, { current: PASSWORD.a }, { next: PASSWORD.aOwn }, { current: PASSWORD.a, next: "short" }, { current: PASSWORD.a, next: PASSWORD.a }, { current: PASSWORD.a, next: "x".repeat(129) }, { current: { $ne: "" }, next: PASSWORD.aOwn }]) {
      expect((await change(bad)).status, JSON.stringify(bad).length.toString()).toBe(400);
    }
    const wrong = await change({ current: "not-the-password", next: PASSWORD.aOwn });
    expect(wrong.status).toBe(400);
    expect(wrong.data.error).toBe("The current password is not right.");
    // Nothing changed: the starting password still signs in, and the mark is still there.
    expect((await users.get({ userId: a })).labels).toEqual(["student", "mustchangepw"]);
    expect((await call("/api/auth/me", { cookie: cookieA })).data.user).toMatchObject({ uid: a, mustChangePassword: true });
  });
  it("FR-STU-14: after the change every session ends, the mark is gone and only the new password signs in", async () => {
    const res = await post("/api/auth/password", cookieA, { current: PASSWORD.a, next: PASSWORD.aOwn });
    expect(res.status).toBe(200);
    expect(res.data).toEqual({ changed: true });
    expect(JSON.stringify(res.data)).not.toContain(PASSWORD.aOwn);
    expect((await call("/api/auth/me", { cookie: cookieA })).data.user).toBeNull();
    expect((await users.get({ userId: a })).labels).toEqual(["student"]);
    expect((await signInWith(emailOf("a"), PASSWORD.a)).status).toBe(401);
    await clearLockout(emailOf("a"));
    const again = await signInWith(emailOf("a"), PASSWORD.aOwn);
    expect(again.status).toBe(200);
    expect(again.user).toMatchObject({ role: "student", mustChangePassword: false });
    cookieA = again.cookie;
    expect((await call("/student", { cookie: cookieA })).status).toBe(200);
  });
  it("SEC-11: the change is in the security event log, without either password", async () => {
    const rows = await all("security_events", [Query.equal("type", "password-changed"), Query.equal("actorId", a)]);
    expect(rows).toHaveLength(1);
    const text = JSON.stringify(await all("security_events", [Query.equal("actorId", a)]));
    for (const secret of [PASSWORD.a, PASSWORD.aOwn, "not-the-password"]) expect(text).not.toContain(secret);
  });
});

describe("a student's own profile", () => {
  it("FR-STU-11: a student reads what the office holds about them: who they are, where they live and their own telephone", async () => {
    const res = await call("/api/profile", { cookie: cookieA });
    expect(res.status).toBe(200);
    expect(res.data.profile).toMatchObject({
      name: `${MARK} A`, email: emailOf("a"), studentNumber: numberOf("a").toUpperCase(), university: "SAMPLE University", phone: PHONE.a, emergency: null,
      visit: { entryWhenOut: false, bestVisitTime: null, visitNotify: null },
      home: { dormitoryName: `${MARK} House ${RUN}`, roomNumber: "501", roomTypeName: `${MARK} Double ${RUN}`, bedLetter: "A", roommates: [] },
      reports: { total: 0, unfinished: 0, finished: 0 },
    });
  });
  it("FR-STU-11: a student changes their telephone, their emergency contact and how a repair visit should go", async () => {
    const res = await patch("/api/profile", cookieA, { phone: PHONE.aNew, emergency: CONTACT, entryWhenOut: true, bestVisitTime: "Weekdays after 16:00", visitNotify: "phone" });
    expect(res.status).toBe(200);
    expect(res.data.profile).toMatchObject({ phone: PHONE.aNew, emergency: CONTACT, visit: { entryWhenOut: true, bestVisitTime: "Weekdays after 16:00", visitNotify: "phone" } });
  });
  it("SEC-19: the telephone and the emergency contact are stored encrypted, each as one unreadable value", async () => {
    const stored = await tablesDB.getRow({ databaseId: DB, tableId: "users", rowId: a });
    const text = JSON.stringify(stored);
    // A short word such as "Aunt" can stand in a random-looking value by chance, so only the long values are looked for.
    for (const plain of [PHONE.aNew, PHONE.contact, CONTACT.name, PHONE.aNew.replace(/\D/g, ""), PHONE.contact.replace(/\D/g, "")]) expect(text, plain).not.toContain(plain);
    for (const value of [stored.phoneEnc, stored.emergencyEnc]) expect(value).toMatch(/^v1\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]{16}\.[A-Za-z0-9_-]{22}\.[A-Za-z0-9_-]+$/);
    // The same number encrypted twice does not give the same value: each has its own random start.
    expect(stored.phoneEnc).not.toBe((await tablesDB.getRow({ databaseId: DB, tableId: "users", rowId: a })).emergencyEnc);
    expect(typeof stored.phoneEnc).toBe("string");
    expect(typeof stored.emergencyEnc).toBe("string");
    expect(stored).toMatchObject({ entryWhenOut: true, bestVisitTime: "Weekdays after 16:00", visitNotify: "phone" });
  });
  it("FR-STU-11: name, e-mail address, student ID, role, room, suspension and another person's ID sent along are ignored", async () => {
    const before = await tablesDB.getRow({ databaseId: DB, tableId: "users", rowId: "test-student1" });
    const res = await patch("/api/profile", cookieA, {
      id: "test-student1", userId: "test-student1", name: "Changed Name", email: "changed@example.com", studentNumber: "CHANGED-1", role: "admin", university: "Changed",
      suspendedAt: "2026-01-01T00:00:00.000Z", roomId: room2, bedId: bedIdOf(room2, "A"), dormitory: "Changed", bestVisitTime: "Mornings",
    });
    expect(res.status).toBe(200);
    expect(res.data.profile).toMatchObject({ name: `${MARK} A`, email: emailOf("a"), studentNumber: numberOf("a").toUpperCase(), university: "SAMPLE University", visit: { bestVisitTime: "Mornings" } });
    const stored = await tablesDB.getRow({ databaseId: DB, tableId: "users", rowId: a });
    expect(stored).toMatchObject({ name: `${MARK} A`, email: emailOf("a"), role: "student", studentNumber: numberOf("a").toUpperCase() });
    expect(stored.suspendedAt ?? null).toBeNull();
    expect((await users.get({ userId: a })).labels).toEqual(["student"]);
    expect(await staysOf(a)).toHaveLength(1);
    // The other person's record is as it was.
    const after = await tablesDB.getRow({ databaseId: DB, tableId: "users", rowId: "test-student1" });
    expect(after.$updatedAt).toBe(before.$updatedAt);
  });
  it("FR-STU-11: an empty telephone removes it, and null removes the emergency contact; a field that is not sent stays", async () => {
    const res = await patch("/api/profile", cookieA, { phone: "", emergency: null });
    expect(res.status).toBe(200);
    expect(res.data.profile).toMatchObject({ phone: null, emergency: null, visit: { entryWhenOut: true, visitNotify: "phone" } });
    const stored = await tablesDB.getRow({ databaseId: DB, tableId: "users", rowId: a });
    expect(stored.phoneEnc ?? null).toBeNull();
    expect(stored.emergencyEnc ?? null).toBeNull();
    // Put back, for the tests on contact details below.
    expect((await patch("/api/profile", cookieA, { phone: PHONE.aNew, emergency: CONTACT })).status).toBe(200);
  });
  it("SEC-07: a profile that is not right is refused", async () => {
    const bad: unknown[] = [
      { phone: "call me" }, { phone: "1".repeat(16) }, { emergency: { name: "", phone: PHONE.contact } }, { emergency: { name: "Stutest Contact" } }, { emergency: "Stutest Contact" },
      { emergency: { name: "Stutest Contact", phone: PHONE.contact, relation: "x".repeat(41) } }, { entryWhenOut: "yes" }, { bestVisitTime: "x".repeat(81) }, { visitNotify: "fax" }, { phone: { $ne: "" } }, "text", [1],
    ];
    for (const body of bad) expect((await patch("/api/profile", cookieA, body)).status, JSON.stringify(body).slice(0, 50)).toBe(400);
    expect((await call("/api/profile", { cookie: cookieA })).data.profile).toMatchObject({ phone: PHONE.aNew, emergency: CONTACT });
  });
  it("SEC-04: the profile is refused without a session; staff have no profile of this kind", async () => {
    expect((await call("/api/profile")).status).toBe(401);
    expect((await patch("/api/profile", undefined, { phone: PHONE.aNew })).status).toBe(401);
    for (const [who, cookie] of [["administrator", admin], ["technician", tech], ["warden", warden]] as const) {
      expect((await call("/api/profile", { cookie })).status, who).toBe(403);
      expect((await patch("/api/profile", cookie, { phone: PHONE.aNew })).status, who).toBe(403);
    }
  });
  it("SEC-06: a change to the profile from another site is refused", async () => {
    expect((await patch("/api/profile", cookieA, { phone: PHONE.a }, "https://evil.example")).status).toBe(403);
    expect((await call("/api/profile", { cookie: cookieA })).data.profile.phone).toBe(PHONE.aNew);
  });
  it("FR-STU-12: a roommate is shown by name, and nothing else about them is in the answer", async () => {
    const res = await post("/api/students", admin, student("b", { password: PASSWORD.b, phone: PHONE.a, roomId: room1, bedId: bedIdOf(room1, "B"), startDate: TODAY }));
    expect(res.status).toBe(201);
    b = res.data.student.id;
    createdIds.push(b);
    const profile = (await call("/api/profile", { cookie: cookieA })).data.profile;
    expect(profile.home.roommates).toEqual([`${MARK} B`]);
    const text = JSON.stringify(profile);
    for (const hidden of [b, emailOf("b"), numberOf("b").toUpperCase(), PHONE.a]) expect(text, hidden).not.toContain(hidden);
    // The administrator sees the roommate with the bed.
    expect((await call(`/api/students/${a}`, { cookie: admin })).data.stay.roommates).toEqual([{ name: `${MARK} B`, bedLetter: "B" }]);
  });
});

describe("the telephone and the emergency contact", () => {
  const look = (id: string, body: unknown, cookie: string | undefined = admin, origin?: string) => post(`/api/students/${id}/contact`, cookie, body, origin);

  it("FR-STU-06: the student's page says that they are stored and does not contain them", async () => {
    const res = await call(`/api/students/${a}`, { cookie: admin });
    // Changed on purpose on 2026-12-11 (docs/partly-plan.md, items 4 and 7): the further contacts and the home address are part of the same marks and of the same look. This student stored neither.
    expect(res.data.contact).toEqual({ hasPhone: true, hasEmergency: true, hasMoreContacts: false, hasHomeAddress: false });
    // Changed on purpose on 2026-12-11 (docs/partly-plan.md, item 7): the ticked times of the week are part of the visit wishes. This student ticked none.
    expect(res.data.visit).toEqual({ entryWhenOut: true, bestVisitTime: "Mornings", visitNotify: "phone", visitSlots: [] });
    const text = JSON.stringify(res.data);
    for (const plain of [PHONE.aNew, PHONE.contact, CONTACT.name]) expect(text, plain).not.toContain(plain);
  });
  it("FR-STU-06: without a reason of at least 10 characters nothing is shown and nothing is recorded", async () => {
    for (const bad of [{}, { reason: "" }, { reason: "because" }, { reason: "x".repeat(301) }, { reason: { $ne: "" } }]) {
      const res = await look(a, bad);
      expect(res.status, JSON.stringify(bad).slice(0, 30)).toBe(400);
      expect(JSON.stringify(res.data)).not.toContain(PHONE.aNew);
    }
    expect(await eventsOf("contact-viewed", a)).toHaveLength(0);
  });
  it("SEC-04: other roles, a visitor without a session and another site get nothing, and nothing is recorded", async () => {
    expect((await look(a, { reason: REASON }, NOBODY)).status).toBe(401);
    for (const [who, cookie] of [["student", student1], ["the student themself", cookieA], ["technician", tech], ["warden", warden]] as const) {
      const res = await look(a, { reason: REASON }, cookie);
      expect(res.status, who).toBe(403);
      expect(JSON.stringify(res.data), who).not.toContain(PHONE.aNew);
    }
    expect((await look(a, { reason: REASON }, admin, "https://evil.example")).status).toBe(403);
    expect(await eventsOf("contact-viewed", a)).toHaveLength(0);
  });
  it("SEC-04: somebody who is not a student, or does not exist, is \"not found\"", async () => {
    for (const id of ["test-admin", "test-tech1", "test-warden", "no-such-student", "..%2Fusers"]) expect((await look(id, { reason: REASON })).status, id).toBe(404);
  });
  it("FR-STU-06: with a reason the administrator sees both, and the look is written to the log with the reason", async () => {
    const res = await look(a, { reason: `  ${REASON}  ` });
    expect(res.status).toBe(200);
    // Changed on purpose on 2026-12-11 (docs/partly-plan.md, items 4 and 7): the further contacts and the home address are part of the same marks and of the same look. This student stored neither.
    expect(res.data.contact).toEqual({ phone: PHONE.aNew, emergency: CONTACT, moreContacts: [], homeAddress: null });
    const rows = await eventsOf("contact-viewed", a);
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ outcome: "ok", actorId: "test-admin", actorRole: "admin", subjectId: a, targetType: "account", targetId: a, detail: `Reason given: ${REASON}` });
    // The values themselves are not in the log.
    expect(JSON.stringify(rows[0])).not.toContain(PHONE.aNew);
  });
  it("FR-STU-06: the student can read that somebody looked and why, but not which administrator", async () => {
    const res = await call("/api/security-events/mine", { cookie: cookieA });
    expect(res.status).toBe(200);
    const mine = (res.data.events as { type: string; by: string; detail: string | null }[]).filter((e) => e.type === "contact-viewed");
    expect(mine).toEqual([expect.objectContaining({ by: "The dormitory office", detail: `Reason given: ${REASON}` })]);
    expect(JSON.stringify(res.data)).not.toMatch(/test-admin|Test Administrator/);
    // Another student does not see it.
    expect(JSON.stringify((await call("/api/security-events/mine", { cookie: student1 })).data)).not.toContain(REASON);
  });
});

describe("staff notes", () => {
  const note = (id: string, body: unknown, cookie: string | undefined = admin, origin?: string) => post(`/api/students/${id}/notes`, cookie, body, origin);

  it("FR-STU-07: an administrator adds notes; they are shown newest first with the author's name", async () => {
    const first = await note(a, { text: `  ${MARK} first note.  ` });
    expect(first.status).toBe(201);
    expect(first.data.note).toMatchObject({ text: `${MARK} first note.`, authorName: "Test Administrator" });
    expect((await note(a, { text: `${MARK} second note.` })).status).toBe(201);
    const notes = (await call(`/api/students/${a}`, { cookie: admin })).data.notes as { text: string; authorName: string }[];
    expect(notes.map((n) => n.text)).toEqual([`${MARK} second note.`, `${MARK} first note.`]);
    expect(notes.every((n) => n.authorName === "Test Administrator")).toBe(true);
    const stored = await all("staff_notes", [Query.equal("studentId", a)]);
    expect(stored).toHaveLength(2);
    expect(stored.every((n) => n.$permissions.length === 0 && n.authorId === "test-admin")).toBe(true);
  });
  it("FR-STU-07: there is no request that changes or removes a note", async () => {
    const [stored] = await all("staff_notes", [Query.equal("studentId", a)]);
    for (const method of ["PATCH", "PUT", "DELETE"]) {
      expect((await call(`/api/students/${a}/notes`, { method, cookie: admin, body: { text: "Changed" } })).status, method).toBe(405);
      expect([404, 405]).toContain((await call(`/api/students/${a}/notes/${stored.$id}`, { method, cookie: admin, body: { text: "Changed" } })).status);
    }
    expect((await all("staff_notes", [Query.equal("studentId", a)])).map((n) => n.text).sort()).toEqual([`${MARK} first note.`, `${MARK} second note.`]);
  });
  it("FR-STU-07: the student never sees the notes", async () => {
    expect(JSON.stringify((await call("/api/profile", { cookie: cookieA })).data)).not.toContain("first note");
    expect((await call(`/api/students/${a}`, { cookie: cookieA })).status).toBe(403);
  });
  it("SEC-07: a note that is too short or too long is refused", async () => {
    for (const bad of [{}, { text: "" }, { text: "ab" }, { text: "x".repeat(1001) }, { text: { $ne: "" } }]) expect((await note(a, bad)).status, JSON.stringify(bad).slice(0, 30)).toBe(400);
  });
  it("SEC-04: a note is refused without a session, to other roles, from another site, and about somebody who is not a student", async () => {
    expect((await note(a, { text: `${MARK} refused note.` }, NOBODY)).status).toBe(401);
    for (const [who, cookie] of [["student", student1], ["technician", tech], ["warden", warden]] as const) expect((await note(a, { text: `${MARK} refused note.` }, cookie)).status, who).toBe(403);
    expect((await note(a, { text: `${MARK} refused note.` }, admin, "https://evil.example")).status).toBe(403);
    for (const id of ["test-admin", "test-tech1", "no-such-student"]) expect((await note(id, { text: `${MARK} refused note.` })).status, id).toBe(404);
    expect(await all("staff_notes", [Query.equal("studentId", a)])).toHaveLength(2);
  });
});

describe("a message from the office to a student", () => {
  const message = (id: string, body: unknown, cookie: string | undefined = admin, origin?: string) => post(`/api/students/${id}/message`, cookie, body, origin);
  type Told = { type: string; title: string; body: string | null; link: string | null; read: boolean };
  const told = async (cookie: string) => ((await call("/api/notifications", { cookie })).data.notifications as Told[]).filter((n) => n.type === "office-message");

  it("FR-STU-16: the student reads the message under Notifications, and it is kept on the student's page as an internal note", async () => {
    const before = (await all("staff_notes", [Query.equal("studentId", a)])).length;
    const res = await message(a, { text: `  ${MARK} please come to the office on Monday.  ` });
    expect(res.status).toBe(201);
    expect(res.data.note).toMatchObject({ text: `Message sent to the student: ${MARK} please come to the office on Monday.`, authorName: "Test Administrator" });
    // The student gets the text itself, once, unread, with nothing to open.
    const got = await told(cookieA);
    expect(got).toHaveLength(1);
    expect(got[0]).toMatchObject({ title: "Message from the dormitory office", body: `${MARK} please come to the office on Monday.`, link: null, read: false });
    // The office keeps what was written: one more note, the newest, under the administrator's name.
    const notes = (await call(`/api/students/${a}`, { cookie: admin })).data.notes as { text: string; authorName: string }[];
    expect(notes[0]).toMatchObject({ text: `Message sent to the student: ${MARK} please come to the office on Monday.`, authorName: "Test Administrator" });
    const stored = await all("staff_notes", [Query.equal("studentId", a)]);
    expect(stored).toHaveLength(before + 1);
    expect(stored.every((n) => n.$permissions.length === 0)).toBe(true);
    // The notification belongs to that student alone, and is locked like every row.
    const rows = await all("notifications", [Query.equal("userId", a), Query.equal("type", "office-message")]);
    expect(rows).toHaveLength(1);
    expect(rows[0].$permissions).toEqual([]);
  });
  it("FR-STU-16: nobody else gets the message, and the student does not see the office's copy", async () => {
    expect((await told(student1)).some((n) => n.body?.includes(MARK))).toBe(false);
    expect(JSON.stringify((await call("/api/profile", { cookie: cookieA })).data)).not.toContain("Message sent to the student");
  });
  it("SEC-07: a message that is too short or too long is refused, and nothing is sent", async () => {
    for (const bad of [{}, { text: "" }, { text: "abcd" }, { text: "    a   " }, { text: "x".repeat(281) }, { text: { $ne: "" } }]) expect((await message(a, bad)).status, JSON.stringify(bad).slice(0, 30)).toBe(400);
    expect((await message(a, { text: "x".repeat(280) })).status).toBe(201);
    expect(await told(cookieA)).toHaveLength(2);
  });
  it("SEC-04: a message is refused without a session, to other roles, from another site, and to somebody who is not a student", async () => {
    const text = `${MARK} refused message.`;
    expect((await message(a, { text }, NOBODY)).status).toBe(401);
    for (const cookie of [tech, student1, warden, cookieA]) expect((await message(a, { text }, cookie)).status).toBe(403);
    expect((await message(a, { text }, admin, "https://evil.example")).status).toBe(403);
    for (const id of ["test-admin", "test-tech1", "no-such-student"]) expect((await message(id, { text })).status, id).toBe(404);
    for (const method of ["GET", "PATCH", "PUT", "DELETE"]) expect((await call(`/api/students/${a}/message`, { method, cookie: admin, ...(method === "GET" ? {} : { body: { text } }) })).status, method).toBe(405);
    expect(await told(cookieA)).toHaveLength(2);
    expect((await all("staff_notes", [Query.equal("studentId", a)])).some((n) => String(n.text).includes("refused message"))).toBe(false);
  });
});

describe("suspending an account", () => {
  const suspend = (id: string, body: Record<string, unknown>, cookie: string | undefined = admin, origin?: string) => patch(`/api/students/${id}`, cookie, { action: "suspend", ...body }, origin);

  it("FR-STU-08: suspending needs a reason in words", async () => {
    for (const bad of [{ suspended: true }, { suspended: true, reason: " " }, { suspended: "yes", reason: "Repeated damage" }, { reason: "Repeated damage" }, { suspended: true, reason: "x".repeat(201) }]) {
      expect((await suspend(b, bad)).status, JSON.stringify(bad).slice(0, 40)).toBe(400);
    }
    expect((await users.get({ userId: b })).status).toBe(true);
  });
  it("SEC-04: suspending is refused without a session, to other roles and from another site; staff cannot be suspended from here", async () => {
    const body = { suspended: true, reason: `${MARK} refused` };
    expect((await suspend(b, body, NOBODY)).status).toBe(401);
    for (const [who, cookie] of [["student", student1], ["technician", tech], ["warden", warden]] as const) expect((await suspend(b, body, cookie)).status, who).toBe(403);
    expect((await suspend(b, body, admin, "https://evil.example")).status).toBe(403);
    for (const id of ["test-admin", "test-tech1", "test-warden", "no-such-student"]) expect((await suspend(id, body)).status, id).toBe(404);
    expect((await users.get({ userId: "test-admin" })).status).toBe(true);
    expect((await users.get({ userId: b })).status).toBe(true);
  });
  it("SEC-16: a suspended student is signed out at once and cannot sign in; the room and the bed stay", async () => {
    const signedIn = await signInWith(emailOf("b"), PASSWORD.b);
    expect(signedIn.status).toBe(200);
    cookieB = signedIn.cookie;
    expect((await call("/api/auth/me", { cookie: cookieB })).data.user).toMatchObject({ uid: b });

    const res = await suspend(b, { suspended: true, reason: `${MARK} repeated damage to the kitchen.` });
    expect(res.status).toBe(200);
    expect(res.data).toEqual({ status: "suspended" });
    expect((await call("/api/auth/me", { cookie: cookieB })).data.user).toBeNull();
    expect((await signInWith(emailOf("b"), PASSWORD.b)).status).toBe(401);
    await clearLockout(emailOf("b"));

    const page = (await call(`/api/students/${b}`, { cookie: admin })).data;
    expect(page.student).toMatchObject({ status: "suspended", suspendedReason: `${MARK} repeated damage to the kitchen.` });
    expect(page.stay).toMatchObject({ roomNumber: "501", bedLetter: "B" });
    expect(((await call("/api/students", { cookie: admin })).data.students as { id: string; status: string }[]).find((s) => s.id === b)?.status).toBe("suspended");
    const stored = await tablesDB.getRow({ databaseId: DB, tableId: "users", rowId: b });
    expect(stored).toMatchObject({ suspendedById: "test-admin", suspendedReason: `${MARK} repeated damage to the kitchen.` });
    expect(await eventsOf("account-suspended", b)).toHaveLength(1);
  });
  it("FR-STU-08: reactivating lets the student sign in again, and both steps are in the log", async () => {
    const res = await suspend(b, { suspended: false });
    expect(res.status).toBe(200);
    expect(res.data).toEqual({ status: "active" });
    const stored = await tablesDB.getRow({ databaseId: DB, tableId: "users", rowId: b });
    expect([stored.suspendedAt ?? null, stored.suspendedById ?? null, stored.suspendedReason ?? null]).toEqual([null, null, null]);
    const signedIn = await signInWith(emailOf("b"), PASSWORD.b);
    expect(signedIn.status).toBe(200);
    cookieB = signedIn.cookie;
    expect(await eventsOf("account-reactivated", b)).toHaveLength(1);
    expect((await eventsOf("account-suspended", b))[0]).toMatchObject({ actorId: "test-admin", detail: `Reason given: ${MARK} repeated damage to the kitchen.` });
  });
});

describe("a new starting password", () => {
  const reset = (id: string, password: unknown, cookie: string | undefined = admin, origin?: string) => patch(`/api/students/${id}`, cookie, { action: "password", password }, origin);

  it("SEC-07: a starting password that is too short or too long is refused, and an action that does not exist too", async () => {
    for (const bad of ["short", "x".repeat(129), "", null, { $ne: "" }]) expect((await reset(a, bad)).status, JSON.stringify(bad).slice(0, 20)).toBe(400);
    expect((await patch(`/api/students/${a}`, admin, { action: "promote", role: "admin" })).status).toBe(400);
    expect((await patch(`/api/students/${a}`, admin, "text")).status).toBe(400);
    expect((await users.get({ userId: a })).labels).toEqual(["student"]);
  });
  it("SEC-04: it is refused without a session, to other roles and from another site; staff accounts cannot be given one from here", async () => {
    expect((await reset(a, PASSWORD.aAgain, NOBODY)).status).toBe(401);
    for (const [who, cookie] of [["student", student1], ["the student themself", cookieA], ["technician", tech], ["warden", warden]] as const) expect((await reset(a, PASSWORD.aAgain, cookie)).status, who).toBe(403);
    expect((await reset(a, PASSWORD.aAgain, admin, "https://evil.example")).status).toBe(403);
    for (const id of ["test-admin", "test-tech1", "test-warden", "no-such-student"]) expect((await reset(id, PASSWORD.aAgain)).status, id).toBe(404);
    // The student's own password still works.
    expect((await call("/api/profile", { cookie: cookieA })).status).toBe(200);
  });
  it("FR-STU-09: the student is signed out everywhere, the own password stops working, and the new one must be replaced again", async () => {
    const res = await reset(a, PASSWORD.aAgain);
    expect(res.status).toBe(200);
    expect(res.data).toEqual({ mustChangePassword: true });
    expect((await call("/api/auth/me", { cookie: cookieA })).data.user).toBeNull();
    expect((await signInWith(emailOf("a"), PASSWORD.aOwn)).status).toBe(401);
    await clearLockout(emailOf("a"));
    const signedIn = await signInWith(emailOf("a"), PASSWORD.aAgain);
    expect(signedIn.status).toBe(200);
    expect(signedIn.user).toMatchObject({ mustChangePassword: true });
    cookieA = signedIn.cookie;
    expect((await users.get({ userId: a })).labels).toEqual(["student", "mustchangepw"]);
    expect((await call("/api/profile", { cookie: cookieA })).status).toBe(403);
    expect((await call(`/api/students/${a}`, { cookie: admin })).data.student.mustChangePassword).toBe(true);
  });
  it("SEC-11: the log says that a starting password was set, and does not contain it", async () => {
    const rows = await eventsOf("password-reset", a);
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ actorId: "test-admin", outcome: "ok" });
    expect(JSON.stringify(rows)).not.toContain(PASSWORD.aAgain);
  });
});

describe("moving a student to another room", () => {
  const move = (id: string, body: Record<string, unknown>, cookie: string | undefined = admin, origin?: string) => patch(`/api/students/${id}`, cookie, { action: "move", ...body }, origin);

  it("SEC-04: a move is refused without a session, to other roles, from another site and for somebody who is not a student", async () => {
    const body = { roomId: room2, bedId: bedIdOf(room2, "A") };
    expect((await move(a, body, NOBODY)).status).toBe(401);
    for (const [who, cookie] of [["student", student1], ["technician", tech], ["warden", warden]] as const) expect((await move(a, body, cookie)).status, who).toBe(403);
    expect((await move(a, body, admin, "https://evil.example")).status).toBe(403);
    for (const id of ["test-admin", "test-tech1", "no-such-student"]) expect((await move(id, body)).status, id).toBe(404);
    expect(await staysOf(a)).toHaveLength(1);
  });
  it("SEC-07: a move without a room, to the room the student lives in, or into a bed of another room is refused", async () => {
    for (const bad of [{}, { roomId: "../rooms" }, { roomId: room1 }, { roomId: room2, bedId: bedIdOf(room1, "A") }, { roomId: room2, bedId: { $ne: "" } }]) {
      expect((await move(a, bad)).status, JSON.stringify(bad).slice(0, 50)).toBe(400);
    }
    expect((await move(a, { roomId: "no-such-room" })).status).toBe(404);
    expect(await staysOf(a)).toHaveLength(1);
  });
  it("FR-STU-10: a student without a room today cannot be moved", async () => {
    const res = await move(c, { roomId: room2 });
    expect(res.status).toBe(409);
    expect(res.data.error).toBe("This resident has no room today. Give them a room instead.");
  });
  it("FR-STU-10: the stay in the old room ends today and the stay in the new room, with its bed, starts tomorrow; the student is told", async () => {
    const res = await move(a, { roomId: room2, bedId: bedIdOf(room2, "A") });
    expect(res.status).toBe(200);
    expect(res.data.allocation).toMatchObject({ roomId: room2, startDate: day(1), endDate: day(200) });
    const stays = (await staysOf(a)).sort((x, y) => String(x.startDate).localeCompare(String(y.startDate)));
    expect(stays).toHaveLength(2); // the old stay remains as the record of where the student lived
    expect(stays[0]).toMatchObject({ roomId: room1, bedId: bedIdOf(room1, "A"), startDate: TODAY, endDate: TODAY, status: "active", endedById: "test-admin" });
    expect(stays[1]).toMatchObject({ roomId: room2, bedId: bedIdOf(room2, "A"), startDate: day(1), endDate: day(200), status: "active" });
    const told = await all("notifications", [Query.equal("userId", a), Query.equal("title", "You move to another room")]);
    expect(told).toHaveLength(1);
    expect(await eventsOf("allocation-created", a)).toHaveLength(2); // the first stay and the new one
  });
  it("FR-STU-10: a second move on the same day, and a move into a bed that is taken from tomorrow, are refused and change nothing", async () => {
    const again = await move(a, { roomId: room1 });
    expect([400, 409]).toContain(again.status);
    const taken = await move(b, { roomId: room2, bedId: bedIdOf(room2, "A") });
    expect(taken.status).toBe(409);
    expect(await staysOf(a)).toHaveLength(2);
    const [stay] = await staysOf(b);
    expect(await staysOf(b)).toHaveLength(1);
    expect(stay).toMatchObject({ roomId: room1, bedId: bedIdOf(room1, "B"), endDate: null });
  });
});

describe("the state of an account", () => {
  it("FR-STU-13: a student whose stay is over and who has no other is shown as moved out", async () => {
    const at = new Date().toISOString();
    // A stay in the past, written by the test itself for the made-up student without a room.
    await tablesDB.createRow({
      databaseId: DB, tableId: "allocations", rowId: `stu-${RUN}-past`, permissions: [],
      data: { residentId: c, roomId: room2, dormitoryId: dormId, startDate: day(-30), endDate: day(-1), status: "active", createdById: "test-admin", createdAt: at, updatedAt: at },
    });
    const list = (await call("/api/students", { cookie: admin })).data.students as { id: string; status: string; roomNumber: string | null }[];
    expect(list.find((s) => s.id === c)).toMatchObject({ status: "moved-out", roomNumber: null });
    expect(list.find((s) => s.id === a)).toMatchObject({ status: "active" });
    expect((await call(`/api/students/${c}`, { cookie: admin })).data.student.status).toBe("moved-out");
  });
});

describe("correcting a student's details", () => {
  const edit = (id: string, body: Record<string, unknown>, cookie: string | undefined = admin, origin?: string) => patch(`/api/students/${id}`, cookie, { action: "edit", ...body }, origin);
  /** What is stored for a made-up student, as the form sends it; `over` changes single fields. */
  const details = (who: string, over: Record<string, unknown> = {}) => ({ name: `${MARK} ${who.toUpperCase()}`, studentNumber: numberOf(who), university: null, ...over });
  const stored = (id: string) => tablesDB.getRow({ databaseId: DB, tableId: "users", rowId: id });
  const NEW_NAME = `${MARK} B Corrected`;
  const NEW_NUMBER = `t${RUN}-b2`;

  it("SEC-04: a correction is refused without a session, to other roles, to the student themself and from another site; staff are \"not found\"", async () => {
    const body = details("b", { name: NEW_NAME });
    expect((await edit(b, body, NOBODY)).status).toBe(401);
    for (const [who, cookie] of [["another student", student1], ["the student themself", cookieB], ["technician", tech], ["warden", warden]] as const) expect((await edit(b, body, cookie)).status, who).toBe(403);
    expect((await edit(b, body, admin, "https://evil.example")).status).toBe(403);
    for (const id of ["test-admin", "test-tech1", "test-warden", "no-such-student"]) expect((await edit(id, body)).status, id).toBe(404);
    expect((await users.get({ userId: b })).name).toBe(`${MARK} B`);
    expect((await users.get({ userId: "test-admin" })).name).not.toBe(NEW_NAME);
    expect(await eventsOf("account-changed", b)).toHaveLength(0);
  });
  it("SEC-07: a name that is too short or too long, a student ID with other characters, a university that is too long and a missing field are refused", async () => {
    for (const bad of [
      { name: "x" }, { name: "x".repeat(81) }, { name: { $ne: "" } }, { studentNumber: "S 1" }, { studentNumber: "ab" }, { studentNumber: { $ne: "" } }, { university: "x".repeat(81) },
    ]) expect((await edit(b, details("b", bad))).status, JSON.stringify(bad).slice(0, 40)).toBe(400);
    // All three fields are sent every time: a request with the name alone is refused.
    expect((await edit(b, { name: NEW_NAME })).status).toBe(400);
    expect(await stored(b)).toMatchObject({ name: `${MARK} B`, studentNumber: numberOf("b").toUpperCase() });
    expect(await eventsOf("account-changed", b)).toHaveLength(0);
  });
  it("FR-STU-15: saving what is already stored changes nothing and writes nothing to the log", async () => {
    // The student ID typed with spaces and small letters is the same ID.
    const res = await edit(b, details("b", { studentNumber: ` ${numberOf("b")} `, university: "" }));
    expect(res.status).toBe(200);
    expect(res.data).toEqual({ changed: [] });
    expect(await eventsOf("account-changed", b)).toHaveLength(0);
  });
  it("FR-STU-15: a student ID that another student has is refused, and a student ID cannot be removed", async () => {
    const taken = await edit(b, details("b", { studentNumber: numberOf("a") }));
    expect(taken.status).toBe(409);
    expect(taken.data.error).toBe("A student with this student ID already exists.");
    const removed = await edit(b, details("b", { studentNumber: "" }));
    expect(removed.status).toBe(400);
    expect(removed.data.error).toBe("A student ID cannot be removed. Enter the correct one.");
    expect((await stored(b)).studentNumber).toBe(numberOf("b").toUpperCase());
  });
  it("FR-STU-15: name, student ID and university are corrected in the sign-in account and in the profile, and the lists show them", async () => {
    const res = await edit(b, { name: `  ${NEW_NAME} `, studentNumber: NEW_NUMBER, university: "SAMPLE University" });
    expect(res.status).toBe(200);
    expect(res.data).toEqual({ changed: ["name", "studentNumber", "university"] });
    expect((await users.get({ userId: b })).name).toBe(NEW_NAME);
    expect(await stored(b)).toMatchObject({ name: NEW_NAME, studentNumber: NEW_NUMBER.toUpperCase(), university: "SAMPLE University" });
    const page = (await call(`/api/students/${b}`, { cookie: admin })).data;
    expect(page.student).toMatchObject({ name: NEW_NAME, studentNumber: NEW_NUMBER.toUpperCase(), university: "SAMPLE University", email: emailOf("b"), status: "active" });
    const line = ((await call("/api/students", { cookie: admin })).data.students as { id: string; name: string; studentNumber: string | null }[]).find((s) => s.id === b);
    expect(line).toMatchObject({ name: NEW_NAME, studentNumber: NEW_NUMBER.toUpperCase() });
  });
  it("FR-STU-15: nothing else about the student is changed, whatever the request contains", async () => {
    const before = await stored(b);
    const res = await edit(b, {
      name: NEW_NAME, studentNumber: NEW_NUMBER, university: null,
      email: "changed@example.com", role: "admin", labels: ["admin"], suspendedAt: "2026-01-01T00:00:00.000Z", phoneEnc: "x", id: "test-admin", password: "Another-Password-1!",
    });
    expect(res.status).toBe(200);
    expect(res.data).toEqual({ changed: ["university"] }); // an empty university is "none"
    const after = await stored(b);
    expect(after).toMatchObject({ email: emailOf("b"), role: "student", university: null, phoneEnc: before.phoneEnc });
    expect(after.suspendedAt ?? null).toBeNull();
    const account = await users.get({ userId: b });
    // This made-up student never replaced the starting password, so the mark for that is still there, untouched.
    expect(account).toMatchObject({ email: emailOf("b"), status: true, labels: ["student", "mustchangepw"] });
    // The password was not touched: the session of the student still works, and so does the room.
    expect((await call("/api/auth/me", { cookie: cookieB })).data.user).toMatchObject({ uid: b });
    expect(await staysOf(b)).toHaveLength(1);
  });
  it("SEC-11: the log says who corrected which fields, and holds neither the old nor the new values", async () => {
    const rows = (await eventsOf("account-changed", b)).sort((x, y) => String(x.createdAt).localeCompare(String(y.createdAt)));
    expect(rows).toHaveLength(2);
    expect(rows[0]).toMatchObject({ actorId: "test-admin", actorRole: "admin", outcome: "ok", targetType: "account", targetId: b, detail: "Changed: name, student ID, university." });
    expect(rows[1]).toMatchObject({ detail: "Changed: university." });
    const text = JSON.stringify(rows);
    for (const value of [NEW_NAME, `${MARK} B`, NEW_NUMBER.toUpperCase(), numberOf("b").toUpperCase(), "SAMPLE University"]) expect(text, value).not.toContain(value);
  });
  it("FR-STU-17: the student is told which details the office corrected, never the values, and nothing when nothing changed", async () => {
    const told = await all("notifications", [Query.equal("userId", b), Query.equal("type", "account-changed")]);
    // Two corrections were saved above: all three details, then the university alone. Saving what was already stored told nobody.
    expect(told.map((n) => n.body).sort()).toEqual([
      "Corrected: name, student ID, university. Open \"My profile\" to see them.",
      "Corrected: university. Open \"My profile\" to see them.",
    ]);
    for (const n of told) {
      expect(n).toMatchObject({ title: "The dormitory office corrected your details", link: "/student/profile", read: false });
      expect(n.$permissions).toEqual([]);
      expect(String(n.body)).not.toContain(NEW_NAME);
      expect(String(n.body)).not.toContain(NEW_NUMBER.toUpperCase());
    }
    // Nobody else was told.
    expect(await all("notifications", [Query.equal("userId", a), Query.equal("type", "account-changed")])).toHaveLength(0);
  });
});

describe("the pages", () => {
  const ADMIN_PAGES =["/admin/students", "/admin/students/add", `/admin/students/test-student1`];

  it("FR-RO-04: the pages about students open for an administrator and for nobody else", async () => {
    for (const page of ADMIN_PAGES) {
      expect((await call(page, { cookie: admin })).status, page).toBe(200);
      const anonymous = await call(page);
      expect(anonymous.status, page).toBe(307);
      expect(pathOf(anonymous.headers.get("location")), page).toBe("/");
      for (const [home, cookie] of [["/student", student1], ["/technician", tech], ["/warden", warden]] as const) {
        const res = await call(page, { cookie });
        expect(res.status, `${home} ${page}`).toBe(307);
        expect(pathOf(res.headers.get("location")), `${home} ${page}`).toBe(home);
      }
    }
  });
  it("FR-RO-04: \"My profile\" opens for a student and for nobody else", async () => {
    expect((await call("/student/profile", { cookie: student1 })).status).toBe(200);
    for (const [home, cookie] of [["/admin", admin], ["/technician", tech], ["/warden", warden]] as const) {
      const res = await call("/student/profile", { cookie });
      expect(res.status, home).toBe(307);
      expect(pathOf(res.headers.get("location")), home).toBe(home);
    }
  });
  it("FR-STU-14: the page for changing a password opens for every signed-in role and sends a visitor to the sign-in box", async () => {
    for (const cookie of [admin, tech, student1, warden]) expect((await call("/change-password", { cookie })).status).toBe(200);
    const anonymous = await call("/change-password");
    expect(anonymous.status).toBe(307);
    expect(pathOf(anonymous.headers.get("location"))).toBe("/");
  });
});

describe("the limit on looking at contact details", () => {
  it("SEC-13: after the hourly number of looks the next one is refused, shows nothing, and the refusal is in the log", async () => {
    const limit = SETTINGS.contactLooksPerHour;
    const at = new Date().toISOString();
    const fillers = Array.from({ length: limit }, (_, i) => `stu-${RUN}-look-${i}`);
    try {
      // Written by the test itself, as if this administrator had looked that often in the last minutes.
      for (const rowId of fillers) {
        await tablesDB.createRow({
          databaseId: DB, tableId: "security_events", rowId, permissions: [],
          data: { type: "contact-viewed", outcome: "ok", actorId: "test-admin", actorRole: "admin", subjectId: null, targetType: "account", targetId: null, detail: `${MARK} filler`, addressHash: null, createdAt: at },
        });
      }
      const before = (await eventsOf("contact-viewed", a)).length;
      const res = await post(`/api/students/${a}/contact`, admin, { reason: REASON });
      expect(res.status).toBe(429);
      expect(res.data.error).toBe(`At most ${limit} looks at contact details are allowed in one hour. Please try again later.`);
      expect(JSON.stringify(res.data)).not.toContain(PHONE.aNew);
      expect(await eventsOf("contact-viewed", a)).toHaveLength(before);
      const refused = await all("security_events", [Query.equal("type", "rate-limited"), Query.equal("actorId", "test-admin"), Query.greaterThan("createdAt", RUN_STARTED)]);
      expect(refused.some((e) => e.targetType === "contactLooks" && e.outcome === "refused")).toBe(true);
    } finally {
      for (const rowId of fillers) await drop("security_events", rowId);
    }
    // With the fillers gone the administrator can look again.
    expect((await post(`/api/students/${a}/contact`, admin, { reason: REASON })).status).toBe(200);
  });
});
