/**
 * Group E of the order of 2026-12-07, item 14: merging duplicate reports,
 * tested against the running application (Appwrite backend). Run with:
 *   npm run test:api -- tests/api/duplicates.test.ts
 *
 * Three reports of test resident student4 (who shares a room with nobody)
 * and one of test resident student3, who lives in the same dormitory, are
 * used and removed afterwards, with their history. Every title carries a
 * word made for this run. One report is assigned to the test technician
 * tech2, started and marked as repaired.
 * Requirements FR-REP-29 and FR-REP-30 (docs/duplicates.md).
 */
import { Query } from "node-appwrite";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { KEPT_NOTE } from "../../lib/duplicates";
import { RUN_STARTED, call, persistently, removeReport, removeTestEvents, signIn, tablesDB } from "./helpers";

const DB = "dfrmms";
const WORD = `Merge${Date.now().toString(36)}`;
let student4 = "", student3 = "", student1 = "", tech2 = "", admin = "", warden = "";
let kept = "", later = "", started = "", fromOther = "";
const created: string[] = [];

type Note = { type: string; title: string; body: string | null };
type Entry = { type: string; from: string | null; to: string | null; note: string | null; actorRole: string | null };
type Info = { candidates: (Record<string, unknown> & { id: string })[]; merged: number; into: { id: string; title: string } | null };
const patch = (cookie: string | undefined, reportId: string, body: Record<string, unknown>, origin?: string) => call(`/api/reports/${reportId}`, { method: "PATCH", cookie, body, origin });
const merge = (cookie: string | undefined, reportId: string, intoId: unknown, origin?: string) => patch(cookie, reportId, { action: "merge", intoId }, origin);
const info = (cookie: string | undefined, reportId: string) => call(`/api/reports/${reportId}/duplicates`, { cookie });
const get = async (cookie: string, reportId: string) => (await call(`/api/reports/${reportId}`, { cookie })).data.report as Record<string, unknown>;
const row = (reportId: string) => tablesDB.getRow({ databaseId: DB, tableId: "fault_reports", rowId: reportId });
const history = async (cookie: string, reportId: string) => (await call(`/api/reports/${reportId}/history`, { cookie })).data.history as Entry[];
const about = async (cookie: string) => ((await call("/api/notifications", { cookie })).data.notifications as Note[]).filter((n) => n.body?.includes(WORD));
const submit = async (title: string, category = "plumbing", cookie = student4) => {
  const res = await call("/api/reports", { method: "POST", cookie, body: { title: `${WORD} ${title}`, category, urgency: "normal", description: "The tap in the room has dripped since this morning.", entryAllowed: true } });
  expect(res.status).toBe(201);
  created.push(res.data.report.id);
  return res.data.report.id as string;
};

