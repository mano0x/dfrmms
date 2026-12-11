/**
 * Server-side operations on fault reports. Each function authorises the
 * caller with the rules in lib/access.ts, validates the input with the
 * schemas in lib/maintenance.ts, and then writes the change together with
 * its history entry in one database transaction. Server only.
 */
import { ID, Query } from "node-appwrite";
import { adminServices } from "../appwrite/server";
import { DATABASE_ID, PHOTO_BUCKET_ID, TABLES } from "../appwrite/config";
import {
  canAssign, canCreateReport, canEditReport, canOverridePriority, canSetStatus, canViewReport, canWriteNote,
  type Actor,
} from "../access";
import {
  firstError, priorityForClassification, priorityOverrideSchema, reportInputSchema, resolutionNoteSchema, restingStatus, statusAfterAssignment,
  STATUS_VALUES, type ReportInput, type Role,
} from "../maintenance";
import { photoBelongsTo } from "../image-rules";
import { getProfile } from "./profiles";
import { bedLetterOfResident, residenceFor } from "./accommodation";
import { currentNames } from "./names";
import { withCurrentNames } from "../names";
import { HttpError } from "./http";
import { inTransaction } from "./transaction";
import { administratorIds, notify } from "./notifications";
import { SYSTEM_ACTOR_ID, notificationsForChanges } from "../report-notifications";
import { autoCloseDue, canSeeRating, confirmInputSchema, confirmProblem, effectiveStatus, notFixedInputSchema, notFixedProblem } from "../confirmation";
import { rowsToFetch, toPage, type PageQuery } from "../paging";
import { DEFAULT_SORT, EMPTY_SUMMARY, filterProblem, overdueCutoffs, reportFilterSchema, urgencySegments, type ReportFilter, type ReportSummary } from "../report-list";
import { PRIORITY_VALUES, type Priority } from "../maintenance";
import { EMERGENCY_REPORT_LIMIT, REPORT_LIMIT, reportLimitProblem, windowStart } from "../abuse-limits";
import { oneAtATime } from "./limiter";
import { bedProblem, isSharedArea, storedBed, storedLocation } from "../fault-location";
import { followerIdsOf } from "./followers";
import { canBeRejected, closeKindOf, closeReasonSchema, closingFields, closingNeedsReason, rejectProblem, reopeningFields, shownStatus } from "../closing";
import { COMPLETION_PHOTO_MARK, NOT_NOW_MESSAGE, NOT_YOUR_JOB_MESSAGE, canAddCompletionPhoto, completionPhotoLimitProblem, completionPhotoOpen, completionPhotoSchema, isCompletionPhotoEntry } from "../completion-photo";
import { DUPLICATES_TOLD_MAX, DUPLICATE_CANDIDATES_SHOWN, KEPT_NOTE, duplicateFields, keptChangeOf, keptNotice, mergeProblem, mergeSchema, repairedNotice, samePlace, sortCandidates } from "../duplicates";
import { isReviewDecision, reviewProblem } from "../review";
import { NEW_HOURS } from "../admin-today";
import { recordEvent } from "./events";
import { canReadMessages } from "../report-messages";
import { ASKED_FIRST_SHOWN, ASK_AGAIN_HOURS, WAITING_STATUSES, askAgainEnds, askAgainProblem, comesFirst, putsAskedFirst } from "../ask-again";
import { askAgainNotifications } from "../report-notifications";
import { wardenIdsOf } from "./wardens";
import { slotsFromText } from "../visit-slots";
import { clockToUtc, planEnds, planProblem, timeProblem, visitTimeSchema } from "../visit-time";
import { MAX_PARTS_PER_DAY, needPartsProblem, partsArrivedProblem, partsEnd, partsInputSchema } from "../parts";
import { canCallStudent } from "../call-student";
import { READ_UNAVAILABLE_MESSAGE, readFailure } from "../queue-extras";
import { assignOnLeaveProblem, assignTradeProblem } from "../staff";


export type ReportDTO = {
  id: string;
  title: string;
  category: string;
  urgency: string;
  priority: string;
  priorityOverridden: boolean;
  priorityReason: string | null;
  description: string;
  photoFileId: string | null;
  status: string;
  studentId: string;
  studentName: string;
  dormitory: string;
  /** The dormitory by its ID, as stored when the report was sent. A warden's access is decided from it. */
  dormitoryId: string | null;
  roomNumber: string;
  assignedTo: string | null;
  assignedToId: string | null;
  resolutionNote: string | null;
  /** When it was last marked as resolved; the resident has seven days from then to answer. */
  resolvedAt: string | null;
  /** When the resident confirmed the repair. */
  confirmedAt: string | null;
  /** The resident's rating, 1 to 5. Sent only to those who may see it. */
  rating: number | null;
  /** How often the resident sent the report back as not fixed. */
  notFixedCount: number;
  /** True when the report is shown as closed because nobody answered within seven days, before the daily job has written that down. */
  autoClosed: boolean;
  /** The resident's choice when reporting: may a technician enter the room in their absence? */
  entryAllowed: boolean;
  /** Set while an administrator's emergency authorisation holds. */
  entryAuthorisedAt: string | null;
  /** When work last started, through a verified visit. */
  workStartedAt: string | null;
  /** How the technician got in that time: "code", "absence", "emergency" or "shared". */
  entryMode: string | null;
  /** Where the fault is: "bed" (the resident's own bed), "room" (the resident's own room) or "shared" (an area of their dormitory). */
  locationType: string;
  /** The shared area, when the fault is in one. */
  area: string | null;
  /** The letter of the resident's bed, when the fault is at it. */
  bedLetter: string | null;
  /** The planned time of the technician's visit (UTC), or null. */
  visitAt: string | null;
  /** When the last message about the report was written, and by which side. Sent only to those who may read the messages. */
  lastMessageAt: string | null;
  lastMessageFrom: string | null;
  /** How a closed report ended: "student", "system", "admin" or "rejected" (lib/closing.ts). Null while it is not closed, and on older reports that show neither. */
  closeKind: string | null;
  /** The reason an administrator gave for closing or rejecting. The student reads it. */
  closeReason: string | null;
  /** When it was closed, on reports closed since this was stored. */
  closedAt: string | null;
  /** The report this one was merged into as a duplicate (lib/duplicates.ts). Sent only to administrators; null for everybody else and for every other report. */
  duplicateOfId: string | null;
  /** When the retention rule removed the photos of this closed report (lib/retention.ts, FR-34), or null. */
  photosRemovedAt: string | null;
  /** The photo of the finished repair, uploaded by the technician of the job (lib/completion-photo.ts), or null. */
  completionPhotoId: string | null;
  /** When the warden of the dormitory marked the report as a real fault (Phase 5), or null. */
  reviewedAt: string | null;
  /** The best time for a visit, as the student wrote it in their profile. Sent only to the technician the report is assigned to; null for everybody else. */
  bestVisitTime: string | null;
  /** When the student is usually in the room (lib/visit-slots.ts). Sent like the best time: only to the technician of the job. */
  visitSlots: string[];
  /** When "Need parts" was pressed, while the report still waits for the parts (lib/parts.ts). Null otherwise. */
  partsNeededAt: string | null;
  /** What is missing, as the technician wrote it. The student reads it. Null when the report does not wait for parts. */
  partsNote: string | null;
  /** True only for the technician of the job, and only when the student asked to be called and has a number stored (lib/call-student.ts). The number is never part of a report. */
  canCall: boolean;
  /** When the student last pressed "Ask again" (lib/ask-again.ts), or null. */
  askedAgainAt: string | null;
  /** True while the report waits for the office's answer to "Ask again": it then comes first in the queue. */
  askAgainWaiting: boolean;
  createdAt: string;
  updatedAt: string;
};

export type HistoryDTO = {
  id: string;
  reportId: string;
  type: string;
  from: string | null;
  to: string | null;
  note: string | null;
  actorName: string | null;
  actorRole: Role | null;
  timestamp: string;
};

