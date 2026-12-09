/**
 * Statistics for the administrator (fast mode, section 6; the owner's
 * prototype "phase7-statistics"). Pure (no Appwrite, no Next.js, no React)
 * so every rule can be unit tested. Module document: docs/statistics.md.
 *
 * The simple version: counts for a period, by category, by dormitory, per
 * technician, repeat faults, and an export. No charts. Everything is
 * counted from the fault reports that exist; nothing new is stored.
 *
 * No student is named anywhere. The numbers are about reports, places and
 * technicians.
 *
 * Which period a number belongs to:
 *   - a report belongs to the period in which it was sent;
 *   - a repair belongs to the period in which it was marked as resolved;
 *   - a rating belongs to the period in which the student confirmed;
 *   - "open now" and "overdue" are counted at this moment, whatever the
 *     period.
 *
 * Since Group E of the order of 2026-12-07 (item 18) the period can also
 * be two days the administrator types, the numbers can be those of one
 * dormitory, and a number can be opened to see the reports it counts
 * ("reportsBehind"). The list holds the title, the category, the place and
 * the state of each report, and still no name of a student.
 */
import { z } from "zod";
import type { Actor } from "./access";
import { LOCALES } from "./locale";
import { dueDate, isActiveStatus, isOverdue } from "./maintenance";
import { message, type Messages } from "./messages/en";
import { averageFixMinutes, csvFile, exportMoment, fixTimeLabel, isRepaired, isUnfinishedJob, samePlace, type Placed } from "./queue-extras";
import { placeLine, valueWord } from "./queue-words";
import { SETTINGS } from "./settings";
import { clockParts, clockToUtc } from "./visit-time";

const DAY_MS = 24 * 60 * 60 * 1000;

export const STAT_PERIODS = ["this-month", "last-month", "last-90-days", "all"] as const;
export type StatPeriod = (typeof STAT_PERIODS)[number];
export const DEFAULT_PERIOD: StatPeriod = "this-month";
export const isStatPeriod = (value: unknown): value is StatPeriod => typeof value === "string" && (STAT_PERIODS as readonly string[]).includes(value);

/** A repeat fault: the same place and the same category more than once in this many days. */
export const REPEAT_DAYS = SETTINGS.repeatFaultDays;
/** How many repeat faults the page lists: the places with the most reports. */
export const REPEATS_SHOWN = SETTINGS.repeatFaultsShown;

/** Only an administrator sees the statistics and exports them. */
export const canSeeStatistics = (actor: Actor): boolean => actor.role === "admin";

/** A period the administrator types: from a first day to a last day (Group E). */
export const CUSTOM_PERIOD = "custom";
/** What the page offers: the fixed periods, and "between two days". */
export const STAT_CHOICES = [...STAT_PERIODS, CUSTOM_PERIOD] as const;
export type StatChoice = (typeof STAT_CHOICES)[number];
export const isStatChoice = (value: unknown): value is StatChoice => typeof value === "string" && (STAT_CHOICES as readonly string[]).includes(value);
/** A typed period is at most this many days long. */
export const STAT_RANGE_MAX_DAYS = SETTINGS.statisticsRangeMaxDays;
/** How many reports the list behind a number shows: the newest ones. */
export const STAT_REPORTS_SHOWN = SETTINGS.statisticsReportsShown;

/** The numbers that can be opened to see their reports. "category" and the three of a dormitory also need a key: the category, or the key of the line. */
export const STAT_PICKS = ["received", "repaired", "within-target", "sent-back", "rated", "category", "dormitory", "dormitory-open", "dormitory-overdue"] as const;
export type StatPick = (typeof STAT_PICKS)[number];

