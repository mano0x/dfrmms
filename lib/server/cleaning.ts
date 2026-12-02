/**
 * Cleaning of the shared areas on the server (lib/cleaning.ts): the areas
 * and their weekly schedule, today's rounds, and the cleaner's marks.
 * Server only.
 *
 * Who the caller is and which role they hold come from the session. A
 * cleaner sees and marks only the rounds of areas that are theirs; an area
 * of somebody else is answered with "not found". The administrator sets up
 * areas and sees every round.
 *
 * An area is never deleted: removing sets a mark, who did it and a reason.
 * A mark of a round is written once and never changed. "Could not clean"
 * writes the mark and a fault report for the area in one transaction.
 */
import { ID, Query } from "node-appwrite";
import { adminServices } from "../appwrite/server";
import { DATABASE_ID, TABLES } from "../appwrite/config";
import type { Actor } from "../access";
import {
  AREA_CHANGES_PER_HOUR, CLEANING_WINDOW_MS, LATE_MINUTES, MARKS_PER_HOUR, areaEventDetail, areaInputSchema, areaLimitProblem, canDoRounds, canManageCleaning,
  couldNotTitle, countsOf, daysFromText, daysToText, markInputSchema, markLimitProblem, markProblem, removeAreaSchema, roundRowId, roundsOf, scheduleInputSchema, todayOf,
  type AreaFacts, type CleaningBoard, type MyRounds, type RoundMark, type RoundState,
} from "../cleaning";
import { firstError } from "../maintenance";
import { en } from "../messages/en";
import { recordEvent } from "./events";
import { HttpError } from "./http";
import { oneAtATime } from "./limiter";
import { currentNames } from "./names";
import { getProfile } from "./profiles";
import { createAreaReport } from "./reports";
import { inTransaction } from "./transaction";
import { dormitoryNames } from "./wardens";

const areaTable = { databaseId: DATABASE_ID, tableId: TABLES.cleaningAreas };
const roundTable = { databaseId: DATABASE_ID, tableId: TABLES.cleaningRounds };
const profileTable = { databaseId: DATABASE_ID, tableId: TABLES.users };
const eventTable = { databaseId: DATABASE_ID, tableId: TABLES.securityEvents };
const AREA_NOT_FOUND = "Cleaning area not found.";
const ROUND_NOT_FOUND = "Round not found.";
const isId = (value: string) => /^[A-Za-z0-9._-]{1,36}$/.test(value);

type StoredMark = RoundMark & { reportId: string | null };

// eslint-disable-next-line @typescript-eslint/no-explicit-any
const toArea = (row: any): AreaFacts => ({
  id: row.$id, dormitoryId: row.dormitoryId, kind: row.kind, label: row.label ?? "", days: daysFromText(row.days), plannedTime: row.plannedTime,
  cleanerId: row.cleanerId ?? null, removedAt: row.removedAt ?? null,
});
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const toMark = (row: any): StoredMark => ({ areaId: row.areaId, day: row.day, outcome: row.outcome, note: row.note ?? null, markedAt: row.markedAt, reportId: row.reportId ?? null });

function requireAdmin(actor: Actor) {
  if (!canManageCleaning(actor)) throw new HttpError(403, "You do not have permission to do this.");
}
function requireCleaner(actor: Actor) {
  if (!canDoRounds(actor)) throw new HttpError(403, "You do not have permission to do this.");
}