export type LogInput = {
  type: "created" | "edited" | "status" | "assignment" | "priority" | "note" | "confirmed" | "not-fixed" | "visit-verified" | "entered-in-absence" | "emergency-entry" | "entry-authorised" | "no-access" | "visit-planned" | "rejected" | "reviewed" | "parts-needed" | "parts-arrived" | "entry-permission" | "asked-again" | "merged";
  from?: string | null; to?: string | null; note?: string;
};
/** Who made a change: a signed-in person, or the system itself (the daily job), which has no role. */
type Author = { id: string; name: string; role: Role | null };
const SYSTEM: Author = { id: SYSTEM_ACTOR_ID, name: "System", role: null };

// eslint-disable-next-line @typescript-eslint/no-explicit-any
const toReport = (row: any): ReportDTO => ({
  id: row.$id,
  title: row.title,
  category: row.category,
  urgency: row.urgency,
  priority: row.priority,
  priorityOverridden: row.priorityOverridden === true,
  priorityReason: row.priorityReason ?? null,
  description: row.description,
  photoFileId: row.photoFileId ?? null,
  // A resolved report nobody answered counts as closed after seven days, whether or not the daily job has written that down yet.
  status: effectiveStatus({ status: row.status, resolvedAt: row.resolvedAt ?? null }),
  studentId: row.studentId,
  studentName: row.studentName ?? "",
  dormitory: row.dormitory ?? "",
  dormitoryId: row.dormitoryId ?? null,
  roomNumber: row.roomNumber ?? "",
  assignedTo: row.assignedTo ?? null,
  assignedToId: row.assignedToId ?? null,
  resolutionNote: row.resolutionNote ?? null,
  resolvedAt: row.resolvedAt ?? null,
  confirmedAt: row.confirmedAt ?? null,
  rating: row.rating ?? null,
  notFixedCount: Number(row.notFixedCount ?? 0),
  autoClosed: autoCloseDue({ status: row.status, resolvedAt: row.resolvedAt ?? null }),
  entryAllowed: row.entryAllowed === true,
  entryAuthorisedAt: row.entryAuthorisedAt ?? null,
  workStartedAt: row.workStartedAt ?? null,
  entryMode: row.entryMode ?? null,
  // Reports from before module B5 have no location: they are about the resident's room.
  locationType: row.locationType ?? "room",
  area: row.area ?? null,
  bedLetter: row.bedLetter ?? null,
  visitAt: row.visitAt ?? null,
  lastMessageAt: row.lastMessageAt ?? null,
  lastMessageFrom: row.lastMessageFrom ?? null,
  closeKind: closeKindOf({
    status: effectiveStatus({ status: row.status, resolvedAt: row.resolvedAt ?? null }), closeKind: row.closeKind ?? null, confirmedAt: row.confirmedAt ?? null,
    autoClosed: autoCloseDue({ status: row.status, resolvedAt: row.resolvedAt ?? null }),
  }),
  closeReason: row.closeReason ?? null,
  closedAt: row.closedAt ?? null,
  photosRemovedAt: row.photosRemovedAt ?? null,
  duplicateOfId: row.duplicateOfId ?? null,
  completionPhotoId: row.completionPhotoId ?? null,
  reviewedAt: row.reviewedAt ?? null,
  bestVisitTime: null,
  visitSlots: [],
  partsNeededAt: row.partsNeededAt ?? null,
  partsNote: row.partsNote ?? null,
  canCall: false,
  askedAgainAt: row.askedAgainAt ?? null,
  askAgainWaiting: row.askAgainWaiting === true,
  createdAt: row.createdAt,
  updatedAt: row.updatedAt,
});

/** A stored row as a report. For the other server modules that read reports themselves (lib/server/queue-extras.ts). */
export const reportFromRow = toReport;

// eslint-disable-next-line @typescript-eslint/no-explicit-any
const toHistory = (row: any): HistoryDTO => ({
  id: row.$id,
  reportId: row.reportId,
  type: row.type,
  from: row.from ?? null,
  to: row.to ?? null,
  note: row.note ?? null,
  actorName: row.actorName ?? null,
  actorRole: row.actorRole ?? null,
  timestamp: row.timestamp,
});

const reportTable = { databaseId: DATABASE_ID, tableId: TABLES.reports };
const historyTable = { databaseId: DATABASE_ID, tableId: TABLES.history };
const codeTable = { databaseId: DATABASE_ID, tableId: TABLES.visitCodes };

/** Something more to write in the same transaction as a change to a report. */
type Alongside = (transactionId: string, at: string) => Promise<void>;

function logRow(transactionId: string, report: { id: string; studentId: string }, actor: Author, entry: LogInput, at: string) {
  return adminServices().tablesDB.createRow({
    ...historyTable,
    rowId: ID.unique(),
    transactionId,
    permissions: [],
    data: {
      reportId: report.id,
      reportOwnerId: report.studentId,
      type: entry.type,
      from: entry.from ?? null,
      to: entry.to ?? null,
      note: entry.note ?? null,
      actorId: actor.id,
      actorName: actor.name,
      actorRole: actor.role,
      timestamp: at,
    },
  });
}

/** Update a report and record what happened, atomically. Returns the updated report. */
export async function change(report: ReportDTO, actor: Author, changes: Record<string, unknown>, entries: LogInput[], administrators: readonly string[] = [], alongside?: Alongside): Promise<ReportDTO> {
  const now = new Date().toISOString();
  // A planned visit holds only for the status and the technician it was made for (lib/visit-time.ts). Nothing is written when no time was planned.
  const next = { status: typeof changes.status === "string" ? changes.status : report.status, assignedToId: "assignedToId" in changes ? (changes.assignedToId as string | null) : report.assignedToId };
  const kept: Record<string, unknown> = {
    ...changes,
    ...(!("visitAt" in changes) && planEnds(report, next) ? { visitAt: null } : {}),
    // A report waits for parts only while it waits for the technician's visit (lib/parts.ts). Nothing is written when it did not wait for parts.
    ...(!("partsNeededAt" in changes) && partsEnd(report, next.status) ? { partsNeededAt: null, partsNote: null } : {}),
    // A closed report that is opened again no longer has an ending (lib/closing.ts). Nothing is written for a report closed before endings were stored.
    ...reopeningFields(report, next.status),
    // A merged report that is opened again is a report of its own again (lib/duplicates.ts).
    ...(report.duplicateOfId && next.status !== "closed" && !("duplicateOfId" in changes) ? { duplicateOfId: null } : {}),
    // A new status or another technician is the office's answer to "Ask again" (lib/ask-again.ts): the report no longer comes first in the queue.
    ...(!("askAgainWaiting" in changes) && askAgainEnds(report, next) ? { askAgainWaiting: false } : {}),
  };
  const data = {
    ...kept,
    // The seven days for the resident's answer start whenever the report is marked as resolved.
    ...(kept.status === "resolved" ? { resolvedAt: now } : {}),
    // A report that is closed with its kind of ending also gets the time of closing.
    ...(next.status === "closed" && report.status !== "closed" && "closeKind" in kept ? { closedAt: now } : {}),
  };
  const after = { ...report, ...data, autoClosed: false, updatedAt: now } as ReportDTO;
  // The students who pressed "Me too" on a report about a shared area hear that its status changed. They are read only then.
  const followers = after.status !== report.status && isSharedArea(report) ? await followerIdsOf(report.id) : [];
  // The people concerned are told in the same transaction: the change, its history and its messages are saved together.
  const messages = notificationsForChanges(entries, report, after, actor.id, administrators, followers);
  // The students whose reports were merged into this one hear that the fault was repaired (lib/duplicates.ts).
  if (after.status === "resolved" && report.status !== "resolved") {
    for (const sender of await duplicateSendersOf(report.id)) {
      if (sender.studentId === actor.id || messages.some((m) => m.userId === sender.studentId)) continue;
      messages.push({ userId: sender.studentId, message: repairedNotice(sender.title) });
    }
  }
  // FR-UX-12, since 11 December 2026: they also hear when a technician is assigned, a visit is planned or the kept report is closed.
  const keptChange = keptChangeOf(report, after);
  if (keptChange) {
    for (const sender of await duplicateSendersOf(report.id)) {
      if (sender.studentId === actor.id || messages.some((m) => m.userId === sender.studentId)) continue;
      messages.push({ userId: sender.studentId, message: keptNotice(keptChange, sender.title) });
    }
  }
  await inTransaction(async (transactionId) => {
    await adminServices().tablesDB.updateRow({ ...reportTable, rowId: report.id, transactionId, data: { ...data, updatedAt: now } });
    for (const entry of entries) await logRow(transactionId, report, actor, entry, now);
    for (const m of messages) await notify(transactionId, m.userId, m.message, now);
    if (alongside) await alongside(transactionId, now);
  });
  return after;
}

