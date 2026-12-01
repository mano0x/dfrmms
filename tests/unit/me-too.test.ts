import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import type { Actor } from "../../lib/access";
import { FAULT_AREA_VALUES } from "../../lib/fault-location";
import { STATUS_VALUES } from "../../lib/maintenance";
import {
  JOINED_LIST_LIMIT, ME_TOO_PER_HOUR, ME_TOO_WINDOW_MS, SHARED_LIST_LIMIT, followerStatusKey, joinProblem, joinState, joinedCountKey, listedFor, meTooLimitProblem,
  meTooWindowStart, sharedAreaSchema, sharedView, type SharedSource,
} from "../../lib/me-too";
import { en, type MessageKey } from "../../lib/messages/en";
import { lt } from "../../lib/messages/lt";
import { notificationsForChanges, type ReportParties } from "../../lib/report-notifications";
import { SETTINGS } from "../../lib/settings";

/**
 * Phase 4 of the upgrade, Step C: "Me too" for reports about shared areas
 * (docs/me-too.md). Requirements FR-REP-17 to FR-REP-20.
 */
/** A file of the project as text, with the line endings of every computer read as one. */
const read = (path: string): string => readFileSync(path, "utf8").replace(/\r\n/g, "\n");
const page = read("app/student/screen.tsx");
const formPart = page.slice(page.indexOf("{/* Submit */}"), page.indexOf("{/* History */}"));
const minePart = page.slice(page.indexOf("{/* History */}"));
const box = read("components/SharedReports.tsx");
const panel = read("components/QueueReport.tsx");
const server = read("lib/server/me-too.ts");
const followers = read("lib/server/followers.ts");
const reports = read("lib/server/reports.ts");
const listRoute = read("app/api/reports/shared/route.ts");
const joinRoute = read("app/api/reports/[id]/me-too/route.ts");
const setup = read("scripts/appwrite-setup.mjs");
const between = (text: string, from: string, to: string) => text.slice(text.indexOf(from), text.indexOf(to, text.indexOf(from)));

const student: Actor = { id: "s2", name: "Other Student", role: "student" };
const owner: Actor = { id: "s1", name: "Asta Student", role: "student" };
const admin: Actor = { id: "a1", name: "Ona Admin", role: "admin" };
const technician: Actor = { id: "t1", name: "Tomas Technician", role: "technician" };
const warden: Actor = { id: "w1", name: "Vida Warden", role: "warden" };
const report = (over: Partial<SharedSource> = {}): SharedSource => ({
  id: "r1", title: "The kitchen sink is blocked", category: "plumbing", status: "open", studentId: "s1", dormitoryId: "d1", locationType: "shared", area: "kitchen",
  createdAt: "2026-12-01T08:00:00.000Z", ...over,
});

/* ------------------------------------------------------------------ */

