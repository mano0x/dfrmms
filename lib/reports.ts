/**
 * Browser-side data layer for fault reports. Every function calls one of the
 * application's own server routes; the server decides what the signed-in
 * user may see and do (lib/access.ts) and validates everything again.
 */
import { ApiError, api } from "./api";
import { prepareImage } from "./image-client";
import type { HistoryDTO, MergeCandidate, ReportDTO, ReportPage } from "./server/reports"; // types only - no server code is bundled
import type { ReportFilter, ReportSummary } from "./report-list";
import type { CodeView, EntryMode } from "./visit";
import type { MessageView } from "./report-messages";
import type { SharedReportView } from "./me-too";
import type { PlaceHistory, QueueExtras } from "./queue-extras";

export type Report = ReportDTO;
export type LogEntry = HistoryDTO;

export type ReportInput = { title: string; category: string; urgency: string; description: string; entryAllowed?: boolean; location?: string; area?: string | null; photoFileId?: string | null };

export type ReportListFilter = ReportFilter;
export type ReportCounts = ReportSummary;

/** One page of reports, filtered on the server. Empty filter values are left out. */
export function fetchReportPage(filter: ReportListFilter, cursor: string | null): Promise<ReportPage> {
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(filter)) if (value) params.set(key, String(value));
  if (cursor) params.set("cursor", cursor);
  const query = params.toString();
  return api<ReportPage>(`/api/reports${query ? `?${query}` : ""}`);
}

/** The counts shown in a page's headings, over everything the user may see. */
export const fetchReportCounts = async () => (await api<{ summary: ReportCounts }>("/api/reports?only=summary")).summary;

export const createReport = async (input: ReportInput) =>
  (await api<{ report: Report }>("/api/reports", { method: "POST", body: input })).report;

const patch = async (reportId: string, body: Record<string, unknown>) =>
  (await api<{ report: Report }>(`/api/reports/${encodeURIComponent(reportId)}`, { method: "PATCH", body })).report;

export const editReport = (reportId: string, input: ReportInput) => patch(reportId, { action: "edit", ...input });
export const changeStatus = (reportId: string, status: string) => patch(reportId, { action: "status", status });
/** An administrator closes a report: only with a reason, which the student reads. */
export const closeReport = (reportId: string, reason: string) => patch(reportId, { action: "status", status: "closed", reason });
/* ---------- the warden's check of a new report ---------- */

const reviewUrl = (reportId: string) => `/api/reports/${encodeURIComponent(reportId)}/review`;
/** The warden says that a new report of their dormitory is a real fault. */
export const markChecked = async (reportId: string) => (await api<{ report: Report }>(reviewUrl(reportId), { method: "POST", body: { decision: "checked" } })).report;
/** The warden says that it is not a fault, with a reason the student reads. */
export const markNotAFault = async (reportId: string, reason: string) =>
  (await api<{ report: Report }>(reviewUrl(reportId), { method: "POST", body: { decision: "not-a-fault", reason } })).report;

/* ---------- duplicates (lib/duplicates.ts) ---------- */

export type DuplicateInfo = { candidates: MergeCandidate[]; merged: number; into: { id: string; title: string } | null };
/** What the queue shows about duplicates of one report: the reports it can be merged into, how many were merged into it, and the report it was merged into. */
export const fetchDuplicateInfo = (reportId: string) => api<DuplicateInfo>(`/api/reports/${encodeURIComponent(reportId)}/duplicates`);
/** An administrator merges a report into another one as a duplicate. Only the ID of the report to keep is sent. */
export const mergeReport = (reportId: string, intoId: string) => patch(reportId, { action: "merge", intoId });

