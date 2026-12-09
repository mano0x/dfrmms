import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import type { Actor } from "../../lib/access";
import {
  COMPLETION_PHOTOS_PER_REPORT, COMPLETION_PHOTO_MARK, NOT_NOW_MESSAGE, NOT_YOUR_JOB_MESSAGE, canAddCompletionPhoto, completionPhotoLimitProblem, completionPhotoOpen,
  completionPhotoSchema, isCompletionPhotoEntry,
} from "../../lib/completion-photo";
import { describeEntry } from "../../lib/history-words";
import { en, placeholdersOf, type MessageKey } from "../../lib/messages/en";
import { lt } from "../../lib/messages/lt";
import { notificationsForChanges } from "../../lib/report-notifications";

/**
 * Group E of the order of 2026-12-07, item 20: the technician's photo of
 * the finished repair (docs/completion-photo.md). Requirement FR-TEC-13,
 * which also builds FR-16 of the first list. Decision D106.
 */
const read = (path: string): string => readFileSync(path, "utf8").replace(/\r\n/g, "\n");
const between = (text: string, from: string, to: string) => text.slice(text.indexOf(from), text.indexOf(to, text.indexOf(from)));
const server = read("lib/server/reports.ts");
const route = read("app/api/reports/[id]/route.ts");
const uploadRoute = read("app/api/photos/route.ts");
const showRoute = read("app/api/photos/[id]/route.ts");
const box = read("components/RepairPhoto.tsx");
const setup = read("scripts/appwrite-setup.mjs");

const technician: Actor = { id: "t1", name: "Tomas Technician", role: "technician" };
const job = { status: "in-progress", assignedToId: "t1", assignedTo: "Tomas Technician" };

describe("who adds the photo of the finished repair, and when", () => {
  it("FR-TEC-13: only the technician the report is assigned to", () => {
    expect(canAddCompletionPhoto(technician, job)).toBe(true);
    expect(canAddCompletionPhoto({ ...technician, id: "t2", name: "Rasa" }, job)).toBe(false);
    for (const other of [{ id: "a1", name: "Ona", role: "admin" }, { id: "s1", name: "Asta", role: "student" }, { id: "w1", name: "Vida", role: "warden", dormitoryId: "d1" }, { id: "c1", name: "Kostas", role: "cleaner" }] as Actor[])
      expect(canAddCompletionPhoto(other, { ...job, assignedToId: other.id, assignedTo: other.name }), other.role).toBe(false);
    expect(canAddCompletionPhoto(technician, { status: "in-progress", assignedToId: null, assignedTo: null })).toBe(false);
    expect(NOT_YOUR_JOB_MESSAGE).toBe("Only the technician of the job can add the photo of the finished repair.");
  });
  it("FR-TEC-13: while the work is in progress or marked as done, until the report is closed", () => {
    for (const status of ["in-progress", "resolved"]) expect(completionPhotoOpen(status), status).toBe(true);
    for (const status of ["open", "assigned", "closed", ""]) expect(completionPhotoOpen(status), status).toBe(false);
    expect(NOT_NOW_MESSAGE).toContain("while the work is in progress or after it is marked as done, until the report is closed");
  });
  it("FR-TEC-13: the photo of one report can be set five times; the body names one file by its identifier", () => {
    expect(COMPLETION_PHOTOS_PER_REPORT).toBe(5);
    expect(completionPhotoLimitProblem(4)).toBeNull();
    expect(completionPhotoLimitProblem(5)).toBe("The photo of one report can be set at most 5 times.");
    expect(completionPhotoSchema.safeParse({ photoFileId: "6b1f00aa0011223344" }).success).toBe(true);
    for (const bad of [{}, { photoFileId: "" }, { photoFileId: 5 }, { photoFileId: "../other" }, { photoFileId: "x".repeat(37) }]) expect(completionPhotoSchema.safeParse(bad).success, JSON.stringify(bad)).toBe(false);
  });
});

