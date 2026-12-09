/**
 * Group E of the order of 2026-12-07, items 15, 17 and 19: the trades of a
 * technician, editing and closing a staff account, the cleaners in the
 * list and "give all work to somebody else", tested against the running
 * application (Appwrite backend). Run with:
 *   npm run test:api -- tests/api/staff-accounts.test.ts
 *
 * Only test accounts are changed. The test technician tech2 gets trades, is
 * renamed, closed and opened again; the test technician tech1 gets a trade
 * for one step. Whatever happens, both are put back afterwards: no trades,
 * their own names, open accounts. Two reports of test resident student4 are
 * used and removed. The work of tech1 is never given away here: it holds a
 * report that no test made. Nothing of the test warden or the test cleaner
 * is changed.
 * Requirements FR-STF-06 to FR-STF-10 (docs/staff.md).
 */
import { Query } from "node-appwrite";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { CLOSED_ACCOUNT_MESSAGE, WARDEN_NEEDS_DORMITORY_MESSAGE, WRONG_TRADE_MESSAGE, type StaffPerson } from "../../lib/staff";
import { RUN_STARTED, account, call, persistently, removeReport, removeTestEvents, signIn, tablesDB, users } from "./helpers";

const DB = "dfrmms";
const WORD = `Accounts${Date.now().toString(36)}`;
const CHANGED = ["test-tech1", "test-tech2"];
const REASON = "PRIVATE-REASON: left the company at the end of the month.";
let student4 = "", tech1 = "", tech2 = "", admin = "", warden = "", cleaner = "";
let plumbing = "", electrical = "";
let dormA = "";
const names = new Map<string, string>();
const created: string[] = [];

const one = (cookie: string | undefined, id: string, body: Record<string, unknown>, origin?: string) => call(`/api/staff/${id}`, { method: "PATCH", cookie, body, origin });
const edit = (cookie: string | undefined, id: string, body: Record<string, unknown>, origin?: string) => one(cookie, id, { action: "edit", ...body }, origin);
const close = (cookie: string | undefined, id: string, body: Record<string, unknown>) => one(cookie, id, { action: "close", ...body });
const reassign = (cookie: string | undefined, id: string, body: Record<string, unknown>) => one(cookie, id, { action: "reassign", ...body });
const staff = async () => (await call("/api/staff", { cookie: admin })).data.staff as StaffPerson[];
const person = async (id: string) => (await staff()).find((p) => p.id === id)!;
const profile = (id: string) => tablesDB.getRow({ databaseId: DB, tableId: "users", rowId: id });
const assign = (reportId: string, technicianId: string | null) => call(`/api/reports/${reportId}`, { method: "PATCH", cookie: admin, body: { action: "assign", technicianId } });
const report = (reportId: string) => tablesDB.getRow({ databaseId: DB, tableId: "fault_reports", rowId: reportId });
const events = async (type: string, subjectId: string) =>
  (await tablesDB.listRows({ databaseId: DB, tableId: "security_events", queries: [Query.equal("type", type), Query.equal("actorId", "test-admin"), Query.equal("subjectId", subjectId), Query.greaterThan("createdAt", RUN_STARTED), Query.orderAsc("createdAt"), Query.limit(50)] })).rows;
const told = async (cookie: string, type: string) => ((await call("/api/notifications", { cookie })).data.notifications as { type: string; title: string; body: string | null; createdAt: string }[]).filter((n) => n.type === type && n.createdAt > RUN_STARTED);
const login = (name: string) => call("/api/auth/login", { method: "POST", body: { email: account(name), password: process.env.TEST_USER_PASSWORD } });
const submit = async (title: string, category: string) => {
  const res = await call("/api/reports", { method: "POST", cookie: student4, body: { title: `${WORD} ${title}`, category, urgency: "normal", description: "Something in the room does not work as it should.", entryAllowed: true } });
  expect(res.status).toBe(201);
  created.push(res.data.report.id);
  return res.data.report.id as string;
};
/** The two test technicians as they are before and after this file: no trades, open accounts, their own names. */
const putBack = async () => {
  for (const id of CHANGED) {
    await users.updateStatus({ userId: id, status: true });
    const name = names.get(id);
    if (name && (await users.get({ userId: id })).name !== name) await users.updateName({ userId: id, name });
    await tablesDB.updateRow({ databaseId: DB, tableId: "users", rowId: id, data: { trades: null, suspendedAt: null, suspendedById: null, suspendedReason: null, ...(name ? { name } : {}) } as Record<string, unknown> });
  }
};

