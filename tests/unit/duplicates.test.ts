import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import type { Actor } from "../../lib/access";
import { CLOSE_KINDS, closeKindOf, closingKey, shownStatus } from "../../lib/closing";
import {
  DUPLICATES_TOLD_MAX, DUPLICATE_CANDIDATES_SHOWN, KEPT_NOTE, duplicateFields, isCandidate, isDuplicate, isUnfinished, mergeProblem, mergeSchema, repairedNotice, samePlace, sortCandidates,
} from "../../lib/duplicates";
import { describeEntry } from "../../lib/history-words";
import { en, placeholdersOf, type MessageKey } from "../../lib/messages/en";
import { lt } from "../../lib/messages/lt";
import { notificationsForChanges } from "../../lib/report-notifications";

/**
 * Group E of the order of 2026-12-07, item 14: merging duplicate reports
 * (docs/duplicates.md). Requirements FR-REP-29 and FR-REP-30. Decision D105.
 */
const read = (path: string): string => readFileSync(path, "utf8").replace(/\r\n/g, "\n");
const between = (text: string, from: string, to: string) => text.slice(text.indexOf(from), text.indexOf(to, text.indexOf(from)));
const server = read("lib/server/reports.ts");
const route = read("app/api/reports/[id]/route.ts");
const infoRoute = read("app/api/reports/[id]/duplicates/route.ts");
const box = read("components/MergeDuplicate.tsx");
const panel = read("components/QueueReport.tsx");
const studentPage = read("app/student/screen.tsx");
const setup = read("scripts/appwrite-setup.mjs");

const admin: Actor = { id: "a1", name: "Ona Admin", role: "admin" };
const others: Actor[] = [
  { id: "t1", name: "Tomas Technician", role: "technician" }, { id: "s1", name: "Asta Student", role: "student" },
  { id: "w1", name: "Vida Warden", role: "warden", dormitoryId: "d1" }, { id: "c1", name: "Kostas Cleaner", role: "cleaner" },
];
const report = (over: Record<string, unknown> = {}) => ({ id: "r1", status: "open", dormitoryId: "d1", duplicateOfId: null, category: "plumbing", roomNumber: "204", locationType: "room", area: null, createdAt: "2026-12-01T08:00:00.000Z", ...over });

