/**
 * Applications for a room on the server (lib/applications.ts): sending one
 * without an account, reading the answer with the code, the office's list,
 * and the decision. Server only.
 *
 * Sending and reading the answer are the two things in the system that a
 * person without a session can do with the database. So:
 *   - only the fields of the form are taken; the state, the time and who
 *     decided are set here and never come from a request;
 *   - two limits hold: per network address in 24 hours, and for everybody
 *     together in an hour. A refused form is written to the security event
 *     log without any personal data;
 *   - the code is shown once and is not stored. The row ID is a one-way
 *     hash of it, so a code leads to exactly one application and nobody can
 *     list applications without being an administrator;
 *   - the answer read with a code has no name, address or telephone number.
 *
 * An application is never deleted and its text is never changed. It is
 * decided once; the decision and its entry in the security event log are
 * written in one transaction. The telephone number is encrypted like the
 * one of a student.
 */
import { createHash, randomBytes } from "node:crypto";
import { Query } from "node-appwrite";
import { adminServices } from "../appwrite/server";
import { DATABASE_ID, TABLES } from "../appwrite/config";
import type { Actor } from "../access";
import { today } from "../accommodation";
import {
  APPLICATIONS_PER_ADDRESS_PER_DAY, APPLICATIONS_PER_HOUR_ALL, APPLICATIONS_SHOWN, APPLICATION_ADDRESS_WINDOW_MS, APPLICATION_ALL_WINDOW_MS,
  APPLICATION_CODE_LENGTH, APPLICATION_DECISIONS_PER_HOUR, APPLICATION_DECISION_WINDOW_MS, APPLICATION_STATUSES, addressLimitProblem, allLimitProblem,
  acceptedAddedDetail, applicationAddSchema, applicationDecisionSchema, applicationInputSchema, applicationListSchema, canDecideApplications, codeFromBytes, decidedDetail, decisionLimitProblem,
  decisionProblem, formatCode, listProblem, listedDetail, moveInProblem, normaliseCode, sentDetail, sortForOffice, withdrawProblem, withdrawnDetail,
  type ApplicationAnswer, type ApplicationStatus, type ApplicationsBoard, type DormitoryChoice,
} from "../applications";
import { firstError } from "../maintenance";
import { decryptField, encryptField } from "./crypto";
import { addressHashOf, recordEvent } from "./events";
import { HttpError } from "./http";
import { oneAtATime } from "./limiter";
import { currentNames } from "./names";
import { createStudent } from "./students";
import { administratorIds, notify } from "./notifications";
import { inTransaction } from "./transaction";

const table = { databaseId: DATABASE_ID, tableId: TABLES.roomApplications };
const dormitoryTable = { databaseId: DATABASE_ID, tableId: TABLES.dormitories };
const eventTable = { databaseId: DATABASE_ID, tableId: TABLES.securityEvents };
const NOT_FOUND = "Application not found.";
const NO_CODE = "No application with this code. Check the code and try again.";
const NO_PERMISSION = "You do not have permission to do this.";
/** Where the notification about a new application leads. */
const ADMIN_PAGE = "/admin/applications";
const isId = (value: string) => /^[A-Za-z0-9._-]{1,36}$/.test(value);
/** How long the list of dormitories for the form is kept, so that many visitors do not mean many readings. */
const CHOICES_CACHE_MS = 60 * 1000;

/** The row ID of the application that belongs to a code: a one-way hash, 32 signs. The code itself is stored nowhere. */
export const rowIdOfCode = (code: string): string => createHash("sha256").update(`dfrmms.room-application.v1:${code}`).digest("hex").slice(0, 32);
const phoneContext = (applicationId: string) => `room_applications.phone.${applicationId}`;

type Stored = {
  id: string; fullName: string; email: string; phoneEnc: string | null; dormitoryId: string | null; moveInDate: string; message: string | null;
  language: string; status: ApplicationStatus; decisionText: string | null; decidedAt: string | null; decidedById: string | null; createdAt: string;
  listedAt: string | null; withdrawnAt: string | null; studentId: string | null;
};