const dayField = z.string({ message: "Choose a day." }).regex(/^\d{4}-\d{2}-\d{2}$/, "Choose a day.");
export const statisticsQuerySchema = z.object({
  period: z.enum(STAT_CHOICES, { message: "Choose a period from the list." }).optional(),
  /** The first and the last day of a typed period, as the dormitory's clock shows them: "2026-11-01". */
  from: dayField.optional(),
  to: dayField.optional(),
  /** The numbers of one dormitory. Left out: of all. */
  dormitoryId: z.string({ message: "Choose a dormitory from the list." }).regex(/^[A-Za-z0-9._-]{1,36}$/, "Choose a dormitory from the list.").optional(),
});
export const statisticsExportSchema = statisticsQuerySchema.extend({ lang: z.enum(LOCALES, { message: "Choose a valid language." }).optional() });
export const statisticsReportsSchema = statisticsQuerySchema.extend({
  pick: z.enum(STAT_PICKS, { message: "Choose a number from the page." }),
  key: z.string({ message: "Choose a number from the page." }).max(80, "Choose a number from the page.").optional(),
});

/* ------------------------------------------------------------------ */
/* The period                                                          */
/* ------------------------------------------------------------------ */

/** A period: from this moment (or from the beginning, when null) up to, and not including, `to`. */
export type PeriodBounds = { from: Date | null; to: Date };

/** The first moment of a month on the dormitory's clock. `month` is 1 to 12; 0 is December of the year before. */
function monthStart(year: number, month: number): Date {
  const plain = new Date(Date.UTC(year, month - 1, 1));
  const day = plain.toISOString().slice(0, 10);
  return clockToUtc(day, "00:00") ?? plain;
}

/**
 * The start and the end of a period. Months are the months of the
 * dormitory's clock (Vilnius). A period that is still running ends now.
 */
export function periodBounds(period: StatPeriod, now: Date = new Date()): PeriodBounds {
  const [year, month] = clockParts(now).date.split("-").map(Number);
  // "Up to now" includes a report sent at this very moment.
  const untilNow = new Date(now.getTime() + 1);
  if (period === "this-month") return { from: monthStart(year, month), to: untilNow };
  if (period === "last-month") return { from: monthStart(year, month - 1), to: monthStart(year, month) };
  if (period === "last-90-days") return { from: new Date(now.getTime() - 90 * DAY_MS), to: untilNow };
  return { from: null, to: untilNow };
}

/** Two typed days: the first and the last day of a period, both counted in full. */
export type DayRange = { from: string; to: string };
export type Bounded = { ok: true; bounds: PeriodBounds; range: DayRange | null } | { ok: false; problem: string };

/**
 * The period between two typed days, or why they cannot be used. Days are
 * days of the dormitory's clock (Vilnius). The last day counts in full: the
 * period ends when the next day begins.
 */
export function rangeBounds(from: string | undefined, to: string | undefined, now: Date = new Date()): Bounded {
  if (!from || !to) return { ok: false, problem: "Choose the first and the last day of the period." };
  const start = clockToUtc(from, "00:00");
  const last = clockToUtc(to, "00:00");
  if (!start || !last) return { ok: false, problem: "That day does not exist. Choose another one." };
  if (last.getTime() < start.getTime()) return { ok: false, problem: "The last day must not be before the first day." };
  if (start.getTime() > now.getTime()) return { ok: false, problem: "The first day is still to come. Choose a day that has begun." };
  const days = Math.round((last.getTime() - start.getTime()) / DAY_MS) + 1;
  if (days > STAT_RANGE_MAX_DAYS) return { ok: false, problem: `Choose a period of at most ${STAT_RANGE_MAX_DAYS} days.` };
  const [year, month, day] = to.split("-").map(Number);
  const next = new Date(Date.UTC(year, month - 1, day + 1)).toISOString().slice(0, 10);
  return { ok: true, bounds: { from: start, to: clockToUtc(next, "00:00") ?? new Date(last.getTime() + DAY_MS) }, range: { from, to } };
}

/** The period that was asked for: one of the fixed ones, or the two typed days. */
export function askedBounds(asked: { period: StatChoice; from?: string; to?: string }, now: Date = new Date()): Bounded {
  if (asked.period === CUSTOM_PERIOD) return rangeBounds(asked.from, asked.to, now);
  return { ok: true, bounds: periodBounds(asked.period, now), range: null };
}

