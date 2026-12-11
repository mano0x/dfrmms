/**
 * How long data is kept, and anonymising a student who left (Group F of the
 * owner's order of 2026-12-07, item 25; FR-RET-01 to 03, FR-33, SEC-17).
 * Pure: no Appwrite, no Next.js, no React. The server part is
 * lib/server/retention.ts; the module document is docs/retention.md.
 *
 * THE PERIODS WERE CHOSEN BY THE OWNER OF THE SYSTEM ON 2026-12-09 ("Use
 * your proposal": the developer's proposal, `retentionMonths` in
 * lib/settings.ts, unchanged; D118). NO DORMITORY HAS CONFIRMED THEM.
 * A rule here never removes anything by itself:
 *   - the daily job only COUNTS what is due while the setting RETENTION_MODE
 *     is not exactly "on" (the default is "report");
 *   - an administrator can anonymise one student who has left with a button,
 *     a reason and a question "are you sure".
 *
 * What is never removed by these rules: the stays, and every row about
 * money (rent charges and key fees). When a student is anonymised these
 * rows and the student's fault reports stay; only what names the person
 * goes.
 *
 * Since 11 December 2026 (docs/partly-plan.md, item 2; FR-34; D132) two
 * rules are about fault reports. The owner of the system chose the periods
 * ("Photos 12, reports 36 months"): the photos of a report go 12 months
 * after it was closed, and the closed report itself, with its history, its
 * messages and its followers, 36 months after it was closed. A report that
 * is not closed is never touched, and a report closed before the time of
 * closing was stored (8 December 2026) has no such moment and is kept.
 */
import { z } from "zod";
import { holdsPlace, today, type Day } from "./accommodation";
import type { Actor } from "./access";
import { SETTINGS } from "./settings";

/* ------------------------------------------------------------------ */
/* The switch                                                          */
/* ------------------------------------------------------------------ */

export const RETENTION_MODES = ["off", "report", "on"] as const;
export type RetentionMode = (typeof RETENTION_MODES)[number];

/**
 * What the daily job does with the rules, from the setting RETENTION_MODE:
 *   "off"     nothing: not even counted;
 *   "report"  counts what is due and removes nothing (the default);
 *   "on"      removes what is due, up to the caps below.
 * Only the exact word "on" removes. An empty, missing or unknown value is
 * "report", so that a typing mistake never deletes anything.
 */
export function retentionMode(value: string | undefined | null): RetentionMode {
  const word = (value ?? "").trim().toLowerCase();
  if (word === "on") return "on";
  if (word === "off") return "off";
  return "report";
}

/** The most rows one rule removes in one run of the daily job. What is left waits for the next night. */
export const RETENTION_MAX_ROWS_PER_RULE = 200;
/** The most students the daily job anonymises in one run. */
export const RETENTION_MAX_STUDENTS_PER_RUN = 10;

/* ------------------------------------------------------------------ */
/* The rules                                                           */
/* ------------------------------------------------------------------ */

export const RETENTION_MONTHS = SETTINGS.retentionMonths;

/** "remove-photos": the files go and the row stays, marked. "delete-report": the row goes with the rows that belong to it. */
export type RetentionAction = "delete" | "anonymise" | "remove-photos" | "delete-report";
export const RETENTION_RULE_IDS = ["security-events", "notifications", "applications", "guest-visits", "former-students", "report-photos", "closed-reports"] as const;
export type RetentionRuleId = (typeof RETENTION_RULE_IDS)[number];

/** What a rule looks at: the stored moments of one row. */
export type RetentionFacts = Record<string, unknown>;
/** One period of a rule: so many months, counted from a moment named in plain words. */
export type RetentionPeriod = { months: number; countsFrom: string };

export type RetentionRule = {
  id: RetentionRuleId;
  /** The table of the database the rule is about. */
  table: string;
  /** What the rows are, in plain words. */
  what: string;
  /** What happens when the period is over. */
  action: RetentionAction;
  /** The period, or the two periods, as the page "Data retention" lists them. */
  periods: readonly RetentionPeriod[];
  /** The moment the period of ONE row counts from, with that period. Null: the row has no such moment, and is kept. */
  startOf: (row: RetentionFacts) => { at: string; months: number } | null;
  /**
   * What the database is asked for: together, the questions find exactly the
   * rows that are due. Empty for a rule that one question cannot answer (a
   * student who left is found through the stays).
   */
  selections: (now: Date) => DueSelection[];
};

