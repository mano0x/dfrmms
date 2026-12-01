/**
 * What Phase 5, Step C adds to the administrator's reports queue: how many
 * unfinished jobs each technician has, the history of a place, two more
 * counts ("Resolved this week", "Average time to fix") and the export of
 * the list. Pure (no Appwrite, no Next.js, no React) so every rule can be
 * unit tested. Module document: docs/reports-queue.md.
 *
 * Also here: what an answer means when a report could not be read. Only "no
 * such report" is "not found"; a database that did not answer is "try
 * again".
 */
import { z } from "zod";
import type { Actor } from "./access";
import { dueOf } from "./admin-today";
import { shownStatus } from "./closing";
import { LOCALES } from "./locale";
import { message, type Messages } from "./messages/en";
import { placeLine, valueWord } from "./queue-words";
import { reportFilterSchema, type ReportFilter } from "./report-list";
import { dayStartUtc } from "./security-events";
import { SETTINGS } from "./settings";
import { clockParts } from "./visit-time";

const MINUTE_MS = 60_000;
const DAY_MS = 24 * 60 * MINUTE_MS;
const ZONE = "Europe/Vilnius";

/* ------------------------------------------------------------------ */
/* A report that could not be read                                     */
/* ------------------------------------------------------------------ */

export type ReadFailure = "not-found" | "unavailable";

/**
 * What a failed read of one row means. The database answers "404" when the
 * row does not exist and "400" when the ID is not one it can look up: both
 * are "not found". Anything else (no answer at all, a time-out, an error of
 * the database itself, too many requests) says nothing about the row: the
 * person is told to try again, never that their report does not exist.
 */
export function readFailure(err: unknown): ReadFailure {
  const code = (err as { code?: unknown })?.code;
  return code === 404 || code === 400 ? "not-found" : "unavailable";
}

export const READ_UNAVAILABLE_MESSAGE = "The report could not be read right now. Please try again in a moment.";

/* ------------------------------------------------------------------ */
/* Who                                                                 */
/* ------------------------------------------------------------------ */

/** Only an administrator gets the numbers, the history of a place and the export of the queue. */
export const canUseQueueExtras = (actor: Actor): boolean => actor.role === "admin";

/* ------------------------------------------------------------------ */
/* Unfinished jobs for each technician                                 */
/* ------------------------------------------------------------------ */

/** A job a technician still has to do: assigned to them and waiting for the visit, or in progress. A repaired or closed report is no longer work. */
export const isUnfinishedJob = (status: string): boolean => status === "assigned" || status === "in-progress";

/** How many unfinished jobs each technician has, by account ID. A technician without one is not in the answer: the page shows 0. */
export function openJobsByTechnician(rows: readonly { status: string; assignedToId?: string | null }[]): Record<string, number> {
  const jobs: Record<string, number> = {};
  for (const row of rows) {
    if (!row.assignedToId || !isUnfinishedJob(row.status)) continue;
    jobs[row.assignedToId] = (jobs[row.assignedToId] ?? 0) + 1;
  }
  return jobs;
}

/* ------------------------------------------------------------------ */
/* "Resolved this week" and "Average time to fix"                      */
/* ------------------------------------------------------------------ */

/** "Average time to fix" looks at the repairs of this many days (owner, 2026-12-01). */
export const AVERAGE_FIX_DAYS = SETTINGS.averageFixDays;

