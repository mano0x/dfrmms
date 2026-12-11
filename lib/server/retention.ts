/**
 * Retention on the server: counting what is due, removing it when the
 * switch is on, and anonymising a student who left (Group F of the owner's
 * order of 2026-12-07, item 25). The rules are in lib/retention.ts; this
 * file only reads and writes. Server only.
 *
 * Two ways in, and no other:
 *   1. `runRetention`, called by the daily job. It removes or anonymises
 *      ONLY when the setting RETENTION_MODE is exactly "on". In every other
 *      case it counts ("report", the default) or does nothing ("off").
 *   2. `anonymiseByAdministrator`, behind the button on a student's page:
 *      one student, with a reason, after the question "are you sure".
 *
 * Together with lib/server/jobs.ts this is the only place of the
 * application that deletes rows, and the only place that removes a sign-in
 * account. What it did is written to the security event log, as numbers
 * and without a name.
 *
 * Anonymising, in this order, so that a run that stops half way can simply
 * be repeated:
 *   1. the stored copies of the name (reports, history lines, guests);
 *   2. the student's notifications;
 *   3. the sign-in account;
 *   4. in one transaction: the profile row and the log line.
 * The profile is marked as anonymised in the last step only. Until then the
 * student still counts as "not anonymised" and the same steps can run again.
 */
import { Query } from "node-appwrite";
import { adminServices } from "../appwrite/server";
import { DATABASE_ID, PHOTO_BUCKET_ID, TABLES } from "../appwrite/config";
import type { Actor } from "../access";
import {
  ANONYMISE_PER_HOUR, ANONYMISE_WINDOW_MS, FORMER_GUEST_NAME, FORMER_RESIDENT_NAME, REASON_NAMES_PERSON, REPORT_PART_TABLES, RETENTION_JOB_ID, RETENTION_MAX_REPORTS_PER_RUN,
  RETENTION_MAX_ROWS_PER_RULE, RETENTION_MAX_STUDENTS_PER_RUN, RETENTION_RULES, anonymiseInputSchema, anonymiseProblem, anonymisedDetail, anonymisedFields, canManageRetention,
  formerStudentsBefore, isDue, owesMoney, photosRemovedFields, reasonNamesPerson, retentionMode, retentionOverview, retentionRunDetail,
  type AnonymiseBy, type AnonymiseFacts, type AnonymiseState, type DueSelection, type RetentionMode, type RetentionOverview, type RetentionRule,
  type RetentionRuleId, type RetentionRun, type RuleResult,
} from "../retention";
import { recordEvent } from "./events";
import { HttpError } from "./http";
import { inTransaction } from "./transaction";

type Target = { databaseId: string; tableId: string };
const table = (tableId: string): Target => ({ databaseId: DATABASE_ID, tableId });
const profiles = table(TABLES.users);
const allocations = table(TABLES.allocations);
const rentCharges = table(TABLES.rentCharges);
const keyFees = table(TABLES.keyFees);
const reports = table(TABLES.reports);
const history = table(TABLES.history);
const guestVisits = table(TABLES.guestVisits);
const notifications = table(TABLES.notifications);
const events = table(TABLES.securityEvents);

/* eslint-disable @typescript-eslint/no-explicit-any */
type Row = any;
/* eslint-enable @typescript-eslint/no-explicit-any */

const NOT_FOUND = "Student not found.";
const NOT_READY = "The database is not ready for this: the two new columns of the table \"users\" are missing (scripts/appwrite-setup.mjs).";
const isId = (value: string) => /^[A-Za-z0-9._-]{1,36}$/.test(value);

/** How many past stays one run looks through to find students who left. */
const STAY_PAGES = 10;
/** How many students are looked at side by side. */
const BATCH = 10;

/** The switch, as the server is configured now. */
export const currentRetentionMode = (): RetentionMode => retentionMode(process.env.RETENTION_MODE);

function requireAdmin(actor: Actor) {
  if (!canManageRetention(actor)) throw new HttpError(403, "You do not have permission to do this.");
}

/** Every row of a table that matches the queries, read page by page. */
async function allRows(target: Target, queries: string[] = []): Promise<Row[]> {
  const { tablesDB } = adminServices();
  const found: Row[] = [];
  for (let cursor: string | null = null; ; ) {
    const page: { rows: Row[] } = await tablesDB.listRows({ ...target, queries: [...queries, Query.limit(100), ...(cursor ? [Query.cursorAfter(cursor)] : [])] });
    found.push(...page.rows);
    if (page.rows.length < 100) return found;
    cursor = page.rows[page.rows.length - 1].$id;
  }
}

