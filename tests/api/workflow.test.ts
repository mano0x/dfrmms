/**
 * The whole life of one fault report, in one file: submission, assignment, the
 * verified visit, the repair and the resident's confirmation. At every step the
 * file also checks who is refused, so that the access rules of the workflow can
 * be read in one place. Written on 2026-12-18 at the supervisor's request
 * ("document the complete workflow from fault submission to repair
 * confirmation, including the relevant access-control checks").
 *
 * The single steps are tested in more detail in reports.test.ts, visits.test.ts
 * and confirmation.test.ts; this file adds no rule of its own.
 *
 * Run with:  npm run tp:test-api -- tests/api/workflow.test.ts  (the test project)
 * One report of a test resident is made and removed afterwards, with its visit
 * code. Reports of real people are not touched.
 */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { RUN_STARTED, call, persistently, removeReport, removeTestEvents, signIn, tablesDB } from "./helpers";

const DB = "dfrmms";
const WORD = `Flow${Date.now().toString(36)}`;
const OTHER_SITE = "https://evil.example";
let student1 = "", student2 = "", tech1 = "", tech2 = "", admin = "";
let id = "";
let code = "";

type Entry = { type: string; to: string | null; actorRole: string | null };
const report = { title: `${WORD} ceiling light flickers`, category: "electrical", urgency: "normal", description: "The ceiling light flickers and then goes out." };
const patch = (cookie: string | undefined, body: Record<string, unknown>, origin?: string) => call(`/api/reports/${id}`, { method: "PATCH", cookie, body, origin });
const read = (cookie: string | undefined) => call(`/api/reports/${id}`, { cookie });
const askCode = (cookie: string | undefined, origin?: string) => call(`/api/reports/${id}/visit-code`, { method: "POST", cookie, body: {}, origin });
const row = () => tablesDB.getRow({ databaseId: DB, tableId: "fault_reports", rowId: id });
/** Six digits that are certainly not the code. */
const wrong = (right: string) => String((Number(right) + 1) % 1_000_000).padStart(6, "0");

beforeAll(async () => {
  [student1, student2, tech1, tech2, admin] = await Promise.all([
    signIn("student1", "student"), signIn("student2", "student"), signIn("tech1", "technician"), signIn("tech2", "technician"), signIn("admin", "admin"),
  ]);
});
afterAll(async () => {
  await persistently(async () => {
    if (!id) return;
    await tablesDB.deleteRow({ databaseId: DB, tableId: "visit_codes", rowId: id }).catch(() => {});
    await removeReport(id);
  });
  await persistently(() => removeTestEvents(RUN_STARTED));
});

describe("1. the resident submits a fault", () => {
  it("SEC-04: without a session, from another site or as staff, nothing is created", async () => {
    expect((await call("/api/reports", { method: "POST", body: report })).status).toBe(401);
    expect((await call("/api/reports", { method: "POST", cookie: student1, body: report, origin: OTHER_SITE })).status).toBe(403);
    for (const cookie of [tech1, admin]) expect((await call("/api/reports", { method: "POST", cookie, body: report })).status).toBe(403);
  });
  it("FR-07: the report is created; who, where, status and technician come from the server, not from the request", async () => {
    const res = await call("/api/reports", {
      method: "POST", cookie: student1,
      body: { ...report, studentId: "test-student2", dormitory: "Fake", roomNumber: "999", status: "closed", assignedToId: "test-tech1" },
    });
    expect(res.status).toBe(201);
    id = res.data.report.id;
    expect(res.data.report).toMatchObject({ status: "open", studentId: "test-student1", dormitory: "Dormitory A", roomNumber: "204", assignedToId: null });
  });
  it("SEC-04: another resident and the technicians cannot see it; the administrator can", async () => {
    for (const cookie of [student2, tech1, tech2]) expect((await read(cookie)).status).toBe(404);
    expect((await read(admin)).status).toBe(200);
    expect((await read(student1)).status).toBe(200);
  });
});

describe("2. the administrator assigns a technician", () => {
  it("SEC-04: the resident and the technicians cannot assign", async () => {
    expect((await patch(student1, { action: "assign", technicianId: "test-tech1" })).status).toBe(403);
    expect((await patch(tech1, { action: "assign", technicianId: "test-tech1" })).status).toBe(404); // not assigned yet: no such report for this technician
  });
  it("FR-18: the administrator assigns the report; it is now assigned and work has not started", async () => {
    const res = await patch(admin, { action: "assign", technicianId: "test-tech1" });
    expect(res.status).toBe(200);
    expect(res.data.report).toMatchObject({ status: "assigned", assignedToId: "test-tech1" });
  });
  it("SEC-04: now the assigned technician can read it, and still no other technician", async () => {
    expect((await read(tech1)).status).toBe(200);
    expect((await read(tech2)).status).toBe(404);
  });
});