/**
 * One question to the database: the rows whose `column` is before `before`.
 * With `whereEmpty`, only rows in which that other column holds nothing;
 * with `whereFilled`, only rows in which that other column holds something.
 */
export type DueSelection = { column: string; before: string; whereEmpty?: string; whereFilled?: string };

const textOf = (value: unknown): string | null => (typeof value === "string" && value.trim() ? value : null);
/** The moment a fault report was closed, or null: not closed now, or closed before that moment was stored. */
const closedMoment = (row: RetentionFacts): string | null => (row.status === "closed" ? textOf(row.closedAt) : null);

/** The moment so many months before `now`, as the database stores a moment. */
const momentBefore = (now: Date, months: number): string => monthsBefore(now, months).toISOString();
/** The same as a day, "YYYY-MM-DD" in UTC, for a column that holds a day. */
const dayBefore = (now: Date, months: number): string => momentBefore(now, months).slice(0, 10);

/**
 * THE LIST. Every rule that removes or anonymises is here and nowhere else
 * (FR-RET-01). A table that is not named here is kept without a limit.
 */
export const RETENTION_RULES: readonly RetentionRule[] = [
  {
    id: "security-events",
    table: "security_events",
    what: "Lines of the security event log",
    action: "delete",
    periods: [{ months: RETENTION_MONTHS.securityEvents, countsFrom: "the moment the line was written" }],
    startOf: (row) => {
      const at = textOf(row.createdAt);
      return at ? { at, months: RETENTION_MONTHS.securityEvents } : null;
    },
    selections: (now) => [{ column: "createdAt", before: momentBefore(now, RETENTION_MONTHS.securityEvents) }],
  },
  {
    id: "notifications",
    table: "notifications",
    what: "Notifications, read or not",
    action: "delete",
    periods: [{ months: RETENTION_MONTHS.notifications, countsFrom: "the moment the notification was sent" }],
    startOf: (row) => {
      const at = textOf(row.createdAt);
      return at ? { at, months: RETENTION_MONTHS.notifications } : null;
    },
    selections: (now) => [{ column: "createdAt", before: momentBefore(now, RETENTION_MONTHS.notifications) }],
  },
  {
    id: "applications",
    table: "room_applications",
    what: "Applications for a room, sent by people without an account",
    action: "delete",
    periods: [
      { months: RETENTION_MONTHS.applicationsDecided, countsFrom: "the decision (accepted or rejected)" },
      { months: RETENTION_MONTHS.applicationsUndecided, countsFrom: "the day it was sent, when it was never decided" },
    ],
    startOf: (row) => {
      const decided = textOf(row.decidedAt);
      if (decided) return { at: decided, months: RETENTION_MONTHS.applicationsDecided };
      const sent = textOf(row.createdAt);
      return sent ? { at: sent, months: RETENTION_MONTHS.applicationsUndecided } : null;
    },
    selections: (now) => [
      { column: "decidedAt", before: momentBefore(now, RETENTION_MONTHS.applicationsDecided) },
      { column: "createdAt", before: momentBefore(now, RETENTION_MONTHS.applicationsUndecided), whereEmpty: "decidedAt" },
    ],
  },
  {
    id: "guest-visits",
    table: "guest_visits",
    what: "Registered visits of guests (the name of the guest)",
    action: "delete",
    periods: [{ months: RETENTION_MONTHS.registeredVisits, countsFrom: "the day of the visit" }],
    startOf: (row) => {
      const day = textOf(row.visitDate);
      return day ? { at: day, months: RETENTION_MONTHS.registeredVisits } : null;
    },
    // The column holds a day. A visit is due when its whole day lies before the cutoff, so the day itself must be earlier.
    selections: (now) => [{ column: "visitDate", before: dayBefore(now, RETENTION_MONTHS.registeredVisits) }],
  },
  {
    id: "former-students",
    table: "users",
    what: "Students who left: the name, the e-mail address, the contact details and the sign-in account",
    action: "anonymise",
    periods: [{ months: RETENTION_MONTHS.formerStudents, countsFrom: "the last day of the last stay" }],
    // `lastStayEnd` is worked out by the server from the stays (see `lastStayEnd` below); it is not a column.
    startOf: (row) => {
      const day = textOf(row.lastStayEnd);
      return day ? { at: day, months: RETENTION_MONTHS.formerStudents } : null;
    },
    selections: () => [],
  },
  {
    id: "report-photos",
    table: "fault_reports",
    what: "The photos of a closed fault report (the photo of the fault and the photo of the repair)",
    action: "remove-photos",
    periods: [{ months: RETENTION_MONTHS.reportPhotos, countsFrom: "the moment the report was closed" }],
    // Only a closed report that still has a photo. A report that was opened again has no time of closing.
    startOf: (row) => {
      const closed = closedMoment(row);
      return closed && (textOf(row.photoFileId) || textOf(row.completionPhotoId)) ? { at: closed, months: RETENTION_MONTHS.reportPhotos } : null;
    },
    // Two questions that no report answers twice: one with a photo of the fault, one with only a photo of the repair.
    selections: (now) => [
      { column: "closedAt", before: momentBefore(now, RETENTION_MONTHS.reportPhotos), whereFilled: "photoFileId" },
      { column: "closedAt", before: momentBefore(now, RETENTION_MONTHS.reportPhotos), whereFilled: "completionPhotoId", whereEmpty: "photoFileId" },
    ],
  },
  {
    id: "closed-reports",
    table: "fault_reports",
    what: "Closed fault reports, with their history, messages and followers",
    action: "delete-report",
    periods: [{ months: RETENTION_MONTHS.closedReports, countsFrom: "the moment the report was closed" }],
    startOf: (row) => {
      const closed = closedMoment(row);
      return closed ? { at: closed, months: RETENTION_MONTHS.closedReports } : null;
    },
    selections: (now) => [{ column: "closedAt", before: momentBefore(now, RETENTION_MONTHS.closedReports) }],
  },
];

