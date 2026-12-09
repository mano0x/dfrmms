/**
 * Fast mode, section 4: Staff, tested against the running application
 * (Appwrite backend). Run with:
 *   npm run test:api -- tests/api/staff.test.ts
 *
 * The test technicians and the test warden are marked as on leave and as
 * available again; whatever happens, they are put back to "available"
 * afterwards. One report of test resident student1 is used and removed.
 * Requirements FR-STF-01 to FR-STF-04 (docs/staff.md).
 */
import { Query } from "node-appwrite";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { LEAVE_CHANGES_PER_HOUR, ON_LEAVE_MESSAGE } from "../../lib/staff";
import { RUN_STARTED, call, persistently, removeReport, removeTestEvents, signIn, tablesDB } from "./helpers";

const DB = "dfrmms";
const WORD = `Staff${Date.now().toString(36)}`;
const TEST_STAFF = ["test-tech1", "test-tech2", "test-warden"];
let student1 = "", tech1 = "", tech2 = "", admin = "", warden = "";
let report = "";

type Person = { id: string; name: string; role: string; email: string; specialization: string | null; dormitoryName: string | null; onLeaveAt: string | null; openTasks: number; jobs: Record<string, unknown>[] };
const staff = async (cookie: string) => (await call("/api/staff", { cookie })).data.staff as Person[];
const leave = (cookie: string | undefined, id: string, body: Record<string, unknown>, origin?: string) => call(`/api/staff/${id}`, { method: "PATCH", cookie, body: { action: "leave", ...body }, origin });
const assign = (technicianId: string | null) => call(`/api/reports/${report}`, { method: "PATCH", cookie: admin, body: { action: "assign", technicianId } });
const profile = (id: string) => tablesDB.getRow({ databaseId: DB, tableId: "users", rowId: id });
const leaveEvents = async (queries: string[] = []) =>
  (await tablesDB.listRows({ databaseId: DB, tableId: "security_events", queries: [Query.equal("type", "staff-leave"), Query.equal("actorId", "test-admin"), ...queries, Query.orderDesc("createdAt"), Query.limit(100)] })).rows;
const told = async (cookie: string) => ((await call("/api/notifications", { cookie })).data.notifications as { type: string; title: string; createdAt: string }[]).filter((n) => n.type === "staff-leave" && n.createdAt > RUN_STARTED);
const available = async () => {
  for (const id of TEST_STAFF) await tablesDB.updateRow({ databaseId: DB, tableId: "users", rowId: id, data: { onLeaveAt: null } as Record<string, unknown> });
};

beforeAll(async () => {
  [student1, tech1, tech2, admin, warden] = await Promise.all([signIn("student1", "student"), signIn("tech1", "technician"), signIn("tech2", "technician"), signIn("admin", "admin"), signIn("warden", "warden")]);
  await available(); // an earlier run may have stopped before its own clean-up
  const res = await call("/api/reports", { method: "POST", cookie: student1, body: { title: `${WORD} tap drips`, category: "plumbing", urgency: "normal", description: "The tap in the room has dripped since this morning.", entryAllowed: false } });
  expect(res.status).toBe(201);
  report = res.data.report.id;
});
afterAll(async () => {
  await persistently(available);
  await persistently(async () => {
    if (report) await removeReport(report);
  });
  // The notices this run sent to the test staff, and the notifications about its report.
  await persistently(async () => {
    for (let round = 0; round < 10; round++) {
      const { rows } = await tablesDB.listRows({ databaseId: DB, tableId: "notifications", queries: [Query.greaterThan("createdAt", RUN_STARTED), Query.equal("userId", [...TEST_STAFF, "test-student1", "test-admin"]), Query.limit(100)] });
      const mine = rows.filter((n) => n.type === "staff-leave" || String(n.body ?? "").includes(WORD));
      if (!mine.length) break;
      for (const n of mine) await tablesDB.deleteRow({ databaseId: DB, tableId: "notifications", rowId: n.$id }).catch(() => {});
    }
  });
  await persistently(() => removeTestEvents(RUN_STARTED));
});