/** Every area that was not removed. A dormitory has tens of them. */
async function keptAreas(queries: string[] = []): Promise<AreaFacts[]> {
  const { rows } = await adminServices().tablesDB.listRows({ ...areaTable, queries: [Query.isNull("removedAt"), ...queries, Query.limit(500)] });
  return rows.map(toArea);
}
/** The marks of one day. */
async function marksOf(day: string): Promise<StoredMark[]> {
  const { rows } = await adminServices().tablesDB.listRows({ ...roundTable, queries: [Query.equal("day", day), Query.limit(500)] });
  return rows.map(toMark);
}
/** One area by its ID, also a removed one; null when there is none. */
async function areaById(areaId: string): Promise<AreaFacts | null> {
  if (!isId(areaId)) return null;
  const row = await adminServices().tablesDB.getRow({ ...areaTable, rowId: areaId }).catch(() => null);
  return row ? toArea(row) : null;
}
/** The accounts that hold the cleaner's role, by the server's own records, with their present names. */
async function cleanerList(): Promise<{ id: string; name: string }[]> {
  const [{ rows }, names] = await Promise.all([
    adminServices().tablesDB.listRows({ ...profileTable, queries: [Query.equal("role", "cleaner"), Query.limit(200)] }),
    currentNames(),
  ]);
  return rows.map((row) => ({ id: row.$id, name: names.get(row.$id) || String(row.name ?? "") })).sort((a, b) => a.name.localeCompare(b.name));
}
/** The cleaner must be an account whose profile says "cleaner". Null (nobody yet) is allowed. */
async function checkedCleaner(cleanerId: string | null): Promise<string | null> {
  if (!cleanerId) return null;
  const profile = await getProfile(cleanerId);
  if (profile?.role !== "cleaner") throw new HttpError(400, "Choose a cleaner from the list.");
  return cleanerId;
}

/** The administrator's page: today's rounds with their numbers, the weekly schedule, and the lists the form chooses from. */
export async function cleaningBoard(actor: Actor, now: Date = new Date()): Promise<CleaningBoard> {
  requireAdmin(actor);
  const day = todayOf(now);
  const [areas, marks, cleaners, dormitories] = await Promise.all([keptAreas(), marksOf(day), cleanerList(), dormitoryNames()]);
  const cleanerName = new Map(cleaners.map((cleaner) => [cleaner.id, cleaner.name]));
  const reportOf = new Map(marks.map((mark) => [mark.areaId, mark.reportId]));
  const rounds = roundsOf(areas, marks, day, now);
  return {
    day,
    counts: countsOf(rounds),
    rounds: rounds.map(({ area, state, markedAt, note }) => ({
      areaId: area.id, dormitory: dormitories.get(area.dormitoryId) ?? "", kind: area.kind, label: area.label, plannedTime: area.plannedTime,
      cleanerName: area.cleanerId ? cleanerName.get(area.cleanerId) ?? null : null, state, markedAt, note, reportId: reportOf.get(area.id) ?? null,
    })),
    areas: areas
      .map((area) => ({
        id: area.id, dormitoryId: area.dormitoryId, dormitory: dormitories.get(area.dormitoryId) ?? "", kind: area.kind, label: area.label, days: [...area.days] as CleaningBoard["areas"][number]["days"],
        plannedTime: area.plannedTime, cleanerId: area.cleanerId, cleanerName: area.cleanerId ? cleanerName.get(area.cleanerId) ?? null : null,
      }))
      .sort((a, b) => a.dormitory.localeCompare(b.dormitory) || a.kind.localeCompare(b.kind) || a.label.localeCompare(b.label)),
    cleaners,
    dormitories: [...dormitories].map(([id, name]) => ({ id, name })).sort((a, b) => a.name.localeCompare(b.name)),
    lateMinutes: LATE_MINUTES,
  };
}

/** The cleaner's own rounds of today: only the areas that are theirs. */
export async function myRounds(actor: Actor, now: Date = new Date()): Promise<MyRounds> {
  requireCleaner(actor);
  const day = todayOf(now);
  const [areas, marks, dormitories] = await Promise.all([keptAreas([Query.equal("cleanerId", actor.id)]), marksOf(day), dormitoryNames()]);
  // The filter is applied again here: the list a cleaner gets never depends on the query alone.
  const mine = areas.filter((area) => area.cleanerId === actor.id);
  return {
    day,
    rounds: roundsOf(mine, marks, day, now).map(({ area, state, markedAt, note }) => ({
      areaId: area.id, dormitory: dormitories.get(area.dormitoryId) ?? "", kind: area.kind, label: area.label, plannedTime: area.plannedTime, state, markedAt, note,
    })),
  };
}