/* ------------------------------------------------------------------ */
/* Reading                                                             */
/* ------------------------------------------------------------------ */

/**
 * What the caller may see at all. A resident's list is limited to their own
 * reports in the database itself; an administrator sees all; a technician's
 * list is limited to the reports assigned to them (Phase 5, Step B); a
 * warden's list is limited to the one dormitory that warden runs, and a
 * warden without a dormitory sees nothing.
 */
const scopeOf = (actor: Actor): string[] => {
  if (actor.role === "student") return [Query.equal("studentId", actor.id)];
  if (actor.role === "admin") return [];
  if (actor.role === "technician") return [assignedTo(actor)];
  if (actor.role === "warden") {
    if (!actor.dormitoryId) throw new HttpError(403, "No dormitory is set for your account. Ask an administrator to set it.");
    return [Query.equal("dormitoryId", actor.dormitoryId)];
  }
  throw new HttpError(403, "You do not have permission to do this.");
};

/** Assigned to this technician: by account ID, or by name for reports assigned before IDs were stored (as isAssignedTo). */
const assignedTo = (actor: Actor): string =>
  Query.or([Query.equal("assignedToId", actor.id), Query.and([Query.isNull("assignedToId"), Query.equal("assignedTo", actor.name)])]);

/** Still active after the target time of its priority. */
function overdueQueries(now: Date): string[] {
  const cutoffs = overdueCutoffs(now);
  return [
    Query.equal("status", ["open", "assigned", "in-progress"]),
    Query.or(PRIORITY_VALUES.map((p) => Query.and([Query.equal("priority", p), Query.lessThan("createdAt", cutoffs[p])]))),
  ];
}

/** Reports submitted after this moment count as new. */
const freshSince = (now: Date): string => new Date(now.getTime() - NEW_HOURS * 60 * 60 * 1000).toISOString();

function filterQueries(actor: Actor, filter: ReportFilter, now: Date): string[] {
  return [
    ...(filter.status ? [Query.equal("status", filter.status)] : []),
    ...(filter.priority ? [Query.equal("priority", filter.priority)] : []),
    ...(filter.overdue ? overdueQueries(now) : []),
    ...(filter.fresh ? [Query.greaterThan("createdAt", freshSince(now))] : []),
    ...(filter.active ? [Query.notEqual("status", "closed")] : []),
    ...(filter.unchecked ? [Query.equal("status", "open"), Query.isNull("reviewedAt")] : []),
    ...(filter.assigned === "me" ? [assignedTo(actor)] : []),
    ...(filter.assigned === "none" ? [Query.equal("status", "open"), Query.isNull("assignedTo"), Query.isNull("assignedToId")] : []),
    ...(filter.q ? [Query.or([Query.contains("title", filter.q), Query.contains("studentName", filter.q), Query.contains("roomNumber", filter.q)])] : []),
    ...(filter.dormitory ? [Query.equal("dormitory", filter.dormitory)] : []),
    ...(filter.category ? [Query.equal("category", filter.category)] : []),
  ];
}

/* eslint-disable @typescript-eslint/no-explicit-any */
/**
 * The rows of a page in "most urgent first" order: one priority after the
 * other, the oldest report first within each. The page reference is the ID
 * of the last row shown, as in every other order; its priority says where
 * to go on. A reference to a report the caller may not see is refused like
 * one that names no report.
 */
async function rowsByUrgency(actor: Actor, base: string[], only: Priority | undefined, page: PageQuery): Promise<any[]> {
  const { tablesDB } = adminServices();
  let after: string | null = null;
  let lastPriority: string | null = null;
  if (page.cursor) {
    const last = await tablesDB.getRow({ ...reportTable, rowId: page.cursor }).catch(() => null);
    if (!last || !canViewReport(actor, toReport(last))) throw new HttpError(400, "Invalid page reference.");
    after = page.cursor;
    lastPriority = String(last.priority);
  }
  const segments = urgencySegments(only, lastPriority);
  if (page.cursor && segments.length === 0) throw new HttpError(400, "Invalid page reference.");
  const wanted = rowsToFetch(page.limit);
  const found: any[] = [];
  for (const priority of segments) {
    if (found.length >= wanted) break;
    const { rows } = await tablesDB.listRows({
      ...reportTable,
      queries: [...base, Query.equal("priority", priority), Query.orderAsc("createdAt"), Query.orderAsc("$id"), ...(after ? [Query.cursorAfter(after)] : []), Query.limit(wanted - found.length)],
    });
    found.push(...rows);
    // Only the first priority read continues after the last row shown; the next ones start at their beginning.
    after = null;
  }
  return found;
}
/* eslint-enable @typescript-eslint/no-explicit-any */

/** How many reports match, counted by the database. */
async function count(queries: string[]): Promise<number> {
  const read = async () => (await adminServices().tablesDB.listRows({ ...reportTable, queries: [...queries, Query.limit(1)] })).total;
  try {
    return await read();
  } catch (err) {
    // A failure of the connection itself (no answer from the database) is tried once more; an answer that is an error is not.
    if (typeof (err as { code?: unknown })?.code === "number") throw err;
    return read();
  }
}

/** Counts over everything the caller may see, whatever filter is set. */
export async function summarise(actor: Actor, now: Date = new Date()): Promise<ReportSummary> {
  const scope = scopeOf(actor);
  const status = (value: string, extra: string[] = []) => count([...scope, ...extra, Query.equal("status", value)]);
  const staff = actor.role !== "student";
  const mine = actor.role === "technician" ? [assignedTo(actor)] : null;
  const [open, assigned, inProgress, resolved, closed, overdue, unassignedOpen, myTotal, myOpen, myAssigned, myInProgress, myResolved, myOverdue] = await Promise.all([
    status("open"), status("assigned"), status("in-progress"), status("resolved"), status("closed"),
    count([...scope, ...overdueQueries(now)]),
    // Every count stays inside what the caller may see: for a warden that is one dormitory.
    staff ? count([...scope, Query.equal("status", "open"), Query.isNull("assignedTo"), Query.isNull("assignedToId")]) : 0,
    mine ? count(mine) : 0, mine ? status("open", mine) : 0, mine ? status("assigned", mine) : 0, mine ? status("in-progress", mine) : 0, mine ? status("resolved", mine) : 0, mine ? count([...mine, ...overdueQueries(now)]) : 0,
  ]);
  // The administrator's main page: unfinished emergencies and what came in during the last 24 hours.
  const [emergencies, fresh] = staff
    ? await Promise.all([
        count([...scope, Query.equal("status", ["open", "assigned", "in-progress"]), Query.equal("priority", "critical")]),
        count([...scope, Query.greaterThan("createdAt", freshSince(now))]),
      ])
    : [0, 0];
  return {
    ...EMPTY_SUMMARY, total: open + assigned + inProgress + resolved + closed, open, assigned, inProgress, resolved, closed, overdue, unassignedOpen,
    today: staff ? { emergencies, fresh, withoutTechnician: unassignedOpen, overdue, awaitingConfirmation: resolved, inProgress } : null,
    mine: mine ? { total: myTotal, open: myOpen, assigned: myAssigned, inProgress: myInProgress, resolved: myResolved, overdue: myOverdue } : null,
  };
}