/** True when the moment lies in the period. A missing or broken time lies in none. */
export function inPeriod(at: string | null | undefined, { from, to }: PeriodBounds): boolean {
  if (!at) return false;
  const time = new Date(at).getTime();
  return Number.isFinite(time) && (from === null || time >= from.getTime()) && time < to.getTime();
}

/* ------------------------------------------------------------------ */
/* The numbers                                                         */
/* ------------------------------------------------------------------ */

/** The parts of a report the statistics need. No name, account ID, telephone number or e-mail address of a student is among them. */
export type StatReport = Placed & {
  id: string;
  category: string;
  priority: string;
  status: string;
  createdAt: string;
  resolvedAt?: string | null;
  confirmedAt?: string | null;
  rating?: number | null;
  notFixedCount?: number | null;
  assignedToId?: string | null;
  assignedTo?: string | null;
  closeKind?: string | null;
};

/** A repair: resolved or closed, with the time it was marked as resolved, and not rejected as "not a fault". */
export const isRepair = (report: Pick<StatReport, "status" | "resolvedAt" | "closeKind">): boolean => isRepaired(report) && report.closeKind !== "rejected";

/** True when the repair was marked as resolved before the target time of its priority ran out. */
export function fixedInTime(report: Pick<StatReport, "createdAt" | "resolvedAt" | "priority">): boolean {
  if (!report.resolvedAt) return false;
  const sent = new Date(report.createdAt);
  const resolved = new Date(report.resolvedAt).getTime();
  return Number.isFinite(sent.getTime()) && Number.isFinite(resolved) && resolved <= dueDate(sent, report.priority).getTime();
}

/** A part of a whole as a whole number of per cent; null when the whole is nothing. */
export const percentOf = (part: number, whole: number): number | null => (whole > 0 ? Math.round((part / whole) * 100) : null);

const isRating = (value: unknown): value is number => typeof value === "number" && Number.isInteger(value) && value >= 1 && value <= 5;

/** The average of the ratings (1 to 5) to one decimal place, and how many there are; null when there is none. */
export function averageRating(rows: readonly { rating?: number | null }[]): { rating: number | null; ratings: number } {
  const given = rows.map((row) => row.rating).filter(isRating);
  if (given.length === 0) return { rating: null, ratings: 0 };
  return { rating: Math.round((given.reduce((sum, value) => sum + value, 0) / given.length) * 10) / 10, ratings: given.length };
}

export type Totals = {
  /** Reports sent in the period. */
  received: number;
  /** Repairs marked as resolved in the period. */
  repaired: number;
  averageFixMinutes: number | null;
  /** How many of those repairs were in time, and as a share. */
  withinTarget: number;
  withinTargetPercent: number | null;
  /** Reports sent in the period that the student sent back as not fixed at least once. */
  sentBack: number;
  rating: number | null;
  ratings: number;
};
export type CategoryLine = { category: string; reports: number; sharePercent: number; averageFixMinutes: number | null };
/** `dormitory` is null for reports that carry no dormitory. `key` tells the lines apart when a number of one is opened; it is empty for "no dormitory". */
export type DormitoryLine = { key: string; dormitory: string | null; reports: number; openNow: number; overdueNow: number; averageFixMinutes: number | null };
/** `name` is empty when the account of the technician has no name any more. */
export type TechnicianLine = { name: string; openNow: number; fixed: number; averageFixMinutes: number | null; rating: number | null; ratings: number };
export type RepeatPlace = { dormitory: string | null; roomNumber: string | null; locationType: string; area: string | null };
export type RepeatLine = { place: RepeatPlace; category: string; reports: number; latestAt: string };

export type Statistics = {
  period: StatChoice;
  from: string | null;
  to: string;
  totals: Totals;
  byCategory: CategoryLine[];
  byDormitory: DormitoryLine[];
  technicians: TechnicianLine[];
  repeats: RepeatLine[];
  repeatDays: number;
};

/** Present names, by ID: of the accounts (for technicians) and of the dormitories. */
export type StatNames = { accounts: ReadonlyMap<string, string>; dormitories: ReadonlyMap<string, string> };

const lower = (value: string | null | undefined): string => (value ?? "").trim().toLowerCase();

