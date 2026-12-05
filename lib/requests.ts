/**
 * Requests to the office (2026-12-06; the owner: "make it possible to
 * submit a form to the admin which admin can view give a response too").
 * Pure (no Appwrite, no Next.js, no React) so every rule can be unit
 * tested. Module document: docs/requests.md.
 *
 * The simple version: a student fills in a form (a topic, a subject, a
 * message). Every administrator sees it and one of them answers, once.
 * The student sees the answer under their request. Nothing is edited and
 * nothing is deleted: to say more, the student sends a new request.
 *
 * This is not a fault report: something broken is reported under "Fault
 * reports", where a technician gets it. The form says so.
 */
import { z } from "zod";
import type { Actor } from "./access";

/** What a request is about. A fixed list: the server refuses anything else. */
export const REQUEST_TOPICS = ["room", "payment", "document", "rules", "other"] as const;
export type RequestTopic = (typeof REQUEST_TOPICS)[number];

export const REQUEST_STATUSES = ["open", "answered"] as const;
export type RequestStatus = (typeof REQUEST_STATUSES)[number];

export const REQUEST_SUBJECT_MIN = 3;
export const REQUEST_SUBJECT_MAX = 120;
export const REQUEST_BODY_MIN = 10;
export const REQUEST_BODY_MAX = 2000;
export const REQUEST_ANSWER_MIN = 3;
export const REQUEST_ANSWER_MAX = 2000;
/** How many requests one student can send in any 24 hours. */
export const REQUESTS_PER_DAY = 5;
export const REQUEST_WINDOW_MS = 24 * 60 * 60 * 1000;
/** How many requests one administrator can answer in any 60 minutes. */
export const ANSWERS_PER_HOUR = 60;
export const ANSWER_WINDOW_MS = 60 * 60 * 1000;
/** How many requests the office's page shows, and how many of their own a student sees. */
export const REQUESTS_SHOWN = 200;
export const MY_REQUESTS_SHOWN = 30;

/** A new request. Only these three fields are taken from the form; who sends it and where they live come from the server's records. */
export const requestInputSchema = z.object({
  topic: z.enum(REQUEST_TOPICS, { message: "Choose a topic." }),
  subject: z.string({ message: "Write a subject." }).trim().min(REQUEST_SUBJECT_MIN, `The subject must be at least ${REQUEST_SUBJECT_MIN} characters.`).max(REQUEST_SUBJECT_MAX, `The subject must be at most ${REQUEST_SUBJECT_MAX} characters.`),
  body: z.string({ message: "Write your request." }).trim().min(REQUEST_BODY_MIN, `The request must be at least ${REQUEST_BODY_MIN} characters.`).max(REQUEST_BODY_MAX, `The request must be at most ${REQUEST_BODY_MAX} characters.`),
});
export type RequestInput = z.infer<typeof requestInputSchema>;

/** The answer of the office. */
export const answerInputSchema = z.object({
  answer: z.string({ message: "Write the answer." }).trim().min(REQUEST_ANSWER_MIN, `The answer must be at least ${REQUEST_ANSWER_MIN} characters.`).max(REQUEST_ANSWER_MAX, `The answer must be at most ${REQUEST_ANSWER_MAX} characters.`),
});

/** Only a student sends a request and reads their own. */
export const canSendRequest = (actor: Actor): boolean => actor.role === "student";
/** Only an administrator reads all requests and answers them. */
export const canAnswerRequests = (actor: Actor): boolean => actor.role === "admin";

export const sendLimitProblem = (sentInLastDay: number): string | null =>
  sentInLastDay >= REQUESTS_PER_DAY ? `At most ${REQUESTS_PER_DAY} requests can be sent in 24 hours. Please try again later.` : null;
export const answerLimitProblem = (answeredInLastHour: number): string | null =>
  answeredInLastHour >= ANSWERS_PER_HOUR ? `At most ${ANSWERS_PER_HOUR} requests can be answered in an hour. Please try again later.` : null;

/** Why this request cannot be answered, or null. A request is answered once. */
export const answerProblem = (request: { status: string }): string | null => (request.status === "answered" ? "This request is already answered." : null);

/** What the security event log says. Never the text of the request or of the answer: the log is not the place for what a person wrote. */
export const sentDetail = (topic: RequestTopic): string => `Request to the office sent (topic: ${topic}).`;
export const answeredDetail = (topic: string): string => `Request to the office answered (topic: ${topic}).`;

/** Where the sender lives, as one line for the office: "Dormitory A · 204", or empty for a student without a room. */
export const placeLabel = (dormitoryName: string | null | undefined, roomNumber: string | null | undefined): string =>
  [dormitoryName, roomNumber].map((part) => (part ?? "").trim()).filter(Boolean).join(" · ");

/**
 * The order of the office's list: the requests that wait for an answer
 * first, the one that has waited longest on top; then the answered ones,
 * the newest answer first.
 */
export function sortForOffice<T extends { status: string; createdAt: string; answeredAt: string | null }>(requests: readonly T[]): T[] {
  return [...requests].sort((a, b) => {
    const waitA = a.status !== "answered", waitB = b.status !== "answered";
    if (waitA !== waitB) return waitA ? -1 : 1;
    return waitA ? a.createdAt.localeCompare(b.createdAt) : (b.answeredAt ?? "").localeCompare(a.answeredAt ?? "");
  });
}

/** A request as its sender sees it: no ID of any account, and not which administrator answered. */
export type MyRequest = {
  id: string; topic: RequestTopic; subject: string; body: string; createdAt: string;
  status: RequestStatus; answer: string | null; answeredAt: string | null;
};
/** A request as the office sees it: with the sender's present name and where they lived when they sent it, and who answered. */
export type OfficeRequest = MyRequest & { senderName: string | null; place: string; answeredByName: string | null };

export type MyRequests = { requests: MyRequest[]; left: number };
export type RequestsBoard = { requests: OfficeRequest[]; open: number };