describe("the list of staff", () => {
  it("FR-STF-01: only an administrator gets the list", async () => {
    for (const [name, cookie] of [["technician", tech1], ["student", student1], ["warden", warden]] as const) expect((await call("/api/staff", { cookie })).status, name).toBe(403);
    expect((await call("/api/staff", {})).status).toBe(401);
    expect((await call("/api/staff", { method: "POST", cookie: admin, body: {} })).status).toBe(405);
  });
  // Changed on purpose on 2026-12-08 (Group E of the order of 2026-12-07, items 15, 17 and 19): the list also holds the cleaners (FR-STF-09), and a line also says
  // the trades, the warden's dormitory for the edit form, and whether the account is closed (FR-STF-06 to FR-STF-08).
  // Before, the title read "the technicians and the wardens", the roles were two and a line had nine fields.
  it("FR-STF-01: it holds the technicians, the wardens and the cleaners with what they cover, and nobody else and nothing more", async () => {
    const list = await staff(admin);
    const byId = new Map(list.map((p) => [p.id, p]));
    expect(byId.get("test-tech1")).toMatchObject({ role: "technician", name: "Test Technician One", dormitoryName: null, onLeaveAt: null });
    expect(byId.get("test-tech2")).toMatchObject({ role: "technician", dormitoryName: null });
    expect(byId.get("test-warden")).toMatchObject({ role: "warden", dormitoryName: "Dormitory A", specialization: null });
    for (const p of list) {
      expect(["technician", "warden", "cleaner"], p.id).toContain(p.role);
      expect(Object.keys(p).sort(), p.id).toEqual(["closedAt", "closedReason", "dormitoryId", "dormitoryName", "email", "id", "jobs", "name", "onLeaveAt", "openTasks", "role", "specialization", "trades"]);
    }
    for (const id of ["test-admin", "test-student1", "test-student2"]) expect(byId.has(id), id).toBe(false);
    // Technicians first, then wardens.
    const roles = list.map((p) => p.role);
    expect(roles.lastIndexOf("technician")).toBeLessThan(roles.indexOf("warden"));
    expect(JSON.stringify(list)).not.toMatch(/phoneEnc|emergencyEnc|password|labels/);
  });
  it("FR-STF-02: a technician's open tasks follow what is assigned to them, as short lines without a student", async () => {
    const working = (id: string) => tablesDB.listRows({ databaseId: DB, tableId: "fault_reports", queries: [Query.equal("assignedToId", id), Query.equal("status", ["assigned", "in-progress"]), Query.limit(1)] }).then((r) => r.total);
    const before = (await staff(admin)).find((p) => p.id === "test-tech1")!;
    expect(before.openTasks).toBe(await working("test-tech1"));
    expect((await assign("test-tech1")).status).toBe(200);
    const after = (await staff(admin)).find((p) => p.id === "test-tech1")!;
    expect(after.openTasks).toBe(before.openTasks + 1);
    const job = after.jobs.find((j) => j.id === report)!;
    expect(job).toMatchObject({ title: `${WORD} tap drips`, status: "assigned", priority: "low" });
    expect(Object.keys(job).sort()).toEqual(["area", "bedLetter", "dormitory", "id", "locationType", "priority", "roomNumber", "status", "title"]);
    expect(JSON.stringify(after.jobs)).not.toMatch(/Test Student|test-student1|dripped since/);
    expect((await assign(null)).status).toBe(200);
  });
});