describe("the reports already open for a shared area", () => {
  it("FR-REP-17: a report is listed for a student of the same dormitory who chose the same area, while it is not finished", () => {
    expect(listedFor(report(), "d1", "kitchen")).toBe(true);
    for (const status of ["assigned", "in-progress"]) expect(listedFor(report({ status }), "d1", "kitchen"), status).toBe(true);
    for (const status of ["resolved", "closed"]) expect(listedFor(report({ status }), "d1", "kitchen"), status).toBe(false);
  });
  it("FR-REP-17: another dormitory, another area, a fault in a room and a report without a stored dormitory are never listed", () => {
    expect(listedFor(report(), "d2", "kitchen")).toBe(false);
    expect(listedFor(report(), "d1", "laundry")).toBe(false);
    expect(listedFor(report({ locationType: "room", area: null }), "d1", "kitchen")).toBe(false);
    expect(listedFor(report({ locationType: "bed", area: null }), "d1", "kitchen")).toBe(false);
    expect(listedFor(report({ locationType: null, area: null }), "d1", "kitchen")).toBe(false);
    expect(listedFor(report({ dormitoryId: null }), "d1", "kitchen")).toBe(false);
    // A student without a room today has no dormitory whose reports they may see.
    expect(listedFor(report(), null, "kitchen")).toBe(false);
    expect(listedFor(report({ dormitoryId: null }), null, "kitchen")).toBe(false);
  });
  it("FR-REP-17: what another student gets is the title, the category, the status, the area and the day; nothing names a person", () => {
    const view = sharedView(report(), "s2", false, 2);
    expect(Object.keys(view).sort()).toEqual(["area", "category", "createdAt", "id", "joined", "joinedCount", "mine", "status", "title"]);
    expect(view).toEqual({ id: "r1", title: "The kitchen sink is blocked", category: "plumbing", status: "open", area: "kitchen", createdAt: "2026-12-01T08:00:00.000Z", mine: false, joined: false, joinedCount: 2 });
    // The owner's account ID is used only to answer "is it mine?" and is not in the answer.
    expect(JSON.stringify(view)).not.toContain("s1");
    expect(sharedView(report(), "s1", false, 0).mine).toBe(true);
    // The type the server builds from has no description, no photo, no name and no technician.
    const source = between(server, "const toSource", "});");
    for (const field of ["description", "photoFileId", "studentName", "assignedTo", "roomNumber", "priority", "entryAllowed"]) expect(source, field).not.toContain(field);
  });
  it("FR-REP-17: only one of the shared areas of the settings file can be asked for", () => {
    for (const area of FAULT_AREA_VALUES) expect(sharedAreaSchema.safeParse(area).success, area).toBe(true);
    for (const bad of ["room", "bed", "KITCHEN", "", null, undefined, 5, "kitchen' OR 1=1"]) expect(sharedAreaSchema.safeParse(bad).success, String(bad)).toBe(false);
  });
  it("FR-REP-17: the dormitory comes from the student's stay in the server's records, and the rule is asked again for every row", () => {
    const list = between(server, "export async function listSharedReports", "export async function listJoinedReports");
    expect(list).toContain("const dormitoryId = await currentDormitoryId(actor.id);");
    expect(list).toContain("if (!dormitoryId) return [];");
    expect(list).toContain("Query.equal(\"dormitoryId\", dormitoryId), Query.equal(\"locationType\", \"shared\"), Query.equal(\"area\", area.data),");
    expect(list).toContain("Query.equal(\"status\", [\"open\", \"assigned\", \"in-progress\"])");
    expect(list).toContain(".filter((report) => listedFor(report, dormitoryId, area.data))");
    expect(list).toContain("Query.limit(SHARED_LIST_LIMIT)");
    expect(SHARED_LIST_LIMIT).toBe(20);
    // The request can name an area and nothing else: no dormitory, no student.
    expect(listRoute).toContain("requireCaller(request, [\"student\"])");
    expect(listRoute.match(/params\.get\("([a-z]+)"\)/g)).toEqual(["params.get(\"joined\")", "params.get(\"area\")"]);
    expect(listRoute).not.toMatch(/export async function (POST|PATCH|PUT|DELETE)/);
  });
  it("FR-REP-17: the form shows the list only when a shared area is chosen, and says what other students can see", () => {
    expect(formPart).toContain("{form.location === \"shared\" && form.area && <SharedReports key={form.area} area={form.area}");
    expect(box).toContain("<p className=\"mt-3 text-xs text-ink-2\">{t(\"metoo.visible\")}</p>");
    expect(en["metoo.visible"]).toContain("They never see who sent it.");
    expect(box).toContain("<ul aria-label={t(\"metoo.list\")}");
    expect(box).toContain("{t(\"metoo.empty\")}");
    // A list that cannot be loaded does not stop the student from sending a report.
    expect(en["metoo.failed"]).toContain("You can still send your report.");
  });
});

/* ------------------------------------------------------------------ */

