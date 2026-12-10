/**
 * Cleaning for students and supplies for cleaners on the server
 * (lib/cleaning-requests.ts). Server only.
 *
 * A student gets the schedule of the dormitory they live in today and sends
 * a complaint about one of its areas. A cleaner sends a request for supplies
 * for a dormitory where they have an area. An administrator answers each
 * once. Who the caller is, where they live and where they clean come from
 * the server's own records. An area of another dormitory is "not found".
 *
 * Nothing is deleted. Each change, its line in the security event log and
 * the notifications are one transaction.
 */
import { ID, Query } from "node-appwrite";
import { adminServices } from "../appwrite/server";
import { DATABASE_ID, TABLES } from "../appwrite/config";
import type { Actor } from "../access";
import {
  CLEANING_REQUEST_KINDS, CLEANING_REQUEST_STATUSES, REQUEST_WINDOW_MS, answerLimitProblem, answeredDetail, canAnswerCleaning, cleaningAnswerProblem, cleaningAnswerSchema,
  complaintSchema, kindFor, sendLimitProblem, sentDetail, suppliesSchema,
  type CleaningRequestKind, type CleaningRequestStatus, type MyCleaning, type MyCleaningRequest, type OfficeCleaningRequest, type ScheduleLine,
} from "../cleaning-requests";
import { daysFromText } from "../cleaning";
import { firstError } from "../maintenance";
import { residenceFor } from "./accommodation";
import { recordEvent } from "./events";
import { HttpError } from "./http";
import { oneAtATime } from "./limiter";
import { currentNames } from "./names";
import { administratorIds, notify } from "./notifications";
import { inTransaction } from "./transaction";
import { dormitoryNames } from "./wardens";

const table = { databaseId: DATABASE_ID, tableId: TABLES.cleaningRequests };
const areaTable = { databaseId: DATABASE_ID, tableId: TABLES.cleaningAreas };
const eventTable = { databaseId: DATABASE_ID, tableId: TABLES.securityEvents };
const NO_PERMISSION = "You do not have permission to do this.";
const NOT_FOUND = "Not found.";
const isId = (value: string) => /^[A-Za-z0-9._-]{1,36}$/.test(value);
const PAGE_OF: Record<CleaningRequestKind, string> = { complaint: "/student/cleaning", supplies: "/cleaner" };

type Area = { id: string; dormitoryId: string; kind: string; label: string; days: number[]; plannedTime: string; cleanerId: string | null };
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const toArea = (row: any): Area => ({ id: row.$id, dormitoryId: row.dormitoryId, kind: row.kind, label: row.label ?? "", days: daysFromText(row.days), plannedTime: row.plannedTime, cleanerId: row.cleanerId ?? null });
/** The areas in use, optionally of one dormitory or one cleaner. */
async function keptAreas(queries: string[]): Promise<Area[]> {
  const { rows } = await adminServices().tablesDB.listRows({ ...areaTable, queries: [Query.isNull("removedAt"), ...queries, Query.limit(500)] });
  return rows.map(toArea);
}

type Stored = { id: string; kind: CleaningRequestKind; dormitoryId: string; areaId: string | null; authorId: string; text: string; status: CleaningRequestStatus; answer: string | null; answeredAt: string | null; createdAt: string };
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const toStored = (row: any): Stored => ({
  id: row.$id, kind: (CLEANING_REQUEST_KINDS as readonly string[]).includes(row.kind) ? row.kind : "complaint", dormitoryId: row.dormitoryId, areaId: row.areaId ?? null, authorId: row.authorId,
  text: row.text, status: (CLEANING_REQUEST_STATUSES as readonly string[]).includes(row.status) ? row.status : "refused", answer: row.answer ?? null, answeredAt: row.answeredAt ?? null, createdAt: row.createdAt,
});
/** A request as its author sees it: no account ID. */
const view = (r: Stored, dormitories: ReadonlyMap<string, string>, areas: ReadonlyMap<string, Area>): MyCleaningRequest => {
  const area = r.areaId ? areas.get(r.areaId) : undefined;
  return {
    id: r.id, kind: r.kind, dormitory: dormitories.get(r.dormitoryId) ?? "", area: area ? { kind: area.kind, label: area.label } : null, text: r.text, status: r.status,
    answer: r.answer, answeredAt: r.answeredAt, createdAt: r.createdAt,
  };
};
/** Every area by ID, also removed ones, for naming the area of an older complaint. */
async function areasById(ids: readonly string[]): Promise<Map<string, Area>> {
  if (ids.length === 0) return new Map();
  const { rows } = await adminServices().tablesDB.listRows({ ...areaTable, queries: [Query.equal("$id", [...new Set(ids)]), Query.limit(500)] });
  return new Map(rows.map((row) => [row.$id as string, toArea(row)]));
}