/** An administrator rejects a report as not a fault, with a reason the student reads. */
export const rejectReport = (reportId: string, reason: string) => patch(reportId, { action: "reject", reason });
export const assignTechnician = (reportId: string, technicianId: string | null) => patch(reportId, { action: "assign", technicianId });
export const overridePriority = (reportId: string, priority: string, reason: string) => patch(reportId, { action: "priority", priority, reason });
export const saveResolutionNote = (reportId: string, note: string) => patch(reportId, { action: "note", note });
/** The technician of a job adds the photo of the finished repair: the file is uploaded first, then named here. */
export const attachRepairPhoto = (reportId: string, photoFileId: string) => patch(reportId, { action: "completion-photo", photoFileId });
/** The resident's answer after a repair. */
export const confirmRepair = (reportId: string, rating: number | null) => patch(reportId, { action: "confirm", rating });
export const reportNotFixed = (reportId: string, reason: string) => patch(reportId, { action: "not-fixed", reason });

/** One report, as the server shows it to this user. */
export const fetchReport = async (reportId: string) => (await api<{ report: Report }>(`/api/reports/${encodeURIComponent(reportId)}`)).report;

/* ---------- the technician's visit ---------- */

export type VisitCodeView = CodeView;
const visitCodeUrl = (reportId: string) => `/api/reports/${encodeURIComponent(reportId)}/visit-code`;
/** The state of the visit code of the resident's own report; never the code. */
export const fetchVisitCode = async (reportId: string) => (await api<{ visitCode: VisitCodeView }>(visitCodeUrl(reportId))).visitCode;
/** Make a new visit code. This answer is the only place the code appears. */
export const requestVisitCode = async (reportId: string) =>
  (await api<{ visitCode: VisitCodeView & { code: string } }>(visitCodeUrl(reportId), { method: "POST", body: {} })).visitCode;
export const verifyVisit = (reportId: string, code: string) => patch(reportId, { action: "verify-visit", code });
export const startWithoutCode = (reportId: string, mode: EntryMode) => patch(reportId, { action: "start", mode });
export const recordNoAccess = (reportId: string, note: string) => patch(reportId, { action: "no-access", ...(note.trim() ? { note } : {}) });
export const authoriseEntry = (reportId: string, reason: string) => patch(reportId, { action: "authorise-entry", reason });
/** The planned time of the visit, typed as the dormitory's clock shows it. */
export const planVisit = (reportId: string, date: string, time: string) => patch(reportId, { action: "visit-time", date, time });
export const removeVisitPlan = (reportId: string) => patch(reportId, { action: "visit-time", clear: true });

/* ---------- the technician's job: parts, and calling the student ---------- */

/** "Need parts": what is missing, and the day and time of the next visit as the dormitory's clock shows them. */
export const needParts = (reportId: string, reason: string, date: string, time: string) => patch(reportId, { action: "need-parts", reason, date, time });
export const partsArrived = (reportId: string) => patch(reportId, { action: "parts-arrived" });
/** The student's telephone number, for the technician of the job. Each call of this is logged, and the student can see that it happened. */
export const fetchStudentPhone = async (reportId: string) =>
  (await api<{ phone: string }>(`/api/reports/${encodeURIComponent(reportId)}/phone`, { method: "POST", body: {} })).phone;

/* ---------- the administrator's queue: jobs per technician, two counts, the history of a place, the export ---------- */

/** The unfinished jobs of each technician and the two counts ("Resolved this week", "Average time to fix"). */
export const fetchQueueExtras = async () => (await api<{ extras: QueueExtras }>("/api/reports/extras")).extras;
/** The earlier reports from the place of one report. */
export const fetchPlaceHistory = async (reportId: string) => (await api<{ place: PlaceHistory }>(`/api/reports/${encodeURIComponent(reportId)}/place`)).place;

/**
 * "Export list": ask the server for the file of what the filters show and
 * hand it to the browser to save. Each export is recorded on the server.
 * Returns how many reports the file holds, and whether the list was longer.
 */
