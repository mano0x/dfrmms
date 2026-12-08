/**
 * Incidents on the server (lib/incidents.ts): the warden's page, a new
 * incident, the student's own list and a reply. Server only.
 *
 * Who the caller is and which dormitory a warden runs come from the
 * server's own records. The students of an incident are found from the
 * stays of the chosen room; the form sends IDs of stays, never IDs of
 * accounts. A warden gets only the incidents of their own dormitory. A
 * student gets only the incidents that name them, without the names of
 * the other students and with their own replies only. An incident of
 * somebody else is "not found".
 *
 * An incident and a reply are never changed and never deleted. Each is
 * written with its entry in the security event log and the notifications
 * in one transaction.
 */
import { ID, Query } from "node-appwrite";
import { adminServices } from "../appwrite/server";
import { DATABASE_ID, TABLES } from "../appwrite/config";
import type { Actor } from "../access";
import { today } from "../accommodation";
import { joinIds, parseIds } from "../guests";
import {
  INCIDENTS_PER_HOUR, INCIDENTS_SHOWN, INCIDENT_REPLIES_MAX, INCIDENT_WINDOW_MS, canReadOwnIncidents, canRecordIncident, happenedOnProblem, incidentInputSchema, incidentReplySchema, isConcerned,
  recordLimitProblem, recordedDetail, repliedDetail, replyProblem,
  type IncidentBoard, type MyIncidents,
} from "../incidents";
import { firstError } from "../maintenance";
import { dormitoryPeople } from "./dormitory-people";
import { recordEvent } from "./events";
import { HttpError } from "./http";
import { oneAtATime } from "./limiter";
import { currentNames } from "./names";
import { notify } from "./notifications";
import { inTransaction } from "./transaction";
import { usableDormitory, wardenIdsOf } from "./wardens";

const table = { databaseId: DATABASE_ID, tableId: TABLES.incidents };
const replyTable = { databaseId: DATABASE_ID, tableId: TABLES.incidentReplies };
const logTable = { databaseId: DATABASE_ID, tableId: TABLES.securityEvents };
const NOT_FOUND = "Incident not found.";
const ROOM_NOT_FOUND = "Room not found.";
const NO_PERMISSION = "You do not have permission to do this.";
const STUDENT_PAGE = "/student/incidents";
const WARDEN_PAGE = "/warden/incidents";
const isId = (value: string) => /^[A-Za-z0-9._-]{1,36}$/.test(value);

type Stored = { id: string; dormitoryId: string; roomId: string; place: string; studentIds: string[]; happenedOn: string; what: string; action: string; createdById: string; createdAt: string };
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const toStored = (row: any): Stored => ({
  id: row.$id, dormitoryId: row.dormitoryId, roomId: row.roomId, place: row.place ?? "", studentIds: parseIds(row.studentIds), happenedOn: row.happenedOn,
  what: row.what, action: row.action, createdById: row.createdById, createdAt: row.createdAt,
});
type StoredReply = { id: string; incidentId: string; studentId: string; text: string; createdAt: string };
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const toReply = (row: any): StoredReply => ({ id: row.$id, incidentId: row.incidentId, studentId: row.studentId, text: row.text, createdAt: row.createdAt });