/** What the student's page or the cleaner's form needs: the schedule or the dormitories, and the caller's own requests. Students and cleaners only. */
export async function myCleaning(actor: Actor): Promise<MyCleaning> {
  const kind = kindFor(actor);
  if (!kind) throw new HttpError(403, NO_PERMISSION);
  const { tablesDB } = adminServices();
  const [own, names] = await Promise.all([
    tablesDB.listRows({ ...table, queries: [Query.equal("authorId", actor.id), Query.orderDesc("createdAt"), Query.limit(20)] }),
    dormitoryNames(),
  ]);
  const mineRows = own.rows.map(toStored).filter((r) => r.authorId === actor.id);
  const areas = await areasById(mineRows.map((r) => r.areaId).filter((id): id is string => !!id));
  const mine = mineRows.map((r) => view(r, names, areas));
  if (kind === "complaint") {
    const residence = await residenceFor(actor.id);
    if (!residence) return { dormitory: "", schedule: [], dormitories: [], mine };
    // The schedule of the student's own dormitory, without the cleaner.
    const schedule: ScheduleLine[] = (await keptAreas([Query.equal("dormitoryId", residence.dormitoryId)]))
      .filter((a) => a.dormitoryId === residence.dormitoryId)
      .map((a) => ({ areaId: a.id, kind: a.kind, label: a.label, days: a.days, plannedTime: a.plannedTime }))
      .sort((a, b) => a.kind.localeCompare(b.kind) || a.label.localeCompare(b.label));
    return { dormitory: residence.dormitoryName, schedule, dormitories: [], mine };
  }
  // The dormitories where this cleaner has an area.
  const own_ = await keptAreas([Query.equal("cleanerId", actor.id)]);
  const dormitories = [...new Set(own_.filter((a) => a.cleanerId === actor.id).map((a) => a.dormitoryId))].map((id) => ({ id, name: names.get(id) ?? "" })).sort((a, b) => a.name.localeCompare(b.name));
  return { dormitory: "", schedule: [], dormitories, mine };
}

/** A student sends a complaint (body: { areaId, text }); a cleaner a request for supplies (body: { dormitoryId, text }). */
export async function sendCleaningRequest(actor: Actor, body: unknown, request?: Request): Promise<{ id: string }> {
  const kind = kindFor(actor);
  if (!kind) throw new HttpError(403, NO_PERMISSION);
  const parsed = kind === "complaint" ? complaintSchema.safeParse(body) : suppliesSchema.safeParse(body);
  if (!parsed.success) throw new HttpError(400, firstError(parsed));
  return oneAtATime("cleaning-request", actor.id, async () => {
    const { tablesDB } = adminServices();
    const since = new Date(Date.now() - REQUEST_WINDOW_MS).toISOString();
    const { total } = await tablesDB.listRows({ ...table, queries: [Query.equal("authorId", actor.id), Query.greaterThan("createdAt", since), Query.limit(1)] });
    const over = sendLimitProblem(kind, total);
    if (over) {
      await recordEvent({ type: "rate-limited", outcome: "refused", actorId: actor.id, actorRole: actor.role, targetType: "cleaning-request", detail: `Daily limit of ${kind === "complaint" ? "cleaning complaints" : "requests for supplies"} reached.` }, request);
      throw new HttpError(429, over);
    }
    let dormitoryId: string;
    let areaId: string | null = null;
    if (kind === "complaint") {
      const { areaId: wanted } = parsed.data as { areaId: string };
      const residence = await residenceFor(actor.id);
      if (!residence) throw new HttpError(409, "You need a room in a dormitory to send a complaint about its cleaning.");
      // Only an area in use of the student's own dormitory; any other is "not found".
      const area = isId(wanted) ? await tablesDB.getRow({ ...areaTable, rowId: wanted }).catch(() => null) : null;
      if (!area || area.removedAt || area.dormitoryId !== residence.dormitoryId) throw new HttpError(404, NOT_FOUND);
      dormitoryId = residence.dormitoryId;
      areaId = area.$id;
    } else {
      const { dormitoryId: wanted } = parsed.data as { dormitoryId: string };
      const where = await keptAreas([Query.equal("cleanerId", actor.id)]);
      if (!where.some((a) => a.cleanerId === actor.id && a.dormitoryId === wanted)) throw new HttpError(400, "Choose a dormitory where you clean.");
      dormitoryId = wanted;
    }
    const id = ID.unique();
    const at = new Date().toISOString();
    const admins = await administratorIds().catch(() => []);
    await inTransaction(async (transactionId) => {
      await tablesDB.createRow({ ...table, rowId: id, transactionId, permissions: [], data: { kind, dormitoryId, areaId, authorId: actor.id, text: parsed.data.text, status: "open", createdAt: at } });
      await recordEvent({ type: "cleaning-request-sent", outcome: "ok", actorId: actor.id, actorRole: actor.role, targetType: "cleaning-request", targetId: id, detail: sentDetail(kind) }, request, transactionId);
      for (const adminId of admins) {
        await notify(transactionId, adminId, kind === "complaint"
          ? { type: "cleaning-complaint", title: "A student complains about the cleaning", body: "Open Cleaning to answer.", link: "/admin/cleaning" }
          : { type: "cleaning-supplies", title: "A cleaner asks for supplies", body: "Open Cleaning to answer.", link: "/admin/cleaning" }, at);
      }
    });
    return { id };
  });
}