/** The tables whose rows belong to one fault report and go with it: the history, the messages and the followers. Each has the column "reportId". */
export const REPORT_PART_TABLES = ["status_log", "report_messages", "report_followers"] as const;
/** EXACTLY what removing the photos writes into the report: the two photos are gone, and the report says since when. */
export const photosRemovedFields = (at: Date) => ({ photoFileId: null, completionPhotoId: null, photosRemovedAt: at.toISOString() }) as const;
/** The most reports one of the two rules about reports works through in one run: each report means several requests to the database and the file store. */
export const RETENTION_MAX_REPORTS_PER_RUN = 25;

/**
 * Does this row answer the question? The same comparison the database makes,
 * written out so that a test can check that the questions of a rule find
 * exactly the rows `isDue` calls due.
 */
export function matchesSelection(selection: DueSelection, row: RetentionFacts): boolean {
  const value = textOf(row[selection.column]);
  if (!value) return false;
  if (selection.whereEmpty && textOf(row[selection.whereEmpty])) return false;
  if (selection.whereFilled && !textOf(row[selection.whereFilled])) return false;
  // Two days are compared as days; two moments as moments.
  if (DAY.test(value) && DAY.test(selection.before)) return value < selection.before;
  const [a, b] = [Date.parse(value), Date.parse(selection.before)];
  return !Number.isNaN(a) && !Number.isNaN(b) && a < b;
}

/**
 * The day before which the last stay of a student must have ended for the
 * rule to apply. The server asks the stays for an end day earlier than this.
 */
export const formerStudentsBefore = (now: Date): Day => dayBefore(now, RETENTION_MONTHS.formerStudents);

export const ruleOf = (id: RetentionRuleId): RetentionRule => RETENTION_RULES.find((rule) => rule.id === id)!;

/* ------------------------------------------------------------------ */
/* When a row is due                                                   */
/* ------------------------------------------------------------------ */

/**
 * The moment so many calendar months before `now`, in UTC. A day that the
 * earlier month does not have becomes its last day (31 March minus one
 * month is the last day of February).
 */