/** What narrows the numbers: the bounds of a typed period, and one dormitory. Without it: the fixed period, all dormitories. */
export type StatScope = { bounds?: PeriodBounds; dormitoryId?: string | null };

/**
 * The places with the same kind of fault more than once in the last
 * REPEAT_DAYS days. Rejected reports are not faults and do not count. A
 * report that was merged into another one as a duplicate is the same fault
 * told twice, not a fault that came back, and does not count either
 * (Group E, D105).
 */
export function repeatFaults(reports: readonly StatReport[], now: Date, dormitoryName: (report: StatReport) => string | null): RepeatLine[] {
  const window: PeriodBounds = { from: new Date(now.getTime() - REPEAT_DAYS * DAY_MS), to: new Date(now.getTime() + 1) };
  const groups: StatReport[][] = [];
  for (const report of reports) {
    if (report.closeKind === "rejected" || report.closeKind === "duplicate" || !inPeriod(report.createdAt, window)) continue;
    const group = groups.find(([first]) => first.category === report.category && samePlace(first, report));
    if (group) group.push(report);
    else groups.push([report]);
  }
  return groups
    .filter((group) => group.length > 1)
    .map((group) => {
      const [first] = group;
      const shared = first.locationType === "shared";
      return {
        // A fault at a bed is a fault in its room: the place is the room, or the shared area.
        place: { dormitory: dormitoryName(first), roomNumber: shared ? null : first.roomNumber ?? null, locationType: shared ? "shared" : "room", area: shared ? first.area ?? null : null },
        category: first.category,
        reports: group.length,
        latestAt: group.map((report) => report.createdAt).sort().at(-1)!,
      };
    })
    .sort((a, b) => b.reports - a.reports || b.latestAt.localeCompare(a.latestAt))
    .slice(0, REPEATS_SHOWN);
}

/** A repair whose two times can be counted: the same rows as "averageFixMinutes" counts. */
const hasFixTime = (report: Pick<StatReport, "createdAt" | "resolvedAt">): boolean => averageFixMinutes([report]).counted === 1;

/**
 * The reports the numbers are counted from: those of the dormitory that
 * was asked for (or all), and of them the ones sent, repaired and rated in
 * the period. One place decides it for the numbers and for the lists
 * behind them, so that a number and its list cannot differ.
 */
function setsOf<T extends StatReport>(reports: readonly T[], period: StatChoice, now: Date, names: StatNames, scope: StatScope) {
  const bounds = scope.bounds ?? periodBounds(period === CUSTOM_PERIOD ? "all" : period, now);
  // A dormitory is known by its ID. Reports from before IDs were stored carry only the name, which is matched to the present names.
  const idByName = new Map([...names.dormitories].map(([id, name]) => [lower(name), id]));
  const dormitoryKey = (report: StatReport): string => report.dormitoryId || idByName.get(lower(report.dormitory)) || (lower(report.dormitory) ? `name:${lower(report.dormitory)}` : "");
  const dormitoryName = (report: StatReport): string | null => names.dormitories.get(dormitoryKey(report)) ?? (report.dormitory?.trim() || null);
  const within = scope.dormitoryId ? reports.filter((report) => dormitoryKey(report) === scope.dormitoryId) : [...reports];
  return {
    bounds, within, dormitoryKey, dormitoryName,
    received: within.filter((report) => inPeriod(report.createdAt, bounds)),
    repaired: within.filter((report) => isRepair(report) && inPeriod(report.resolvedAt, bounds)),
    rated: within.filter((report) => isRating(report.rating) && inPeriod(report.confirmedAt, bounds)),
  };
}

/**
 * The reports one number of the page counts (Group E, item 18). The same
 * sets and the same rules as "statisticsOf", so the list is as long as the
 * number says.
 */
