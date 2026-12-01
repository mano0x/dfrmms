/**
 * Notices of the dormitory office on the server (lib/office-notices.ts):
 * publishing one, removing one, the administrator's list, and the banners a
 * student sees. Server only.
 *
 * Who the caller is, and for a student which dormitory they live in, come
 * from the server's own records. A student is sent only the notices that
 * are active now and are for all dormitories or for their own, without the
 * name of the administrator who wrote them.
 *
 * A notice is never deleted and never changed. Removing sets a mark, who
 * did it and a reason.
 */
import { ID, Query } from "node-appwrite";
import { adminServices } from "../appwrite/server";
import { DATABASE_ID, TABLES } from "../appwrite/config";
import type { Actor } from "../access";
import {
  NOTICES_PER_HOUR, NOTICE_WINDOW_MS, bannersFor, canManageNotices, canReadNotices, noticeInputSchema, noticeLimitProblem, noticeState, noticeTimes, removeProblem,
  removeReasonSchema, sortForOffice, type NoticeBanner, type NoticeFacts, type NoticeType, type OfficeNotice,
} from "../office-notices";
import { residenceFor } from "./accommodation";
import { recordEvent } from "./events";
import { HttpError } from "./http";
import { oneAtATime } from "./limiter";
import { currentNames } from "./names";
import { dormitoryNames } from "./wardens";

const table = { databaseId: DATABASE_ID, tableId: TABLES.officeNotices };
const NOT_FOUND = "Notice not found.";
const isId = (value: string) => /^[A-Za-z0-9._-]{1,36}$/.test(value);

type Stored = NoticeFacts & { id: string; title: string; message: string; type: NoticeType; createdAt: string; createdById: string };

// eslint-disable-next-line @typescript-eslint/no-explicit-any
const toStored = (row: any): Stored => ({
  id: row.$id, title: row.title, message: row.message, type: row.type, dormitoryId: row.dormitoryId ?? null,
  startsAt: row.startsAt, endsAt: row.endsAt ?? null, removedAt: row.removedAt ?? null, createdAt: row.createdAt, createdById: row.createdById,
});

function requireAdmin(actor: Actor) {
  if (!canManageNotices(actor)) throw new HttpError(403, "You do not have permission to do this.");
}

/** Every notice that was not removed, newest first. A dormitory office has tens of them, not thousands. */
async function keptNotices(): Promise<Stored[]> {
  const { rows } = await adminServices().tablesDB.listRows({ ...table, queries: [Query.isNull("removedAt"), Query.orderDesc("createdAt"), Query.limit(200)] });
  return rows.map(toStored);
}

/** The administrator's list: what is shown now, what is coming and what is over, with who wrote each one. Removed notices are not listed. */
export async function listNotices(actor: Actor, now: Date = new Date()): Promise<{ notices: OfficeNotice[] }> {
  requireAdmin(actor);
  const [stored, names, dormitories] = await Promise.all([keptNotices(), currentNames(), dormitoryNames()]);
  return {
    notices: sortForOffice(stored, now).map((n) => ({
      id: n.id, title: n.title, message: n.message, type: n.type, dormitoryId: n.dormitoryId, dormitoryName: n.dormitoryId ? dormitories.get(n.dormitoryId) ?? null : null,
      startsAt: n.startsAt, endsAt: n.endsAt, createdAt: n.createdAt, authorName: names.get(n.createdById) ?? null, state: noticeState(n, now),
    })),
  };
}

/** The banners for the student who asks: the active notices for all dormitories or for the one they live in today. */
export async function bannersForStudent(actor: Actor, now: Date = new Date()): Promise<{ banners: NoticeBanner[] }> {
  if (!canReadNotices(actor)) throw new HttpError(403, "You do not have permission to do this.");
  // Where the student lives comes from their allocation, never from the request. An administrator has no dormitory: they see what is for all.
  const dormitoryId = actor.role === "student" ? (await residenceFor(actor.id))?.dormitoryId ?? null : null;
  const shown = bannersFor(await keptNotices(), dormitoryId, now);
  return { banners: shown.map((n) => ({ id: n.id, title: n.title, message: n.message, type: n.type, startsAt: n.startsAt, endsAt: n.endsAt })) };
}

/** Publish a notice. Body: { title, message, type, dormitoryId?, startsAt?, endsAt? }, the times as the dormitory's clock shows them. */
export async function publishNotice(actor: Actor, body: unknown, request?: Request): Promise<{ id: string }> {
  requireAdmin(actor);
  const parsed = noticeInputSchema.safeParse(body);
  if (!parsed.success) throw new HttpError(400, parsed.error.issues[0]?.message ?? "Invalid request.");
  const input = parsed.data;
  const now = new Date();
  const timed = noticeTimes(input, now);
  if (!timed.ok) throw new HttpError(400, timed.problem);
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
        startsAt: timed.times.startsAt.toISOString(), endsAt: timed.times.endsAt?.toISOString() ?? null,
        createdById: actor.id, createdAt: now.toISOString(),
      },
    });
    return { id };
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
