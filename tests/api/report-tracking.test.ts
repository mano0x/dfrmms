/**
 * Phase 4 of the upgrade, Step B: the messages about a report and the
 * planned time of the visit, tested against the running application
 * (Appwrite backend). Run with:  npm run test:api -- tests/api/report-tracking.test.ts
 *
 * Two reports of two test residents are used and removed afterwards, with
 * their history and their messages. Every message and title carries a word
 * made for this run, so the notifications it causes can be found and
 * removed, also the ones that went to a real administrator. Requirements
 * FR-REP-10 to FR-REP-16 (docs/report-tracking.md).
 */
import { Query } from "node-appwrite";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { clockParts, clockToUtc } from "../../lib/visit-time";
import { SETTINGS } from "../../lib/settings";
import { RUN_STARTED, call, persistently, removeReport, removeTestEvents, signIn, tablesDB } from "./helpers";

const DB = "dfrmms";
const WORD = `Track${Date.now().toString(36)}`;
const QUESTION = `When does the technician come? (${WORD}, private wording)`;
const ANSWER = `Tomorrow before noon. (${WORD}, private wording)`;
let student1 = "", student2 = "", tech1 = "", admin = "", warden = "";
let id = "", limitId = "";
const created: string[] = [];

type Message = { id: string; text: string; at: string; side: string; writer: string; mine: boolean; author: string | null };
type Thread = { messages: Message[]; closed: boolean; more: boolean };
type Note = { type: string; title: string; body: string | null };
type Entry = { type: string; from: string | null; to: string | null; note: string | null; actorRole: string | null };
const patch = (cookie: string | undefined, reportId: string, body: Record<string, unknown>, origin?: string) => call(`/api/reports/${reportId}`, { method: "PATCH", cookie, body, origin });
const get = async (cookie: string, reportId: string) => (await call(`/api/reports/${reportId}`, { cookie })).data.report as Record<string, unknown>;
const row = (reportId: string) => tablesDB.getRow({ databaseId: DB, tableId: "fault_reports", rowId: reportId });
const history = async (cookie: string, reportId: string) => (await call(`/api/reports/${reportId}/history`, { cookie })).data.history as Entry[];
const thread = (cookie: string | undefined, reportId: string) => call(`/api/reports/${reportId}/messages`, { cookie });
const write = (cookie: string | undefined, reportId: string, body: unknown, origin?: string) => call(`/api/reports/${reportId}/messages`, { method: "POST", cookie, body, origin });
const stored = async (reportId: string) => (await tablesDB.listRows({ databaseId: DB, tableId: "report_messages", queries: [Query.equal("reportId", reportId), Query.orderAsc("createdAt"), Query.limit(100)] })).rows;
const about = async (cookie: string) => ((await call("/api/notifications", { cookie })).data.notifications as Note[]).filter((n) => n.body?.includes(WORD));
const submit = async (cookie: string, title: string) => {
  const res = await call("/api/reports", { method: "POST", cookie, body: { title: `${WORD} ${title}`, category: "plumbing", urgency: "normal", description: "The tap in the room has dripped since this morning.", entryAllowed: false } });
  expect(res.status).toBe(201);
  created.push(res.data.report.id);
  return res.data.report.id as string;
};
/** A day this many days from today, as the dormitory's clock shows it. */
const dayFromNow = (days: number) => clockParts(new Date(Date.now() + days * 24 * 60 * 60 * 1000)).date;