describe("on leave", () => {
  it("FR-STF-03: only an administrator marks somebody, only a warden or a technician, and only with a plain yes or no", async () => {
    for (const [name, cookie] of [["technician", tech1], ["the person themself", tech2], ["student", student1], ["warden", warden]] as const) expect((await leave(cookie, "test-tech2", { onLeave: true })).status, name).toBe(403);
    expect((await leave(undefined, "test-tech2", { onLeave: true })).status).toBe(401);
    expect((await leave(admin, "test-tech2", { onLeave: true }, "https://evil.example")).status).toBe(403);
    for (const id of ["test-admin", "test-student1", "no-such-person", "bad%20id"]) expect((await leave(admin, id, { onLeave: true })).status, id).toBe(404);
    for (const bad of [{}, { onLeave: "yes" }, { onLeave: 1 }, { onLeave: null }]) expect((await leave(admin, "test-tech2", bad)).status, JSON.stringify(bad)).toBe(400);
    expect((await call("/api/staff/test-tech2", { method: "PATCH", cookie: admin, body: { action: "role", role: "admin" } })).status).toBe(400);
    expect((await profile("test-tech2")).onLeaveAt ?? null).toBeNull();
    expect(await leaveEvents([Query.greaterThan("createdAt", RUN_STARTED)])).toHaveLength(0);
  });
  it("FR-STF-03: the mark is stored, the person is told, the log names who did it, and doing it twice changes nothing", async () => {
    const res = await leave(admin, "test-tech2", { onLeave: true, role: "admin", id: "test-admin", onLeaveAt: "2000-01-01T00:00:00.000Z" });
    expect(res.status).toBe(200);
    expect(Math.abs(Date.now() - new Date(String(res.data.onLeaveAt)).getTime())).toBeLessThan(5 * 60_000);
    const stored = await profile("test-tech2");
    expect(stored.onLeaveAt).toBeTruthy();
    // Nothing else of the request reached the person's record.
    expect(stored).toMatchObject({ role: "technician" });
    expect((await staff(admin)).find((p) => p.id === "test-tech2")!.onLeaveAt).toBeTruthy();
    const again = await leave(admin, "test-tech2", { onLeave: true });
    expect(again.status).toBe(200);
    const logged = await leaveEvents([Query.greaterThan("createdAt", RUN_STARTED)]);
    expect(logged).toHaveLength(1);
    expect(logged[0]).toMatchObject({ actorId: "test-admin", actorRole: "admin", subjectId: "test-tech2", outcome: "ok", detail: "Marked as on leave." });
    const notices = await told(tech2);
    expect(notices.map((n) => n.title)).toEqual(["You were marked as on leave"]);
    // Leave does not close the account: the technician still signs in and sees their jobs.
    expect((await call("/api/reports", { cookie: tech2 })).status).toBe(200);
  });
  it("FR-STF-04: a report cannot be given to a technician on leave; one they already have stays with them", async () => {
    const refused = await assign("test-tech2");
    expect(refused.status).toBe(409);
    expect(refused.data.error).toBe(ON_LEAVE_MESSAGE);
    expect((await tablesDB.getRow({ databaseId: DB, tableId: "fault_reports", rowId: report })).assignedToId ?? null).toBeNull();
    // The other technician takes it, and is then marked as on leave: the report stays where it is.
    expect((await assign("test-tech1")).status).toBe(200);
    expect((await leave(admin, "test-tech1", { onLeave: true })).status).toBe(200);
    const kept = await tablesDB.getRow({ databaseId: DB, tableId: "fault_reports", rowId: report });
    expect(kept).toMatchObject({ assignedToId: "test-tech1", status: "assigned" });
    const person = (await staff(admin)).find((p) => p.id === "test-tech1")!;
    expect(person.onLeaveAt).toBeTruthy();
    expect(person.jobs.map((j) => j.id)).toContain(report);
    // Saving the same technician again is not new work; giving it to the other one on leave is refused; taking it away is always possible.
    expect((await assign("test-tech1")).status).toBe(200);
    expect((await assign("test-tech2")).status).toBe(409);
    expect((await assign(null)).status).toBe(200);
    expect((await assign("test-tech1")).status).toBe(409);
  });
  it("FR-STF-03: marked as available again, the technician gets work again and is told", async () => {
    const res = await leave(admin, "test-tech2", { onLeave: false });
    expect(res.status).toBe(200);
    expect(res.data.onLeaveAt).toBeNull();
    expect((await profile("test-tech2")).onLeaveAt ?? null).toBeNull();
    expect((await assign("test-tech2")).status).toBe(200);
    expect((await told(tech2)).map((n) => n.title).sort()).toEqual(["You were marked as available again", "You were marked as on leave"]);
    expect((await leave(admin, "test-tech1", { onLeave: false })).status).toBe(200);
    // The list of users that "Assign to" reads shows the same state.
    const users = (await call("/api/users", { cookie: admin })).data.users as { id: string; onLeaveAt: string | null }[];
    expect(users.find((u) => u.id === "test-tech1")?.onLeaveAt ?? null).toBeNull();
    expect(users.find((u) => u.id === "test-student1")?.onLeaveAt ?? null).toBeNull();
  });
  it("FR-STF-03: a warden can be marked too; nothing else changes for them", async () => {
    expect((await leave(admin, "test-warden", { onLeave: true })).status).toBe(200);
    expect((await staff(admin)).find((p) => p.id === "test-warden")!.onLeaveAt).toBeTruthy();
    expect((await call("/api/reports", { cookie: warden })).status).toBe(200);
    expect((await told(warden)).map((n) => n.title)).toEqual(["You were marked as on leave"]);
    expect((await leave(admin, "test-warden", { onLeave: false })).status).toBe(200);
  });
  it("FR-STF-03: a change of leave beyond the hourly limit is refused and logged", async () => {
    const sinceAnHour = new Date(Date.now() - 60 * 60 * 1000).toISOString();
    const done = (await leaveEvents([Query.greaterThan("createdAt", sinceAnHour)])).length;
    let onLeave = true;
    for (let n = done + 1; n <= LEAVE_CHANGES_PER_HOUR; n++, onLeave = !onLeave) expect((await leave(admin, "test-tech2", { onLeave })).status, `change ${n}`).toBe(200);
    const over = await leave(admin, "test-tech2", { onLeave });
    expect(over.status).toBe(429);
    expect(over.data.error).toMatch(/At most 30 changes of leave are allowed in an hour/);
    expect(await leaveEvents([Query.greaterThan("createdAt", sinceAnHour)])).toHaveLength(LEAVE_CHANGES_PER_HOUR);
    const refused = (await tablesDB.listRows({ databaseId: DB, tableId: "security_events", queries: [Query.equal("type", "rate-limited"), Query.equal("targetType", "staff-leave"), Query.greaterThan("createdAt", RUN_STARTED), Query.limit(10)] })).rows;
    expect(refused).toHaveLength(1);
  });
});
