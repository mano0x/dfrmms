/**
 * Phase 5 of the upgrade, Step A: the warden and the fault reports of
 * their dormitory, tested against the running application (Appwrite
 * backend). Run with:  npm run test:api -- tests/api/warden-reports.test.ts
 *
 * The test warden runs Dormitory A. student1 lives in Dormitory A, student2
 * in Dormitory B. Four reports of the two test residents are used and
 * removed afterwards, with their history and messages. Every title carries
 * a word made for this run. Requirements FR-WAR-01 to FR-WAR-07
 * (docs/warden-reports.md).
 */
import { Query } from "node-appwrite";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { RUN_STARTED, call, persistently, removeReport, removeTestEvents, signIn, tablesDB } from "./helpers";

const DB = "dfrmms";
const WORD = `Warden${Date.now().toString(36)}`;
const NOT_A_FAULT = "PRIVATE-REASON: the lamp works, the bulb was only loose.";
let student1 = "", student2 = "", tech1 = "", admin = "", warden = "";
let toCheck = "", toReject = "", assigned = "", elsewhere = "";
const created: string[] = [];

type Shown = Record<string, unknown> & { id: string };
type Note = { type: string; title: string; body: string | null; link: string | null };
type Entry = { type: string; from: string | null; to: string | null; note: string | null; actorRole: string | null };
const patch = (cookie: string | undefined, reportId: string, body: Record<string, unknown>) => call(`/api/reports/${reportId}`, { method: "PATCH", cookie, body });
const review = (cookie: string | undefined, reportId: string, body: unknown, origin?: string) => call(`/api/reports/${reportId}/review`, { method: "POST", cookie, body, origin });
const listed = async (cookie: string, query = "") => ((await call(`/api/reports${query ? `?${query}` : ""}`, { cookie })).data?.reports ?? []) as Shown[];
const row = (reportId: string) => tablesDB.getRow({ databaseId: DB, tableId: "fault_reports", rowId: reportId });
const history = async (cookie: string, reportId: string) => (await call(`/api/reports/${reportId}/history`, { cookie })).data.history as Entry[];
const about = async (cookie: string) => ((await call("/api/notifications", { cookie })).data.notifications as Note[]).filter((n) => n.body?.includes(WORD));
const submit = async (cookie: string, title: string) => {
  const res = await call("/api/reports", { method: "POST", cookie, body: { title: `${WORD} ${title}`, category: "electrical", urgency: "normal", description: "Something in the room does not work as it should.", entryAllowed: false } });
  expect(res.status).toBe(201);
  created.push(res.data.report.id);
  return res.data.report.id as string;
};

beforeAll(async () => {
  [student1, student2, tech1, admin, warden] = await Promise.all([
    signIn("student1", "student"), signIn("student2", "student"), signIn("tech1", "technician"), signIn("admin", "admin"), signIn("warden", "warden"),
  ]);
  toCheck = await submit(student1, "socket is loose");
  toReject = await submit(student1, "lamp does not work");
  assigned = await submit(student1, "switch sparks");
  elsewhere = await submit(student2, "light in another dormitory");
  expect((await patch(admin, assigned, { action: "assign", technicianId: "test-tech1" })).status).toBe(200);
});
afterAll(async () => {
  await persistently(async () => {
    for (const reportId of created) await removeReport(reportId);
  });
  // The notifications this run caused, whoever they went to: each names a report whose title holds this run's word.
  await persistently(async () => {
    for (let round = 0; round < 10; round++) {
      const { rows } = await tablesDB.listRows({ databaseId: DB, tableId: "notifications", queries: [Query.greaterThan("createdAt", RUN_STARTED), Query.contains("body", WORD), Query.limit(100)] });
      if (!rows.length) break;
      for (const n of rows) await tablesDB.deleteRow({ databaseId: DB, tableId: "notifications", rowId: n.$id }).catch(() => {});
    }
  });
  await persistently(() => removeTestEvents(RUN_STARTED));
});

