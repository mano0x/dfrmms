import { readFileSync } from "node:fs";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { Actor } from "../../lib/access";
import { TABLES } from "../../lib/appwrite/config";
import { keyFeeStateOf } from "../../lib/keys";
import { en, placeholdersOf } from "../../lib/messages/en";
import { lt } from "../../lib/messages/lt";
import { ru } from "../../lib/messages/ru";
import { chargeState } from "../../lib/payments";
import {
  ANONYMISED_COLUMNS, ANONYMISE_KEEPS, ANONYMISE_PER_HOUR, ANONYMISE_REASON_MAX, ANONYMISE_REASON_MIN, ANONYMISE_REMOVES, FORMER_GUEST_NAME, FORMER_RESIDENT_NAME, REPORT_PART_TABLES, RETENTION_JOB_ID,
  RETENTION_MAX_REPORTS_PER_RUN, photosRemovedFields,
  RETENTION_MAX_ROWS_PER_RULE, RETENTION_MAX_STUDENTS_PER_RUN, RETENTION_MODES, RETENTION_MONTHS, RETENTION_RULES, RETENTION_RULE_IDS, anonymiseInputSchema, anonymiseProblem,
  anonymisedDetail, anonymisedEmail, anonymisedFields, canManageRetention, cutoff, formerStudentsBefore, isDue, lastStayEnd, matchesSelection, momentOf, monthsBefore,
  owesMoney, reasonNamesPerson, retentionMode, retentionOverview, retentionRunDetail, ruleOf, type AnonymiseFacts, type RetentionFacts, type RetentionRun,
} from "../../lib/retention";
import { SECURITY_EVENT_LABEL, SECURITY_EVENT_TYPES } from "../../lib/security-events";
import { anonymiseByAdministrator, anonymiseState, retentionOverviewFor, runRetention } from "../../lib/server/retention";
import { SETTINGS, UNCONFIRMED_SETTINGS } from "../../lib/settings";

/**
 * How long data is kept, and anonymising a student who left (Group F of the
 * owner's order of 2026-12-07, item 25; lib/retention.ts,
 * lib/server/retention.ts, docs/retention.md).
 *
 * No project is contacted. Where the daily job or the administrator's
 * button is run, the "database" is a small stand-in that lives in this
 * file, put in the place of the server's own client. Every person, address
 * and ID below is made up.
 */
const project = vi.hoisted(() => ({ services: null as unknown }));
// Vitest moves this line above the imports: the server file gets the stand-in, never a real client.
vi.mock("../../lib/appwrite/server", () => ({ adminServices: () => project.services }));

const read = (path: string): string => readFileSync(path, "utf8").replace(/\r\n/g, "\n");
/** A file without its comment lines, so that a word in an explanation is not taken for a call. */
const codeOf = (path: string): string => read(path).split("\n").filter((line) => !/^\s*(\/\/|\*|\/\*)/.test(line)).join("\n");

/** The night of the run: 9 December 2026, 03:00 UTC. Twelve months before is 9 December 2025; six months before is 9 June 2026. */
const NOW = new Date("2026-12-09T03:00:00.000Z");

/* ------------------------------------------------------------------ */
/* A stand-in for the database and the sign-in accounts                 */
/* ------------------------------------------------------------------ */

type Stored = Record<string, unknown> & { $id: string };
type Asked = { method: string; attribute?: string; values?: unknown[] };

function standIn(tables: Record<string, Stored[]>, accountIds: string[], fileIds: string[] = []) {
  const calls: string[] = [];
  const files = new Set(fileIds);
  const data = new Map<string, Map<string, Stored>>();
  const rowsOf = (tableId: string) => {
    if (!data.has(tableId)) data.set(tableId, new Map());
    return data.get(tableId)!;
  };
  for (const [tableId, rows] of Object.entries(tables)) for (const row of rows) rowsOf(tableId).set(row.$id, { ...row });
  const accounts = new Map(accountIds.map((id) => [id, { $id: id, name: String(tables.users?.find((p) => p.$id === id)?.name ?? ""), email: String(tables.users?.find((p) => p.$id === id)?.email ?? "") }]));
  const gone = (what: string) => Object.assign(new Error(`${what}_not_found`), { code: 404 });

  const answers = (row: Stored, asked: Asked): boolean => {
    const value = asked.attribute ? row[asked.attribute] : undefined;
    const empty = value === null || value === undefined;
    if (asked.method === "equal") return (asked.values ?? []).includes(value);
    if (asked.method === "notEqual") return !empty && value !== asked.values?.[0];
    if (asked.method === "lessThan") return !empty && String(value) < String(asked.values?.[0]);
    if (asked.method === "greaterThan") return !empty && String(value) > String(asked.values?.[0]);
    if (asked.method === "isNull") return empty;
    if (asked.method === "isNotNull") return !empty;
    return true; // limit and cursorAfter choose a page, not a row
  };

  const tablesDB = {
    listRows: async ({ tableId, queries = [] }: { tableId: string; queries?: string[] }) => {
      calls.push(`listRows ${tableId}`);
      const asked: Asked[] = queries.map((query) => JSON.parse(query));
      let found = [...rowsOf(tableId).values()].filter((row) => asked.every((one) => answers(row, one)));
      const total = found.length;
      const after = asked.find((one) => one.method === "cursorAfter")?.values?.[0];
      if (after) found = found.slice(found.findIndex((row) => row.$id === after) + 1);
      const limit = Number(asked.find((one) => one.method === "limit")?.values?.[0] ?? 25);
      return { total, rows: found.slice(0, limit).map((row) => ({ ...row })) };
    },
    getRow: async ({ tableId, rowId }: { tableId: string; rowId: string }) => {
      calls.push(`getRow ${tableId}`);
      const row = rowsOf(tableId).get(rowId);
      if (!row) throw gone("row");
      return { ...row };
    },
    createRow: async ({ tableId, rowId, data: fields }: { tableId: string; rowId: string; data: Record<string, unknown> }) => {
      calls.push(`createRow ${tableId}`);
      rowsOf(tableId).set(rowId, { ...fields, $id: rowId });
      return { ...fields, $id: rowId };
    },
    updateRow: async ({ tableId, rowId, data: fields }: { tableId: string; rowId: string; data: Record<string, unknown> }) => {
      calls.push(`updateRow ${tableId}`);
      const row = rowsOf(tableId).get(rowId);
      if (!row) throw gone("row");
      Object.assign(row, fields);
      return { ...row };
    },
    deleteRow: async ({ tableId, rowId }: { tableId: string; rowId: string }) => {
      calls.push(`deleteRow ${tableId}`);
      if (!rowsOf(tableId).delete(rowId)) throw gone("row");
      return {};
    },
    createTransaction: async () => ({ $id: "tx-1" }),
    updateTransaction: async () => ({}),
  };
  const users = {
    get: async ({ userId }: { userId: string }) => {
      const account = accounts.get(userId);
      if (!account) throw gone("user");
      return account;
    },
    delete: async ({ userId }: { userId: string }) => {
      calls.push("users.delete");
      if (!accounts.delete(userId)) throw gone("user");
      return {};
    },
  };
  const storage = {
    deleteFile: async ({ fileId }: { bucketId: string; fileId: string }) => {
      calls.push(`deleteFile ${fileId}`);
      if (!files.delete(fileId)) throw gone("file");
      return {};
    },
  };
  return {
    services: { tablesDB, users, storage },
    calls,
    accounts,
    files,
    rows: (tableId: string) => [...rowsOf(tableId).values()],
    row: (tableId: string, rowId: string) => rowsOf(tableId).get(rowId),
    /** The calls that change something. Reading is not one of them. */
    changes: () => calls.filter((call) => !call.startsWith("listRows") && !call.startsWith("getRow")),
  };
}

const profile = (id: string, name: string, extra: Record<string, unknown> = {}): Stored => ({
  $id: id, role: "student", name, email: `${id}@example.test`, phoneEnc: "encrypted-phone", emergencyEnc: "encrypted-contact", studentNumber: `S-${id}`, university: "Made-up University",
  bestVisitTime: "after 17:00", dormitory: "Dormitory A", roomNumber: "204", suspendedAt: null, suspendedReason: null, anonymisedAt: null, anonymisedById: null, createdAt: "2024-08-20T09:00:00.000Z", ...extra,
});

/**
 * A small dormitory on the night of the run.
 *   st-left     left in June 2025 (more than 12 months ago), owes nothing            -> the rule applies
 *   st-current  had a stay long ago and lives in the dormitory now                   -> has a room
 *   st-recent   left in August 2026                                                  -> too early
 *   st-owes     left in 2024 and has a rent charge that is neither paid nor cancelled -> money is owed
 */
