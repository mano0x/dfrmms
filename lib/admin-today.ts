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
import { isActiveStatus, isOverdue } from "./maintenance";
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
};

export const EMPTY_TODAY: TodayCounts = { emergencies: 0, fresh: 0, withoutTechnician: 0, overdue: 0, awaitingConfirmation: 0 };

/* ------------------------------------------------------------------ */
/* Views of the list                                                   */
/* ------------------------------------------------------------------ */

export const ADMIN_VIEWS = ["active", "fresh", "unassigned", "overdue", "awaiting", "emergency", "closed", "all"] as const;
export type AdminView = (typeof ADMIN_VIEWS)[number];

export const VIEW_LABEL: Record<AdminView, string> = {
  active: "Active reports",
  fresh: "New (last 24 hours)",
  unassigned: "Without technician",
  overdue: "Overdue",
  awaiting: "Waiting for confirmation",
  emergency: "Emergencies",
  closed: "Closed reports",
  all: "All reports",
};

/** The view the page opens with: everything that is not closed. */
export const DEFAULT_VIEW: AdminView = "active";

/** The filter the server applies for a view. Closed reports appear only in "closed" and "all". */
export function viewFilter(view: AdminView): ReportFilter {
  switch (view) {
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
/* The four cards and the opening lines                                */
/* ------------------------------------------------------------------ */

export type TodayCard = { view: AdminView; label: string; count: number };

/** The four cards, always in this order. Clicking one shows the reports it counts. */
export function todayCards(counts: TodayCounts): TodayCard[] {
  return [
    { view: "fresh", label: "New", count: counts.fresh },
    { view: "unassigned", label: "Without technician", count: counts.withoutTechnician },
    { view: "overdue", label: "Overdue", count: counts.overdue },
    { view: "awaiting", label: "Waiting for confirmation", count: counts.awaitingConfirmation },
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