// eslint-disable-next-line @typescript-eslint/no-explicit-any
const toStored = (row: any): Stored => ({
  id: row.$id, fullName: row.fullName, email: row.email, phoneEnc: row.phoneEnc ?? null, dormitoryId: row.dormitoryId ?? null, moveInDate: row.moveInDate,
  message: row.message ?? null, language: row.language === "lt" ? "lt" : "en",
  // A state the list does not know counts as "waiting" for reading, and the decision checks the stored word itself.
  status: (APPLICATION_STATUSES as readonly string[]).includes(row.status) ? (row.status as ApplicationStatus) : "waiting",
  decisionText: row.decisionText ?? null, decidedAt: row.decidedAt ?? null, decidedById: row.decidedById ?? null, createdAt: row.createdAt,
  listedAt: row.listedAt ?? null, withdrawnAt: row.withdrawnAt ?? null, studentId: row.studentId ?? null,
});

/** The telephone number of an application, or null when there is none or it cannot be read. */
const phoneOf = (stored: Stored): string | null => {
  if (!stored.phoneEnc) return null;
  try {
    return decryptField(stored.phoneEnc, phoneContext(stored.id));
  } catch {
    return null;
  }
};

type DormitoryRow = { $id: string; name?: unknown; active?: unknown };
const openDormitories = async (): Promise<DormitoryChoice[]> => {
  const { rows } = await adminServices().tablesDB.listRows({ ...dormitoryTable, queries: [Query.limit(100)] });
  return (rows as unknown as DormitoryRow[])
    .filter((row) => row.active !== false)
    .map((row) => ({ id: row.$id, name: String(row.name ?? "") }))
    .sort((a, b) => a.name.localeCompare(b.name));
};

let kept: { at: number; choices: DormitoryChoice[] } | null = null;

/**
 * The dormitories the public form offers: the ID and the name of each
 * dormitory in use. No session is needed and none is read. The page reads
 * this on the server; there is no address under /api for it.
 */
export async function dormitoryChoices(now: Date = new Date()): Promise<DormitoryChoice[]> {
  if (kept && now.getTime() - kept.at < CHOICES_CACHE_MS) return kept.choices;
  kept = { at: now.getTime(), choices: await openDormitories() };
  return kept.choices;
}

const countSince = async (since: string, addressHash?: string): Promise<number> =>
  (await adminServices().tablesDB.listRows({
    ...table, queries: [...(addressHash ? [Query.equal("addressHash", addressHash)] : []), Query.greaterThan("createdAt", since), Query.limit(1)],
  })).total;

/**
 * Send an application. Anybody, without an account. Body: the fields of
 * applicationInputSchema and nothing else. Returns the code, shown once.
 */
export async function sendApplication(body: unknown, request?: Request): Promise<{ code: string }> {
  const parsed = applicationInputSchema.safeParse(body);
  if (!parsed.success) throw new HttpError(400, firstError(parsed));
  const input = parsed.data;
  const now = new Date();
  const dayProblem = moveInProblem(input.moveInDate, today(now));
  if (dayProblem) throw new HttpError(400, dayProblem);

  // A keyed hash of the sender's address, or null when the platform reports none (a local server). Never the address itself.
  const addressHash = addressHashOf(request);
  const refuse = async (detail: string, message: string): Promise<never> => {
    await recordEvent({ type: "rate-limited", outcome: "refused", targetType: "room-application", detail }, request);
    throw new HttpError(429, message);
  };

  // Counting and writing happen one after the other for one address, so forms sent together cannot both pass its limit.
  return oneAtATime("room-application", addressHash ?? "no-address", async () => {
    if (addressHash) {
      const over = addressLimitProblem(await countSince(new Date(now.getTime() - APPLICATION_ADDRESS_WINDOW_MS).toISOString(), addressHash));
      if (over) await refuse(`Limit of ${APPLICATIONS_PER_ADDRESS_PER_DAY} applications from one address in 24 hours reached.`, over);
    }
    const overAll = allLimitProblem(await countSince(new Date(now.getTime() - APPLICATION_ALL_WINDOW_MS).toISOString()));
    if (overAll) await refuse(`Limit of ${APPLICATIONS_PER_HOUR_ALL} applications from everybody in an hour reached.`, overAll);

    // The dormitory must be one the system has and uses. Its name is read here, never taken from the form.
    const dormitory = input.dormitoryId ? (await openDormitories()).find((one) => one.id === input.dormitoryId) ?? null : null;
    if (input.dormitoryId && !dormitory) throw new HttpError(400, "Choose a dormitory from the list.");

    const code = codeFromBytes(randomBytes(APPLICATION_CODE_LENGTH));
    const id = rowIdOfCode(code);
    const at = now.toISOString();
    const admins = await administratorIds();
    await inTransaction(async (transactionId) => {
      await adminServices().tablesDB.createRow({
        ...table, rowId: id, transactionId, permissions: [],
        data: {
          fullName: input.fullName, email: input.email, phoneEnc: input.phone ? encryptField(input.phone, phoneContext(id)) : null,
          dormitoryId: dormitory?.id ?? null, moveInDate: input.moveInDate, message: input.message, language: input.language,
          status: "waiting", addressHash, createdAt: at,
        },
      });
      await recordEvent({ type: "room-application-sent", outcome: "ok", targetType: "room-application", targetId: id, detail: sentDetail(dormitory?.name ?? null) }, request, transactionId);
      // The office is told that something waits. The message carries the dormitory and the day, not the name of the person.
      for (const adminId of admins) {
        await notify(transactionId, adminId, { type: "application-new", title: "New application for a room", body: `${dormitory?.name ?? "Any dormitory"}, from ${input.moveInDate}`, link: ADMIN_PAGE }, at);
      }
    });
    return { code: formatCode(code) };
  });
}