describe("which reports a warden sees", () => {
  it("FR-WAR-01: the warden's list holds the reports of their own dormitory and none of another", async () => {
    const reports = await listed(warden);
    const ids = reports.map((r) => r.id);
    for (const mine of [toCheck, toReject, assigned]) expect(ids, mine).toContain(mine);
    expect(ids).not.toContain(elsewhere);
    const own = (await row(toCheck)).dormitoryId;
    expect(own).toBeTruthy();
    expect((await row(elsewhere)).dormitoryId).not.toBe(own);
    for (const r of reports) expect(r.dormitoryId, r.id).toBe(own);
  });
  it("FR-WAR-01: a dormitory named in the address does not widen the list", async () => {
    const other = await row(elsewhere);
    for (const query of [`dormitory=${encodeURIComponent(String(other.dormitory))}`, `dormitoryId=${other.dormitoryId}`, `q=${WORD}`]) {
      expect((await listed(warden, query)).some((r) => r.id === elsewhere), query).toBe(false);
    }
  });
  it("FR-WAR-01: the counts are those of the warden's dormitory, not of all reports", async () => {
    const mine = (await call("/api/reports?only=summary", { cookie: warden })).data.summary as Record<string, number>;
    const all = (await call("/api/reports?only=summary", { cookie: admin })).data.summary as Record<string, number>;
    const own = (await row(toCheck)).dormitoryId;
    const { total } = await tablesDB.listRows({ databaseId: DB, tableId: "fault_reports", queries: [Query.equal("dormitoryId", own), Query.limit(1)] });
    expect(mine.total).toBe(total);
    expect(mine.total).toBeLessThan(all.total);
    expect(mine.unassignedOpen).toBeLessThanOrEqual(mine.open);
  });
  it("FR-WAR-01: one report of the dormitory is shown; a report of another dormitory is \"not found\" everywhere", async () => {
    expect((await call(`/api/reports/${toCheck}`, { cookie: warden })).status).toBe(200);
    expect((await call(`/api/reports/${toCheck}/history`, { cookie: warden })).status).toBe(200);
    for (const path of [`/api/reports/${elsewhere}`, `/api/reports/${elsewhere}/history`, `/api/reports/${elsewhere}/messages`]) {
      expect((await call(path, { cookie: warden })).status, path).toBe(404);
    }
    expect((await call(`/api/reports/${elsewhere}/messages`, { method: "POST", cookie: warden, body: { text: "Hello from the wrong warden." } })).status).toBe(404);
  });
  it("FR-WAR-07: what the warden gets holds no account ID of the student or the technician", async () => {
    const shown = (await call(`/api/reports/${assigned}`, { cookie: warden })).data.report as Shown;
    expect(shown.studentId).toBe("");
    expect(shown.assignedToId).toBeNull();
    expect(shown.studentName).toBeTruthy();
    expect(shown.assignedTo).toBeTruthy();
    expect(JSON.stringify(await listed(warden))).not.toMatch(/test-student1|test-tech1/);
  });
  it("FR-WAR-07: the list can show only the new reports nobody has checked; a student cannot ask for that", async () => {
    const ids = (await listed(warden, "unchecked=1")).map((r) => r.id);
    expect(ids).toContain(toCheck);
    expect(ids).toContain(toReject);
    expect(ids).not.toContain(assigned);
    expect(ids).not.toContain(elsewhere);
    expect((await call("/api/reports?unchecked=1", { cookie: student1 })).status).toBe(400);
  });
});