export async function exportQueue(filter: ReportListFilter, lang: string): Promise<{ count: number; cut: boolean }> {
  const body = Object.fromEntries(Object.entries({ ...filter, lang }).filter(([, value]) => value));
  const response = await fetch("/api/reports/export", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body), credentials: "same-origin" });
  if (!response.ok) {
    const data = await response.json().catch(() => null);
    throw new ApiError(data?.error || "The list could not be exported. Please try again.", response.status);
  }
  const name = /filename="([A-Za-z0-9._-]+)"/.exec(response.headers.get("Content-Disposition") ?? "")?.[1] ?? "reports.csv";
  const url = URL.createObjectURL(await response.blob());
  const link = document.createElement("a");
  link.href = url;
  link.download = name;
  document.body.appendChild(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(url);
  return { count: Number(response.headers.get("X-Exported-Rows") ?? 0), cut: response.headers.get("X-Export-Cut") === "1" };
}

/* ---------- the student's own report: may the technician enter without me? ---------- */

export const setEntryPermission = (reportId: string, allowed: boolean) => patch(reportId, { action: "entry-permission", allowed });
/** "Ask again": the student's own report has waited longer than promised. The server allows it once in 24 hours. */
export const askAgain = (reportId: string) => patch(reportId, { action: "ask-again" });

/* ---------- messages about a report ---------- */

export type ReportMessage = MessageView;
export type MessageThread = { messages: ReportMessage[]; closed: boolean; more: boolean };
const messagesUrl = (reportId: string) => `/api/reports/${encodeURIComponent(reportId)}/messages`;
/** The messages of one report, oldest first, as the server shows them to this user. */
export const fetchMessages = (reportId: string) => api<MessageThread>(messagesUrl(reportId));
/** Add a message. It cannot be changed or removed afterwards. */
export const sendMessage = async (reportId: string, text: string) =>
  (await api<{ message: ReportMessage }>(messagesUrl(reportId), { method: "POST", body: { text } })).message;

/* ---------- "Me too": reports about shared areas ---------- */

export type SharedReport = SharedReportView;
/** The unfinished reports about one shared area of the student's own dormitory, in the short form (never who reported). */
export const fetchSharedReports = async (area: string) => (await api<{ reports: SharedReport[] }>(`/api/reports/shared?area=${encodeURIComponent(area)}`)).reports;
/** The reports this student joined with "Me too". */
export const fetchJoinedReports = async () => (await api<{ reports: SharedReport[] }>("/api/reports/shared?joined=1")).reports;
/** "Me too": join a report. Nothing is sent but the report's ID in the address. */
export const joinReport = (reportId: string) => api<{ joined: true; joinedCount: number }>(`/api/reports/${encodeURIComponent(reportId)}/me-too`, { method: "POST", body: {} });
/** For staff: how many students joined a report. */
export const fetchJoinedCount = async (reportId: string) => (await api<{ joinedCount: number }>(`/api/reports/${encodeURIComponent(reportId)}/me-too`)).joinedCount;

export const fetchTimeline = async (reportId: string) =>
  (await api<{ history: LogEntry[] }>(`/api/reports/${encodeURIComponent(reportId)}/history`)).history;

/** Resize the photo in the browser, upload it, and return its file ID. */
export async function uploadPhoto(file: File): Promise<string> {
  const form = new FormData();
  form.append("photo", await prepareImage(file), "photo.jpg");
  const response = await fetch("/api/photos", { method: "POST", body: form, credentials: "same-origin" });
  const data = await response.json().catch(() => null);
  if (!response.ok) throw new ApiError(data?.error || "The photo could not be uploaded.", response.status);
  return data.photoFileId as string;
}

/** Address of a report's photo. The server checks access on every request. */
export const photoUrl = (photoFileId: string) => `/api/photos/${encodeURIComponent(photoFileId)}`;

/* ---------- dates (the server sends ISO strings) ---------- */

export const toDate = (iso: string | null | undefined): Date | null => {
  if (!iso) return null;
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? null : d;
};
export const formatDate = (iso: string | null | undefined) => toDate(iso)?.toLocaleDateString() ?? "—";
export const formatDateTime = (iso: string | null | undefined) => toDate(iso)?.toLocaleString() ?? "—";

/** Message to show for a failed request. */
export const errorMessage = (err: unknown, fallback = "The change could not be saved. Please try again.") =>
  err instanceof ApiError ? err.message : fallback;
