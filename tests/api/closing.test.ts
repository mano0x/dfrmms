/**
 * Phase 4 of the upgrade, Step D: rejecting a report, closing with a
 * reason, and who closed it, tested against the running application
 * (Appwrite backend). Run with:  npm run test:api -- tests/api/closing.test.ts
 *
 * Four reports of a test resident are used and removed afterwards, with
 * their history. Every title carries a word made for this run.
 * Requirements FR-REP-21 to FR-REP-24 (docs/closing.md).
 */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { RUN_STARTED, call, persistently, removeReport, removeTestEvents, signIn, tablesDB } from "./helpers";

const DB = "dfrmms";
const WORD = `Closing${Date.now().toString(36)}`;
const REASON = "PRIVATE-REASON: this is reported twice, see the other report.";
const NOT_A_FAULT = "PRIVATE-REASON: the radiator works, its valve was closed.";
let student1 = "", student2 = "", tech1 = "", admin = "", warden = "";
let toClose = "", toReject = "", started = "", confirmed = "";
const created: string[] = [];

type Note = { type: string; title: string; body: string | null };
type Entry = { type: string; from: string | null; to: string | null; note: string | null; actorRole: string | null };
const patch = (cookie: string | undefined, reportId: string, body: Record<string, unknown>, origin?: string) => call(`/api/reports/${reportId}`, { method: "PATCH", cookie, body, origin });
const get = async (cookie: string, reportId: string) => (await call(`/api/reports/${reportId}`, { cookie })).data.report as Record<string, unknown>;
const row = (reportId: string) => tablesDB.getRow({ databaseId: DB, tableId: "fault_reports", rowId: reportId });
const history = async (cookie: string, reportId: string) => (await call(`/api/reports/${reportId}/history`, { cookie })).data.history as Entry[];
const about = async (cookie: string) => ((await call("/api/notifications", { cookie })).data.notifications as Note[]).filter((n) => n.body?.includes(WORD));
const submit = async (title: string) => {
  const res = await call("/api/reports", { method: "POST", cookie: student1, body: { title: `${WORD} ${title}`, category: "other", urgency: "normal", description: "Something in the room does not work as it should.", entryAllowed: true } });
  expect(res.status).toBe(201);
  created.push(res.data.report.id);
  return res.data.report.id as string;
};
const recent = (iso: unknown) => Date.now() - new Date(String(iso)).getTime() < 5 * 60_000;

beforeAll(async () => {
  [student1, student2, tech1, admin, warden] = await Promise.all([
    signIn("student1", "student"), signIn("student2", "student"), signIn("tech1", "technician"), signIn("admin", "admin"), signIn("warden", "warden"),
  ]);
  toClose = await submit("reported twice");
  toReject = await submit("radiator is cold");
  started = await submit("door handle is loose");
  confirmed = await submit("lamp flickers");
  // Two reports go through the visit: one stays "in progress", one is repaired and waits for the student's answer.
  for (const reportId of [started, confirmed]) {
    expect((await patch(admin, reportId, { action: "assign", technicianId: "test-tech1" })).status).toBe(200);
    expect((await patch(tech1, reportId, { action: "start", mode: "absence" })).status).toBe(200);
  }
  expect((await patch(tech1, confirmed, { action: "status", status: "resolved" })).status).toBe(200);
});
afterAll(async () => {
  await persistently(async () => {
    for (const reportId of created) await removeReport(reportId);
  });
  await persistently(() => removeTestEvents(RUN_STARTED));
});

