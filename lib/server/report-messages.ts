/**
 * Server-side operations for the messages about one fault report. Each
 * function finds the report as the caller may see it, applies the rules of
 * lib/report-messages.ts, and writes the message, the trace on the report
 * and the notification in one transaction. Server only.
 *
 * A message is added and never changed or removed: this file has no
 * function that updates or deletes a row of the table.
 */
import { ID, Query } from "node-appwrite";
import { adminServices } from "../appwrite/server";
import { DATABASE_ID, TABLES } from "../appwrite/config";
import type { Actor } from "../access";
import { firstError } from "../maintenance";
import {
  MESSAGES_SHOWN, canReadMessages, messageInputSchema, messageLimitFor, messageLimitProblem, messageView, messageWindowStart, sideOf, writeProblem,
  type MessageView, type StoredMessage,
} from "../report-messages";
import { messageNotifications } from "../report-notifications";
import { HttpError } from "./http";
import { inTransaction } from "./transaction";
import { administratorIds, notify } from "./notifications";
import { recordEvent } from "./events";
import { oneAtATime } from "./limiter";
import { currentNames } from "./names";
import { getReportFor } from "./reports";
import { wardenIdsOf } from "./wardens";

const messageTable = { databaseId: DATABASE_ID, tableId: TABLES.reportMessages };
const reportTable = { databaseId: DATABASE_ID, tableId: TABLES.reports };

// eslint-disable-next-line @typescript-eslint/no-explicit-any
const toStored = (row: any): StoredMessage => ({ id: row.$id, authorId: row.authorId, authorRole: row.authorRole, text: row.text, createdAt: row.createdAt });

export type MessageThread = {
  /** Oldest first. */
  messages: MessageView[];
  /** True when the report is closed and takes no more messages. */
  closed: boolean;
  /** True when the report has more messages than are shown; the newest are shown. */
  more: boolean;
};

/** The messages of one report, for the student who sent it, an administrator, the warden of its dormitory or the technician it is assigned to. Anybody else is refused; a report the caller may not see is "not found". */
export async function listMessages(actor: Actor, reportId: string): Promise<MessageThread> {
  const report = await getReportFor(actor, reportId);
  if (!canReadMessages(actor, report)) throw new HttpError(403, "You do not have permission to do this.");
  const { rows, total } = await adminServices().tablesDB.listRows({
    ...messageTable,
    queries: [Query.equal("reportId", reportId), Query.orderDesc("createdAt"), Query.orderDesc("$id"), Query.limit(MESSAGES_SHOWN)],
  });
  const stored = rows.map(toStored).reverse();
  // Names are looked up for staff. For a student they are looked up only when a technician wrote: messageView then
  // gives the student that technician's name and no other name, also when the job has since gone to another technician.
  const names = actor.role !== "student" || stored.some((m) => m.authorRole === "technician") ? await currentNames() : null;
  // Without the list of names: the student's own name, and the name of the report's technician, which the student reads on the report anyway.
  const nameOf = (accountId: string) =>
    names?.get(accountId) ?? (accountId === report.studentId ? report.studentName : accountId === report.assignedToId ? report.assignedTo : null);
  return {
    messages: stored.map((m) => messageView(m, actor, nameOf)),
    closed: report.status === "closed",
    more: total > rows.length,
  };
}

/** Add a message to a report. The other side is told that a message came, never what it says. */
export async function sendMessage(actor: Actor, reportId: string, body: unknown, request?: Request): Promise<MessageView> {
  const report = await getReportFor(actor, reportId);
  const problem = writeProblem(actor, report);
  if (problem) throw new HttpError(403, problem);
  const parsed = messageInputSchema.safeParse(body);
  if (!parsed.success) throw new HttpError(400, firstError(parsed));

  // Counting and writing happen under a lock, so two messages sent at the same moment cannot both pass the limit.
  return oneAtATime("report-message", actor.id, async () => {
    const { tablesDB } = adminServices();
    const { total } = await tablesDB.listRows({ ...messageTable, queries: [Query.equal("authorId", actor.id), Query.greaterThan("createdAt", messageWindowStart()), Query.limit(1)] });
    const over = messageLimitProblem(total, actor.role);
    if (over) {
      await recordEvent({ type: "rate-limited", outcome: "refused", actorId: actor.id, actorRole: actor.role, targetType: "report-message", targetId: reportId, detail: `Limit of ${messageLimitFor(actor.role)} messages in an hour reached.` }, request);
      throw new HttpError(429, over);
    }

    const now = new Date().toISOString();
    const stored: StoredMessage = { id: ID.unique(), authorId: actor.id, authorRole: actor.role, text: parsed.data.text, createdAt: now };
    // A student's message is announced to the administrators and to the warden of the report's dormitory.
    const fromStudent = actor.role === "student";
    const outgoing = messageNotifications(report, actor, fromStudent ? await administratorIds() : [], fromStudent ? await wardenIdsOf(report.dormitoryId) : []);
    await inTransaction(async (transactionId) => {
      await tablesDB.createRow({
        ...messageTable, rowId: stored.id, transactionId, permissions: [],
        data: { reportId, reportOwnerId: report.studentId, authorId: stored.authorId, authorRole: stored.authorRole, text: stored.text, createdAt: now },
      });
      // The report remembers when the last message came and from which side, so a list can show that somebody waits for an answer.
      // A message from the office is its answer to "Ask again": the report then leaves the front of the queue (lib/ask-again.ts).
      const answered = !fromStudent && report.askAgainWaiting ? { askAgainWaiting: false } : {};
      await tablesDB.updateRow({ ...reportTable, rowId: reportId, transactionId, data: { lastMessageAt: now, lastMessageFrom: sideOf(actor.role), ...answered } });
      for (const m of outgoing) await notify(transactionId, m.userId, m.message, now);
    });
    return messageView(stored, actor, () => actor.name);
  });
}
