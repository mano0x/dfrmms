/**
 * Notices of the dormitory office on the server (lib/office-notices.ts):
 * publishing one, saving a draft, editing one, sending one as a
 * notification, removing one, the administrator's list, and the banners a
 * student sees. Server only.
 *
 * Who the caller is, and for a student which dormitory they live in, come
 * from the server's own records. A student is sent only the notices that
 * are active now and are for all dormitories or for their own, without the
 * name of the administrator who wrote them. A draft is sent to no student.
 *
 * A notice is never deleted. Removing sets a mark, who did it and a
 * reason. An edit keeps when and by whom, and is written to the security
 * event log by the names of the parts that changed (since Group E of the
 * order of 2026-12-07; before that a notice was never changed).
 */
import { ID, Query } from "node-appwrite";
import { adminServices } from "../appwrite/server";
import { DATABASE_ID, TABLES } from "../appwrite/config";
import type { Actor } from "../access";
import {
  NOTICES_PER_HOUR, NOTICE_CHANGES_PER_HOUR, NOTICE_WINDOW_MS, bannersFor, canManageNotices, canReadNotices, editProblem, editedTimes, inChunks, noticeChangeDetail,
  noticeChangeLimitProblem, noticeChangedParts, noticeInputSchema, noticeLimitProblem, noticeNotification, noticeReceivers, noticeState, noticeTimes, notifyProblem, removeProblem,
  removeReasonSchema, sortForOffice, type NoticeBanner, type NoticeFacts, type NoticeType, type OfficeNotice,
} from "../office-notices";
import { allResidences, residenceFor } from "./accommodation";
import { recordEvent } from "./events";
import { HttpError } from "./http";
import { oneAtATime } from "./limiter";
import { currentNames } from "./names";
import { notify } from "./notifications";
import { inTransaction } from "./transaction";
import { dormitoryNames } from "./wardens";

const table = { databaseId: DATABASE_ID, tableId: TABLES.officeNotices };
const eventTable = { databaseId: DATABASE_ID, tableId: TABLES.securityEvents };
const NOT_FOUND = "Notice not found.";
const CHANGE_TARGET = "office-notice";
const isId = (value: string) => /^[A-Za-z0-9._-]{1,36}$/.test(value);

type Stored = NoticeFacts & { id: string; title: string; message: string; type: NoticeType; createdAt: string; createdById: string; draft: boolean; editedAt: string | null; notifiedAt: string | null };

// eslint-disable-next-line @typescript-eslint/no-explicit-any
const toStored = (row: any): Stored => ({
  id: row.$id, title: row.title, message: row.message, type: row.type, dormitoryId: row.dormitoryId ?? null,
  startsAt: row.startsAt, endsAt: row.endsAt ?? null, removedAt: row.removedAt ?? null, createdAt: row.createdAt, createdById: row.createdById,
  draft: row.draft === true, editedAt: row.editedAt ?? null, notifiedAt: row.notifiedAt ?? null,
});

function requireAdmin(actor: Actor) {
  if (!canManageNotices(actor)) throw new HttpError(403, "You do not have permission to do this.");
}

/** Every notice that was not removed, newest first. A dormitory office has tens of them, not thousands. */
async function keptNotices(): Promise<Stored[]> {
  const { rows } = await adminServices().tablesDB.listRows({ ...table, queries: [Query.isNull("removedAt"), Query.orderDesc("createdAt"), Query.limit(200)] });
  return rows.map(toStored);
}

/** The administrator's list: what is shown now, what is coming, the drafts and what is over, with who wrote each one. Removed notices are not listed. */
export async function listNotices(actor: Actor, now: Date = new Date()): Promise<{ notices: OfficeNotice[] }> {
  requireAdmin(actor);
  const [stored, names, dormitories] = await Promise.all([keptNotices(), currentNames(), dormitoryNames()]);
  return {
    notices: sortForOffice(stored, now).map((n) => ({
      id: n.id, title: n.title, message: n.message, type: n.type, dormitoryId: n.dormitoryId, dormitoryName: n.dormitoryId ? dormitories.get(n.dormitoryId) ?? null : null,
      startsAt: n.startsAt, endsAt: n.endsAt, createdAt: n.createdAt, authorName: names.get(n.createdById) ?? null, state: noticeState(n, now),
      editedAt: n.editedAt, notifiedAt: n.notifiedAt,
    })),
  };
}

/** The banners for the student who asks: the active notices for all dormitories or for the one they live in today. A draft is never among them. */
export async function bannersForStudent(actor: Actor, now: Date = new Date()): Promise<{ banners: NoticeBanner[] }> {
  if (!canReadNotices(actor)) throw new HttpError(403, "You do not have permission to do this.");
  // Where the student lives comes from their allocation, never from the request. An administrator has no dormitory: they see what is for all.
  const dormitoryId = actor.role === "student" ? (await residenceFor(actor.id))?.dormitoryId ?? null : null;
  const shown = bannersFor(await keptNotices(), dormitoryId, now);
  return { banners: shown.map((n) => ({ id: n.id, title: n.title, message: n.message, type: n.type, startsAt: n.startsAt, endsAt: n.endsAt })) };
}