function dormitory(change: (tables: Record<string, Stored[]>) => void = () => {}, fileIds: string[] = []) {
  const tables: Record<string, Stored[]> = {
    users: [
      profile("st-left", "Rasa Kalnaite"),
      profile("st-current", "Jonas Jonaitis"),
      profile("st-recent", "Greta Upyte"),
      profile("st-owes", "Mantas Girinis"),
      profile("ad-1", "Office Person", { role: "admin", studentNumber: null }),
    ],
    allocations: [
      { $id: "al-1", residentId: "st-left", startDate: "2024-09-01", endDate: "2025-06-30", status: "ended" },
      { $id: "al-2", residentId: "st-current", startDate: "2024-09-01", endDate: "2025-06-30", status: "ended" },
      { $id: "al-3", residentId: "st-current", startDate: "2026-09-01", endDate: null, status: "active" },
      { $id: "al-4", residentId: "st-recent", startDate: "2026-02-01", endDate: "2026-08-31", status: "ended" },
      { $id: "al-5", residentId: "st-owes", startDate: "2023-09-01", endDate: "2024-06-30", status: "ended" },
    ],
    rent_charges: [
      { $id: "rc-1", residentId: "st-left", month: "2025-06", amountCents: 14000, dueDate: "2025-06-10", paidAt: "2025-06-05T10:00:00.000Z", cancelledAt: null },
      { $id: "rc-2", residentId: "st-left", month: "2025-07", amountCents: 14000, dueDate: "2025-07-10", paidAt: null, cancelledAt: "2025-07-01T10:00:00.000Z" },
      { $id: "rc-3", residentId: "st-owes", month: "2024-06", amountCents: 14000, dueDate: "2024-06-10", paidAt: null, cancelledAt: null },
    ],
    key_fees: [{ $id: "kf-1", studentId: "st-left", amountCents: 1000, paidAt: "2025-05-02T10:00:00.000Z", cancelledAt: null }],
    fault_reports: [
      { $id: "r-1", studentId: "st-left", studentName: "Rasa Kalnaite", title: "Lamp", description: "The lamp above the desk does not work.", status: "closed" },
      { $id: "r-2", studentId: "st-current", studentName: "Jonas Jonaitis", title: "Tap", description: "The tap drips.", status: "open" },
    ],
    status_log: [
      { $id: "h-1", reportId: "r-1", actorId: "st-left", actorName: "Rasa Kalnaite", note: "Reported" },
      { $id: "h-2", reportId: "r-1", actorId: "ad-1", actorName: "Office Person", note: "Assigned" },
    ],
    guest_visits: [
      { $id: "g-old", hostId: "st-current", guestName: "Made-up Guest One", visitDate: "2025-12-08" },
      { $id: "g-edge", hostId: "st-current", guestName: "Made-up Guest Two", visitDate: "2025-12-09" },
      { $id: "g-left", hostId: "st-left", guestName: "Made-up Guest Three", visitDate: "2026-02-01" },
    ],
    notifications: [
      { $id: "n-old", userId: "st-current", title: "Old", createdAt: "2026-06-01T08:00:00.000Z" },
      { $id: "n-new", userId: "st-current", title: "New", createdAt: "2026-06-10T08:00:00.000Z" },
      { $id: "n-left", userId: "st-left", title: "For the student who left", createdAt: "2026-11-01T08:00:00.000Z" },
    ],
    room_applications: [
      { $id: "a-decided-old", fullName: "Made-up Applicant One", createdAt: "2026-01-10T08:00:00.000Z", decidedAt: "2026-05-01T08:00:00.000Z", status: "rejected" },
      { $id: "a-decided-new", fullName: "Made-up Applicant Two", createdAt: "2025-10-01T08:00:00.000Z", decidedAt: "2026-07-01T08:00:00.000Z", status: "accepted" },
      { $id: "a-waiting-old", fullName: "Made-up Applicant Three", createdAt: "2025-11-01T08:00:00.000Z", decidedAt: null, status: "waiting" },
      { $id: "a-waiting-new", fullName: "Made-up Applicant Four", createdAt: "2026-03-01T08:00:00.000Z", decidedAt: null, status: "waiting" },
    ],
    security_events: [
      { $id: "e-old", type: "sign-in", outcome: "ok", createdAt: "2025-12-08T10:00:00.000Z" },
      { $id: "e-edge", type: "sign-in", outcome: "ok", createdAt: "2025-12-09T03:00:00.000Z" },
      { $id: "e-new", type: "sign-in", outcome: "ok", createdAt: "2026-12-01T10:00:00.000Z" },
    ],
  };
  change(tables);
  const db = standIn(tables, ["st-left", "st-current", "st-recent", "st-owes", "ad-1"], fileIds);
  project.services = db.services;
  return db;
}

const ADMIN: Actor = { id: "ad-1", name: "Office Person", role: "admin" };
const REASON = "Left the dormitory in June 2025 and asked for it.";
const eventsOf = (db: ReturnType<typeof standIn>, type: string) => db.rows("security_events").filter((row) => row.type === type);

afterEach(() => {
  delete process.env.RETENTION_MODE;
  vi.restoreAllMocks();
});

/* ------------------------------------------------------------------ */
/* FR-RET-01: the rules and the periods are in one place                */
/* ------------------------------------------------------------------ */

describe("the retention rules and their periods", () => {
  it("FR-RET-01: the periods are in the settings file, in whole months, and marked as not confirmed by the dormitory", () => {
    // Changed on purpose on 2026-12-11 (docs/partly-plan.md, item 2; FR-34; D132): two more rules, about the photos of closed reports and closed reports.
    expect(SETTINGS.retentionMonths).toEqual({ securityEvents: 12, notifications: 6, applicationsDecided: 6, applicationsUndecided: 12, registeredVisits: 12, formerStudents: 12, reportPhotos: 12, closedReports: 36 });
    expect(RETENTION_MONTHS).toBe(SETTINGS.retentionMonths);
    for (const months of Object.values(RETENTION_MONTHS)) expect(Number.isInteger(months) && months > 0).toBe(true);
    expect(UNCONFIRMED_SETTINGS.map((entry) => entry.name)).toContain("retentionMonths");
  });
  it("FR-RET-01: there is one list of rules; each names its table, says in plain words what it is about, and has a period that counts from a named moment", () => {
    expect(RETENTION_RULES.map((rule) => rule.id)).toEqual([...RETENTION_RULE_IDS]);
    // Changed on purpose on 2026-12-11 (docs/partly-plan.md, item 2; FR-34; D132): two more rules, about the photos of closed reports and closed reports.
    expect(RETENTION_RULES.map((rule) => rule.table)).toEqual(["security_events", "notifications", "room_applications", "guest_visits", "users", "fault_reports", "fault_reports"]);
    for (const rule of RETENTION_RULES) {
      expect(Object.values(TABLES) as string[], rule.id).toContain(rule.table);
      expect(rule.what.length, rule.id).toBeGreaterThan(10);
      expect(rule.periods.length, rule.id).toBeGreaterThan(0);
      for (const period of rule.periods) {
        expect(Number.isInteger(period.months) && period.months > 0, rule.id).toBe(true);
        expect(period.countsFrom.length, rule.id).toBeGreaterThan(5);
      }
      expect(ruleOf(rule.id)).toBe(rule);
    }
    expect(RETENTION_RULES.map((rule) => rule.periods.map((period) => period.months))).toEqual([[12], [6], [6, 12], [12], [12], [12], [36]]);
  });
  // Changed on purpose on 2026-12-11 (docs/partly-plan.md, item 2; FR-34; D132): two more rules, about the photos of closed reports and closed reports.
  it("FR-RET-01: four rules remove rows, one anonymises and two are about fault reports; a student is never removed", () => {
    expect(RETENTION_RULES.map((rule) => rule.action)).toEqual(["delete", "delete", "delete", "delete", "anonymise", "remove-photos", "delete-report"]);
    expect(ruleOf("former-students").selections(NOW)).toEqual([]);
  });
  // Changed on purpose on 2026-12-11 (docs/partly-plan.md, item 2; FR-34; D132): two more rules, about the photos of closed reports and closed reports.
  // Before, no rule was about fault reports at all. Now exactly two are, and they are checked under FR-34 below.
  it("FR-33: no rule is about the stays, rent charges, key fees or the office's notes; fault reports are touched only by the two rules of FR-34, and never while they are not closed", () => {
    const touched = RETENTION_RULES.map((rule) => rule.table);
    for (const kept of [TABLES.history, TABLES.allocations, TABLES.rentCharges, TABLES.keyFees, TABLES.staffNotes]) expect(touched, kept).not.toContain(kept);
    expect(touched.filter((id) => /message|charge|fee|allocation/.test(id))).toEqual([]);
    const aboutReports = RETENTION_RULES.filter((rule) => rule.table === TABLES.reports);
    expect(aboutReports.map((rule) => rule.id)).toEqual(["report-photos", "closed-reports"]);
    // A report of a student who is anonymised stays: a report that is not closed is due under neither rule, however old it is.
    for (const rule of aboutReports) {
      for (const status of ["submitted", "assigned", "in_progress", "resolved"]) expect(isDue(rule, { status, closedAt: "2020-01-01T10:00:00.000Z", photoFileId: "f-1" }, NOW), `${rule.id} ${status}`).toBe(false);
    }
  });
  it("FR-RET-01: \"so many months before\" keeps the day and the time, and uses the last day of a shorter month", () => {
    expect(monthsBefore(NOW, 12).toISOString()).toBe("2025-12-09T03:00:00.000Z");
    expect(monthsBefore(NOW, 6).toISOString()).toBe("2026-06-09T03:00:00.000Z");
    expect(monthsBefore(new Date("2026-01-15T12:00:00.000Z"), 6).toISOString()).toBe("2025-07-15T12:00:00.000Z");
    expect(monthsBefore(new Date("2026-03-31T10:00:00.000Z"), 1).toISOString()).toBe("2026-02-28T10:00:00.000Z");
    expect(monthsBefore(new Date("2024-03-31T10:00:00.000Z"), 1).toISOString()).toBe("2024-02-29T10:00:00.000Z");
    expect(monthsBefore(new Date("2026-08-31T10:00:00.000Z"), 6).toISOString()).toBe("2026-02-28T10:00:00.000Z");
    // The moment that is given is not changed.
    expect(NOW.toISOString()).toBe("2026-12-09T03:00:00.000Z");
  });
  it("FR-RET-01: the cutoff of a rule is its period before now; with two periods it is the shorter one", () => {
    expect(cutoff(ruleOf("security-events"), NOW).toISOString()).toBe("2025-12-09T03:00:00.000Z");
    expect(cutoff(ruleOf("notifications"), NOW).toISOString()).toBe("2026-06-09T03:00:00.000Z");
    expect(cutoff(ruleOf("applications"), NOW).toISOString()).toBe("2026-06-09T03:00:00.000Z");
    expect(formerStudentsBefore(NOW)).toBe("2025-12-09");
  });
  it("FR-RET-01: a row is due only when its whole period is over; at the exact end it is still kept", () => {
    const log = ruleOf("security-events");
    expect(isDue(log, { createdAt: "2025-12-09T02:59:59.999Z" }, NOW)).toBe(true);
    expect(isDue(log, { createdAt: "2025-12-09T03:00:00.000Z" }, NOW)).toBe(false);
    expect(isDue(log, { createdAt: "2026-12-08T03:00:00.000Z" }, NOW)).toBe(false);
    const notes = ruleOf("notifications");
    expect(isDue(notes, { createdAt: "2026-06-09T02:59:59.000Z" }, NOW)).toBe(true);
    expect(isDue(notes, { createdAt: "2026-06-09T03:00:00.000Z" }, NOW)).toBe(false);
    // The database gives a moment with an offset; it is read as the same moment.
    expect(isDue(notes, { createdAt: "2026-06-01T08:00:00.000+00:00" }, NOW)).toBe(true);
  });
  it("FR-RET-01: an application counts six months from its decision, and twelve months from the day it was sent when it was never decided", () => {
    const rule = ruleOf("applications");
    expect(isDue(rule, { createdAt: "2026-01-10T08:00:00.000Z", decidedAt: "2026-05-01T08:00:00.000Z" }, NOW)).toBe(true);
    // Sent more than twelve months ago, decided five months ago: the decision counts.
    expect(isDue(rule, { createdAt: "2025-10-01T08:00:00.000Z", decidedAt: "2026-07-01T08:00:00.000Z" }, NOW)).toBe(false);
    expect(isDue(rule, { createdAt: "2025-11-01T08:00:00.000Z", decidedAt: null }, NOW)).toBe(true);
    // Sent nine months ago and still waiting: more than six months, less than twelve.
    expect(isDue(rule, { createdAt: "2026-03-01T08:00:00.000Z", decidedAt: null }, NOW)).toBe(false);
  });
  it("FR-RET-01: a day without a time counts as the end of that day, so a visit or a stay is never due a day early", () => {
    expect(momentOf("2025-12-08")).toBe(Date.parse("2025-12-08T23:59:59.999Z"));
    const visits = ruleOf("guest-visits");
    expect(isDue(visits, { visitDate: "2025-12-08" }, NOW)).toBe(true);
    expect(isDue(visits, { visitDate: "2025-12-09" }, NOW)).toBe(false);
    const students = ruleOf("former-students");
    expect(isDue(students, { lastStayEnd: "2025-12-08" }, NOW)).toBe(true);
    expect(isDue(students, { lastStayEnd: "2025-12-09" }, NOW)).toBe(false);
  });
  it("FR-RET-01: a row without a readable moment is never due", () => {
    for (const rule of RETENTION_RULES) {
      for (const row of [{}, { createdAt: null, decidedAt: null, visitDate: null, lastStayEnd: null }, { createdAt: "", visitDate: " ", lastStayEnd: "" }, { createdAt: "not a date", visitDate: "soon", lastStayEnd: "last year", decidedAt: 7 }]) {
        expect(isDue(rule, row as RetentionFacts, NOW), rule.id).toBe(false);
      }
    }
    expect(momentOf("not a date")).toBeNull();
  });
  it("FR-RET-01: what the database is asked for is exactly what the rule calls due, for every rule that removes rows", () => {
    const moments = ["2024-01-01T00:00:00.000Z", "2025-12-09T02:59:59.999Z", "2025-12-09T03:00:00.000Z", "2026-06-09T02:59:59.999Z", "2026-06-09T03:00:00.000Z", "2026-12-08T12:00:00.000Z", null];
    const days = ["2024-01-01", "2025-12-08", "2025-12-09", "2025-12-10", "2026-12-08", null];
    const rows: RetentionFacts[] = [];
    for (const createdAt of moments) for (const decidedAt of moments) rows.push({ createdAt, decidedAt });
    for (const visitDate of days) rows.push({ visitDate });
    let due = 0;
    for (const rule of RETENTION_RULES.filter((one) => one.action === "delete")) {
      for (const row of rows) {
        const asked = rule.selections(NOW).some((selection) => matchesSelection(selection, row));
        expect(asked, `${rule.id} ${JSON.stringify(row)}`).toBe(isDue(rule, row, NOW));
        if (asked) due++;
      }
    }
    expect(due).toBeGreaterThan(20);
    expect(ruleOf("applications").selections(NOW)).toEqual([
      { column: "decidedAt", before: "2026-06-09T03:00:00.000Z" },
      { column: "createdAt", before: "2025-12-09T03:00:00.000Z", whereEmpty: "decidedAt" },
    ]);
    expect(ruleOf("guest-visits").selections(NOW)).toEqual([{ column: "visitDate", before: "2025-12-09" }]);
  });
});

