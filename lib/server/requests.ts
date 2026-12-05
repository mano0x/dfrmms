/**
 * Requests to the office on the server (lib/requests.ts): sending one, the
 * sender's own list, the office's list, and the answer. Server only.
 *
 * Who the caller is, and where a student lives, come from the server's own
 * records; the form gives only the topic, the subject and the message. A
 * student gets only their own requests, without the ID of any account and
 * without the name of the administrator who answered. A request that is
 * not the caller's to see is "not found".
 *
 * A request is never deleted and never edited. It is answered once; the
 * request, its entry in the security event log and the notifications are
 * written in one transaction.
 */
import { ID, Query } from "node-appwrite";
import { adminServices } from "../appwrite/server";
import { DATABASE_ID, TABLES } from "../appwrite/config";
import type { Actor } from "../access";
import { firstError } from "../maintenance";
import {
  ANSWERS_PER_HOUR, ANSWER_WINDOW_MS, MY_REQUESTS_SHOWN, REQUESTS_PER_DAY, REQUESTS_SHOWN, REQUEST_TOPICS, REQUEST_WINDOW_MS, answerInputSchema, answerLimitProblem, answerProblem,
  answeredDetail, canAnswerRequests, canSendRequest, placeLabel, requestInputSchema, sendLimitProblem, sentDetail, sortForOffice, type MyRequest, type MyRequests,
  type RequestStatus, type RequestTopic, type RequestsBoard,
} from "../requests";
import { residenceFor } from "./accommodation";
import { recordEvent } from "./events";
import { HttpError } from "./http";
import { oneAtATime } from "./limiter";
import { currentNames } from "./names";
import { administratorIds, notify } from "./notifications";
import { inTransaction } from "./transaction";

const table = { databaseId: DATABASE_ID, tableId: TABLES.officeRequests };
const eventTable = { databaseId: DATABASE_ID, tableId: TABLES.securityEvents };
const NOT_FOUND = "Request not found.";
const NO_PERMISSION = "You do not have permission to do this.";
/** Where a notification about a request leads. */
const STUDENT_PAGE = "/student/requests";
const ADMIN_PAGE = "/admin/requests";
const isId = (value: string) => /^[A-Za-z0-9._-]{1,36}$/.test(value);

type Stored = MyRequest & { senderId: string; place: string; answeredById: string | null };

// eslint-disable-next-line @typescript-eslint/no-explicit-any
const toStored = (row: any): Stored => ({
  id: row.$id, senderId: row.senderId, place: row.place ?? "",
  // A topic the list no longer knows is shown as "other": the page has a word for every topic it gets.
  topic: (REQUEST_TOPICS as readonly string[]).includes(row.topic) ? (row.topic as RequestTopic) : "other",
  subject: row.subject, body: row.body, createdAt: row.createdAt,
  status: (row.status === "answered" ? "answered" : "open") as RequestStatus,
  answer: row.answer ?? null, answeredAt: row.answeredAt ?? null, answeredById: row.answeredById ?? null,
});

/** What the sender gets: the request and its answer, and nothing about anybody's account. */
const forSender = (r: Stored): MyRequest => ({
  id: r.id, topic: r.topic, subject: r.subject, body: r.body, createdAt: r.createdAt, status: r.status, answer: r.answer, answeredAt: r.answeredAt,
});

const sentSince = async (senderId: string, since: string): Promise<number> =>
  (await adminServices().tablesDB.listRows({ ...table, queries: [Query.equal("senderId", senderId), Query.greaterThan("createdAt", since), Query.limit(1)] })).total;

/** Send a request. Students only. Body: { topic, subject, body }. */
export async function sendRequest(actor: Actor, body: unknown, request?: Request): Promise<{ id: string }> {
  if (!canSendRequest(actor)) throw new HttpError(403, NO_PERMISSION);
  const parsed = requestInputSchema.safeParse(body);
  if (!parsed.success) throw new HttpError(400, firstError(parsed));
  const input = parsed.data;

  // Counting and writing happen one after the other for one student, so two requests sent together cannot both pass the limit.
  return oneAtATime("office-request", actor.id, async () => {
    const now = new Date();
    const over = sendLimitProblem(await sentSince(actor.id, new Date(now.getTime() - REQUEST_WINDOW_MS).toISOString()));
    if (over) {
      await recordEvent({ type: "rate-limited", outcome: "refused", actorId: actor.id, actorRole: actor.role, targetType: "office-request", detail: `Daily limit of ${REQUESTS_PER_DAY} requests reached.` }, request);
      throw new HttpError(429, over);
    }
    // Where the student lives today, from their allocation. Never from the form.
    const [residence, admins] = await Promise.all([residenceFor(actor.id), administratorIds()]);
    const id = ID.unique();
    const at = now.toISOString();
    await inTransaction(async (transactionId) => {
      await adminServices().tablesDB.createRow({
        ...table, rowId: id, transactionId, permissions: [],
        data: {
          senderId: actor.id, dormitoryId: residence?.dormitoryId ?? null, place: placeLabel(residence?.dormitoryName, residence?.roomNumber),
          topic: input.topic, subject: input.subject, body: input.body, status: "open", createdAt: at,
        },
      });
      await recordEvent({ type: "office-request-sent", outcome: "ok", actorId: actor.id, actorRole: actor.role, targetType: "office-request", targetId: id, detail: sentDetail(input.topic) }, request, transactionId);
      // The office is told that something waits. The message carries the subject, not the text of the request.
      for (const adminId of admins) await notify(transactionId, adminId, { type: "request-new", title: "New request to the office", body: input.subject, link: ADMIN_PAGE }, at);
    });
    return { id };
  });
}