describe("3. the visit is verified at the door", () => {
  it("FR-V: nobody can simply declare that work has started, not even the administrator", async () => {
    expect((await patch(tech1, { action: "status", status: "in-progress" })).status).toBe(403);
    expect((await patch(admin, { action: "status", status: "in-progress" })).status).toBe(403);
    expect((await patch(tech1, { action: "status", status: "resolved" })).status).toBe(403);
  });
  it("SEC-04: only the resident who reported the fault can ask for a code", async () => {
    expect((await askCode(undefined)).status).toBe(401);
    expect((await askCode(student2)).status).toBe(404);
    for (const cookie of [tech1, admin]) expect((await askCode(cookie)).status).toBe(403);
    expect((await askCode(student1, OTHER_SITE)).status).toBe(403);
  });
  it("FR-V: the resident gets six digits", async () => {
    const res = await askCode(student1);
    expect(res.status).toBe(201);
    code = res.data.visitCode.code;
    expect(code).toMatch(/^\d{6}$/);
  });
  it("FR-V: the right code is refused to anybody but the assigned technician, and a wrong code starts nothing", async () => {
    expect((await patch(admin, { action: "verify-visit", code })).status).toBe(403);
    expect((await patch(student1, { action: "verify-visit", code })).status).toBe(403);
    expect((await patch(tech2, { action: "verify-visit", code })).status).toBe(404);
    expect((await patch(tech1, { action: "verify-visit", code: wrong(code) })).status).toBe(403);
    expect((await row()).status).toBe("assigned");
  });
  it("FR-V: the assigned technician types the right code and the work starts", async () => {
    const res = await patch(tech1, { action: "verify-visit", code });
    expect(res.status).toBe(200);
    expect(res.data.report).toMatchObject({ status: "in-progress", entryMode: "code" });
  });
});

describe("4. the technician finishes the repair", () => {
  it("SEC-04: the resident and another technician cannot mark it as repaired, and nobody can from another site", async () => {
    expect((await patch(student1, { action: "status", status: "resolved" })).status).toBe(403);
    expect((await patch(tech2, { action: "status", status: "resolved" })).status).toBe(404);
    expect((await patch(tech1, { action: "status", status: "resolved" }, OTHER_SITE)).status).toBe(403);
    expect((await row()).status).toBe("in-progress");
  });
  it("FR-14: the assigned technician marks it as resolved", async () => {
    const res = await patch(tech1, { action: "status", status: "resolved" });
    expect(res.status).toBe(200);
    expect(res.data.report.status).toBe("resolved");
  });
});

describe("5. the resident confirms the repair", () => {
  it("FR-11: the technician and the administrator cannot confirm for the resident; another resident cannot see it", async () => {
    for (const cookie of [tech1, admin]) expect((await patch(cookie, { action: "confirm", rating: 5 })).status).toBe(403);
    expect((await patch(student2, { action: "confirm", rating: 5 })).status).toBe(404);
    expect((await row()).status).toBe("resolved");
  });
  it("FR-11: the resident confirms with a rating and the report is closed", async () => {
    const res = await patch(student1, { action: "confirm", rating: 5 });
    expect(res.status).toBe(200);
    expect(res.data.report).toMatchObject({ status: "closed", rating: 5 });
  });
  it("FR-25: the history holds every step in order, each with the role that took it", async () => {
    const res = await call(`/api/reports/${id}/history`, { cookie: student1 });
    expect(res.status).toBe(200);
    // Each step: what happened, the state (for the assignment: the technician) afterwards, and the role that did it.
    const steps = (res.data.history as Entry[]).map((e) => [e.type, e.to, e.actorRole]);
    expect(steps).toEqual([
      ["created", "open", "student"],
      ["assignment", "Test Technician One", "admin"],
      ["status", "assigned", "admin"],
      ["visit-verified", "in-progress", "technician"],
      ["status", "resolved", "technician"],
      ["confirmed", "closed", "student"],
    ]);
    expect((await call(`/api/reports/${id}/history`, { cookie: student2 })).status).toBe(404);
    expect((await call(`/api/reports/${id}/history`, { cookie: tech2 })).status).toBe(404);
  });
  it("FR-11: a closed report cannot be answered again", async () => {
    expect((await patch(student1, { action: "confirm", rating: 1 })).status).toBe(403);
  });
});