/* ------------------------------------------------------------------ */
/* The switch                                                           */
/* ------------------------------------------------------------------ */

describe("the switch RETENTION_MODE", () => {
  it("FR-RET-02: only the exact word \"on\" removes; an empty, missing or unknown value only counts", () => {
    expect([...RETENTION_MODES]).toEqual(["off", "report", "on"]);
    expect(retentionMode("on")).toBe("on");
    expect(retentionMode(" ON ")).toBe("on");
    expect(retentionMode("off")).toBe("off");
    expect(retentionMode("report")).toBe("report");
    for (const value of [undefined, null, "", "  ", "yes", "true", "1", "enabled", "on!", "onn", "delete"]) expect(retentionMode(value), String(value)).toBe("report");
  });
  it("FR-RET-02: one run removes at most 200 rows for each rule and anonymises at most 10 students", () => {
    expect(RETENTION_MAX_ROWS_PER_RULE).toBe(200);
    expect(RETENTION_MAX_STUDENTS_PER_RUN).toBe(10);
  });
  it("FR-RET-02: the example settings file names the switch without a value, and the server reads it in one place", () => {
    expect(read(".env.example")).toMatch(/^RETENTION_MODE=\s*$/m);
    const server = codeOf("lib/server/retention.ts");
    expect(server.match(/process\.env\.RETENTION_MODE/g)).toHaveLength(2);
    expect(server).toContain("export const currentRetentionMode = (): RetentionMode => retentionMode(process.env.RETENTION_MODE);");
    expect(server).toContain("modeValue: string | undefined = process.env.RETENTION_MODE");
  });
});

/* ------------------------------------------------------------------ */
/* Anonymising: the rules                                               */
/* ------------------------------------------------------------------ */

const left: AnonymiseFacts = { role: "student", anonymisedAt: null, stays: [{ status: "ended", startDate: "2024-09-01", endDate: "2025-06-30" }], openCharges: 0, openKeyFees: 0 };