/* ------------------------------------------------------------------ */
/* Rows that are removed after a period                                */
/* ------------------------------------------------------------------ */

const queriesOf = (selection: DueSelection): string[] => [
  Query.lessThan(selection.column, selection.before),
  ...(selection.whereEmpty ? [Query.isNull(selection.whereEmpty)] : []),
  ...(selection.whereFilled ? [Query.isNotNull(selection.whereFilled)] : []),
];

/** How many rows of a rule are due now. Nothing is changed. */
async function countDue(rule: RetentionRule, now: Date): Promise<number> {
  const { tablesDB } = adminServices();
  let due = 0;
  for (const selection of rule.selections(now)) {
    const { total } = await tablesDB.listRows({ ...table(rule.table), queries: [...queriesOf(selection), Query.limit(1)] });
    due += total;
  }
  return due;
}

/**
 * Remove the rows of a rule that are due, at most `max` of them. Called in
 * mode "on" only. Every row is checked once more against the rule before it
 * goes: nothing is removed on the word of a query alone.
 */
async function removeDue(rule: RetentionRule, now: Date, max: number): Promise<number> {
  const { tablesDB } = adminServices();
  const target = table(rule.table);
  let removed = 0;
  for (const selection of rule.selections(now)) {
    while (removed < max) {
      const { rows }: { rows: Row[] } = await tablesDB.listRows({ ...target, queries: [...queriesOf(selection), Query.limit(Math.min(100, max - removed))] });
      let removedNow = 0;
      for (const row of rows) {
        if (!isDue(rule, row, now)) continue;
        // Another run may have removed it a moment ago; that is fine.
        await tablesDB.deleteRow({ ...target, rowId: row.$id }).then(() => removedNow++).catch(() => {});
      }
      removed += removedNow;
      // Nothing more to find, or nothing could be removed: the same question is not asked again.
      if (rows.length < 100 || !removedNow) break;
    }
  }
  return removed;
}

/* ------------------------------------------------------------------ */
/* Fault reports: old photos, and old closed reports (FR-34)           */
/* ------------------------------------------------------------------ */

const cleaningRounds = table(TABLES.cleaningRounds);

/** Remove one stored photo. A file that is already gone is fine; any other failure is left to the daily job, which removes files that belong to no report. */
async function removePhotoFile(fileId: unknown): Promise<void> {
  if (typeof fileId !== "string" || !fileId) return;
  await adminServices().storage.deleteFile({ bucketId: PHOTO_BUCKET_ID, fileId }).catch(() => {});
}

/** The rows of a rule about reports that are due now, at most `max`, each checked once more against the rule. */
async function dueReports(rule: RetentionRule, now: Date, max: number): Promise<Row[]> {
  const { tablesDB } = adminServices();
  const found = new Map<string, Row>();
  for (const selection of rule.selections(now)) {
    if (found.size >= max) break;
    const { rows }: { rows: Row[] } = await tablesDB.listRows({ ...reports, queries: [...queriesOf(selection), Query.limit(max - found.size)] });
    for (const row of rows) if (isDue(rule, row, now)) found.set(row.$id, row);
  }
  return [...found.values()];
}

/**
 * Remove the photos of closed reports that are due. Called in mode "on"
 * only. The report is written first (it then points at no file and says
 * since when), the files go afterwards: a run that stops in between leaves
 * files that belong to no report, and the daily job removes those.
 */
async function removePhotosDue(rule: RetentionRule, now: Date, max: number): Promise<number> {
  const { tablesDB } = adminServices();
  let removed = 0;
  for (const report of await dueReports(rule, now, max)) {
    const done = await tablesDB.updateRow({ ...reports, rowId: report.$id, data: photosRemovedFields(now) }).then(() => true).catch(() => false);
    if (!done) continue;
    await removePhotoFile(report.photoFileId);
    await removePhotoFile(report.completionPhotoId);
    removed++;
  }
  return removed;
}

/**
 * Remove closed reports that are due, each with what belongs to it. Called
 * in mode "on" only. The order makes a run that stops half way repeatable:
 * the photos, then the history, the messages and the followers, then the
 * mark on a cleaning round that created the report, and the report itself
 * last. A report whose parts could not all be removed stays for the next run.
 */
