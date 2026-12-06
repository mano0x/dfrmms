/**
 * Phase 1 of the upgrade: the warden, the one sign-in box, and pages that
 * the server refuses. HTTP-level tests against a running site (see
 * tests/api/auth.test.ts for how to run them).
 *
 * Needs the test warden (npm run appwrite:test-users -- --add-missing) and
 * the database additions of Phase 1 (npm run appwrite:setup).
 */
import { ID, Query } from "node-appwrite";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { ACCOUNTS_PER_HOUR, ACCOUNT_WINDOW_MS, USERS_PAGE_MARK, accountCreatedDetail } from "../../lib/account-limit";
import { BASE, RUN_STARTED, account, call, removeTestEvents, signIn, tablesDB, users } from "./helpers";

const PASSWORD = process.env.TEST_USER_PASSWORD!;
const DB = "dfrmms";

const ACCOUNTS = { student: "student1", technician: "tech1", admin: "admin", warden: "warden" } as const;
type RoleName = keyof typeof ACCOUNTS;
const ROLE_NAMES = Object.keys(ACCOUNTS) as RoleName[];
const HOME: Record<RoleName, string> = { student: "/student", technician: "/technician", admin: "/admin", warden: "/warden" };

const cookie = {} as Record<RoleName, string>;
const createdUserIds: string[] = [];
let dormitoryA = "";

const pathOf = (location: string | null) => (location ? new URL(location, BASE).pathname : null);
const accountsWithEmail = async (email: string) => (await users.list({ queries: [Query.equal("email", [email])] })).total;
const newWarden = (suffix: string, over: Record<string, unknown> = {}) => ({
  name: `Test Created Warden ${suffix}`,
  email: `dfrmms.test.created-warden-${suffix}@example.com`,
  password: `created-${suffix}-password`,
  role: "warden",
  dormitoryId: dormitoryA,
  ...over,
});

beforeAll(async () => {
  for (const role of ROLE_NAMES) cookie[role] = await signIn(ACCOUNTS[role], role);
  const accommodation = await call("/api/accommodation", { cookie: cookie.admin });
  dormitoryA = (accommodation.data.dormitories as { id: string; name: string }[]).find((d) => d.name === "Dormitory A")!.id;
});

afterAll(async () => {
  for (const id of createdUserIds) {
    await tablesDB.deleteRow({ databaseId: DB, tableId: "users", rowId: id }).catch(() => {});
    await users.delete({ userId: id }).catch(() => {});
  }
  await removeTestEvents(RUN_STARTED, createdUserIds);
});

describe("one sign-in for everybody", () => {
  it("FR-UX-01: each of the four roles signs in with an address and a password alone, and is answered with its own role", async () => {
    for (const role of ROLE_NAMES) {
      const res = await call("/api/auth/login", { method: "POST", body: { email: account(ACCOUNTS[role]), password: PASSWORD } });
      expect(res.status, role).toBe(200);
      expect(res.data.user.role, role).toBe(role);
    }
  });
  it("FR-UX-01: fields a caller must not set (role, dormitory) are ignored at sign-in", async () => {
    const res = await call("/api/auth/login", { method: "POST", body: { email: account("warden"), password: PASSWORD, role: "admin", dormitoryId: "another", wardenDormitory: "Dormitory B", wardenDormitoryId: "another" } });
    expect(res.status).toBe(200);
    expect(res.data.user).toMatchObject({ role: "warden", wardenDormitory: "Dormitory A" });
  });
});

