/**
 * Events for students on the server (lib/dorm-events.ts): proposing,
 * making, answering and cancelling an event, the places, the two lists, and
 * the reminder of the day before. Server only.
 *
 * Who the caller is, their role and the dormitory they live in or run come
 * from the server's own records; the form gives only the name, the text, the
 * place in the building, the day, the times and the number of places. A
 * student gets the published events of their own dormitory and their own
 * proposals, without the ID of any account and without the names of the
 * others who come. A warden gets the events of the dormitory they run, an
 * administrator those of every dormitory. An event of another dormitory is
 * "not found".
 *
 * An event is never deleted. Each change, its entry in the security event
 * log and the notifications are written in one transaction. Places are
 * taken and given back one at a time for one event (a lock row), so the
 * last place cannot be taken twice.
 */
import { createHash } from "node:crypto";
import { ID, Query } from "node-appwrite";
import { adminServices } from "../appwrite/server";
import { DATABASE_ID, TABLES } from "../appwrite/config";
import type { Actor } from "../access";
import {
  EVENT_PAST_SHOWN, EVENT_PROPOSALS_PER_DAY, EVENT_PROPOSAL_WINDOW_MS, EVENT_STAFF_CHANGES_PER_HOUR, EVENT_STAFF_WINDOW_MS, EVENT_STATUSES,
  canProposeEvent, canRunEvents, createdDetail, decidedEventDetail, eventActionSchema, eventClock, eventMoments, eventProposalSchema, giveBackProblem,
  hasEnded, mayUseEventAction, organiserDetail, proposalLimitProblem, proposedDetail, reminderDue, reminderWindow, runsDormitory, staffEventSchema, staffLimitProblem,
  staffProblem, takeProblem, withdrawProblem,
  type EventStatus, type MyProposal, type StaffEvent, type StaffEvents, type StudentEvent, type StudentEvents,
} from "../dorm-events";
import { firstError } from "../maintenance";
import { inChunks } from "../office-notices";
import { residenceFor } from "./accommodation";
import { isEventOrganiser } from "./community-roles";
import { allRows } from "./dormitory-people";
import { recordEvent } from "./events";
import { HttpError } from "./http";
import { oneAtATime } from "./limiter";
import { currentNames } from "./names";
import { administratorIds, notify } from "./notifications";
import { inTransaction } from "./transaction";
import { dormitoryNames, usableDormitory, wardenIdsOf } from "./wardens";

const table = { databaseId: DATABASE_ID, tableId: TABLES.dormEvents };
const placeTable = { databaseId: DATABASE_ID, tableId: TABLES.eventPlaces };
const eventTable = { databaseId: DATABASE_ID, tableId: TABLES.securityEvents };
const NOT_FOUND = "Event not found.";
const NO_PERMISSION = "You do not have permission to do this.";
const NO_ROOM = "You need a room in a dormitory to propose an event.";
/** Where a notification about an event leads. */
const STUDENT_PAGE = "/student/events";
const WARDEN_PAGE = "/warden/events";
const ADMIN_PAGE = "/admin/student-events";
const isId = (value: string) => /^[A-Za-z0-9._-]{1,36}$/.test(value);
/** The row of one student's place at one event: made from both, so there is at most one. */
export const placeRowId = (eventId: string, studentId: string): string => createHash("sha256").update(`event-place:${eventId}:${studentId}`).digest("hex").slice(0, 32);

type Stored = {
  id: string; dormitoryId: string; title: string; description: string; place: string; startsAt: string; endsAt: string; capacity: number | null;
  status: EventStatus; proposedById: string; proposedByRole: string; reason: string | null; remindedAt: string | null; createdAt: string;
};