export type ReportPage = { reports: ReportDTO[]; nextCursor: string | null; summary: ReportSummary | null };

/**
 * One page of the reports the caller may see, filtered and put in order in
 * the database: newest first unless another order is asked for
 * (lib/report-list.ts). The first page also carries the counts for the
 * page's headings.
 */
export async function listReports(actor: Actor, filterInput: unknown, page: PageQuery): Promise<ReportPage> {
  const parsed = reportFilterSchema.safeParse(filterInput);
  if (!parsed.success) throw new HttpError(400, firstError(parsed));
  const problem = filterProblem(actor, parsed.data);
  if (problem) throw new HttpError(400, problem);

  const now = new Date();
  const sort = parsed.data.sort ?? DEFAULT_SORT;
  const base = [...scopeOf(actor), ...filterQueries(actor, parsed.data, now)];
  const order = sort === "oldest" ? [Query.orderAsc("createdAt"), Query.orderAsc("$id")] : [Query.orderDesc("createdAt"), Query.orderDesc("$id")];
  const queries = [...base, ...order, ...(page.cursor ? [Query.cursorAfter(page.cursor)] : []), Query.limit(rowsToFetch(page.limit))];
  let rows;
  try {
    rows = sort === "urgent" ? await rowsByUrgency(actor, base, parsed.data.priority, page) : (await adminServices().tablesDB.listRows({ ...reportTable, queries })).rows;
  } catch (err) {
    if (err instanceof HttpError) throw err;
    // A cursor that names no row is a bad request, not a server fault.
    if (page.cursor && (err as { code?: number })?.code === 400) throw new HttpError(400, "Invalid page reference.");
    throw err;
  }
  // The counts are an extra: if they cannot be read, the page of reports is still returned, without them.
  const counts = page.cursor
    ? null
    : summarise(actor, now).catch((err) => {
        console.error("The report counts could not be read:", (err as { type?: string })?.type ?? "connection failure");
        return null;
      });
  // The reports a student asked again about come first in the queue of the office and of the warden (lib/ask-again.ts):
  // they are read on their own, the one that has waited longest on top. The first page puts them in front, and every page
  // leaves exactly those out of its ordinary rows. They pass the same filter as the rest, so a filtered list has only its own.
  const askedFirst = putsAskedFirst(actor);
  // The rule is applied again to every row, whatever the query returned.
  const front = askedFirst ? ((await askedAgainRows(base)) ?? []).map(toReport).filter((r) => canViewReport(actor, r) && comesFirst(r)) : [];
  const [names, summary] = await Promise.all([currentNames(), counts]);
  const cut = toPage(rows.map(toReport).filter((r) => canViewReport(actor, r)), page.limit);
  // Only a report that stands in front is left out here. One that could not be read, and one beyond the number the front
  // holds, stays at its ordinary place: no report is ever lost from sight.
  const inFront = new Set(front.map((r) => r.id));
  const ordinary = cut.items.filter((r) => !inFront.has(r.id));
  const shown = await withBestTimes(actor, [...(page.cursor ? [] : front), ...ordinary]);
  return { reports: shown.map((r) => forViewer(actor, withCurrentNames(r, names))), nextCursor: cut.nextCursor, summary };
}

/**
 * The reports that wait after "Ask again", inside what the caller may see
 * and has filtered: the one asked about longest ago first. Null when they
 * could not be read; the queue is shown all the same.
 */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
async function askedAgainRows(base: string[]): Promise<any[] | null> {
  try {
    const { rows } = await adminServices().tablesDB.listRows({
      ...reportTable,
      queries: [...base, Query.equal("askAgainWaiting", true), Query.equal("status", [...WAITING_STATUSES]), Query.orderAsc("askedAgainAt"), Query.limit(ASKED_FIRST_SHOWN)],
    });
    return rows;
  } catch (err) {
    console.error("The reports asked about again could not be read:", (err as { type?: string })?.type ?? "connection failure");
    return null;
  }
}

/**
 * For a technician, each of their jobs with two things from the student's
 * own profile: the time the student wrote as the best one for a visit, and
 * whether "Call student" is offered (the student asked to be called and has
 * a number stored; lib/call-student.ts). The number itself is not read
 * here. Nobody else gets either. If the profiles cannot be read, the jobs
 * are shown without them.
 */
async function withBestTimes(viewer: Actor, reports: ReportDTO[]): Promise<ReportDTO[]> {
  if (viewer.role !== "technician" || reports.length === 0) return reports;
  const ids = [...new Set(reports.map((r) => r.studentId).filter(Boolean))];
  if (ids.length === 0) return reports;
  try {
    const { rows } = await adminServices().tablesDB.listRows({ databaseId: DATABASE_ID, tableId: TABLES.users, queries: [Query.equal("$id", ids), Query.limit(ids.length)] });
    const wishes = new Map(rows.map((row) => [row.$id, {
      best: typeof row.bestVisitTime === "string" && row.bestVisitTime.trim() ? (row.bestVisitTime as string) : null,
      slots: slotsFromText(row.visitSlots),
      call: { visitNotify: (row.visitNotify as string | null) ?? null, hasPhone: typeof row.phoneEnc === "string" && row.phoneEnc.length > 0 },
    }]));
    return reports.map((r) => {
      const wish = wishes.get(r.studentId);
      if (!wish || !canViewReport(viewer, r)) return r;
      return { ...r, bestVisitTime: wish.best, visitSlots: wish.slots, canCall: canCallStudent(viewer, r, wish.call) };
    });
  } catch (err) {
    console.error("The students' best visit times could not be read:", (err as { type?: string })?.type ?? "connection failure");
    return reports;
  }
}

/**
 * The report as this viewer may see it: the rating only for the resident who
 * gave it, the assigned technician and administrators; the trace of the last
 * message only for those who may read the messages.
 */
const forViewer = (viewer: Actor, report: ReportDTO): ReportDTO => ({
  ...report,
  // A warden needs the report, not the accounts behind it: no account ID of the student or the technician is sent.
  ...(viewer.role === "warden" ? { studentId: "", assignedToId: null } : {}),
  // A technician gets their own job: the student's name and place, not the student's account ID.
  ...(viewer.role === "technician" ? { studentId: "" } : {}),
  // Which other report a duplicate was merged into is the office's business: a student could not open that report anyway.
  ...(viewer.role === "admin" ? {} : { duplicateOfId: null }),
  ...(canSeeRating(viewer, report) ? {} : { rating: null }),
  ...(canReadMessages(viewer, report) ? {} : { lastMessageAt: null, lastMessageFrom: null }),
});

/** A single report as sent to the pages: with the people's current names, shaped for the viewer. */
export async function forDisplay(viewer: Actor, report: ReportDTO): Promise<ReportDTO> {
  const [shown] = await withBestTimes(viewer, [report]);
  return forViewer(viewer, withCurrentNames(shown, await currentNames()));
}

/** The report, if it exists and the caller may see it. "Not found" is used for both cases. */
export async function getReportFor(actor: Actor, reportId: string): Promise<ReportDTO> {
  let report: ReportDTO;
  try {
    report = toReport(await adminServices().tablesDB.getRow({ ...reportTable, rowId: reportId }));
  } catch (err) {
    // Only "no such report" is "not found". A database that did not answer says nothing about the report: the person is told to try again.
    if (readFailure(err) === "not-found") throw new HttpError(404, "Report not found.");
    console.error("A report could not be read:", (err as { type?: string })?.type ?? "connection failure");
    throw new HttpError(503, READ_UNAVAILABLE_MESSAGE);
  }
  // Do not reveal that a report exists to someone who may not see it.
  if (!canViewReport(actor, report)) throw new HttpError(404, "Report not found.");
  return report;
}

export async function listHistory(actor: Actor, reportId: string): Promise<HistoryDTO[]> {
  await getReportFor(actor, reportId); // same visibility as the report itself
  const { rows } = await adminServices().tablesDB.listRows({
    ...historyTable,
    queries: [Query.equal("reportId", reportId), Query.orderAsc("timestamp"), Query.limit(500)],
  });
  return rows.map(toHistory);
}

