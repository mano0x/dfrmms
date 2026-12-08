/**
 * "Ask again" (Group C of the owner's order of 2026-12-07, item 8), tested
 * against the running application (Appwrite backend). Run with:
 *   npm run test:api -- tests/api/ask-again.test.ts
 *
 * Test accounts only: the third test student sends one report, whose title
 * holds a word of this run. To let the promised time pass, the file sets
 * the sending time of that one report back with the server key; no other
 * report is touched. Afterwards the file removes the report with its
 * history and messages, the notifications that name it (every
 * administrator is told, also a real one, so those rows are found by the
 * word and not by the account), and the log entries of the run.
 * Requirements FR-REP-27 and FR-REP-28 (docs/ask-again.md).
 */
import { Query } from "node-appwrite";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { RUN_STARTED, call, persistently, removeReport, removeTestEvents, signIn, tablesDB } from "./helpers";

const DB = "dfrmms";
const OTHER_SITE = "https://evil.example";
const WORD = `askagain${Date.now().toString(36)}`;
const HOUR = 60 * 60 * 1000;
let student3 = "", student1 = "", tech1 = "", admin = "", warden = "", cleaner = "";
let id = "";

type Shown = { id: string; askedAgainAt: string | null; askAgainWaiting: boolean; status: string };
type Entry = { type: string; from: string | null; to: string | null; note: string | null; actorRole: string | null };
const ask = (cookie: string | undefined, reportId: string, origin?: string) => call(`/api/reports/${reportId}`, { method: "PATCH", cookie, body: { action: "ask-again" }, origin });
const row = () => tablesDB.getRow({ databaseId: DB, tableId: "fault_reports", rowId: id });
const set = (data: Record<string, unknown>) => tablesDB.updateRow({ databaseId: DB, tableId: "fault_reports", rowId: id, data });
const history = async () => (await call(`/api/reports/${id}/history`, { cookie: student3 })).data.history as Entry[];
const queue = async (cookie: string) => (await call("/api/reports", { cookie })).data.reports as Shown[];
const told = async () =>
  (await tablesDB.listRows({ databaseId: DB, tableId: "notifications", queries: [Query.equal("type", "fault-ask-again"), Query.greaterThan("createdAt", RUN_STARTED), Query.limit(200)] })).rows.filter((n) => String(n.body ?? "").includes(WORD));
const refusals = async () =>
  (await tablesDB.listRows({ databaseId: DB, tableId: "security_events", queries: [Query.equal("type", "rate-limited"), Query.equal("actorId", "test-student3"), Query.greaterThan("createdAt", RUN_STARTED), Query.limit(50)] })).rows.filter((e) => e.targetType === "ask-again");

beforeAll(async () => {
  [student3, student1, tech1, admin, warden, cleaner] = await Promise.all([signIn("student3"), signIn("student1"), signIn("tech1"), signIn("admin"), signIn("warden"), signIn("cleaner")]);
  const res = await call("/api/reports", { method: "POST", cookie: student3, body: { title: `${WORD} radiator stays cold`, category: "hvac", urgency: "normal", description: "The radiator in the room has been cold since yesterday.", entryAllowed: false } });
  if (res.status !== 201) throw new Error(`The report of the tests could not be sent (HTTP ${res.status}).`);
  id = res.data.report.id as string;
});
afterAll(async () => {
  await persistently(async () => { if (id) await removeReport(id); });
  // The notifications this run caused, whoever they went to: each names the report whose title holds this run's word.
  await persistently(async () => {
    for (let round = 0; round < 10; round++) {
      const { rows } = await tablesDB.listRows({ databaseId: DB, tableId: "notifications", queries: [Query.greaterThan("createdAt", RUN_STARTED), Query.contains("body", WORD), Query.limit(100)] });
      if (!rows.length) break;
      for (const n of rows) await tablesDB.deleteRow({ databaseId: DB, tableId: "notifications", rowId: n.$id }).catch(() => {});
    }
  });
  await persistently(() => removeTestEvents(RUN_STARTED));
});