// eslint-disable-next-line @typescript-eslint/no-explicit-any
const toStored = (row: any): Stored => ({
  id: row.$id, dormitoryId: row.dormitoryId, title: row.title, description: row.description, place: row.place,
  // The database gives "+00:00"; the pages and the rules compare text, so every moment is written the same way.
  startsAt: new Date(row.startsAt).toISOString(), endsAt: new Date(row.endsAt).toISOString(),
  capacity: typeof row.capacity === "number" ? row.capacity : null,
  // A status the list does not know is shown as cancelled: nothing can then be done with the event.
  status: ((EVENT_STATUSES as readonly string[]).includes(row.status) ? row.status : "cancelled") as EventStatus,
  proposedById: row.proposedById, proposedByRole: row.proposedByRole ?? "", reason: row.reason ?? null, remindedAt: row.remindedAt ?? null, createdAt: row.createdAt,
});

/** The places that are taken now (not given back) at these events, by event. */
async function takenPlaces(eventIds: readonly string[]): Promise<Map<string, string[]>> {
  const taken = new Map<string, string[]>();
  if (eventIds.length === 0) return taken;
  const rows = await allRows(TABLES.eventPlaces, [Query.equal("eventId", [...eventIds]), Query.isNull("givenBackAt")]);
  for (const row of rows) {
    if (row.givenBackAt) continue;
    taken.set(row.eventId, [...(taken.get(row.eventId) ?? []), row.studentId]);
  }
  return taken;
}

/** Who is told about a new proposal: the wardens of the dormitory, or the administrators when it has none. */
async function answerersOf(dormitoryId: string): Promise<{ ids: string[]; link: string }> {
  const wardens = await wardenIdsOf(dormitoryId);
  if (wardens.length > 0) return { ids: wardens, link: WARDEN_PAGE };
  return { ids: await administratorIds().catch(() => []), link: ADMIN_PAGE };
}

/** Propose an event in the student's own dormitory. Students only. */
export async function proposeEvent(actor: Actor, body: unknown, request?: Request): Promise<{ id: string; status: EventStatus }> {
  if (!canProposeEvent(actor)) throw new HttpError(403, NO_PERMISSION);
  const parsed = eventProposalSchema.safeParse(body);
  if (!parsed.success) throw new HttpError(400, firstError(parsed));
  const input = parsed.data;

  // Counting, checking and writing happen one after the other for one student, so two proposals sent together cannot both pass the limit.
  return oneAtATime("dorm-event", actor.id, async () => {
    const { tablesDB } = adminServices();
    const now = new Date();
    const { total } = await tablesDB.listRows({ ...table, queries: [Query.equal("proposedById", actor.id), Query.greaterThan("createdAt", new Date(now.getTime() - EVENT_PROPOSAL_WINDOW_MS).toISOString()), Query.limit(1)] });
    const over = proposalLimitProblem(total);
    if (over) {
      await recordEvent({ type: "rate-limited", outcome: "refused", actorId: actor.id, actorRole: actor.role, targetType: "dorm-event", detail: `Daily limit of ${EVENT_PROPOSALS_PER_DAY} event proposals reached.` }, request);
      throw new HttpError(429, over);
    }
    const residence = await residenceFor(actor.id);
    if (!residence) throw new HttpError(409, NO_ROOM);
    const moments = eventMoments(input, now);
    if ("problem" in moments) throw new HttpError(400, moments.problem);
    const answerers = await answerersOf(residence.dormitoryId);
    // An approved event organiser needs no review (decision D7, lib/community-roles.ts). Read from the table of roles, never from the request.
    const organiser = await isEventOrganiser(actor.id);
    const id = ID.unique();
    const at = now.toISOString();
    await inTransaction(async (transactionId) => {
      await tablesDB.createRow({
        ...table, rowId: id, transactionId, permissions: [],
        data: {
          dormitoryId: residence.dormitoryId, title: input.title, description: input.description, place: input.place, startsAt: moments.startsAt.toISOString(), endsAt: moments.endsAt.toISOString(),
          capacity: input.capacity, status: "proposed", proposedById: actor.id, proposedByRole: "student", createdAt: at,
          ...(organiser ? { status: "published", decidedAt: at, decidedById: actor.id } : {}),
        },
      });
      await recordEvent({ type: "event-proposed", outcome: "ok", actorId: actor.id, actorRole: actor.role, targetType: "dorm-event", targetId: id, detail: organiser ? organiserDetail(input.date) : proposedDetail(input.date) }, request, transactionId);
      // The warden and the administrators still hear of it: they can cancel a published event with a reason.
      for (const userId of answerers.ids) {
        await notify(transactionId, userId, organiser
          ? { type: "event-published", title: "An event organiser published an event", body: `${input.title}, on ${input.date}. Open Events to see it.`, link: answerers.link }
          : { type: "event-proposed", title: "A student proposes an event", body: `${input.title}, on ${input.date}. Open Events to answer.`, link: answerers.link }, at);
      }
    });
    return { id, status: organiser ? "published" : "proposed" };
  });
}