describe("closing with a reason", () => {
  it("FR-REP-22: an administrator who closes without a reason, or with one that is too short or too long, is refused", async () => {
    for (const body of [{}, { reason: "" }, { reason: "   " }, { reason: "no" }, { reason: "a".repeat(301) }, { reason: 5 }]) {
      const res = await patch(admin, toClose, { action: "status", status: "closed", ...body });
      expect(res.status, JSON.stringify(body).slice(0, 30)).toBe(400);
    }
    expect((await row(toClose)).status).toBe("open");
    expect((await history(admin, toClose)).filter((e) => e.type === "status")).toHaveLength(0);
  });
  it("FR-REP-22: a student and a technician still cannot close a report, with or without a reason", async () => {
    expect((await patch(student1, toClose, { action: "status", status: "closed", reason: REASON })).status).toBe(403);
    expect((await patch(tech1, started, { action: "status", status: "closed", reason: REASON })).status).toBe(403);
    expect((await patch(student2, toClose, { action: "status", status: "closed", reason: REASON })).status).toBe(404);
    expect((await row(toClose)).status).toBe("open");
  });
  it("FR-REP-22: with a reason the report is closed, and the reason is kept on the report and in the history", async () => {
    const res = await patch(admin, toClose, { action: "status", status: "closed", reason: `  ${REASON}  `, closeKind: "student", closedAt: "2020-01-01T00:00:00.000Z" });
    expect(res.status).toBe(200);
    expect(res.data.report).toMatchObject({ status: "closed", closeKind: "admin", closeReason: REASON });
    const stored = await row(toClose);
    expect(stored).toMatchObject({ status: "closed", closeKind: "admin", closeReason: REASON });
    expect(recent(stored.closedAt)).toBe(true);
    const entry = (await history(admin, toClose)).find((e) => e.type === "status")!;
    expect(entry).toMatchObject({ from: "open", to: "closed", note: REASON, actorRole: "admin" });
  });
  it("FR-REP-23: the student reads who closed the report and why; the notification does not carry the reason", async () => {
    expect(await get(student1, toClose)).toMatchObject({ status: "closed", closeKind: "admin", closeReason: REASON });
    const notes = await about(student1);
    expect(notes.some((n) => n.title === "Your report was closed")).toBe(true);
    expect(JSON.stringify(notes)).not.toContain("PRIVATE-REASON");
  });
  it("FR-REP-23: opening the report again clears how it ended; the history keeps the reason", async () => {
    const res = await patch(admin, toClose, { action: "status", status: "open" });
    expect(res.status).toBe(200);
    expect(res.data.report).toMatchObject({ status: "open", closeKind: null, closeReason: null, closedAt: null });
    const stored = await row(toClose);
    expect(stored.closeKind ?? null).toBeNull();
    expect(stored.closeReason ?? null).toBeNull();
    expect(stored.closedAt ?? null).toBeNull();
    expect((await history(admin, toClose)).some((e) => e.type === "status" && e.note === REASON)).toBe(true);
  });
  it("FR-REP-22: a technician marks work as repaired without a reason, as before", async () => {
    const res = await patch(tech1, started, { action: "status", status: "resolved" });
    expect(res.status).toBe(200);
    expect(res.data.report).toMatchObject({ status: "resolved", closeKind: null });
    // Back to "assigned" for the next tests: the repair did not hold.
    expect((await patch(tech1, started, { action: "status", status: "assigned" })).status).toBe(200);
    expect((await patch(tech1, started, { action: "start", mode: "absence" })).status).toBe(200);
  });
});