describe("which reports can be merged", () => {
  it("FR-REP-29: only an administrator merges, and only a report on which no work has started", () => {
    const target = report({ id: "r2" });
    expect(mergeProblem(admin, report(), target)).toBeNull();
    expect(mergeProblem(admin, report({ status: "assigned" }), target)).toBeNull();
    for (const other of others) expect(mergeProblem(other, report(), target), other.role).toBe("Only an administrator can merge reports.");
    for (const status of ["in-progress", "resolved", "closed"]) expect(mergeProblem(admin, report({ status }), target), status).toBe("A report can be merged only before work on it has started.");
  });
  it("FR-REP-29: the report that is kept is another unfinished report of the same dormitory that is not itself a duplicate", () => {
    expect(mergeProblem(admin, report(), null)).toBe("Choose the report to keep from the list.");
    expect(mergeProblem(admin, report(), report())).toBe("A report cannot be merged into itself.");
    for (const status of ["open", "assigned", "in-progress"]) expect(mergeProblem(admin, report(), report({ id: "r2", status })), status).toBeNull();
    for (const status of ["resolved", "closed"]) expect(mergeProblem(admin, report(), report({ id: "r2", status })), status).toBe("The report to keep must still be unfinished.");
    expect(mergeProblem(admin, report(), report({ id: "r2", duplicateOfId: "r3" }))).toBe("The report to keep was itself merged into another one.");
    expect(mergeProblem(admin, report(), report({ id: "r2", dormitoryId: "d2" }))).toBe("Both reports must be from the same dormitory.");
    // A report without a stored dormitory cannot be merged: there is nothing to compare.
    expect(mergeProblem(admin, report({ dormitoryId: null }), report({ id: "r2", dormitoryId: null }))).toBe("Both reports must be from the same dormitory.");
    expect(isUnfinished("open") && isUnfinished("assigned") && isUnfinished("in-progress")).toBe(true);
    expect(isUnfinished("resolved") || isUnfinished("closed")).toBe(false);
  });
  it("FR-REP-29: the list offers the most likely reports first: the same place and kind, the same place, the same kind, the rest", () => {
    const source = report();
    const list = [
      report({ id: "other-kind-other-room", category: "electrical", roomNumber: "310", createdAt: "2026-12-05T08:00:00.000Z" }),
      report({ id: "same-kind", roomNumber: "310", createdAt: "2026-12-02T08:00:00.000Z" }),
      report({ id: "same-room", category: "electrical", createdAt: "2026-12-03T08:00:00.000Z" }),
      report({ id: "same-both-old", createdAt: "2026-11-20T08:00:00.000Z" }),
      report({ id: "same-both-new", createdAt: "2026-12-04T08:00:00.000Z" }),
      report({ id: "finished", status: "resolved" }), report({ id: "elsewhere", dormitoryId: "d2" }), report({ id: "a-duplicate", duplicateOfId: "r9" }), source,
    ];
    expect(sortCandidates(source, list).map((r) => r.id)).toEqual(["same-both-new", "same-both-old", "same-room", "same-kind", "other-kind-other-room"]);
    expect(isCandidate(source, source)).toBe(false);
    // A shared area is the same place only as the same area; a room only as the same room.
    expect(samePlace({ locationType: "shared", area: "kitchen", roomNumber: "" }, { locationType: "shared", area: "kitchen", roomNumber: "" })).toBe(true);
    expect(samePlace({ locationType: "shared", area: "kitchen", roomNumber: "" }, { locationType: "shared", area: "laundry", roomNumber: "" })).toBe(false);
    expect(samePlace({ locationType: "room", area: null, roomNumber: "204" }, { locationType: "bed", area: null, roomNumber: "204" })).toBe(true);
    expect(samePlace({ locationType: "room", area: null, roomNumber: "204" }, { locationType: "shared", area: "kitchen", roomNumber: "204" })).toBe(false);
    expect(samePlace({ locationType: "room", area: null, roomNumber: "" }, { locationType: "room", area: null, roomNumber: "" })).toBe(false);
    expect(DUPLICATE_CANDIDATES_SHOWN).toBe(20);
    expect(mergeSchema.safeParse({ intoId: "r2" }).success).toBe(true);
    for (const bad of [{}, { intoId: "" }, { intoId: 5 }, { intoId: "no such/one" }, { intoId: "x".repeat(37) }]) expect(mergeSchema.safeParse(bad).success, JSON.stringify(bad)).toBe(false);
  });
});