/** The warden's page: the rooms of the warden's own dormitory where somebody lives today, and the newest incidents with their replies. Wardens only. */
export async function incidentBoard(actor: Actor): Promise<IncidentBoard> {
  if (!canRecordIncident(actor) || !actor.dormitoryId) throw new HttpError(403, NO_PERMISSION);
  const dormitoryId = actor.dormitoryId;
  const { tablesDB } = adminServices();
  const [rooms, { rows }, names, dormitory] = await Promise.all([
    dormitoryPeople(dormitoryId),
    tablesDB.listRows({ ...table, queries: [Query.equal("dormitoryId", dormitoryId), Query.orderDesc("createdAt"), Query.limit(INCIDENTS_SHOWN)] }),
    currentNames(),
    usableDormitory(dormitoryId),
  ]);
  // The filter is applied again here: a warden never gets an incident of another dormitory.
  const incidents = rows.map(toStored).filter((incident) => incident.dormitoryId === dormitoryId);
  const ids = incidents.map((incident) => incident.id);
  const replies = ids.length === 0 ? [] : (await tablesDB.listRows({ ...replyTable, queries: [Query.equal("incidentId", ids), Query.orderAsc("createdAt"), Query.limit(500)] })).rows.map(toReply);
  return {
    dormitory: dormitory?.name ?? "", today: today(),
    rooms: rooms.filter((room) => room.residents.length > 0).map((room) => ({
      roomId: room.id, number: room.number, residents: room.residents.map((resident) => ({ allocationId: resident.allocationId, name: resident.name })),
    })),
    // Names, never the ID of an account or an e-mail address.
    incidents: incidents.map((incident) => ({
      id: incident.id, place: incident.place, happenedOn: incident.happenedOn, what: incident.what, action: incident.action, createdAt: incident.createdAt,
      students: incident.studentIds.map((studentId) => names.get(studentId) ?? null), recordedByName: names.get(incident.createdById) ?? null,
      replies: replies.filter((reply) => reply.incidentId === incident.id && isConcerned(incident, reply.studentId))
        .map((reply) => ({ id: reply.id, studentName: names.get(reply.studentId) ?? null, text: reply.text, createdAt: reply.createdAt })),
    })),
  };
}

/** Record an incident. Wardens only, and only for a room of their own dormitory. Body: { roomId, allocationIds, happenedOn, what, action }. */
export async function recordIncident(actor: Actor, body: unknown, request?: Request): Promise<{ id: string }> {
  if (!canRecordIncident(actor) || !actor.dormitoryId) throw new HttpError(403, NO_PERMISSION);
  const dormitoryId = actor.dormitoryId;
  const parsed = incidentInputSchema.safeParse(body);
  if (!parsed.success) throw new HttpError(400, firstError(parsed));
  const input = parsed.data;
  const wrongDay = happenedOnProblem(input.happenedOn);
  if (wrongDay) throw new HttpError(400, wrongDay);

  // Counting and writing happen one after the other for one warden, so two incidents sent together cannot both pass the limit.
  return oneAtATime("incident", actor.id, async () => {
    const { tablesDB } = adminServices();
    const now = new Date();
    const { total } = await tablesDB.listRows({
      ...logTable, queries: [Query.equal("type", "incident-recorded"), Query.equal("actorId", actor.id), Query.greaterThan("createdAt", new Date(now.getTime() - INCIDENT_WINDOW_MS).toISOString()), Query.limit(1)],
    });
    const over = recordLimitProblem(total);
    if (over) {
      await recordEvent({ type: "rate-limited", outcome: "refused", actorId: actor.id, actorRole: actor.role, targetType: "incident", detail: `Hourly limit of ${INCIDENTS_PER_HOUR} incidents reached.` }, request);
      throw new HttpError(429, over);
    }
    const [rooms, dormitory] = await Promise.all([dormitoryPeople(dormitoryId), usableDormitory(dormitoryId)]);
    // The room must be a room of the warden's own dormitory; any other is "not found".
    const room = rooms.find((r) => r.id === input.roomId);
    if (!room) throw new HttpError(404, ROOM_NOT_FOUND);
    // The students are those whose stay in this room was chosen. A stay of another room is refused.
    const chosen = [...new Set(input.allocationIds)].map((allocationId) => room.residents.find((resident) => resident.allocationId === allocationId));
    if (chosen.some((resident) => !resident)) throw new HttpError(409, "A chosen student does not live in this room today. Reload the page and choose again.");
    const studentIds = [...new Set(chosen.map((resident) => resident!.residentId))];

    const place = `${dormitory?.name ?? ""} · Room ${room.number}`.replace(/^ · /, "");
    const id = ID.unique();
    const at = now.toISOString();
    await inTransaction(async (transactionId) => {
      await tablesDB.createRow({
        ...table, rowId: id, transactionId, permissions: [],
        data: { dormitoryId, roomId: room.id, place, studentIds: joinIds(studentIds), happenedOn: input.happenedOn, what: input.what, action: input.action, createdById: actor.id, createdAt: at },
      });
      await recordEvent({ type: "incident-recorded", outcome: "ok", actorId: actor.id, actorRole: actor.role, targetType: "incident", targetId: id, detail: recordedDetail(place, studentIds.length) }, request, transactionId);
      // Each student concerned is told that there is something to read; what happened is read on their own page.
      for (const studentId of studentIds) await notify(transactionId, studentId, { type: "incident-new", title: "The warden recorded an incident", body: "It concerns you. Open it to read it and to reply.", link: STUDENT_PAGE }, at);
    });
    return { id };
  });
}

