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
 * A notice is never deleted and never changed. It is published, and it can
 * be removed, which sets a mark and a reason and hides it from students.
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
export function noticeTimes(input: Pick<NoticeInput, "startsAt" | "endsAt">, now: Date = new Date()): { ok: true; times: NoticeTimes } | { ok: false; problem: string } {
  const startsAt = input.startsAt ? typedMoment(input.startsAt) : now;
  if (!startsAt) return { ok: false, problem: "The start is a day or time that does not exist. Choose another one." };
  const endsAt = input.endsAt ? typedMoment(input.endsAt) : null;
  if (input.endsAt && !endsAt) return { ok: false, problem: "The end is a day or time that does not exist. Choose another one." };
  if (Math.abs(startsAt.getTime() - now.getTime()) > NOTICE_MAX_DAYS * DAY_MS) return { ok: false, problem: `Choose a start within ${NOTICE_MAX_DAYS} days of today.` };
  if (endsAt) {
    if (endsAt.getTime() <= startsAt.getTime()) return { ok: false, problem: "The end must be after the start." };
    if (endsAt.getTime() <= now.getTime()) return { ok: false, problem: "The end has already passed. Choose an end that is still to come." };
    if (endsAt.getTime() - now.getTime() > NOTICE_MAX_DAYS * DAY_MS) return { ok: false, problem: `Choose an end within the next ${NOTICE_MAX_DAYS} days.` };
  }
  return { ok: true, times: { startsAt, endsAt } };
}

export const noticeLimitProblem = (publishedInLastHour: number): string | null =>
  publishedInLastHour >= NOTICES_PER_HOUR ? `At most ${NOTICES_PER_HOUR} notices can be published in an hour. Please try again later.` : null;

/* ------------------------------------------------------------------ */
/* The state of a notice, and who sees it                              */
/* ------------------------------------------------------------------ */

/** The parts of a stored notice these rules need. */
export type NoticeFacts = { type: string; dormitoryId: string | null; startsAt: string; endsAt: string | null; removedAt?: string | null };

export type NoticeState = "scheduled" | "active" | "ended" | "removed";

/** Where a notice stands now: not started yet, shown, over, or removed by the office. */
export function noticeState(notice: Pick<NoticeFacts, "startsAt" | "endsAt" | "removedAt">, now: Date = new Date()): NoticeState {
  if (notice.removedAt) return "removed";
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

/** The order of the administrator's list: what is shown now, then what is coming, then what is over; the newest start first in each. */
export function sortForOffice<T extends Pick<NoticeFacts, "startsAt" | "endsAt" | "removedAt">>(notices: readonly T[], now: Date = new Date()): T[] {
  const rank: Record<NoticeState, number> = { active: 0, scheduled: 1, ended: 2, removed: 3 };
  return [...notices].sort((a, b) => rank[noticeState(a, now)] - rank[noticeState(b, now)] || b.startsAt.localeCompare(a.startsAt));
}

/** Why this person cannot remove this notice, or null. Only an administrator, and only once. */
export function removeProblem(actor: Actor, notice: Pick<NoticeFacts, "removedAt">): string | null {
  if (!canManageNotices(actor)) return "Only an administrator can remove a notice.";
  if (notice.removedAt) return "This notice is already removed.";
  return null;
}

/** A notice as the administrator's page shows it. */
export type OfficeNotice = {
  id: string; title: string; message: string; type: NoticeType; dormitoryId: string | null; dormitoryName: string | null;
  startsAt: string; endsAt: string | null; createdAt: string; authorName: string | null; state: NoticeState;
};

/** A notice as a student sees it: no name of the administrator who wrote it, and nothing about other dormitories. */
export type NoticeBanner = { id: string; title: string; message: string; type: NoticeType; startsAt: string; endsAt: string | null };