async function removeReportsDue(rule: RetentionRule, now: Date, max: number): Promise<number> {
  const { tablesDB } = adminServices();
  let removed = 0;
  for (const report of await dueReports(rule, now, max)) {
    try {
      await removePhotoFile(report.photoFileId);
      await removePhotoFile(report.completionPhotoId);
      for (const part of REPORT_PART_TABLES) {
        for (const row of await allRows(table(part), [Query.equal("reportId", report.$id)])) await tablesDB.deleteRow({ ...table(part), rowId: row.$id });
      }
      // A cleaning round that created this report keeps its own row; only the pointer to the report goes.
      for (const round of await allRows(cleaningRounds, [Query.equal("reportId", report.$id)])) await tablesDB.updateRow({ ...cleaningRounds, rowId: round.$id, data: { reportId: null } });
      await tablesDB.deleteRow({ ...reports, rowId: report.$id });
      removed++;
    } catch (err) {
      console.error("A closed report could not be removed by the daily job:", (err as { type?: string })?.type ?? "unknown error");
    }
  }
  return removed;
}

/* ------------------------------------------------------------------ */
/* A student who left                                                  */
/* ------------------------------------------------------------------ */

type Loaded = { row: Row; facts: AnonymiseFacts; ready: boolean };

/** What the rules need to know about one student, read from the server's own records. Null: no such profile. */
async function loadStudent(studentId: string): Promise<Loaded | null> {
  const row = await adminServices().tablesDB.getRow({ ...profiles, rowId: studentId }).catch(() => null);
  if (!row) return null;
  const facts: AnonymiseFacts = { role: row.role, anonymisedAt: row.anonymisedAt ?? null, stays: [], openCharges: 0, openKeyFees: 0 };
  // The row of a database that has the two new columns always carries them, empty or not.
  const ready = "anonymisedAt" in row && "anonymisedById" in row;
  if (row.role !== "student" || facts.anonymisedAt) return { row, facts, ready };
  const [stays, charges, fees] = await Promise.all([
    allRows(allocations, [Query.equal("residentId", studentId)]),
    allRows(rentCharges, [Query.equal("residentId", studentId)]),
    allRows(keyFees, [Query.equal("studentId", studentId)]),
  ]);
  facts.stays = stays.map((stay) => ({ status: stay.status, startDate: stay.startDate, endDate: stay.endDate ?? null }));
  facts.openCharges = charges.filter(owesMoney).length;
  facts.openKeyFees = fees.filter(owesMoney).length;
  return { row, facts, ready };
}

/**
 * Do it. The caller has already decided that it may be done. Every step
 * before the last can be repeated without harm.
 */
async function anonymise(student: Loaded, by: AnonymiseBy, how: { actor?: Actor; reason?: string; request?: Request }, now: Date): Promise<void> {
  const { tablesDB, users } = adminServices();
  const id: string = student.row.$id;

  // 1. The stored copies of the name. Rows that already hold the new words are not found again.
  for (const report of await allRows(reports, [Query.equal("studentId", id), Query.notEqual("studentName", FORMER_RESIDENT_NAME)])) {
    await tablesDB.updateRow({ ...reports, rowId: report.$id, data: { studentName: FORMER_RESIDENT_NAME } });
  }
  for (const line of await allRows(history, [Query.equal("actorId", id), Query.notEqual("actorName", FORMER_RESIDENT_NAME)])) {
    await tablesDB.updateRow({ ...history, rowId: line.$id, data: { actorName: FORMER_RESIDENT_NAME } });
  }
  for (const visit of await allRows(guestVisits, [Query.equal("hostId", id), Query.notEqual("guestName", FORMER_GUEST_NAME)])) {
    await tablesDB.updateRow({ ...guestVisits, rowId: visit.$id, data: { guestName: FORMER_GUEST_NAME } });
  }

  // 2. The notifications sent to the student: nobody can read them any more.
  for (const item of await allRows(notifications, [Query.equal("userId", id)])) {
    await tablesDB.deleteRow({ ...notifications, rowId: item.$id }).catch(() => {});
  }

  // 3. The sign-in account, with its password and its sessions. An account that is already gone is fine.
  await users.delete({ userId: id }).catch((err: unknown) => {
    if ((err as { code?: number })?.code !== 404) throw err;
  });

  // 4. The profile and the log line together: the profile is never marked without the line, nor the line written without the mark.
  const byId = by === "administrator" && how.actor ? how.actor.id : RETENTION_JOB_ID;
  await inTransaction(async (transactionId) => {
    await tablesDB.updateRow({ ...profiles, rowId: id, transactionId, data: anonymisedFields(id, now, byId) });
    await recordEvent({
      type: "account-anonymised", outcome: "ok", actorId: how.actor?.id, actorRole: how.actor?.role, subjectId: id,
      targetType: "account", targetId: id, detail: anonymisedDetail(by, how.reason),
    }, how.request, transactionId);
  });
}