export function pickedReports<T extends StatReport>(reports: readonly T[], pick: StatPick, key: string | null | undefined, period: StatChoice, now: Date, names: StatNames, scope: StatScope = {}): T[] {
  const sets = setsOf(reports, period, now, names, scope);
  const here = (report: T) => sets.dormitoryKey(report) === (key ?? "");
  switch (pick) {
    case "received": return sets.received;
    case "repaired": return sets.repaired.filter(hasFixTime);
    case "within-target": return sets.repaired.filter(fixedInTime);
    case "sent-back": return sets.received.filter((report) => (report.notFixedCount ?? 0) > 0);
    case "rated": return sets.rated;
    case "category": return sets.received.filter((report) => report.category === key);
    case "dormitory": return sets.received.filter(here);
    case "dormitory-open": return sets.within.filter((report) => here(report) && isActiveStatus(report.status));
    case "dormitory-overdue": return sets.within.filter((report) => here(report) && isOverdue(new Date(report.createdAt), report.priority, report.status, now));
  }
}

/** One report in the list behind a number: what it is about, where and how it stands. No student, no account and no ID. */
export type ListedReport = { title: string; category: string; status: string; createdAt: string; dormitory: string | null; roomNumber: string | null; locationType: string | null; area: string | null };

/** The list behind a number: how many reports it counts, and the newest of them as short lines. */
export function reportsBehind(reports: readonly (StatReport & { title: string })[], pick: StatPick, key: string | null | undefined, period: StatChoice, now: Date, names: StatNames, scope: StatScope = {}): { total: number; reports: ListedReport[] } {
  const found = pickedReports(reports, pick, key, period, now, names, scope);
  const { dormitoryName } = setsOf(reports, period, now, names, scope);
  return {
    total: found.length,
    reports: [...found].sort((a, b) => b.createdAt.localeCompare(a.createdAt)).slice(0, STAT_REPORTS_SHOWN).map((report) => ({
      title: report.title, category: report.category, status: report.status, createdAt: report.createdAt,
      dormitory: dormitoryName(report), roomNumber: report.roomNumber ?? null, locationType: report.locationType ?? null, area: report.area ?? null,
    })),
  };
}

/** Every number of the page, counted from the reports. With a scope: for a typed period, or for one dormitory. */
export function statisticsOf(allReports: readonly StatReport[], period: StatChoice, now: Date, names: StatNames, scope: StatScope = {}): Statistics {
  const { bounds, within: reports, received, repaired, rated, dormitoryKey, dormitoryName } = setsOf(allReports, period, now, names, scope);

  const average = averageFixMinutes(repaired);
  const inTime = repaired.filter(fixedInTime).length;
  const totals: Totals = {
    received: received.length,
    repaired: average.counted,
    averageFixMinutes: average.minutes,
    withinTarget: inTime,
    withinTargetPercent: percentOf(inTime, repaired.length),
    sentBack: received.filter((report) => (report.notFixedCount ?? 0) > 0).length,
    ...averageRating(rated),
  };

  const categories = [...new Set(received.map((report) => report.category))];
  const byCategory: CategoryLine[] = categories
    .map((category) => {
      const count = received.filter((report) => report.category === category).length;
      return { category, reports: count, sharePercent: percentOf(count, received.length) ?? 0, averageFixMinutes: averageFixMinutes(repaired.filter((report) => report.category === category)).minutes };
    })
    .sort((a, b) => b.reports - a.reports || a.category.localeCompare(b.category));

  // Every dormitory has a line, also one without a report; with the numbers of one dormitory, only that one.
  const dormitoryKeys = new Map<string, string | null>([...names.dormitories].filter(([id]) => !scope.dormitoryId || id === scope.dormitoryId).map(([id, name]) => [id, name]));
  for (const report of reports) if (!dormitoryKeys.has(dormitoryKey(report))) dormitoryKeys.set(dormitoryKey(report), dormitoryName(report));
  const byDormitory: DormitoryLine[] = [...dormitoryKeys]
    .map(([key, dormitory]) => {
      const here = (report: StatReport) => dormitoryKey(report) === key;
      const all = reports.filter(here);
      return {
        key, dormitory,
        reports: received.filter(here).length,
        openNow: all.filter((report) => isActiveStatus(report.status)).length,
        overdueNow: all.filter((report) => isOverdue(new Date(report.createdAt), report.priority, report.status, now)).length,
        averageFixMinutes: averageFixMinutes(repaired.filter(here)).minutes,
      };
    })
    // The line "no dormitory" is shown only when a report has none.
    .filter((line) => line.dormitory !== null || line.reports + line.openNow > 0)
    .sort((a, b) => (a.dormitory === null ? 1 : b.dormitory === null ? -1 : a.dormitory.localeCompare(b.dormitory)));

  const technicianIds = [...new Set(reports.map((report) => report.assignedToId).filter((id): id is string => !!id))];
  const technicians: TechnicianLine[] = technicianIds
    .map((id) => {
      const theirs = (report: StatReport) => report.assignedToId === id;
      const fixed = repaired.filter(theirs);
      return {
        name: names.accounts.get(id) ?? reports.find((report) => theirs(report) && report.assignedTo)?.assignedTo ?? "",
        openNow: reports.filter((report) => theirs(report) && isUnfinishedJob(report.status)).length,
        fixed: fixed.length,
        averageFixMinutes: averageFixMinutes(fixed).minutes,
        ...averageRating(rated.filter(theirs)),
      };
    })
    .filter((line) => line.openNow + line.fixed + line.ratings > 0)
    .sort((a, b) => b.fixed - a.fixed || b.openNow - a.openNow || a.name.localeCompare(b.name));

  return {
    period, from: bounds.from?.toISOString() ?? null, to: now.toISOString(),
    totals, byCategory, byDormitory, technicians, repeats: repeatFaults(reports, now, dormitoryName), repeatDays: REPEAT_DAYS,
  };
}