/**
 * The answer for the holder of a code. Anybody, without an account. Body:
 * { code }. A wrong code and a code that is not a code get the same answer.
 */
export async function applicationAnswer(body: unknown): Promise<ApplicationAnswer> {
  const code = normaliseCode((body as { code?: unknown } | null)?.code);
  if (!code) throw new HttpError(404, NO_CODE);
  const row = await adminServices().tablesDB.getRow({ ...table, rowId: rowIdOfCode(code) }).catch(() => null);
  if (!row) throw new HttpError(404, NO_CODE);
  const stored = toStored(row);
  const dormitoryName = stored.dormitoryId ? (await dormitoryChoices()).find((one) => one.id === stored.dormitoryId)?.name ?? null : null;
  // No name, no address, no telephone number and not who decided: the code shows the state and the answer only.
  return { status: stored.status, sentAt: stored.createdAt, moveInDate: stored.moveInDate, dormitoryName, answer: stored.decisionText, decidedAt: stored.decidedAt, listedAt: stored.listedAt, withdrawnAt: stored.withdrawnAt };
}

/** The office's list: what waits for a decision first. Administrators only. */
export async function applicationsBoard(actor: Actor): Promise<ApplicationsBoard> {
  if (!canDecideApplications(actor)) throw new HttpError(403, NO_PERMISSION);
  const [{ rows }, names, { rows: dormitories }] = await Promise.all([
    adminServices().tablesDB.listRows({ ...table, queries: [Query.orderDesc("createdAt"), Query.limit(APPLICATIONS_SHOWN)] }),
    currentNames(),
    adminServices().tablesDB.listRows({ ...dormitoryTable, queries: [Query.limit(100)] }),
  ]);
  const dormitoryName = new Map((dormitories as unknown as DormitoryRow[]).map((row) => [row.$id, String(row.name ?? "")]));
  const stored = sortForOffice(rows.map(toStored));
  return {
    // The contact details of the applicant are what the office needs to answer. Of an administrator only the name, never the ID of the account.
    applications: stored.map((a) => ({
      id: a.id, fullName: a.fullName, email: a.email, phone: phoneOf(a), dormitoryName: a.dormitoryId ? dormitoryName.get(a.dormitoryId) ?? null : null,
      moveInDate: a.moveInDate, message: a.message, language: a.language, createdAt: a.createdAt,
      status: a.status, answer: a.decisionText, decidedAt: a.decidedAt, decidedByName: a.decidedById ? names.get(a.decidedById) ?? null : null,
      listedAt: a.listedAt, withdrawnAt: a.withdrawnAt, studentId: a.studentId,
    })),
    waiting: stored.filter((a) => a.status === "waiting").length,
  };
}