beforeAll(async () => {
  // The names the two accounts have now; an earlier run that stopped half-way may have left the word of a run in one.
  for (const id of CHANGED) names.set(id, (await users.get({ userId: id })).name.replace(/ Accounts[a-z0-9]+$/, ""));
  await putBack();
  [student4, tech1, tech2, admin, warden, cleaner] = await Promise.all([signIn("student4"), signIn("tech1"), signIn("tech2"), signIn("admin"), signIn("warden"), signIn("cleaner")]);
  const { rows } = await tablesDB.listRows({ databaseId: DB, tableId: "dormitories", queries: [Query.limit(50)] });
  dormA = rows.find((d) => d.name === "Dormitory A")!.$id;
  plumbing = await submit("tap drips", "plumbing");
  electrical = await submit("lamp flickers", "electrical");
});
afterAll(async () => {
  await persistently(putBack);
  await persistently(async () => {
    for (const reportId of created) {
      await tablesDB.deleteRow({ databaseId: DB, tableId: "visit_codes", rowId: reportId }).catch(() => {});
      await removeReport(reportId);
    }
  });
  // What this run told the test staff, and the notifications about its two reports.
  await persistently(async () => {
    for (let round = 0; round < 10; round++) {
      const { rows } = await tablesDB.listRows({ databaseId: DB, tableId: "notifications", queries: [Query.greaterThan("createdAt", RUN_STARTED), Query.equal("userId", [...CHANGED, "test-student4", "test-admin"]), Query.limit(100)] });
      const mine = rows.filter((n) => n.type === "account-changed" || n.type === "work-reassigned" || String(n.body ?? "").includes(WORD));
      if (!mine.length) break;
      for (const n of mine) await tablesDB.deleteRow({ databaseId: DB, tableId: "notifications", rowId: n.$id }).catch(() => {});
    }
  });
  await persistently(() => removeTestEvents(RUN_STARTED));
});

describe("the list of staff", () => {
  it("FR-STF-09: the cleaners are in the list, after the wardens, with their cleaning areas as their number and no leave", async () => {
    const list = await staff();
    const roles = list.map((p) => p.role);
    expect(roles.lastIndexOf("technician")).toBeLessThan(roles.indexOf("warden"));
    expect(roles.lastIndexOf("warden")).toBeLessThan(roles.indexOf("cleaner"));
    const found = list.find((p) => p.id === "test-cleaner")!;
    expect(found).toMatchObject({ role: "cleaner", onLeaveAt: null, dormitoryName: null, dormitoryId: null, trades: [], closedAt: null, jobs: [] });
    const { rows } = await tablesDB.listRows({ databaseId: DB, tableId: "cleaning_areas", queries: [Query.equal("cleanerId", "test-cleaner"), Query.limit(200)] });
    expect(found.openTasks).toBe(rows.filter((area) => !area.removedAt).length);
    for (const p of list) expect(Object.keys(p).sort(), p.role).toEqual(["closedAt", "closedReason", "dormitoryId", "dormitoryName", "email", "id", "jobs", "name", "onLeaveAt", "openTasks", "role", "specialization", "trades"]);
    // A cleaner has no leave: their areas are given to somebody else.
    const leave = await one(admin, "test-cleaner", { action: "leave", onLeave: true });
    expect(leave.status).toBe(404);
    expect((await profile("test-cleaner")).onLeaveAt ?? null).toBeNull();
  });
});

