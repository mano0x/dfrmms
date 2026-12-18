/**
 * The list of fault reports: pages, filters, search and counts, tested
 * against the running application (Appwrite backend).
 * Run with:  npm run test:api
 *
 * Three reports are submitted by one test resident and one by another, all
 * with a word in the title that no other report has. They are removed
 * afterwards.
 */
import { Query } from "node-appwrite";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { RUN_STARTED, call, removeReport, removeTestEvents, signIn, tablesDB } from "./helpers";

const DB = "dfrmms";
const WORD = `Zyxlamp${Date.now().toString(36)}`; // a word no other report contains
let student1 = "", student2 = "", tech1 = "", tech2 = "", admin = "";
/** The technicians' own counts before this file made its reports (see the FR-13 test of the counts). */
let tech1Before: Record<string, number> = {}, tech2Before: Record<string, number> = {};
const created: string[] = [];
let lamp = "", tap = "", door = "", other = "";

type Listed = { id: string; status: string; priority: string; studentId: string; title: string };
type Summary = { total: number; open: number; assigned: number; inProgress: number; resolved: number; closed: number; overdue: number; unassignedOpen: number; mine: null | { total: number; open: number; inProgress: number; resolved: number; overdue: number } };
const list = (cookie: string | undefined, query = "") => call(`/api/reports${query}`, { cookie });
const items = async (cookie: string, query = "") => (await list(cookie, query)).data.reports as Listed[];
const summary = async (cookie: string) => (await list(cookie, "?only=summary")).data.summary as Summary;
const submit = async (cookie: string, title: string, urgency = "normal") => {
  // Entry in absence is allowed, so that the test technician can start work without a visit code.
  const res = await call("/api/reports", { method: "POST", cookie, body: { title, category: "electrical", urgency, description: "Something in the room stopped working this morning.", entryAllowed: true } });
  expect(res.status).toBe(201);
  created.push(res.data.report.id);
  return res.data.report.id as string;
};
const patch = (cookie: string, id: string, body: Record<string, unknown>) => call(`/api/reports/${id}`, { method: "PATCH", cookie, body });
const countRows = async (queries: string[]) => (await tablesDB.listRows({ databaseId: DB, tableId: "fault_reports", queries: [...queries, Query.limit(1)] })).total;

beforeAll(async () => {
  [student1, student2, tech1, tech2, admin] = await Promise.all([
    signIn("student1", "student"), signIn("student2", "student"), signIn("tech1", "technician"), signIn("tech2", "technician"), signIn("admin", "admin"),
  ]);
  tech1Before = (await summary(tech1)).mine ?? {};
  tech2Before = (await summary(tech2)).mine ?? {};
  lamp = await submit(student1, `${WORD} ceiling light flickers`, "emergency");
  tap = await submit(student1, `${WORD} tap drips`);
  door = await submit(student1, `${WORD} door does not close`);
  other = await submit(student2, `${WORD} radiator is cold`);
  // One is assigned and started (in progress), one is assigned, started and then resolved.
  expect((await patch(admin, lamp, { action: "assign", technicianId: "test-tech1" })).status).toBe(200);
  expect((await patch(tech1, lamp, { action: "start", mode: "absence" })).status).toBe(200);
  expect((await patch(admin, tap, { action: "assign", technicianId: "test-tech1" })).status).toBe(200);
  expect((await patch(tech1, tap, { action: "start", mode: "absence" })).status).toBe(200);
  expect((await patch(tech1, tap, { action: "status", status: "resolved" })).status).toBe(200);
});
afterAll(async () => {
  for (const id of created) await removeReport(id);
  await removeTestEvents(RUN_STARTED);
});

