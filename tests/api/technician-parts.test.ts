/**
 * Phase 5 of the upgrade, Step B, second part: "Need parts" and "Parts
 * arrived", the student's switch "The technician may enter without me" and
 * "Call student", tested against the running application (Appwrite
 * backend). Run with:
 *   npm run test:api -- tests/api/technician-parts.test.ts
 *
 * Two reports of test resident student1 are used and removed afterwards,
 * with their history and visit codes: one assigned to the test technician
 * tech1, one assigned to tech2. Every title carries a word made for this
 * run. On student1's test profile a made-up telephone number and "tell me
 * by phone" are set for the run; what was stored before is put back
 * afterwards. Requirements FR-TEC-08 to FR-TEC-11 (docs/technician-parts.md).
 */
import { Query } from "node-appwrite";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { clockParts, clockToUtc } from "../../lib/visit-time";
import { RUN_STARTED, call, persistently, removeReport, removeTestEvents, signIn, tablesDB } from "./helpers";

const DB = "dfrmms";
const WORD = `Parts${Date.now().toString(36)}`;
// A made-up number, used only for the minutes of this run.
const PHONE = "+370 600 00077";
const REASON = `A new valve is needed, ordered today (${WORD}, private wording).`;
const NOT_ASKED = "The student did not ask to be called, or has given no telephone number.";
const OTHER_SITE = "https://evil.example";
let student1 = "", student2 = "", tech1 = "", tech2 = "", admin = "", warden = "";
let own = "", other = "";
let before: { phoneEnc: string | null; visitNotify: string | null } = { phoneEnc: null, visitNotify: null };
const created: string[] = [];

type Shown = Record<string, unknown> & { id: string };
type Note = { type: string; title: string; body: string | null; link: string | null };
type Entry = { type: string; from: string | null; to: string | null; note: string | null; actorRole: string | null };
const patch = (cookie: string | undefined, reportId: string, body: Record<string, unknown>, origin?: string) => call(`/api/reports/${reportId}`, { method: "PATCH", cookie, body, origin });
const one = async (cookie: string, reportId: string) => (await call(`/api/reports/${reportId}`, { cookie })).data.report as Shown;
const row = (reportId: string) => tablesDB.getRow({ databaseId: DB, tableId: "fault_reports", rowId: reportId });
const history = async (cookie: string, reportId: string) => (await call(`/api/reports/${reportId}/history`, { cookie })).data.history as Entry[];
const about = async (cookie: string) => ((await call("/api/notifications", { cookie })).data.notifications as Note[]).filter((n) => n.body?.includes(WORD));
const events = async (type: string, queries: string[] = []) =>
  (await tablesDB.listRows({ databaseId: DB, tableId: "security_events", queries: [Query.equal("type", type), Query.greaterThan("createdAt", RUN_STARTED), ...queries, Query.limit(50)] })).rows;
const look = (cookie: string | undefined, reportId: string, origin?: string) => call(`/api/reports/${reportId}/phone`, { method: "POST", cookie, body: {}, origin });
const profile = (body: Record<string, unknown>) => call("/api/profile", { method: "PATCH", cookie: student1, body });
const submit = async (title: string) => {
  const res = await call("/api/reports", { method: "POST", cookie: student1, body: { title: `${WORD} ${title}`, category: "plumbing", urgency: "normal", description: "The radiator in the room has been cold since this morning.", entryAllowed: false } });
  expect(res.status).toBe(201);
  created.push(res.data.report.id);
  return res.data.report.id as string;
};
/** A day this many days from today, as the dormitory's clock shows it. */
const dayFromNow = (days: number) => clockParts(new Date(Date.now() + days * 24 * 60 * 60 * 1000)).date;
const day = dayFromNow(2);
const utc = (time: string) => clockToUtc(day, time)!.toISOString();
const sameMoment = (stored: unknown, iso: string) => expect(new Date(String(stored)).toISOString()).toBe(iso);
const needParts = (cookie: string | undefined, reportId: string, time = "10:30", extra: Record<string, unknown> = {}) => patch(cookie, reportId, { action: "need-parts", reason: REASON, date: day, time, ...extra });
const enterAbsent = (reportId: string) => patch(tech1, reportId, { action: "start", mode: "absence" });

