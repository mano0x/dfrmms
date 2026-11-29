/**
 * Rules for the administrator's main page: what needs action today, the
 * four cards, the views of the list, and how a row is described. Pure (no
 * Appwrite, no Next.js, no React) so every rule can be unit tested.
 *
 * The page opens with what needs a decision, not with reassurance, and
 * every number on it is one click away from the reports it counts. The
 * counts come from the server (lib/server/reports.ts); nothing here counts
 * rows of a page that happens to be loaded.
 */
import { isSharedArea, placeLabel } from "./fault-location";
import { dueDate, isActiveStatus, isOverdue } from "./maintenance";
import { en, type MessageKey } from "./messages/en";
import type { ReportFilter } from "./report-list";
import { SETTINGS } from "./settings";

/** A report counts as "new" for this long after it was submitted (decision D47). */
export const NEW_HOURS = SETTINGS.newReportHours;

/** The counts the page needs, over all reports, whatever view is chosen. */
export type TodayCounts = {
  /** Unfinished reports of critical priority. */
  emergencies: number;
  /** Submitted in the last 24 hours, whatever happened to them since. */
  fresh: number;
  /** Open reports nobody is assigned to. */
  withoutTechnician: number;
  /** Unfinished and past the target time of their priority. */
  overdue: number;
  /** Marked as resolved, waiting for the resident's answer. */
  awaitingConfirmation: number;
  /** Work has started and is not finished. */
  inProgress: number;
};

export const EMPTY_TODAY: TodayCounts = { emergencies: 0, fresh: 0, withoutTechnician: 0, overdue: 0, awaitingConfirmation: 0, inProgress: 0 };

/* ------------------------------------------------------------------ */
/* Views of the list                                                   */
/* ------------------------------------------------------------------ */

/**
 * What the list can show, in the order of the "Status" list of the reports
 * queue (decision D64): everything that is not closed, then each status,
 * then all reports, then the four kinds the small cards count.
 */
export const ADMIN_VIEWS = ["active", "open", "assigned", "inprogress", "awaiting", "closed", "all", "overdue", "unassigned", "emergency", "fresh"] as const;
export type AdminView = (typeof ADMIN_VIEWS)[number];

/** The name of each view, as a key of the two language files. */
export const VIEW_MESSAGE: Record<AdminView, MessageKey> = {
  active: "queue.view.active",
  open: "queue.view.open",
  assigned: "queue.view.assigned",
  inprogress: "queue.view.inprogress",
  awaiting: "queue.view.awaiting",
  closed: "queue.view.closed",
  all: "queue.view.all",
  overdue: "queue.view.overdue",
  unassigned: "queue.view.unassigned",
  emergency: "queue.view.emergency",
  fresh: "queue.view.fresh",
};

/** The same names in English. */
export const VIEW_LABEL = Object.fromEntries(ADMIN_VIEWS.map((view) => [view, en[VIEW_MESSAGE[view]]])) as Record<AdminView, string>;

/** The view the page opens with: everything that is not closed. */
export const DEFAULT_VIEW: AdminView = "active";

/** The filter the server applies for a view. Closed reports appear only in "closed" and "all". */
export function viewFilter(view: AdminView): ReportFilter {
  switch (view) {
    case "open": return { status: "open" };
    case "assigned": return { status: "assigned" };
    case "inprogress": return { status: "in-progress" };
    case "fresh": return { fresh: "1" };
    case "unassigned": return { assigned: "none" };
    case "overdue": return { overdue: "1" };
    case "awaiting": return { status: "resolved" };
    case "emergency": return { priority: "critical", active: "1" };
    case "closed": return { status: "closed" };
    case "all": return {};
    default: return { active: "1" };
  }
}

/* ------------------------------------------------------------------ */
/* The six cards and the opening line                                  */
/* ------------------------------------------------------------------ */

export type QueueCard = { view: AdminView; label: MessageKey; count: number; first: boolean };