describe("editing a staff account", () => {
  it("FR-STF-07: only an administrator edits, from this site, only staff, never the own account, and only with a body the server accepts", async () => {
    const good = { name: names.get("test-tech2"), trades: ["electrical"] };
    for (const [name, cookie] of [["technician", tech1], ["the person themself", tech2], ["student", student4], ["warden", warden], ["cleaner", cleaner]] as const) expect((await edit(cookie, "test-tech2", good)).status, name).toBe(403);
    expect((await edit(undefined, "test-tech2", good)).status).toBe(401);
    expect((await edit(admin, "test-tech2", good, "https://evil.example")).status).toBe(403);
    // A student and an administrator are not staff here: "not found", also for the administrator's own account.
    for (const id of ["test-admin", "test-student4", "no-such-person", "bad%20id"]) expect((await edit(admin, id, good)).status, id).toBe(404);
    for (const bad of [{}, { name: "A" }, { name: "x".repeat(81) }, { name: 7 }, { name: "Test Technician", trades: ["nonsense"] }, { name: "Test Technician", trades: "plumbing" }, { name: "Test Technician", dormitoryId: "a b" }])
      expect((await edit(admin, "test-tech2", bad)).status, JSON.stringify(bad)).toBe(400);
    // A warden always runs one dormitory, and one the server knows.
    const wardenName = (await users.get({ userId: "test-warden" })).name;
    const none = await edit(admin, "test-warden", { name: wardenName, dormitoryId: null });
    expect(none.status).toBe(400);
    expect(none.data.error).toBe(WARDEN_NEEDS_DORMITORY_MESSAGE);
    expect((await edit(admin, "test-warden", { name: wardenName, dormitoryId: "no-such-dormitory" })).status).toBe(400);
    // Sending what the account already holds changes nothing and is not logged.
    const wardenDormitory = String((await profile("test-warden")).wardenDormitoryId);
    expect(wardenDormitory).toBe(dormA);
    const same = await edit(admin, "test-warden", { name: wardenName, dormitoryId: wardenDormitory, trades: ["plumbing"] });
    expect(same.status).toBe(200);
    expect(same.data.changed).toEqual([]);
    expect((await profile("test-warden")).trades ?? null).toBeNull();
    expect((await profile("test-tech2")).trades ?? null).toBeNull();
    expect(await events("account-changed", "test-tech2")).toHaveLength(0);
    expect(await events("account-changed", "test-warden")).toHaveLength(0);
  });
  it("FR-STF-07: only what belongs to the role is written; the log and the notice name the part, never a value", async () => {
    const res = await edit(admin, "test-tech2", { name: names.get("test-tech2"), trades: ["plumbing", "electrical", "plumbing"], dormitoryId: dormA, role: "admin", email: "somebody@example.com", suspendedAt: "2000-01-01T00:00:00.000Z" });
    expect(res.status).toBe(200);
    expect(res.data.changed).toEqual(["trades"]);
    const stored = await profile("test-tech2");
    expect(String(stored.trades).split(",").sort()).toEqual(["electrical", "plumbing"]);
    expect(stored).toMatchObject({ role: "technician", email: account("tech2") });
    expect(stored.wardenDormitoryId ?? null).toBeNull();
    expect(stored.suspendedAt ?? null).toBeNull();
    expect((await person("test-tech2")).trades.slice().sort()).toEqual(["electrical", "plumbing"]);
    const logged = await events("account-changed", "test-tech2");
    expect(logged).toHaveLength(1);
    expect(logged[0]).toMatchObject({ actorRole: "admin", outcome: "ok", targetType: "staff-account", targetId: "test-tech2", detail: "Staff account edited: trades." });
    const notices = await told(tech2, "account-changed");
    expect(notices).toHaveLength(1);
    expect(notices[0]).toMatchObject({ title: "The dormitory office changed your account", body: "Changed: trades. If something is wrong, tell the dormitory office." });
    expect(JSON.stringify([logged[0].detail, notices[0]])).not.toMatch(/plumbing|electrical|Test Administrator|test-admin/);
    // The same again: nothing changes, nothing more is logged.
    expect((await edit(admin, "test-tech2", { name: names.get("test-tech2"), trades: ["electrical", "plumbing"] })).data.changed).toEqual([]);
    expect(await events("account-changed", "test-tech2")).toHaveLength(1);
  });
  it("FR-STF-07: a new name is written to the sign-in account and to the record together", async () => {
    const before = names.get("test-tech2")!;
    const renamed = `${before} ${WORD}`;
    const res = await edit(admin, "test-tech2", { name: `  ${renamed}  `, trades: ["electrical", "plumbing"] });
    expect(res.status).toBe(200);
    expect(res.data.changed).toEqual(["name"]);
    expect((await users.get({ userId: "test-tech2" })).name).toBe(renamed);
    expect((await profile("test-tech2")).name).toBe(renamed);
    expect((await person("test-tech2")).name).toBe(renamed);
    const back = await edit(admin, "test-tech2", { name: before, trades: ["electrical"] });
    expect(back.data.changed).toEqual(["name", "trades"]);
    expect((await users.get({ userId: "test-tech2" })).name).toBe(before);
    expect((await profile("test-tech2")).trades).toBe("electrical");
  });
});