export function monthsBefore(now: Date, months: number): Date {
  const result = new Date(now.getTime());
  const day = result.getUTCDate();
  result.setUTCDate(1);
  result.setUTCMonth(result.getUTCMonth() - months);
  const lastDay = new Date(Date.UTC(result.getUTCFullYear(), result.getUTCMonth() + 1, 0)).getUTCDate();
  result.setUTCDate(Math.min(day, lastDay));
  return result;
}

/**
 * The cutoff of a rule: no row whose period began at or after this moment
 * can be due. For a rule with two periods it is the cutoff of the shorter
 * one, so it is the widest net; `isDue` then decides row by row.
 */
export function cutoff(rule: RetentionRule, now: Date): Date {
  return monthsBefore(now, Math.min(...rule.periods.map((period) => period.months)));
}

const DAY = /^\d{4}-\d{2}-\d{2}$/;

/**
 * A stored moment as a number. A day without a time ("2026-03-01") counts
 * as the END of that day in UTC: later than the end of the same day in
 * Vilnius, so a row is never due too early. Anything unreadable is null.
 */
export function momentOf(value: string): number | null {
  const at = Date.parse(DAY.test(value) ? `${value}T23:59:59.999Z` : value);
  return Number.isNaN(at) ? null : at;
}

/** Is the period of this row over? A row without a readable moment is never due. */
export function isDue(rule: RetentionRule, row: RetentionFacts, now: Date): boolean {
  const start = rule.startOf(row);
  if (!start) return false;
  const at = momentOf(start.at);
  if (at === null) return false;
  return at < monthsBefore(now, start.months).getTime();
}

/* ------------------------------------------------------------------ */
/* Anonymising a student who left                                      */
/* ------------------------------------------------------------------ */

/** What is written in place of the student's name, in the profile and in every stored copy of it. */
export const FORMER_RESIDENT_NAME = "Former resident";
/** What is written in place of the name of a guest that the student registered. */
export const FORMER_GUEST_NAME = "Guest";
/** Who did it, when the daily job anonymised by the rule. */
export const RETENTION_JOB_ID = "retention-job";

/**
 * The address written in place of the student's e-mail address. ".invalid"
 * is a name that can never belong to anybody (RFC 2606), and the student's
 * own row ID makes it different for every row, as the table requires.
 */
export const anonymisedEmail = (studentId: string): string => `former-resident.${studentId}@anonymised.invalid`;

export type StayFacts = { status: string; startDate: Day; endDate: Day | null };

/**
 * The last day of the student's last stay, or null when it is not known:
 * no stay at all, or a stay that has no last day. Cancelled stays never
 * happened and are not counted.
 */
export function lastStayEnd(stays: readonly StayFacts[]): Day | null {
  const real = stays.filter((stay) => stay.status !== "cancelled");
  if (!real.length || real.some((stay) => !stay.endDate)) return null;
  return real.map((stay) => stay.endDate as Day).sort().at(-1) ?? null;
}

export type AnonymiseFacts = {
  role: string;
  /** Since when the profile is anonymised, or null. */
  anonymisedAt: string | null;
  stays: readonly StayFacts[];
  /** Rent charges of the student that are neither paid nor cancelled. */
  openCharges: number;
  /** Key replacement fees of the student that are neither paid nor cancelled. */
  openKeyFees: number;
};

/** Who asks: an administrator with the button, or the daily job by the rule. */
export type AnonymiseBy = "administrator" | "job";

/**
 * Why a student cannot be anonymised, or null when they can.
 *
 * For everybody: only a student; not twice; not while the student has a
 * room or is about to move in; not while money is owed (a charge or a key
 * fee that is neither paid nor cancelled), because the office must still
 * be able to tell who owes it.
 *
 * For the daily job also: the last stay must have ended at least the period
 * ago. A student who never had a stay, or whose last stay has no last day,
 * is left to the administrator.
 */