/** One change of the areas by one administrator at a time, counted from the log, and written to it with the change. */
async function changingAreas<T>(actor: Actor, request: Request | undefined, work: (log: (transactionId: string, detail: string, areaId: string) => Promise<void>) => Promise<T>): Promise<T> {
  return oneAtATime("cleaning-area", actor.id, async () => {
    const since = new Date(Date.now() - CLEANING_WINDOW_MS).toISOString();
    const { total } = await adminServices().tablesDB.listRows({
      ...eventTable,
      queries: [Query.equal("type", "cleaning-area-changed"), Query.equal("actorId", actor.id), Query.greaterThan("createdAt", since), Query.limit(1)],
    });
    const over = areaLimitProblem(total);
    if (over) {
      await recordEvent({ type: "rate-limited", outcome: "refused", actorId: actor.id, actorRole: actor.role, targetType: "cleaning-area", detail: `Hourly limit of ${AREA_CHANGES_PER_HOUR} changes reached.` }, request);
      throw new HttpError(429, over);
    }
    return work((transactionId, detail, areaId) =>
      recordEvent({ type: "cleaning-area-changed", outcome: "ok", actorId: actor.id, actorRole: actor.role, targetType: "cleaning-area", targetId: areaId, detail }, request, transactionId));
  });
}

/** Add an area with its schedule. Body: { dormitoryId, kind, label?, days, plannedTime, cleanerId? }. */
export async function addArea(actor: Actor, body: unknown, request?: Request): Promise<{ id: string }> {
  requireAdmin(actor);
  const parsed = areaInputSchema.safeParse(body);
  if (!parsed.success) throw new HttpError(400, firstError(parsed));
  const input = parsed.data;
  // The dormitory and the cleaner must be ones the server knows.
  if (!(await dormitoryNames()).has(input.dormitoryId)) throw new HttpError(400, "Choose a dormitory from the list.");
  const cleanerId = await checkedCleaner(input.cleanerId);

  return changingAreas(actor, request, async (log) => {
    const id = ID.unique();
    const now = new Date().toISOString();
    await inTransaction(async (transactionId) => {
      await adminServices().tablesDB.createRow({
        ...areaTable, rowId: id, transactionId, permissions: [],
        data: { dormitoryId: input.dormitoryId, kind: input.kind, label: input.label, days: daysToText(input.days), plannedTime: input.plannedTime, cleanerId, createdAt: now, createdById: actor.id },
      });
      await log(transactionId, areaEventDetail("added", input, en), id);
    });
    return { id };
  });
}

/** Change the name, the days, the time or the cleaner of an area. Body: { label?, days, plannedTime, cleanerId? }. */
export async function changeArea(actor: Actor, areaId: string, body: unknown, request?: Request): Promise<{ id: string }> {
  requireAdmin(actor);
  const area = await areaById(areaId);
  if (!area || area.removedAt) throw new HttpError(404, AREA_NOT_FOUND);
  const parsed = scheduleInputSchema.safeParse(body);
  if (!parsed.success) throw new HttpError(400, firstError(parsed));
  const input = parsed.data;
  const cleanerId = await checkedCleaner(input.cleanerId);

  return changingAreas(actor, request, async (log) => {
    await inTransaction(async (transactionId) => {
      await adminServices().tablesDB.updateRow({
        ...areaTable, rowId: area.id, transactionId,
        data: { label: input.label, days: daysToText(input.days), plannedTime: input.plannedTime, cleanerId, updatedAt: new Date().toISOString() },
      });
      await log(transactionId, areaEventDetail("changed", { kind: area.kind, label: input.label }, en), area.id);
    });
    return { id: area.id };
  });
}