describe("asking again", () => {
  it("FR-REP-27: a new report cannot be asked about: the promised time has not passed", async () => {
    const res = await ask(student3, id);
    expect(res.status).toBe(409);
    expect(res.data.error).toBe("The promised time has not passed yet.");
    expect(await row()).toMatchObject({ status: "open" });
    expect((await row()).askedAgainAt ?? null).toBeNull();
    expect((await row()).askAgainWaiting ?? false).toBe(false);
  });
  it("FR-REP-27: only the student who sent the report asks again, from this site", async () => {
    // The report was sent 49 hours ago: the 48 hours promised for a normal report have passed.
    await set({ createdAt: new Date(Date.now() - 49 * HOUR).toISOString() });
    expect((await ask(undefined, id)).status).toBe(401);
    expect((await ask(student3, id, OTHER_SITE)).status).toBe(403);
    // Another student does not see the report at all; staff see it and may not ask.
    expect((await ask(student1, id)).status).toBe(404);
    for (const [name, cookie] of [["administrator", admin], ["warden", warden], ["cleaner", cleaner]] as const) expect((await ask(cookie, id)).status, name).toBe(403);
    expect([403, 404]).toContain((await ask(tech1, id)).status);
    expect((await ask(student3, "no-such-report")).status).toBe(404);
    expect((await row()).askedAgainAt ?? null).toBeNull();
    expect(await told()).toHaveLength(0);
  });
  it("FR-REP-27: the press is stored on the report and in its history, and the office and the warden are told", async () => {
    const res = await ask(student3, id);
    expect(res.status).toBe(200);
    expect(res.data.report).toMatchObject({ id, status: "open", askAgainWaiting: true });
    const stored = await row();
    expect(stored).toMatchObject({ studentId: "test-student3", status: "open", askAgainWaiting: true });
    expect(Math.abs(Date.now() - new Date(stored.askedAgainAt).getTime())).toBeLessThan(5 * 60_000);
    const entries = (await history()).filter((entry) => entry.type === "asked-again");
    expect(entries).toHaveLength(1);
    expect(entries[0]).toMatchObject({ actorRole: "student", from: null, to: null });

    const notices = await told();
    const receivers = notices.map((n) => n.userId);
    expect(receivers).toContain("test-admin");
    expect(receivers).toContain("test-warden");
    // Once each; never the student, the technicians or the cleaner.
    expect(new Set(receivers).size).toBe(receivers.length);
    for (const nobody of ["test-student3", "test-student1", "test-tech1", "test-tech2", "test-cleaner"]) expect(receivers, nobody).not.toContain(nobody);
    for (const n of notices) {
      expect(n).toMatchObject({ title: "A student asks again about a report", read: false });
      expect(String(n.body)).toBe(`Dormitory A, room 310: "${WORD} radiator stays cold". The promised time has passed.`);
      expect(n.link).toBe(n.userId === "test-warden" ? "/warden/reports" : "/admin");
      // The notice names the report and its place, never the student.
      expect(`${n.title} ${n.body}`).not.toMatch(/Test Student|test-student/);
    }
  });
  it("FR-REP-27: a second press within 24 hours is refused, and the refusal is logged", async () => {
    const before = (await row()).askedAgainAt;
    const res = await ask(student3, id);
    expect(res.status).toBe(429);
    expect(res.data.error).toBe("You can ask again once in 24 hours for one report. Please try again later.");
    expect((await row()).askedAgainAt).toBe(before);
    expect((await history()).filter((entry) => entry.type === "asked-again")).toHaveLength(1);
    const logged = await refusals();
    expect(logged).toHaveLength(1);
    expect(logged[0]).toMatchObject({ outcome: "refused", actorRole: "student", targetId: id, detail: "\"Ask again\" more than once in 24 hours." });
    expect((await told()).filter((n) => n.userId === "test-admin")).toHaveLength(1);
  });
});

describe("first in the queue", () => {
  it("FR-REP-28: the report comes first in the administrator's and the warden's queue, once", async () => {
    for (const [name, cookie] of [["administrator", admin], ["warden", warden]] as const) {
      const list = await queue(cookie);
      const at = list.findIndex((report) => report.id === id);
      expect(at, name).toBeGreaterThanOrEqual(0);
      // Everything that stands before it was asked about again, too.
      expect(list.slice(0, at).every((report) => report.askAgainWaiting === true), name).toBe(true);
      expect(list.filter((report) => report.id === id), name).toHaveLength(1);
      expect(list[at], name).toMatchObject({ askAgainWaiting: true, status: "open" });
    }
    // A filter still holds for the reports in front: this one is open, not closed.
    const closed = (await call("/api/reports?status=closed", { cookie: admin })).data.reports as Shown[];
    expect(closed.some((report) => report.id === id)).toBe(false);
  });
  it("FR-REP-28: a message of the student is no answer; a message of the office takes the report from the front", async () => {
    const write = (cookie: string, text: string) => call(`/api/reports/${id}/messages`, { method: "POST", cookie, body: { text } });
    expect((await write(student3, `Is somebody coming? (${WORD})`)).status).toBe(201);
    expect((await row()).askAgainWaiting).toBe(true);
    expect((await write(admin, `A technician comes tomorrow. (${WORD})`)).status).toBe(201);
    const stored = await row();
    expect(stored.askAgainWaiting).toBe(false);
    // When the student asked stays stored: it decides when they can ask once more.
    expect(stored.askedAgainAt).toBeTruthy();
    const list = await queue(admin);
    expect(list.find((report) => report.id === id)).toMatchObject({ askAgainWaiting: false });
    // Still within 24 hours of the press: the student cannot ask again yet.
    expect((await ask(student3, id)).status).toBe(429);
  });
  it("FR-REP-28: 24 hours later the student can ask once more; giving the report to a technician is an answer, too", async () => {
    await set({ askedAgainAt: new Date(Date.now() - 25 * HOUR).toISOString() });
    const res = await ask(student3, id);
    expect(res.status).toBe(200);
    expect((await row()).askAgainWaiting).toBe(true);
    expect((await history()).filter((entry) => entry.type === "asked-again")).toHaveLength(2);

    const assigned = await call(`/api/reports/${id}`, { method: "PATCH", cookie: admin, body: { action: "assign", technicianId: "test-tech1" } });
    expect(assigned.status).toBe(200);
    const stored = await row();
    expect(stored.assignedToId).toBe("test-tech1");
    expect(stored.askAgainWaiting).toBe(false);
    expect((await queue(warden)).find((report) => report.id === id)).toMatchObject({ askAgainWaiting: false });
  });
});
