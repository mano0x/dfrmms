/**
 * Guests on the server (lib/guests.ts): registering a guest, the student's
 * own list, the warden's board, and everything that is done with one
 * visit. Server only.
 *
 * Who the caller is, where the host lives and who the roommates are come
 * from the server's own records; the form gives only the guest's name, the
 * day and the times. A student gets only their own visits and the
 * overnight visits they are asked about, without the ID of any account. A
 * warden gets only the visits of the dormitory they run. A visit of
 * somebody else is "not found".
 *
 * A visit is never deleted. Each change, its entry in the security event
 * log and the notifications are written in one transaction.
 */
import { ID, Query } from "node-appwrite";
import { adminServices } from "../appwrite/server";
import { DATABASE_ID, TABLES } from "../appwrite/config";
import type { Actor } from "../access";
import {
  GUEST_MARKS_PER_HOUR, GUEST_MARK_WINDOW_MS, GUEST_REGISTRATIONS_PER_DAY, GUEST_STATUSES, GUEST_WINDOW_MS, afterAgreement, answeredDetail, canRegisterGuest, canRunGuests,
  cancelProblem, decidedDetail, doorDetail, guestActionSchema, guestInputSchema, guestTimeProblem, isAskedRoommate, joinIds, markLimitProblem, mayUseGuestAction, parseIds, plusDays,
  registeredDetail, registrationLimitProblem, roommateProblem, roommatesWaitedFor, shouldHaveLeft, startStatus, wardenProblem,
  type AskedOfMe, type GuestBoard, type GuestStatus, type MyGuest, type MyGuests, type WardenGuest,
} from "../guests";
import { firstError } from "../maintenance";
import { placeLabel } from "../requests";
import { clockParts } from "../visit-time";
import { residenceFor } from "./accommodation";
import { roommateIdsOf } from "./dormitory-people";
import { recordEvent } from "./events";
import { HttpError } from "./http";
import { oneAtATime } from "./limiter";
import { currentNames } from "./names";
import { notify } from "./notifications";
import { inTransaction } from "./transaction";
import { usableDormitory, wardenIdsOf } from "./wardens";

const table = { databaseId: DATABASE_ID, tableId: TABLES.guestVisits };
const eventTable = { databaseId: DATABASE_ID, tableId: TABLES.securityEvents };
const NOT_FOUND = "Visit not found.";
const NO_PERMISSION = "You do not have permission to do this.";
const NO_ROOM = "You need a room in a dormitory to register a guest.";
/** Where a notification about a visit leads. */
const STUDENT_PAGE = "/student/guests";
const WARDEN_PAGE = "/warden/guests";
/** How many of their own visits a student gets, the newest first. */
const OWN_SHOWN = 40;
const isId = (value: string) => /^[A-Za-z0-9._-]{1,36}$/.test(value);

type Stored = {
  id: string; hostId: string; dormitoryId: string; roomId: string; place: string; guestName: string; visitDate: string; fromTime: string; untilTime: string; overnight: boolean;
  status: GuestStatus; roommateIds: string[]; agreedIds: string[]; refusedBy: "roommate" | "warden" | null; reason: string | null;
  checkedInAt: string | null; checkedOutAt: string | null; createdAt: string;
};

// eslint-disable-next-line @typescript-eslint/no-explicit-any
const toStored = (row: any): Stored => ({
  id: row.$id, hostId: row.hostId, dormitoryId: row.dormitoryId, roomId: row.roomId, place: row.place ?? "", guestName: row.guestName, visitDate: row.visitDate,
  fromTime: row.fromTime, untilTime: row.untilTime, overnight: row.overnight === true,
  // A status the list does not know is shown as cancelled: nothing can then be done with the visit.
  status: ((GUEST_STATUSES as readonly string[]).includes(row.status) ? row.status : "cancelled") as GuestStatus,
  roommateIds: parseIds(row.roommateIds), agreedIds: parseIds(row.agreedIds),
  refusedBy: row.refusedBy === "roommate" || row.refusedBy === "warden" ? row.refusedBy : null, reason: row.reason ?? null,
  checkedInAt: row.checkedInAt ?? null, checkedOutAt: row.checkedOutAt ?? null, createdAt: row.createdAt,
});

/** What the host gets: the visit and its answer, and nothing about anybody's account. */
const forHost = (v: Stored): MyGuest => ({
  id: v.id, guestName: v.guestName, visitDate: v.visitDate, from: v.fromTime, until: v.untilTime, overnight: v.overnight, status: v.status, refusedBy: v.refusedBy, reason: v.reason,
  checkedInAt: v.checkedInAt, checkedOutAt: v.checkedOutAt, createdAt: v.createdAt, waitingFor: roommatesWaitedFor(v), canCancel: cancelProblem(v) === null,
});