describe("the warden's dormitory", () => {
  it("FR-RO-02: a warden is told which dormitory they run, by name, from the server's own record", async () => {
    const me = await call("/api/auth/me", { cookie: cookie.warden });
    expect(me.status).toBe(200);
    expect(me.data.user).toMatchObject({ uid: "test-warden", role: "warden", wardenDormitory: "Dormitory A", dormitory: null, roomNumber: null });
    // The name is enough for the page: no ID of the dormitory is in the answer.
    const text = JSON.stringify(me.data);
    expect(text).not.toContain("wardenDormitoryId");
    expect(text).not.toContain(dormitoryA);
  });
  it("FR-RO-02: nobody else is given a dormitory to run", async () => {
    for (const role of ["student", "technician", "admin"] as const) {
      const me = await call("/api/auth/me", { cookie: cookie[role] });
      expect(me.data.user.wardenDormitory, role).toBeNull();
    }
  });
  it("FR-RO-02: an administrator creates a warden for a dormitory that exists, and that warden signs in as a warden", async () => {
    const body = newWarden(Date.now().toString(36));
    const created = await call("/api/users", { method: "POST", cookie: cookie.admin, body });
    expect(created.status).toBe(201);
    createdUserIds.push(created.data.user.id);
    expect(created.data.user).toMatchObject({ email: body.email, role: "warden", wardenDormitory: "Dormitory A", dormitory: null, roomNumber: null });
    expect(JSON.stringify(created.data)).not.toContain("wardenDormitoryId");
    expect(JSON.stringify(created.data)).not.toContain(body.password);

    // The role is a label on the account, and the dormitory is on the server's record.
    expect((await users.get({ userId: created.data.user.id })).labels).toEqual(["warden", "mustchangepw"]);
    const stored = await tablesDB.getRow({ databaseId: DB, tableId: "users", rowId: created.data.user.id });
    expect(stored.wardenDormitoryId).toBe(dormitoryA);

    const signedIn = await call("/api/auth/login", { method: "POST", body: { email: body.email, password: body.password } });
    expect(signedIn.status).toBe(200);
    expect(signedIn.data.user).toMatchObject({ role: "warden", wardenDormitory: "Dormitory A" });

    const list = await call("/api/users", { cookie: cookie.admin });
    expect((list.data.users as { id: string }[]).find((u) => u.id === created.data.user.id)).toMatchObject({ role: "warden", wardenDormitory: "Dormitory A" });
    expect(JSON.stringify(list.data)).not.toContain("wardenDormitoryId");
  });
  it("FR-RO-02: a warden without a dormitory is refused, and no account is left behind", async () => {
    for (const none of [null, "", undefined]) {
      const body = newWarden("no-dormitory", { dormitoryId: none });
      const res = await call("/api/users", { method: "POST", cookie: cookie.admin, body });
      expect(res.status).toBe(400);
      expect(res.data.error).toMatch(/dormitory/i);
      expect(await accountsWithEmail(body.email)).toBe(0);
    }
  });
  it("FR-RO-02: a dormitory that does not exist is refused, and no account is left behind", async () => {
    const body = newWarden("made-up", { dormitoryId: "no-such-dormitory" });
    const res = await call("/api/users", { method: "POST", cookie: cookie.admin, body });
    expect(res.status).toBe(400);
    expect(await accountsWithEmail(body.email)).toBe(0);
  });
  it("SEC-07: a dormitory value that is not an ID is refused", async () => {
    for (const bad of [{ $ne: "" }, ["x"], "a b", "x".repeat(40), "../dormitories", 7]) {
      const body = newWarden("bad-id", { dormitoryId: bad });
      const res = await call("/api/users", { method: "POST", cookie: cookie.admin, body });
      expect(res.status, JSON.stringify(bad)).toBe(400);
      expect(await accountsWithEmail(body.email)).toBe(0);
    }
  });
  it("FR-RO-02: a dormitory given to a user who is not a warden is refused", async () => {
    for (const role of ["student", "technician", "admin"]) {
      const body = newWarden(`not-warden-${role}`, { role });
      const res = await call("/api/users", { method: "POST", cookie: cookie.admin, body });
      expect(res.status, role).toBe(400);
      expect(await accountsWithEmail(body.email)).toBe(0);
    }
  });
  it("SEC-04: a student, a technician and a warden cannot create a warden", async () => {
    for (const role of ["student", "technician", "warden"] as const) {
      const body = newWarden(`by-${role}`);
      const res = await call("/api/users", { method: "POST", cookie: cookie[role], body });
      expect(res.status, role).toBe(403);
      expect(await accountsWithEmail(body.email)).toBe(0);
    }
  });
  it("SEC-04: without signing in nobody creates a warden", async () => {
    const body = newWarden("by-nobody");
    expect((await call("/api/users", { method: "POST", body })).status).toBe(401);
    expect(await accountsWithEmail(body.email)).toBe(0);
  });
  it("SEC-06: a request from another site cannot create a warden, also with an administrator's session", async () => {
    const body = newWarden("forged");
    expect((await call("/api/users", { method: "POST", cookie: cookie.admin, origin: "https://evil.example", body })).status).toBe(403);
    expect(await accountsWithEmail(body.email)).toBe(0);
  });
  it("SEC-13: a new account beyond the hourly limit of the page Users is refused and logged, and no account is created", async () => {
    const events = { databaseId: DB, tableId: "security_events" };
    const sinceAnHour = new Date(Date.now() - ACCOUNT_WINDOW_MS).toISOString();
    // The same question the server asks: lines of this administrator, of this page, of the last hour.
    const counted = async () => (await tablesDB.listRows({ ...events, queries: [Query.equal("type", "account-created"), Query.equal("actorId", "test-admin"), Query.startsWith("detail", USERS_PAGE_MARK), Query.greaterThan("createdAt", sinceAnHour), Query.limit(1)] })).total;
    const madeUp: string[] = [];
    const line = async (detail: string) => {
      const row = await tablesDB.createRow({ ...events, rowId: ID.unique(), permissions: [], data: { type: "account-created", outcome: "ok", actorId: "test-admin", actorRole: "admin", targetType: "account", detail, createdAt: new Date().toISOString() } });
      madeUp.push(row.$id);
    };
    try {
      const done = await counted();
      expect(done).toBeLessThan(ACCOUNTS_PER_HOUR - 1);
      // Creating 30 real accounts would be slow, so the log is filled with made-up lines of the test administrator: one as
      // the page "Students" writes it, which must not count, and lines of this page up to one below the limit.
      await line("Role: student.");
      for (let n = done + 1; n < ACCOUNTS_PER_HOUR; n++) await line(accountCreatedDetail("technician"));
      expect(await counted()).toBe(ACCOUNTS_PER_HOUR - 1);

      // The last account within the limit is a real one. Its own line carries the mark and is counted.
      const last = newWarden(`limit-${Date.now().toString(36)}`);
      const created = await call("/api/users", { method: "POST", cookie: cookie.admin, body: last });
      expect(created.status).toBe(201);
      createdUserIds.push(created.data.user.id);
      expect(await counted()).toBe(ACCOUNTS_PER_HOUR);

      const body = newWarden(`over-${Date.now().toString(36)}`);
      const over = await call("/api/users", { method: "POST", cookie: cookie.admin, body });
      expect(over.status).toBe(429);
      expect(over.data.error).toBe("At most 30 accounts can be created on this page in one hour. Please try again later.");
      expect(await accountsWithEmail(body.email)).toBe(0);
      expect(await counted()).toBe(ACCOUNTS_PER_HOUR);
      const refused = (await tablesDB.listRows({ ...events, queries: [Query.equal("type", "rate-limited"), Query.equal("targetType", "account"), Query.greaterThan("createdAt", RUN_STARTED), Query.limit(10)] })).rows;
      expect(refused).toHaveLength(1);
      expect(refused[0]).toMatchObject({ outcome: "refused", actorId: "test-admin", actorRole: "admin", detail: "Hourly limit of 30 new accounts reached." });
    } finally {
      // The made-up lines are removed at once, so that nothing after this test is refused because of them.
      for (const id of madeUp) await tablesDB.deleteRow({ ...events, rowId: id }).catch(() => {});
    }
  });
});