/** The moment the present week began: Monday, 00:00 on the dormitory's clock. */
export function weekStartUtc(now: Date = new Date(), timeZone: string = ZONE): Date {
  const weekday = new Intl.DateTimeFormat("en-GB", { timeZone, weekday: "short" }).format(now);
  const sinceMonday = Math.max(0, ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"].indexOf(weekday));
  // The calendar day on the dormitory's clock, moved back to Monday as a plain date, then its start in that time zone.
  const today = new Date(`${clockParts(now, timeZone).date}T00:00:00.000Z`);
  today.setUTCDate(today.getUTCDate() - sinceMonday);
  return dayStartUtc(today.toISOString().slice(0, 10), timeZone);
}

/** The moment from which repairs count for "Average time to fix". */
export const fixPeriodStart = (now: Date = new Date()): Date => new Date(now.getTime() - AVERAGE_FIX_DAYS * DAY_MS);

/** A report counts as repaired when it is resolved or closed and carries the time it was marked as resolved. */
export const isRepaired = (row: { status: string; resolvedAt?: string | null }): boolean => (row.status === "resolved" || row.status === "closed") && !!row.resolvedAt;

/**
 * The average time from "sent" to "marked as resolved", in whole minutes,
 * over the given repairs; null when there is none. A row without both
 * times, or with a repair before the report, is left out and not guessed.
 */
export function averageFixMinutes(rows: readonly { createdAt?: string | null; resolvedAt?: string | null }[]): { minutes: number | null; counted: number } {
  const spans = rows
    .map((row) => (row.createdAt && row.resolvedAt ? new Date(row.resolvedAt).getTime() - new Date(row.createdAt).getTime() : Number.NaN))
    .filter((ms) => Number.isFinite(ms) && ms >= 0);
  if (spans.length === 0) return { minutes: null, counted: 0 };
  return { minutes: Math.round(spans.reduce((sum, ms) => sum + ms, 0) / spans.length / MINUTE_MS), counted: spans.length };
}

/** A length of time as people read it: "2 d 4 h", "5 h 20 min", "35 min". */
export function fixTimeLabel(minutes: number | null, messages: Messages): string {
  if (minutes === null) return message("queue.fix.none", {}, messages);
  const days = Math.floor(minutes / (24 * 60));
  const hours = Math.floor((minutes % (24 * 60)) / 60);
  if (days > 0) return message("queue.fix.days", { days, hours }, messages);
  if (hours > 0) return message("queue.fix.hours", { hours, minutes: minutes % 60 }, messages);
  return message("queue.fix.minutes", { minutes }, messages);
}

/** What the page gets in one answer: the jobs of each technician and the two counts. */
export type QueueExtras = {
  jobs: Record<string, number>;
  resolvedThisWeek: number;
  averageFixMinutes: number | null;
  /** How many repairs the average is taken over. */
  fixedInPeriod: number;
};

export const EMPTY_EXTRAS: QueueExtras = { jobs: {}, resolvedThisWeek: 0, averageFixMinutes: null, fixedInPeriod: 0 };

/* ------------------------------------------------------------------ */
/* The history of a place                                              */
/* ------------------------------------------------------------------ */

/** How many earlier reports "See history" lists. */
export const PLACE_HISTORY_SHOWN = 5;

/** The parts of a report that say where the fault is. */
export type Placed = {
  dormitoryId?: string | null;
  dormitory?: string | null;
  roomNumber?: string | null;
  locationType?: string | null;
  area?: string | null;
};

const text = (value: string | null | undefined): string => (value ?? "").trim().toLowerCase();
const isShared = (report: Placed): boolean => report.locationType === "shared";

/**
 * True when two reports are about the same place: the same dormitory and,
 * for a shared area, the same area; otherwise the same room (a fault at a
 * bed is a fault in its room). The dormitory is compared by its ID when
 * both reports have one, by its name otherwise. A report without a
 * dormitory, or a room report without a room number, matches nothing.
 */
export function samePlace(a: Placed, b: Placed): boolean {
  const sameDormitory = a.dormitoryId && b.dormitoryId ? a.dormitoryId === b.dormitoryId : !!text(a.dormitory) && text(a.dormitory) === text(b.dormitory);
  if (!sameDormitory || isShared(a) !== isShared(b)) return false;
  if (isShared(a)) return !!a.area && a.area === b.area;
  return !!text(a.roomNumber) && text(a.roomNumber) === text(b.roomNumber);
}

export type PlaceHistoryLine = { id: string; title: string; category: string; status: string; createdAt: string };
export type PlaceHistory = { earlier: number; sameCategory: number; latest: PlaceHistoryLine[] };

type HistoryRow = Placed & { id: string; title: string; category: string; status: string; createdAt: string; closeKind?: string | null; reviewedAt?: string | null; partsNeededAt?: string | null };

/**
 * The earlier reports from the place of this report: how many, how many of
 * the same category, and the newest few as short lines (no name of a
 * person). "Earlier" means sent before this report; the report itself is
 * never in its own history.
 */
export function placeHistory(report: HistoryRow, others: readonly HistoryRow[]): PlaceHistory {
  const sent = new Date(report.createdAt).getTime();
  const earlier = others
    .filter((other) => other.id !== report.id && samePlace(report, other) && new Date(other.createdAt).getTime() < sent)
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  return {
    earlier: earlier.length,
    sameCategory: earlier.filter((other) => other.category === report.category).length,
    latest: earlier.slice(0, PLACE_HISTORY_SHOWN).map((other) => ({ id: other.id, title: other.title, category: other.category, status: shownStatus(other), createdAt: other.createdAt })),
  };
}

/* ------------------------------------------------------------------ */
/* The export                                                          */
/* ------------------------------------------------------------------ */

/** The most rows one export holds. A longer list is cut, and the file says so in its name of rows. */
export const EXPORT_MAX_ROWS = SETTINGS.exportMaxRows;
/** How often one administrator can export in any 60 minutes. Each export is logged. */
export const EXPORTS_PER_HOUR = SETTINGS.exportsPerHour;
export const EXPORT_WINDOW_MS = 60 * 60 * 1000;
/** The sign between two columns of the file. */
export const EXPORT_SEPARATOR = SETTINGS.exportSeparator;

/** What the page sends: the filters of the list as they are set, and the language of the page. */
export const exportInputSchema = reportFilterSchema.extend({ lang: z.enum(LOCALES, { message: "Choose a valid language." }).optional() });
export type ExportInput = z.infer<typeof exportInputSchema>;

export const exportLimitProblem = (exportsInLastHour: number): string | null =>
  exportsInLastHour >= EXPORTS_PER_HOUR ? `At most ${EXPORTS_PER_HOUR} exports are allowed in an hour. Please try again later.` : null;

/**
 * One value as a cell of the file, safe to open in a spreadsheet program:
 *   - a value that begins with = + - @ (or a tab or a line break) would be
 *     run as a formula by Excel; it gets an apostrophe in front, which
 *     makes it plain text;
 *   - line breaks and tabs inside a value become spaces, so one report is
 *     always one line;
 *   - every value is put in double quotes, and a quote inside is doubled.
 */
export function csvCell(value: string | number | null | undefined): string {
  const flat = String(value ?? "").replace(/[\r\n\t]+/g, " ").trim();
  const safe = /^[=+\-@]/.test(flat) ? `'${flat}` : flat;
  return `"${safe.replace(/"/g, '""')}"`;
}

/** The byte order mark: with it Excel reads the file as UTF-8, so Lithuanian letters stay right. */
export const CSV_BOM = "﻿";

/** The whole file: the mark, one line of headings, one line for each row; lines end as Excel expects. */
export function csvFile(header: readonly string[], rows: readonly (readonly (string | number | null | undefined)[])[], separator: string = EXPORT_SEPARATOR): string {
  const line = (cells: readonly (string | number | null | undefined)[]) => cells.map(csvCell).join(separator);
  return `${CSV_BOM}${[line(header), ...rows.map(line)].join("\r\n")}\r\n`;
}

/** A moment as "2026-12-01 14:05" on the dormitory's clock, or empty. A spreadsheet reads it the same way in every country. */
export function exportMoment(at: string | Date | null | undefined): string {
  const date = at ? new Date(at) : null;
  if (!date || Number.isNaN(date.getTime())) return "";
  const { date: day, time } = clockParts(date, ZONE);
  return `${day} ${time}`;
}

/** The columns of the file, in the reader's language. They are what the list of the queue shows; nothing about the student who sent a report. */
export const EXPORT_COLUMNS = ["title", "place", "category", "urgency", "chose", "status", "technician", "submitted", "due", "overdue", "resolved"] as const;

export const exportHeader = (messages: Messages): string[] => EXPORT_COLUMNS.map((column) => message(`queue.export.col.${column}`, {}, messages));

/** The parts of a report one line of the file needs. No name, account ID, telephone number or e-mail address of a student is among them. */
export type ExportReport = Placed & {
  title: string; category: string; urgency: string; priority: string; status: string; bedLetter?: string | null;
  assignedTo?: string | null; createdAt: string; resolvedAt?: string | null;
  closeKind?: string | null; reviewedAt?: string | null; partsNeededAt?: string | null;
};

/** One report as one line of the file, in the order of EXPORT_COLUMNS. */
export function exportRow(report: ExportReport, messages: Messages, now: Date = new Date()): string[] {
  const due = dueOf(report, now);
  return [
    report.title,
    placeLine(messages, report),
    valueWord(messages, "category", report.category),
    valueWord(messages, "priority", report.priority),
    valueWord(messages, "classification", report.urgency),
    valueWord(messages, "status.staff", shownStatus(report)),
    report.assignedTo || message("queue.nobody", {}, messages),
    exportMoment(report.createdAt),
    due ? exportMoment(due.at) : "",
    message(due?.overdue ? "queue.yes" : "queue.no", {}, messages),
    exportMoment(report.resolvedAt),
  ];
}

/** The name of the file: the day on the dormitory's clock. Only letters, digits and dashes. */
export const exportFileName = (now: Date = new Date()): string => `reports-${clockParts(now, ZONE).date}.csv`;

/**
 * What is written to the security event log for one export: how many
 * reports, and which filters were set. The text that was searched for is
 * not written (it may be a person's name), only that there was one.
 */
export function exportDetail(count: number, filter: ReportFilter, cut: boolean): string {
  const parts = [
    filter.status && `status ${filter.status}`,
    filter.priority && `priority ${filter.priority}`,
    filter.overdue && "overdue only",
    filter.assigned === "none" && "without technician",
    filter.fresh && "new only",
    filter.active && "not closed",
    filter.category && `category ${filter.category}`,
    filter.dormitory && "one dormitory",
    filter.q && "a search text",
  ].filter(Boolean);
  return `Reports queue exported: ${count} ${count === 1 ? "report" : "reports"}${cut ? ` (cut at ${EXPORT_MAX_ROWS})` : ""}. Filters: ${parts.length ? parts.join(", ") : "none"}.`;
}