describe("the trades of a technician", () => {
  it("FR-STF-06: the server refuses a technician of the wrong trade, and gives the job to one of the right trade", async () => {
    const refused = await assign(plumbing, "test-tech2");
    expect(refused.status).toBe(409);
    expect(refused.data.error).toBe(WRONG_TRADE_MESSAGE);
    expect((await report(plumbing)).assignedToId ?? null).toBeNull();
    const given = await assign(electrical, "test-tech2");
    expect(given.status).toBe(200);
    expect((await report(electrical)).assignedToId).toBe("test-tech2");
    // Leaving a report with the technician it has is not refused, whatever the trades are.
    expect((await assign(electrical, "test-tech2")).status).toBe(200);
  });
});

describe("all work to somebody else", () => {
  it("FR-STF-10: only an administrator, only the work of a technician or a cleaner, only to another person of the same role", async () => {
    for (const [name, cookie] of [["technician", tech1], ["the person themself", tech2], ["student", student4], ["warden", warden]] as const) expect((await reassign(cookie, "test-tech2", { toId: "test-tech1" })).status, name).toBe(403);
    expect((await reassign(undefined, "test-tech2", { toId: "test-tech1" })).status).toBe(401);
    for (const bad of [{}, { toId: 7 }, { toId: "a b" }]) expect((await reassign(admin, "test-tech2", bad)).status, JSON.stringify(bad)).toBe(400);
    for (const toId of ["test-tech2", "test-warden", "test-cleaner", "test-student4", "no-such-person"]) expect((await reassign(admin, "test-tech2", { toId })).status, toId).toBe(400);
    // A warden has no work of their own to give away; a cleaner's areas do not go to a technician.
    expect((await reassign(admin, "test-warden", { toId: "test-tech1" })).status).toBe(400);
    expect((await reassign(admin, "test-cleaner", { toId: "test-tech1" })).status).toBe(400);
    expect((await report(electrical)).assignedToId).toBe("test-tech2");
    expect(await events("work-reassigned", "test-tech2")).toHaveLength(0);
  });
  it("FR-STF-10: a job goes over only if the other technician repairs that kind of fault; the log says how many moved and stayed", async () => {
    // The one unfinished job of tech2 is the electrical report of this run. If tech2 held anything else, this test would move it: stop here instead.
    expect((await person("test-tech2")).openTasks).toBe(1);
    const tech1Name = names.get("test-tech1")!;
    expect((await edit(admin, "test-tech1", { name: tech1Name, trades: ["plumbing"] })).data.changed).toEqual(["trades"]);
    const stays = await reassign(admin, "test-tech2", { toId: "test-tech1" });
    expect(stays.status).toBe(200);
    expect(stays.data).toEqual({ moved: 0, stayed: 1 });
    expect((await report(electrical)).assignedToId).toBe("test-tech2");
    // Without a trade tech1 repairs every kind: now the job goes over, exactly as when it is assigned by hand.
    expect((await edit(admin, "test-tech1", { name: tech1Name, trades: [] })).data.changed).toEqual(["trades"]);
    const before = (await person("test-tech1")).openTasks;
    const assignments = async () => ((await call(`/api/reports/${electrical}/history`, { cookie: admin })).data.history as { type: string }[]).filter((e) => e.type === "assignment").length;
    const linesBefore = await assignments();
    const moves = await reassign(admin, "test-tech2", { toId: "test-tech1" });
    expect(moves.status).toBe(200);
    expect(moves.data).toEqual({ moved: 1, stayed: 0 });
    expect(await report(electrical)).toMatchObject({ assignedToId: "test-tech1", assignedTo: tech1Name, status: "assigned" });
    expect((await person("test-tech1")).openTasks).toBe(before + 1);
    expect((await person("test-tech2")).openTasks).toBe(0);
    expect(await assignments()).toBe(linesBefore + 1);
    const logged = await events("work-reassigned", "test-tech2");
    expect(logged.map((e) => e.detail)).toEqual(["Jobs given to another technician: 0. Stayed because of the trade: 1.", "Jobs given to another technician: 1. Stayed because of the trade: 0."]);
    expect(logged[1]).toMatchObject({ outcome: "ok", targetType: "staff-account", targetId: "test-tech2" });
    expect(JSON.stringify(logged.map((e) => e.detail))).not.toMatch(/Test Technician|test-tech1/);
    // Nothing left to give: nothing moves, and the answer says so.
    expect((await reassign(admin, "test-tech2", { toId: "test-tech1" })).data).toEqual({ moved: 0, stayed: 0 });
    // The report goes back to nobody, so tech1 is left with what it had before this file.
    expect((await assign(electrical, null)).status).toBe(200);
  });
});