describe("what a merge writes", () => {
  it("FR-REP-29: the merged report is closed as a duplicate and remembers the report that is kept; nothing is deleted or copied", () => {
    expect(CLOSE_KINDS).toContain("duplicate");
    expect(duplicateFields("r2")).toEqual({ status: "closed", closeKind: "duplicate", closeReason: null, duplicateOfId: "r2" });
    const merged = { status: "closed", closeKind: "duplicate" };
    expect(closeKindOf(merged)).toBe("duplicate");
    expect(isDuplicate(merged)).toBe(true);
    expect(isDuplicate({ status: "closed", closeKind: "rejected" })).toBe(false);
    expect(isDuplicate({ status: "open", closeKind: "duplicate" })).toBe(false);
    // To the people who read it, it is a closed report with its own sentence; it is not shown as rejected.
    expect(shownStatus(merged)).toBe("closed");
    expect(closingKey("duplicate", "student")).toBe("closing.student.duplicate");
    expect(closingKey("duplicate", "staff")).toBe("queue.closed.duplicate");
    const merge = between(server, "export async function mergeReport", "\n}\n");
    expect(merge).toContain("return change(report, actor, { ...duplicateFields(target.id), entryAuthorisedAt: null }, [{ type: \"merged\", from: report.status, to: \"closed\" }], [], async (transactionId, at) => {");
    expect(merge).toContain("await logRow(transactionId, target, actor, { type: \"merged\", to: \"kept\", note: KEPT_NOTE }, at);");
    expect(merge).toContain("if (cancel) await cancel(transactionId, at);");
    expect(merge).not.toMatch(/deleteRow|deleteFile|description|photoFileId/);
    expect(setup).toContain("text(\"duplicateOfId\", 36),");
    expect(setup).toContain("const CLOSE_KINDS = [\"student\", \"system\", \"admin\", \"rejected\", \"duplicate\"];");
  });
  it("FR-REP-29: the server checks the person, the body and both reports before it writes, one merge at a time in a dormitory", () => {
    const merge = between(server, "export async function mergeReport", "\n}\n");
    expect(merge.indexOf("if (actor.role !== \"admin\") throw new HttpError(403, \"Only an administrator can merge reports.\");")).toBeLessThan(merge.indexOf("mergeSchema.safeParse(body)"));
    expect(merge.indexOf("mergeSchema.safeParse(body)")).toBeLessThan(merge.indexOf("await getReportFor(actor, reportId)"));
    expect(merge).toContain("return oneAtATime(\"report-merge\", report.dormitoryId ?? \"none\", async () => {");
    // The report to keep is read by the server; one that does not exist is "choose from the list", a wrong one is refused.
    expect(merge).toContain("const problem = mergeProblem(actor, report, target);");
    expect(merge).toContain("if (problem || !target) throw new HttpError(target ? 409 : 400, problem ?? \"Choose the report to keep from the list.\");");
    expect(merge.indexOf("mergeProblem(actor, report, target)")).toBeLessThan(merge.indexOf("return change("));
    expect(route).toContain("case \"merge\":\n        return ok({ report: await forDisplay(caller, await mergeReport(caller, id, body)) });");
  });
  it("FR-REP-29: both reports get a line in their history, each in its own words, in English and in Lithuanian", () => {
    const line = (to: string | null) => ({ type: "merged", from: "open", to, note: null, actorRole: "admin" });
    expect(describeEntry(line("closed"), "student", en).text).toBe("Merged into an earlier report about the same fault; report closed");
    expect(describeEntry(line("kept"), "admin", en).text).toBe("Another report about the same fault was merged into this one");
    expect(describeEntry(line("closed"), "student", lt).text).toBe(lt["history.merged"]);
    expect(KEPT_NOTE).toBe("Another report about the same fault was merged into this one.");
    expect(setup).toContain("\"asked-again\", \"merged\"];");
  });
  it("FR-REP-29: the student of the merged report is told at once, without anything about the other report", () => {
    const before = { title: "Tap drips", studentId: "s1", dormitory: "Dormitory A", roomNumber: "204", assignedToId: "t1", status: "assigned" };
    const out = notificationsForChanges([{ type: "merged", from: "assigned", to: "closed" }], before, { ...before, status: "closed" }, "a1");
    expect(out.map((o) => o.userId)).toEqual(["s1", "t1"]);
    expect(out[0].message).toMatchObject({ type: "fault-merged", title: "Your report was merged into an earlier one", link: "/student" });
    expect(out[0].message.body).toBe("\"Tap drips\" is about the same fault as an earlier report. You are told when that report is repaired.");
    expect(out[1].message.title).toBe("A report assigned to you was merged into another");
    // The line written to the kept report tells nobody.
    expect(notificationsForChanges([{ type: "merged", to: "kept" }], before, before, "a1")).toEqual([]);
  });
});