describe("pages", () => {
  it("NFR-07: a page holds the number of rows asked for, newest first, and gives a cursor to the next", async () => {
    const first = await list(admin, "?limit=2");
    expect(first.status).toBe(200);
    expect(first.data.reports).toHaveLength(2);
    expect(first.data.nextCursor).toBe(first.data.reports[1].id);
    const second = await list(admin, `?limit=2&cursor=${first.data.nextCursor}`);
    expect(second.status).toBe(200);
    const all = [...first.data.reports, ...second.data.reports] as { id: string; createdAt: string }[];
    expect(new Set(all.map((r) => r.id)).size).toBe(all.length);
    expect([...all].sort((a, b) => b.createdAt.localeCompare(a.createdAt)).map((r) => r.id)).toEqual(all.map((r) => r.id));
  });
  it("NFR-07: walking through all pages returns every report exactly once", async () => {
    const seen: string[] = [];
    for (let cursor: string | null = null, guard = 0; guard < 50; guard++) {
      const res = await list(admin, `?limit=3${cursor ? `&cursor=${cursor}` : ""}`);
      seen.push(...(res.data.reports as Listed[]).map((r) => r.id));
      cursor = res.data.nextCursor;
      if (!cursor) break;
    }
    expect(new Set(seen).size).toBe(seen.length);
    expect(seen.length).toBe(await countRows([]));
  });
  it("NFR-07: only the first page carries the counts", async () => {
    const first = await list(admin, "?limit=2");
    expect(first.data.summary).toBeTruthy();
    expect((await list(admin, `?limit=2&cursor=${first.data.nextCursor}`)).data.summary).toBeNull();
  });
  it("SEC-07: an invalid page size, cursor or filter is refused", async () => {
    for (const bad of ["?limit=0", "?limit=51", "?limit=abc", "?cursor=../x", "?cursor=no-such-report", "?status=lost", "?priority=huge", "?overdue=yes", "?assigned=everyone", "?q=a", `?q=${"x".repeat(61)}`]) {
      expect((await list(admin, bad)).status, bad).toBe(400);
    }
  });
});

describe("filters and search", () => {
  it("FR-17: the search finds reports by a word in the title, whatever the case", async () => {
    const found = await items(admin, `?q=${WORD}`);
    expect(found.map((r) => r.id).sort()).toEqual([lamp, tap, door, other].sort());
    expect((await items(admin, `?q=${WORD.toUpperCase()}`)).length).toBe(4);
    expect((await items(admin, `?q=${WORD.toLowerCase()}`)).length).toBe(4);
    expect(await items(admin, `?q=${WORD}-nothing-has-this`)).toEqual([]);
  });
  it("FR-17: the search also looks in the reporter's name and the room number", async () => {
    expect((await items(admin, "?q=Test Student Two")).some((r) => r.id === other)).toBe(true);
    const inRoom = await items(admin, "?q=117");
    expect(inRoom.some((r) => r.id === other)).toBe(true);
    expect(inRoom.some((r) => r.id === lamp)).toBe(false);
  });
  it("FR-17: status and priority are filtered on the server, and combine with the search", async () => {
    expect((await items(admin, `?q=${WORD}&status=in-progress`)).map((r) => r.id)).toEqual([lamp]);
    expect((await items(admin, `?q=${WORD}&status=resolved`)).map((r) => r.id)).toEqual([tap]);
    expect((await items(admin, `?q=${WORD}&status=open`)).map((r) => r.id).sort()).toEqual([door, other].sort());
    expect((await items(admin, `?q=${WORD}&priority=critical`)).map((r) => r.id)).toEqual([lamp]);
    expect((await items(admin, "?status=open")).every((r) => r.status === "open")).toBe(true);
  });
  it("FR-17: a report past its target time is found by the overdue filter, and only while it is active", async () => {
    expect((await items(admin, `?q=${WORD}&overdue=1`)).map((r) => r.id)).toEqual([]);
    // As if the two reports had been submitted eight days ago (the longest target is seven days).
    const old = new Date(Date.now() - 8 * 24 * 3600_000).toISOString();
    for (const id of [door, tap]) await tablesDB.updateRow({ databaseId: DB, tableId: "fault_reports", rowId: id, data: { createdAt: old } });
    // The open one is overdue; the resolved one is not, however old it is.
    expect((await items(admin, `?q=${WORD}&overdue=1`)).map((r) => r.id)).toEqual([door]);
  });
  it("FR-13: a technician lists the reports assigned to them", async () => {
    const mine = await items(tech1, `?assigned=me&q=${WORD}`);
    expect(mine.map((r) => r.id).sort()).toEqual([lamp, tap].sort());
    expect(await items(tech2, `?assigned=me&q=${WORD}`)).toEqual([]);
    // Changed on purpose in Phase 5, Step B: a technician's list holds only their own jobs, with or without the filter. Before, it held every report.
    expect(await items(tech2, `?q=${WORD}`)).toEqual([]);
    expect((await items(tech1, `?q=${WORD}`)).map((r) => r.id).sort()).toEqual([lamp, tap].sort());
    expect((await items(admin, `?q=${WORD}`)).length).toBe(4); // an administrator still sees all reports
  });
  it("FR-18: staff list the open reports that have no technician", async () => {
    expect((await items(admin, `?assigned=none&q=${WORD}`)).map((r) => r.id).sort()).toEqual([door, other].sort());
  });
  it("FR-17: a filter that is not for the caller's role is refused", async () => {
    expect((await list(admin, "?assigned=me")).status).toBe(400);
    expect((await list(student1, "?assigned=me")).status).toBe(400);
    expect((await list(student1, "?assigned=none")).status).toBe(400);
  });
});