// Until Phase 5 this was "what a warden may do before Phase 5": every address refused the role. Since Phase 5, Step A a
// warden reads the reports of the dormitory they run (tests/api/warden-reports.test.ts). The four reading addresses left
// this list on purpose; everything that sends or changes a report, and every other part of the site, is still refused.
describe("what a warden may not do", () => {
  const REFUSED: [string, string, unknown?][] = [
    ["POST", "/api/reports", { title: "Lamp", description: "The lamp in the corridor is broken.", category: "electrical", urgency: "normal" }],
    ["PATCH", "/api/reports/some-report", { action: "status", status: "closed" }],
    ["PATCH", "/api/reports/some-report", { action: "assign", technicianId: "test-tech1" }],
    ["GET", "/api/reports/some-report/visit-code"],
    ["POST", "/api/reports/some-report/visit-code", {}],
    ["GET", "/api/reports/shared?area=kitchen"],
    ["POST", "/api/reports/some-report/me-too", {}],
    ["GET", "/api/users"],
    ["GET", "/api/accommodation"],
    ["GET", "/api/accommodation/mine"],
    ["POST", "/api/accommodation/dormitories", { name: "Dormitory W", address: "SAMPLE address" }],
    ["PATCH", "/api/accommodation/dormitories/some-dormitory", { name: "Mine now" }],
    ["POST", "/api/accommodation/allocations", { residentId: "test-student1", roomId: "some-room", startDate: "2026-12-01" }],
    ["GET", "/api/neighbour"],
    ["POST", "/api/neighbour", { category: "noise", area: "corridor", message: "Loud music after midnight." }],
    ["PATCH", "/api/neighbour/some-notice", { status: "closed" }],
    ["POST", "/api/neighbour/some-notice/reveal", { reason: "Testing that a warden is refused." }],
    ["GET", "/api/free"],
    ["POST", "/api/free", { title: "Chair", description: "A chair in good condition.", category: "furniture", condition: "good" }],
    ["PATCH", "/api/free/some-item", { action: "reserve" }],
    ["GET", "/api/free/photos/some-photo"],
    ["GET", "/api/security-events"],
  ];

  it("FR-RO-06: every action of another role answers a warden with \"no permission\"", async () => {
    for (const [method, path, body] of REFUSED) {
      const res = await call(path, { method, cookie: cookie.warden, body });
      expect(res.status, `${method} ${path}`).toBe(403);
      expect(res.data.error, `${method} ${path}`).toBe("You do not have permission to do this.");
    }
  });
  it("FR-WAR-01: a warden reads the list of reports; a report, a history and a photo that do not exist are \"not found\", not \"no permission\"", async () => {
    expect((await call("/api/reports", { cookie: cookie.warden })).status).toBe(200);
    for (const path of ["/api/reports/some-report", "/api/reports/some-report/history", "/api/reports/some-report/messages", "/api/photos/some-photo"]) {
      expect((await call(path, { cookie: cookie.warden })).status, path).toBe(404);
    }
  });
  it("FR-RO-06: a warden cannot upload a photo", async () => {
    for (const path of ["/api/photos", "/api/free/photos"]) {
      const form = new FormData();
      form.set("file", new Blob([new Uint8Array([1, 2, 3])], { type: "image/png" }), "x.png");
      expect((await call(path, { method: "POST", cookie: cookie.warden, form })).status, path).toBe(403);
    }
  });
  it("SEC-11: a refused action of a warden is written to the security event log", async () => {
    const { rows } = await tablesDB.listRows({
      databaseId: DB, tableId: "security_events",
      queries: [Query.equal("actorId", "test-warden"), Query.equal("type", "access-refused"), Query.greaterThan("createdAt", RUN_STARTED), Query.limit(100)],
    });
    expect(rows.some((row) => row.detail === "GET /api/users" && row.actorRole === "warden")).toBe(true);
  });
  it("FR-RO-06: a warden reads their own notifications and their own access log", async () => {
    const inbox = await call("/api/notifications", { cookie: cookie.warden });
    expect(inbox.status).toBe(200);
    expect(Array.isArray(inbox.data.notifications)).toBe(true);
    const own = await call("/api/security-events/mine", { cookie: cookie.warden });
    expect(own.status).toBe(200);
    expect(Array.isArray(own.data.events)).toBe(true);
  });
  it("SEC-04: the notifications a warden gets are the warden's own, not another person's", async () => {
    const inbox = await call("/api/notifications", { cookie: cookie.warden });
    const { rows } = await tablesDB.listRows({ databaseId: DB, tableId: "notifications", queries: [Query.equal("userId", "test-warden"), Query.limit(100)] });
    expect((inbox.data.notifications as unknown[]).length).toBe(rows.length);
  });
});