describe("anonymising a student who left: the rules", () => {
  it("SEC-17: exactly these columns of the profile are written, and nothing else", () => {
    const at = new Date("2026-12-09T03:00:00.000Z");
    expect(anonymisedFields("st-left", at, "ad-1")).toEqual({
      name: "Former resident", email: "former-resident.st-left@anonymised.invalid", phoneEnc: null, emergencyEnc: null, studentNumber: null, university: null,
      // Changed on purpose on 2026-12-11 (docs/partly-plan.md, items 4 and 7): the ticks for visits, the home address and the further emergency contacts.
      bestVisitTime: null, visitSlots: null, homeAddressEnc: null, emergencyMoreEnc: null, dormitory: null, roomNumber: null, suspendedReason: null, anonymisedAt: "2026-12-09T03:00:00.000Z", anonymisedById: "ad-1",
    });
    expect([...ANONYMISED_COLUMNS].sort()).toEqual(["anonymisedAt", "anonymisedById", "bestVisitTime", "dormitory", "email", "emergencyEnc", "emergencyMoreEnc", "homeAddressEnc", "name", "phoneEnc", "roomNumber", "studentNumber", "suspendedReason", "university", "visitSlots"]);
    // The role, the day the account was made and the suspension stay as they are.
    for (const kept of ["role", "createdAt", "suspendedAt", "suspendedById", "preferredLanguage"]) expect(ANONYMISED_COLUMNS).not.toContain(kept);
    expect(FORMER_RESIDENT_NAME).toBe("Former resident");
    expect(FORMER_GUEST_NAME).toBe("Guest");
    expect(RETENTION_JOB_ID).toBe("retention-job");
  });
  it("SEC-17: the address written in place of the e-mail address cannot be a person's, and differs for every student", () => {
    expect(anonymisedEmail("st-left")).toBe("former-resident.st-left@anonymised.invalid");
    expect(anonymisedEmail("st-left")).not.toBe(anonymisedEmail("st-owes"));
    // ".invalid" is reserved: no mail can ever be sent to it.
    expect(anonymisedEmail("abc")).toMatch(/@anonymised\.invalid$/);
    expect(anonymisedEmail("a".repeat(36)).length).toBeLessThanOrEqual(320);
  });
  it("SEC-17: only a student, and only once", () => {
    expect(anonymiseProblem(left, NOW, "administrator")).toBeNull();
    for (const role of ["admin", "technician", "warden", "cleaner", ""]) expect(anonymiseProblem({ ...left, role }, NOW, "administrator"), role).toBe("Only a student can be anonymised.");
    expect(anonymiseProblem({ ...left, anonymisedAt: "2026-11-01T10:00:00.000Z" }, NOW, "administrator")).toBe("This student is already anonymised.");
    expect(anonymiseProblem({ ...left, anonymisedAt: "2026-11-01T10:00:00.000Z" }, NOW, "job")).toBe("This student is already anonymised.");
  });
  it("SEC-17: not while the student has a room or is about to move in", () => {
    const current = { status: "active", startDate: "2026-09-01", endDate: null };
    const upcoming = { status: "active", startDate: "2027-02-01", endDate: "2027-06-30" };
    for (const stay of [current, upcoming]) {
      for (const by of ["administrator", "job"] as const) expect(anonymiseProblem({ ...left, stays: [...left.stays, stay] }, NOW, by)).toBe("This student has a room, or is about to move in. End the stay first.");
    }
    // A cancelled stay never happened; a stay that is over holds no place.
    expect(anonymiseProblem({ ...left, stays: [...left.stays, { status: "cancelled", startDate: "2027-02-01", endDate: null }] }, NOW, "administrator")).toBeNull();
  });
  it("SEC-17: not while a rent charge or a key fee is neither paid nor cancelled", () => {
    expect(anonymiseProblem({ ...left, openCharges: 1 }, NOW, "administrator")).toBe("This student has 1 rent charge that is not paid and not cancelled. Settle it first.");
    expect(anonymiseProblem({ ...left, openCharges: 3 }, NOW, "job")).toBe("This student has 3 rent charges that are not paid and not cancelled. Settle them first.");
    expect(anonymiseProblem({ ...left, openKeyFees: 1 }, NOW, "administrator")).toBe("This student has 1 key fee that is not paid and not cancelled. Settle it first.");
    expect(anonymiseProblem({ ...left, openKeyFees: 2 }, NOW, "job")).toContain("2 key fees");
  });
  it("SEC-17: \"money is owed\" means the same as on the Payments and Keys pages", () => {
    const cases = [{ paidAt: null, cancelledAt: null }, { paidAt: "2026-01-05T10:00:00.000Z", cancelledAt: null }, { paidAt: null, cancelledAt: "2026-01-06T10:00:00.000Z" }, { paidAt: "2026-01-05T10:00:00.000Z", cancelledAt: "2026-01-06T10:00:00.000Z" }];
    for (const money of cases) {
      const state = chargeState({ ...money, dueDate: "2026-01-10" }, "2026-12-09");
      expect(owesMoney(money), JSON.stringify(money)).toBe(state === "due" || state === "overdue");
      expect(owesMoney(money), JSON.stringify(money)).toBe(keyFeeStateOf(money) === "open");
    }
    expect(owesMoney({})).toBe(true);
  });
  it("FR-RET-02: the daily job anonymises only when the last stay ended at least twelve months ago; an administrator needs no waiting time", () => {
    const stay = (endDate: string | null, status = "ended") => ({ status, startDate: "2024-09-01", endDate });
    expect(anonymiseProblem({ ...left, stays: [stay("2025-12-08")] }, NOW, "job")).toBeNull();
    expect(anonymiseProblem({ ...left, stays: [stay("2025-12-09")] }, NOW, "job")).toBe("The last stay ended less than 12 months ago.");
    expect(anonymiseProblem({ ...left, stays: [stay("2025-12-09")] }, NOW, "administrator")).toBeNull();
    // The LAST stay counts: an old stay does not make a student who left last summer due.
    expect(anonymiseProblem({ ...left, stays: [stay("2024-06-30"), stay("2026-08-31")] }, NOW, "job")).toBe("The last stay ended less than 12 months ago.");
    // Never had a stay, or a stay without a last day: the rule does not apply, an administrator can decide.
    for (const stays of [[], [stay(null)], [stay("2024-06-30"), stay(null)], [stay("2024-06-30", "cancelled")]]) {
      expect(anonymiseProblem({ ...left, stays }, NOW, "job"), JSON.stringify(stays)).toBe("The last day of the last stay is not known. The rule does not apply; an administrator can decide.");
      expect(anonymiseProblem({ ...left, stays }, NOW, "administrator"), JSON.stringify(stays)).toBeNull();
    }
  });
  it("FR-RET-02: the last day of the last stay is the latest end; cancelled stays are not counted", () => {
    expect(lastStayEnd([{ status: "ended", startDate: "2024-09-01", endDate: "2025-06-30" }, { status: "ended", startDate: "2023-09-01", endDate: "2024-06-30" }])).toBe("2025-06-30");
    expect(lastStayEnd([{ status: "ended", startDate: "2024-09-01", endDate: "2025-06-30" }, { status: "cancelled", startDate: "2026-09-01", endDate: "2027-06-30" }])).toBe("2025-06-30");
    expect(lastStayEnd([])).toBeNull();
    expect(lastStayEnd([{ status: "active", startDate: "2026-09-01", endDate: null }])).toBeNull();
  });
  it("SEC-17: the request holds a reason of 10 to 200 characters and nothing else is read from it", () => {
    expect([ANONYMISE_REASON_MIN, ANONYMISE_REASON_MAX, ANONYMISE_PER_HOUR]).toEqual([10, 200, 10]);
    expect(anonymiseInputSchema.parse({ reason: `  ${REASON}  ` })).toEqual({ reason: REASON });
    // A student, a role or a date typed into the request is dropped: they come from the address and the server's records.
    expect(anonymiseInputSchema.parse({ reason: REASON, studentId: "st-current", role: "admin", anonymisedAt: "2020-01-01" })).toEqual({ reason: REASON });
    for (const body of [{}, null, "text", { reason: "" }, { reason: "too short" }, { reason: "          " }, { reason: 12345678901 }, { reason: "x".repeat(201) }]) expect(anonymiseInputSchema.safeParse(body).success, JSON.stringify(body)).toBe(false);
    expect(anonymiseInputSchema.safeParse({ reason: "x".repeat(200) }).success).toBe(true);
  });
  it("SEC-17: a reason that names the person is refused, because the reason is kept after the name is gone", () => {
    const person = { name: "Rasa Kalnaite", email: "rasa.k@example.test", studentNumber: "S-20417" };
    expect(reasonNamesPerson(REASON, person)).toBe(false);
    expect(reasonNamesPerson("Rasa left the dormitory in June.", person)).toBe(true);
    expect(reasonNamesPerson("Asked for by KALNAITE in writing.", person)).toBe(true);
    expect(reasonNamesPerson("Request sent from rasa.k@example.test in June.", person)).toBe(true);
    expect(reasonNamesPerson("Student s-20417 left in June 2025.", person)).toBe(true);
    // A part of a word is not the name, and a name of one or two letters is not looked for.
    expect(reasonNamesPerson("Left because of an erasable mistake.", { name: "Era Li" })).toBe(false);
    expect(reasonNamesPerson(REASON, {})).toBe(false);
  });
  it("SEC-17: the log line of an anonymised student says who decided and why, and holds no name and no address", () => {
    expect(anonymisedDetail("job")).toBe("By the retention rule: the last stay ended more than 12 months ago.");
    expect(anonymisedDetail("administrator", REASON)).toBe(`By an administrator. Reason given: ${REASON}`);
    expect(SECURITY_EVENT_TYPES).toEqual(expect.arrayContaining(["retention-run", "account-anonymised"]));
    expect(SECURITY_EVENT_LABEL["retention-run"]).toBe("Retention rules checked or applied by the daily job");
    expect(SECURITY_EVENT_LABEL["account-anonymised"]).toBe("Student who left anonymised");
  });
  it("SEC-17: only an administrator may anonymise or read the rules", () => {
    expect(canManageRetention(ADMIN)).toBe(true);
    for (const role of ["student", "technician", "warden", "cleaner"] as const) expect(canManageRetention({ id: "x", name: "X", role }), role).toBe(false);
  });
  it("FR-33: the lists the page shows name what is removed and what is kept; reports, stays and money are kept", () => {
    expect(ANONYMISE_KEEPS.join(" ")).toMatch(/fault reports.*stays.*rent charges and key fees/);
    expect(ANONYMISE_REMOVES.join(" ")).toMatch(/name.*e-mail address.*sign-in account/);
    expect(ANONYMISE_REMOVES.join(" ")).not.toMatch(/report|stay|charge|fee/);
  });
});

/* ------------------------------------------------------------------ */
/* FR-RET-02: the daily job                                             */
/* ------------------------------------------------------------------ */