/* ------------------------------------------------------------------ */
/* Words, and the exported file                                        */
/* ------------------------------------------------------------------ */

export const periodLabel = (period: StatChoice, messages: Messages): string => message(`stats.period.${period}`, {}, messages);
/** Two typed days as one text: "2026-11-01 – 2026-11-30". */
export const rangeLabel = (range: DayRange): string => `${range.from} – ${range.to}`;
/** "81%", or "No repair yet" when there was no repair to count. */
export const percentLabel = (value: number | null, messages: Messages): string => (value === null ? message("queue.fix.none", {}, messages) : `${value}%`);
/** "4.3 of 5", or "No rating yet". */
export const ratingLabel = (rating: number | null, messages: Messages): string => (rating === null ? message("stats.rating.none", {}, messages) : message("stats.rating.value", { rating: rating.toFixed(1) }, messages));
export const dormitoryLabel = (dormitory: string | null, messages: Messages): string => dormitory ?? message("stats.dormitory.none", {}, messages);
export const technicianLabel = (name: string, messages: Messages): string => name || message("stats.technician.unknown", {}, messages);

/** The name of the file: the period and the day on the dormitory's clock. Only letters, digits and dashes. */
export const statisticsFileName = (period: StatChoice, now: Date = new Date()): string => `statistics-${period}-${clockParts(now).date}.csv`;

/** What is written to the security event log for one export: the period, the typed days when there are any, and whether it was for one dormitory. */
export const statisticsExportDetail = (period: StatChoice, asked: { range?: DayRange | null; oneDormitory?: boolean } = {}): string =>
  `Statistics exported: period "${period}"${asked.range ? ` (${asked.range.from} to ${asked.range.to})` : ""}${asked.oneDormitory ? ", one dormitory" : ""}.`;

/* ------------------------------------------------------------------ */
/* Graphs (FR-STA-08, 2026-12-05)                                      */
/* ------------------------------------------------------------------ */

/** One bar of a graph: its name and its number. */
export type ChartRow = { label: string; value: number };
export type StatCharts = { outcome: ChartRow[]; category: ChartRow[]; dormitory: ChartRow[]; technician: ChartRow[] };

/**
 * How long each bar is, in percent of the longest bar of the same graph.
 * Nothing is 0. Something is never under 2, so that a small number beside a
 * large one is still seen as a bar.
 */
export function barWidths(values: readonly number[]): number[] {
  const most = Math.max(0, ...values.filter((value) => Number.isFinite(value)));
  return values.map((value) => (most <= 0 || !Number.isFinite(value) || value <= 0 ? 0 : Math.max(2, Math.round((value / most) * 100))));
}