beforeAll(async () => {
  [student1, student2, tech1, admin, warden] = await Promise.all([
    signIn("student1", "student"), signIn("student2", "student"), signIn("tech1", "technician"), signIn("admin", "admin"), signIn("warden", "warden"),
  ]);
  id = await submit(student1, "tap drips");
  limitId = await submit(student2, "window does not close");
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

describe("messages about a report", () => {
  it("FR-REP-12: the student who sent the report reads its messages; at first there are none", async () => {
    const res = await thread(student1, id);
    expect(res.status).toBe(200);
    expect(res.data as Thread).toEqual({ messages: [], closed: false, more: false });
  });
  it("FR-REP-12: without signing in, nothing is shown and nothing is accepted", async () => {
    expect((await thread(undefined, id)).status).toBe(401);
    expect((await write(undefined, id, { text: QUESTION })).status).toBe(401);
  });
  it("FR-REP-12: a request from another site is refused", async () => {
    expect((await write(student1, id, { text: QUESTION }, "https://example.org")).status).toBe(403);
    expect(await stored(id)).toHaveLength(0);
  });
  it("FR-REP-13: an empty message, a message that is too long and a message that is not text are refused", async () => {
    for (const body of [{ text: "" }, { text: "   \n  " }, { text: "a".repeat(SETTINGS.messageMaxLength + 1) }, { text: 5 }, {}, "text"]) {
      expect((await write(student1, id, body)).status, JSON.stringify(body).slice(0, 40)).toBe(400);
    }
    expect(await stored(id)).toHaveLength(0);
  });
  it("FR-REP-12: the student writes a message; who wrote it comes from the session, not from the request", async () => {
    const res = await write(student1, id, { text: `  ${QUESTION}  `, authorId: "test-admin", authorRole: "admin", reportOwnerId: "test-admin" });
    expect(res.status).toBe(201);
    const message = res.data.message as Message;
    expect(message).toMatchObject({ text: QUESTION, side: "student", writer: "student", mine: true, author: null });
    // Changed on purpose on 2026-12-07 (FR-REP-26): the view also carries the role of the writer.
    expect(Object.keys(message).sort()).toEqual(["at", "author", "id", "mine", "side", "text", "writer"]);
    const rows = await stored(id);
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ reportId: id, reportOwnerId: "test-student1", authorId: "test-student1", authorRole: "student", text: QUESTION });
  });
  it("FR-REP-14: the administrator is told that a message came, with the report's title and place and without the text", async () => {
    const notes = (await about(admin)).filter((n) => n.type === "fault-message");
    expect(notes).toHaveLength(1);
    expect(notes[0].title).toBe("A student wrote about a report");
    expect(notes[0].body).toContain(`${WORD} tap drips`);
    expect(notes[0].body).not.toContain("private wording");
    // The writer is not told about their own message.
    expect((await about(student1)).filter((n) => n.type === "fault-message")).toHaveLength(0);
  });
  it("FR-REP-16: the report remembers that the student wrote last; a technician it is not assigned to finds no report", async () => {
    const mine = await get(student1, id);
    expect(mine.lastMessageFrom).toBe("student");
    expect(new Date(String(mine.lastMessageAt)).getTime()).toBeGreaterThan(Date.now() - 5 * 60_000);
    expect((await get(admin, id)).lastMessageFrom).toBe("student");
    // Changed on purpose in Phase 5, Step B: the report has no technician yet, so for a technician it does not exist.
    // The technician of a report reads its messages and this trace (tests/api/technician-jobs.test.ts).
    expect((await call(`/api/reports/${id}`, { cookie: tech1 })).status).toBe(404);
    // Writing a message is not a change of the report itself: its time of the last change stays.
    expect((await row(id)).updatedAt).toBe((await row(id)).createdAt);
  });
  it("FR-REP-12: an administrator reads the message with the student's name, and no account ID is in the answer", async () => {
    const res = await thread(admin, id);
    expect(res.status).toBe(200);
    const messages = (res.data as Thread).messages;
    expect(messages).toHaveLength(1);
    expect(messages[0]).toMatchObject({ text: QUESTION, side: "student", writer: "student", mine: false });
    expect(typeof messages[0].author).toBe("string");
    expect(JSON.stringify(res.data)).not.toContain("test-student1");
  });
  it("FR-REP-14: the administrator answers; the student reads \"office\" without a name or an ID, and is told without the text", async () => {
    const res = await write(admin, id, { text: ANSWER });
    expect(res.status).toBe(201);
    expect(res.data.message).toMatchObject({ text: ANSWER, side: "office", writer: "office", mine: true });
    const seen = await thread(student1, id);
    const messages = (seen.data as Thread).messages;
    expect(messages.map((m) => m.text)).toEqual([QUESTION, ANSWER]);
    // FR-REP-26: the student reads the role of the writer, "office" for an administrator, and still no name.
    expect(messages[1]).toMatchObject({ side: "office", writer: "office", mine: false, author: null });
    expect(messages[0]).toMatchObject({ side: "student", writer: "student", mine: true, author: null });
    // The view holds these seven things and nothing else: no account ID of anybody.
    for (const m of messages) expect(Object.keys(m).sort()).toEqual(["at", "author", "id", "mine", "side", "text", "writer"]);
    expect(JSON.stringify(seen.data)).not.toMatch(/test-admin|test-student1/);
    const notes = (await about(student1)).filter((n) => n.type === "fault-message");
    expect(notes).toHaveLength(1);
    expect(notes[0].title).toBe("The dormitory office wrote to you");
    expect(notes[0].body).not.toContain("private wording");
    expect((await get(student1, id)).lastMessageFrom).toBe("office");
  });
  it("FR-REP-12: another student cannot see the report, so its messages are \"not found\"", async () => {
    expect((await thread(student2, id)).status).toBe(404);
    expect((await write(student2, id, { text: QUESTION })).status).toBe(404);
  });
  // Changed on purpose in Phase 5, Step B: the technician a report is assigned to reads and writes its messages (FR-TEC-06).
  // A technician it is not assigned to finds no report. Writing as the technician is tested in tests/api/technician-jobs.test.ts.
  it("FR-REP-12: a technician finds no messages of a report that is not theirs, and reads them once it is assigned to them; a warden of another dormitory finds no report", async () => {
    expect((await thread(tech1, id)).status).toBe(404);
    expect((await write(tech1, id, { text: QUESTION })).status).toBe(404);
    expect((await patch(admin, id, { action: "assign", technicianId: "test-tech1" })).status).toBe(200);
    const asTechnician = await thread(tech1, id);
    expect(asTechnician.status).toBe(200);
    expect(asTechnician.data.messages).toHaveLength(2);
    // Since Phase 5, Step A the warden of the report's own dormitory reads and writes (tests/api/warden-reports.test.ts).
    // The test warden runs Dormitory A; the other report here is from Dormitory B, so for that warden it does not exist.
    expect((await thread(warden, limitId)).status).toBe(404);
    expect((await write(warden, limitId, { text: QUESTION })).status).toBe(404);
    expect(await stored(id)).toHaveLength(2);
    expect(await stored(limitId)).toHaveLength(0);
  });
  it("FR-REP-13: a message cannot be changed or removed: the address answers no PATCH, PUT or DELETE", async () => {
    for (const method of ["PATCH", "PUT", "DELETE"]) {
      expect((await call(`/api/reports/${id}/messages`, { method, cookie: admin, body: { text: "changed" } })).status, method).toBe(405);
    }
    expect((await stored(id)).map((m) => m.text)).toEqual([QUESTION, ANSWER]);
  });
  it("FR-REP-13: a student can send only so many messages in an hour; the next one is refused and the refusal is recorded", async () => {
    for (let n = 1; n <= SETTINGS.messagesPerHour; n++) {
      expect((await write(student2, limitId, { text: `Message ${n} of the limit test (${WORD})` })).status, `message ${n}`).toBe(201);
    }
    const over = await write(student2, limitId, { text: `One too many (${WORD})` });
    expect(over.status).toBe(429);
    expect(over.data.error).toContain(`at most ${SETTINGS.messagesPerHour} messages in one hour`);
    expect(await stored(limitId)).toHaveLength(SETTINGS.messagesPerHour);
    const { rows } = await tablesDB.listRows({ databaseId: DB, tableId: "security_events", queries: [Query.greaterThan("createdAt", RUN_STARTED), Query.equal("type", "rate-limited"), Query.equal("actorId", "test-student2"), Query.limit(10)] });
    expect(rows.some((e) => e.targetType === "report-message" && e.targetId === limitId)).toBe(true);
    // The limit is the student's own: the other student still writes.
    expect((await write(student1, id, { text: `Thank you. (${WORD})` })).status).toBe(201);
  }, 120_000);
  it("FR-REP-12: a closed report takes no more messages, from either side, and still shows the ones it has", async () => {
    expect((await patch(admin, limitId, { action: "status", status: "closed", reason: "Closed by the test: no longer needed." })).status).toBe(200);
    const fromStudent = await write(student2, limitId, { text: QUESTION });
    expect(fromStudent.status).toBe(403);
    expect(fromStudent.data.error).toContain("This report is closed");
    expect((await write(admin, limitId, { text: ANSWER })).status).toBe(403);
    const seen = await thread(student2, limitId);
    expect(seen.status).toBe(200);
    expect((seen.data as Thread).closed).toBe(true);
    expect((seen.data as Thread).messages).toHaveLength(SETTINGS.messagesPerHour);
  });
});