describe("pages are refused by the server", () => {
  // Added on 2026-11-29 (decision D64): the pages of the administrator's sections that are planned and not built.
  const ROLE_PAGES = [
    "/student", "/student/neighbour", "/student/free", "/technician", "/admin", "/admin/users", "/admin/accommodation", "/admin/events", "/admin/neighbour", "/admin/free", "/warden",
    "/admin/staff", "/admin/cleaning", "/admin/notices", "/admin/payments", "/admin/statistics",
  ];
  const SHARED = ["/notifications", "/help"];
  const ownerOf = (page: string) => ROLE_NAMES.find((role) => page === HOME[role] || page.startsWith(`${HOME[role]}/`))!;

  it("FR-RO-04: without signing in, every page of a role and every shared page sends the visitor to the sign-in box", async () => {
    for (const page of [...ROLE_PAGES, ...SHARED]) {
      const res = await call(page);
      expect(res.status, page).toBe(307);
      expect(pathOf(res.headers.get("location")), page).toBe("/");
    }
  });
  it("FR-RO-04: each role opens its own pages", async () => {
    for (const page of ROLE_PAGES) expect((await call(page, { cookie: cookie[ownerOf(page)] })).status, page).toBe(200);
  });
  it("FR-RO-04: a page of another role is refused, and the visitor is sent to their own first page", async () => {
    for (const page of ROLE_PAGES) {
      for (const visitor of ROLE_NAMES) {
        if (visitor === ownerOf(page)) continue;
        const res = await call(page, { cookie: cookie[visitor] });
        expect(res.status, `${visitor} ${page}`).toBe(307);
        expect(pathOf(res.headers.get("location")), `${visitor} ${page}`).toBe(HOME[visitor]);
      }
    }
  });
  it("FR-RO-04: a student page refuses an administrator, a technician and a warden", async () => {
    for (const visitor of ["admin", "technician", "warden"] as const) {
      const res = await call("/student", { cookie: cookie[visitor] });
      expect(res.status, visitor).toBe(307);
      // Nothing of the student's page is in the answer.
      expect(new TextDecoder().decode(res.bytes ?? new Uint8Array())).not.toContain("Report a fault");
    }
  });
  it("FR-RO-04: every signed-in role opens the shared pages", async () => {
    for (const page of SHARED) for (const role of ROLE_NAMES) expect((await call(page, { cookie: cookie[role] })).status, `${role} ${page}`).toBe(200);
  });
  it("FR-RO-04: a session that is not valid opens no page", async () => {
    const res = await call("/admin", { cookie: "dfrmms_session=not-a-real-session" });
    expect(res.status).toBe(307);
    expect(pathOf(res.headers.get("location"))).toBe("/");
  });
  it("SEC-11: a refused page is written to the security event log, with the page and the role", async () => {
    const { rows } = await tablesDB.listRows({
      databaseId: DB, tableId: "security_events",
      queries: [Query.equal("actorId", "test-student1"), Query.equal("type", "access-refused"), Query.greaterThan("createdAt", RUN_STARTED), Query.limit(100)],
    });
    expect(rows.some((row) => row.detail === "GET /admin (page)" && row.actorRole === "student" && row.outcome === "refused")).toBe(true);
  });
  it("FR-UX-01: the first screen opens without signing in, and the old sign-in address forwards to it", async () => {
    expect((await call("/")).status).toBe(200);
    for (const old of ["/login", "/login?role=admin"]) {
      const res = await call(old);
      expect(res.status, old).toBe(307);
      expect(pathOf(res.headers.get("location")), old).toBe("/");
    }
  });
});