/**
 * The six small cards of the reports queue, always in this order (decision
 * D64): what is late comes first and is the one card that stands out.
 * Clicking a card shows the reports it counts. Every number is counted by
 * the server over all reports.
 */
export function queueCards(counts: TodayCounts): QueueCard[] {
  return [
    { view: "overdue", label: "queue.card.overdue", count: counts.overdue, first: true },
    { view: "unassigned", label: "queue.card.unassigned", count: counts.withoutTechnician, first: false },
    { view: "emergency", label: "queue.card.emergency", count: counts.emergencies, first: false },
    { view: "inprogress", label: "queue.card.inprogress", count: counts.inProgress, first: false },
    { view: "awaiting", label: "queue.card.awaiting", count: counts.awaitingConfirmation, first: false },
    { view: "fresh", label: "queue.card.fresh", count: counts.fresh, first: false },
  ];
}

const reports = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

export type ActionItem = { view: AdminView; text: string };

/**
 * What needs the administrator today, most pressing first: emergencies,
 * overdue reports, reports without a technician, then new ones. Only what
 * has a count above zero is listed. A repaired report waiting for the
 * resident's answer needs nothing from the administrator and is not listed.
 */
export function needsAction(counts: TodayCounts): ActionItem[] {
  const items: ActionItem[] = [];
  if (counts.emergencies > 0) items.push({ view: "emergency", text: reports(counts.emergencies, "emergency report is not finished", "emergency reports are not finished") });
  if (counts.overdue > 0) items.push({ view: "overdue", text: reports(counts.overdue, "report is overdue", "reports are overdue") });
  if (counts.withoutTechnician > 0) items.push({ view: "unassigned", text: reports(counts.withoutTechnician, "report has no technician", "reports have no technician") });
  if (counts.fresh > 0) items.push({ view: "fresh", text: reports(counts.fresh, "report came in during the last 24 hours", "reports came in during the last 24 hours") });
  return items;
}

/** The sentence under the page's title: the most pressing thing, or that nothing needs action. Never a reassurance while something waits. */
export function leadSentence(counts: TodayCounts): string {
  const first = needsAction(counts)[0];
  if (!first) return "Nothing needs your action right now.";
  return `${first.text.charAt(0).toUpperCase()}${first.text.slice(1)}.`;
}

export type Lead = { key: MessageKey; count: number };

/**
 * The same sentence as a key of the language files and a number, so the
 * page can say it in the reader's language. In English it reads exactly as
 * `leadSentence`.
 */
export function leadMessage(counts: TodayCounts): Lead {
  const first = needsAction(counts)[0];
  if (!first) return { key: "queue.lead.none", count: 0 };
  const count = { emergency: counts.emergencies, overdue: counts.overdue, unassigned: counts.withoutTechnician, fresh: counts.fresh }[first.view as "emergency" | "overdue" | "unassigned" | "fresh"];
  return { key: `queue.lead.${first.view}.${count === 1 ? "one" : "many"}` as MessageKey, count };
}

/* ------------------------------------------------------------------ */
/* One row                                                             */
/* ------------------------------------------------------------------ */

const HOUR_MS = 60 * 60 * 1000;

/** A date as "28 Nov 2026", in the dormitory's time zone. */
export function formatDay(at: string | Date | null | undefined): string {
  const date = at ? new Date(at) : null;
  if (!date || Number.isNaN(date.getTime())) return "—";
  return new Intl.DateTimeFormat("en-GB", { timeZone: "Europe/Vilnius", day: "numeric", month: "short", year: "numeric" }).format(date);
}

/** How long ago a moment was, in whole units: "less than an hour", "5 hours", "1 day", "12 days". The real elapsed time, rounded down. */
export function elapsed(since: string | Date, now: Date = new Date()): string {
  const ms = now.getTime() - new Date(since).getTime();
  if (!(ms >= HOUR_MS)) return "less than an hour";
  const hours = Math.floor(ms / HOUR_MS);
  if (hours < 24) return `${hours} ${hours === 1 ? "hour" : "hours"}`;
  const days = Math.floor(hours / 24);
  return `${days} ${days === 1 ? "day" : "days"}`;
}