/**
 * Send a published notice to the students it is for, as a notification in
 * the application: everybody who lives in its dormitory today, or in any
 * dormitory. Who they are is read from the allocations, never from the
 * request. The mark "sent" and the entry in the security event log are
 * written with the first notifications, so a second press sends nothing.
 * Returns how many students were told.
 */
async function sendAsNotification(notice: { id: string; title: string; message: string; dormitoryId: string | null }, at: string, log: (transactionId: string, told: number) => Promise<unknown>): Promise<number> {
  const residences = await allResidences();
  const receivers = noticeReceivers([...residences].map(([userId, residence]) => ({ userId, dormitoryId: residence.dormitoryId })), notice.dormitoryId);
  const message = noticeNotification(notice);
  const chunks = inChunks(receivers);
  // Also with nobody to tell, the notice is marked: it was sent to everybody it is for.
  if (chunks.length === 0) chunks.push([]);
  let first = true;
  for (const chunk of chunks) {
    const marks = first;
    await inTransaction(async (transactionId) => {
      if (marks) {
        await adminServices().tablesDB.updateRow({ ...table, rowId: notice.id, transactionId, data: { notifiedAt: at } });
        await log(transactionId, receivers.length);
      }
      for (const userId of chunk) await notify(transactionId, userId, message, at);
    });
    first = false;
  }
  return receivers.length;
}

/**
 * Publish a notice, or save it as a draft. Body: { title, message, type,
 * dormitoryId?, startsAt?, endsAt?, draft?, notify? }, the times as the
 * dormitory's clock shows them. A draft is shown to no student. With
 * "notify" the students it is for also get a notification.
 */
export async function publishNotice(actor: Actor, body: unknown, request?: Request): Promise<{ id: string; told: number | null }> {
  requireAdmin(actor);
  const parsed = noticeInputSchema.safeParse(body);
  if (!parsed.success) throw new HttpError(400, parsed.error.issues[0]?.message ?? "Invalid request.");
  const input = parsed.data;
  const now = new Date();
  const timed = noticeTimes(input, now);
  if (!timed.ok) throw new HttpError(400, timed.problem);
  const content = { startsAt: timed.times.startsAt.toISOString(), endsAt: timed.times.endsAt?.toISOString() ?? null, draft: input.draft };
  if (input.notify) {
    const refused = notifyProblem(content, now);
    if (refused) throw new HttpError(400, refused);
  }
  // The dormitory must be one that exists: the list of the server, not a value the page sent.
  if (input.dormitoryId && !(await dormitoryNames()).has(input.dormitoryId)) throw new HttpError(400, "Choose a dormitory from the list.");

  // Counting and writing happen one after the other for one administrator, so two requests sent together cannot both pass the limit.
  return oneAtATime("office-notice", actor.id, async () => {
    const since = new Date(now.getTime() - NOTICE_WINDOW_MS).toISOString();
    const { total } = await adminServices().tablesDB.listRows({ ...table, queries: [Query.equal("createdById", actor.id), Query.greaterThan("createdAt", since), Query.limit(1)] });
    const over = noticeLimitProblem(total);
    if (over) {
      await recordEvent({ type: "rate-limited", outcome: "refused", actorId: actor.id, actorRole: actor.role, targetType: "office-notice", detail: `Hourly limit of ${NOTICES_PER_HOUR} notices reached.` }, request);
      throw new HttpError(429, over);
    }
    const id = ID.unique();
    await adminServices().tablesDB.createRow({
      ...table, rowId: id, permissions: [],
      data: {
        title: input.title, message: input.message, type: input.type, dormitoryId: input.dormitoryId,
        startsAt: content.startsAt, endsAt: content.endsAt, draft: input.draft,
        createdById: actor.id, createdAt: now.toISOString(),
      },
    });
    if (!input.notify) return { id, told: null };
    const told = await sendAsNotification({ id, title: input.title, message: input.message, dormitoryId: input.dormitoryId }, now.toISOString(), (transactionId, count) =>
      recordEvent({ type: "office-notice-changed", outcome: "ok", actorId: actor.id, actorRole: actor.role, targetType: CHANGE_TARGET, targetId: id, detail: noticeChangeDetail({ parts: [], published: false, told: count }) }, request, transactionId));
    return { id, told };
  });
}