export function anonymiseProblem(facts: AnonymiseFacts, now: Date, by: AnonymiseBy): string | null {
  if (facts.role !== "student") return "Only a student can be anonymised.";
  if (facts.anonymisedAt) return "This student is already anonymised.";
  const on = today(now);
  if (facts.stays.some((stay) => holdsPlace(stay, on))) return "This student has a room, or is about to move in. End the stay first.";
  if (facts.openCharges > 0) return `This student has ${facts.openCharges} rent charge${facts.openCharges === 1 ? "" : "s"} that ${facts.openCharges === 1 ? "is" : "are"} not paid and not cancelled. Settle ${facts.openCharges === 1 ? "it" : "them"} first.`;
  if (facts.openKeyFees > 0) return `This student has ${facts.openKeyFees} key fee${facts.openKeyFees === 1 ? "" : "s"} that ${facts.openKeyFees === 1 ? "is" : "are"} not paid and not cancelled. Settle ${facts.openKeyFees === 1 ? "it" : "them"} first.`;
  if (by === "job") {
    const end = lastStayEnd(facts.stays);
    if (!end) return "The last day of the last stay is not known. The rule does not apply; an administrator can decide.";
    if (!isDue(ruleOf("former-students"), { lastStayEnd: end }, now)) return `The last stay ended less than ${RETENTION_MONTHS.formerStudents} months ago.`;
  }
  return null;
}

/**
 * EXACTLY what anonymising writes into the student's profile row. Nothing
 * else of the row is touched. The name and the address get a value because
 * the table requires one; everything else that says who the person is
 * becomes empty.
 */
export function anonymisedFields(studentId: string, at: Date, byId: string) {
  return {
    name: FORMER_RESIDENT_NAME,
    email: anonymisedEmail(studentId),
    phoneEnc: null,
    emergencyEnc: null,
    studentNumber: null,
    university: null,
    bestVisitTime: null,
    // The ticks for visits, the home address and the further emergency contacts (docs/partly-plan.md, items 4 and 7).
    visitSlots: null,
    homeAddressEnc: null,
    emergencyMoreEnc: null,
    // The old text columns for the dormitory and the room. Where the student lived stays in the stays themselves.
    dormitory: null,
    roomNumber: null,
    // A reason an administrator typed about this person, when the account was suspended.
    suspendedReason: null,
    anonymisedAt: at.toISOString(),
    anonymisedById: byId,
  } as const;
}

/** The columns of the profile that anonymising writes, for the document and the tests. */
export const ANONYMISED_COLUMNS = Object.keys(anonymisedFields("x", new Date(0), "x"));

/**
 * What stays after anonymising, and what goes, in plain words. The page
 * shows the same list before the administrator confirms.
 */
export const ANONYMISE_KEEPS = ["fault reports with their history, messages and photos", "the stays (which room, from when to when)", "rent charges and key fees", "what the student wrote as free text", "the internal notes of the office about the student"] as const;
export const ANONYMISE_REMOVES = ["the name, in the profile and in every stored copy of it", "the e-mail address, the telephone number and the emergency contact", "the student ID and the university", "the names of guests the student registered", "the notifications sent to the student", "the sign-in account, with its password"] as const;

/** A rent charge or a key fee that is neither paid nor cancelled: money that is still owed. */
export const owesMoney = (row: { paidAt?: unknown; cancelledAt?: unknown }): boolean => !row.paidAt && !row.cancelledAt;

export const ANONYMISE_REASON_MIN = 10;
export const ANONYMISE_REASON_MAX = 200;
/** How many students one administrator can anonymise with the button in any 60 minutes. */
export const ANONYMISE_PER_HOUR = 10;
export const ANONYMISE_WINDOW_MS = 60 * 60 * 1000;

/**
 * True when the reason names the person: a part of the name (three letters
 * or more), the e-mail address or the student ID. The reason is kept in the
 * security event log after the name is gone, so it must not bring it back.
 */
export function reasonNamesPerson(reason: string, person: { name?: string | null; email?: string | null; studentNumber?: string | null }): boolean {
  const text = reason.toLowerCase();
  const words = new Set(text.split(/[^\p{L}\p{N}]+/u).filter(Boolean));
  const nameParts = (person.name ?? "").toLowerCase().split(/[^\p{L}\p{N}]+/u).filter((part) => part.length >= 3);
  if (nameParts.some((part) => words.has(part))) return true;
  const email = (person.email ?? "").trim().toLowerCase();
  if (email && text.includes(email)) return true;
  const number = (person.studentNumber ?? "").trim().toLowerCase();
  return !!number && text.includes(number);
}