/** Students whose last stay ended long enough ago: the ones the rule calls due. */
async function dueFormerStudents(now: Date): Promise<Loaded[]> {
  const { tablesDB } = adminServices();
  const before = formerStudentsBefore(now);
  const ids = new Set<string>();
  let cursor: string | null = null;
  for (let page = 0; page < STAY_PAGES; page++) {
    const found: { rows: Row[] } = await tablesDB.listRows({ ...allocations, queries: [Query.lessThan("endDate", before), Query.limit(100), ...(cursor ? [Query.cursorAfter(cursor)] : [])] });
    for (const stay of found.rows) if (stay.status !== "cancelled" && typeof stay.residentId === "string") ids.add(stay.residentId);
    if (found.rows.length < 100) break;
    cursor = found.rows[found.rows.length - 1].$id;
  }
  const due: Loaded[] = [];
  const list = [...ids];
  for (let start = 0; start < list.length; start += BATCH) {
    const loaded = await Promise.all(list.slice(start, start + BATCH).map((id) => loadStudent(id)));
    for (const student of loaded) {
      // The whole rule decides: no room now or coming, no money owed, and the last stay ended at least the period ago.
      if (student && student.ready && !anonymiseProblem(student.facts, now, "job")) due.push(student);
    }
  }
  return due;
}

/* ------------------------------------------------------------------ */
/* The daily job                                                       */
/* ------------------------------------------------------------------ */

async function applyRule(rule: RetentionRule, now: Date, mode: RetentionMode): Promise<RuleResult> {
  if (rule.action === "anonymise") {
    const due = await dueFormerStudents(now);
    let removed = 0;
    let failed = false;
    if (mode === "on") {
      for (const student of due.slice(0, RETENTION_MAX_STUDENTS_PER_RUN)) {
        // One student who cannot be finished does not stop the others; the next run tries again.
        await anonymise(student, "job", {}, now).then(() => removed++).catch((err) => {
          console.error("A student could not be anonymised by the daily job:", (err as { type?: string })?.type ?? "unknown error");
          failed = true;
        });
      }
    }
    return { id: rule.id, due: due.length, removed, ...(failed ? { failed: true } : {}) };
  }
  const due = await countDue(rule, now);
  if (mode !== "on" || due === 0) return { id: rule.id, due, removed: 0 };
  // The two rules about fault reports (FR-34) have their own way of removing and a smaller cap.
  if (rule.action === "remove-photos") return { id: rule.id, due, removed: await removePhotosDue(rule, now, RETENTION_MAX_REPORTS_PER_RUN) };
  if (rule.action === "delete-report") return { id: rule.id, due, removed: await removeReportsDue(rule, now, RETENTION_MAX_REPORTS_PER_RUN) };
  return { id: rule.id, due, removed: await removeDue(rule, now, RETENTION_MAX_ROWS_PER_RULE) };
}

/**
 * The part of the daily job that looks at the retention rules.
 *
 * "off": nothing is read and nothing is written. "report": what is due is
 * counted; no row is changed. "on": what is due is removed, up to the caps.
 * In "report" and in "on" one line goes to the security event log, with the
 * mode and two numbers for each rule, also when all of them are zero. A
 * rule that fails does not stop the others.
 */
export async function runRetention(now: Date = new Date(), modeValue: string | undefined = process.env.RETENTION_MODE): Promise<RetentionRun> {
  const mode = retentionMode(modeValue);
  const run: RetentionRun = { mode, rules: [] };
  if (mode === "off") return run;
  for (const rule of RETENTION_RULES) {
    run.rules.push(await applyRule(rule, now, mode).catch((err): RuleResult => {
      console.error("A retention rule could not be worked through:", rule.id, (err as { type?: string })?.type ?? "unknown error");
      return { id: rule.id, due: 0, removed: 0, failed: true };
    }));
  }
  await recordEvent({ type: "retention-run", outcome: run.rules.some((rule) => rule.failed) ? "failed" : "ok", targetType: "daily-job", detail: retentionRunDetail(run) });
  return run;
}