/* ------------------------------------------------------------------ */
/* Photos                                                              */
/* ------------------------------------------------------------------ */

/** The photo must exist, have been uploaded by this caller, and not be used by another report. */
async function claimPhoto(actor: Actor, fileId: string, forReportId?: string) {
  const { storage, tablesDB } = adminServices();
  let name: string;
  try {
    name = (await storage.getFile({ bucketId: PHOTO_BUCKET_ID, fileId })).name;
  } catch {
    throw new HttpError(400, "The photo could not be found. Upload it again.");
  }
  if (!photoBelongsTo(name, actor.id)) throw new HttpError(403, "That photo was not uploaded by you.");
  // A file is the photo of one report only, whether as the photo of the fault or as the photo of the finished repair.
  const { rows } = await tablesDB.listRows({ ...reportTable, queries: [Query.or([Query.equal("photoFileId", fileId), Query.equal("completionPhotoId", fileId)]), Query.limit(2)] });
  if (rows.some((r) => r.$id !== forReportId)) throw new HttpError(400, "That photo is already attached to another report.");
}

/** Whether any report refers to this photo. For the daily clean-up of uploads that were never attached. */
export async function photoIsAttached(fileId: string): Promise<boolean> {
  // Also the photo of a finished repair is attached: without this the daily job would remove it as an upload nobody used.
  const { total } = await adminServices().tablesDB.listRows({ ...reportTable, queries: [Query.or([Query.equal("photoFileId", fileId), Query.equal("completionPhotoId", fileId)]), Query.limit(1)] });
  return total > 0;
}

/** The report a photo belongs to, if the caller may see that report. */
export async function reportForPhoto(actor: Actor, fileId: string): Promise<ReportDTO> {
  const { rows } = await adminServices().tablesDB.listRows({ ...reportTable, queries: [Query.or([Query.equal("photoFileId", fileId), Query.equal("completionPhotoId", fileId)]), Query.limit(1)] });
  const report = rows[0] ? toReport(rows[0]) : null;
  if (!report || !canViewReport(actor, report)) throw new HttpError(404, "Photo not found.");
  return report;
}

/* ------------------------------------------------------------------ */
/* Changes                                                             */
/* ------------------------------------------------------------------ */

const photoIdOf = (body: unknown): string | null => {
  const id = (body as { photoFileId?: unknown })?.photoFileId;
  if (id === undefined || id === null || id === "") return null;
  if (typeof id !== "string" || id.length > 36) throw new HttpError(400, "Invalid photo reference.");
  return id;
};

/**
 * The columns a resident fills in, from a validated form. The location is
 * stored as its own two columns. For a fault in a shared area nobody's room
 * is entered, so the permission for entry in absence is not kept.
 * `bedLetter` is the resident's bed from the server's records; it is stored
 * only for "my bed area". A report about a room or a shared area is written
 * without that column, exactly as before Phase 4.
 */
function contentOf(input: ReportInput, bedLetter: string | null) {
  const { location, area, ...rest } = input;
  const place = storedLocation({ location, area });
  const letter = storedBed(location, bedLetter);
  return { ...rest, ...place, ...(letter ? { bedLetter: letter } : {}), entryAllowed: place.locationType === "shared" ? false : rest.entryAllowed };
}

/** The resident's bed for a report "at my bed", read from the records. Refuses when no bed is set. For any other place: null, and nothing is read. */
async function bedFor(actor: Actor, location: ReportInput["location"]): Promise<string | null> {
  if (location !== "bed") return null;
  const bedLetter = await bedLetterOfResident(actor.id);
  const problem = bedProblem(location, bedLetter);
  if (problem) throw new HttpError(400, problem);
  return bedLetter;
}

export async function createReport(actor: Actor, body: unknown, request?: Request): Promise<ReportDTO> {
  if (!canCreateReport(actor)) throw new HttpError(403, "Only residents can submit fault reports.");
  const parsed = reportInputSchema.safeParse(body);
  if (!parsed.success) throw new HttpError(400, firstError(parsed));
  const photoFileId = photoIdOf(body);
  if (photoFileId) await claimPhoto(actor, photoFileId);

  // Who and where come from the server's own records, never from the request.
  // A resident without a room today reads their earlier reports but submits none.
  const [profile, residence] = await Promise.all([getProfile(actor.id), residenceFor(actor.id)]);
  if (!residence) throw new HttpError(403, "You have no room in a dormitory at the moment, so a report cannot be submitted. Contact the dormitory office.");
  const bedLetter = await bedFor(actor, parsed.data.location);

  // Counting and writing happen under a lock, so two reports sent at the same moment cannot both pass the limit.
  return oneAtATime("report", actor.id, async () => {
  const { total } = await adminServices().tablesDB.listRows({ ...reportTable, queries: [Query.equal("studentId", actor.id), Query.greaterThan("createdAt", windowStart()), Query.limit(1)] });
  const over = reportLimitProblem(total, parsed.data.urgency);
  if (over) {
    const limit = parsed.data.urgency === "emergency" ? EMERGENCY_REPORT_LIMIT : REPORT_LIMIT;
    await recordEvent({ type: "rate-limited", outcome: "refused", actorId: actor.id, actorRole: actor.role, targetType: "report", detail: `Limit of ${limit} reports in 24 hours reached.` }, request);
    throw new HttpError(429, over);
  }
  const now = new Date().toISOString();
  const id = ID.unique();
  const data = {
    ...contentOf(parsed.data, bedLetter),
    priority: priorityForClassification(parsed.data.urgency),
    priorityOverridden: false,
    photoFileId,
    status: "open",
    studentId: actor.id,
    // The account's own name (actor.name) is the current one; the profile
    // row's copy is only a fallback.
    studentName: actor.name || profile?.name || "",
    // The names are kept as text: the record of where the fault was. The IDs go beside them.
    dormitory: residence.dormitoryName,
    roomNumber: residence.roomNumber,
    dormitoryId: residence.dormitoryId,
    roomId: residence.roomId,
    assignedTo: null,
    assignedToId: null,
    notFixedCount: 0,
    createdAt: now,
    updatedAt: now,
  };
  const parties = { title: data.title, studentId: actor.id, dormitory: data.dormitory, roomNumber: data.roomNumber, locationType: data.locationType, area: data.area, assignedToId: null };
  const messages = notificationsForChanges([{ type: "created", to: "open" }], parties, parties, actor.id, await administratorIds());
  await inTransaction(async (transactionId) => {
    await adminServices().tablesDB.createRow({ ...reportTable, rowId: id, transactionId, permissions: [], data });
    await logRow(transactionId, { id, studentId: actor.id }, actor, { type: "created", to: "open" }, now);
    for (const m of messages) await notify(transactionId, m.userId, m.message, now);
  });
  return toReport({ $id: id, ...data });
  });
}

/**
 * A fault report about a shared area that the system writes for a member
 * of staff: a cleaner who could not clean it (lib/server/cleaning.ts). The
 * place comes from the stored area, never from a request, and the sender is
 * the member of staff who is signed in. `also` writes more rows in the same
 * transaction (the mark of the round): the report and the mark exist
 * together or not at all.
 */