/** Register a guest. Students only. Body: { guestName, date, from, until, overnight }. */
export async function registerGuest(actor: Actor, body: unknown, request?: Request): Promise<{ id: string; status: GuestStatus }> {
  if (!canRegisterGuest(actor)) throw new HttpError(403, NO_PERMISSION);
  const parsed = guestInputSchema.safeParse(body);
  if (!parsed.success) throw new HttpError(400, firstError(parsed));
  const input = parsed.data;

  // Counting, checking and writing happen one after the other for one student, so two registrations sent together cannot both pass the limit.
  return oneAtATime("guest", actor.id, async () => {
    const { tablesDB } = adminServices();
    const now = new Date();
    const { total } = await tablesDB.listRows({ ...table, queries: [Query.equal("hostId", actor.id), Query.greaterThan("createdAt", new Date(now.getTime() - GUEST_WINDOW_MS).toISOString()), Query.limit(1)] });
    const over = registrationLimitProblem(total);
    if (over) {
      await recordEvent({ type: "rate-limited", outcome: "refused", actorId: actor.id, actorRole: actor.role, targetType: "guest-visit", detail: `Daily limit of ${GUEST_REGISTRATIONS_PER_DAY} guest registrations reached.` }, request);
      throw new HttpError(429, over);
    }
    const residence = await residenceFor(actor.id);
    if (!residence) throw new HttpError(409, NO_ROOM);
    const clock = clockParts(now);
    const wrongTime = guestTimeProblem(input, clock.date, clock.time);
    if (wrongTime) throw new HttpError(400, wrongTime);

    // The roommates are the other students who live in the room today, from the stays.
    const roommates = await roommateIdsOf(actor.id, residence.roomId);
    const status = startStatus(input.overnight, roommates.length);
    const wardens = status === "waiting-warden" ? await wardenIdsOf(residence.dormitoryId) : [];
    const place = placeLabel(residence.dormitoryName, residence.roomNumber);
    const id = ID.unique();
    const at = now.toISOString();
    await inTransaction(async (transactionId) => {
      await tablesDB.createRow({
        ...table, rowId: id, transactionId, permissions: [],
        data: {
          hostId: actor.id, dormitoryId: residence.dormitoryId, roomId: residence.roomId, place, guestName: input.guestName, visitDate: input.date, fromTime: input.from, untilTime: input.until,
          overnight: input.overnight, status, roommateIds: joinIds(status === "waiting-roommate" ? roommates : []), agreedIds: "", createdAt: at,
        },
      });
      await recordEvent({ type: "guest-registered", outcome: "ok", actorId: actor.id, actorRole: actor.role, targetType: "guest-visit", targetId: id, detail: registeredDetail(input.date, input.overnight) }, request, transactionId);
      // Those who must answer are told that something waits: the day, never the guest's name.
      if (status === "waiting-roommate") {
        for (const roommateId of roommates) await notify(transactionId, roommateId, { type: "guest-asked", title: "Your roommate asks about an overnight guest", body: `For the night of ${input.date}. Open Guests to answer.`, link: STUDENT_PAGE }, at);
      } else {
        for (const wardenId of wardens) await notify(transactionId, wardenId, { type: "guest-new", title: "A guest waits for your answer", body: `${place}: on ${input.date}.`, link: WARDEN_PAGE }, at);
      }
    });
    return { id, status };
  });
}

/** What the student's page shows: their own visits, and the overnight visits of roommates they are asked about. Students only. */
export async function myGuests(actor: Actor): Promise<MyGuests> {
  if (!canRegisterGuest(actor)) throw new HttpError(403, NO_PERMISSION);
  const { tablesDB } = adminServices();
  const residence = await residenceFor(actor.id);
  const [own, asked, roommates, names] = await Promise.all([
    tablesDB.listRows({ ...table, queries: [Query.equal("hostId", actor.id), Query.orderDesc("createdAt"), Query.limit(OWN_SHOWN)] }),
    residence ? tablesDB.listRows({ ...table, queries: [Query.equal("roomId", residence.roomId), Query.equal("status", "waiting-roommate"), Query.orderAsc("visitDate"), Query.limit(50)] }) : Promise.resolve({ rows: [] }),
    residence ? roommateIdsOf(actor.id, residence.roomId) : Promise.resolve([]),
    currentNames(),
  ]);
  // The filters are applied again here: what a student gets never depends on a query alone.
  const visits = own.rows.map(toStored).filter((v) => v.hostId === actor.id).map(forHost);
  const askedOfMe: AskedOfMe[] = asked.rows.map(toStored)
    .filter((v) => v.hostId !== actor.id && isAskedRoommate(v, actor.id) && roommateProblem(v, actor.id) === null)
    .map((v) => ({ id: v.id, hostName: names.get(v.hostId) ?? null, guestName: v.guestName, visitDate: v.visitDate, from: v.fromTime, until: v.untilTime }));
  return { hasRoom: !!residence, place: residence ? placeLabel(residence.dormitoryName, residence.roomNumber) : "", roommates: roommates.length, visits, asked: askedOfMe };
}