/** Accept or reject an application, once. Administrators only. Body: { action: "accept", text? } or { action: "reject", text }. */
export async function decideApplication(actor: Actor, applicationId: string, body: unknown, request?: Request): Promise<{ status: ApplicationStatus; decidedAt: string }> {
  if (!canDecideApplications(actor)) throw new HttpError(403, NO_PERMISSION);
  if (!isId(applicationId)) throw new HttpError(404, NOT_FOUND);
  const parsed = applicationDecisionSchema.safeParse(body);
  if (!parsed.success) throw new HttpError(400, firstError(parsed));
  const decision = parsed.data;

  // One decision at a time for one application, so two administrators cannot both decide it.
  return oneAtATime("room-application-decision", applicationId, async () => {
    const row = await adminServices().tablesDB.getRow({ ...table, rowId: applicationId }).catch(() => null);
    if (!row) throw new HttpError(404, NOT_FOUND);
    // The stored word itself is checked: only an application that waits can be decided.
    const problem = decisionProblem({ status: String(row.status) });
    if (problem) throw new HttpError(409, problem);

    const since = new Date(Date.now() - APPLICATION_DECISION_WINDOW_MS).toISOString();
    const { total } = await adminServices().tablesDB.listRows({
      ...eventTable, queries: [Query.equal("type", "room-application-decided"), Query.equal("actorId", actor.id), Query.greaterThan("createdAt", since), Query.limit(1)],
    });
    const over = decisionLimitProblem(total);
    if (over) {
      await recordEvent({ type: "rate-limited", outcome: "refused", actorId: actor.id, actorRole: actor.role, targetType: "room-application", detail: `Hourly limit of ${APPLICATION_DECISIONS_PER_HOUR} decisions reached.` }, request);
      throw new HttpError(429, over);
    }

    const status: ApplicationStatus = decision.action === "accept" ? "accepted" : "rejected";
    const decidedAt = new Date().toISOString();
    await inTransaction(async (transactionId) => {
      await adminServices().tablesDB.updateRow({ ...table, rowId: applicationId, transactionId, data: { status, decisionText: decision.text, decidedAt, decidedById: actor.id } });
      await recordEvent({
        type: "room-application-decided", outcome: "ok", actorId: actor.id, actorRole: actor.role, targetType: "room-application", targetId: applicationId, detail: decidedDetail(decision.action),
      }, request, transactionId);
    });
    return { status, decidedAt };
  });
}

/* ------------------------------------------------------------------ */
/* Since 11 December 2026 (docs/partly-plan.md, item 5)                */
/* ------------------------------------------------------------------ */

/** Refuse a change of an administrator beyond the hourly limit of decisions. Putting on the list and deciding count together. */
async function checkDecisionLimit(actor: Actor, request?: Request): Promise<void> {
  const since = new Date(Date.now() - APPLICATION_DECISION_WINDOW_MS).toISOString();
  const { total } = await adminServices().tablesDB.listRows({
    ...eventTable, queries: [Query.equal("type", ["room-application-decided", "room-application-listed"]), Query.equal("actorId", actor.id), Query.greaterThan("createdAt", since), Query.limit(1)],
  });
  const over = decisionLimitProblem(total);
  if (!over) return;
  await recordEvent({ type: "rate-limited", outcome: "refused", actorId: actor.id, actorRole: actor.role, targetType: "room-application", detail: `Hourly limit of ${APPLICATION_DECISIONS_PER_HOUR} decisions reached.` }, request);
  throw new HttpError(429, over);
}

/**
 * Put an application that waits on the waiting list. Administrators only.
 * Body: { text? }, a note the applicant reads with the code. The
 * application still waits: it is accepted or rejected later.
 */
export async function listApplication(actor: Actor, applicationId: string, body: unknown, request?: Request): Promise<{ listedAt: string }> {
  if (!canDecideApplications(actor)) throw new HttpError(403, NO_PERMISSION);
  if (!isId(applicationId)) throw new HttpError(404, NOT_FOUND);
  const parsed = applicationListSchema.safeParse(body);
  if (!parsed.success) throw new HttpError(400, firstError(parsed));
  // The same lock as a decision, so an application is not put on the list while it is being decided.
  return oneAtATime("room-application-decision", applicationId, async () => {
    const row = await adminServices().tablesDB.getRow({ ...table, rowId: applicationId }).catch(() => null);
    if (!row) throw new HttpError(404, NOT_FOUND);
    const problem = listProblem({ status: String(row.status), listedAt: row.listedAt ?? null });
    if (problem) throw new HttpError(409, problem);
    await checkDecisionLimit(actor, request);
    const listedAt = new Date().toISOString();
    await inTransaction(async (transactionId) => {
      await adminServices().tablesDB.updateRow({ ...table, rowId: applicationId, transactionId, data: { listedAt, listedById: actor.id, decisionText: parsed.data.text } });
      await recordEvent({ type: "room-application-listed", outcome: "ok", actorId: actor.id, actorRole: actor.role, targetType: "room-application", targetId: applicationId, detail: listedDetail() }, request, transactionId);
    });
    return { listedAt };
  });
}

/**
 * The applicant withdraws an application that still waits. Anybody, without
 * an account, with the code. Body: { code }. A wrong code and a code that
 * is not a code get the same answer. Nothing is deleted: the application
 * gets the state "withdrawn" and the office is told.
 */
