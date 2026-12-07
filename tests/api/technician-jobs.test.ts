/**
 * Phase 5 of the upgrade, Step B, first part: the technician's own jobs,
 * tested against the running application (Appwrite backend). Run with:
 *   npm run test:api -- tests/api/technician-jobs.test.ts
 *
 * Three reports of test resident student1 are used and removed afterwards,
 * with their history and messages: one assigned to the test technician
 * tech1, one assigned to tech2, one assigned to nobody. Every title and
 * message carries a word made for this run. The "best time for a visit" on
 * student1's test profile is set for the run and put back afterwards.
 * Requirements FR-TEC-01 to FR-TEC-06 (docs/technician-jobs.md).
 */
import { Query } from "node-appwrite";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { clockParts, clockToUtc } from "../../lib/visit-time";
import { RUN_STARTED, call, persistently, removeReport, removeTestEvents, signIn, tablesDB } from "./helpers";

const DB = "dfrmms";
const WORD = `Jobs${Date.now().toString(36)}`;
const BEST_TIME = `Weekdays after 16:00 (${WORD})`;
const QUESTION = `Can you come after four? (${WORD}, private wording)`;
const ANSWER = `Yes, I come at 16:30. (${WORD}, private wording)`;
const REFUSED_PLAN = "Only the dormitory office or the technician of this report can set a visit time.";
let student1 = "", tech1 = "", tech2 = "", admin = "";
let own = "", other = "", free = "";
let bestBefore: string | null = null;
const created: string[] = [];

type Shown = Record<string, unknown> & { id: string };
type Note = { type: string; title: string; body: string | null; link: string | null };
type Entry = { type: string; from: string | null; to: string | null; note: string | null; actorRole: string | null };
type Message = { id: string; text: string; at: string; side: string; writer: string; mine: boolean; author: string | null };
type Mine = { total: number; open: number; assigned: number; inProgress: number; resolved: number; overdue: number };
const patch = (cookie: string | undefined, reportId: string, body: Record<string, unknown>, origin?: string) => call(`/api/reports/${reportId}`, { method: "PATCH", cookie, body, origin });
const one = (cookie: string | undefined, reportId: string) => call(`/api/reports/${reportId}`, { cookie });
const listed = async (cookie: string, query = "") => ((await call(`/api/reports${query ? `?${query}` : ""}`, { cookie })).data?.reports ?? []) as Shown[];
const summary = async (cookie: string) => (await call("/api/reports?only=summary", { cookie })).data.summary as { total: number; closed: number; mine: Mine | null };
const row = (reportId: string) => tablesDB.getRow({ databaseId: DB, tableId: "fault_reports", rowId: reportId });
const history = async (cookie: string, reportId: string) => (await call(`/api/reports/${reportId}/history`, { cookie })).data.history as Entry[];
const thread = (cookie: string | undefined, reportId: string) => call(`/api/reports/${reportId}/messages`, { cookie });
const write = (cookie: string | undefined, reportId: string, body: unknown, origin?: string) => call(`/api/reports/${reportId}/messages`, { method: "POST", cookie, body, origin });
const stored = async (reportId: string) => (await tablesDB.listRows({ databaseId: DB, tableId: "report_messages", queries: [Query.equal("reportId", reportId), Query.orderAsc("createdAt"), Query.limit(100)] })).rows;
const about = async (cookie: string) => ((await call("/api/notifications", { cookie })).data.notifications as Note[]).filter((n) => n.body?.includes(WORD));
const countRows = async (queries: string[]) => (await tablesDB.listRows({ databaseId: DB, tableId: "fault_reports", queries: [...queries, Query.limit(1)] })).total;
const submit = async (title: string) => {
  const res = await call("/api/reports", { method: "POST", cookie: student1, body: { title: `${WORD} ${title}`, category: "plumbing", urgency: "normal", description: "The tap in the room has dripped since this morning.", entryAllowed: true } });
  expect(res.status).toBe(201);
  created.push(res.data.report.id);
  return res.data.report.id as string;
};
/** A day this many days from today, as the dormitory's clock shows it. */
const dayFromNow = (days: number) => clockParts(new Date(Date.now() + days * 24 * 60 * 60 * 1000)).date;
const day = dayFromNow(2);
const utc = (time: string) => clockToUtc(day, time)!.toISOString();