/** The caller's own requests, newest first, and how many more they can send today. Students only. */
export async function myRequests(actor: Actor, now: Date = new Date()): Promise<MyRequests> {
  if (!canSendRequest(actor)) throw new HttpError(403, NO_PERMISSION);
  const [{ rows }, sent] = await Promise.all([
    adminServices().tablesDB.listRows({ ...table, queries: [Query.equal("senderId", actor.id), Query.orderDesc("createdAt"), Query.limit(MY_REQUESTS_SHOWN)] }),
    sentSince(actor.id, new Date(now.getTime() - REQUEST_WINDOW_MS).toISOString()),
  ]);
  return {
    // The filter is applied again here: what a student gets never depends on the query alone.
    requests: rows.map(toStored).filter((r) => r.senderId === actor.id).map(forSender),
    left: Math.max(0, REQUESTS_PER_DAY - sent),
  };
}

/** The office's list: what waits for an answer first. Administrators only. */
export async function requestsBoard(actor: Actor): Promise<RequestsBoard> {
  if (!canAnswerRequests(actor)) throw new HttpError(403, NO_PERMISSION);
  const [{ rows }, names] = await Promise.all([
    adminServices().tablesDB.listRows({ ...table, queries: [Query.orderDesc("createdAt"), Query.limit(REQUESTS_SHOWN)] }),
    currentNames(),
  ]);
  const stored = sortForOffice(rows.map(toStored));
  return {
    // Names, never the ID of an account or an e-mail address.
    requests: stored.map((r) => ({ ...forSender(r), senderName: names.get(r.senderId) ?? null, place: r.place, answeredByName: r.answeredById ? names.get(r.answeredById) ?? null : null })),
    open: stored.filter((r) => r.status === "open").length,
  };
}

/** Answer a request, once. Administrators only. Body: { answer }. */
export async function answerRequest(actor: Actor, requestId: string, body: unknown, request?: Request): Promise<{ answeredAt: string }> {
  if (!canAnswerRequests(actor)) throw new HttpError(403, NO_PERMISSION);
  if (!isId(requestId)) throw new HttpError(404, NOT_FOUND);
  const parsed = answerInputSchema.safeParse(body);
  if (!parsed.success) throw new HttpError(400, firstError(parsed));

  // One answer at a time for one request, so two administrators cannot both answer it.
  return oneAtATime("office-request-answer", requestId, async () => {
    const row = await adminServices().tablesDB.getRow({ ...table, rowId: requestId }).catch(() => null);
    if (!row) throw new HttpError(404, NOT_FOUND);
    const stored = toStored(row);
    const problem = answerProblem(stored);
    if (problem) throw new HttpError(409, problem);

    const since = new Date(Date.now() - ANSWER_WINDOW_MS).toISOString();
    const { total } = await adminServices().tablesDB.listRows({
      ...eventTable, queries: [Query.equal("type", "office-request-answered"), Query.equal("actorId", actor.id), Query.greaterThan("createdAt", since), Query.limit(1)],
    });
    const over = answerLimitProblem(total);
    if (over) {
      await recordEvent({ type: "rate-limited", outcome: "refused", actorId: actor.id, actorRole: actor.role, targetType: "office-request", detail: `Hourly limit of ${ANSWERS_PER_HOUR} answers reached.` }, request);
      throw new HttpError(429, over);
    }

    const answeredAt = new Date().toISOString();
    await inTransaction(async (transactionId) => {
      await adminServices().tablesDB.updateRow({ ...table, rowId: stored.id, transactionId, data: { status: "answered", answer: parsed.data.answer, answeredAt, answeredById: actor.id } });
      await recordEvent({
        type: "office-request-answered", outcome: "ok", actorId: actor.id, actorRole: actor.role, subjectId: stored.senderId, targetType: "office-request", targetId: stored.id, detail: answeredDetail(stored.topic),
      }, request, transactionId);
      await notify(transactionId, stored.senderId, { type: "request-answered", title: "The office answered your request", body: stored.subject, link: STUDENT_PAGE }, answeredAt);
    });
    return { answeredAt };
  });
}
