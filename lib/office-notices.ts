/**
 * Notices from the dormitory office to students (fast mode, section 5; the
 * owner's prototype "phase7-notices"). Pure (no Appwrite, no Next.js, no
 * React) so every rule can be unit tested. Module document:
 * docs/office-notices.md.
 *
 * The simple version: a notice has a title, a message, a type, who sees it
 * (all dormitories or one), a start and an end. While it is active, the
 * students it is for see it as a banner on their fault report page, so that
 * they do not report what the office already knows.
 *
 * These are not the "neighbour notices" (lib/neighbour.ts), which students
 * write. Only an administrator writes these, and they name no student.
 *
 * A notice is never deleted. It can be removed, which sets a mark and a
 * reason and hides it from students.
 *
 * Since Group E of the order of 2026-12-07 (item 16) a notice can also be
 * saved as a draft, which no student sees; it can be edited, and the
 * notice then keeps when and by whom; and it can be sent once as a
 * notification to the students it is for. Before, a notice was never
 * changed: to correct one it was removed and published anew.
 */
import { z } from "zod";
import type { Actor } from "./access";
import { SETTINGS } from "./settings";
import { clockToUtc } from "./visit-time";

export const NOTICE_TYPES = ["planned-work", "urgent", "announcement"] as const;
export type NoticeType = (typeof NOTICE_TYPES)[number];

export const NOTICE_TITLE_MIN = 3;
export const NOTICE_TITLE_MAX = 120;
export const NOTICE_MESSAGE_MIN = 5;
export const NOTICE_MESSAGE_MAX = 1000;
export const NOTICE_REASON_MIN = 3;
export const NOTICE_REASON_MAX = 200;
/** A notice can start or end at most this many days from now. */
export const NOTICE_MAX_DAYS = SETTINGS.officeNoticeMaxDays;
/** How many notices one administrator can publish in any 60 minutes. */
export const NOTICES_PER_HOUR = SETTINGS.officeNoticesPerHour;
export const NOTICE_WINDOW_MS = 60 * 60 * 1000;
/** How often one administrator can change notices in any 60 minutes: an edit, publishing a draft, sending as a notification. */
export const NOTICE_CHANGES_PER_HOUR = SETTINGS.officeNoticeChangesPerHour;
/** How many notifications are written in one transaction when a notice is sent to its students. */
export const NOTIFY_CHUNK = 90;
/** How many banners a student sees at once: the most pressing ones. */
export const BANNERS_SHOWN = 3;

const DAY_MS = 24 * 60 * 60 * 1000;
/** A day and a time as the field of a form gives them: "2026-12-03T09:00". Empty means "not set". */
const moment = z.union([z.literal(""), z.string().regex(/^\d{4}-\d{2}-\d{2}T([01]\d|2[0-3]):[0-5]\d$/, "Choose a day and a time.")]).optional();

export const noticeInputSchema = z.object({
  title: z.string({ message: "Give the notice a title." }).trim().min(NOTICE_TITLE_MIN, `The title must be at least ${NOTICE_TITLE_MIN} characters.`).max(NOTICE_TITLE_MAX, `The title must be at most ${NOTICE_TITLE_MAX} characters.`),
  message: z.string({ message: "Write the message." }).trim().min(NOTICE_MESSAGE_MIN, `The message must be at least ${NOTICE_MESSAGE_MIN} characters.`).max(NOTICE_MESSAGE_MAX, `The message must be at most ${NOTICE_MESSAGE_MAX} characters.`),
  type: z.enum(NOTICE_TYPES, { message: "Choose a type." }),
  /** The one dormitory whose students see it, or null (also an empty text) for all dormitories. The server checks that the dormitory exists. */
  dormitoryId: z.union([z.null(), z.literal(""), z.string().regex(/^[A-Za-z0-9._-]{1,36}$/, "Choose a dormitory from the list.")]).optional().transform((value) => value || null),
  /** When it starts, on the dormitory's clock. Empty: now. */
  startsAt: moment,
  /** When it ends, on the dormitory's clock. Empty: it stays until it is removed. */
  endsAt: moment,
  /** Save it as a draft: no student sees it until it is published. */
  draft: z.boolean({ message: "Say whether this is a draft." }).optional().transform((value) => value === true),
  /** Also tell the students it is for with a notification. Once for one notice, and never for a draft. */
  notify: z.boolean({ message: "Say whether a notification is sent." }).optional().transform((value) => value === true),
});
export type NoticeInput = z.infer<typeof noticeInputSchema>;

