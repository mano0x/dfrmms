/**
 * Group E of the order of 2026-12-07, item 20: the technician's photo of the
 * finished repair, tested against the running application (Appwrite
 * backend). Run with:
 *   npm run test:api -- tests/api/completion-photo.test.ts
 *
 * Two reports of test resident student4 (who shares a room with nobody) are
 * used and removed afterwards, with their history. One is assigned to the
 * test technician tech2, started and marked as repaired. The pictures the
 * test technicians upload are removed afterwards.
 * Requirement FR-TEC-13 (docs/completion-photo.md).
 */
import { Query } from "node-appwrite";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { COMPLETION_PHOTOS_PER_REPORT, COMPLETION_PHOTO_MARK, NOT_NOW_MESSAGE, NOT_YOUR_JOB_MESSAGE } from "../../lib/completion-photo";
import { PNG, RUN_STARTED, call, persistently, removePhoto, removeReport, removeTestEvents, signIn, tablesDB } from "./helpers";

const DB = "dfrmms";
const WORD = `Photo${Date.now().toString(36)}`;
let student4 = "", student1 = "", tech1 = "", tech2 = "", admin = "";
let job = "", waiting = "";
const created: string[] = [];
const uploaded: string[] = [];

type Note = { type: string; title: string; body: string | null };
type Entry = { type: string; from: string | null; to: string | null; note: string | null; actorRole: string | null };
const patch = (cookie: string | undefined, reportId: string, body: Record<string, unknown>, origin?: string) => call(`/api/reports/${reportId}`, { method: "PATCH", cookie, body, origin });
const attach = (cookie: string | undefined, reportId: string, photoFileId: unknown, origin?: string) => patch(cookie, reportId, { action: "completion-photo", photoFileId }, origin);
const get = async (cookie: string, reportId: string) => (await call(`/api/reports/${reportId}`, { cookie })).data.report as Record<string, unknown>;
const row = (reportId: string) => tablesDB.getRow({ databaseId: DB, tableId: "fault_reports", rowId: reportId });
const history = async (cookie: string, reportId: string) => (await call(`/api/reports/${reportId}/history`, { cookie })).data.history as Entry[];
const about = async (cookie: string) => ((await call("/api/notifications", { cookie })).data.notifications as Note[]).filter((n) => n.body?.includes(WORD));
const upload = async (cookie: string) => {
  const form = new FormData();
  form.append("photo", new Blob([PNG as BlobPart], { type: "image/png" }), "repair.png");
  const res = await call("/api/photos", { method: "POST", cookie, form });
  expect(res.status).toBe(201);
  uploaded.push(res.data.photoFileId);
  return res.data.photoFileId as string;
};
const submit = async (title: string) => {
  const res = await call("/api/reports", { method: "POST", cookie: student4, body: { title: `${WORD} ${title}`, category: "plumbing", urgency: "normal", description: "The tap in the room has dripped since this morning.", entryAllowed: true } });
  expect(res.status).toBe(201);
  created.push(res.data.report.id);
  return res.data.report.id as string;
};

beforeAll(async () => {
  [student4, student1, tech1, tech2, admin] = await Promise.all([signIn("student4", "student"), signIn("student1", "student"), signIn("tech1", "technician"), signIn("tech2", "technician"), signIn("admin", "admin")]);
  job = await submit("tap drips");
  waiting = await submit("radiator is cold");
  for (const reportId of [job, waiting]) expect((await patch(admin, reportId, { action: "assign", technicianId: "test-tech2" })).status).toBe(200);
  // Work on one of them has started; the other still waits for the visit.
  expect((await patch(tech2, job, { action: "start", mode: "absence" })).status).toBe(200);
});
afterAll(async () => {
  await persistently(async () => {
    for (const reportId of created) {
      await tablesDB.deleteRow({ databaseId: DB, tableId: "visit_codes", rowId: reportId }).catch(() => {});
      await removeReport(reportId);
    }
  });
  await persistently(async () => {
    for (const fileId of uploaded) await removePhoto(fileId);
  });
  await persistently(async () => {
    for (let round = 0; round < 10; round++) {
      const { rows } = await tablesDB.listRows({ databaseId: DB, tableId: "notifications", queries: [Query.greaterThan("createdAt", RUN_STARTED), Query.contains("body", WORD), Query.limit(100)] });
      if (!rows.length) break;
      for (const n of rows) await tablesDB.deleteRow({ databaseId: DB, tableId: "notifications", rowId: n.$id }).catch(() => {});
    }
  });
  await persistently(() => removeTestEvents(RUN_STARTED));
});