describe("the warden's check", () => {
  it("FR-WAR-02: only the warden uses the address of the check", async () => {
    expect((await review(undefined, toCheck, { decision: "checked" })).status).toBe(401);
    expect((await review(warden, toCheck, { decision: "checked" }, "https://example.org")).status).toBe(403);
    for (const cookie of [student1, tech1, admin]) expect((await review(cookie, toCheck, { decision: "checked" })).status).toBe(403);
    expect((await row(toCheck)).reviewedAt ?? null).toBeNull();
  });
  it("FR-WAR-02: a decision that is neither \"checked\" nor \"not a fault\" is refused", async () => {
    for (const body of [{}, { decision: "assign" }, { decision: "reject" }, { decision: 1 }, "checked"]) expect((await review(warden, toCheck, body)).status, JSON.stringify(body)).toBe(400);
    expect((await row(toCheck)).reviewedAt ?? null).toBeNull();
  });
  it("FR-WAR-02: the warden marks a new report as a real fault; who checked comes from the session", async () => {
    const res = await review(warden, toCheck, { decision: "checked", reviewedById: "test-admin", reviewedAt: "2020-01-01T00:00:00.000Z", status: "closed" });
    expect(res.status).toBe(200);
    expect(res.data.report.status).toBe("open");
    expect(Date.now() - new Date(res.data.report.reviewedAt).getTime()).toBeLessThan(5 * 60_000);
    const stored = await row(toCheck);
    expect(stored).toMatchObject({ status: "open", reviewedById: "test-warden" });
    const entry = (await history(warden, toCheck)).find((e) => e.type === "reviewed")!;
    expect(entry).toMatchObject({ actorRole: "warden" });
  });
  it("FR-WAR-02: the student is told that the report was checked; the administrator's queue shows it", async () => {
    const notes = (await about(student1)).filter((n) => n.type === "fault-reviewed");
    expect(notes).toHaveLength(1);
    expect(notes[0].title).toBe("Your report was checked");
    expect(notes[0].body).toContain(`${WORD} socket is loose`);
    expect((await call(`/api/reports/${toCheck}`, { cookie: admin })).data.report.reviewedAt).toBeTruthy();
    expect((await call(`/api/reports/${toCheck}`, { cookie: student1 })).data.report.reviewedAt).toBeTruthy();
  });
  it("FR-WAR-02: a report is checked once, and a checked report leaves the list of what waits for the check", async () => {
    const again = await review(warden, toCheck, { decision: "checked" });
    expect(again.status).toBe(403);
    expect(again.data.error).toBe("This report is already checked.");
    expect((await history(warden, toCheck)).filter((e) => e.type === "reviewed")).toHaveLength(1);
    expect((await listed(warden, "unchecked=1")).some((r) => r.id === toCheck)).toBe(false);
  });
  it("FR-WAR-02: a report that already has a technician is not the warden's to check or to reject", async () => {
    const check = await review(warden, assigned, { decision: "checked" });
    expect(check.status).toBe(403);
    expect(check.data.error).toContain("Only a new report can be checked");
    const reject = await review(warden, assigned, { decision: "not-a-fault", reason: NOT_A_FAULT });
    expect(reject.status).toBe(403);
    expect(reject.data.error).toContain("A warden can reject only a new report");
    expect(await row(assigned)).toMatchObject({ status: "assigned" });
  });
  it("FR-WAR-01: a report of another dormitory cannot be checked or rejected: for this warden it does not exist", async () => {
    expect((await review(warden, elsewhere, { decision: "checked" })).status).toBe(404);
    expect((await review(warden, elsewhere, { decision: "not-a-fault", reason: NOT_A_FAULT })).status).toBe(404);
    expect((await review(warden, "no-such-report", { decision: "checked" })).status).toBe(404);
    expect(await row(elsewhere)).toMatchObject({ status: "open" });
    expect((await row(elsewhere)).reviewedAt ?? null).toBeNull();
  });
});

describe("\"Not a fault\" by the warden", () => {
  it("FR-WAR-03: without a reason the report is not rejected", async () => {
    for (const body of [{ decision: "not-a-fault" }, { decision: "not-a-fault", reason: "no" }, { decision: "not-a-fault", reason: "a".repeat(301) }]) {
      expect((await review(warden, toReject, body)).status, JSON.stringify(body).slice(0, 40)).toBe(400);
    }
    expect(await row(toReject)).toMatchObject({ status: "open" });
  });
  it("FR-WAR-03: with a reason the report is closed as rejected, and the history names the warden's role", async () => {
    const res = await review(warden, toReject, { decision: "not-a-fault", reason: NOT_A_FAULT });
    expect(res.status).toBe(200);
    expect(res.data.report).toMatchObject({ status: "closed", closeKind: "rejected", closeReason: NOT_A_FAULT });
    expect(await row(toReject)).toMatchObject({ status: "closed", closeKind: "rejected", closeReason: NOT_A_FAULT });
    const entry = (await history(student1, toReject)).find((e) => e.type === "rejected")!;
    expect(entry).toMatchObject({ from: "open", to: "closed", note: NOT_A_FAULT, actorRole: "warden" });
  });
  it("FR-WAR-03: the student is told and reads the reason on the report, not in the message", async () => {
    const notes = (await about(student1)).filter((n) => n.type === "fault-rejected");
    expect(notes).toHaveLength(1);
    expect(notes[0].body).not.toContain("PRIVATE-REASON");
    expect((await call(`/api/reports/${toReject}`, { cookie: student1 })).data.report).toMatchObject({ closeKind: "rejected", closeReason: NOT_A_FAULT });
  });
});