export const REASON_NAMES_PERSON = "Do not write the student's name, e-mail address or student ID in the reason. The reason is kept after the name is removed.";

/** The body of the administrator's request. Nothing but the reason is read; which student comes from the address of the request. */
export const anonymiseInputSchema = z.object({
  reason: z
    .string({ message: "Give a reason." })
    .trim()
    .min(ANONYMISE_REASON_MIN, `Give a reason of at least ${ANONYMISE_REASON_MIN} characters.`)
    .max(ANONYMISE_REASON_MAX, `The reason can have at most ${ANONYMISE_REASON_MAX} characters.`),
});

/** Who may anonymise with the button, and who may read the rules: an administrator. */
export const canManageRetention = (actor: Actor): boolean => actor.role === "admin";

/** The log line of one anonymised student. It never holds the old name or address. */
export function anonymisedDetail(by: AnonymiseBy, reason?: string | null): string {
  if (by === "job") return `By the retention rule: the last stay ended more than ${RETENTION_MONTHS.formerStudents} months ago.`;
  return `By an administrator. Reason given: ${reason ?? ""}`.trim();
}

/* ------------------------------------------------------------------ */
/* What a run did                                                      */
/* ------------------------------------------------------------------ */

/** For one rule: how many rows were due, and how many of them were removed (or anonymised) in this run. `failed`: the rule could not be worked through. */
export type RuleResult = { id: RetentionRuleId; due: number; removed: number; failed?: boolean };
export type RetentionRun = { mode: RetentionMode; rules: RuleResult[] };

const SHORT_NAME: Record<RetentionRuleId, string> = {
  "security-events": "log lines",
  notifications: "notifications",
  applications: "applications",
  "guest-visits": "guest visits",
  "former-students": "former students",
  "report-photos": "report photos",
  "closed-reports": "closed reports",
};

/** The one log line of a run: the mode and two numbers per rule. No row, no name. */
export function retentionRunDetail(run: RetentionRun): string {
  const numbers = run.rules.map((rule) => `${SHORT_NAME[rule.id]} ${rule.due}/${rule.removed}${rule.failed ? " (with an error)" : ""}`).join("; ");
  const did = run.mode === "on" ? "Due/removed" : "Due/removed (this mode removes nothing)";
  return `Retention, mode "${run.mode}". ${did}: ${numbers}.`;
}

/* ------------------------------------------------------------------ */
/* What the administrator's page gets                                  */
/* ------------------------------------------------------------------ */

export type RetentionRuleView = { id: RetentionRuleId; what: string; action: RetentionAction; periods: RetentionPeriod[]; due: number | null };
export type RetentionOverview = {
  mode: RetentionMode;
  /** The owner of the system chose the periods on 2026-12-09 (the developer's proposal). No dormitory has confirmed them. */
  confirmed: false;
  rules: RetentionRuleView[];
  caps: { rowsPerRule: number; studentsPerRun: number; reportsPerRun: number };
};

/** The rules as the page lists them, with how many rows are due now (null when they were not counted). */
export function retentionOverview(mode: RetentionMode, due: ReadonlyMap<RetentionRuleId, number> | null): RetentionOverview {
  return {
    mode,
    confirmed: false,
    rules: RETENTION_RULES.map((rule) => ({ id: rule.id, what: rule.what, action: rule.action, periods: [...rule.periods], due: due ? due.get(rule.id) ?? 0 : null })),
    caps: { rowsPerRule: RETENTION_MAX_ROWS_PER_RULE, studentsPerRun: RETENTION_MAX_STUDENTS_PER_RUN, reportsPerRun: RETENTION_MAX_REPORTS_PER_RUN },
  };
}

/** What the button on a student's page needs to know: done, possible, or why not. */
export type AnonymiseState =
  | { state: "done"; at: string }
  | { state: "possible" }
  | { state: "blocked"; problem: string };