describe("the photo of the finished repair", () => {
  it("FR-TEC-13: only the technician of the job adds it, from this site, and only a picture they uploaded themself", async () => {
    const own = await upload(tech2);
    const others = await upload(tech1);
    expect((await attach(undefined, job, own)).status).toBe(401);
    expect((await attach(tech2, job, own, "https://evil.example")).status).toBe(403);
    // The student of the report and the office may see the report, and are not its technician.
    for (const [name, cookie] of [["the student", student4], ["administrator", admin]] as const) {
      const res = await attach(cookie, job, own);
      expect(res.status, name).toBe(403);
      expect(res.data.error, name).toBe(NOT_YOUR_JOB_MESSAGE);
    }
    // Another technician and another student do not know of the report at all.
    for (const [name, cookie] of [["another technician", tech1], ["another student", student1]] as const) expect((await attach(cookie, job, own)).status, name).toBe(404);
    for (const bad of [undefined, null, "", 7, "a b", "x".repeat(40)]) expect((await attach(tech2, job, bad)).status, String(bad)).toBe(400);
    expect((await attach(tech2, job, "no-such-file")).status).toBe(400);
    // A picture another technician uploaded.
    const foreign = await attach(tech2, job, others);
    expect(foreign.status).toBe(403);
    expect(foreign.data.error).toBe("That photo was not uploaded by you.");
    expect((await row(job)).completionPhotoId ?? null).toBeNull();
  });
  it("FR-TEC-13: not before the work has started", async () => {
    const res = await attach(tech2, waiting, uploaded[0]);
    expect(res.status).toBe(409);
    expect(res.data.error).toBe(NOT_NOW_MESSAGE);
    expect((await row(waiting)).completionPhotoId ?? null).toBeNull();
  });
  it("FR-TEC-13: while the work is in progress the photo is attached, the history has a line of its own, and only the student is told", async () => {
    const photo = uploaded[0];
    // Not attached yet: nobody is served the file.
    expect((await call(`/api/photos/${photo}`, { cookie: tech2 })).status).toBe(404);
    const res = await attach(tech2, job, photo);
    expect(res.status).toBe(200);
    expect(res.data.report).toMatchObject({ id: job, status: "in-progress", completionPhotoId: photo });
    expect((await row(job)).completionPhotoId).toBe(photo);
    const lines = (await history(admin, job)).filter((e) => e.type === "note" && e.to === COMPLETION_PHOTO_MARK);
    expect(lines).toEqual([expect.objectContaining({ type: "note", to: COMPLETION_PHOTO_MARK, actorRole: "technician" })]);
    // Sending the same picture again changes nothing.
    expect((await attach(tech2, job, photo)).status).toBe(200);
    expect((await history(admin, job)).filter((e) => e.to === COMPLETION_PHOTO_MARK)).toHaveLength(1);
    const told = (await about(student4)).filter((n) => n.type === "fault-repair-photo");
    expect(told).toHaveLength(1);
    expect(told[0].title).toBe("A photo of the finished repair was added");
    expect((await about(tech2)).filter((n) => n.type === "fault-repair-photo" || n.type === "fault-note")).toHaveLength(0);
  });
  it("FR-TEC-13: whoever may see the report is served the photo, and nobody else", async () => {
    const photo = uploaded[0];
    for (const [name, cookie] of [["the student", student4], ["the technician", tech2], ["administrator", admin]] as const) {
      const res = await call(`/api/photos/${photo}`, { cookie });
      expect(res.status, name).toBe(200);
      expect(res.headers.get("content-type"), name).toBe("image/png");
      expect(Array.from(res.bytes!.slice(0, 8)), name).toEqual(Array.from(PNG.slice(0, 8)));
    }
    for (const [name, cookie] of [["another technician", tech1], ["another student", student1]] as const) expect((await call(`/api/photos/${photo}`, { cookie })).status, name).toBe(404);
    expect((await call(`/api/photos/${photo}`)).status).toBe(401);
    expect((await get(student4, job)).completionPhotoId).toBe(photo);
  });
  it("FR-TEC-13: the photo can be replaced after the work is marked as done, five times in all, and not once the report is closed", async () => {
    expect((await patch(tech2, job, { action: "status", status: "resolved" })).status).toBe(200);
    let last = "";
    for (let n = 2; n <= COMPLETION_PHOTOS_PER_REPORT; n++) {
      last = await upload(tech2);
      const res = await attach(tech2, job, last);
      expect(res.status, `photo ${n}`).toBe(200);
      expect(res.data.report).toMatchObject({ status: "resolved", completionPhotoId: last });
    }
    expect((await history(admin, job)).filter((e) => e.to === COMPLETION_PHOTO_MARK)).toHaveLength(COMPLETION_PHOTOS_PER_REPORT);
    const sixth = await attach(tech2, job, await upload(tech2));
    expect(sixth.status).toBe(429);
    expect((await row(job)).completionPhotoId).toBe(last);
    // The student confirms the repair: the report is closed, and the photo stays as it is.
    expect((await patch(student4, job, { action: "confirm" })).status).toBe(200);
    const closed = await attach(tech2, job, uploaded[0]);
    expect(closed.status).toBe(409);
    expect(closed.data.error).toBe(NOT_NOW_MESSAGE);
    expect((await get(student4, job)).completionPhotoId).toBe(last);
  });
});