export const removeReasonSchema = z.object({
  reason: z.string({ message: "Say why the notice is removed." }).trim().min(NOTICE_REASON_MIN, `Give a reason of at least ${NOTICE_REASON_MIN} characters.`).max(NOTICE_REASON_MAX, `The reason must be at most ${NOTICE_REASON_MAX} characters.`),
});

/** Only an administrator publishes and removes notices. */
export const canManageNotices = (actor: Actor): boolean => actor.role === "admin";
/** A student reads the notices that are for them. Staff read them on their own pages when that is built; here only students and administrators ask. */
export const canReadNotices = (actor: Actor): boolean => actor.role === "admin" || actor.role === "student";

/** A typed day and time ("2026-12-03T09:00") as the moment the dormitory's clock shows it, or null when it never does. */
export const typedMoment = (value: string): Date | null => clockToUtc(value.slice(0, 10), value.slice(11, 16));

export type NoticeTimes = { startsAt: Date; endsAt: Date | null };

/**
 * The start and the end of a new notice, or why they cannot be used. No
 * start means now. The end must be after the start and still to come; both
 * must be real moments within the allowed days.
 */
export function noticeTimes(input: Pick<NoticeInput, "startsAt" | "endsAt">, now: Date = new Date(), keptStart: Date | null = null): { ok: true; times: NoticeTimes } | { ok: false; problem: string } {
  const typedStart = input.startsAt ? typedMoment(input.startsAt) : now;
  if (!typedStart) return { ok: false, problem: "The start is a day or time that does not exist. Choose another one." };
  // An edit that leaves the start of a published notice as it is keeps it, however long ago it was (editedTimes).
  const keeps = !!keptStart && (!input.startsAt || sameMinute(typedStart, keptStart));
  const startsAt = keeps ? keptStart! : typedStart;
  const endsAt = input.endsAt ? typedMoment(input.endsAt) : null;
  if (input.endsAt && !endsAt) return { ok: false, problem: "The end is a day or time that does not exist. Choose another one." };
  if (!keeps && Math.abs(startsAt.getTime() - now.getTime()) > NOTICE_MAX_DAYS * DAY_MS) return { ok: false, problem: `Choose a start within ${NOTICE_MAX_DAYS} days of today.` };
  if (endsAt) {
    if (endsAt.getTime() <= startsAt.getTime()) return { ok: false, problem: "The end must be after the start." };
    if (endsAt.getTime() <= now.getTime()) return { ok: false, problem: "The end has already passed. Choose an end that is still to come." };
    if (endsAt.getTime() - now.getTime() > NOTICE_MAX_DAYS * DAY_MS) return { ok: false, problem: `Choose an end within the next ${NOTICE_MAX_DAYS} days.` };
  }
  return { ok: true, times: { startsAt, endsAt } };
}

const sameMinute = (a: Date, b: Date): boolean => Math.floor(a.getTime() / 60000) === Math.floor(b.getTime() / 60000);

/**
 * The start and the end after an edit. A draft has no start that already
 * happened, so its times are checked like those of a new notice. A
 * published notice keeps its start when the form leaves it as it was.
 */
export const editedTimes = (input: Pick<NoticeInput, "startsAt" | "endsAt">, stored: { startsAt: string; draft?: boolean | null }, now: Date = new Date()) =>
  noticeTimes(input, now, stored.draft ? null : new Date(stored.startsAt));

/**
 * Whether the stored start of a notice is still to come. The form uses it
 * when a draft is opened: a start that has passed is left empty, which
 * means "now" when the draft is published.
 */
export const startStillToCome = (startsAt: string, now: Date = new Date()): boolean => new Date(startsAt).getTime() > now.getTime();