/** Refuse a change of staff beyond the hourly limit. */
async function checkStaffLimit(actor: Actor, request?: Request): Promise<void> {
  const since = new Date(Date.now() - EVENT_STAFF_WINDOW_MS).toISOString();
  const { total } = await adminServices().tablesDB.listRows({
    ...eventTable, queries: [Query.equal("type", ["event-made", "event-decided"]), Query.equal("actorId", actor.id), Query.greaterThan("createdAt", since), Query.limit(1)],
  });
  const over = staffLimitProblem(total);
  if (over) {
    await recordEvent({ type: "rate-limited", outcome: "refused", actorId: actor.id, actorRole: actor.role, targetType: "dorm-event", detail: `Hourly limit of ${EVENT_STAFF_CHANGES_PER_HOUR} events and answers reached.` }, request);
    throw new HttpError(429, over);
  }
}

/** Make an event that is published at once. A warden makes it in their own dormitory; an administrator names one. */
export async function makeEvent(actor: Actor, body: unknown, request?: Request): Promise<{ id: string; status: EventStatus }> {
  if (!canRunEvents(actor)) throw new HttpError(403, NO_PERMISSION);
  const parsed = staffEventSchema.safeParse(body);
  if (!parsed.success) throw new HttpError(400, firstError(parsed));
  const input = parsed.data;
  // A warden's dormitory is the one on their own record; whatever the form says is not used.
  const dormitoryId = actor.role === "warden" ? actor.dormitoryId! : (input.dormitoryId ?? "");
  if (actor.role === "admin" && !dormitoryId) throw new HttpError(400, "Choose the dormitory of the event.");
  if (!(await usableDormitory(dormitoryId))) throw new HttpError(400, "Choose a dormitory that is in use.");

  return oneAtATime("dorm-event", actor.id, async () => {
    await checkStaffLimit(actor, request);
    const now = new Date();
    const moments = eventMoments(input, now);
    if ("problem" in moments) throw new HttpError(400, moments.problem);
    const id = ID.unique();
    const at = now.toISOString();
    await inTransaction(async (transactionId) => {
      await adminServices().tablesDB.createRow({
        ...table, rowId: id, transactionId, permissions: [],
        data: {
          dormitoryId, title: input.title, description: input.description, place: input.place, startsAt: moments.startsAt.toISOString(), endsAt: moments.endsAt.toISOString(),
          capacity: input.capacity, status: "published", proposedById: actor.id, proposedByRole: actor.role, decidedAt: at, decidedById: actor.id, createdAt: at,
        },
      });
      await recordEvent({ type: "event-made", outcome: "ok", actorId: actor.id, actorRole: actor.role, targetType: "dorm-event", targetId: id, detail: createdDetail(input.date) }, request, transactionId);
    });
    return { id, status: "published" };
  });
}