beforeAll(async () => {
  [student1, student2, tech1, tech2, admin, warden] = await Promise.all([
    signIn("student1", "student"), signIn("student2", "student"), signIn("tech1", "technician"), signIn("tech2", "technician"), signIn("admin", "admin"), signIn("warden", "warden"),
  ]);
  // What the test resident's own profile holds now: remembered, changed for this run, put back afterwards.
  const stored = await tablesDB.getRow({ databaseId: DB, tableId: "users", rowId: "test-student1" });
  before = { phoneEnc: (stored.phoneEnc as string | null) ?? null, visitNotify: (stored.visitNotify as string | null) ?? null };
  expect((await profile({ phone: PHONE, visitNotify: "phone" })).status).toBe(200);
  own = await submit("radiator is cold");
  other = await submit("tap drips");
  expect((await patch(admin, own, { action: "assign", technicianId: "test-tech1" })).status).toBe(200);
  expect((await patch(admin, other, { action: "assign", technicianId: "test-tech2" })).status).toBe(200);
});
afterAll(async () => {
  await persistently(() => tablesDB.updateRow({ databaseId: DB, tableId: "users", rowId: "test-student1", data: { phoneEnc: before.phoneEnc, visitNotify: before.visitNotify } as Record<string, unknown> }));
  await persistently(async () => {
    for (const reportId of created) {
      await tablesDB.deleteRow({ databaseId: DB, tableId: "visit_codes", rowId: reportId }).catch(() => {});
      await removeReport(reportId);
    }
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

describe("the student's switch: \"The technician may enter without me\"", () => {
  it("FR-TEC-10: nobody but the student who sent the report changes it, and the report stays as it was", async () => {
    const start = await row(own);
    expect(start.entryAllowed).toBe(false);
    for (const allowed of [true, false]) {
      const body = { action: "entry-permission", allowed };
      // The technician of the job and an administrator see the report and are refused; everybody else does not get that far.
      expect((await patch(tech1, own, body)).status, "tech1").toBe(403);
      expect((await patch(admin, own, body)).status, "admin").toBe(403);
      expect((await patch(tech2, own, body)).status, "tech2").toBe(404);
      expect((await patch(student2, own, body)).status, "student2").toBe(404);
      expect((await patch(warden, own, body)).status, "warden").toBe(403);
      expect((await patch(undefined, own, body)).status, "nobody").toBe(401);
      expect((await patch(student1, own, body, OTHER_SITE)).status, "other site").toBe(403);
    }
    expect((await patch(tech1, own, { action: "entry-permission", allowed: true })).data.error).toMatch(/Only the resident who reported the fault/);
    // What is sent must be a plain yes or no.
    for (const bad of [{}, { allowed: "yes" }, { allowed: 1 }, { allowed: null }]) expect((await patch(student1, own, { action: "entry-permission", ...bad })).status, JSON.stringify(bad)).toBe(400);
    const end = await row(own);
    expect(end.$updatedAt).toBe(start.$updatedAt);
    expect(end.entryAllowed).toBe(false);
    expect((await history(admin, own)).map((e) => e.type)).toEqual(["created", "assignment", "status"]);
  });
  it("FR-TEC-10: the student allows entry and takes it back; the history keeps both and the technician is told each time", async () => {
    const on = await patch(student1, own, { action: "entry-permission", allowed: true });
    expect(on.status).toBe(200);
    expect(on.data.report).toMatchObject({ id: own, entryAllowed: true, status: "assigned" });
    expect((await row(own)).entryAllowed).toBe(true);
    // Sending the same answer again changes and writes nothing.
    const stamp = (await row(own)).$updatedAt;
    expect((await patch(student1, own, { action: "entry-permission", allowed: true })).status).toBe(200);
    expect((await row(own)).$updatedAt).toBe(stamp);

    const off = await patch(student1, own, { action: "entry-permission", allowed: false });
    expect(off.status).toBe(200);
    expect(off.data.report.entryAllowed).toBe(false);
    const entries = (await history(student1, own)).filter((e) => e.type === "entry-permission");
    expect(entries).toEqual([
      { type: "entry-permission", from: "not-allowed", to: "allowed", note: null, actorRole: "student" },
      { type: "entry-permission", from: "allowed", to: "not-allowed", note: null, actorRole: "student" },
    ].map((e) => expect.objectContaining(e)));
    const told = (await about(tech1)).filter((n) => n.type === "fault-entry").map((n) => n.title).sort();
    expect(told).toEqual(["The student no longer allows entry without them", "The student now allows entry without them"]);
    // The student is not told about their own change.
    expect((await about(student1)).filter((n) => n.type === "fault-entry")).toHaveLength(0);
  });
  it("FR-TEC-10: after \"nobody was there\" the student is told that they can allow entry; with the permission the technician enters, and that is recorded", async () => {
    // Without the permission the technician cannot start without the student.
    expect((await enterAbsent(own)).status).toBe(403);
    expect((await patch(tech1, own, { action: "no-access", note: "Nobody answered." })).status).toBe(200);
    const noAccess = (await about(student1)).find((n) => n.type === "fault-no-access");
    expect(noAccess?.body).toContain("You can also open the report and allow the technician to enter without you.");

    expect((await patch(student1, own, { action: "entry-permission", allowed: true })).status).toBe(200);
    const entered = await enterAbsent(own);
    expect(entered.status).toBe(200);
    expect(entered.data.report).toMatchObject({ status: "in-progress", entryMode: "absence" });
    expect((await history(admin, own)).map((e) => e.type)).toContain("entered-in-absence");
    const logged = await events("room-entered", [Query.equal("targetId", own)]);
    expect(logged).toHaveLength(1);
    expect(logged[0]).toMatchObject({ actorId: "test-tech1", subjectId: "test-student1", outcome: "ok" });
    expect((await about(student1)).find((n) => n.title === "A technician entered your room in your absence")?.body).toContain("You allowed this on the report.");
  });
  it("FR-TEC-10: once the work has started the switch is closed", async () => {
    for (const allowed of [true, false]) {
      const res = await patch(student1, own, { action: "entry-permission", allowed });
      expect(res.status, String(allowed)).toBe(403);
      expect(res.data.error).toMatch(/only while a technician is assigned and work has not started/);
    }
    expect((await row(own)).entryAllowed).toBe(true);
  });
});

describe("\"Need parts\"", () => {
  it("FR-TEC-08: nobody but the technician of the job records it, and a wrong reason or time is refused", async () => {
    const start = await row(own);
    expect(start.status).toBe("in-progress");
    expect((await needParts(tech2, own)).status, "tech2").toBe(404);
    expect((await needParts(admin, own)).status, "admin").toBe(403);
    expect((await needParts(student1, own)).status, "student1").toBe(403);
    expect((await needParts(student2, own)).status, "student2").toBe(404);
    expect((await needParts(warden, own)).status, "warden").toBe(403);
    expect((await needParts(undefined, own)).status, "nobody").toBe(401);
    expect((await patch(tech1, own, { action: "need-parts", reason: REASON, date: day, time: "10:30" }, OTHER_SITE)).status, "other site").toBe(403);
    // A job that waits for the visit has not shown yet that a part is missing: tech2's own job is refused.
    expect((await needParts(tech2, other)).status).toBe(403);
    for (const bad of [
      { reason: "abc" }, { reason: "   " }, { reason: "x".repeat(301) }, { reason: undefined }, { date: undefined }, { time: undefined }, { time: "25:00" }, { date: "tomorrow" },
      { date: dayFromNow(-1) }, { date: dayFromNow(61) },
    ]) {
      expect((await needParts(tech1, own, "10:30", bad)).status, JSON.stringify(bad)).toBe(400);
    }
    const end = await row(own);
    expect(end.$updatedAt).toBe(start.$updatedAt);
    expect(end).toMatchObject({ status: "in-progress" });
    expect(end.partsNeededAt ?? null).toBeNull();
  });
  it("FR-TEC-08: the job then waits for the next visit, with the reason and the new time, and the student is told", async () => {
    const res = await needParts(tech1, own);
    expect(res.status).toBe(200);
    expect(res.data.report).toMatchObject({ id: own, status: "assigned", partsNote: REASON, assignedToId: "test-tech1" });
    sameMoment(res.data.report.visitAt, utc("10:30"));
    expect(Math.abs(Date.now() - new Date(String(res.data.report.partsNeededAt)).getTime())).toBeLessThan(5 * 60_000);
    // What is stored: one of the five statuses, the mark, the reason and the visit time.
    const stored = await row(own);
    expect(stored).toMatchObject({ status: "assigned", partsNote: REASON, assignedToId: "test-tech1" });
    expect(stored.partsNeededAt).toBeTruthy();
    sameMoment(stored.visitAt, utc("10:30"));
    // The history keeps the reason and the new visit time, under the technician's role.
    const tail = (await history(student1, own)).slice(-2);
    expect(tail[0]).toMatchObject({ type: "parts-needed", from: "in-progress", to: "assigned", note: REASON, actorRole: "technician" });
    expect(tail[1]).toMatchObject({ type: "visit-planned", actorRole: "technician" });
    sameMoment(tail[1].to, utc("10:30"));
    // The student gets one message about it; the reason is not in it; the technician gets none.
    const told = (await about(student1)).filter((n) => n.type === "fault-parts");
    expect(told).toHaveLength(1);
    expect(told[0].title).toBe("The repair of your report waits for parts");
    expect(told[0].body).toContain("The next visit is planned for");
    expect(told[0].body).not.toContain("valve");
    expect((await about(tech1)).filter((n) => n.type === "fault-parts")).toHaveLength(0);
    // The student, the administrator and the warden of the dormitory read the same mark and reason.
    for (const cookie of [student1, admin, warden]) expect(await one(cookie, own)).toMatchObject({ status: "assigned", partsNote: REASON });
  });
  it("FR-TEC-08: while the job waits for parts \"Need parts\" is not offered again, and the visit time can still be moved", async () => {
    const again = await needParts(tech1, own, "11:00");
    expect(again.status).toBe(403);
    expect(again.data.error).toMatch(/only while the work is in progress/);
    const moved = await patch(tech1, own, { action: "visit-time", date: day, time: "12:00" });
    expect(moved.status).toBe(200);
    expect(moved.data.report.partsNote).toBe(REASON);
    sameMoment(moved.data.report.visitAt, utc("12:00"));
  });
});

describe("\"Parts arrived\", and the next visit", () => {
  it("FR-TEC-09: nobody but the technician of the job records that the parts arrived", async () => {
    const body = { action: "parts-arrived" };
    expect((await patch(tech2, own, body)).status, "tech2").toBe(404);
    expect((await patch(admin, own, body)).status, "admin").toBe(403);
    expect((await patch(student1, own, body)).status, "student1").toBe(403);
    expect((await patch(warden, own, body)).status, "warden").toBe(403);
    expect((await patch(undefined, own, body)).status, "nobody").toBe(401);
    // A job that does not wait for parts has nothing to record.
    const none = await patch(tech2, other, body);
    expect(none.status).toBe(403);
    expect(none.data.error).toBe("This report is not waiting for parts.");
    expect((await row(own)).partsNote).toBe(REASON);
  });
  it("FR-TEC-09: the mark is removed, the visit time stays, and the student is told", async () => {
    const res = await patch(tech1, own, { action: "parts-arrived" });
    expect(res.status).toBe(200);
    expect(res.data.report).toMatchObject({ status: "assigned", partsNeededAt: null, partsNote: null });
    sameMoment(res.data.report.visitAt, utc("12:00"));
    const stored = await row(own);
    expect(stored.partsNeededAt ?? null).toBeNull();
    expect(stored.partsNote ?? null).toBeNull();
    expect((await history(student1, own)).at(-1)).toMatchObject({ type: "parts-arrived", actorRole: "technician" });
    const told = (await about(student1)).find((n) => n.title === "The parts for your repair arrived");
    expect(told?.body).toContain("The visit is planned for");
    // Recording it twice is refused.
    expect((await patch(tech1, own, { action: "parts-arrived" })).status).toBe(403);
  });
  it("FR-TEC-09: the next visit starts like every visit, and starting the work ends a wait for parts by itself", async () => {
    // The work starts again (here: the student allows entry without them). The visit time planned for it is used up.
    expect((await enterAbsent(own)).status).toBe(200);
    expect((await row(own)).status).toBe("in-progress");
    // A second part is missing. The technician comes back and starts the work without pressing "Parts arrived".
    expect((await needParts(tech1, own, "13:00")).status).toBe(200);
    expect((await row(own)).partsNeededAt).toBeTruthy();
    // To the visit rules it is a report that waits for the visit: the student can make a code for it.
    expect((await call(`/api/reports/${own}/visit-code`, { method: "POST", cookie: student1, body: {} })).status).toBe(200);
    const started = await enterAbsent(own);
    expect(started.status).toBe(200);
    expect(started.data.report).toMatchObject({ status: "in-progress", partsNeededAt: null, partsNote: null });
    const stored = await row(own);
    expect(stored.partsNeededAt ?? null).toBeNull();
    expect(stored.partsNote ?? null).toBeNull();
    // The technician cannot mark a job as done while it waits for parts: shown by doing it in order.
    expect((await needParts(tech1, own, "14:00")).status).toBe(200);
    expect((await patch(tech1, own, { action: "status", status: "resolved" })).status).toBe(403);
  });
  it("FR-TEC-08: a fourth \"Need parts\" for one report in 24 hours is refused and logged", async () => {
    // Three were recorded above (10:30, 13:00, 14:00). The work is started once more, and the fourth is refused.
    expect((await enterAbsent(own)).status).toBe(200);
    const fourth = await needParts(tech1, own, "15:00");
    expect(fourth.status).toBe(429);
    expect(fourth.data.error).toMatch(/already recorded 3 times for this report in 24 hours/);
    expect((await row(own)).status).toBe("in-progress");
    expect((await history(admin, own)).filter((e) => e.type === "parts-needed")).toHaveLength(3);
    const refused = await events("rate-limited", [Query.equal("targetId", own), Query.equal("targetType", "parts")]);
    expect(refused).toHaveLength(1);
    expect(refused[0]).toMatchObject({ actorId: "test-tech1", outcome: "refused" });
  });
});

describe("\"Call student\"", () => {
  it("FR-TEC-11: only the technician of the job is told that the student can be called, and no report or list carries the number", async () => {
    expect((await one(tech1, own)).canCall).toBe(true);
    for (const cookie of [student1, admin, warden]) expect((await one(cookie, own)).canCall, cookie.slice(0, 12)).toBe(false);
    // tech2's job is a report of the same student: the same answer, for tech2 only.
    expect((await one(tech2, other)).canCall).toBe(true);
    const digits = PHONE.replace(/\D/g, "");
    for (const cookie of [tech1, admin, student1, warden]) {
      const list = await call(`/api/reports?q=${WORD}`, { cookie });
      expect(list.status).toBe(200);
      const text = JSON.stringify(list.data);
      expect(text.replace(/\D/g, "")).not.toContain(digits);
      expect(text).not.toMatch(/phoneEnc|"phone"/);
    }
    expect(JSON.stringify((await call(`/api/reports/${own}`, { cookie: tech1 })).data)).not.toMatch(/phoneEnc|"phone"|visitNotify/);
  });
  it("FR-TEC-11: nobody but the technician of the job gets the number, and nothing is logged for a refusal", async () => {
    expect((await look(tech2, own)).status, "tech2").toBe(404);
    expect((await look(admin, own)).status, "admin").toBe(403);
    expect((await look(student1, own)).status, "student1").toBe(403);
    expect((await look(warden, own)).status, "warden").toBe(403);
    expect((await look(undefined, own)).status, "nobody").toBe(401);
    expect((await look(tech1, own, OTHER_SITE)).status, "other site").toBe(403);
    expect((await call(`/api/reports/${own}/phone`, { cookie: tech1 })).status, "GET").toBe(405);
    expect((await look(tech1, "no-such-report")).status).toBe(404);
    expect(await events("phone-viewed")).toHaveLength(0);
  });
  it("FR-TEC-11: the technician of the job gets the number, the look is logged, and the student can read that it happened", async () => {
    const res = await look(tech1, own);
    expect(res.status).toBe(200);
    expect(res.data).toEqual({ phone: PHONE });
    expect(res.headers.get("cache-control")).toBe("no-store");
    const logged = await events("phone-viewed");
    expect(logged).toHaveLength(1);
    expect(logged[0]).toMatchObject({ actorId: "test-tech1", actorRole: "technician", subjectId: "test-student1", targetType: "report", targetId: own, outcome: "ok" });
    // The entry holds no number.
    expect(JSON.stringify(logged[0]).replace(/\D/g, "")).not.toContain(PHONE.replace(/\D/g, ""));
    // The student reads the entry: that the technician of their report looked, not which person.
    const mine = ((await call("/api/security-events/mine", { cookie: student1 })).data.events as { type: string; by: string; detail: string | null; createdAt: string }[]).filter((e) => e.type === "phone-viewed" && e.createdAt > RUN_STARTED);
    expect(mine).toHaveLength(1);
    expect(mine[0].by).toBe("The technician of your report");
    expect(JSON.stringify(mine[0])).not.toMatch(/test-tech1|Test Technician/);
    // Another student reads nothing about it.
    const others = ((await call("/api/security-events/mine", { cookie: student2 })).data.events as { type: string; createdAt: string }[]).filter((e) => e.type === "phone-viewed" && e.createdAt > RUN_STARTED);
    expect(others).toHaveLength(0);
  });
  it("FR-TEC-11: the student decides: \"in the app\", or no number, closes it at once, with one and the same answer", async () => {
    expect((await profile({ visitNotify: "app" })).status).toBe(200);
    const notAsked = await look(tech1, own);
    expect(notAsked.status).toBe(403);
    expect(notAsked.data.error).toBe(NOT_ASKED);
    expect((await one(tech1, own)).canCall).toBe(false);

    expect((await profile({ visitNotify: "phone", phone: "" })).status).toBe(200);
    const noNumber = await look(tech1, own);
    expect(noNumber.status).toBe(403);
    expect(noNumber.data.error).toBe(NOT_ASKED);
    expect((await one(tech1, own)).canCall).toBe(false);

    // Neither refusal is a look.
    expect(await events("phone-viewed")).toHaveLength(1);
    expect((await profile({ visitNotify: "phone", phone: PHONE })).status).toBe(200);
    expect((await one(tech1, own)).canCall).toBe(true);
  });
  it("FR-TEC-11: an eleventh look by one technician within an hour is refused and logged", async () => {
    // One look was made above. Nine more are allowed.
    for (let n = 2; n <= 10; n++) expect((await look(tech1, own)).status, `look ${n}`).toBe(200);
    const over = await look(tech1, own);
    expect(over.status).toBe(429);
    expect(over.data.error).toMatch(/At most 10 looks at telephone numbers are allowed in an hour/);
    expect(over.data.phone).toBeUndefined();
    expect(await events("phone-viewed")).toHaveLength(10);
    const refused = await events("rate-limited", [Query.equal("targetType", "phone-look")]);
    expect(refused).toHaveLength(1);
    expect(refused[0]).toMatchObject({ actorId: "test-tech1", outcome: "refused" });
    // The limit is the technician's own: another technician is not held up by it.
    expect((await look(tech2, other)).status).toBe(200);
  });
  it("FR-TEC-11: when the repair is finished the number is no longer shown", async () => {
    expect((await patch(tech2, other, { action: "entry-permission", allowed: true })).status).toBe(403);
    expect((await patch(student1, other, { action: "entry-permission", allowed: true })).status).toBe(200);
    expect((await patch(tech2, other, { action: "start", mode: "absence" })).status).toBe(200);
    expect((await patch(tech2, other, { action: "status", status: "resolved" })).status).toBe(200);
    const res = await look(tech2, other);
    expect(res.status).toBe(403);
    expect(res.data.error).toBe("The telephone number is shown only while the repair is not finished.");
    expect((await one(tech2, other)).canCall).toBe(false);
  });
});