/** The administrator's lists: what is open first, then the newest answered ones. */
export async function officeCleaningRequests(actor: Actor): Promise<{ requests: OfficeCleaningRequest[] }> {
  if (!canAnswerCleaning(actor)) throw new HttpError(403, NO_PERMISSION);
  const { tablesDB } = adminServices();
  const [open, answered, names, dormitories] = await Promise.all([
    tablesDB.listRows({ ...table, queries: [Query.equal("status", "open"), Query.orderAsc("createdAt"), Query.limit(200)] }),
    tablesDB.listRows({ ...table, queries: [Query.notEqual("status", "open"), Query.orderDesc("createdAt"), Query.limit(50)] }),
    currentNames(),
    dormitoryNames(),
  ]);
  const rows = [...open.rows, ...answered.rows].map(toStored);
  const areas = await areasById(rows.map((r) => r.areaId).filter((id): id is string => !!id));
  return { requests: rows.map((r) => ({ ...view(r, dormitories, areas), author: names.get(r.authorId) ?? null })) };
}

/** Answer one request once. Administrators only. Body: { status: "done" | "refused", answer }. */
export async function answerCleaningRequest(actor: Actor, id: string, body: unknown, request?: Request): Promise<{ status: CleaningRequestStatus }> {
  if (!canAnswerCleaning(actor)) throw new HttpError(403, NO_PERMISSION);
  if (!isId(id)) throw new HttpError(404, NOT_FOUND);
  const parsed = cleaningAnswerSchema.safeParse(body);
  if (!parsed.success) throw new HttpError(400, firstError(parsed));
  const { status, answer } = parsed.data;
  return oneAtATime("cleaning-answer", id, async () => {
    const { tablesDB } = adminServices();
    const row = await tablesDB.getRow({ ...table, rowId: id }).catch((err) => {
      if ((err as { code?: number })?.code === 404) return null;
      throw err;
    });
    if (!row) throw new HttpError(404, NOT_FOUND);
    const asked = toStored(row);
    const problem = cleaningAnswerProblem(asked.status);
    if (problem) throw new HttpError(409, problem);
    const since = new Date(Date.now() - 60 * 60 * 1000).toISOString();
    const { total } = await tablesDB.listRows({ ...eventTable, queries: [Query.equal("type", "cleaning-request-answered"), Query.equal("actorId", actor.id), Query.greaterThan("createdAt", since), Query.limit(1)] });
    const over = answerLimitProblem(total);
    if (over) throw new HttpError(429, over);
    const at = new Date().toISOString();
    await inTransaction(async (transactionId) => {
      await tablesDB.updateRow({ ...table, rowId: id, transactionId, data: { status, answer, answeredAt: at, answeredById: actor.id } });
      await recordEvent({ type: "cleaning-request-answered", outcome: "ok", actorId: actor.id, actorRole: actor.role, subjectId: asked.authorId, targetType: "cleaning-request", targetId: id, detail: answeredDetail(asked.kind, status) }, request, transactionId);
      await notify(transactionId, asked.authorId, {
        type: "cleaning-answered", title: asked.kind === "complaint" ? "Your complaint about the cleaning is answered" : "Your request for supplies is answered", body: "Open the page to read the answer.", link: PAGE_OF[asked.kind],
      }, at);
    });
    return { status };
  });
}