/** The warden's board: the visits of the warden's own dormitory. Wardens only. */
export async function guestBoard(actor: Actor): Promise<GuestBoard> {
  if (!canRunGuests(actor) || !actor.dormitoryId) throw new HttpError(403, NO_PERMISSION);
  const dormitoryId = actor.dormitoryId;
  const { tablesDB } = adminServices();
  const clock = clockParts(new Date());
  const recentFrom = plusDays(clock.date, -1);
  const [recent, older, stillInside, names, dormitory] = await Promise.all([
    // Yesterday (an overnight guest leaves today), today and what is coming.
    tablesDB.listRows({ ...table, queries: [Query.equal("dormitoryId", dormitoryId), Query.greaterThanEqual("visitDate", recentFrom), Query.orderAsc("visitDate"), Query.limit(300)] }),
    tablesDB.listRows({ ...table, queries: [Query.equal("dormitoryId", dormitoryId), Query.lessThan("visitDate", recentFrom), Query.orderDesc("visitDate"), Query.limit(20)] }),
    // A guest who was never checked out stays on the board, however long ago the visit was.
    tablesDB.listRows({ ...table, queries: [Query.equal("dormitoryId", dormitoryId), Query.isNotNull("checkedInAt"), Query.isNull("checkedOutAt"), Query.limit(100)] }),
    currentNames(),
    usableDormitory(dormitoryId),
  ]);
  const byId = new Map<string, Stored>();
  for (const row of [...recent.rows, ...older.rows, ...stillInside.rows]) {
    const visit = toStored(row);
    // The filter is applied again here: a warden never gets a visit of another dormitory.
    if (visit.dormitoryId === dormitoryId) byId.set(visit.id, visit);
  }
  const visits: WardenGuest[] = [...byId.values()].map((v) => ({
    // Names and the room, never the ID of an account or an e-mail address.
    id: v.id, hostName: names.get(v.hostId) ?? null, place: v.place, guestName: v.guestName, visitDate: v.visitDate, from: v.fromTime, until: v.untilTime, overnight: v.overnight,
    status: v.status, refusedBy: v.refusedBy, reason: v.reason, checkedInAt: v.checkedInAt, checkedOutAt: v.checkedOutAt, createdAt: v.createdAt, late: shouldHaveLeft(v, clock.date, clock.time),
  }));
  return { dormitory: dormitory?.name ?? "", today: clock.date, visits };
}

/**
 * Do one thing with one visit. Body: { action }, and a reason with
 * "refuse". A student may agree or not agree as a roommate who was asked,
 * and cancel their own visit. The warden of the dormitory may approve,
 * refuse, check in and check out.
 */