describe("rejecting a report", () => {
  it("FR-REP-21: only an administrator rejects: everybody else is refused, and nothing changes", async () => {
    expect((await patch(undefined, toReject, { action: "reject", reason: NOT_A_FAULT })).status).toBe(401);
    expect((await patch(admin, toReject, { action: "reject", reason: NOT_A_FAULT }, "https://example.org")).status).toBe(403);
    const byStudent = await patch(student1, toReject, { action: "reject", reason: NOT_A_FAULT });
    expect(byStudent.status).toBe(403);
    expect(byStudent.data.error).toBe("Only an administrator can reject a report.");
    // Changed on purpose in Phase 5, Step B: the report is not assigned to this technician, so for them it does not exist (403 before).
    expect((await patch(tech1, toReject, { action: "reject", reason: NOT_A_FAULT })).status).toBe(404);
    expect((await patch(warden, toReject, { action: "reject", reason: NOT_A_FAULT })).status).toBe(403);
    expect((await patch(student2, toReject, { action: "reject", reason: NOT_A_FAULT })).status).toBe(404);
    expect((await row(toReject)).status).toBe("open");
  });
  it("FR-REP-21: a rejection without a reason is refused", async () => {
    for (const body of [{}, { reason: "" }, { reason: "no" }, { reason: "a".repeat(301) }]) expect((await patch(admin, toReject, { action: "reject", ...body })).status, JSON.stringify(body).slice(0, 30)).toBe(400);
    expect((await row(toReject)).status).toBe("open");
  });
  it("FR-REP-21: a report on which work has started cannot be rejected", async () => {
    expect((await row(started)).status).toBe("in-progress");
    const res = await patch(admin, started, { action: "reject", reason: NOT_A_FAULT });
    expect(res.status).toBe(403);
    expect(res.data.error).toContain("only before work on it has started");
    expect((await row(started)).status).toBe("in-progress");
  });
  it("FR-REP-21: the administrator rejects with a reason; the report is closed as rejected and the history keeps the reason", async () => {
    const res = await patch(admin, toReject, { action: "reject", reason: NOT_A_FAULT });
    expect(res.status).toBe(200);
    expect(res.data.report).toMatchObject({ status: "closed", closeKind: "rejected", closeReason: NOT_A_FAULT });
    const stored = await row(toReject);
    expect(stored).toMatchObject({ status: "closed", closeKind: "rejected", closeReason: NOT_A_FAULT });
    expect(recent(stored.closedAt)).toBe(true);
    const entry = (await history(student1, toReject)).find((e) => e.type === "rejected")!;
    expect(entry).toMatchObject({ from: "open", to: "closed", note: NOT_A_FAULT, actorRole: "admin" });
    // Rejecting twice is not possible: the report is closed.
    expect((await patch(admin, toReject, { action: "reject", reason: NOT_A_FAULT })).status).toBe(403);
  });
  it("FR-REP-21: the student is told that the report was rejected and reads the reason on the report, not in the message", async () => {
    const notes = (await about(student1)).filter((n) => n.type === "fault-rejected");
    expect(notes).toHaveLength(1);
    expect(notes[0].title).toBe("Your report was rejected");
    expect(notes[0].body).toContain(`${WORD} radiator is cold`);
    expect(notes[0].body).not.toContain("PRIVATE-REASON");
    expect(await get(student1, toReject)).toMatchObject({ status: "closed", closeKind: "rejected", closeReason: NOT_A_FAULT });
  });
  it("FR-REP-24: a rejected report is a closed report: it counts as closed and takes no message and no visit time", async () => {
    const counts = (await call("/api/reports?only=summary", { cookie: student1 })).data.summary as Record<string, number>;
    expect(counts.closed).toBeGreaterThanOrEqual(1);
    expect(counts.open + counts.assigned + counts.inProgress + counts.resolved + counts.closed).toBe(counts.total);
    expect((await call(`/api/reports/${toReject}/messages`, { method: "POST", cookie: student1, body: { text: "But it is cold." } })).status).toBe(403);
    expect((await patch(admin, toReject, { action: "visit-time", date: "2099-01-01", time: "10:00" })).status).toBe(403);
    const listed = (await call("/api/reports?status=closed", { cookie: student1 })).data.reports as { id: string }[];
    expect(listed.some((r) => r.id === toReject)).toBe(true);
  });
});

describe("who closed a report", () => {
  it("FR-REP-23: a report the student confirms is stored as closed by the student", async () => {
    const res = await patch(student1, confirmed, { action: "confirm", rating: 5, closeKind: "admin", closeReason: "made up" });
    expect(res.status).toBe(200);
    expect(res.data.report).toMatchObject({ status: "closed", closeKind: "student", closeReason: null });
    const stored = await row(confirmed);
    expect(stored).toMatchObject({ status: "closed", closeKind: "student" });
    expect(stored.closeReason ?? null).toBeNull();
    expect(recent(stored.closedAt)).toBe(true);
  });
  it("FR-REP-23: how a report ended cannot be written from a request: only the server sets it", async () => {
    // A change that is not a closing carries no kind, whatever the body says.
    const res = await patch(admin, started, { action: "priority", priority: "high", reason: "Checked on site.", closeKind: "rejected", closeReason: "made up", closedAt: "2020-01-01T00:00:00.000Z" });
    expect(res.status).toBe(200);
    const stored = await row(started);
    expect(stored.closeKind ?? null).toBeNull();
    expect(stored.closeReason ?? null).toBeNull();
    expect(stored.closedAt ?? null).toBeNull();
    expect(stored.status).toBe("in-progress");
  });
});