export async function createAreaReport(
  sender: Actor,
  input: { title: string; description: string; category: string; dormitoryId: string; dormitoryName: string; area: string },
  also?: (transactionId: string, reportId: string, at: string) => Promise<void>,
): Promise<{ id: string }> {
  const now = new Date().toISOString();
  const id = ID.unique();
  const data = {
    title: input.title,
    category: input.category,
    urgency: "normal",
    description: input.description,
    // A shared area: nobody's room is entered, so there is no question of entry in somebody's absence.
    locationType: "shared",
    area: input.area,
    entryAllowed: false,
    priority: priorityForClassification("normal"),
    priorityOverridden: false,
    photoFileId: null,
    status: "open",
    studentId: sender.id,
    studentName: sender.name,
    dormitory: input.dormitoryName,
    roomNumber: "",
    dormitoryId: input.dormitoryId,
    roomId: null,
    assignedTo: null,
    assignedToId: null,
    notFixedCount: 0,
    createdAt: now,
    updatedAt: now,
  };
  const parties = { title: data.title, studentId: sender.id, dormitory: data.dormitory, roomNumber: data.roomNumber, locationType: data.locationType, area: data.area, assignedToId: null };
  const messages = notificationsForChanges([{ type: "created", to: "open" }], parties, parties, sender.id, await administratorIds());
  await inTransaction(async (transactionId) => {
    await adminServices().tablesDB.createRow({ ...reportTable, rowId: id, transactionId, permissions: [], data });
    await logRow(transactionId, { id, studentId: sender.id }, sender, { type: "created", to: "open" }, now);
    for (const m of messages) await notify(transactionId, m.userId, m.message, now);
    if (also) await also(transactionId, id, now);
  });
  return { id };
}

export async function editReport(actor: Actor, reportId: string, body: unknown): Promise<ReportDTO> {
  const report = await getReportFor(actor, reportId);
  if (!canEditReport(actor, report)) {
    throw new HttpError(403, "This report can no longer be edited.");
  }
  const parsed = reportInputSchema.safeParse(body);
  if (!parsed.success) throw new HttpError(400, firstError(parsed));
  const requestedPhoto = photoIdOf(body);
  const photoFileId = requestedPhoto ?? report.photoFileId;
  if (requestedPhoto && requestedPhoto !== report.photoFileId) await claimPhoto(actor, requestedPhoto, report.id);
  const bedLetter = await bedFor(actor, parsed.data.location);

  return change(report, actor, {
    ...contentOf(parsed.data, bedLetter),
    // A report that was about a bed and is not any more loses the letter.
    ...(report.bedLetter && parsed.data.location !== "bed" ? { bedLetter: null } : {}),
    priority: priorityForClassification(parsed.data.urgency),
    photoFileId,
  }, [{ type: "edited" }]);
}

export async function setStatus(actor: Actor, reportId: string, to: unknown, reasonInput?: unknown): Promise<ReportDTO> {
  const report = await getReportFor(actor, reportId);
  if (typeof to !== "string" || !(STATUS_VALUES as readonly string[]).includes(to)) {
    throw new HttpError(400, "Choose a valid status.");
  }
  if (!canSetStatus(actor, report, to)) {
    throw new HttpError(403, `You cannot change this report from "${report.status}" to "${to}".`);
  }
  // An administrator closes a report only with a reason, which the student reads (Phase 4, Step D).
  if (closingNeedsReason(actor.role, to)) {
    const reason = closeReasonSchema.safeParse(reasonInput);
    if (!reason.success) throw new HttpError(400, firstError(reason));
    return change(report, actor, { ...closingFields("admin", reason.data), entryAuthorisedAt: null }, [{ type: "status", from: report.status, to, note: reason.data }]);
  }
  // An emergency authorisation does not outlive a change of status.
  return change(report, actor, { status: to, entryAuthorisedAt: null }, [{ type: "status", from: report.status, to }]);
}

/**
 * The warden's decision about a new report of their dormitory (Phase 5,
 * lib/review.ts): "checked" marks it as a real fault; "not-a-fault" rejects
 * it with a reason the student reads. A report of another dormitory is "not
 * found", because the warden may not see it at all.
 */
export async function reviewReport(actor: Actor, reportId: string, body: unknown): Promise<ReportDTO> {
  const report = await getReportFor(actor, reportId);
  const decision = (body as { decision?: unknown })?.decision;
  if (!isReviewDecision(decision)) throw new HttpError(400, "Choose what to do with the report.");
  if (decision === "not-a-fault") return rejectReport(actor, reportId, body);
  const problem = reviewProblem(actor, report);
  if (problem) throw new HttpError(403, problem);
  return change(report, actor, { reviewedAt: new Date().toISOString(), reviewedById: actor.id }, [{ type: "reviewed" }]);
}

/**
 * Reject a report as not a fault: an administrator, before any work has
 * started, with a reason the student reads. The report is closed and
 * remembers that it was rejected; the history keeps the reason.
 */
export async function rejectReport(actor: Actor, reportId: string, body: unknown): Promise<ReportDTO> {
  const report = await getReportFor(actor, reportId);
  const problem = rejectProblem(actor, report);
  if (problem) throw new HttpError(403, problem);
  const reason = closeReasonSchema.safeParse((body as { reason?: unknown })?.reason);
  if (!reason.success) throw new HttpError(400, firstError(reason));
  return change(report, actor, { ...closingFields("rejected", reason.data), entryAuthorisedAt: null }, [{ type: "rejected", from: report.status, to: "closed", note: reason.data }]);
}

/**
 * The technician of the job adds the photo of the finished repair
 * (lib/completion-photo.ts). Body: { photoFileId }, the ID the upload
 * returned. The file must be one this technician uploaded and must not be
 * the photo of another report. Sending the photo the report already has
 * changes nothing.
 */
export async function attachCompletionPhoto(actor: Actor, reportId: string, body: unknown): Promise<ReportDTO> {
  const report = await getReportFor(actor, reportId);
  if (!canAddCompletionPhoto(actor, report)) throw new HttpError(403, NOT_YOUR_JOB_MESSAGE);
  if (!completionPhotoOpen(report.status)) throw new HttpError(409, NOT_NOW_MESSAGE);
  const parsed = completionPhotoSchema.safeParse(body);
  if (!parsed.success) throw new HttpError(400, firstError(parsed));
  const fileId = parsed.data.photoFileId;
  if (report.completionPhotoId === fileId) return report;
  await claimPhoto(actor, fileId, report.id);
  // How often the photo of this report was set already, counted from its history.
  const { rows } = await adminServices().tablesDB.listRows({ ...historyTable, queries: [Query.equal("reportId", report.id), Query.equal("type", "note"), Query.limit(200)] });
  const over = completionPhotoLimitProblem(rows.filter((row) => isCompletionPhotoEntry({ type: row.type, to: row.to })).length);
  if (over) throw new HttpError(429, over);
  return change(report, actor, { completionPhotoId: fileId }, [{ type: "note", to: COMPLETION_PHOTO_MARK }]);
}

/* ------------------------------------------------------------------ */
/* Duplicates (lib/duplicates.ts; Group E of the order of 2026-12-07)   */
/* ------------------------------------------------------------------ */

/** The senders of the reports that were merged into this one, each with the title of their own report. An unreadable list is an empty one: a repair is never held up by it. */
async function duplicateSendersOf(reportId: string): Promise<{ studentId: string; title: string }[]> {
  try {
    const { rows } = await adminServices().tablesDB.listRows({ ...reportTable, queries: [Query.equal("duplicateOfId", reportId), Query.equal("status", "closed"), Query.limit(DUPLICATES_TOLD_MAX)] });
    return rows.filter((row) => row.closeKind === "duplicate" && row.studentId).map((row) => ({ studentId: String(row.studentId), title: String(row.title ?? "") }));
  } catch (err) {
    console.error("The duplicates of a report could not be read:", (err as { type?: string })?.type ?? "connection failure");
    return [];
  }
}

/** One report the administrator can keep, as a short line. No student is named in it. */
export type MergeCandidate = {
  id: string; title: string; category: string; status: string; dormitory: string; roomNumber: string; locationType: string; area: string | null; bedLetter: string | null;
  createdAt: string; samePlace: boolean; sameCategory: boolean;
};

/**
 * What the reports queue shows about duplicates of one report: the reports
 * it could be merged into (only while it can be merged), how many reports
 * were merged into it, and, for a merged report, the one that was kept.
 * Administrators only.
 */