export async function actOnGuest(actor: Actor, visitId: string, body: unknown, request?: Request): Promise<{ status: GuestStatus; checkedInAt: string | null; checkedOutAt: string | null }> {
  if (!canRegisterGuest(actor) && !canRunGuests(actor)) throw new HttpError(403, NO_PERMISSION);
  if (!isId(visitId)) throw new HttpError(404, NOT_FOUND);
  const parsed = guestActionSchema.safeParse(body);
  if (!parsed.success) throw new HttpError(400, firstError(parsed));
  const act = parsed.data;
  if (!mayUseGuestAction(actor, act.action)) throw new HttpError(403, NO_PERMISSION);

  // One change at a time for one visit, so two answers sent together cannot both be written.
  return oneAtATime("guest-visit", visitId, async () => {
    const { tablesDB } = adminServices();
    const row = await tablesDB.getRow({ ...table, rowId: visitId }).catch(() => null);
    if (!row) throw new HttpError(404, NOT_FOUND);
    const visit = toStored(row);
    const now = new Date();
    const at = now.toISOString();
    const base = { actorId: actor.id, actorRole: actor.role, targetType: "guest-visit", targetId: visit.id, outcome: "ok" as const };

    if (act.action === "cancel") {
      // Only the host cancels. Somebody else's visit is "not found".
      if (visit.hostId !== actor.id) throw new HttpError(404, NOT_FOUND);
      const problem = cancelProblem(visit);
      if (problem) throw new HttpError(409, problem);
      await inTransaction(async (transactionId) => {
        await tablesDB.updateRow({ ...table, rowId: visit.id, transactionId, data: { status: "cancelled", decidedAt: at, decidedById: actor.id } });
        await recordEvent({ ...base, type: "guest-answered", detail: answeredDetail("cancel", visit.visitDate) }, request, transactionId);
      });
      return { status: "cancelled", checkedInAt: null, checkedOutAt: null };
    }

    if (act.action === "agree" || act.action === "disagree") {
      // Only a roommate who was asked answers; for anybody else the visit is "not found".
      if (visit.hostId === actor.id || !isAskedRoommate(visit, actor.id)) throw new HttpError(404, NOT_FOUND);
      const problem = roommateProblem(visit, actor.id);
      if (problem) throw new HttpError(409, problem);
      const event = { ...base, type: "guest-answered" as const, subjectId: visit.hostId, detail: answeredDetail(act.action, visit.visitDate) };
      if (act.action === "disagree") {
        await inTransaction(async (transactionId) => {
          await tablesDB.updateRow({ ...table, rowId: visit.id, transactionId, data: { status: "refused", refusedBy: "roommate", decidedAt: at, decidedById: actor.id } });
          await recordEvent(event, request, transactionId);
          await notify(transactionId, visit.hostId, { type: "guest-refused", title: "Your overnight guest cannot come", body: `A roommate did not agree to the night of ${visit.visitDate}.`, link: STUDENT_PAGE }, at);
        });
        return { status: "refused", checkedInAt: null, checkedOutAt: null };
      }
      const next = afterAgreement(visit, actor.id);
      const wardens = next.status === "waiting-warden" ? await wardenIdsOf(visit.dormitoryId) : [];
      await inTransaction(async (transactionId) => {
        await tablesDB.updateRow({ ...table, rowId: visit.id, transactionId, data: { agreedIds: joinIds(next.agreedIds), status: next.status } });
        await recordEvent(event, request, transactionId);
        for (const wardenId of wardens) await notify(transactionId, wardenId, { type: "guest-new", title: "A guest waits for your answer", body: `${visit.place}: on ${visit.visitDate}, overnight.`, link: WARDEN_PAGE }, at);
      });
      return { status: next.status, checkedInAt: null, checkedOutAt: null };
    }

    // The warden's part. A visit of another dormitory is "not found".
    if (!actor.dormitoryId || visit.dormitoryId !== actor.dormitoryId) throw new HttpError(404, NOT_FOUND);
    const problem = wardenProblem(visit, act.action, clockParts(now).date);
    if (problem) throw new HttpError(409, problem);
    const since = new Date(now.getTime() - GUEST_MARK_WINDOW_MS).toISOString();
    const { total } = await tablesDB.listRows({
      ...eventTable, queries: [Query.equal("type", ["guest-decided", "guest-checked"]), Query.equal("actorId", actor.id), Query.greaterThan("createdAt", since), Query.limit(1)],
    });
    const over = markLimitProblem(total);
    if (over) {
      await recordEvent({ type: "rate-limited", outcome: "refused", actorId: actor.id, actorRole: actor.role, targetType: "guest-visit", detail: `Hourly limit of ${GUEST_MARKS_PER_HOUR} answers and marks for guests reached.` }, request);
      throw new HttpError(429, over);
    }

    if (act.action === "approve" || act.action === "refuse") {
      const refused = act.action === "refuse";
      await inTransaction(async (transactionId) => {
        await tablesDB.updateRow({
          ...table, rowId: visit.id, transactionId,
          data: refused ? { status: "refused", refusedBy: "warden", reason: act.reason, decidedAt: at, decidedById: actor.id } : { status: "approved", decidedAt: at, decidedById: actor.id },
        });
        await recordEvent({ ...base, type: "guest-decided", subjectId: visit.hostId, detail: decidedDetail(act.action, visit.visitDate) }, request, transactionId);
        // The host is told that an answer came; a reason is read on their own page.
        await notify(transactionId, visit.hostId, refused
          ? { type: "guest-refused", title: "Your guest was refused", body: `The visit of ${visit.visitDate}. Open Guests to read the reason.`, link: STUDENT_PAGE }
          : { type: "guest-approved", title: "Your guest was approved", body: `The visit of ${visit.visitDate}. The warden checks the guest in at the door.`, link: STUDENT_PAGE }, at);
      });
      return { status: refused ? "refused" : "approved", checkedInAt: null, checkedOutAt: null };
    }

    const checkIn = act.action === "check-in";
    await inTransaction(async (transactionId) => {
      await tablesDB.updateRow({ ...table, rowId: visit.id, transactionId, data: checkIn ? { checkedInAt: at, checkedInById: actor.id } : { checkedOutAt: at, checkedOutById: actor.id } });
      await recordEvent({ ...base, type: "guest-checked", subjectId: visit.hostId, detail: doorDetail(act.action, visit.visitDate) }, request, transactionId);
    });
    return { status: visit.status, checkedInAt: checkIn ? at : visit.checkedInAt, checkedOutAt: checkIn ? null : at };
  });
}