describe("the daily job and the retention rules", () => {
  it("FR-RET-02: in mode \"report\" the job counts what is due, changes no row, and writes one line with the numbers", async () => {
    const db = dormitory();
    const run = await runRetention(NOW, "report");
    expect(run).toEqual({
      mode: "report",
      rules: [
        { id: "security-events", due: 1, removed: 0 },
        { id: "notifications", due: 1, removed: 0 },
        { id: "applications", due: 2, removed: 0 },
        { id: "guest-visits", due: 1, removed: 0 },
        { id: "former-students", due: 1, removed: 0 },
        { id: "report-photos", due: 0, removed: 0 },
        { id: "closed-reports", due: 0, removed: 0 },
      ],
    });
    // The only write is the one line of the log.
    expect(db.changes()).toEqual(["createRow security_events"]);
    const [line] = eventsOf(db, "retention-run");
    expect(line).toMatchObject({ outcome: "ok", targetType: "daily-job", actorId: null, subjectId: null });
    expect(line.detail).toBe("Retention, mode \"report\". Due/removed (this mode removes nothing): log lines 1/0; notifications 1/0; applications 2/0; guest visits 1/0; former students 1/0; report photos 0/0; closed reports 0/0.");
    // Everything is still there, and the student who left still has a name and an account.
    expect(db.rows("security_events")).toHaveLength(4);
    expect(db.rows("notifications")).toHaveLength(3);
    expect(db.rows("room_applications")).toHaveLength(4);
    expect(db.rows("guest_visits")).toHaveLength(3);
    expect(db.row("users", "st-left")).toMatchObject({ name: "Rasa Kalnaite", anonymisedAt: null });
    expect(db.accounts.has("st-left")).toBe(true);
  });
  it("FR-RET-02: a missing, empty or mistyped setting behaves like \"report\": nothing is removed", async () => {
    for (const value of [undefined, "", "yes", "true", "ON!"]) {
      const db = dormitory();
      if (value === undefined) delete process.env.RETENTION_MODE;
      else process.env.RETENTION_MODE = value;
      const run = await runRetention(NOW);
      expect(run.mode, String(value)).toBe("report");
      expect(db.changes(), String(value)).toEqual(["createRow security_events"]);
      expect(run.rules.every((rule) => rule.removed === 0), String(value)).toBe(true);
    }
  });
  it("FR-RET-02: in mode \"off\" the job does not even read: no count, no line, no change", async () => {
    const db = dormitory();
    expect(await runRetention(NOW, "off")).toEqual({ mode: "off", rules: [] });
    expect(db.calls).toEqual([]);
  });
  it("FR-RET-02: in mode \"on\" the job removes exactly the rows that are due and keeps the others", async () => {
    const db = dormitory();
    const run = await runRetention(NOW, "on");
    expect(run.rules).toEqual([
      { id: "security-events", due: 1, removed: 1 },
      { id: "notifications", due: 1, removed: 1 },
      { id: "applications", due: 2, removed: 2 },
      { id: "guest-visits", due: 1, removed: 1 },
      { id: "former-students", due: 1, removed: 1 },
      { id: "report-photos", due: 0, removed: 0 },
      { id: "closed-reports", due: 0, removed: 0 },
    ]);
    expect(db.rows("security_events").map((row) => row.$id)).toEqual(expect.arrayContaining(["e-edge", "e-new"]));
    expect(db.row("security_events", "e-old")).toBeUndefined();
    // "n-left" went with the student who was anonymised, not with the six-month rule.
    expect(db.rows("notifications").map((row) => row.$id)).toEqual(["n-new"]);
    expect(db.rows("room_applications").map((row) => row.$id).sort()).toEqual(["a-decided-new", "a-waiting-new"]);
    expect(db.rows("guest_visits").map((row) => row.$id).sort()).toEqual(["g-edge", "g-left"]);
    const [line] = eventsOf(db, "retention-run");
    expect(line.detail).toBe("Retention, mode \"on\". Due/removed: log lines 1/1; notifications 1/1; applications 2/2; guest visits 1/1; former students 1/1; report photos 0/0; closed reports 0/0.");
    expect(eventsOf(db, "retention-run")).toHaveLength(1);
  });
  it("SEC-17: in mode \"on\" the student whose last stay ended more than twelve months ago is anonymised, and nobody else", async () => {
    const db = dormitory();
    await runRetention(NOW, "on");
    expect(db.row("users", "st-left")).toEqual({
      ...profile("st-left", "x"), name: "Former resident", email: "former-resident.st-left@anonymised.invalid", phoneEnc: null, emergencyEnc: null, studentNumber: null, university: null,
      // Changed on purpose on 2026-12-11 (docs/partly-plan.md, items 4 and 7): the ticks for visits, the home address and the further emergency contacts.
      bestVisitTime: null, visitSlots: null, homeAddressEnc: null, emergencyMoreEnc: null, dormitory: null, roomNumber: null, suspendedReason: null, anonymisedAt: NOW.toISOString(), anonymisedById: "retention-job",
    });
    // The stored copies of the name, the guest the student registered, and the sign-in account.
    expect(db.row("fault_reports", "r-1")).toMatchObject({ studentName: "Former resident" });
    expect(db.row("status_log", "h-1")).toMatchObject({ actorName: "Former resident" });
    expect(db.row("guest_visits", "g-left")).toMatchObject({ guestName: "Guest" });
    expect(db.accounts.has("st-left")).toBe(false);
    expect(db.calls.filter((call) => call === "users.delete")).toHaveLength(1);
    // A student with a room, one who left three months ago and one who owes rent are not touched.
    for (const id of ["st-current", "st-recent", "st-owes"]) {
      expect(db.row("users", id), id).toMatchObject({ anonymisedAt: null, email: `${id}@example.test`, phoneEnc: "encrypted-phone" });
      expect(db.accounts.has(id), id).toBe(true);
    }
    expect(db.row("users", "st-current")).toMatchObject({ name: "Jonas Jonaitis" });
    expect(db.row("fault_reports", "r-2")).toMatchObject({ studentName: "Jonas Jonaitis" });
    expect(db.row("status_log", "h-2")).toMatchObject({ actorName: "Office Person" });
    // The log line names the student by ID only.
    const [line] = eventsOf(db, "account-anonymised");
    expect(line).toMatchObject({ outcome: "ok", subjectId: "st-left", targetType: "account", targetId: "st-left", actorId: null, detail: "By the retention rule: the last stay ended more than 12 months ago." });
    expect(JSON.stringify(eventsOf(db, "account-anonymised"))).not.toMatch(/Rasa|Kalnaite|example\.test/);
  });
  it("FR-33: after anonymising, the fault reports, their history, the stays, the rent charges and the key fees are all still there", async () => {
    const db = dormitory();
    await runRetention(NOW, "on");
    expect(db.rows("fault_reports")).toHaveLength(2);
    expect(db.row("fault_reports", "r-1")).toMatchObject({ studentId: "st-left", title: "Lamp", description: "The lamp above the desk does not work.", status: "closed" });
    expect(db.rows("status_log")).toHaveLength(2);
    expect(db.row("status_log", "h-1")).toMatchObject({ reportId: "r-1", actorId: "st-left", note: "Reported" });
    expect(db.rows("allocations")).toHaveLength(5);
    expect(db.row("allocations", "al-1")).toEqual({ $id: "al-1", residentId: "st-left", startDate: "2024-09-01", endDate: "2025-06-30", status: "ended" });
    expect(db.rows("rent_charges")).toHaveLength(3);
    expect(db.row("rent_charges", "rc-1")).toMatchObject({ residentId: "st-left", amountCents: 14000, paidAt: "2025-06-05T10:00:00.000Z" });
    expect(db.rows("key_fees")).toHaveLength(1);
    // Nothing but the name was written into a report, a history line or a visit; money rows and stays were only read.
    const changed = db.changes().filter((call) => /fault_reports|status_log|allocations|rent_charges|key_fees/.test(call));
    expect(changed.sort()).toEqual(["updateRow fault_reports", "updateRow status_log"]);
  });
  it("FR-RET-02: one run removes at most 200 rows of a rule; the rest waits for the next night", async () => {
    const many = Array.from({ length: 230 }, (_, index) => ({ $id: `n-${String(index).padStart(3, "0")}`, userId: "st-current", title: "Old", createdAt: "2026-01-01T08:00:00.000Z" }));
    const db = dormitory((tables) => { tables.notifications = many; });
    const first = await runRetention(NOW, "on");
    expect(first.rules.find((rule) => rule.id === "notifications")).toEqual({ id: "notifications", due: 230, removed: 200 });
    expect(db.rows("notifications")).toHaveLength(30);
    const second = await runRetention(NOW, "on");
    expect(second.rules.find((rule) => rule.id === "notifications")).toEqual({ id: "notifications", due: 30, removed: 30 });
    expect(db.rows("notifications")).toHaveLength(0);
  });
  it("FR-RET-02: one run anonymises at most 10 students", async () => {
    const db = dormitory((tables) => {
      for (let index = 0; index < 12; index++) {
        tables.users.push(profile(`st-x${index}`, `Made-up Student ${index}`));
        tables.allocations.push({ $id: `al-x${index}`, residentId: `st-x${index}`, startDate: "2023-09-01", endDate: "2024-06-30", status: "ended" });
      }
    });
    const run = await runRetention(NOW, "on");
    expect(run.rules.find((rule) => rule.id === "former-students")).toEqual({ id: "former-students", due: 13, removed: 10 });
    expect(db.rows("users").filter((row) => row.anonymisedAt)).toHaveLength(10);
  });
  it("FR-RET-02: running it twice removes nothing more; each run writes its own line, also when every number is zero", async () => {
    const db = dormitory();
    await runRetention(NOW, "on");
    const before = db.calls.length;
    const again = await runRetention(NOW, "on");
    expect(again.rules.every((rule) => rule.due === 0 && rule.removed === 0)).toBe(true);
    expect(db.calls.slice(before).filter((call) => !call.startsWith("listRows") && !call.startsWith("getRow"))).toEqual(["createRow security_events"]);
    expect(eventsOf(db, "retention-run")).toHaveLength(2);
    expect(eventsOf(db, "retention-run")[1].detail).toBe("Retention, mode \"on\". Due/removed: log lines 0/0; notifications 0/0; applications 0/0; guest visits 0/0; former students 0/0; report photos 0/0; closed reports 0/0.");
  });
  it("FR-RET-02: a database without the two new columns is left alone: no student is counted or anonymised", async () => {
    const db = dormitory((tables) => {
      for (const row of tables.users) {
        delete row.anonymisedAt;
        delete row.anonymisedById;
      }
    });
    const run = await runRetention(NOW, "on");
    expect(run.rules.find((rule) => rule.id === "former-students")).toEqual({ id: "former-students", due: 0, removed: 0 });
    expect(db.row("users", "st-left")).toMatchObject({ name: "Rasa Kalnaite" });
    expect(db.accounts.has("st-left")).toBe(true);
    expect(db.calls).not.toContain("users.delete");
  });
  it("FR-RET-02: a rule that fails does not stop the others, and the line says so", async () => {
    const db = dormitory();
    vi.spyOn(console, "error").mockImplementation(() => {});
    const list = db.services.tablesDB.listRows;
    db.services.tablesDB.listRows = async (params) => {
      if (params.tableId === "notifications" && params.queries?.some((query) => query.includes("lessThan"))) throw new Error("made-up failure");
      return list(params);
    };
    const run = await runRetention(NOW, "report");
    expect(run.rules[1]).toEqual({ id: "notifications", due: 0, removed: 0, failed: true });
    expect(run.rules[2]).toEqual({ id: "applications", due: 2, removed: 0 });
    const [line] = eventsOf(db, "retention-run");
    expect(line.outcome).toBe("failed");
    expect(line.detail).toContain("notifications 0/0 (with an error)");
  });
  it("FR-RET-02: the line of a run holds the mode and two numbers for each rule, and fits the log", () => {
    const run: RetentionRun = { mode: "on", rules: RETENTION_RULE_IDS.map((id) => ({ id, due: 99999, removed: 200 })) };
    const detail = retentionRunDetail(run);
    expect(detail).toBe("Retention, mode \"on\". Due/removed: log lines 99999/200; notifications 99999/200; applications 99999/200; guest visits 99999/200; former students 99999/200; report photos 99999/200; closed reports 99999/200.");
    expect(retentionRunDetail({ ...run, mode: "report" }).length).toBeLessThanOrEqual(300);
    expect(retentionRunDetail({ mode: "report", rules: [{ id: "notifications", due: 3, removed: 0, failed: true }] })).toBe("Retention, mode \"report\". Due/removed (this mode removes nothing): notifications 3/0 (with an error).");
  });
  it("FR-RET-02: the daily job runs the rules after its own work, keeps what it reports, and is not failed by them", () => {
    const jobs = read("lib/server/jobs.ts");
    expect(jobs).toContain("export type DailyResult = { limitLocksRemoved: number; allocationLocksRemoved: number; reportsClosed: number; visitCodesRemoved: number; faultPhotosRemoved: number; freePhotosRemoved: number };");
    expect(jobs).toContain("await runRetention(now).catch(");
    expect(jobs.indexOf("await runRetention(now)")).toBeGreaterThan(jobs.indexOf("type: \"job-run\""));
    expect(jobs.indexOf("await runRetention(now)")).toBeLessThan(jobs.lastIndexOf("return result;"));
    // The job itself still deletes only locks and expired codes: the retention rules are in their own file.
    expect(codeOf("lib/server/jobs.ts")).not.toMatch(/users\.delete|TABLES\.(users|notifications|securityEvents|guestVisits|roomApplications)/);
  });
  // Changed on purpose on 2026-12-11 (docs/partly-plan.md, item 2; FR-34; D132): two more rules, about the photos of closed reports and closed reports.
  it("FR-RET-02: in the server file nothing is removed outside mode \"on\", and every kind of row that is ever deleted is named here", () => {
    const server = codeOf("lib/server/retention.ts");
    expect(server).toContain("if (mode === \"off\") return run;");
    expect(server).toContain("if (mode === \"on\") {");
    // Every way of removing comes after this line: outside mode "on", or with nothing due, a rule only reports its number.
    const apply = server.slice(server.indexOf("async function applyRule"), server.indexOf("export async function runRetention"));
    expect(apply).toContain("if (mode !== \"on\" || due === 0) return { id: rule.id, due, removed: 0 };");
    for (const way of ["removePhotosDue(rule, now, RETENTION_MAX_REPORTS_PER_RUN)", "removeReportsDue(rule, now, RETENTION_MAX_REPORTS_PER_RUN)", "removeDue(rule, now, RETENTION_MAX_ROWS_PER_RULE)"]) {
      expect(apply.indexOf(way), way).toBeGreaterThan(apply.indexOf("if (mode !== \"on\" || due === 0) return"));
    }
    // Rows of a rule (after one more check against the rule), the notifications of an anonymised student, and since FR-34 a closed report ("reports") with its history, messages and followers ("table").
    expect([...server.matchAll(/deleteRow\(\{ \.\.\.(\w+)/g)].map((match) => match[1]).sort()).toEqual(["notifications", "reports", "table", "target"]);
    expect(server).toContain("if (!isDue(rule, row, now)) continue;");
    expect(server.match(/users\.delete\(/g)).toHaveLength(1);
    // Six writes into existing rows: three copies of a name and the profile; and since FR-34 the mark that the photos of a report are gone, and the pointer of a cleaning round to a removed report.
    expect([...server.matchAll(/updateRow\(\{ \.\.\.(\w+)/g)].map((match) => match[1]).sort()).toEqual(["cleaningRounds", "guestVisits", "history", "profiles", "reports", "reports"]);
    expect(server).toContain("data: photosRemovedFields(now)");
    expect(server).toContain("data: { reportId: null }");
    expect(server).toContain("data: { studentName: FORMER_RESIDENT_NAME }");
    expect(server).toContain("data: { actorName: FORMER_RESIDENT_NAME }");
    expect(server).toContain("data: { guestName: FORMER_GUEST_NAME }");
    expect(server).toContain("data: anonymisedFields(id, now, byId)");
  });
});

/* ------------------------------------------------------------------ */
/* The administrator's button                                           */
/* ------------------------------------------------------------------ */

describe("the administrator's button \"Anonymise\"", () => {
  it("SEC-17: an administrator anonymises a student who has left, in every mode of the switch, and the log names who did it and why", async () => {
    for (const mode of [undefined, "report", "off", "on"]) {
      const db = dormitory();
      if (mode === undefined) delete process.env.RETENTION_MODE;
      else process.env.RETENTION_MODE = mode;
      const answer = await anonymiseByAdministrator(ADMIN, "st-left", { reason: REASON });
      expect(answer.state, String(mode)).toBe("done");
      expect(db.row("users", "st-left"), String(mode)).toMatchObject({ name: "Former resident", email: "former-resident.st-left@anonymised.invalid", phoneEnc: null, studentNumber: null, anonymisedById: "ad-1" });
      expect(db.accounts.has("st-left"), String(mode)).toBe(false);
      expect(db.rows("notifications").map((row) => row.$id), String(mode)).not.toContain("n-left");
      const [line] = eventsOf(db, "account-anonymised");
      expect(line, String(mode)).toMatchObject({ outcome: "ok", actorId: "ad-1", actorRole: "admin", subjectId: "st-left", detail: `By an administrator. Reason given: ${REASON}` });
      expect(JSON.stringify(line)).not.toMatch(/Rasa|Kalnaite|example\.test/);
      // Nothing of the rules ran: no other row was removed.
      expect(db.row("security_events", "e-old")).toBeDefined();
      expect(db.row("notifications", "n-old")).toBeDefined();
    }
  });
  it("SEC-17: anybody but an administrator is refused before anything is read", async () => {
    for (const role of ["student", "technician", "warden", "cleaner"] as const) {
      const db = dormitory();
      const actor: Actor = { id: "st-current", name: "Somebody", role };
      await expect(anonymiseByAdministrator(actor, "st-left", { reason: REASON }), role).rejects.toMatchObject({ status: 403 });
      await expect(anonymiseState(actor, "st-left"), role).rejects.toMatchObject({ status: 403 });
      await expect(retentionOverviewFor(actor, NOW), role).rejects.toMatchObject({ status: 403 });
      expect(db.calls, role).toEqual([]);
    }
  });
  it("SEC-17: without a reason, or with a reason that names the student, nothing is changed", async () => {
    const db = dormitory();
    for (const body of [{}, { reason: "short" }, null]) await expect(anonymiseByAdministrator(ADMIN, "st-left", body)).rejects.toMatchObject({ status: 400 });
    await expect(anonymiseByAdministrator(ADMIN, "st-left", { reason: "Rasa left the dormitory in June 2025." })).rejects.toMatchObject({ status: 400, message: expect.stringContaining("Do not write the student's name") });
    await expect(anonymiseByAdministrator(ADMIN, "st-left", { reason: "Asked from st-left@example.test in June." })).rejects.toMatchObject({ status: 400 });
    expect(db.changes()).toEqual([]);
    expect(db.row("users", "st-left")).toMatchObject({ name: "Rasa Kalnaite" });
  });
  it("SEC-17: a student with a room, a student who owes money, a member of staff and an unknown ID are refused, and nothing is changed", async () => {
    const db = dormitory();
    await expect(anonymiseByAdministrator(ADMIN, "st-current", { reason: REASON })).rejects.toMatchObject({ status: 409, message: "This student has a room, or is about to move in. End the stay first." });
    await expect(anonymiseByAdministrator(ADMIN, "st-owes", { reason: REASON })).rejects.toMatchObject({ status: 409, message: expect.stringContaining("1 rent charge") });
    // A profile that is not a student's, a row that does not exist, and a value that is not an ID are all "not found".
    for (const id of ["ad-1", "nobody", "../users", "x".repeat(40)]) await expect(anonymiseByAdministrator(ADMIN, id, { reason: REASON }), id).rejects.toMatchObject({ status: 404, message: "Student not found." });
    expect(db.changes()).toEqual([]);
    expect(db.accounts.size).toBe(5);
  });
  it("SEC-17: a student who left three months ago can be anonymised by an administrator, though the rule would still wait", async () => {
    const db = dormitory();
    expect(await anonymiseState(ADMIN, "st-recent", NOW)).toEqual({ state: "possible" });
    await anonymiseByAdministrator(ADMIN, "st-recent", { reason: REASON });
    expect(db.row("users", "st-recent")).toMatchObject({ name: "Former resident", anonymisedById: "ad-1" });
  });
  it("SEC-17: a student is anonymised once; the page is told \"done\" with the day", async () => {
    const db = dormitory();
    expect(await anonymiseState(ADMIN, "st-left", NOW)).toEqual({ state: "possible" });
    expect(await anonymiseState(ADMIN, "st-current", NOW)).toEqual({ state: "blocked", problem: "This student has a room, or is about to move in. End the stay first." });
    expect(db.changes()).toEqual([]);
    await anonymiseByAdministrator(ADMIN, "st-left", { reason: REASON });
    const state = await anonymiseState(ADMIN, "st-left", NOW);
    expect(state.state).toBe("done");
    expect(state).toEqual({ state: "done", at: db.row("users", "st-left")?.anonymisedAt });
    await expect(anonymiseByAdministrator(ADMIN, "st-left", { reason: REASON })).rejects.toMatchObject({ status: 409, message: "This student is already anonymised." });
    expect(eventsOf(db, "account-anonymised")).toHaveLength(1);
  });
  it("SEC-17: a run that stopped before the last step can be repeated: the profile is marked only at the end", async () => {
    const db = dormitory();
    vi.spyOn(console, "error").mockImplementation(() => {});
    const update = db.services.tablesDB.updateRow;
    let fail = true;
    db.services.tablesDB.updateRow = async (params) => {
      if (fail && params.tableId === "users") throw new Error("made-up failure");
      return update(params);
    };
    await expect(anonymiseByAdministrator(ADMIN, "st-left", { reason: REASON })).rejects.toThrow("made-up failure");
    // The copies and the account are gone, the profile is not marked, and no line claims that it was done.
    expect(db.row("users", "st-left")).toMatchObject({ name: "Rasa Kalnaite", anonymisedAt: null });
    expect(db.accounts.has("st-left")).toBe(false);
    expect(await anonymiseState(ADMIN, "st-left", NOW)).toEqual({ state: "possible" });
    fail = false;
    await anonymiseByAdministrator(ADMIN, "st-left", { reason: REASON });
    expect(db.row("users", "st-left")).toMatchObject({ name: "Former resident", anonymisedById: "ad-1" });
    expect(eventsOf(db, "account-anonymised")).toHaveLength(1);
  });
  it("SEC-17: in a database without the two new columns the button is refused before anything is changed", async () => {
    const db = dormitory((tables) => {
      for (const row of tables.users) {
        delete row.anonymisedAt;
        delete row.anonymisedById;
      }
    });
    expect(await anonymiseState(ADMIN, "st-left", NOW)).toMatchObject({ state: "blocked", problem: expect.stringContaining("the two new columns") });
    await expect(anonymiseByAdministrator(ADMIN, "st-left", { reason: REASON })).rejects.toMatchObject({ status: 409 });
    expect(db.changes()).toEqual([]);
    expect(db.accounts.has("st-left")).toBe(true);
  });
  it("SEC-17: one administrator can anonymise at most ten students in an hour; the eleventh is refused and logged", async () => {
    const db = dormitory((tables) => {
      const lately = new Date(Date.now() - 5 * 60 * 1000).toISOString();
      for (let index = 0; index < 10; index++) tables.security_events.push({ $id: `e-a${index}`, type: "account-anonymised", outcome: "ok", actorId: "ad-1", createdAt: lately });
    });
    await expect(anonymiseByAdministrator(ADMIN, "st-left", { reason: REASON })).rejects.toMatchObject({ status: 429 });
    expect(db.changes()).toEqual(["createRow security_events"]);
    expect(eventsOf(db, "rate-limited")).toHaveLength(1);
    expect(db.row("users", "st-left")).toMatchObject({ name: "Rasa Kalnaite" });
  });
  it("SEC-17: the route lets only an administrator in, reads the student from the address, and the page asks before it sends", () => {
    const route = read("app/api/students/[id]/anonymise/route.ts");
    expect(route.match(/const guard = await requireCaller\(request, \["admin"\]\);/g)).toHaveLength(2);
    expect(route).toContain("return ok(await anonymiseByAdministrator(guard.caller, (await params).id, await readJson(request), request));");
    expect(route).toContain("return ok(await anonymiseState(guard.caller, (await params).id));");
    expect(route).not.toMatch(/export async function (PUT|PATCH|DELETE)/);
    const page = read("app/admin/students/[id]/screen.tsx");
    expect(page).toContain("<ConfirmAsk\n                  id=\"anonymise-confirm\"");
    expect(page).toContain("question={t(\"retention.anonymise.confirm\", { name: student.name })}");
    expect(page).toContain("disabled={anonReason.trim().length < ANONYMISE_REASON_MIN}");
    expect(page).toContain("onYes={anonymise}");
    // One place sends the request, and only from the answer "Yes".
    expect(page.match(/method: "POST", body: \{ reason: anonReason\.trim\(\) \}/g)).toHaveLength(1);
    // An anonymised student is shown without any action.
    const former = page.slice(page.indexOf("if (anon?.state === \"done\") {"), page.indexOf("const { student, stay, visit } = data;"));
    expect(former.length).toBeGreaterThan(500);
    expect(former).toContain("{t(\"retention.former.name\")}");
    expect(former).not.toMatch(/<button|<form|<input|<textarea/);
  });
});

/* ------------------------------------------------------------------ */
/* FR-RET-03: what the administrator sees                               */
/* ------------------------------------------------------------------ */

describe("the page \"Data retention\"", () => {
  it("FR-RET-03: the page gets every rule with its periods, the mode, the caps and how many rows are due", () => {
    const view = retentionOverview("report", new Map([["security-events", 4], ["former-students", 2]]));
    expect(view.mode).toBe("report");
    expect(view.confirmed).toBe(false);
    // Changed on purpose on 2026-12-11 (docs/partly-plan.md, item 2; FR-34; D132): two more rules, about the photos of closed reports and closed reports.
    expect(view.caps).toEqual({ rowsPerRule: 200, studentsPerRun: 10, reportsPerRun: 25 });
    expect(view.rules.map((rule) => [rule.id, rule.action, rule.due])).toEqual([
      ["security-events", "delete", 4], ["notifications", "delete", 0], ["applications", "delete", 0], ["guest-visits", "delete", 0], ["former-students", "anonymise", 2],
      ["report-photos", "remove-photos", 0], ["closed-reports", "delete-report", 0],
    ]);
    expect(view.rules[2].periods).toEqual([{ months: 6, countsFrom: "the decision (accepted or rejected)" }, { months: 12, countsFrom: "the day it was sent, when it was never decided" }]);
    // Not counted is shown as such, never as zero.
    expect(retentionOverview("off", null).rules.every((rule) => rule.due === null)).toBe(true);
  });
  it("FR-RET-03: an administrator reads the numbers that are due now, and reading changes nothing", async () => {
    const db = dormitory();
    process.env.RETENTION_MODE = "on";
    const view = await retentionOverviewFor(ADMIN, NOW);
    expect(view.mode).toBe("on");
    expect(view.rules.map((rule) => rule.due)).toEqual([1, 1, 2, 1, 1, 0, 0]);
    expect(db.changes()).toEqual([]);
    // No row, no name and no ID leaves the server: only the rules and numbers.
    expect(JSON.stringify(view)).not.toMatch(/st-left|Rasa|example\.test|Made-up/);
    expect(Object.keys(view).sort()).toEqual(["caps", "confirmed", "mode", "rules"]);
    expect(Object.keys(view.rules[0]).sort()).toEqual(["action", "due", "id", "periods", "what"]);
  });
  it("FR-RET-03: a number that could not be read is shown as \"not counted\", and the other numbers are still given", async () => {
    const db = dormitory();
    vi.spyOn(console, "error").mockImplementation(() => {});
    const list = db.services.tablesDB.listRows;
    db.services.tablesDB.listRows = async (params) => {
      if (params.tableId === "guest_visits") throw new Error("made-up failure");
      return list(params);
    };
    const view = await retentionOverviewFor(ADMIN, NOW);
    expect(view.mode).toBe("report");
    expect(view.rules.map((rule) => rule.due)).toEqual([1, 1, 2, null, 1, 0, 0]);
  });
  it("FR-RET-03: the route is for administrators and only reads; the page checks the role on the server and has nothing to press", () => {
    const route = read("app/api/retention/route.ts");
    expect(route).toContain("const guard = await requireCaller(request, [\"admin\"]);");
    expect(route).toContain("return ok(await retentionOverviewFor(guard.caller));");
    expect(route).not.toMatch(/export async function (POST|PUT|PATCH|DELETE)/);
    const page = read("app/admin/retention/page.tsx");
    expect(page.startsWith("\"use client\"")).toBe(false);
    expect(page).toContain("await requirePage(\"/admin/retention\")");
    const screen = read("app/admin/retention/screen.tsx");
    expect(screen).toContain("api<RetentionOverview>(\"/api/retention\")");
    expect(screen).not.toMatch(/<button|<form|<input|<select|method:/);
    expect(screen).toContain("<Alert tone=\"info\">{t(\"retention.proposed\")}</Alert>");
  });
  // Changed on purpose on 2026-12-09 (D118): the owner chose the periods ("Use your proposal"), so the page no longer
  // calls them a proposal. It still says that the dormitory has not confirmed them.
  it("FR-RET-03: the page says who chose the periods and that the dormitory has not confirmed them, in English and in the Lithuanian draft", () => {
    expect(en["retention.proposed"]).toBe("The owner of the system chose these periods on 9 December 2026. The dormitory has not confirmed them.");
    expect(lt["retention.proposed"]).toContain("Bendrabutis jų nepatvirtino");
    expect(en["retention.mode.report"]).toContain("removes nothing");
    expect(en["retention.mode.on"]).toContain("{rows}");
    expect(en["retention.mode.on"]).toContain("{students}");
  });
  it("FR-RET-03: every rule, action and mode has its words in both languages, and the page uses every text of this module", () => {
    const keys = Object.keys(en).filter((key) => key.startsWith("retention."));
    expect(keys.length).toBeGreaterThan(40);
    for (const id of RETENTION_RULE_IDS) expect(keys, id).toContain(`retention.rule.${id}`);
    for (const mode of RETENTION_MODES) expect(keys, mode).toContain(`retention.mode.${mode}`);
    for (const action of ["delete", "anonymise"]) expect(keys, action).toContain(`retention.action.${action}`);
    const pages = read("app/admin/retention/screen.tsx") + read("app/admin/students/[id]/screen.tsx");
    for (const key of keys) {
      expect((lt as Record<string, string>)[key]?.trim().length, key).toBeGreaterThan(0);
      // Some keys are built from a rule, an action or a mode.
      const used = pages.includes(`"${key}"`) || /^retention\.(rule|action|mode)\./.test(key);
      expect(used, key).toBe(true);
    }
    for (const text of keys.map((key) => (en as Record<string, string>)[key])) expect(text).not.toMatch(/SAMPLE/i);
  });
  it("FR-RET-03: the database additions are two columns of the table of profiles, written into the set-up script only", () => {
    const setup = read("scripts/appwrite-setup.mjs");
    const users = setup.slice(setup.indexOf("id: \"users\""), setup.indexOf("indexes:", setup.indexOf("id: \"users\"")));
    expect(users).toContain("date(\"anonymisedAt\"),");
    expect(users).toContain("text(\"anonymisedById\", 36),");
    // Each column is named once: no other table got one, and no index was added for them.
    expect(setup.match(/anonymisedAt/g)).toHaveLength(1);
    expect(setup.match(/anonymisedById/g)).toHaveLength(1);
  });
});

/* ------------------------------------------------------------------ */
/* FR-34: old photos and old closed reports                             */
/* ------------------------------------------------------------------ */

/**
 * The "partly" rows of 11 December 2026 (docs/partly-plan.md, item 2;
 * decision D132). The owner chose: photos 12 months, closed reports 36
 * months, both counted from the moment the report was closed. On the night
 * of the run, 12 months before is 9 December 2025 and 36 months before is
 * 9 December 2023, both at 03:00 UTC.
 *   r-photo-old    closed in December 2025, two photos          -> photos due
 *   r-photo-edge   closed exactly 12 months ago, one photo      -> kept
 *   r-only-repair  closed in June 2025, only a repair photo     -> photos due
 *   r-open-photo   not closed, one photo                        -> never
 *   r-ancient      closed in December 2023, one photo, has
 *                  history, a message, a follower and a round   -> photos due, and the report is due
 *   r-ancient-edge closed exactly 36 months ago                 -> kept
 *   r-1            closed, without a stored time of closing     -> kept
 */
const report = (id: string, extra: Record<string, unknown>): Stored => ({ $id: id, studentId: "st-current", studentName: "Jonas Jonaitis", title: "Made-up fault", description: "A made-up fault.", status: "closed", closedAt: null, photoFileId: null, completionPhotoId: null, photosRemovedAt: null, ...extra });
const FILES = ["f-1", "f-2", "f-3", "f-4", "f-5", "f-6"];
const oldReports = () => dormitory((tables) => {
  tables.fault_reports.push(
    report("r-photo-old", { closedAt: "2025-12-08T10:00:00.000Z", photoFileId: "f-1", completionPhotoId: "f-2" }),
    report("r-photo-edge", { closedAt: "2025-12-09T03:00:00.000Z", photoFileId: "f-3" }),
    report("r-only-repair", { closedAt: "2025-06-01T10:00:00.000Z", completionPhotoId: "f-4" }),
    report("r-open-photo", { status: "in_progress", photoFileId: "f-5" }),
    report("r-ancient", { closedAt: "2023-12-08T10:00:00.000Z", photoFileId: "f-6" }),
    report("r-ancient-edge", { closedAt: "2023-12-09T03:00:00.000Z" }),
  );
  tables.status_log.push({ $id: "h-a1", reportId: "r-ancient", actorId: "st-current", actorName: "Jonas Jonaitis", note: "Reported" }, { $id: "h-a2", reportId: "r-ancient", actorId: "ad-1", actorName: "Office Person", note: "Closed" });
  tables.report_messages = [{ $id: "m-a1", reportId: "r-ancient", authorId: "st-current", text: "A made-up message." }, { $id: "m-keep", reportId: "r-photo-old", authorId: "st-current", text: "Another made-up message." }];
  tables.report_followers = [{ $id: "fo-a1", reportId: "r-ancient", followerId: "st-recent" }];
  tables.cleaning_rounds = [{ $id: "cr-1", reportId: "r-ancient", outcome: "could-not-clean" }, { $id: "cr-2", reportId: "r-photo-old", outcome: "could-not-clean" }];
}, FILES);

describe("old photos and old closed reports", () => {
  it("FR-34: the owner's periods: photos go 12 months after a report was closed, the closed report 36 months after; both rules name the table of reports", () => {
    expect([RETENTION_MONTHS.reportPhotos, RETENTION_MONTHS.closedReports]).toEqual([12, 36]);
    const photos = ruleOf("report-photos"), closed = ruleOf("closed-reports");
    expect([photos.table, photos.action, closed.table, closed.action]).toEqual(["fault_reports", "remove-photos", "fault_reports", "delete-report"]);
    expect(photos.periods).toEqual([{ months: 12, countsFrom: "the moment the report was closed" }]);
    expect(closed.periods).toEqual([{ months: 36, countsFrom: "the moment the report was closed" }]);
    expect([RETENTION_MAX_REPORTS_PER_RUN, [...REPORT_PART_TABLES]]).toEqual([25, ["status_log", "report_messages", "report_followers"]]);
    expect(read("lib/settings.ts")).toContain("Chosen by the owner of the system on 11 December 2026");
  });
  it("FR-34: photos are due only on a closed report that still has one, and only when the whole period is over", () => {
    const photos = ruleOf("report-photos");
    const closed = { status: "closed", closedAt: "2025-12-09T02:59:59.999Z", photoFileId: "f-1", completionPhotoId: null };
    expect(isDue(photos, closed, NOW)).toBe(true);
    expect(isDue(photos, { ...closed, closedAt: "2025-12-09T03:00:00.000Z" }, NOW)).toBe(false);
    expect(isDue(photos, { ...closed, photoFileId: null, completionPhotoId: "f-2" }, NOW)).toBe(true);
    // No photo left, not closed, opened again (no time of closing), or closed before that time was stored: nothing is due.
    expect(isDue(photos, { ...closed, photoFileId: null }, NOW)).toBe(false);
    expect(isDue(photos, { ...closed, status: "resolved" }, NOW)).toBe(false);
    expect(isDue(photos, { ...closed, closedAt: null }, NOW)).toBe(false);
    expect(isDue(photos, { status: "closed", photoFileId: "f-1" }, NOW)).toBe(false);
  });
  it("FR-34: a closed report is due 36 months after it was closed; a report that is not closed, or has no stored time of closing, never", () => {
    const closed = ruleOf("closed-reports");
    expect(isDue(closed, { status: "closed", closedAt: "2023-12-09T02:59:59.999Z" }, NOW)).toBe(true);
    expect(isDue(closed, { status: "closed", closedAt: "2023-12-09T03:00:00.000Z" }, NOW)).toBe(false);
    expect(isDue(closed, { status: "closed", closedAt: "2025-01-01T10:00:00.000Z" }, NOW)).toBe(false);
    for (const status of ["submitted", "assigned", "in_progress", "resolved"]) expect(isDue(closed, { status, closedAt: "2020-01-01T10:00:00.000Z" }, NOW), status).toBe(false);
    expect(isDue(closed, { status: "closed", closedAt: null }, NOW)).toBe(false);
    expect(isDue(closed, { status: "closed" }, NOW)).toBe(false);
  });
  it("FR-34: the questions to the database find every due row, and no report twice", () => {
    const db = oldReports();
    for (const id of ["report-photos", "closed-reports"] as const) {
      const rule = ruleOf(id);
      const rows = db.rows("fault_reports");
      const asked = rule.selections(NOW);
      const found = rows.filter((row) => asked.some((selection) => matchesSelection(selection, row)));
      expect(found.map((row) => row.$id).sort(), id).toEqual(rows.filter((row) => isDue(rule, row, NOW)).map((row) => row.$id).sort());
      for (const row of rows) expect(asked.filter((selection) => matchesSelection(selection, row)).length, `${id} ${row.$id}`).toBeLessThanOrEqual(1);
    }
    expect(matchesSelection({ column: "closedAt", before: "2025-12-09T03:00:00.000Z", whereFilled: "photoFileId" }, { closedAt: "2025-01-01T00:00:00.000Z", photoFileId: null })).toBe(false);
  });
  it("FR-34: in mode \"report\" both rules only count: no photo, no report and no row is touched", async () => {
    const db = oldReports();
    const run = await runRetention(NOW, "report");
    expect(run.rules.slice(-2)).toEqual([{ id: "report-photos", due: 3, removed: 0 }, { id: "closed-reports", due: 1, removed: 0 }]);
    expect(db.changes()).toEqual(["createRow security_events"]);
    expect([...db.files].sort()).toEqual(FILES);
    expect(db.rows("fault_reports")).toHaveLength(8);
    expect(eventsOf(db, "retention-run")[0].detail).toContain("report photos 3/0; closed reports 1/0.");
  });
  it("FR-34: in mode \"on\" the photos of the due reports go and each report says since when; every other photo stays", async () => {
    const db = oldReports();
    const run = await runRetention(NOW, "on");
    expect(run.rules.find((rule) => rule.id === "report-photos")).toEqual({ id: "report-photos", due: 3, removed: 3 });
    for (const id of ["r-photo-old", "r-only-repair"]) expect(db.row("fault_reports", id), id).toMatchObject({ photoFileId: null, completionPhotoId: null, photosRemovedAt: NOW.toISOString(), status: "closed" });
    // Closed exactly twelve months ago, and not closed: both keep their photo and get no mark.
    expect(db.row("fault_reports", "r-photo-edge")).toMatchObject({ photoFileId: "f-3", photosRemovedAt: null });
    expect(db.row("fault_reports", "r-open-photo")).toMatchObject({ photoFileId: "f-5", photosRemovedAt: null });
    expect([...db.files].sort()).toEqual(["f-3", "f-5"]);
    // The report keeps everything else: its text, its sender and its messages.
    expect(db.row("fault_reports", "r-photo-old")).toMatchObject({ title: "Made-up fault", studentId: "st-current", closedAt: "2025-12-08T10:00:00.000Z" });
    expect(db.row("report_messages", "m-keep")).toBeDefined();
    expect(photosRemovedFields(NOW)).toEqual({ photoFileId: null, completionPhotoId: null, photosRemovedAt: "2026-12-09T03:00:00.000Z" });
  });
  it("FR-34: in mode \"on\" a report closed more than 36 months ago goes with its history, messages and followers, and nothing else does", async () => {
    const db = oldReports();
    const run = await runRetention(NOW, "on");
    expect(run.rules.find((rule) => rule.id === "closed-reports")).toEqual({ id: "closed-reports", due: 1, removed: 1 });
    expect(db.row("fault_reports", "r-ancient")).toBeUndefined();
    for (const [tableId, rowId] of [["status_log", "h-a1"], ["status_log", "h-a2"], ["report_messages", "m-a1"], ["report_followers", "fo-a1"]]) expect(db.row(tableId, rowId), rowId).toBeUndefined();
    // The cleaning round that created the report stays; only its pointer to the report is emptied.
    expect(db.row("cleaning_rounds", "cr-1")).toMatchObject({ reportId: null, outcome: "could-not-clean" });
    expect(db.row("cleaning_rounds", "cr-2")).toMatchObject({ reportId: "r-photo-old" });
    // Closed exactly 36 months ago, closed without a stored time, and every younger report: all still there, with their history.
    expect(db.rows("fault_reports").map((row) => row.$id).sort()).toEqual(["r-1", "r-2", "r-ancient-edge", "r-only-repair", "r-open-photo", "r-photo-edge", "r-photo-old"]);
    expect(db.rows("status_log").map((row) => row.$id).sort()).toEqual(["h-1", "h-2"]);
    // The report is the last thing that goes: after its parts.
    const deletes = db.calls.filter((call) => call.startsWith("deleteRow"));
    expect(deletes.at(-1)).toBe("deleteRow fault_reports");
    expect(deletes.filter((call) => call === "deleteRow fault_reports")).toHaveLength(1);
  });
  it("FR-34: a second run finds nothing more, and a report whose parts cannot be removed stays for the next run", async () => {
    oldReports();
    await runRetention(NOW, "on");
    const again = await runRetention(NOW, "on");
    expect(again.rules.slice(-2)).toEqual([{ id: "report-photos", due: 0, removed: 0 }, { id: "closed-reports", due: 0, removed: 0 }]);

    const second = oldReports();
    vi.spyOn(console, "error").mockImplementation(() => {});
    const remove = second.services.tablesDB.deleteRow;
    second.services.tablesDB.deleteRow = async (params) => {
      if (params.tableId === "report_messages") throw new Error("made-up failure");
      return remove(params);
    };
    const run = await runRetention(NOW, "on");
    expect(run.rules.find((rule) => rule.id === "closed-reports")).toEqual({ id: "closed-reports", due: 1, removed: 0 });
    expect(second.row("fault_reports", "r-ancient")).toBeDefined();
    expect(second.row("report_messages", "m-a1")).toBeDefined();
  });
  it("FR-34: the report is written before its files go, so a run that stops in between leaves no report that points at a missing photo", () => {
    const server = codeOf("lib/server/retention.ts");
    const photos = server.slice(server.indexOf("async function removePhotosDue"), server.indexOf("async function removeReportsDue"));
    expect(photos.indexOf("data: photosRemovedFields(now)")).toBeLessThan(photos.indexOf("await removePhotoFile(report.photoFileId);"));
    expect(photos).toContain("if (!done) continue;");
    // Each row is checked once more against the rule before anything happens to it.
    expect(server.slice(server.indexOf("async function dueReports"), server.indexOf("async function removePhotosDue"))).toContain("if (isDue(rule, row, now)) found.set(row.$id, row);");
    // A report sends the mark to the pages, and the pages show it.
    expect(read("lib/server/reports.ts")).toContain("photosRemovedAt: row.photosRemovedAt ?? null,");
    for (const page of ["app/student/screen.tsx", "app/technician/screen.tsx", "app/warden/reports/screen.tsx", "components/QueueReport.tsx"]) expect(read(page), page).toContain("<PhotosRemovedNote at={");
    expect(read("scripts/appwrite-setup.mjs")).toContain("date(\"photosRemovedAt\"),");
  });
  it("FR-34, FR-LO-01: the page lists both rules with their words in English, Lithuanian and Russian", () => {
    const screen = read("app/admin/retention/screen.tsx");
    expect(screen).toContain("\"report-photos\": [\"retention.from.closed\"],");
    expect(screen).toContain("\"closed-reports\": [\"retention.from.closed\"],");
    expect(screen).toContain("{t(\"retention.proposed.reports\")}");
    expect(screen).toContain("t(\"retention.mode.on.reports\", { reports: overview.caps.reportsPerRun })");
    const keys = ["retention.proposed.reports", "retention.mode.on.reports", "retention.rule.report-photos", "retention.rule.closed-reports", "retention.action.remove-photos", "retention.action.delete-report", "retention.from.closed", "report.photosRemoved", "retention.kept.body"] as const;
    for (const key of keys) {
      for (const texts of [lt, ru]) {
        expect(texts[key], key).toBeTruthy();
        expect(placeholdersOf(texts[key]), key).toEqual(placeholdersOf(en[key]));
      }
    }
    expect(en["retention.proposed.reports"]).toContain("11 December 2026");
    expect(en["retention.proposed.reports"]).toContain("The dormitory has not confirmed them.");
    // The text about what is never removed no longer promises that fault reports are kept for ever.
    expect(en["retention.kept.body"]).not.toMatch(/^Fault reports with their history/);
    expect(en["retention.kept.body"]).toContain("Fault reports that are not closed are also kept");
  });
});