export async function duplicateInfo(actor: Actor, reportId: string): Promise<{ candidates: MergeCandidate[]; merged: number; into: { id: string; title: string } | null }> {
  if (actor.role !== "admin") throw new HttpError(403, "Only an administrator can merge reports.");
  const report = await getReportFor(actor, reportId);
  const { tablesDB } = adminServices();
  const [others, merged, into] = await Promise.all([
    canBeRejected(report.status) && report.dormitoryId
      ? tablesDB.listRows({ ...reportTable, queries: [Query.equal("dormitoryId", report.dormitoryId), Query.equal("status", ["open", "assigned", "in-progress"]), Query.orderDesc("createdAt"), Query.limit(200)] }).then((list) => list.rows.map(toReport))
      : Promise.resolve([] as ReportDTO[]),
    tablesDB.listRows({ ...reportTable, queries: [Query.equal("duplicateOfId", report.id), Query.limit(1)] }).then((list) => list.total),
    report.duplicateOfId
      ? tablesDB.getRow({ ...reportTable, rowId: report.duplicateOfId }).then((row) => ({ id: row.$id, title: String(row.title ?? "") })).catch(() => null)
      : Promise.resolve(null),
  ]);
  const candidates = sortCandidates(report, others).slice(0, DUPLICATE_CANDIDATES_SHOWN).map((other): MergeCandidate => ({
    id: other.id, title: other.title, category: other.category, status: shownStatus(other), dormitory: other.dormitory, roomNumber: other.roomNumber,
    locationType: other.locationType, area: other.area, bedLetter: other.bedLetter, createdAt: other.createdAt,
    samePlace: samePlace(report, other), sameCategory: other.category === report.category,
  }));
  return { candidates, merged, into };
}

/**
 * Merge a report into another one as a duplicate. Body: { intoId }.
 * Administrators only; before work on the report has started; into an
 * unfinished report of the same dormitory. The report is closed with the
 * kind "duplicate" and remembers the report that is kept; both get a line
 * in their history; a visit code is made void; the student is told. All of
 * it is written in one transaction. Nothing is deleted or copied.
 */
export async function mergeReport(actor: Actor, reportId: string, body: unknown): Promise<ReportDTO> {
  if (actor.role !== "admin") throw new HttpError(403, "Only an administrator can merge reports.");
  const parsed = mergeSchema.safeParse(body);
  if (!parsed.success) throw new HttpError(400, firstError(parsed));
  const report = await getReportFor(actor, reportId);
  // One merge at a time in a dormitory, so that two reports are never merged into each other by two presses.
  return oneAtATime("report-merge", report.dormitoryId ?? "none", async () => {
    const target = await getReportFor(actor, parsed.data.intoId).catch((err) => {
      if (err instanceof HttpError && err.status === 404) return null;
      throw err;
    });
    const problem = mergeProblem(actor, report, target);
    if (problem || !target) throw new HttpError(target ? 409 : 400, problem ?? "Choose the report to keep from the list.");
    const cancel = await cancellingCode(report.id);
    return change(report, actor, { ...duplicateFields(target.id), entryAuthorisedAt: null }, [{ type: "merged", from: report.status, to: "closed" }], [], async (transactionId, at) => {
      await logRow(transactionId, target, actor, { type: "merged", to: "kept", note: KEPT_NOTE }, at);
      if (cancel) await cancel(transactionId, at);
    });
  });
}

export async function assignTechnician(actor: Actor, reportId: string, technicianId: unknown): Promise<ReportDTO> {
  const report = await getReportFor(actor, reportId);
  if (!canAssign(actor, report)) throw new HttpError(403, "You cannot assign this report.");

  let technician: { id: string; name: string } | null = null;
  if (technicianId !== null && technicianId !== "") {
    if (typeof technicianId !== "string") throw new HttpError(400, "Choose a valid technician.");
    // The account must really be a technician. The name is never taken from
    // the request: it is the technician account's current name.
    const profile = await getProfile(technicianId);
    if (!profile || profile.role !== "technician") throw new HttpError(400, "Choose a valid technician.");
    // A technician on leave gets no new work (lib/staff.ts). Leaving the report with the technician it has is not new work.
    const onLeave = assignOnLeaveProblem(profile, report.assignedToId);
    if (onLeave) throw new HttpError(409, onLeave);
    // Since Group E of the order of 2026-12-07: nor does a closed account, or a technician who does not repair this kind of fault.
    const wrongPerson = assignTradeProblem(profile, report.category, report.assignedToId);
    if (wrongPerson) throw new HttpError(409, wrongPerson);
    technician = { id: profile.id, name: (await currentNames()).get(profile.id) || profile.name };
  }

  // Naming a technician does not start the work: that takes a verified visit (lib/visit.ts).
  const nextStatus = statusAfterAssignment(report.status, report.assignedToId, technician?.id ?? null);
  const otherPerson = (technician?.id ?? null) !== report.assignedToId;
  const entries: LogInput[] = [{ type: "assignment", from: report.assignedTo, to: technician?.name ?? null }];
  if (nextStatus !== report.status) entries.push({ type: "status", from: report.status, to: nextStatus });
  return change(report, actor, {
    assignedTo: technician?.name ?? null,
    assignedToId: technician?.id ?? null,
    status: nextStatus,
    // What was arranged for the earlier technician does not pass to the next one.
    ...(otherPerson ? { entryAuthorisedAt: null } : {}),
  }, entries, [], otherPerson ? await cancellingCode(report.id) : undefined);
}

/**
 * The extra write that makes a report's visit code void, if it has one that
 * could still be used. Should this read fail, the code is void all the same:
 * a code works only for the technician it was made for (codeState).
 */
async function cancellingCode(reportId: string): Promise<Alongside | undefined> {
  const row = await adminServices().tablesDB.getRow({ ...codeTable, rowId: reportId }).catch(() => null);
  if (!row || row.usedAt || row.voidedAt) return undefined;
  return async (transactionId, at) => {
    await adminServices().tablesDB.updateRow({ ...codeTable, rowId: reportId, transactionId, data: { voidedAt: at, updatedAt: at } });
  };
}

export async function overridePriority(actor: Actor, reportId: string, body: unknown): Promise<ReportDTO> {
  const report = await getReportFor(actor, reportId);
  if (!canOverridePriority(actor)) throw new HttpError(403, "Only an administrator can change a report's priority.");
  const parsed = priorityOverrideSchema.safeParse(body);
  if (!parsed.success) throw new HttpError(400, firstError(parsed));
  return change(report, actor, {
    priority: parsed.data.priority,
    priorityOverridden: true,
    priorityReason: parsed.data.reason,
  }, [{ type: "priority", from: report.priority, to: parsed.data.priority, note: parsed.data.reason }]);
}

/**
 * Set, move or remove the planned time of the technician's visit. The day
 * and the time arrive as the dormitory's clock shows them and are stored in
 * UTC. The student and the technician are told, and the history keeps the
 * change. Body: { date, time }, or { clear: true } to remove the plan.
 */
export async function planVisit(actor: Actor, reportId: string, body: unknown): Promise<ReportDTO> {
  const report = await getReportFor(actor, reportId);
  const problem = planProblem(actor, report);
  if (problem) throw new HttpError(403, problem);
  if ((body as { clear?: unknown })?.clear === true) {
    if (!report.visitAt) return report;
    return change(report, actor, { visitAt: null }, [{ type: "visit-planned", from: report.visitAt, to: null }]);
  }
  const parsed = visitTimeSchema.safeParse(body);
  if (!parsed.success) throw new HttpError(400, firstError(parsed));
  const at = clockToUtc(parsed.data.date, parsed.data.time);
  const wrong = timeProblem(at);
  if (wrong || !at) throw new HttpError(400, wrong ?? "Choose a day and a time.");
  const visitAt = at.toISOString();
  if (report.visitAt && new Date(report.visitAt).getTime() === at.getTime()) return report;
  return change(report, actor, { visitAt }, [{ type: "visit-planned", from: report.visitAt, to: visitAt }]);
}

/**
 * "Need parts" (lib/parts.ts): the technician of a job in progress records
 * what is missing and when they come again. The report goes back to waiting
 * for the visit, with the mark and the reason beside it and the new visit
 * time; the history keeps both, and the student is told. Body: { reason,
 * date, time }, the day and the time as the dormitory's clock shows them.
 */