/** What the student's page shows: the published events of their dormitory that have not ended, and their own proposals. Students only. */
export async function studentEvents(actor: Actor): Promise<StudentEvents> {
  if (!canProposeEvent(actor)) throw new HttpError(403, NO_PERMISSION);
  const { tablesDB } = adminServices();
  const now = new Date();
  const residence = await residenceFor(actor.id);
  const [open, own] = await Promise.all([
    residence
      ? tablesDB.listRows({ ...table, queries: [Query.equal("dormitoryId", residence.dormitoryId), Query.equal("status", "published"), Query.greaterThan("endsAt", now.toISOString()), Query.orderAsc("startsAt"), Query.limit(100)] })
      : Promise.resolve({ rows: [] }),
    tablesDB.listRows({ ...table, queries: [Query.equal("proposedById", actor.id), Query.orderDesc("createdAt"), Query.limit(EVENT_PAST_SHOWN)] }),
  ]);
  // The filters are applied again here: what a student gets never depends on a query alone.
  const published = open.rows.map(toStored).filter((e) => residence && e.dormitoryId === residence.dormitoryId && e.status === "published" && !hasEnded(e, now));
  const taken = await takenPlaces(published.map((e) => e.id));
  const events: StudentEvent[] = published.map((e) => {
    const holders = taken.get(e.id) ?? [];
    const mine = holders.includes(actor.id);
    return {
      id: e.id, title: e.title, description: e.description, place: e.place, startsAt: e.startsAt, endsAt: e.endsAt, capacity: e.capacity, taken: holders.length,
      mine, canTake: takeProblem(e, holders.length, mine, now) === null, canGiveBack: giveBackProblem(e, mine, now) === null,
    };
  });
  const proposals: MyProposal[] = own.rows.map(toStored).filter((e) => e.proposedById === actor.id)
    .map((e) => ({ id: e.id, title: e.title, startsAt: e.startsAt, endsAt: e.endsAt, status: e.status, reason: e.reason, canWithdraw: withdrawProblem(e) === null }));
  return { hasRoom: !!residence, dormitory: residence?.dormitoryName ?? "", events, proposals };
}

/** What the staff page shows: the events of the warden's own dormitory, or of every dormitory for an administrator. */
export async function staffEvents(actor: Actor): Promise<StaffEvents> {
  if (!canRunEvents(actor)) throw new HttpError(403, NO_PERMISSION);
  const { tablesDB } = adminServices();
  const now = new Date();
  const scope = actor.role === "warden" ? [Query.equal("dormitoryId", actor.dormitoryId!)] : [];
  const [coming, older, names, dormitories] = await Promise.all([
    tablesDB.listRows({ ...table, queries: [...scope, Query.greaterThan("endsAt", now.toISOString()), Query.orderAsc("startsAt"), Query.limit(300)] }),
    tablesDB.listRows({ ...table, queries: [...scope, Query.lessThanEqual("endsAt", now.toISOString()), Query.orderDesc("startsAt"), Query.limit(EVENT_PAST_SHOWN)] }),
    currentNames(),
    dormitoryNames(),
  ]);
  const byId = new Map<string, Stored>();
  for (const row of [...coming.rows, ...older.rows]) {
    const event = toStored(row);
    // The filter is applied again here: a warden never gets an event of another dormitory.
    if (runsDormitory(actor, event.dormitoryId)) byId.set(event.id, event);
  }
  const taken = await takenPlaces([...byId.keys()]);
  const events: StaffEvent[] = [...byId.values()].map((e) => ({
    id: e.id, dormitory: dormitories.get(e.dormitoryId) ?? "", title: e.title, description: e.description, place: e.place, startsAt: e.startsAt, endsAt: e.endsAt,
    capacity: e.capacity, taken: (taken.get(e.id) ?? []).length, status: e.status, reason: e.reason,
    // The name of the person who proposed or made it, never the ID of the account.
    proposedBy: names.get(e.proposedById) ?? null, proposedByRole: e.proposedByRole, createdAt: e.createdAt,
  }));
  const own = actor.role === "warden" ? [...dormitories].filter(([id]) => id === actor.dormitoryId) : [...dormitories];
  return { dormitories: own.map(([id, name]) => ({ id, name })), events };
}