describe("a resident's list", () => {
  it("SEC-04: no search or filter shows a resident someone else's report", async () => {
    const mine = await items(student1, `?q=${WORD}`);
    expect(mine.map((r) => r.id).sort()).toEqual([lamp, tap, door].sort());
    expect(mine.every((r) => r.studentId === "test-student1")).toBe(true);
    for (const query of [`?q=${WORD}`, "?q=Test Student One", "?q=204", "?status=in-progress", "?priority=critical", "?overdue=1", "?limit=50"]) {
      const seen = await items(student2, query);
      expect(seen.every((r) => r.studentId === "test-student2"), query).toBe(true);
    }
    expect((await items(student2, `?q=${WORD}`)).map((r) => r.id)).toEqual([other]);
  });
  it("SEC-04: a cursor taken from another account's list does not open that list", async () => {
    const res = await list(student2, `?cursor=${lamp}&limit=50`);
    expect(res.status).toBe(200);
    expect((res.data.reports as Listed[]).every((r) => r.studentId === "test-student2")).toBe(true);
  });
  it("FR-10: the resident's counts cover only their own reports", async () => {
    const counts = await summary(student1);
    expect(counts.total).toBe(await countRows([Query.equal("studentId", "test-student1")]));
    expect(counts).toMatchObject({ total: 3, open: 1, inProgress: 1, resolved: 1, closed: 0, overdue: 1, unassignedOpen: 0, mine: null });
    expect(await summary(student2)).toMatchObject({ total: 1, open: 1, overdue: 0, mine: null });
  });
});

describe("counts for staff", () => {
  it("FR-17: the administrator's counts are counted by the database over all reports", async () => {
    const counts = await summary(admin);
    expect(counts.total).toBe(await countRows([]));
    expect(counts.open).toBe(await countRows([Query.equal("status", "open")]));
    expect(counts.inProgress).toBe(await countRows([Query.equal("status", "in-progress")]));
    expect(counts.assigned).toBe(await countRows([Query.equal("status", "assigned")]));
    expect(counts.total).toBe(counts.open + counts.assigned + counts.inProgress + counts.resolved + counts.closed);
    expect(counts.unassignedOpen).toBeGreaterThanOrEqual(2);
    expect(counts.overdue).toBeGreaterThanOrEqual(1);
    expect(counts.mine).toBeNull();
  });
  it("FR-13: a technician also gets the counts of their own assignments", async () => {
    // Changed on purpose on 2026-12-18 (the supervisor asked for it): the counts are compared with those read before this
    // file made its reports. Before, the test expected exact numbers and failed whenever a report that no test made was
    // assigned to a test technician (the live project had one). What the server counts did not change.
    const grown = (after: Record<string, number>, before: Record<string, number>) =>
      Object.fromEntries(Object.entries(after).map(([key, value]) => [key, value - (before[key] ?? 0)]));
    expect(grown((await summary(tech1)).mine ?? {}, tech1Before)).toEqual({ total: 2, open: 0, assigned: 0, inProgress: 1, resolved: 1, overdue: 0 });
    expect(grown((await summary(tech2)).mine ?? {}, tech2Before)).toEqual({ total: 0, open: 0, assigned: 0, inProgress: 0, resolved: 0, overdue: 0 });
  });
  it("SEC-17: the list contains no e-mail address", async () => {
    expect(JSON.stringify((await list(admin, "?limit=50")).data)).not.toContain("@");
  });
});