export async function withdrawApplication(body: unknown, request?: Request): Promise<{ status: ApplicationStatus; withdrawnAt: string }> {
  const code = normaliseCode((body as { code?: unknown } | null)?.code);
  if (!code) throw new HttpError(404, NO_CODE);
  const applicationId = rowIdOfCode(code);
  // The same lock as a decision: the office cannot decide it in the same moment.
  return oneAtATime("room-application-decision", applicationId, async () => {
    const row = await adminServices().tablesDB.getRow({ ...table, rowId: applicationId }).catch(() => null);
    if (!row) throw new HttpError(404, NO_CODE);
    const problem = withdrawProblem({ status: String(row.status) });
    if (problem) throw new HttpError(409, problem);
    const stored = toStored(row);
    const dormitoryName = stored.dormitoryId ? (await dormitoryChoices()).find((one) => one.id === stored.dormitoryId)?.name ?? null : null;
    const withdrawnAt = new Date().toISOString();
    const admins = await administratorIds().catch(() => []);
    await inTransaction(async (transactionId) => {
      await adminServices().tablesDB.updateRow({ ...table, rowId: applicationId, transactionId, data: { status: "withdrawn", withdrawnAt } });
      await recordEvent({ type: "room-application-withdrawn", outcome: "ok", targetType: "room-application", targetId: applicationId, detail: withdrawnDetail() }, request, transactionId);
      // As for a new application: the dormitory and the day, not the name of the person.
      for (const adminId of admins) {
        await notify(transactionId, adminId, { type: "application-withdrawn", title: "An application for a room was withdrawn", body: `${dormitoryName ?? "Any dormitory"}, from ${stored.moveInDate}`, link: ADMIN_PAGE }, withdrawnAt);
      }
    });
    return { status: "withdrawn", withdrawnAt };
  });
}

/**
 * "Accept and add the student": accept an application that waits and make
 * the student's account from it, with an invitation e-mail to set a
 * password. Administrators only. Body: { studentNumber, text? }. The name,
 * the e-mail address, the telephone and the language are read from the
 * stored application, never from the request. The room is given afterwards
 * on the student's page.
 *
 * The account is made by the same function as "Add student"
 * (lib/server/students.ts), with its checks and limits. If the application
 * cannot be marked after the account exists, the answer says so: the
 * account stays and plain "Accept" finishes the application.
 */
export async function acceptAndAddStudent(actor: Actor, applicationId: string, body: unknown, request?: Request): Promise<{ status: ApplicationStatus; decidedAt: string; studentId: string; invitationSent: boolean }> {
  if (!canDecideApplications(actor)) throw new HttpError(403, NO_PERMISSION);
  if (!isId(applicationId)) throw new HttpError(404, NOT_FOUND);
  const parsed = applicationAddSchema.safeParse(body);
  if (!parsed.success) throw new HttpError(400, firstError(parsed));
  const input = parsed.data;
  return oneAtATime("room-application-decision", applicationId, async () => {
    const row = await adminServices().tablesDB.getRow({ ...table, rowId: applicationId }).catch(() => null);
    if (!row) throw new HttpError(404, NOT_FOUND);
    const problem = decisionProblem({ status: String(row.status) });
    if (problem) throw new HttpError(409, problem);
    await checkDecisionLimit(actor, request);
    const stored = toStored(row);
    const student = await createStudent(actor, {
      name: stored.fullName.slice(0, 80), email: stored.email, studentNumber: input.studentNumber, phone: phoneOf(stored), preferredLanguage: stored.language, invite: true,
    }, request);
    const decidedAt = new Date().toISOString();
    try {
      await inTransaction(async (transactionId) => {
        await adminServices().tablesDB.updateRow({ ...table, rowId: applicationId, transactionId, data: { status: "accepted", decisionText: input.text, decidedAt, decidedById: actor.id, studentId: student.id } });
        await recordEvent({
          type: "room-application-decided", outcome: "ok", actorId: actor.id, actorRole: actor.role, subjectId: student.id, targetType: "room-application", targetId: applicationId, detail: acceptedAddedDetail(),
        }, request, transactionId);
      });
    } catch (err) {
      console.error("An application could not be marked after its student was added:", (err as { type?: string })?.type ?? "unknown error");
      throw new HttpError(500, "The student was added, but the application could not be marked as accepted. Press \"Accept\" to finish it.");
    }
    return { status: "accepted", decidedAt, studentId: student.id, invitationSent: student.invitationSent === true };
  });
}