/**
 * The graphs of the page. They hold no number of their own: each bar is a
 * number that the page also shows in a table or a card, with the same name.
 */
export function chartsOf(stats: Statistics, messages: Messages): StatCharts {
  const t = (key: Parameters<typeof message>[0]) => message(key, {}, messages);
  return {
    outcome: [
      { label: t("stats.card.received"), value: stats.totals.received },
      { label: t("stats.chart.repaired"), value: stats.totals.repaired },
      { label: t("stats.card.target"), value: stats.totals.withinTarget },
      { label: t("stats.card.sentBack"), value: stats.totals.sentBack },
    ],
    category: stats.byCategory.map((line) => ({ label: valueWord(messages, "category", line.category), value: line.reports })),
    dormitory: stats.byDormitory.map((line) => ({ label: dormitoryLabel(line.dormitory, messages), value: line.reports })),
    technician: stats.technicians.map((line) => ({ label: technicianLabel(line.name, messages), value: line.fixed })),
  };
}

/**
 * The page as one file: the five numbers, then the four tables, each under
 * its own heading. The cells are made safe for a spreadsheet program by
 * `csvFile` (lib/queue-extras.ts), as in the export of the reports queue.
 */
export function statisticsCsv(stats: Statistics, messages: Messages, now: Date = new Date(), asked: { range?: DayRange | null; dormitory?: string | null } = {}): string {
  const t = (key: Parameters<typeof message>[0], values: Record<string, string | number> = {}) => message(key, values, messages);
  const time = (minutes: number | null) => fixTimeLabel(minutes, messages);
  type Row = (string | number)[];
  const rows: Row[] = [
    [t("stats.export.made"), exportMoment(now)],
    // The numbers of one dormitory say so in the file.
    ...(asked.dormitory ? [[t("stats.col.dormitory"), asked.dormitory] as Row] : []),
    [],
    [t("stats.card.received"), stats.totals.received],
    [t("stats.card.average"), time(stats.totals.averageFixMinutes), t("stats.card.repairs", { count: stats.totals.repaired })],
    [t("stats.card.target"), percentLabel(stats.totals.withinTargetPercent, messages), t("stats.card.target.note", { within: stats.totals.withinTarget, repaired: stats.totals.repaired })],
    [t("stats.card.sentBack"), stats.totals.sentBack],
    [t("stats.card.rating"), ratingLabel(stats.totals.rating, messages), t("stats.rating.note", { count: stats.totals.ratings })],
    [],
    [t("stats.category.title")],
    [t("stats.col.category"), t("stats.col.reports"), t("stats.col.share"), t("stats.col.average")],
    ...stats.byCategory.map((line): Row => [valueWord(messages, "category", line.category), line.reports, `${line.sharePercent}%`, time(line.averageFixMinutes)]),
    [],
    [t("stats.dormitory.title")],
    [t("stats.col.dormitory"), t("stats.col.reports"), t("stats.col.openNow"), t("stats.col.overdue"), t("stats.col.average")],
    ...stats.byDormitory.map((line): Row => [dormitoryLabel(line.dormitory, messages), line.reports, line.openNow, line.overdueNow, time(line.averageFixMinutes)]),
    [],
    [t("stats.technician.title")],
    [t("stats.col.technician"), t("stats.col.openNow"), t("stats.col.fixed"), t("stats.col.average"), t("stats.col.rating")],
    ...stats.technicians.map((line): Row => [technicianLabel(line.name, messages), line.openNow, line.fixed, time(line.averageFixMinutes), ratingLabel(line.rating, messages)]),
    [],
    [t("stats.repeat.title"), t("stats.repeat.lead", { days: stats.repeatDays })],
    [t("stats.col.location"), t("stats.col.category"), t("stats.col.reports")],
    ...stats.repeats.map((line): Row => [placeLine(messages, line.place), valueWord(messages, "category", line.category), line.reports]),
  ];
  return csvFile([t("stats.title"), asked.range ? rangeLabel(asked.range) : periodLabel(stats.period, messages)], rows);
}
