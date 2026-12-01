/**
 * The counts and filters behind the administrator's main page, tested
 * against the running application (Appwrite backend). Run with:
 *   npm run test:api
 *
 * A few reports of a test resident are used and removed afterwards; one of
 * them is put in place directly so that it is older than 24 hours.
 */
import { ID, Query } from "node-appwrite";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { RUN_STARTED, call, persistently, removeReport, removeTestEvents, signIn, tablesDB } from "./helpers";

const DB = "dfrmms";
const WORD = `TODAY-TEST${Date.now().toString(36)}`;
let student1 = "", student2 = "", tech1 = "", admin = "";
let fresh = "", old = "", closed = "", emergency = "";

type Listed = { id: string; status: string; studentId: string };
type Today = { emergencies: number; fresh: number; withoutTechnician: number; overdue: number; awaitingConfirmation: number };
const list = (cookie: string | undefined, query: string) => call(`/api/reports${query}`, { cookie });
const ids = async (cookie: string, query: string) => ((await list(cookie, `${query}&q=${WORD}&limit=50`)).data.reports as Listed[]).map((r) => r.id).sort();
const summary = async (cookie: string) => (await list(cookie, "?only=summary")).data.summary as { today: Today | null; unassignedOpen: number; resolved: number; overdue: number };
const countRows = async (queries: string[]) => (await tablesDB.listRows({ databaseId: DB, tableId: "fault_reports", queries: [...queries, Query.limit(1)] })).total;
const submit = async (title: string, urgency = "normal") => {
  const res = await call("/api/reports", { method: "POST", cookie: student1, body: { title: `${WORD} ${title}`, category: "electrical", urgency, description: "Something in the room stopped working this morning." } });
  expect(res.status).toBe(201);
  return res.data.report.id as string;
};
const sweep = async () => {
  const { rows } = await tablesDB.listRows({ databaseId: DB, tableId: "fault_reports", queries: [Query.equal("studentId", "test-student1"), Query.startsWith("title", "TODAY-TEST"), Query.limit(100)] });
  for (const r of rows) await removeReport(r.$id);
};

beforeAll(async () => {
  await sweep(); // an earlier run may have stopped before its own clean-up
  [student1, student2, tech1, admin] = await Promise.all([signIn("student1", "student"), signIn("student2", "student"), signIn("tech1", "technician"), signIn("admin", "admin")]);
  fresh = await submit("lamp flickers");
  emergency = await submit("water on the floor", "emergency");
  closed = await submit("door squeaks");
  expect((await call(`/api/reports/${closed}`, { method: "PATCH", cookie: admin, body: { action: "status", status: "closed", reason: "Closed by the test: no longer needed." } })).status).toBe(200); // since Phase 4, Step D an administrator closes only with a reason
  // As if submitted thirty hours ago: no longer "new", still without a technician.
  const at = new Date(Date.now() - 30 * 3600_000).toISOString();
  old = ID.unique();
  await tablesDB.createRow({
    databaseId: DB, tableId: "fault_reports", rowId: old, permissions: [],
    data: { title: `${WORD} tap drips`, category: "plumbing", urgency: "normal", priority: "low", description: "Put in place by the test.", status: "open", studentId: "test-student1", studentName: "Test Student One", dormitory: "TEST", roomNumber: "TEST", locationType: "room", createdAt: at, updatedAt: at },
  });
});
afterAll(async () => {
  await persistently(sweep);
  await persistently(() => removeTestEvents(RUN_STARTED));
});

describe("who may ask", () => {
  it("SEC-04: without signing in, no list and no counts", async () => {
    expect((await list(undefined, "?fresh=1")).status).toBe(401);
    expect((await list(undefined, "?active=1")).status).toBe(401);
    expect((await list(undefined, "?only=summary")).status).toBe(401);
  });
  it("SEC-07: a filter value other than \"1\" is refused", async () => {
    for (const query of ["?fresh=2", "?fresh=yes", "?active=0", "?active=true"]) expect((await list(admin, query)).status, query).toBe(400);
  });
  it("SEC-04: a resident using the filters still gets only their own reports", async () => {
    for (const query of ["?fresh=1&limit=50", "?active=1&limit=50"]) {
      const res = await list(student2, query);
      expect(res.status).toBe(200);
      expect((res.data.reports as Listed[]).every((r) => r.studentId === "test-student2"), query).toBe(true);
    }
    expect((await list(student2, "?assigned=none")).status).toBe(400); // "without technician" is for staff
  });
  it("FR-UX-10: the counts of the main page are for staff; a resident gets none", async () => {
    expect((await summary(student1)).today).toBeNull();
    expect((await summary(tech1)).today).not.toBeNull();
    expect((await summary(admin)).today).not.toBeNull();
  });
});