export async function needParts(actor: Actor, reportId: string, body: unknown, request?: Request): Promise<ReportDTO> {
  const report = await getReportFor(actor, reportId);
  const problem = needPartsProblem(actor, report);
  if (problem) throw new HttpError(403, problem);
  const parsed = partsInputSchema.safeParse(body);
  if (!parsed.success) throw new HttpError(400, firstError(parsed));
  const at = clockToUtc(parsed.data.date, parsed.data.time);
  const wrong = timeProblem(at);
  if (wrong || !at) throw new HttpError(400, wrong ?? "Choose a day and a time.");

  // Counting and writing happen one after the other for one report, so two requests sent together cannot both pass the limit.
  return oneAtATime("parts", reportId, async () => {
    const since = new Date(Date.now() - 24 * 3600_000).toISOString();
    const { total } = await adminServices().tablesDB.listRows({
      ...historyTable,
      queries: [Query.equal("reportId", reportId), Query.equal("type", "parts-needed"), Query.greaterThan("timestamp", since), Query.limit(1)],
    });
    if (total >= MAX_PARTS_PER_DAY) {
      await recordEvent({ type: "rate-limited", outcome: "refused", actorId: actor.id, actorRole: actor.role, targetType: "parts", targetId: reportId, detail: `More than ${MAX_PARTS_PER_DAY} "need parts" records in 24 hours.` }, request);
      throw new HttpError(429, `"Need parts" was already recorded ${MAX_PARTS_PER_DAY} times for this report in 24 hours. Please contact the dormitory office.`);
    }
    const now = new Date().toISOString();
    const visitAt = at.toISOString();
    return change(report, actor, { status: "assigned", partsNeededAt: now, partsNote: parsed.data.reason, visitAt }, [
      { type: "parts-needed", from: report.status, to: "assigned", note: parsed.data.reason },
      { type: "visit-planned", from: report.visitAt, to: visitAt },
    ]);
  });
}

/** "Parts arrived": the technician of a job that waits for parts says so. The mark is removed, the visit time stays, and the student is told. */
export async function partsArrived(actor: Actor, reportId: string): Promise<ReportDTO> {
  const report = await getReportFor(actor, reportId);
  const problem = partsArrivedProblem(actor, report);
  if (problem) throw new HttpError(403, problem);
  return change(report, actor, { partsNeededAt: null, partsNote: null }, [{ type: "parts-arrived" }]);
}

/**
 * "Ask again" (lib/ask-again.ts): the student who sent a report that has
 * waited longer than promised asks the office once more, at most once in
 * 24 hours for one report. The press is written into the history, every
 * administrator and the warden of the dormitory are told, and the report
 * comes first in their queue until the office answers. All of it is saved
 * in one transaction. The request carries nothing but the report.
 */
export async function askAgain(actor: Actor, reportId: string, request?: Request): Promise<ReportDTO> {
  const seen = await getReportFor(actor, reportId);
  const early = askAgainProblem(actor, seen);
  if (early && early.status !== 429) throw new HttpError(early.status, early.message);

  // Checking and writing happen one after the other for one report, so two presses sent together cannot both pass.
  return oneAtATime("ask-again", reportId, async () => {
    const report = await getReportFor(actor, reportId);
    const problem = askAgainProblem(actor, report);
    if (problem) {
      if (problem.status === 429) {
        await recordEvent({ type: "rate-limited", outcome: "refused", actorId: actor.id, actorRole: actor.role, targetType: "ask-again", targetId: reportId, detail: `"Ask again" more than once in ${ASK_AGAIN_HOURS} hours.` }, request);
      }
      throw new HttpError(problem.status, problem.message);
    }
    const [administrators, wardens] = await Promise.all([administratorIds(), wardenIdsOf(report.dormitoryId)]);
    const told = askAgainNotifications(report, administrators, wardens);
    return change(report, actor, { askedAgainAt: new Date().toISOString(), askAgainWaiting: true }, [{ type: "asked-again" }], [], async (transactionId, at) => {
      for (const one of told) await notify(transactionId, one.userId, one.message, at);
    });
  });
}

export async function saveNote(actor: Actor, reportId: string, note: unknown): Promise<ReportDTO> {
  const report = await getReportFor(actor, reportId);
  if (!canWriteNote(actor, report)) throw new HttpError(403, "You cannot add a note to this report.");
  const parsed = resolutionNoteSchema.safeParse(note);
  if (!parsed.success) throw new HttpError(400, firstError(parsed));
  return change(report, actor, { resolutionNote: parsed.data }, [{ type: "note", note: parsed.data }]);
}

/* ------------------------------------------------------------------ */
/* The resident's answer after a repair                                */
/* ------------------------------------------------------------------ */

/** The resident confirms that the fault is fixed, with an optional rating. The report is closed. */
export async function confirmRepair(actor: Actor, reportId: string, body: unknown): Promise<ReportDTO> {
  const report = await getReportFor(actor, reportId);
  const problem = confirmProblem(actor, report);
  if (problem) throw new HttpError(403, problem);
  const parsed = confirmInputSchema.safeParse(body);
  if (!parsed.success) throw new HttpError(400, firstError(parsed));
  const rating = parsed.data.rating ?? null;
  return change(report, actor, { ...closingFields("student"), confirmedAt: new Date().toISOString(), rating }, [
    // The rating is not written into the history: all staff read the history, but only some may see the rating.
    { type: "confirmed", from: "resolved", to: "closed" },
  ]);
}

/** The resident says the fault is not fixed, with a reason. The report goes back to its technician for a new visit (decision D35), or to the open queue without one. */
export async function reportNotFixed(actor: Actor, reportId: string, body: unknown): Promise<ReportDTO> {
  const report = await getReportFor(actor, reportId);
  const problem = notFixedProblem(actor, report);
  if (problem) throw new HttpError(403, problem);
  const parsed = notFixedInputSchema.safeParse(body);
  if (!parsed.success) throw new HttpError(400, firstError(parsed));
  // With no technician on the report, the administrators are told instead.
  const administrators = report.assignedToId ? [] : await administratorIds();
  const back = restingStatus(!!(report.assignedToId || report.assignedTo));
  return change(report, actor, { status: back, notFixedCount: report.notFixedCount + 1 }, [
    { type: "not-fixed", from: "resolved", to: back, note: parsed.data.reason },
  ], administrators);
}

/**
 * Write down the automatic closing of resolved reports that nobody answered
 * within seven days. Called by the daily job. Every reader already sees such
 * a report as closed; this makes the stored status agree, adds the history
 * entry and tells the resident. Running it again finds nothing left to do.
 */
export async function closeUnanswered(now: Date = new Date()): Promise<number> {
  const { tablesDB } = adminServices();
  let closed = 0;
  // Every report stored as resolved is looked at, page by page; the rule decides which are due.
  for (let cursor: string | null = null, round = 0; round < 50; round++) {
    const { rows }: { rows: Record<string, any>[] } = await tablesDB.listRows({ ...reportTable, queries: [Query.equal("status", "resolved"), Query.orderAsc("$id"), ...(cursor ? [Query.cursorAfter(cursor)] : []), Query.limit(100)] }); // eslint-disable-line @typescript-eslint/no-explicit-any
    if (!rows.length) break;
    cursor = rows[rows.length - 1].$id;
    // Reports resolved before the rule existed have no time of resolving and are left as they are.
    const due = rows.filter((row) => autoCloseDue({ status: row.status, resolvedAt: row.resolvedAt ?? null }, now));
    for (const row of due) {
      // The stored row, not the effective status: the history must say "resolved to closed".
      const stored = { ...toReport(row), status: "resolved", autoClosed: false };
      try {
        await change(stored, SYSTEM, closingFields("system"), [{ type: "confirmed", from: "resolved", to: "closed", note: "Closed automatically: no answer within 7 days." }]);
        closed++;
      } catch (err) {
        console.error("A report could not be closed automatically:", (err as { type?: string })?.type ?? "connection failure");
      }
    }
    if (rows.length < 100) break;
  }
  return closed;
}