/** One administrator changes notices a limited number of times in an hour. A refusal is logged. */
async function underChangeLimit(actor: Actor, now: Date, request?: Request): Promise<void> {
  const since = new Date(now.getTime() - NOTICE_WINDOW_MS).toISOString();
  const { total } = await adminServices().tablesDB.listRows({
    ...eventTable, queries: [Query.equal("type", "office-notice-changed"), Query.equal("actorId", actor.id), Query.greaterThan("createdAt", since), Query.limit(1)],
  });
  const over = noticeChangeLimitProblem(total);
  if (!over) return;
  await recordEvent({ type: "rate-limited", outcome: "refused", actorId: actor.id, actorRole: actor.role, targetType: "office-notice-change", detail: `Hourly limit of ${NOTICE_CHANGES_PER_HOUR} changes of notices reached.` }, request);
  throw new HttpError(429, over);
}

/**
 * Edit a notice, publish a draft, or send a published notice as a
 * notification. Body: the same as for a new notice. The notice keeps when
 * it was edited and by whom; the security event log gets the names of the
 * parts that changed, never the text. An edit that changes nothing and
 * sends nothing writes nothing.
 */
export async function editNotice(actor: Actor, noticeId: string, body: unknown, request?: Request): Promise<{ changed: string[]; published: boolean; told: number | null }> {
  requireAdmin(actor);
  if (!isId(noticeId)) throw new HttpError(404, NOT_FOUND);
  const parsed = noticeInputSchema.safeParse(body);
  if (!parsed.success) throw new HttpError(400, parsed.error.issues[0]?.message ?? "Invalid request.");
  const input = parsed.data;
  const row = await adminServices().tablesDB.getRow({ ...table, rowId: noticeId }).catch(() => null);
  if (!row) throw new HttpError(404, NOT_FOUND);
  const stored = toStored(row);
  const problem = editProblem(actor, stored, input);
  if (problem) throw new HttpError(409, problem);
  const now = new Date();
  const timed = editedTimes(input, stored, now);
  if (!timed.ok) throw new HttpError(400, timed.problem);
  if (input.dormitoryId && input.dormitoryId !== stored.dormitoryId && !(await dormitoryNames()).has(input.dormitoryId)) throw new HttpError(400, "Choose a dormitory from the list.");

  const after = { title: input.title, message: input.message, type: input.type, dormitoryId: input.dormitoryId, startsAt: timed.times.startsAt.toISOString(), endsAt: timed.times.endsAt?.toISOString() ?? null };
  const parts = noticeChangedParts(stored, after);
  const published = stored.draft && !input.draft;
  if (input.notify) {
    const refused = notifyProblem({ ...after, draft: input.draft, removedAt: null, notifiedAt: stored.notifiedAt }, now);
    if (refused) throw new HttpError(409, refused);
  }
  if (parts.length === 0 && !published && !input.notify) return { changed: [], published: false, told: null };

  // One change of one notice at a time, so that a notification is never sent twice by two presses.
  return oneAtATime("office-notice-change", noticeId, async () => {
    await underChangeLimit(actor, now, request);
    const at = now.toISOString();
    const entry = (detail: string, transactionId: string) =>
      recordEvent({ type: "office-notice-changed", outcome: "ok", actorId: actor.id, actorRole: actor.role, targetType: CHANGE_TARGET, targetId: noticeId, detail }, request, transactionId);
    // The edit and its entry in the log are written together.
    if (parts.length > 0 || published) {
      await inTransaction(async (transactionId) => {
        await adminServices().tablesDB.updateRow({ ...table, rowId: noticeId, transactionId, data: { ...after, draft: input.draft, editedAt: at, editedById: actor.id } });
        await entry(noticeChangeDetail({ parts, published, told: null }), transactionId);
      });
    }
    // Sending is a second step with an entry of its own, written with the mark "sent".
    const told = input.notify
      ? await sendAsNotification({ id: noticeId, title: after.title, message: after.message, dormitoryId: after.dormitoryId }, at, (transactionId, count) => entry(noticeChangeDetail({ parts: [], published: false, told: count }), transactionId))
      : null;
    return { changed: parts, published, told };
  });
}

/** Remove a notice: it is hidden from students at once and kept in the database with who removed it, when and why. Body: { reason }. */
export async function removeNotice(actor: Actor, noticeId: string, body: unknown): Promise<{ removedAt: string }> {
  requireAdmin(actor);
  if (!isId(noticeId)) throw new HttpError(404, NOT_FOUND);
  const row = await adminServices().tablesDB.getRow({ ...table, rowId: noticeId }).catch(() => null);
  if (!row) throw new HttpError(404, NOT_FOUND);
  const problem = removeProblem(actor, toStored(row));
  if (problem) throw new HttpError(409, problem);
  const parsed = removeReasonSchema.safeParse(body);
  if (!parsed.success) throw new HttpError(400, parsed.error.issues[0]?.message ?? "Invalid request.");
  const removedAt = new Date().toISOString();
  await adminServices().tablesDB.updateRow({ ...table, rowId: noticeId, data: { removedAt, removedById: actor.id, removeReason: parsed.data.reason } });
  return { removedAt };
}