beforeAll(async () => {
  [student1, tech1, tech2, admin] = await Promise.all([signIn("student1", "student"), signIn("tech1", "technician"), signIn("tech2", "technician"), signIn("admin", "admin")]);
  // The best time for a visit on the test resident's own profile: remembered, set for this run, put back afterwards.
  bestBefore = ((await tablesDB.getRow({ databaseId: DB, tableId: "users", rowId: "test-student1" })).bestVisitTime as string | null) ?? null;
  await tablesDB.updateRow({ databaseId: DB, tableId: "users", rowId: "test-student1", data: { bestVisitTime: BEST_TIME } });
  own = await submit("tap drips");
  other = await submit("shower leaks");
  free = await submit("sink is blocked");
  expect((await patch(admin, own, { action: "assign", technicianId: "test-tech1" })).status).toBe(200);
  expect((await patch(admin, other, { action: "assign", technicianId: "test-tech2" })).status).toBe(200);
});
afterAll(async () => {
  await persistently(() => tablesDB.updateRow({ databaseId: DB, tableId: "users", rowId: "test-student1", data: { bestVisitTime: bestBefore } as Record<string, unknown> }));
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

describe("which reports a technician sees", () => {
  it("FR-TEC-01: a technician's list holds the reports assigned to them and no other, whatever is asked for", async () => {
    for (const query of ["", "active=1", "active=1&sort=urgent", `q=${WORD}`, "limit=50", "status=assigned", "assigned=none", "dormitory=Dormitory%20A"]) {
      const reports = await listed(tech1, query);
      const ids = reports.map((r) => r.id);
      expect(ids, query).not.toContain(other);
      expect(ids, query).not.toContain(free);
      for (const r of reports) expect(r.assignedToId, `${query} ${r.id}`).toBe("test-tech1");
    }
    expect((await listed(tech1, `q=${WORD}`)).map((r) => r.id)).toEqual([own]);
    expect((await listed(tech2, `q=${WORD}`)).map((r) => r.id)).toEqual([other]);
    // The administrator still sees all three.
    expect((await listed(admin, `q=${WORD}`)).map((r) => r.id).sort()).toEqual([own, other, free].sort());
  });
  it("FR-TEC-01: a report of another technician, or of nobody, does not exist for a technician: the report, its history, its messages, the number who joined", async () => {
    for (const id of [other, free]) {
      expect((await one(tech1, id)).status, id).toBe(404);
      expect((await call(`/api/reports/${id}/history`, { cookie: tech1 })).status, id).toBe(404);
      expect((await thread(tech1, id)).status, id).toBe(404);
      expect((await write(tech1, id, { text: QUESTION })).status, id).toBe(404);
      expect((await call(`/api/reports/${id}/me-too`, { cookie: tech1 })).status, id).toBe(404);
    }
    // Their own job answers.
    expect((await one(tech1, own)).status).toBe(200);
    expect((await call(`/api/reports/${own}/history`, { cookie: tech1 })).status).toBe(200);
    expect((await thread(tech1, own)).status).toBe(200);
    expect((await call(`/api/reports/${own}/me-too`, { cookie: tech1 })).data).toEqual({ joinedCount: 0 });
    // Without signing in nothing answers.
    expect((await one(undefined, own)).status).toBe(401);
  });
  it("FR-TEC-01: no change reaches a report that is not the technician's, and the report stays as it was", async () => {
    const before = await row(other);
    for (const body of [
      { action: "status", status: "resolved" }, { action: "note", note: "Not my job." }, { action: "visit-time", date: day, time: "10:00" }, { action: "visit-time", clear: true },
      { action: "start", mode: "absence" }, { action: "no-access" }, { action: "verify-visit", code: "123456" }, { action: "assign", technicianId: "test-tech1" },
    ]) {
      expect((await patch(tech1, other, body)).status, JSON.stringify(body)).toBe(404);
      expect((await patch(tech1, free, body)).status, JSON.stringify(body)).toBe(404);
    }
    const after = await row(other);
    expect(after.$updatedAt).toBe(before.$updatedAt);
    expect(after).toMatchObject({ status: "assigned", assignedToId: "test-tech2" });
    expect(after.visitAt ?? null).toBeNull();
    expect(after.resolutionNote ?? null).toBeNull();
    expect((await row(free)).status).toBe("open");
    expect(await history(admin, other)).toHaveLength((await history(tech2, other)).length);
    expect((await history(admin, other)).map((e) => e.type)).toEqual(["created", "assignment", "status"]);
  });
});

describe("the counts and what a job shows", () => {
  it("FR-TEC-02: the counts are of the technician's own jobs, and agree with the database", async () => {
    // The same reports as the server counts: by account ID, or by name where no ID was stored (reports from before IDs).
    const mine = [Query.or([Query.equal("assignedToId", "test-tech1"), Query.and([Query.isNull("assignedToId"), Query.equal("assignedTo", "Test Technician One")])])];
    const expected: Mine = {
      total: await countRows(mine),
      open: await countRows([...mine, Query.equal("status", "open")]),
      assigned: await countRows([...mine, Query.equal("status", "assigned")]),
      inProgress: await countRows([...mine, Query.equal("status", "in-progress")]),
      resolved: await countRows([...mine, Query.equal("status", "resolved")]),
      overdue: (await summary(tech1)).mine!.overdue, // depends on the clock; compared below only for its bounds
    };
    const counts = await summary(tech1);
    expect(counts.mine).toEqual(expected);
    expect(expected.assigned).toBeGreaterThanOrEqual(1);
    expect(expected.overdue).toBeLessThanOrEqual(expected.open + expected.assigned + expected.inProgress);
    // The general counts a technician gets are also of their own jobs only: they say nothing about the reports of others.
    expect(counts.total).toBe(expected.total);
    expect(counts.total).toBeLessThan((await summary(admin)).total);
    // A resident and an administrator get no such group.
    expect((await summary(student1)).mine).toBeNull();
    expect((await summary(admin)).mine).toBeNull();
  });
  it("FR-TEC-03: the technician of the job gets the student's name, place and best time for a visit, and not the student's account ID", async () => {
    const res = await one(tech1, own);
    expect(res.status).toBe(200);
    expect(res.data.report).toMatchObject({
      id: own, studentName: "Test Student One", studentId: "", assignedToId: "test-tech1", status: "assigned", entryAllowed: true, bestVisitTime: BEST_TIME, locationType: "room",
    });
    expect(String(res.data.report.dormitory)).toBeTruthy();
    expect(String(res.data.report.roomNumber)).toBeTruthy();
    const inList = (await listed(tech1, `q=${WORD}`))[0];
    expect(inList).toMatchObject({ id: own, studentId: "", bestVisitTime: BEST_TIME });
    for (const answer of [res.data, inList, await history(tech1, own)]) expect(JSON.stringify(answer)).not.toContain("test-student1");
  });
  it("FR-TEC-03: nobody else is sent the best time with a report: not the administrator, not the student, not another technician", async () => {
    expect((await one(admin, own)).data.report.bestVisitTime).toBeNull();
    expect((await one(student1, own)).data.report.bestVisitTime).toBeNull();
    expect((await listed(admin, `q=${WORD}`)).every((r) => r.bestVisitTime === null)).toBe(true);
    expect((await listed(student1, `q=${WORD}`)).every((r) => r.bestVisitTime === null)).toBe(true);
    // Another technician does not see this job at all. For their own job, of the same student, they get the time.
    expect((await one(tech2, own)).status).toBe(404);
    expect((await one(tech2, other)).data.report.bestVisitTime).toBe(BEST_TIME);
    // The administrator, unlike the technician, is sent the student's account ID.
    expect((await one(admin, own)).data.report.studentId).toBe("test-student1");
  });
});

describe("the visit time of a technician's own job", () => {
  const visitLines = async () => (await history(admin, own)).filter((e) => e.type === "visit-planned");

  it("FR-TEC-05: a request without a session or from another site is refused, and a wrong time is not taken", async () => {
    expect((await patch(undefined, own, { action: "visit-time", date: day, time: "14:30" })).status).toBe(401);
    expect((await patch(tech1, own, { action: "visit-time", date: day, time: "14:30" }, "https://example.org")).status).toBe(403);
    for (const body of [{ date: dayFromNow(-1), time: "10:00" }, { date: "tomorrow", time: "10:00" }, { date: day, time: "25:00" }, { date: day }, {}]) {
      expect((await patch(tech1, own, { action: "visit-time", ...body })).status, JSON.stringify(body)).toBe(400);
    }
    expect((await row(own)).visitAt ?? null).toBeNull();
  });
  it("FR-TEC-05: the technician sets the time of their own job; it is stored in UTC, kept in the history under their role, and fields they must not set are ignored", async () => {
    const res = await patch(tech1, own, { action: "visit-time", date: day, time: "14:30", status: "resolved", assignedToId: "test-tech2", visitAt: "2000-01-01T00:00:00.000Z" });
    expect(res.status).toBe(200);
    expect(res.data.report).toMatchObject({ visitAt: utc("14:30"), status: "assigned", assignedToId: "test-tech1", studentId: "" });
    expect(await row(own)).toMatchObject({ status: "assigned", assignedToId: "test-tech1" });
    expect(new Date((await row(own)).visitAt).toISOString()).toBe(utc("14:30"));
    const lines = await visitLines();
    expect(lines).toHaveLength(1);
    expect(lines[0]).toMatchObject({ from: null, actorRole: "technician" });
  });
  it("FR-TEC-05: the student is told and the technician who planned is not", async () => {
    const forStudent = (await about(student1)).filter((n) => n.type === "fault-visit-time");
    expect(forStudent).toHaveLength(1);
    expect(forStudent[0]).toMatchObject({ title: "A visit time was set for your report", link: "/student" });
    expect((await about(tech1)).filter((n) => n.type === "fault-visit-time")).toHaveLength(0);
    expect((await about(tech2)).filter((n) => n.type === "fault-visit-time")).toHaveLength(0);
  });
  it("FR-TEC-05: the technician moves the time and removes it; the same time again changes nothing", async () => {
    expect((await patch(tech1, own, { action: "visit-time", date: day, time: "14:30" })).status).toBe(200);
    expect(await visitLines()).toHaveLength(1);
    const moved = await patch(tech1, own, { action: "visit-time", date: day, time: "09:00" });
    expect(moved.status).toBe(200);
    expect(moved.data.report.visitAt).toBe(utc("09:00"));
    const removed = await patch(tech1, own, { action: "visit-time", clear: true });
    expect(removed.status).toBe(200);
    expect(removed.data.report.visitAt).toBeNull();
    expect((await patch(tech1, own, { action: "visit-time", clear: true })).status).toBe(200);
    const lines = await visitLines();
    expect(lines).toHaveLength(3);
    expect(lines.every((e) => e.actorRole === "technician")).toBe(true);
    expect(lines[2].to).toBeNull();
  });
  it("FR-TEC-05: the student is still refused, in the sentence that names who can plan", async () => {
    const res = await patch(student1, own, { action: "visit-time", date: day, time: "14:30" });
    expect(res.status).toBe(403);
    expect(res.data.error).toBe(REFUSED_PLAN);
    expect((await row(own)).visitAt ?? null).toBeNull();
  });
});

describe("the messages of a technician's own job", () => {
  it("FR-TEC-06: when the student writes, the technician of the job is told, without the text; another technician is not", async () => {
    expect((await write(student1, own, { text: QUESTION })).status).toBe(201);
    const notes = (await about(tech1)).filter((n) => n.type === "fault-message");
    expect(notes).toHaveLength(1);
    expect(notes[0]).toMatchObject({ title: "A student wrote about a report assigned to you", link: "/technician" });
    expect(notes[0].body).toContain(`${WORD} tap drips`);
    expect(notes[0].body).not.toContain("private wording");
    expect((await about(tech2)).filter((n) => n.type === "fault-message")).toHaveLength(0);
  });
  it("FR-TEC-06: the technician reads the messages of their job, with the student's name and no account ID, and sees that an answer is waited for", async () => {
    const seen = await thread(tech1, own);
    expect(seen.status).toBe(200);
    const messages = seen.data.messages as Message[];
    expect(messages).toHaveLength(1);
    expect(messages[0]).toMatchObject({ text: QUESTION, side: "student", writer: "student", mine: false, author: "Test Student One" });
    expect(JSON.stringify(seen.data)).not.toMatch(/test-student1|test-tech1/);
    expect((await one(tech1, own)).data.report.lastMessageFrom).toBe("student");
  });
  it("FR-TEC-06: the technician answers; who wrote comes from the session, not from the request", async () => {
    expect((await write(tech1, own, { text: ANSWER }, "https://example.org")).status).toBe(403);
    for (const body of [{ text: "" }, { text: "   " }, { text: 5 }, {}]) expect((await write(tech1, own, body)).status, JSON.stringify(body)).toBe(400);
    const res = await write(tech1, own, { text: `  ${ANSWER}  `, authorId: "test-admin", authorRole: "admin", reportOwnerId: "test-admin" });
    expect(res.status).toBe(201);
    expect(res.data.message).toMatchObject({ text: ANSWER, side: "office", writer: "technician", mine: true });
    const rows = await stored(own);
    expect(rows).toHaveLength(2);
    expect(rows[1]).toMatchObject({ reportId: own, reportOwnerId: "test-student1", authorId: "test-tech1", authorRole: "technician", text: ANSWER });
    expect((await one(tech1, own)).data.report.lastMessageFrom).toBe("office");
  });
  it("FR-TEC-06: the student is told \"The technician wrote to you\", without the text, and reads the technician's name on the message", async () => {
    const notes = (await about(student1)).filter((n) => n.type === "fault-message");
    expect(notes).toHaveLength(1);
    expect(notes[0]).toMatchObject({ title: "The technician wrote to you", link: "/student" });
    expect(notes[0].body).not.toContain("private wording");
    // The technician is not told about their own message.
    expect((await about(tech1)).filter((n) => n.type === "fault-message")).toHaveLength(1);
    const seen = await thread(student1, own);
    const messages = seen.data.messages as Message[];
    expect(messages.map((m) => m.text)).toEqual([QUESTION, ANSWER]);
    // FR-REP-26: the student reads that a technician wrote, with the technician's name.
    expect(messages[1]).toMatchObject({ side: "office", writer: "technician", mine: false, author: "Test Technician One" });
    expect(messages[0]).toMatchObject({ side: "student", writer: "student", mine: true, author: null });
    expect(JSON.stringify(seen.data)).not.toMatch(/test-tech1|test-student1/);
  });
  it("FR-TEC-06: an administrator's message still carries no name for the student", async () => {
    expect((await write(admin, own, { text: `The office agrees. (${WORD})` })).status).toBe(201);
    const messages = (await thread(student1, own)).data.messages as Message[];
    expect(messages).toHaveLength(3);
    expect(messages[2]).toMatchObject({ side: "office", writer: "office", mine: false, author: null });
    // The technician, as staff, reads who of the office wrote.
    const forTechnician = (await thread(tech1, own)).data.messages as Message[];
    expect(forTechnician[2].author).toBeTruthy();
  });
});

describe("the work on a technician's own job", () => {
  it("FR-TEC-04: work does not start with a change of status, and the technician cannot close", async () => {
    for (const status of ["in-progress", "resolved", "closed"]) expect((await patch(tech1, own, { action: "status", status })).status, status).toBe(403);
    // A room is not started as a shared area: the student's code or a way the report allows is needed (D52).
    const plain = await patch(tech1, own, { action: "start", mode: "shared" });
    expect(plain.status).toBe(403);
    expect(plain.data.error).toMatch(/Ask the resident for the visit code/);
    expect((await row(own)).status).toBe("assigned");
  });
  it("FR-TEC-04: after a visit the technician writes what was done, marks the job as done, and can take it back for a new visit", async () => {
    // This report allows entry when the student is out, so the test can start without a visit code.
    expect((await patch(tech1, own, { action: "start", mode: "absence" })).status).toBe(200);
    expect((await row(own)).status).toBe("in-progress");
    expect((await patch(tech1, own, { action: "note", note: "ab" })).status).toBe(400);
    const note = await patch(tech1, own, { action: "note", note: `Replaced the washer. (${WORD})` });
    expect(note.status).toBe(200);
    expect(note.data.report.resolutionNote).toBe(`Replaced the washer. (${WORD})`);
    const done = await patch(tech1, own, { action: "status", status: "resolved" });
    expect(done.status).toBe(200);
    expect(done.data.report).toMatchObject({ status: "resolved", studentId: "", bestVisitTime: BEST_TIME });
    // A finished repair takes no visit time.
    expect((await patch(tech1, own, { action: "visit-time", date: day, time: "10:00" })).status).toBe(403);
    const back = await patch(tech1, own, { action: "status", status: "assigned" });
    expect(back.status).toBe(200);
    expect(back.data.report.status).toBe("assigned");
    const types = (await history(tech1, own)).map((e) => e.type);
    expect(types.slice(-4)).toEqual(["entered-in-absence", "note", "status", "status"]);
  });
  it("FR-TEC-01: when the job is given to another technician it is gone for the first one, at once", async () => {
    expect((await patch(admin, own, { action: "assign", technicianId: "test-tech2" })).status).toBe(200);
    expect((await one(tech1, own)).status).toBe(404);
    expect((await thread(tech1, own)).status).toBe(404);
    expect((await write(tech1, own, { text: ANSWER })).status).toBe(404);
    expect((await patch(tech1, own, { action: "note", note: "One more thing." })).status).toBe(404);
    expect((await listed(tech1, `q=${WORD}`)).map((r) => r.id)).toEqual([]);
    // The new technician has it, with the messages written before.
    expect((await listed(tech2, `q=${WORD}`)).map((r) => r.id).sort()).toEqual([own, other].sort());
    expect(((await thread(tech2, own)).data.messages as Message[]).length).toBe(3);
    expect(await stored(own)).toHaveLength(3);
  });
});