export type Waiting = { key: MessageKey; count: number };

/**
 * The same waiting time as a key of the language files and a number, so the
 * page can say it in the reader's language; null for a closed report. In
 * English it reads exactly as `waitingText`.
 */
export function waitingMessage(report: { status: string; createdAt: string }, now: Date = new Date()): Waiting | null {
  if (report.status === "closed") return null;
  const ms = now.getTime() - new Date(report.createdAt).getTime();
  if (!(ms >= HOUR_MS)) return { key: "queue.waiting.under", count: 0 };
  const hours = Math.floor(ms / HOUR_MS);
  if (hours < 24) return { key: hours === 1 ? "queue.waiting.hour.one" : "queue.waiting.hour.many", count: hours };
  const days = Math.floor(hours / 24);
  return { key: days === 1 ? "queue.waiting.day.one" : "queue.waiting.day.many", count: days };
}

/** "waiting 3 days" for a report that is not closed; nothing for a closed one. */
export function waitingText(report: { status: string; createdAt: string }, now: Date = new Date()): string {
  return report.status === "closed" ? "" : `waiting ${elapsed(report.createdAt, now)}`;
}

/** Where the fault is, for a row: the dormitory and room or area, or "No location" when the report has none. Never a lone dot. */
export function locationText(report: { dormitory?: string | null; roomNumber?: string | null; locationType?: string | null; area?: string | null }): string {
  const dormitory = (report.dormitory ?? "").trim();
  const room = (report.roomNumber ?? "").trim();
  if (!dormitory) return "No location";
  if (isSharedArea(report)) return placeLabel({ ...report, dormitory, roomNumber: room });
  return room ? placeLabel({ dormitory, roomNumber: room }) : dormitory;
}

/**
 * Where the fault is, in parts, so the page can say it in the reader's
 * language: the dormitory, and then either the room number or the shared
 * area. All three are null for a report without a dormitory.
 */
export function placeParts(report: { dormitory?: string | null; roomNumber?: string | null; locationType?: string | null; area?: string | null }): { dormitory: string | null; room: string | null; area: string | null } {
  const dormitory = (report.dormitory ?? "").trim();
  const room = (report.roomNumber ?? "").trim();
  if (!dormitory) return { dormitory: null, room: null, area: null };
  if (isSharedArea(report)) return { dormitory, room: null, area: (report.area ?? "").trim() || "other" };
  return { dormitory, room: room || null, area: null };
}

/**
 * When an unfinished report should be repaired by: the moment it was
 * submitted plus the target time of its priority, and whether that moment
 * has passed. Null for a finished report and for a date that cannot be read.
 */
export function dueOf(report: { status: string; priority: string; createdAt: string }, now: Date = new Date()): { at: Date; overdue: boolean } | null {
  if (!isActiveStatus(report.status)) return null;
  const created = new Date(report.createdAt);
  if (Number.isNaN(created.getTime())) return null;
  return { at: dueDate(created, report.priority), overdue: isOverdue(created, report.priority, report.status, now) };
}

/** What makes a row stand out. Shown by weight, a filled label and an icon, never by colour alone. */
export type RowMarks = { emergency: boolean; urgent: boolean; overdue: boolean; standsOut: boolean };

export function rowMarks(report: { status: string; priority: string; createdAt: string }, now: Date = new Date()): RowMarks {
  const active = isActiveStatus(report.status);
  const emergency = active && report.priority === "critical";
  const urgent = active && report.priority === "high";
  const created = new Date(report.createdAt);
  const overdue = !Number.isNaN(created.getTime()) && isOverdue(created, report.priority, report.status, now);
  return { emergency, urgent, overdue, standsOut: emergency || urgent || overdue };
}