/** Added on 2026-11-30 (decision D64, Step 2): the reports queue narrows the list to a dormitory and a category and puts it in three orders. */
describe("order, dormitory and category", () => {
  type Placed = Listed & { dormitory: string; category: string; createdAt: string };
  const mine = async (cookie: string, query: string) => (await list(cookie, `?q=${WORD}${query}`)).data.reports as Placed[];

  it("FR-ADM-09: without an order the list is newest first, as before; \"oldest\" turns it round", async () => {
    // An earlier test of this file moved two of the four reports back to one common moment (to make them overdue),
    // so the order is stated as the rule: by time, and between equal times by the ID.
    const rows = await mine(admin, "");
    const newest = rows.map((r) => r.id);
    expect([...newest].sort()).toEqual([door, lamp, other, tap].sort());
    expect(newest).toEqual([...rows].sort((x, y) => y.createdAt.localeCompare(x.createdAt) || y.id.localeCompare(x.id)).map((r) => r.id));
    expect(newest[0]).toBe(other); // submitted last and never moved
    expect((await mine(admin, "&sort=newest")).map((r) => r.id)).toEqual(newest);
    const oldest = (await mine(admin, "&sort=oldest")).map((r) => r.id);
    expect(oldest).toEqual([...newest].reverse());
    expect(oldest[3]).toBe(other);
  });
  it("FR-ADM-09: \"most urgent first\" puts the critical report on top and, within one priority, the oldest first", async () => {
    const urgent = await mine(admin, "&sort=urgent");
    expect(urgent.map((r) => r.id)).toEqual([lamp, tap, door, other]);
    expect(urgent.map((r) => r.priority)).toEqual(["critical", "low", "low", "low"]);
    // Within the low ones the oldest is first, and between two of the same moment the ID decides.
    const low = urgent.slice(1);
    expect(low.map((r) => r.id)).toEqual([...low].sort((x, y) => x.createdAt.localeCompare(y.createdAt) || x.id.localeCompare(y.id)).map((r) => r.id));
  });
  it("NFR-07: the urgent order is cut into pages that neither repeat nor skip a report", async () => {
    const first = await list(admin, `?q=${WORD}&sort=urgent&limit=1`);
    expect(first.data.reports.map((r: Listed) => r.id)).toEqual([lamp]);
    expect(first.data.nextCursor).toBe(lamp);
    // The next page starts in the same priority and then goes on to the next one.
    const second = await list(admin, `?q=${WORD}&sort=urgent&limit=2&cursor=${lamp}`);
    expect(second.data.reports.map((r: Listed) => r.id)).toEqual([tap, door]);
    expect(second.data.nextCursor).toBe(door);
    const third = await list(admin, `?q=${WORD}&sort=urgent&limit=2&cursor=${door}`);
    expect(third.data.reports.map((r: Listed) => r.id)).toEqual([other]);
    expect(third.data.nextCursor).toBeNull();
  });
  it("SEC-04: a page reference to a report the caller may not see, or to no report, is refused", async () => {
    // `other` belongs to the second resident.
    expect((await list(student1, `?sort=urgent&cursor=${other}`)).status).toBe(400);
    expect((await list(admin, "?sort=urgent&cursor=no-such-report")).status).toBe(400);
    // A reference that does not fit the filter: the last row shown was critical, the filter asks for low only.
    expect((await list(admin, `?sort=urgent&priority=low&cursor=${lamp}`)).status).toBe(400);
  });
  it("SEC-04: an order or a filter never shows a resident somebody else's report", async () => {
    for (const query of ["&sort=urgent", "&sort=oldest", "&category=electrical"]) {
      expect((await mine(student2, query)).map((r) => r.id), query).toEqual([other]);
      expect((await mine(student1, query)).every((r) => r.studentId === "test-student1"), query).toBe(true);
    }
  });
  it("FR-ADM-09: the list is narrowed to one category", async () => {
    expect((await mine(admin, "&category=electrical")).map((r) => r.id).sort()).toEqual([door, lamp, other, tap].sort());
    expect(await mine(admin, "&category=plumbing")).toEqual([]);
  });
  it("FR-ADM-09: the list is narrowed to one dormitory, by the name written on the report", async () => {
    const all = await mine(admin, "");
    const names = [...new Set(all.map((r) => r.dormitory))];
    let found = 0;
    for (const name of names) {
      const rows = await mine(admin, `&dormitory=${encodeURIComponent(name)}`);
      expect(rows.every((r) => r.dormitory === name), name).toBe(true);
      found += rows.length;
    }
    expect(found).toBe(4);
    expect(await mine(admin, `&dormitory=${encodeURIComponent("No such dormitory")}`)).toEqual([]);
  });
  it("SEC-07: an order, a category or a dormitory that is not valid is refused", async () => {
    for (const bad of ["?sort=random", "?sort=", "?category=nonsense", `?dormitory=${"x".repeat(81)}`, "?sort[$ne]=newest"]) {
      const res = await list(admin, bad);
      // An empty value counts as absent (the list as before); everything else that is not valid is refused.
      expect(res.status, bad).toBe(bad === "?sort=" || bad === "?sort[$ne]=newest" ? 200 : 400);
    }
  });
  it("FR-ADM-06: the counts for the six cards come with the first page, and \"in progress\" is the number of reports in that status", async () => {
    const first = await list(admin, "?limit=1");
    const today = first.data.summary.today as Record<string, number>;
    expect(Object.keys(today).sort()).toEqual(["awaitingConfirmation", "emergencies", "fresh", "inProgress", "overdue", "withoutTechnician"]);
    expect(today.inProgress).toBe(await countRows([Query.equal("status", "in-progress")]));
    expect(today.inProgress).toBe(first.data.summary.inProgress);
    // A resident gets no such counts.
    expect((await list(student1, "?limit=1")).data.summary.today).toBeNull();
  });
});