/* ------------------------------------------------------------------ */
/* The administrator                                                   */
/* ------------------------------------------------------------------ */

/** The rules, the switch and how many rows are due now, for the page "Data retention". Nothing is changed. */
export async function retentionOverviewFor(actor: Actor, now: Date = new Date()): Promise<RetentionOverview> {
  requireAdmin(actor);
  const due = new Map<RetentionRuleId, number>();
  const failed = new Set<RetentionRuleId>();
  await Promise.all(RETENTION_RULES.map(async (rule) => {
    try {
      due.set(rule.id, rule.action === "anonymise" ? (await dueFormerStudents(now)).length : await countDue(rule, now));
    } catch (err) {
      console.error("A retention rule could not be counted:", rule.id, (err as { type?: string })?.type ?? "unknown error");
      failed.add(rule.id);
    }
  }));
  const overview = retentionOverview(currentRetentionMode(), due);
  // A number that could not be read is shown as "not counted", never as zero.
  return { ...overview, rules: overview.rules.map((rule) => (failed.has(rule.id) ? { ...rule, due: null } : rule)) };
}

/** The profile row of a student, with what the rules need. Anything else is "not found". */
async function studentOrNotFound(studentId: string): Promise<Loaded> {
  if (!isId(studentId)) throw new HttpError(404, NOT_FOUND);
  const student = await loadStudent(studentId);
  if (!student || student.row.role !== "student") throw new HttpError(404, NOT_FOUND);
  return student;
}

/** For the button on a student's page: done, possible, or why not. */
export async function anonymiseState(actor: Actor, studentId: string, now: Date = new Date()): Promise<AnonymiseState> {
  requireAdmin(actor);
  const student = await studentOrNotFound(studentId);
  if (student.facts.anonymisedAt) return { state: "done", at: student.facts.anonymisedAt };
  if (!student.ready) return { state: "blocked", problem: NOT_READY };
  const problem = anonymiseProblem(student.facts, now, "administrator");
  return problem ? { state: "blocked", problem } : { state: "possible" };
}

/**
 * Anonymise one student who has left, on an administrator's word. Body:
 * { reason }. Which student comes from the path of the request; who asks
 * comes from the session. It works in every mode of the switch, because a
 * person decides it, one student at a time.
 */
export async function anonymiseByAdministrator(actor: Actor, studentId: string, body: unknown, request?: Request): Promise<AnonymiseState> {
  requireAdmin(actor);
  const parsed = anonymiseInputSchema.safeParse(body);
  if (!parsed.success) throw new HttpError(400, parsed.error.issues[0]?.message ?? "Invalid request.");
  const { reason } = parsed.data;
  const now = new Date();
  const student = await studentOrNotFound(studentId);
  if (!student.facts.anonymisedAt && !student.ready) throw new HttpError(409, NOT_READY);
  const problem = anonymiseProblem(student.facts, now, "administrator");
  if (problem) throw new HttpError(409, problem);
  // The name and the address as the profile holds them, and as the sign-in account holds them: the reason may name neither.
  const account = await adminServices().users.get({ userId: student.row.$id }).catch(() => null);
  const named = [{ name: student.row.name, email: student.row.email, studentNumber: student.row.studentNumber }, { name: account?.name, email: account?.email }];
  if (named.some((person) => reasonNamesPerson(reason, person))) throw new HttpError(400, REASON_NAMES_PERSON);

  const since = new Date(now.getTime() - ANONYMISE_WINDOW_MS).toISOString();
  const { total } = await adminServices().tablesDB.listRows({
    ...events,
    queries: [Query.equal("type", "account-anonymised"), Query.equal("actorId", actor.id), Query.greaterThan("createdAt", since), Query.limit(1)],
  });
  if (total >= ANONYMISE_PER_HOUR) {
    await recordEvent({ type: "rate-limited", outcome: "refused", actorId: actor.id, actorRole: actor.role, targetType: "anonymise", detail: `Hourly limit of ${ANONYMISE_PER_HOUR} reached.` }, request);
    throw new HttpError(429, `You have anonymised ${ANONYMISE_PER_HOUR} students in the last hour. Please try again later.`);
  }

  await anonymise(student, "administrator", { actor, reason, request }, now);
  return { state: "done", at: now.toISOString() };
}