describe("closing a staff account", () => {
  it("FR-STF-08: closing needs a reason, and a technician with unfinished jobs keeps the account", async () => {
    for (const bad of [{}, { closed: "yes" }, { closed: true }, { closed: true, reason: "ab" }, { closed: true, reason: "x".repeat(201) }]) expect((await close(admin, "test-tech2", bad)).status, JSON.stringify(bad)).toBe(400);
    for (const [name, cookie] of [["technician", tech1], ["the person themself", tech2], ["warden", warden]] as const) expect((await close(cookie, "test-tech2", { closed: true, reason: REASON })).status, name).toBe(403);
    for (const id of ["test-admin", "test-student4", "no-such-person"]) expect((await close(admin, id, { closed: true, reason: REASON })).status, id).toBe(404);
    // tech2 gets a job: the account cannot be closed until the job is given away.
    expect((await assign(electrical, "test-tech2")).status).toBe(200);
    const busy = await close(admin, "test-tech2", { closed: true, reason: REASON });
    expect(busy.status).toBe(409);
    expect(busy.data.error).toBe("This technician still has 1 unfinished job. Give them to somebody else first.");
    expect((await profile("test-tech2")).suspendedAt ?? null).toBeNull();
    expect((await assign(electrical, null)).status).toBe(200);
    expect(await events("account-suspended", "test-tech2")).toHaveLength(0);
  });
  it("FR-STF-08: a closed account cannot sign in, loses its sessions and gets no work; nothing is deleted", async () => {
    const res = await close(admin, "test-tech2", { closed: true, reason: `  ${REASON}  `, role: "admin" });
    expect(res.status).toBe(200);
    expect(Math.abs(Date.now() - new Date(String(res.data.closedAt)).getTime())).toBeLessThan(5 * 60_000);
    const stored = await profile("test-tech2");
    expect(stored).toMatchObject({ role: "technician", suspendedById: "test-admin", suspendedReason: REASON, trades: "electrical" });
    expect(stored.suspendedAt).toBeTruthy();
    expect((await users.get({ userId: "test-tech2" })).status).toBe(false);
    // The session from before is gone, and a new sign-in is refused.
    expect((await call("/api/reports", { cookie: tech2 })).status).toBe(401);
    expect((await login("tech2")).status).toBe(401);
    expect(await person("test-tech2")).toMatchObject({ closedReason: REASON, role: "technician" });
    expect((await person("test-tech2")).closedAt).toBeTruthy();
    const refused = await assign(electrical, "test-tech2");
    expect(refused.status).toBe(409);
    expect(refused.data.error).toBe(CLOSED_ACCOUNT_MESSAGE);
    // Closing twice changes nothing.
    expect((await close(admin, "test-tech2", { closed: true, reason: "Another reason." })).status).toBe(200);
    const logged = await events("account-suspended", "test-tech2");
    expect(logged).toHaveLength(1);
    expect(logged[0]).toMatchObject({ outcome: "ok", targetType: "staff-account", targetId: "test-tech2", detail: `Reason given: ${REASON}` });
    expect((await profile("test-tech2")).suspendedReason).toBe(REASON);
  });
  it("FR-STF-08: an account that is opened again signs in again", async () => {
    const res = await close(admin, "test-tech2", { closed: false });
    expect(res.status).toBe(200);
    expect(res.data.closedAt).toBeNull();
    const stored = await profile("test-tech2");
    expect(stored.suspendedAt ?? null).toBeNull();
    expect(stored.suspendedReason ?? null).toBeNull();
    expect((await users.get({ userId: "test-tech2" })).status).toBe(true);
    expect((await login("tech2")).status).toBe(200);
    expect((await person("test-tech2")).closedAt).toBeNull();
    expect(await events("account-reactivated", "test-tech2")).toHaveLength(1);
    expect((await assign(electrical, "test-tech2")).status).toBe(200);
    expect((await assign(electrical, null)).status).toBe(200);
  });
});