export const noticeLimitProblem = (publishedInLastHour: number): string | null =>
  publishedInLastHour >= NOTICES_PER_HOUR ? `At most ${NOTICES_PER_HOUR} notices can be published in an hour. Please try again later.` : null;

/* ------------------------------------------------------------------ */
/* The state of a notice, and who sees it                              */
/* ------------------------------------------------------------------ */

/** The parts of a stored notice these rules need. */
export type NoticeFacts = { type: string; dormitoryId: string | null; startsAt: string; endsAt: string | null; removedAt?: string | null; draft?: boolean | null };

export type NoticeState = "draft" | "scheduled" | "active" | "ended" | "removed";

/** Where a notice stands now: a draft nobody sees, not started yet, shown, over, or removed by the office. */
export function noticeState(notice: Pick<NoticeFacts, "startsAt" | "endsAt" | "removedAt" | "draft">, now: Date = new Date()): NoticeState {
  if (notice.removedAt) return "removed";
  if (notice.draft) return "draft";
  if (new Date(notice.startsAt).getTime() > now.getTime()) return "scheduled";
  if (notice.endsAt && new Date(notice.endsAt).getTime() <= now.getTime()) return "ended";
  return "active";
}

/**
 * Whether a student of this dormitory sees the notice as a banner now: it
 * is active, and it is for all dormitories or for theirs. A student without
 * a room sees only the notices for all dormitories.
 */
export function isShownTo(notice: NoticeFacts, dormitoryId: string | null | undefined, now: Date = new Date()): boolean {
  if (noticeState(notice, now) !== "active") return false;
  return notice.dormitoryId === null || (!!dormitoryId && notice.dormitoryId === dormitoryId);
}

const PRESSING: Record<string, number> = { urgent: 0, "planned-work": 1, announcement: 2 };

/** The banners a student sees: urgent first, then planned work, then announcements; the newest start first within a type; at most three. */
export function bannersFor<T extends NoticeFacts>(notices: readonly T[], dormitoryId: string | null | undefined, now: Date = new Date()): T[] {
  return notices
    .filter((notice) => isShownTo(notice, dormitoryId, now))
    .sort((a, b) => (PRESSING[a.type] ?? 9) - (PRESSING[b.type] ?? 9) || b.startsAt.localeCompare(a.startsAt))
    .slice(0, BANNERS_SHOWN);
}

/** The order of the administrator's list: what is shown now, then what is coming, then the drafts, then what is over; the newest start first in each. */
export function sortForOffice<T extends Pick<NoticeFacts, "startsAt" | "endsAt" | "removedAt" | "draft">>(notices: readonly T[], now: Date = new Date()): T[] {
  const rank: Record<NoticeState, number> = { active: 0, scheduled: 1, draft: 2, ended: 3, removed: 4 };
  return [...notices].sort((a, b) => rank[noticeState(a, now)] - rank[noticeState(b, now)] || b.startsAt.localeCompare(a.startsAt));
}

/** Why this person cannot remove this notice, or null. Only an administrator, and only once. */
export function removeProblem(actor: Actor, notice: Pick<NoticeFacts, "removedAt">): string | null {
  if (!canManageNotices(actor)) return "Only an administrator can remove a notice.";
  if (notice.removedAt) return "This notice is already removed.";
  return null;
}

/* ------------------------------------------------------------------ */
/* Editing, drafts and the notification (Group E, item 16)             */
/* ------------------------------------------------------------------ */

/**
 * Why this person cannot edit this notice in this way, or null. Only an
 * administrator; never a removed notice; and a notice students have seen
 * does not become a draft again: it is removed instead.
 */
export function editProblem(actor: Actor, stored: Pick<NoticeFacts, "removedAt" | "draft">, input: { draft: boolean }): string | null {
  if (!canManageNotices(actor)) return "Only an administrator can change a notice.";
  if (stored.removedAt) return "A removed notice cannot be changed.";
  if (input.draft && !stored.draft) return "A published notice cannot become a draft again. Remove it instead.";
  return null;
}

/**
 * Why a notice cannot be sent as a notification, or null. Never a draft or
 * a removed notice; only while it is shown or still to come; and once.
 */