/**
 * Do one thing with one event. Body: { action }, and a reason with
 * "refuse" and "cancel". A student of the dormitory may "take" a place and
 * "give-back" their place, and "withdraw" their own proposal. The warden of
 * the dormitory and an administrator may "publish", "refuse" and "cancel".
 */
export async function actOnEvent(actor: Actor, eventId: string, body: unknown, request?: Request): Promise<{ status: EventStatus; taken: number; mine: boolean }> {
  if (!canProposeEvent(actor) && !canRunEvents(actor)) throw new HttpError(403, NO_PERMISSION);
  if (!isId(eventId)) throw new HttpError(404, NOT_FOUND);
  const parsed = eventActionSchema.safeParse(body);
  if (!parsed.success) throw new HttpError(400, firstError(parsed));
  const act = parsed.data;
  if (!mayUseEventAction(actor, act.action)) throw new HttpError(403, NO_PERMISSION);

  // One change at a time for one event: two students cannot take the last place together, and two answers cannot both be written.
  return oneAtATime("dorm-event-change", eventId, async () => {
    const { tablesDB } = adminServices();
    const row = await tablesDB.getRow({ ...table, rowId: eventId }).catch((err) => {
      if ((err as { code?: number })?.code === 404) return null;
      throw err;
    });
    if (!row) throw new HttpError(404, NOT_FOUND);
    const event = toStored(row);
    const now = new Date();
    const at = now.toISOString();
    const day = eventClock(event).date;

    if (act.action === "take" || act.action === "give-back") {
      // Only a student who lives in the dormitory of a published event sees it; for anybody else it is "not found".
      const residence = await residenceFor(actor.id);
      if (!residence || residence.dormitoryId !== event.dormitoryId || (event.status !== "published" && event.status !== "cancelled")) throw new HttpError(404, NOT_FOUND);
      const holders = (await takenPlaces([event.id])).get(event.id) ?? [];
      const mine = holders.includes(actor.id);
      const rowId = placeRowId(event.id, actor.id);
      if (act.action === "take") {
        const problem = takeProblem(event, holders.length, mine, now);
        if (problem) throw new HttpError(409, problem);
        const existing = await tablesDB.getRow({ ...placeTable, rowId }).catch(() => null);
        if (existing) await tablesDB.updateRow({ ...placeTable, rowId, data: { takenAt: at, givenBackAt: null } });
        else await tablesDB.createRow({ ...placeTable, rowId, permissions: [], data: { eventId: event.id, studentId: actor.id, takenAt: at } });
        return { status: event.status, taken: holders.length + 1, mine: true };
      }
      const problem = giveBackProblem(event, mine, now);
      if (problem) throw new HttpError(409, problem);
      await tablesDB.updateRow({ ...placeTable, rowId, data: { givenBackAt: at } });
      return { status: event.status, taken: Math.max(0, holders.length - 1), mine: false };
    }

    const base = { actorId: actor.id, actorRole: actor.role, targetType: "dorm-event", targetId: event.id, outcome: "ok" as const };
    if (act.action === "withdraw") {
      // Only the student who proposed it withdraws it. Somebody else's proposal is "not found".
      if (event.proposedById !== actor.id) throw new HttpError(404, NOT_FOUND);
      const problem = withdrawProblem(event);
      if (problem) throw new HttpError(409, problem);
      await inTransaction(async (transactionId) => {
        await tablesDB.updateRow({ ...table, rowId: event.id, transactionId, data: { status: "cancelled", decidedAt: at, decidedById: actor.id } });
        await recordEvent({ ...base, type: "event-decided", detail: decidedEventDetail("withdraw", day) }, request, transactionId);
      });
      return { status: "cancelled", taken: 0, mine: false };
    }

    // The part of staff. An event of a dormitory the caller does not run is "not found".
    if (!runsDormitory(actor, event.dormitoryId)) throw new HttpError(404, NOT_FOUND);
    const problem = staffProblem(event, act.action, now);
    if (problem) throw new HttpError(409, problem);
    await checkStaffLimit(actor, request);
    const holders = act.action === "cancel" ? ((await takenPlaces([event.id])).get(event.id) ?? []) : [];
    const status: EventStatus = act.action === "publish" ? "published" : act.action === "refuse" ? "refused" : "cancelled";
    // Everybody with a place is told that a published event will not take place, and the student who proposed it.
    const told = act.action === "cancel" ? [...new Set([...holders, ...(event.proposedByRole === "student" ? [event.proposedById] : [])])] : [];
    const cancelled = { type: "event-cancelled", title: "An event is cancelled", body: `${event.title}, on ${day}. Open Events to read the reason.`, link: STUDENT_PAGE };
    // The change, its line in the log and the first notifications are one transaction; more than one chunk of people are told in further ones.
    const [first, ...rest] = inChunks(told);
    await inTransaction(async (transactionId) => {
      await tablesDB.updateRow({
        ...table, rowId: event.id, transactionId,
        data: act.action === "publish" ? { status, decidedAt: at, decidedById: actor.id } : { status, decidedAt: at, decidedById: actor.id, reason: act.reason },
      });
      await recordEvent({ ...base, type: "event-decided", subjectId: event.proposedByRole === "student" ? event.proposedById : undefined, detail: decidedEventDetail(act.action, day) }, request, transactionId);
      // The student who proposed it is told the answer; the reason is read on their own page.
      if (event.proposedByRole === "student" && act.action !== "cancel") {
        await notify(transactionId, event.proposedById, act.action === "publish"
          ? { type: "event-published", title: "Your event is published", body: `${event.title}, on ${day}.`, link: STUDENT_PAGE }
          : { type: "event-refused", title: "Your event was not published", body: `${event.title}. Open Events to read the reason.`, link: STUDENT_PAGE }, at);
      }
      for (const userId of first ?? []) await notify(transactionId, userId, cancelled, at);
    });
    for (const chunk of rest) await inTransaction(async (transactionId) => { for (const userId of chunk) await notify(transactionId, userId, cancelled, at); });
    return { status, taken: holders.length, mine: false };
  });
}