describe("the planned time of the visit", () => {
  const day = dayFromNow(2);
  const expected = () => clockToUtc(day, "14:30")!.toISOString();
  const visitLines = async () => (await history(admin, id)).filter((e) => e.type === "visit-planned");

  // Changed on purpose in Phase 5, Step B: the technician of the report can plan too (tests/api/technician-jobs.test.ts),
  // so the technician is no longer in the list of the refused, and the sentence names both.
  it("FR-REP-11: an administrator sets a visit time (since Phase 5 also the report's technician); the student is refused", async () => {
    // The report was assigned to the test technician in the tests above.
    expect((await row(id)).status).toBe("assigned");
    const res = await patch(student1, id, { action: "visit-time", date: day, time: "14:30" });
    expect(res.status).toBe(403);
    expect(res.data.error).toBe("Only the dormitory office or the technician of this report can set a visit time.");
    expect((await patch(warden, id, { action: "visit-time", date: day, time: "14:30" })).status).toBe(403);
    expect((await patch(student2, id, { action: "visit-time", date: day, time: "14:30" })).status).toBe(404);
    expect((await patch(undefined, id, { action: "visit-time", date: day, time: "14:30" })).status).toBe(401);
    expect((await row(id)).visitAt ?? null).toBeNull();
  });
  it("FR-REP-11: a day that does not exist, a time that is over, a time too far ahead and a wrong form are refused", async () => {
    const year = Number(day.slice(0, 4)) + 1;
    for (const body of [{ date: `${year}-02-31`, time: "10:00" }, { date: dayFromNow(-1), time: "10:00" }, { date: dayFromNow(SETTINGS.visitPlanMaxDays + 2), time: "10:00" }, { date: "tomorrow", time: "10:00" }, { date: day, time: "25:00" }, { date: day }, {}]) {
      expect((await patch(admin, id, { action: "visit-time", ...body })).status, JSON.stringify(body)).toBe(400);
    }
    expect((await row(id)).visitAt ?? null).toBeNull();
    expect(await visitLines()).toHaveLength(0);
  });
  it("FR-REP-11: the administrator sets a time on the dormitory's clock; it is stored in UTC and kept in the history", async () => {
    const res = await patch(admin, id, { action: "visit-time", date: day, time: "14:30" });
    expect(res.status).toBe(200);
    expect(res.data.report.visitAt).toBe(expected());
    expect(new Date((await row(id)).visitAt).toISOString()).toBe(expected());
    const lines = await visitLines();
    expect(lines).toHaveLength(1);
    expect(lines[0]).toMatchObject({ from: null, actorRole: "admin" });
    expect(new Date(String(lines[0].to)).toISOString()).toBe(expected());
    // Planning a visit does not start the work: the status stays.
    expect((await row(id)).status).toBe("assigned");
  });
  it("FR-REP-10: the student and the technician see the time on the report and are told; the administrator who set it is not", async () => {
    // The same moment is compared, not its spelling: a report that is read back spells its dates as the database does
    // ("+00:00"), the answer to a change spells them with "Z". Found by the first run of this file on 2026-12-01.
    for (const cookie of [student1, tech1]) expect(new Date(String((await get(cookie, id)).visitAt)).toISOString()).toBe(expected());
    for (const [cookie, title] of [[student1, "A visit time was set for your report"], [tech1, "A visit time was set for a report assigned to you"]] as const) {
      const notes = (await about(cookie)).filter((n) => n.type === "fault-visit-time");
      expect(notes, title).toHaveLength(1);
      expect(notes[0].title).toBe(title);
      expect(notes[0].body).toContain("14:30");
    }
    expect((await about(admin)).filter((n) => n.type === "fault-visit-time")).toHaveLength(0);
  });
  it("FR-REP-11: the same time again changes nothing; another time moves the visit and the history says from when to when", async () => {
    expect((await patch(admin, id, { action: "visit-time", date: day, time: "14:30" })).status).toBe(200);
    expect(await visitLines()).toHaveLength(1);
    const moved = await patch(admin, id, { action: "visit-time", date: day, time: "16:00" });
    expect(moved.status).toBe(200);
    expect(moved.data.report.visitAt).toBe(clockToUtc(day, "16:00")!.toISOString());
    const lines = await visitLines();
    expect(lines).toHaveLength(2);
    expect(new Date(String(lines[1].from)).toISOString()).toBe(expected());
    expect(new Date(String(lines[1].to)).toISOString()).toBe(clockToUtc(day, "16:00")!.toISOString());
    expect((await about(student1)).some((n) => n.title === "The visit for your report was moved")).toBe(true);
  });
  it("FR-REP-11: the administrator removes the plan; removing it again changes nothing", async () => {
    const res = await patch(admin, id, { action: "visit-time", clear: true });
    expect(res.status).toBe(200);
    expect(res.data.report.visitAt).toBeNull();
    expect((await row(id)).visitAt ?? null).toBeNull();
    expect(await visitLines()).toHaveLength(3);
    expect((await visitLines())[2].to).toBeNull();
    expect((await patch(admin, id, { action: "visit-time", clear: true })).status).toBe(200);
    expect(await visitLines()).toHaveLength(3);
    expect((await about(student1)).some((n) => n.title === "The planned visit for your report was cancelled")).toBe(true);
  });
  it("FR-REP-11: a plan does not pass to another technician", async () => {
    expect((await patch(admin, id, { action: "visit-time", date: day, time: "09:15" })).status).toBe(200);
    expect((await row(id)).visitAt).toBeTruthy();
    const res = await patch(admin, id, { action: "assign", technicianId: "test-tech2" });
    expect(res.status).toBe(200);
    expect(res.data.report.visitAt).toBeNull();
    expect((await row(id)).visitAt ?? null).toBeNull();
  });
  it("FR-REP-11: a plan ends with a change of status, and a finished or unassigned report takes none", async () => {
    expect((await patch(admin, id, { action: "visit-time", date: day, time: "11:00" })).status).toBe(200);
    // Taking the technician off sends the report back to "open": the plan goes with it.
    const unassigned = await patch(admin, id, { action: "assign", technicianId: null });
    expect(unassigned.status).toBe(200);
    expect(unassigned.data.report.status).toBe("open");
    expect((await row(id)).visitAt ?? null).toBeNull();
    const none = await patch(admin, id, { action: "visit-time", date: day, time: "11:00" });
    expect(none.status).toBe(403);
    expect(none.data.error).toContain("Assign a technician first");
    expect((await patch(admin, id, { action: "status", status: "closed", reason: "Closed by the test: no longer needed." })).status).toBe(200);
    const closed = await patch(admin, id, { action: "visit-time", date: day, time: "11:00" });
    expect(closed.status).toBe(403);
    expect(closed.data.error).toContain("while the repair is not finished");
  });
});