export function notifyProblem(notice: Pick<NoticeFacts, "startsAt" | "endsAt" | "removedAt" | "draft"> & { notifiedAt?: string | null }, now: Date = new Date()): string | null {
  const state = noticeState(notice, now);
  if (state === "draft") return "A draft cannot be sent as a notification. Publish it first.";
  if (notice.notifiedAt) return "This notice was already sent as a notification.";
  if (state === "removed" || state === "ended") return "This notice is over. Only a notice that is shown or still to come can be sent as a notification.";
  return null;
}

export const noticeChangeLimitProblem = (changesInLastHour: number): string | null =>
  changesInLastHour >= NOTICE_CHANGES_PER_HOUR ? `At most ${NOTICE_CHANGES_PER_HOUR} changes of notices are allowed in an hour. Please try again later.` : null;

/** The parts of a notice an edit can change. */
export type NoticeContent = { title: string; message: string; type: string; dormitoryId: string | null; startsAt: string; endsAt: string | null };

/** Which parts an edit changes, as the security event log names them. The log holds the names of the parts, never the text. */
export function noticeChangedParts(before: NoticeContent, after: NoticeContent): string[] {
  const parts: string[] = [];
  if (after.title !== before.title) parts.push("title");
  if (after.message !== before.message) parts.push("message");
  if (after.type !== before.type) parts.push("type");
  if ((after.dormitoryId ?? null) !== (before.dormitoryId ?? null)) parts.push("who sees it");
  if (new Date(after.startsAt).getTime() !== new Date(before.startsAt).getTime()) parts.push("start");
  if ((after.endsAt ? new Date(after.endsAt).getTime() : null) !== (before.endsAt ? new Date(before.endsAt).getTime() : null)) parts.push("end");
  return parts;
}

/** What the security event log says about a change of a notice: what happened, in numbers and names of parts. */
export function noticeChangeDetail(change: { parts: readonly string[]; published: boolean; told: number | null }): string {
  const said = [
    change.published ? "Draft published." : null,
    change.parts.length > 0 ? `Edited: ${change.parts.join(", ")}.` : null,
    change.told !== null ? `Sent as a notification to ${change.told} ${change.told === 1 ? "student" : "students"}.` : null,
  ].filter(Boolean);
  return said.join(" ") || "Nothing changed.";
}

const cut = (text: string, max: number): string => (text.length > max ? `${text.slice(0, max - 1).trimEnd()}…` : text);

/** The notification for a notice: its title and the beginning of its message. It is the office's own text and names nobody. */
export const noticeNotification = (notice: { title: string; message: string }): { type: string; title: string; body: string; link: string } => ({
  type: "office-notice",
  title: cut(`Notice: ${notice.title}`, 120),
  body: cut(notice.message, 300),
  link: "/student",
});

/**
 * The students a notice is for: everybody who lives in the dormitory today,
 * or in any dormitory when the notice is for all. Each account once. A
 * student without a room today is not in the list.
 */
export function noticeReceivers(residents: readonly { userId: string; dormitoryId: string | null }[], dormitoryId: string | null): string[] {
  return [...new Set(residents.filter((r) => !!r.userId && !!r.dormitoryId && (dormitoryId === null || r.dormitoryId === dormitoryId)).map((r) => r.userId))];
}

/** A list in pieces of at most `size`. */
export function inChunks<T>(items: readonly T[], size: number = NOTIFY_CHUNK): T[][] {
  const chunks: T[][] = [];
  for (let i = 0; i < items.length; i += size) chunks.push(items.slice(i, i + size));
  return chunks;
}

/** A notice as the administrator's page shows it. */
export type OfficeNotice = {
  id: string; title: string; message: string; type: NoticeType; dormitoryId: string | null; dormitoryName: string | null;
  startsAt: string; endsAt: string | null; createdAt: string; authorName: string | null; state: NoticeState;
  /** When it was last edited, and when it was sent as a notification. Null when it never was. */
  editedAt: string | null; notifiedAt: string | null;
};

/** A notice as a student sees it: no name of the administrator who wrote it, and nothing about other dormitories. */
export type NoticeBanner = { id: string; title: string; message: string; type: NoticeType; startsAt: string; endsAt: string | null };