describe("what the server does with the photo", () => {
  it("FR-TEC-13: a technician uploads through the same checked upload as a student, under their own name", () => {
    expect(uploadRoute).toContain("const guard = await requireCaller(request, [\"student\", \"technician\"]);");
    expect(uploadRoute).toContain("await acceptUpload(request, guard.caller, PHOTO_BUCKET_ID, \"fault-photo\")");
    // The file must be the technician's own upload and the photo of no other report.
    const claim = between(server, "async function claimPhoto", "\n}\n");
    expect(claim).toContain("if (!photoBelongsTo(name, actor.id)) throw new HttpError(403, \"That photo was not uploaded by you.\");");
    expect(claim).toContain("Query.or([Query.equal(\"photoFileId\", fileId), Query.equal(\"completionPhotoId\", fileId)]), Query.limit(2)");
  });
  it("FR-TEC-13: the server checks the person, the state of the report, the body, the file and the limit before it writes", () => {
    const attach = between(server, "export async function attachCompletionPhoto", "\n}\n");
    const order = [
      "await getReportFor(actor, reportId)", "if (!canAddCompletionPhoto(actor, report)) throw new HttpError(403, NOT_YOUR_JOB_MESSAGE);",
      "if (!completionPhotoOpen(report.status)) throw new HttpError(409, NOT_NOW_MESSAGE);", "completionPhotoSchema.safeParse(body)", "await claimPhoto(actor, fileId, report.id);",
      "if (over) throw new HttpError(429, over);", "return change(report, actor, { completionPhotoId: fileId }, [{ type: \"note\", to: COMPLETION_PHOTO_MARK }]);",
    ];
    for (const step of order) expect(attach, step).toContain(step);
    for (let i = 1; i < order.length; i++) expect(attach.indexOf(order[i - 1]), order[i]).toBeLessThan(attach.indexOf(order[i]));
    // The photo the report already has changes nothing and writes nothing.
    expect(attach).toContain("if (report.completionPhotoId === fileId) return report;");
    // Only the one field is written; the photo of the fault and the status stay as they are.
    expect(attach).not.toMatch(/photoFileId:|status:/);
    expect(route).toContain("case \"completion-photo\":\n        return ok({ report: await forDisplay(caller, await attachCompletionPhoto(caller, id, body)) });");
    expect(setup).toContain("text(\"completionPhotoId\", 36),");
    expect(setup).toContain("{ key: \"completionPhotoId\", type: TablesDBIndexType.Key, columns: [\"completionPhotoId\"] },");
  });
  it("FR-TEC-13: whoever may see the report may see the photo, and the daily job does not remove it", () => {
    const show = between(server, "export async function reportForPhoto", "\n}\n");
    expect(show).toContain("Query.or([Query.equal(\"photoFileId\", fileId), Query.equal(\"completionPhotoId\", fileId)]), Query.limit(1)");
    expect(show).toContain("if (!report || !canViewReport(actor, report)) throw new HttpError(404, \"Photo not found.\");");
    expect(showRoute).toContain("await reportForPhoto(guard.caller, id);");
    const attached = between(server, "export async function photoIsAttached", "\n}\n");
    expect(attached).toContain("Query.or([Query.equal(\"photoFileId\", fileId), Query.equal(\"completionPhotoId\", fileId)]), Query.limit(1)");
  });
  it("FR-TEC-13: the history has a line of its own for the photo, and only the student is told", () => {
    expect(COMPLETION_PHOTO_MARK).toBe("completion-photo");
    expect(isCompletionPhotoEntry({ type: "note", to: "completion-photo" })).toBe(true);
    expect(isCompletionPhotoEntry({ type: "note", to: null })).toBe(false);
    expect(isCompletionPhotoEntry({ type: "status", to: "completion-photo" })).toBe(false);
    const line = { type: "note", from: null, to: "completion-photo", note: null, actorRole: "technician" };
    expect(describeEntry(line, "student", en)).toEqual({ text: "Photo of the finished repair added" });
    expect(describeEntry(line, "student", lt).text).toBe(lt["history.repairPhoto"]);
    // A resolution note is still said as before.
    expect(describeEntry({ ...line, to: null, note: "Tap replaced." }, "student", en)).toEqual({ text: "Resolution note added", detail: "Tap replaced." });
    const report = { title: "Tap drips", studentId: "s1", dormitory: "Dormitory A", roomNumber: "204", assignedToId: "t1", status: "in-progress" };
    const out = notificationsForChanges([{ type: "note", to: "completion-photo" }], report, report, "t1");
    expect(out).toEqual([{ userId: "s1", message: { type: "fault-repair-photo", title: "A photo of the finished repair was added", body: "Open \"Tap drips\" to see it.", link: "/student" } }]);
    // A resolution note still tells the student about a note.
    expect(notificationsForChanges([{ type: "note" }], report, report, "t1")[0].message.title).toBe("A note was added to your report");
  });
});

describe("the pages and the words", () => {
  it("FR-TEC-13: the technician is asked before the photo is uploaded and attached; nothing is sent before \"yes\"", () => {
    const add = between(box, "export function RepairPhoto(", "\n}\n");
    expect(add).toContain("const open = completionPhotoOpen(report.status);");
    expect(add).toContain("if (!open && !report.completionPhotoId) return null;");
    expect(add).toContain("disabled={busy || !file} onClick={() => setAsking(true)}>");
    expect(add).toContain("if (await run(async () => attachRepairPhoto(id, await uploadPhoto(chosen)))) setFile(null);");
    expect(box.match(/uploadPhoto\(/g)).toHaveLength(1);
    expect(box.match(/attachRepairPhoto\(/g)).toHaveLength(1);
    expect(add.indexOf("<ConfirmAsk")).toBeLessThan(add.indexOf("attachRepairPhoto(id"));
  });
  it("FR-TEC-13: the student, the office and the warden see the photo on the report, through the address that checks access", () => {
    const view = between(box, "export function RepairPhotoView(", "\n}\n");
    expect(view).toContain("if (!report.completionPhotoId) return null;");
    expect(view).toContain("src={photoUrl(report.completionPhotoId)}");
    for (const [file, line] of [
      ["app/student/screen.tsx", "<RepairPhotoView report={selectedReport} className=\"mt-6\" />"], ["app/warden/reports/screen.tsx", "<RepairPhotoView report={selected} className=\"mb-4\" />"],
      ["components/QueueReport.tsx", "<RepairPhotoView report={report} className=\"mt-5\" />"], ["app/technician/screen.tsx", "<RepairPhoto key={selected.id} report={selected} busy={busy} run={run} />"],
    ]) expect(read(file), file).toContain(line);
  });
  it("FR-TEC-13: every word is in English and in the Lithuanian draft, and is used", () => {
    expect(box).not.toMatch(/>\s*[A-Z][a-z]+ [a-z]+[^<{]*</);
    const own = (Object.keys(en) as MessageKey[]).filter((key) => key.startsWith("repairPhoto.") || key === "history.repairPhoto");
    expect(own.length).toBe(10);
    for (const key of own) {
      expect(lt[key], key).toBeTruthy();
      expect(lt[key], key).not.toBe(en[key]);
      expect(placeholdersOf(lt[key]), key).toEqual(placeholdersOf(en[key]));
    }
    for (const key of own.filter((k) => k.startsWith("repairPhoto."))) expect(box.includes(`"${key}"`), key).toBe(true);
    expect(en["repairPhoto.hint"]).toContain("Not required.");
  });
});