describe("the views of the list", () => {
  it("FR-UX-27: the default view leaves out closed reports", async () => {
    expect(await ids(admin, "?active=1")).toEqual([fresh, emergency, old].sort());
    expect((await ids(admin, "?active=1")).includes(closed)).toBe(false);
  });
  it("FR-UX-27: closed reports are shown when asked for, and everything when no filter is set", async () => {
    expect(await ids(admin, "?status=closed")).toEqual([closed]);
    expect(await ids(admin, "?limit=50")).toEqual([fresh, emergency, old, closed].sort());
  });
  it("FR-UX-28: \"New\" shows what was submitted in the last 24 hours, whatever happened to it since", async () => {
    expect(await ids(admin, "?fresh=1")).toEqual([fresh, emergency, closed].sort()); // the closed one is still new; the thirty-hour-old one is not
  });
  it("FR-UX-28: \"Without technician\" shows open reports nobody is assigned to, also old ones", async () => {
    expect(await ids(admin, "?assigned=none")).toEqual([fresh, emergency, old].sort());
    expect((await call(`/api/reports/${fresh}`, { method: "PATCH", cookie: admin, body: { action: "assign", technicianId: "test-tech1" } })).status).toBe(200);
    expect(await ids(admin, "?assigned=none")).toEqual([emergency, old].sort());
  });
  it("FR-UX-10: \"Emergencies\" shows unfinished reports of critical priority", async () => {
    expect(await ids(admin, "?priority=critical&active=1")).toEqual([emergency]);
  });
  it("FR-UX-28: \"Waiting for confirmation\" shows reports marked as resolved", async () => {
    expect(await ids(admin, "?status=resolved")).toEqual([]);
  });
});

describe("the counts", () => {
  it("FR-UX-28: each card's number is counted by the database over all reports", async () => {
    const { today, unassignedOpen, resolved, overdue } = await summary(admin);
    const since = new Date(Date.now() - 24 * 3600_000).toISOString();
    expect(today!.withoutTechnician).toBe(unassignedOpen);
    expect(today!.awaitingConfirmation).toBe(resolved);
    expect(today!.overdue).toBe(overdue);
    expect(today!.emergencies).toBe(await countRows([Query.equal("status", ["open", "assigned", "in-progress"]), Query.equal("priority", "critical")]));
    // Other test files do not run at the same time, so the number of new reports can only differ by what this file made.
    const newNow = await countRows([Query.greaterThan("createdAt", since)]);
    expect(Math.abs(today!.fresh - newNow)).toBeLessThanOrEqual(1);
    expect(today!.fresh).toBeGreaterThanOrEqual(3);
    expect(today!.emergencies).toBeGreaterThanOrEqual(1);
    expect(today!.withoutTechnician).toBeGreaterThanOrEqual(2);
  });
  it("FR-UX-28: a card's number is the number of reports its view lists", async () => {
    const { today } = await summary(admin);
    const listed = async (query: string) => {
      let n = 0;
      for (let cursor: string | null = null, guard = 0; guard < 40; guard++) {
        const res = await list(admin, `${query}&limit=50${cursor ? `&cursor=${cursor}` : ""}`);
        n += (res.data.reports as Listed[]).length;
        cursor = res.data.nextCursor;
        if (!cursor) break;
      }
      return n;
    };
    expect(await listed("?assigned=none")).toBe(today!.withoutTechnician);
    expect(await listed("?priority=critical&active=1")).toBe(today!.emergencies);
    expect(await listed("?status=resolved")).toBe(today!.awaitingConfirmation);
  });
  it("SEC-17: the counts and the lists contain no e-mail address", async () => {
    expect(JSON.stringify((await list(admin, "?only=summary")).data)).not.toContain("@");
    expect(JSON.stringify((await list(admin, "?fresh=1&limit=50")).data)).not.toContain("@");
  });
});
