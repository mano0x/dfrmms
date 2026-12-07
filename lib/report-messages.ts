/**
 * Rules for the messages about one fault report, between the student who
 * sent the report and the dormitory office. Pure (no Appwrite, no Next.js,
 * no React) so every rule can be unit tested.
 *
 *   - Only the student who sent the report, administrators, the warden of
 *     the report's dormitory (since Phase 5, Step A) and the technician the
 *     report is assigned to (since Step B) read and write.
 *   - A message is added and never changed or removed.
 *   - A message has a length limit, and each person an hourly limit.
 *   - Messages stop when the report is closed. A reopened report takes
 *     messages again.
 *   - The other side gets a notification. It says that a message came and
 *     for which report; the text of the message is never in it.
 *   - What is sent to a page holds no account ID. A student reads "Dormitory
 *     office" and not the name of the administrator who wrote.
 *   - Every message says who wrote it by role: the student, the dormitory
 *     office, the warden or the technician (Group A of 2026-12-07).
 *   - The page says under the message box who reads the messages. That list
 *     is MESSAGE_READERS below, and a unit test checks it against
 *     canReadMessages, so the note and the rule cannot drift apart.
 */
import { z } from "zod";
import type { Actor } from "./access";
import { isAssignedTo } from "./maintenance";
import { SETTINGS } from "./settings";

export const MESSAGE_MAX_LENGTH = SETTINGS.messageMaxLength;
export const MESSAGE_WINDOW_MS = 60 * 60 * 1000;
/** How many messages of one report are shown: the newest ones. */
export const MESSAGES_SHOWN = 200;

export const messageInputSchema = z.object({
  text: z
    .string({ message: "Write a message first." })
    .trim()
    .min(1, "Write a message first.")
    .max(MESSAGE_MAX_LENGTH, `A message can have at most ${MESSAGE_MAX_LENGTH} characters.`),
});

/** The two sides of a conversation: the student, and the dormitory office (every member of staff). */
export type MessageSide = "student" | "office";
export const sideOf = (role: string | null | undefined): MessageSide => (role === "student" ? "student" : "office");

/**
 * Who wrote a message, as the page says it. An administrator is "office",
 * because students know the administrators as the dormitory office. Any role
 * this file does not know is "office" too, so that an unknown writer is never
 * shown as the student.
 */
export type MessageWriter = "student" | "office" | "warden" | "technician";
export const writerOf = (role: string | null | undefined): MessageWriter =>
  role === "student" || role === "warden" || role === "technician" ? role : "office";

/**
 * Everybody who reads the messages of one report, in the order the page
 * names them: the student who sent the report, the dormitory office (every
 * administrator), the warden of the report's dormitory, and the technician
 * the report is assigned to. Nobody else: canReadMessages below is the rule,
 * and this list is only its description for the page.
 */
export const MESSAGE_READERS = ["student", "office", "warden", "technician"] as const satisfies readonly MessageWriter[];

/** The parts of a report these rules need. */
export type Discussed = { studentId: string; status: string; dormitoryId?: string | null; assignedTo?: string | null; assignedToId?: string | null };

/** The student who sent the report, administrators, the warden of the dormitory the report is from, and the technician it is assigned to. */
export const canReadMessages = (actor: Actor, report: Discussed): boolean =>
  actor.role === "admin" ||
  (actor.role === "student" && report.studentId === actor.id) ||
  (actor.role === "warden" && !!actor.dormitoryId && !!report.dormitoryId && actor.dormitoryId === report.dormitoryId) ||
  (actor.role === "technician" && isAssignedTo(report, { uid: actor.id, name: actor.name }));

/** Why this person cannot write a message on this report now, or null. */
export function writeProblem(actor: Actor, report: Discussed): string | null {
  if (!canReadMessages(actor, report)) return "You do not have permission to do this.";
  if (report.status === "closed") return "This report is closed, so no more messages can be sent. If the fault is back, send a new report.";
  return null;
}

/** Messages this person can send in any 60 minutes. */
export const messageLimitFor = (role: string | null | undefined): number =>
  role === "student" ? SETTINGS.messagesPerHour : SETTINGS.staffMessagesPerHour;

/** The moment from which messages count towards the hourly limit. */
export const messageWindowStart = (now: Date = new Date()): string => new Date(now.getTime() - MESSAGE_WINDOW_MS).toISOString();

/** Why this person cannot send one more message now, or null. `sent` is the number of their messages from the last 60 minutes. */
export function messageLimitProblem(sent: number, role: string | null | undefined): string | null {
  const limit = messageLimitFor(role);
  return sent < limit ? null : `You can send at most ${limit} messages in one hour. Please try again later.`;
}

/** A message as it is stored. */
export type StoredMessage = { id: string; authorId: string; authorRole: string; text: string; createdAt: string };

/**
 * A message as it is sent to a page. `mine` says whether the reader wrote
 * it. `writer` is the role of the person who wrote it, never an account.
 * `author` is a name for staff. A student gets null and the page
 * writes "You", "Dormitory office" or "Warden", with one exception: a
 * message of a technician carries the technician's name, which the student
 * already reads on the report.
 */
export type MessageView = { id: string; text: string; at: string; side: MessageSide; writer: MessageWriter; mine: boolean; author: string | null };

export function messageView(stored: StoredMessage, viewer: Actor, nameOf: (accountId: string) => string | null | undefined): MessageView {
  return {
    id: stored.id,
    text: stored.text,
    at: stored.createdAt,
    side: sideOf(stored.authorRole),
    writer: writerOf(stored.authorRole),
    mine: stored.authorId === viewer.id,
    author: viewer.role === "student" && stored.authorRole !== "technician" ? null : nameOf(stored.authorId) || null,
  };
}

/** The parts of a report that say whether somebody waits for an answer. */
export type LastMessage = { lastMessageAt?: string | null; lastMessageFrom?: string | null; status: string };

/** True when the last message on an unfinished report is from the other side: this reader has not answered it. */
export function awaitsAnswerFrom(report: LastMessage, reader: MessageSide): boolean {
  if (!report.lastMessageAt || !report.lastMessageFrom || report.status === "closed") return false;
  return report.lastMessageFrom !== reader;
}