/** Remove an area from the schedule: it is kept in the database with who removed it, when and why. Body: { reason }. */
export async function removeArea(actor: Actor, areaId: string, body: unknown, request?: Request): Promise<{ removedAt: string }> {
  requireAdmin(actor);
  const area = await areaById(areaId);
  if (!area) throw new HttpError(404, AREA_NOT_FOUND);
  if (area.removedAt) throw new HttpError(409, "This area is already removed.");
  const parsed = removeAreaSchema.safeParse(body);
  if (!parsed.success) throw new HttpError(400, firstError(parsed));

  return changingAreas(actor, request, async (log) => {
    const removedAt = new Date().toISOString();
    await inTransaction(async (transactionId) => {
      await adminServices().tablesDB.updateRow({ ...areaTable, rowId: area.id, transactionId, data: { removedAt, removedById: actor.id, removeReason: parsed.data.reason } });
      await log(transactionId, areaEventDetail("removed", area, en), area.id);
    });
    return { removedAt };
  });
}

/**
 * The cleaner marks one of today's rounds. Body: { outcome: "done" }, or
 * { outcome: "could-not", category, reason }. "Could not clean" creates a
 * fault report about the area, in the same transaction as the mark.
 */
export async function markRound(actor: Actor, areaId: string, body: unknown, request?: Request): Promise<{ state: RoundState; reportCreated: boolean }> {
  requireCleaner(actor);
  const area = await areaById(areaId);
  // An area that is not this cleaner's is answered like one that does not exist.
  if (!area || area.removedAt || area.cleanerId !== actor.id) throw new HttpError(404, ROUND_NOT_FOUND);
  const parsed = markInputSchema.safeParse(body);
  if (!parsed.success) throw new HttpError(400, firstError(parsed));
  const input = parsed.data;

  // Counting, checking and writing happen one after the other for one cleaner.
  return oneAtATime("cleaning-mark", actor.id, async () => {
    const now = new Date();
    const day = todayOf(now);
    const rowId = roundRowId(area.id, day);
    const existing = await adminServices().tablesDB.getRow({ ...roundTable, rowId }).catch(() => null);
    const problem = markProblem(actor, area, !!existing, day);
    if (problem) throw new HttpError(409, problem);

    const since = new Date(now.getTime() - CLEANING_WINDOW_MS).toISOString();
    const { total } = await adminServices().tablesDB.listRows({ ...roundTable, queries: [Query.equal("cleanerId", actor.id), Query.greaterThan("markedAt", since), Query.limit(1)] });
    const over = markLimitProblem(total);
    if (over) {
      await recordEvent({ type: "rate-limited", outcome: "refused", actorId: actor.id, actorRole: actor.role, targetType: "cleaning-round", detail: `Hourly limit of ${MARKS_PER_HOUR} rounds reached.` }, request);
      throw new HttpError(429, over);
    }

    const mark = { areaId: area.id, day, cleanerId: actor.id, markedAt: now.toISOString() };
    if (input.outcome === "done") {
      // The ID of the row is the area and the day: a second mark of the same round cannot be stored.
      await adminServices().tablesDB.createRow({ ...roundTable, rowId, permissions: [], data: { ...mark, outcome: "done", note: null, reportId: null } });
      return { state: "done", reportCreated: false };
    }

    const dormitoryName = (await dormitoryNames()).get(area.dormitoryId) ?? "";
    await createAreaReport(
      actor,
      { title: couldNotTitle(area, en), description: input.reason, category: input.category, dormitoryId: area.dormitoryId, dormitoryName, area: area.kind },
      async (transactionId, reportId) => {
        await adminServices().tablesDB.createRow({ ...roundTable, rowId, transactionId, permissions: [], data: { ...mark, outcome: "could-not", note: input.reason, reportId } });
      },
    );
    return { state: "could-not", reportCreated: true };
  });
}