describe("what a warden cannot do", () => {
  it("FR-WAR-04: the warden assigns nobody and changes no status, urgency, note or visit time, also in their own dormitory", async () => {
    const before = await row(toCheck);
    for (const body of [
      { action: "assign", technicianId: "test-tech1" }, { action: "status", status: "closed", reason: "Closed by a warden." }, { action: "priority", priority: "critical", reason: "A warden says so." },
      { action: "note", note: "A note by a warden." }, { action: "visit-time", date: "2099-01-01", time: "10:00" }, { action: "reject", reason: NOT_A_FAULT },
    ]) {
      const res = await patch(warden, toCheck, body);
      expect(res.status, body.action).toBe(403);
      expect(res.data.error, body.action).toBe("You do not have permission to do this.");
    }
    const after = await row(toCheck);
    for (const field of ["status", "assignedToId", "priority", "resolutionNote", "visitAt", "closeKind", "updatedAt"]) expect(after[field] ?? null, field).toEqual(before[field] ?? null);
    expect((await call("/api/reports", { method: "POST", cookie: warden, body: { title: "A report by a warden", category: "other", urgency: "normal", description: "A warden cannot send a report." } })).status).toBe(403);
  });
  it("FR-WAR-04: the administrator assigns a report the warden has checked, and one the warden has not looked at", async () => {
    expect((await patch(admin, toCheck, { action: "assign", technicianId: "test-tech1" })).status).toBe(200);
    expect(await row(toCheck)).toMatchObject({ status: "assigned", assignedToId: "test-tech1" });
    // The mark stays on the report as a fact.
    expect((await row(toCheck)).reviewedAt).toBeTruthy();
    expect(await row(assigned)).toMatchObject({ status: "assigned" });
    expect((await row(assigned)).reviewedAt ?? null).toBeNull();
  });
});

describe("messages", () => {
  it("FR-WAR-05: the warden reads and writes the messages of a report of their dormitory; the student reads no name", async () => {
    const empty = await call(`/api/reports/${assigned}/messages`, { cookie: warden });
    expect(empty.status).toBe(200);
    expect(empty.data.messages).toEqual([]);
    const sent = await call(`/api/reports/${assigned}/messages`, { method: "POST", cookie: warden, body: { text: `I looked at the switch today. (${WORD})` } });
    expect(sent.status).toBe(201);
    expect(sent.data.message).toMatchObject({ side: "office", writer: "warden", mine: true });
    const seen = await call(`/api/reports/${assigned}/messages`, { cookie: student1 });
    // FR-REP-26: the student reads that the warden wrote, and no name.
    expect(seen.data.messages[0]).toMatchObject({ side: "office", writer: "warden", mine: false, author: null });
    expect(JSON.stringify(seen.data)).not.toMatch(/test-warden|Test Warden/);
    expect((await about(student1)).some((n) => n.type === "fault-message" && n.title === "The dormitory office wrote to you")).toBe(true);
  });
  it("FR-WAR-05: when the student writes, the warden of that dormitory is told, with a link to the warden's page and without the text", async () => {
    const sent = await call(`/api/reports/${assigned}/messages`, { method: "POST", cookie: student1, body: { text: `Thank you, PRIVATE-TEXT. (${WORD})` } });
    expect(sent.status).toBe(201);
    const notes = (await about(warden)).filter((n) => n.type === "fault-message");
    expect(notes).toHaveLength(1);
    expect(notes[0]).toMatchObject({ title: "A student wrote about a report", link: "/warden/reports" });
    expect(notes[0].body).not.toContain("PRIVATE-TEXT");
    // The administrator is told too, as before.
    expect((await about(admin)).some((n) => n.type === "fault-message")).toBe(true);
  });
  it("FR-WAR-05: a message of a student in another dormitory is not announced to this warden", async () => {
    expect((await call(`/api/reports/${elsewhere}/messages`, { method: "POST", cookie: student2, body: { text: `A question from Dormitory B. (${WORD})` } })).status).toBe(201);
    expect((await about(warden)).filter((n) => n.type === "fault-message")).toHaveLength(1);
  });
});