/**
 * The reminders of the daily job: everybody with a place at a published
 * event that starts tomorrow (on the dormitory's clock) gets one
 * notification. The event is marked as reminded in the same transaction,
 * so a second run of the job on the same day sends nothing. Returns how
 * many events were reminded about.
 */
export async function sendEventReminders(now: Date = new Date()): Promise<number> {
  const window = reminderWindow(now);
  const due = (await allRows(TABLES.dormEvents, [Query.equal("status", "published"), Query.isNull("remindedAt"), Query.greaterThanEqual("startsAt", window.from), Query.lessThan("startsAt", window.until)]))
    .map(toStored).filter((e) => reminderDue(e, now));
  if (due.length === 0) return 0;
  const taken = await takenPlaces(due.map((e) => e.id));
  const at = now.toISOString();
  for (const event of due) {
    const clock = eventClock(event);
    const reminder = { type: "event-reminder", title: "An event is tomorrow", body: `${event.title}, ${clock.from} to ${clock.until}, ${event.place}.`, link: STUDENT_PAGE };
    // The mark and the first chunk of reminders are one transaction, so a second run of the job does not remind twice.
    const [first, ...rest] = inChunks(taken.get(event.id) ?? []);
    await inTransaction(async (transactionId) => {
      await adminServices().tablesDB.updateRow({ ...table, rowId: event.id, transactionId, data: { remindedAt: at } });
      for (const userId of first ?? []) await notify(transactionId, userId, reminder, at);
    });
    for (const chunk of rest) await inTransaction(async (transactionId) => { for (const userId of chunk) await notify(transactionId, userId, reminder, at); });
  }
  return due.length;
}