beforeAll(async () => {
  [student4, student3, student1, tech2, admin, warden] = await Promise.all([signIn("student4", "student"), signIn("student3", "student"), signIn("student1", "student"), signIn("tech2", "technician"), signIn("admin", "admin"), signIn("warden", "warden")]);
  kept = await submit("tap drips");
  later = await submit("tap still drips");
  started = await submit("lamp flickers", "electrical");
  // Another student of the same dormitory reports the same fault from another room.
  fromOther = await submit("water drips from the tap", "plumbing", student3);
  // Work on one report has started: it can be kept, and it cannot be merged.
  expect((await patch(admin, started, { action: "assign", technicianId: "test-tech2" })).status).toBe(200);
  expect((await patch(tech2, started, { action: "start", mode: "absence" })).status).toBe(200);
});
afterAll(async () => {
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

describe("the reports a duplicate can be merged into", () => {
  it("FR-REP-29: only an administrator gets the list; it has the most likely report first and names no student", async () => {
    for (const [name, cookie] of [["the student", student4], ["technician", tech2], ["warden", warden]] as const) expect((await info(cookie, later)).status, name).toBe(403);
    expect((await info(undefined, later)).status).toBe(401);
    expect((await info(admin, "no-such-report")).status).toBe(404);
    const res = await info(admin, later);
    expect(res.status).toBe(200);
    const found = res.data as Info;
    expect(found.merged).toBe(0);
    expect(found.into).toBeNull();
    const ids = found.candidates.map((c) => c.id);
    expect(ids).toContain(kept);
    expect(ids).toContain(started);
    expect(ids).not.toContain(later);
    // The same room and the same kind of fault comes before the same room alone.
    expect(ids[0]).toBe(kept);
    expect(ids.indexOf(kept)).toBeLessThan(ids.indexOf(started));
    const first = found.candidates[0];
    expect(first).toMatchObject({ samePlace: true, sameCategory: true, category: "plumbing", title: `${WORD} tap drips` });
    expect(Object.keys(first).sort()).toEqual(["area", "bedLetter", "category", "createdAt", "dormitory", "id", "locationType", "roomNumber", "sameCategory", "samePlace", "status", "title"]);
    const mine = JSON.stringify(found.candidates.filter((c) => String(c.title).includes(WORD)));
    expect(/Test Student|test-student4|studentId|dripped since/.test(mine)).toBe(false);
    // A report on which work has started cannot be merged: it is offered nothing.
    expect(((await info(admin, started)).data as Info).candidates).toEqual([]);
  });
});

describe("merging", () => {
  it("FR-REP-29: only an administrator merges, from this site, with a report the server knows", async () => {
    for (const [name, cookie] of [["the student", student4], ["technician", tech2], ["warden", warden]] as const) expect((await merge(cookie, later, kept)).status, name).toBe(403);
    // Another student is refused like every student: the role is checked before the report is read.
    expect((await merge(student1, later, kept)).status).toBe(403);
    expect((await merge(undefined, later, kept)).status).toBe(401);
    expect((await merge(admin, later, kept, "https://evil.example")).status).toBe(403);
    for (const bad of [undefined, null, "", 7, "a b", "x".repeat(40)]) expect((await merge(admin, later, bad)).status, String(bad)).toBe(400);
    expect((await merge(admin, later, "no-such-report")).status).toBe(400);
    const itself = await merge(admin, later, later);
    expect(itself.status).toBe(409);
    expect(itself.data.error).toBe("A report cannot be merged into itself.");
    // Work on it has started: too late to merge it.
    const late = await merge(admin, started, kept);
    expect(late.status).toBe(409);
    expect(late.data.error).toBe("A report can be merged only before work on it has started.");
    expect((await row(later)).status).toBe("open");
    expect((await row(later)).duplicateOfId ?? null).toBeNull();
  });
  it("FR-REP-29: the merged report is closed as a duplicate and remembers the kept one; both get a line in their history; nothing is copied", async () => {
    const before = await row(kept);
    const res = await merge(admin, later, kept);
    expect(res.status).toBe(200);
    expect(res.data.report).toMatchObject({ id: later, status: "closed", closeKind: "duplicate", closeReason: null, duplicateOfId: kept });
    const stored = await row(later);
    expect(stored).toMatchObject({ status: "closed", closeKind: "duplicate", duplicateOfId: kept, title: `${WORD} tap still drips` });
    // The kept report is as it was.
    const after = await row(kept);
    expect(after).toMatchObject({ status: "open", title: before.title, description: before.description });
    expect(after.duplicateOfId ?? null).toBeNull();
    const merged = (await history(admin, later)).filter((e) => e.type === "merged");
    expect(merged).toEqual([expect.objectContaining({ type: "merged", from: "open", to: "closed", actorRole: "admin" })]);
    const keptLines = (await history(admin, kept)).filter((e) => e.type === "merged");
    expect(keptLines).toEqual([expect.objectContaining({ type: "merged", to: "kept", note: KEPT_NOTE, actorRole: "admin" })]);
    expect(KEPT_NOTE).not.toContain(WORD);
  });
  it("FR-REP-29: the student is told at once, with nothing about the other report", async () => {
    const told = (await about(student4)).filter((n) => n.type === "fault-merged");
    expect(told).toHaveLength(1);
    expect(told[0].title).toBe("Your report was merged into an earlier one");
    expect(told[0].body).toContain(`${WORD} tap still drips`);
    expect(told[0].body).not.toContain(`"${WORD} tap drips"`);
  });
  it("FR-REP-30: only an administrator sees which report it was merged into, and how many were merged into one", async () => {
    expect((await get(admin, later)).duplicateOfId).toBe(kept);
    const own = await get(student4, later);
    expect(own).toMatchObject({ status: "closed", closeKind: "duplicate" });
    expect(own.duplicateOfId ?? null).toBeNull();
    // A warden who may see the report does not get it either.
    const forWarden = (await call(`/api/reports/${later}`, { cookie: warden })).data?.report as Record<string, unknown> | undefined;
    expect(forWarden?.duplicateOfId ?? null).toBeNull();
    expect(((await info(admin, kept)).data as Info).merged).toBe(1);
    expect(((await info(admin, later)).data as Info).into).toEqual({ id: kept, title: `${WORD} tap drips` });
    // A duplicate is not kept, and nothing is merged twice.
    const again = await merge(admin, later, started);
    expect(again.status).toBe(409);
    const into = await merge(admin, kept, later);
    expect(into.status).toBe(409);
    expect(into.data.error).toBe("The report to keep must still be unfinished.");
  });
  it("FR-REP-30: when the kept report is marked as repaired, the student of a merged report is told, and nobody is told twice", async () => {
    // The report of the other student is merged into the same one.
    expect((await merge(admin, fromOther, kept)).status).toBe(200);
    expect(((await info(admin, kept)).data as Info).merged).toBe(2);
    expect((await about(student3)).filter((n) => n.type === "fault-merged")).toHaveLength(1);
    expect((await patch(admin, kept, { action: "assign", technicianId: "test-tech2" })).status).toBe(200);
    expect((await patch(tech2, kept, { action: "start", mode: "absence" })).status).toBe(200);
    expect((await about(student3)).filter((n) => n.type === "fault-duplicate-repaired")).toHaveLength(0);
    expect((await patch(tech2, kept, { action: "status", status: "resolved" })).status).toBe(200);
    const told = (await about(student3)).filter((n) => n.type === "fault-duplicate-repaired");
    expect(told).toHaveLength(1);
    expect(told[0].title).toBe("The fault you reported was repaired");
    expect(told[0].body).toContain(`${WORD} water drips from the tap`);
    expect(told[0].body).not.toContain(`${WORD} tap drips`);
    // student4 sent the kept report and a merged one: the message about the repair of their own report is the only one.
    expect((await about(student4)).filter((n) => n.type === "fault-duplicate-repaired")).toHaveLength(0);
  });
  it("FR-UX-12: the student of a merged report was also told when the kept report got a technician, with the title of their own report only", async () => {
    // The kept report was given to a technician in the test above (the "partly" rows of 11 December 2026, item 8).
    const told = (await about(student3)).filter((n) => n.type === "fault-duplicate-assigned");
    expect(told).toHaveLength(1);
    expect(told[0].body).toContain(`${WORD} water drips from the tap`);
    expect(told[0].body).not.toContain(`${WORD} tap drips`);
    // Nothing more was sent for the start of the work: only a technician, a planned visit and a closing are told.
    expect((await about(student3)).filter((n) => n.type.startsWith("fault-duplicate-")).map((n) => n.type).sort()).toEqual(["fault-duplicate-assigned", "fault-duplicate-repaired"]);
  });
  it("FR-REP-30: a merged report that is opened again is a report of its own again", async () => {
    const res = await patch(admin, later, { action: "status", status: "open" });
    expect(res.status).toBe(200);
    expect(res.data.report).toMatchObject({ status: "open", closeKind: null, duplicateOfId: null });
    expect((await row(later)).duplicateOfId ?? null).toBeNull();
    // The report of the other student is still merged into the kept one.
    expect(((await info(admin, kept)).data as Info).merged).toBe(1);
  });
});