describe("after the merge", () => {
  it("FR-REP-30: when the kept report is marked as repaired, the students of the reports merged into it are told", () => {
    const notice = repairedNotice("Tap drips");
    expect(notice).toMatchObject({ type: "fault-duplicate-repaired", title: "The fault you reported was repaired", link: "/student" });
    expect(notice.body).toBe("\"Tap drips\" was merged into an earlier report about the same fault. That report is now marked as repaired. If the fault is still there, send a new report.");
    expect(repairedNotice("x".repeat(200)).body.length).toBeLessThanOrEqual(300);
    const change = between(server, "export async function change(", "\n}\n");
    expect(change).toContain("if (after.status === \"resolved\" && report.status !== \"resolved\") {");
    expect(change).toContain("for (const sender of await duplicateSendersOf(report.id)) {");
    // Never the person who made the change, and nobody twice.
    expect(change).toContain("if (sender.studentId === actor.id || messages.some((m) => m.userId === sender.studentId)) continue;");
    expect(change).toContain("messages.push({ userId: sender.studentId, message: repairedNotice(sender.title) });");
    expect(change.indexOf("duplicateSendersOf(report.id)")).toBeLessThan(change.indexOf("await inTransaction("));
    const senders = between(server, "async function duplicateSendersOf", "\n}\n");
    expect(senders).toContain("Query.equal(\"duplicateOfId\", reportId), Query.equal(\"status\", \"closed\"), Query.limit(DUPLICATES_TOLD_MAX)");
    expect(senders).toContain("rows.filter((row) => row.closeKind === \"duplicate\" && row.studentId)");
    // A list that cannot be read never holds up a repair.
    expect(senders).toContain("return [];");
    expect(DUPLICATES_TOLD_MAX).toBe(50);
  });
  it("FR-REP-30: a merged report that is opened again is a report of its own again", () => {
    const change = between(server, "export async function change(", "\n}\n");
    expect(change).toContain("...(report.duplicateOfId && next.status !== \"closed\" && !(\"duplicateOfId\" in changes) ? { duplicateOfId: null } : {}),");
  });
  it("FR-REP-30: only an administrator sees which report a duplicate was merged into, and how many were merged into one", () => {
    expect(server).toContain("...(viewer.role === \"admin\" ? {} : { duplicateOfId: null }),");
    const info = between(server, "export async function duplicateInfo", "\n}\n");
    expect(info.indexOf("if (actor.role !== \"admin\") throw new HttpError(403, \"Only an administrator can merge reports.\");")).toBeLessThan(info.indexOf("await getReportFor(actor, reportId)"));
    // Candidates are read only while the report can still be merged, from the same dormitory, unfinished ones only.
    expect(info).toContain("canBeRejected(report.status) && report.dormitoryId");
    expect(info).toContain("Query.equal(\"dormitoryId\", report.dormitoryId), Query.equal(\"status\", [\"open\", \"assigned\", \"in-progress\"])");
    expect(info).toContain("sortCandidates(report, others).slice(0, DUPLICATE_CANDIDATES_SHOWN)");
    // A candidate is a short line without a student, a description or a photo.
    const candidate = between(server, "export type MergeCandidate = {", "};");
    expect(candidate).not.toMatch(/student|description|photo|assigned/i);
    expect(infoRoute).toContain("const guard = await requireCaller(request, [\"admin\"]);");
    expect(infoRoute).not.toMatch(/export async function (POST|PUT|PATCH|DELETE)/);
  });
  it("FR-REP-30: the queue asks before it merges, and the student reads how the report ended in their own language", () => {
    expect(panel).toContain("<MergeDuplicate report={report} titleId={titleId} onMerged={(updated) => { setHistoryVersion((v) => v + 1); onChanged(updated); }} />");
    expect(box).toContain("const mergeable = canBeRejected(report.status);");
    expect(box).toContain("<ConfirmAsk id={`${titleId}-merge-confirm`} question={t(\"merge.confirm\")} note={t(\"merge.confirm.note\")} yes={t(\"merge.yes\")} busy={busy} disabled={!intoId} onYes={merge} onNo={() => setAsking(false)}>");
    expect(box.match(/mergeReport\(/g)).toHaveLength(1);
    expect(box).not.toMatch(/>\s*[A-Z][a-z]+ [a-z]+[^<{]*</);
    // The student's page shows the sentence for every kind of ending that is not their own confirmation.
    expect(studentPage).toContain("selectedReport.status === \"closed\" && selectedReport.closeKind && selectedReport.closeKind !== \"student\"");
    expect(en["closing.student.duplicate"]).toContain("merged it into an earlier report about the same fault");
    const own = (Object.keys(en) as MessageKey[]).filter((key) => key.startsWith("merge.") || ["closing.student.duplicate", "queue.closed.duplicate", "history.merged", "history.merged.kept"].includes(key));
    expect(own.length).toBe(20);
    for (const key of own) {
      expect(lt[key], key).toBeTruthy();
      expect(lt[key], key).not.toBe(en[key]);
      expect(placeholdersOf(lt[key]), key).toEqual(placeholdersOf(en[key]));
    }
    for (const key of own.filter((k) => k.startsWith("merge."))) expect(box.includes(`"${key}"`), key).toBe(true);
  });
});