describe("joining a report", () => {
  it("FR-REP-18: a student joins an unfinished report about a shared area of their own dormitory that somebody else sent", () => {
    expect(joinProblem(student, report(), "d1")).toBeNull();
    for (const status of ["assigned", "in-progress"]) expect(joinProblem(student, report({ status }), "d1"), status).toBeNull();
  });
  it("FR-REP-18: a report the student may not know of is answered \"not found\": another dormitory, a room, no dormitory", () => {
    const hidden = { kind: "hidden", message: "Report not found." };
    expect(joinProblem(student, report(), "d2")).toEqual(hidden);
    expect(joinProblem(student, report({ locationType: "room", area: null }), "d1")).toEqual(hidden);
    expect(joinProblem(student, report({ locationType: "bed", area: null }), "d1")).toEqual(hidden);
    expect(joinProblem(student, report({ dormitoryId: null }), "d1")).toEqual(hidden);
    expect(joinProblem(student, report(), null)).toEqual(hidden);
    // Also when it is finished: nothing is said about a report of another dormitory.
    expect(joinProblem(student, report({ status: "closed" }), "d2")).toEqual(hidden);
  });
  it("FR-REP-18: nobody joins their own report, a finished report, or as anything but a student", () => {
    expect(joinProblem(owner, report(), "d1")).toMatchObject({ kind: "refused" });
    expect(joinProblem(owner, report(), "d1")?.message).toContain("your own report");
    for (const status of ["resolved", "closed"]) {
      expect(joinProblem(student, report({ status }), "d1"), status).toMatchObject({ kind: "refused" });
      expect(joinProblem(student, report({ status }), "d1")?.message, status).toContain("already repaired or closed");
    }
    for (const other of [admin, technician, warden]) expect(joinProblem(other, report(), "d1"), other.role).toEqual({ kind: "refused", message: "Only residents can join a report." });
  });
  it("FR-REP-18: \"Me too\" has an hourly limit from the settings file", () => {
    expect(ME_TOO_PER_HOUR).toBe(SETTINGS.meTooPerHour);
    expect(Number.isInteger(SETTINGS.meTooPerHour) && SETTINGS.meTooPerHour > 0).toBe(true);
    expect(meTooLimitProblem(SETTINGS.meTooPerHour - 1)).toBeNull();
    expect(meTooLimitProblem(SETTINGS.meTooPerHour)).toBe(`You can press "Me too" at most ${SETTINGS.meTooPerHour} times in one hour. Please try again later.`);
    expect(ME_TOO_WINDOW_MS).toBe(60 * 60 * 1000);
    expect(meTooWindowStart(new Date("2026-12-01T10:00:00.000Z"))).toBe("2026-12-01T09:00:00.000Z");
  });
  it("FR-REP-18: the server takes who joins from the session and where they live from its records; the request has no body that matters", () => {
    const join = between(server, "export async function joinReport", "export async function joinedCountFor");
    expect(join).toContain("export async function joinReport(actor: Actor, reportId: string, request?: Request)");
    expect(join).not.toMatch(/\bbody\b/);
    expect(join).toContain("const dormitoryId = await currentDormitoryId(actor.id);");
    expect(join).toContain("const problem = joinProblem(actor, report, dormitoryId);");
    expect(join).toContain("if (problem) throw new HttpError(problem.kind === \"hidden\" ? 404 : 403, problem.message);");
    expect(join).toContain("data: { reportId, followerId: actor.id, dormitoryId, createdAt: new Date().toISOString() }");
    expect(joinRoute).toContain("return ok(await joinReport(guard.caller, (await params).id, request), 201);");
    expect(joinRoute).not.toContain("readJson");
  });
  it("FR-REP-18: joining twice changes nothing, the limit is counted under a lock, and a refusal is recorded", () => {
    const join = between(server, "export async function joinReport", "export async function joinedCountFor");
    expect(join).toContain("return oneAtATime(\"me-too\", actor.id, async () => {");
    expect(join).toContain("if ((await joinedAmong(actor.id, [reportId])).has(reportId)) return { joined: true as const, joinedCount: await followerCount(reportId) };");
    expect(join).toContain("Query.equal(\"followerId\", actor.id), Query.greaterThan(\"createdAt\", meTooWindowStart())");
    expect(join).toContain("type: \"rate-limited\", outcome: \"refused\"");
    expect(join).toContain("throw new HttpError(429, over);");
    // The database itself refuses a second row for the same student and report.
    expect(between(setup, "id: \"report_followers\"", "},\n  {")).toContain("{ key: \"follower_unique\", type: TablesDBIndexType.Unique, columns: [\"reportId\", \"followerId\"] }");
    expect(join).toContain("if (!isConflict(err)) throw err;");
  });
  it("FR-REP-18: only students join, and no route or code changes or removes a join", () => {
    expect(joinRoute).toMatch(/export async function POST[\s\S]*requireCaller\(request, \["student"\]\)/);
    expect(joinRoute).not.toMatch(/export async function (PATCH|PUT|DELETE)/);
    for (const text of [server, followers, reports]) expect(text).not.toMatch(/(updateRow|deleteRow|upsertRow)\(\{\s*\.\.\.followerTable/);
    expect(server.match(/createRow\(\{ \.\.\.followerTable/g)).toHaveLength(1);
  });
  it("FR-REP-18: the form offers \"Me too\" for a report of somebody else, and says so for the student's own and for one already joined", () => {
    expect(joinState({ mine: false, joined: false })).toBe("can-join");
    expect(joinState({ mine: false, joined: true })).toBe("joined");
    expect(joinState({ mine: true, joined: false })).toBe("mine");
    expect(joinState({ mine: true, joined: true })).toBe("mine");
    expect(box).toContain("{state === \"can-join\" ? (");
    expect(box).toContain("aria-label={t(\"metoo.button.label\", { title: report.title })}");
    expect(box).toContain("{t(state === \"mine\" ? \"metoo.mine\" : \"metoo.joined\")}");
    expect(box).toContain("{done && <div className=\"mt-3\"><Alert tone=\"success\">{t(\"metoo.done\")}</Alert></div>}");
    expect(en["metoo.done"]).toContain("You do not need to send a new report.");
  });
});

/* ------------------------------------------------------------------ */

describe("how many joined", () => {
  it("FR-REP-19: the number is counted from the rows each time; no counter is stored with the report", () => {
    expect(followers).toContain("return (await adminServices().tablesDB.listRows({ ...followerTable, queries: [Query.equal(\"reportId\", reportId), Query.limit(1)] })).total;");
    expect(between(setup, "id: \"fault_reports\"", "indexes:")).not.toMatch(/joined|follower/i);
    expect(sharedView(report(), "s2", false, 3).joinedCount).toBe(3);
    expect(sharedView(report(), "s2", false, -1).joinedCount).toBe(0);
    expect(sharedView(report(), "s2", false, 2.9).joinedCount).toBe(2);
  });
  it("FR-REP-19: staff who may see the report get the number and never names; a student gets no such answer", () => {
    expect(joinRoute).toMatch(/export async function GET[\s\S]*requireCaller\(request, \["admin", "technician"\]\)/);
    const count = server.slice(server.indexOf("export async function joinedCountFor"));
    expect(count).toContain("await getReportFor(actor, reportId);");
    expect(count).toContain("return followerCount(reportId);");
    expect(joinRoute).toContain("return ok({ joinedCount: await joinedCountFor(guard.caller, (await params).id) });");
    // Who joined leaves the database through one function only, and that function is used for notifications alone:
    // neither the routes nor the module behind them call it.
    expect(followers.match(/export async function \w+/g)).toEqual(["export async function followerIdsOf", "export async function followerCount"]);
    for (const text of [server, listRoute, joinRoute]) expect(text).not.toContain("followerIdsOf");
    expect(reports.match(/followerIdsOf\(/g)).toHaveLength(1);
    // What the routes answer: reports in the short form, or a number.
    expect(listRoute.match(/return ok\(\{ reports: /g)).toHaveLength(2);
    expect(joinRoute.match(/return ok\(/g)).toHaveLength(2);
  });
  it("FR-REP-19: the panel of the reports queue shows the number for a report about a shared area, in words", () => {
    expect(panel).toContain("const shared = isSharedArea(report);");
    expect(panel).toContain("fetchJoinedCount(report.id).then((count) => active && setJoinedCount(count)).catch(() => {});");
    expect(panel).toContain("{shared && (");
    expect(panel).toContain("joinedCount === null ? \"—\" : joinedCount === 0 ? t(\"queue.joined.none\") : t(joinedCount === 1 ? \"queue.joined.one\" : \"queue.joined.many\", { count: joinedCount })");
    expect(joinedCountKey(1)).toBe("metoo.count.one");
    for (const n of [0, 2, 17]) expect(joinedCountKey(n)).toBe("metoo.count.many");
  });
});

/* ------------------------------------------------------------------ */

describe("who is told, and what a student sees of the reports they joined", () => {
  const parties = (status: string, over: Partial<ReportParties> = {}): ReportParties => ({
    title: "The kitchen sink is blocked", studentId: "s1", dormitory: "Dormitory A", roomNumber: "204", locationType: "shared", area: "kitchen", assignedToId: "t1", status, ...over,
  });
  const told = (list: { userId: string }[]) => list.map((o) => o.userId).sort();

  it("FR-REP-20: everyone who joined is told when the status changes, with the report's title and place and nobody's name", () => {
    const out = notificationsForChanges([{ type: "status", from: "open", to: "assigned" }], parties("open"), parties("assigned"), "a1", [], ["s2", "s3"]);
    expect(told(out)).toEqual(["s1", "s2", "s3", "t1"]);
    const forFollower = out.find((o) => o.userId === "s2")!.message;
    expect(forFollower).toEqual({ type: "fault-joined", title: "A report you joined has changed", body: '"The kitchen sink is blocked" in Dormitory A, kitchen (shared area) is now with a technician.', link: "/student" });
    expect(JSON.stringify(out.filter((o) => ["s2", "s3"].includes(o.userId)))).not.toMatch(/Asta|s1|room 204/);
  });
  it("FR-REP-20: whatever kind of change moved the status, they are told; a change that leaves the status is not for them", () => {
    // Work started through a visit: the entry is not of the kind "status", but the status changed.
    const started = notificationsForChanges([{ type: "visit-verified", from: "assigned", to: "in-progress" }], parties("assigned"), parties("in-progress"), "t1", [], ["s2"]);
    expect(started.find((o) => o.userId === "s2")?.message.body).toContain("is now being repaired.");
    const closed = notificationsForChanges([{ type: "confirmed", from: "resolved", to: "closed" }], parties("resolved"), parties("closed"), "s1", [], ["s2"]);
    expect(closed.find((o) => o.userId === "s2")?.message.body).toContain("is now closed.");
    // A note, a new priority or a planned visit do not change the status.
    for (const type of ["note", "priority", "visit-planned"] as const) {
      const out = notificationsForChanges([{ type, from: null, to: "2026-12-02T12:30:00.000Z" }], parties("assigned"), parties("assigned"), "a1", [], ["s2"]);
      expect(out.some((o) => o.userId === "s2"), type).toBe(false);
    }
    // Without a status on both sides nothing can be said about a change, and nothing is.
    const unknown = notificationsForChanges([{ type: "status", from: "open", to: "assigned" }], parties("open", { status: undefined }), parties("assigned"), "a1", [], ["s2"]);
    expect(unknown.some((o) => o.userId === "s2")).toBe(false);
  });
  it("FR-REP-20: each person is told once, and never about their own action", () => {
    const out = notificationsForChanges([{ type: "status", from: "in-progress", to: "resolved" }], parties("in-progress"), parties("resolved"), "t1", [], ["s2", "s2", "t1"]);
    expect(out.filter((o) => o.userId === "s2")).toHaveLength(1);
    expect(out.some((o) => o.userId === "t1")).toBe(false);
    // Nobody joined: the list of people told is as it was before this step.
    const before = notificationsForChanges([{ type: "status", from: "in-progress", to: "resolved" }], parties("in-progress"), parties("resolved"), "t1");
    expect(told(before)).toEqual(["s1"]);
  });
  it("FR-REP-20: every status has plain words for a student who joined, and \"repaired\" never asks them to confirm", () => {
    for (const status of STATUS_VALUES) {
      const out = notificationsForChanges([{ type: "status", from: "open", to: status }], parties("open-before"), parties(status), "a1", [], ["s2"]);
      const body = out.find((o) => o.userId === "s2")!.message.body;
      expect(body, status).not.toMatch(/undefined|null|confirm/);
      const key = followerStatusKey(status);
      expect(key, status).not.toBeNull();
      expect(en[key as MessageKey], status).not.toMatch(/confirm/i);
      expect(lt[key as MessageKey], status).toBeTruthy();
    }
    expect(followerStatusKey("resolved")).toBe("steps.repaired");
    expect(followerStatusKey("something-new")).toBeNull();
  });
  it("FR-REP-20: the server reads who joined only when the status of a shared-area report changes, and a failed read never stops the change", () => {
    expect(reports).toContain("const followers = after.status !== report.status && isSharedArea(report) ? await followerIdsOf(report.id) : [];");
    expect(reports).toContain("const messages = notificationsForChanges(entries, report, after, actor.id, administrators, followers);");
    const ids = between(followers, "export async function followerIdsOf", "\n}\n");
    expect(ids).toContain("} catch (err) {");
    expect(ids).toContain("return [];");
  });
  it("FR-REP-20: \"My reports\" lists the reports the student joined in the short form, and offers nothing to open", () => {
    const joined = between(server, "export async function listJoinedReports", "export async function joinReport");
    expect(joined).toContain("Query.equal(\"followerId\", actor.id), Query.orderDesc(\"createdAt\"), Query.limit(JOINED_LIST_LIMIT)");
    expect(joined).toContain("sharedView(report, actor.id, true, counts[index])");
    expect(JOINED_LIST_LIMIT).toBe(50);
    const section = between(minePart, "{joinedReports.length > 0 && (", "</section>");
    expect(section).toContain("{t(\"mine.joined.title\")}");
    expect(section).toContain("<SharedReportLine report={r} />");
    expect(section).not.toMatch(/<button|onClick|openReport/);
    // The full report of another student stays closed to them: the rule for seeing a report is unchanged.
    // (Since Phase 5, Step A the rule also names the warden of the report's dormitory, and since Step B a technician
    // sees only the reports assigned to them. For a student it is what it was: the owner.)
    expect(read("lib/access.ts")).toContain("return actor.role === \"admin\" || isAssignedTechnician(actor, report) || isOwner(actor, report) || isWardenOfReport(actor, report);");
  });
});

/* ------------------------------------------------------------------ */

describe("the database and the words of \"Me too\"", () => {
  it("FR-REP-18: one new table holds who joined which report; it is added to, and nothing existing is changed", () => {
    const table = between(setup, "id: \"report_followers\"", "},\n  {");
    for (const column of ["text(\"reportId\", 36, true)", "text(\"followerId\", 36, true)", "text(\"dormitoryId\", 36)", "date(\"createdAt\", true)"]) expect(table, column).toContain(column);
    expect(read("lib/appwrite/config.ts")).toContain("reportFollowers: \"report_followers\",");
  });
  it("FR-REP-17: no English is written into the list, and every text has a Lithuanian draft that is not the English text", () => {
    expect(box).not.toMatch(/(label|placeholder|title|aria-label|alt)="[A-Za-z]/);
    expect(box).not.toMatch(/>\s*[A-Z][a-z]+ [a-z]+[^<{]*</);
    expect(box).toContain("useWords()");
    expect(box).not.toMatch(/(red|orange|amber|yellow|green|blue)-\d/);
    const keys = (Object.keys(en) as MessageKey[]).filter((key) => key.startsWith("metoo.") || key.startsWith("mine.joined.") || key.startsWith("queue.joined"));
    expect(keys.length).toBe(21);
    for (const key of keys) {
      expect(lt[key], key).toBeTruthy();
      if (en[key].length > 6) expect(lt[key], key).not.toBe(en[key]);
    }
  });
});