/** The incidents that name this student, with the student's own replies. Students only. */
export async function myIncidents(actor: Actor): Promise<MyIncidents> {
  if (!canReadOwnIncidents(actor)) throw new HttpError(403, NO_PERMISSION);
  const { tablesDB } = adminServices();
  const [{ rows }, own] = await Promise.all([
    tablesDB.listRows({ ...table, queries: [Query.contains("studentIds", actor.id), Query.orderDesc("createdAt"), Query.limit(INCIDENTS_SHOWN)] }),
    tablesDB.listRows({ ...replyTable, queries: [Query.equal("studentId", actor.id), Query.orderAsc("createdAt"), Query.limit(300)] }),
  ]);
  // The query finds the ID as a part of a text. The exact check here decides: a student gets only incidents that name them.
  const incidents = rows.map(toStored).filter((incident) => isConcerned(incident, actor.id));
  const replies = own.rows.map(toReply).filter((reply) => reply.studentId === actor.id);
  return {
    incidents: incidents.map((incident) => {
      const mine = replies.filter((reply) => reply.incidentId === incident.id);
      return {
        // Not who else is named, not who recorded it, no ID of any account.
        id: incident.id, place: incident.place, happenedOn: incident.happenedOn, what: incident.what, action: incident.action, createdAt: incident.createdAt,
        others: incident.studentIds.length - 1, myReplies: mine.map((reply) => ({ id: reply.id, text: reply.text, createdAt: reply.createdAt })),
        repliesLeft: Math.max(0, INCIDENT_REPLIES_MAX - mine.length),
      };
    }),
  };
}

/** Reply to an incident. Only a student the incident names. Body: { text }. */
export async function replyToIncident(actor: Actor, incidentId: string, body: unknown, request?: Request): Promise<{ id: string }> {
  if (!canReadOwnIncidents(actor)) throw new HttpError(403, NO_PERMISSION);
  if (!isId(incidentId)) throw new HttpError(404, NOT_FOUND);
  const parsed = incidentReplySchema.safeParse(body);
  if (!parsed.success) throw new HttpError(400, firstError(parsed));
  const text = parsed.data.text;

  // Counting and writing happen one after the other for one student, so two replies sent together cannot both pass the limit.
  return oneAtATime("incident-reply", actor.id, async () => {
    const { tablesDB } = adminServices();
    const row = await tablesDB.getRow({ ...table, rowId: incidentId }).catch(() => null);
    // An incident that does not name the caller is answered like one that does not exist.
    if (!row) throw new HttpError(404, NOT_FOUND);
    const incident = toStored(row);
    if (!isConcerned(incident, actor.id)) throw new HttpError(404, NOT_FOUND);
    const { total } = await tablesDB.listRows({ ...replyTable, queries: [Query.equal("incidentId", incident.id), Query.equal("studentId", actor.id), Query.limit(1)] });
    const problem = replyProblem(total);
    if (problem) {
      await recordEvent({ type: "rate-limited", outcome: "refused", actorId: actor.id, actorRole: actor.role, targetType: "incident", targetId: incident.id, detail: `Limit of ${INCIDENT_REPLIES_MAX} replies to one incident reached.` }, request);
      throw new HttpError(429, problem);
    }
    const wardens = await wardenIdsOf(incident.dormitoryId);
    const id = ID.unique();
    const at = new Date().toISOString();
    await inTransaction(async (transactionId) => {
      await tablesDB.createRow({ ...replyTable, rowId: id, transactionId, permissions: [], data: { incidentId: incident.id, studentId: actor.id, text, createdAt: at } });
      await recordEvent({ type: "incident-replied", outcome: "ok", actorId: actor.id, actorRole: actor.role, targetType: "incident", targetId: incident.id, detail: repliedDetail(incident.place) }, request, transactionId);
      // The wardens of the dormitory are told that a reply came: the place, never who and never the text.
      for (const wardenId of wardens) await notify(transactionId, wardenId, { type: "incident-reply", title: "A student replied to an incident", body: `${incident.place}.`, link: WARDEN_PAGE }, at);
    });
    return { id };
  });
}
