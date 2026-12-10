/**
 * Dormitory texts with versions and residence confirmations on the server
 * (lib/dorm-documents.ts). Server only.
 *
 * Only an administrator publishes a version. A student reads the texts of
 * the dormitory they live in today, confirms the newest rules, accepts the
 * newest agreement with their typed name, and asks for a residence
 * confirmation, which an administrator issues or refuses. Who the caller is,
 * where they live, their name and the facts of their stay come from the
 * server's own records. A text of another dormitory is "not for your
 * dormitory"; a confirmation of somebody else is "not found".
 *
 * Versions and acceptances are only added. A confirmation is answered once.
 * Each change and its line in the security event log are one transaction.
 */
import { createHash } from "node:crypto";
import { ID, Query } from "node-appwrite";
import { adminServices } from "../appwrite/server";
import { DATABASE_ID, TABLES } from "../appwrite/config";
import type { Actor } from "../access";
import { today } from "../accommodation";
import {
  ACCEPTED_KINDS, CONFIRMATIONS_PER_MONTH, CONFIRMATION_ANSWERS_PER_HOUR, CONFIRMATION_STATUSES, CONFIRMATION_WINDOW_MS, DOC_PUBLISH_PER_HOUR, DOC_PUBLISH_WINDOW_MS, DOC_VERSIONS_SHOWN, DOCUMENT_KINDS,
  acceptInputSchema, acceptProblem, acceptedDetail, agreementFactsLine, answerProblem, answeredConfirmationDetail, bodyProblem, canAcceptDocuments, canWriteDocuments, changeNoteProblem,
  confirmationAnswerSchema, confirmationRequestSchema, documentInputSchema, fillConfirmation, publishLimitProblem, publishedDetail, requestProblem, requestedDetail,
  type AcceptedKind, type ConfirmationRequest, type ConfirmationStatus, type DocumentAdminView, type DocumentKind, type DocumentVersion, type MyConfirmation, type StudentDocument, type StudentDocuments,
} from "../dorm-documents";
import { firstError } from "../maintenance";
import { rentFor } from "../payments";
import { bedLetterOfResident, residenceFor } from "./accommodation";
import { dormitoryPeople } from "./dormitory-people";
import { recordEvent } from "./events";
import { HttpError } from "./http";
import { oneAtATime } from "./limiter";
import { currentNames } from "./names";
import { administratorIds, notify } from "./notifications";
import { inTransaction } from "./transaction";
import { dormitoryNames, usableDormitory } from "./wardens";

const db = (tableId: string) => ({ databaseId: DATABASE_ID, tableId });
const docTable = db(TABLES.dormDocuments);
const acceptTable = db(TABLES.documentAcceptances);
const confirmTable = db(TABLES.residenceConfirmations);
const eventTable = db(TABLES.securityEvents);
const NO_PERMISSION = "You do not have permission to do this.";
const NOT_FOUND = "Not found.";
const STUDENT_PAGE = "/student/documents";
const ADMIN_PAGE = "/admin/confirmations";
const isId = (value: string) => /^[A-Za-z0-9._-]{1,36}$/.test(value);
const sha256 = (text: string) => createHash("sha256").update(text).digest("hex");
/** One acceptance per student and version: the row ID is made from both. */
export const acceptanceRowId = (documentId: string, studentId: string): string => sha256(`doc-accept:${documentId}:${studentId}`).slice(0, 32);
/** A read error of the database is an error; only "no such row" is null. */
const rowOrNull = <T>(promise: Promise<T>): Promise<T | null> => promise.catch((err) => {
  if ((err as { code?: number })?.code === 404) return null;
  throw err;
});

type StoredDoc = { id: string; dormitoryId: string; kind: DocumentKind; version: number; title: string; body: string; changeNote: string | null; sha256: string; publishedAt: string; publishedById: string };
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const toDoc = (row: any): StoredDoc => ({
  id: row.$id, dormitoryId: row.dormitoryId, kind: row.kind, version: row.version, title: row.title, body: row.body ?? "", changeNote: row.changeNote ?? null,
  sha256: row.sha256, publishedAt: row.publishedAt, publishedById: row.publishedById,
});
const viewOf = (doc: StoredDoc, names: ReadonlyMap<string, string>): DocumentVersion => ({
  id: doc.id, kind: doc.kind, version: doc.version, title: doc.title, body: doc.body, changeNote: doc.changeNote, publishedAt: doc.publishedAt, publishedBy: names.get(doc.publishedById) ?? null, sha256: doc.sha256,
});

/** The newest versions of one text of one dormitory, the newest first. */
async function versionsOf(dormitoryId: string, kind: DocumentKind, limit = DOC_VERSIONS_SHOWN): Promise<StoredDoc[]> {
  const { rows } = await adminServices().tablesDB.listRows({ ...docTable, queries: [Query.equal("dormitoryId", dormitoryId), Query.equal("kind", kind), Query.orderDesc("version"), Query.limit(limit)] });
  // The filters are applied again here.
  return rows.map(toDoc).filter((d) => d.dormitoryId === dormitoryId && d.kind === kind);
}
/** The newest version of one text of one dormitory, or null when none was published. */
export const newestOf = async (dormitoryId: string, kind: DocumentKind): Promise<StoredDoc | null> => (await versionsOf(dormitoryId, kind, 1))[0] ?? null;

/** Publish a new version of one text of one dormitory. Administrators only. Body: { dormitoryId, kind, title, body, changeNote? }. */
export async function publishDocument(actor: Actor, body: unknown, request?: Request): Promise<{ id: string; version: number }> {
  if (!canWriteDocuments(actor)) throw new HttpError(403, NO_PERMISSION);
  const parsed = documentInputSchema.safeParse(body);
  if (!parsed.success) throw new HttpError(400, firstError(parsed));
  const input = parsed.data;
  const wrong = bodyProblem(input.kind, input.body);
  if (wrong) throw new HttpError(400, wrong);
  if (!(await usableDormitory(input.dormitoryId))) throw new HttpError(400, "Choose a dormitory that is in use.");

  // One version at a time for one text, so two publications cannot get the same number (the unique index also refuses it).
  return oneAtATime("dorm-document", `${input.dormitoryId}:${input.kind}`, async () => {
    const { tablesDB } = adminServices();
    const since = new Date(Date.now() - DOC_PUBLISH_WINDOW_MS).toISOString();
    const { total } = await tablesDB.listRows({ ...eventTable, queries: [Query.equal("type", "document-published"), Query.equal("actorId", actor.id), Query.greaterThan("createdAt", since), Query.limit(1)] });
    const over = publishLimitProblem(total);
    if (over) {
      await recordEvent({ type: "rate-limited", outcome: "refused", actorId: actor.id, actorRole: actor.role, targetType: "dorm-document", detail: `Hourly limit of ${DOC_PUBLISH_PER_HOUR} published versions reached.` }, request);
      throw new HttpError(429, over);
    }
    const newest = await newestOf(input.dormitoryId, input.kind);
    const version = (newest?.version ?? 0) + 1;
    const noNote = changeNoteProblem(version, input.changeNote);
    if (noNote) throw new HttpError(400, noNote);
    const id = ID.unique();
    const at = new Date().toISOString();
    await inTransaction(async (transactionId) => {
      await tablesDB.createRow({
        ...docTable, rowId: id, transactionId, permissions: [],
        data: {
          dormitoryId: input.dormitoryId, kind: input.kind, version, title: input.title, body: input.body, changeNote: version > 1 ? input.changeNote!.trim() : null,
          sha256: sha256(`${input.title}\n${input.body}`), publishedAt: at, publishedById: actor.id,
        },
      });
      await recordEvent({ type: "document-published", outcome: "ok", actorId: actor.id, actorRole: actor.role, targetType: "dorm-document", targetId: id, detail: publishedDetail(input.kind, version) }, request, transactionId);
    });
    return { id, version };
  });
}

/** The administrator's view of one text of one dormitory: the newest version, the list of versions and, for the rules and the agreement, who has accepted it. */
export async function adminDocument(actor: Actor, dormitoryId: string, kind: string): Promise<DocumentAdminView> {
  if (!canWriteDocuments(actor)) throw new HttpError(403, NO_PERMISSION);
  const dormitories = [...(await dormitoryNames())].map(([id, name]) => ({ id, name }));
  if (!dormitoryId || !(DOCUMENT_KINDS as readonly string[]).includes(kind)) return { dormitories, current: null, versions: [], readers: null };
  if (!isId(dormitoryId)) throw new HttpError(400, "Choose the dormitory.");
  const [versions, names] = await Promise.all([versionsOf(dormitoryId, kind as DocumentKind), currentNames()]);
  const current = versions[0] ?? null;
  let readers: DocumentAdminView["readers"] = null;
  if (current && (ACCEPTED_KINDS as readonly string[]).includes(kind)) {
    const [people, accepted] = await Promise.all([
      dormitoryPeople(dormitoryId),
      adminServices().tablesDB.listRows({ ...acceptTable, queries: [Query.equal("documentId", current.id), Query.limit(5000)] }),
    ]);
    const done = new Set(accepted.rows.filter((r) => r.documentId === current.id).map((r) => r.studentId as string));
    const residents = people.flatMap((room) => room.residents);
    readers = {
      total: residents.length,
      accepted: residents.filter((r) => done.has(r.residentId)).length,
      // Names only, never an account ID.
      notYet: residents.filter((r) => !done.has(r.residentId)).map((r) => r.name ?? "").filter(Boolean).sort().slice(0, 200),
    };
  }
  return {
    dormitories,
    current: current ? viewOf(current, names) : null,
    versions: versions.map((d) => {
      const { body: _body, ...rest } = viewOf(d, names);
      void _body;
      return rest;
    }),
    readers,
  };
}

/** The facts of a student's stay today: where, since when, until when, and the monthly rent. Null without a stay. */
async function stayFacts(studentId: string) {
  const residence = await residenceFor(studentId);
  if (!residence) return null;
  const { tablesDB } = adminServices();
  const [stay, room, dormitory, bed] = await Promise.all([
    tablesDB.getRow({ ...db(TABLES.allocations), rowId: residence.allocationId }),
    tablesDB.getRow({ ...db(TABLES.rooms), rowId: residence.roomId }),
    tablesDB.getRow({ ...db(TABLES.dormitories), rowId: residence.dormitoryId }),
    bedLetterOfResident(studentId),
  ]);
  const type = room.roomTypeId ? await rowOrNull(tablesDB.getRow({ ...db(TABLES.roomTypes), rowId: room.roomTypeId })) : null;
  const rentCents = rentFor(room.roomTypeId, stay.rentOverrideCents ?? null, typeof type?.rentCents === "number" ? type.rentCents : null);
  return {
    residence, from: String(stay.startDate), until: stay.endDate ? String(stay.endDate) : null, rentCents, bed,
    dormitory: String(dormitory.name ?? residence.dormitoryName), address: String(dormitory.address ?? ""), room: String(room.number ?? residence.roomNumber),
  };
}

/** The student's page: the newest rules and agreement of their dormitory, whether they accepted them, and their own confirmations. Students only. */
export async function studentDocuments(actor: Actor): Promise<StudentDocuments> {
  if (!canAcceptDocuments(actor)) throw new HttpError(403, NO_PERMISSION);
  const { tablesDB } = adminServices();
  const [facts, own, names] = await Promise.all([
    stayFacts(actor.id),
    tablesDB.listRows({ ...confirmTable, queries: [Query.equal("studentId", actor.id), Query.orderDesc("createdAt"), Query.limit(20)] }),
    currentNames(),
  ]);
  const confirmations: MyConfirmation[] = own.rows.filter((r) => r.studentId === actor.id).map(myConfirmation);
  const none: StudentDocument = { current: null, acceptedAt: null, typedName: null, acceptedVersion: null };
  if (!facts) return { hasRoom: false, dormitory: "", accountName: actor.name, rules: none, agreement: { ...none, facts: null }, confirmationText: false, confirmations };
  const dormitoryId = facts.residence.dormitoryId;
  const [rules, agreement, confirmation] = await Promise.all([newestOf(dormitoryId, "rules"), newestOf(dormitoryId, "agreement"), newestOf(dormitoryId, "confirmation")]);
  const mine = async (doc: StoredDoc | null): Promise<StudentDocument> => {
    if (!doc) return none;
    const accepted = await rowOrNull(tablesDB.getRow({ ...acceptTable, rowId: acceptanceRowId(doc.id, actor.id) }));
    return { current: viewOf(doc, names), acceptedAt: accepted?.acceptedAt ?? null, typedName: accepted?.typedName ?? null, acceptedVersion: accepted ? doc.version : null };
  };
  const line = agreementFactsLine({ dormitory: facts.dormitory, room: facts.room, bed: facts.bed, from: facts.from, until: facts.until, rentCents: facts.rentCents });
  return {
    hasRoom: true, dormitory: facts.dormitory, accountName: actor.name,
    rules: await mine(rules), agreement: { ...(await mine(agreement)), facts: line }, confirmationText: !!confirmation, confirmations,
  };
}

/** Confirm the newest rules, or accept the newest agreement with the typed full name. Students only. Body: { documentId, typedName? }. */
export async function acceptDocument(actor: Actor, body: unknown, request?: Request): Promise<{ acceptedAt: string; version: number }> {
  if (!canAcceptDocuments(actor)) throw new HttpError(403, NO_PERMISSION);
  const parsed = acceptInputSchema.safeParse(body);
  if (!parsed.success) throw new HttpError(400, firstError(parsed));
  const { documentId, typedName } = parsed.data;
  if (!isId(documentId)) throw new HttpError(404, NOT_FOUND);
  return oneAtATime("doc-accept", actor.id, async () => {
    const { tablesDB } = adminServices();
    const row = await rowOrNull(tablesDB.getRow({ ...docTable, rowId: documentId }));
    if (!row) throw new HttpError(404, NOT_FOUND);
    const doc = toDoc(row);
    const facts = await stayFacts(actor.id);
    // A text of another dormitory is not shown to this student at all.
    if (!facts || facts.residence.dormitoryId !== doc.dormitoryId) throw new HttpError(404, NOT_FOUND);
    const [newest, already] = await Promise.all([newestOf(doc.dormitoryId, doc.kind), rowOrNull(tablesDB.getRow({ ...acceptTable, rowId: acceptanceRowId(doc.id, actor.id) }))]);
    const problem = acceptProblem({ kind: doc.kind, dormitoryId: doc.dormitoryId, isNewest: newest?.id === doc.id }, facts.residence.dormitoryId, !!already, typedName, actor.name);
    if (problem) throw new HttpError(409, problem);
    const kind = doc.kind as AcceptedKind;
    const line = kind === "agreement" ? agreementFactsLine({ dormitory: facts.dormitory, room: facts.room, bed: facts.bed, from: facts.from, until: facts.until, rentCents: facts.rentCents }) : null;
    const at = new Date().toISOString();
    await inTransaction(async (transactionId) => {
      await tablesDB.createRow({
        ...acceptTable, rowId: acceptanceRowId(doc.id, actor.id), transactionId, permissions: [],
        data: {
          documentId: doc.id, kind, dormitoryId: doc.dormitoryId, studentId: actor.id, typedName: kind === "agreement" ? typedName!.trim() : null, facts: line,
          // What the student saw: the version and, for the agreement, the facts of their stay.
          sha256: line ? sha256(`${doc.sha256}\n${line}`) : doc.sha256, acceptedAt: at,
        },
      });
      await recordEvent({ type: "document-accepted", outcome: "ok", actorId: actor.id, actorRole: actor.role, targetType: "dorm-document", targetId: doc.id, detail: acceptedDetail(kind, doc.version) }, request, transactionId);
    });
    return { acceptedAt: at, version: doc.version };
  });
}

/* ---------------- Residence confirmations ---------------- */

type StoredConfirmation = MyConfirmation & { studentId: string; allocationId: string; dormitoryId: string };
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const toConfirmation = (row: any): StoredConfirmation => ({
  id: row.$id, studentId: row.studentId, allocationId: row.allocationId, dormitoryId: row.dormitoryId, purpose: row.purpose ?? null,
  status: ((CONFIRMATION_STATUSES as readonly string[]).includes(row.status) ? row.status : "refused") as ConfirmationStatus,
  issuedText: row.issuedText ?? null, signerName: row.signerName ?? null, signerPosition: row.signerPosition ?? null, decidedAt: row.decidedAt ?? null, reason: row.reason ?? null, createdAt: row.createdAt,
});
/** What a student gets of their own confirmation: no account ID. */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const myConfirmation = (row: any): MyConfirmation => {
  const { studentId: _s, allocationId: _a, dormitoryId: _d, ...rest } = toConfirmation(row);
  void _s; void _a; void _d;
  return rest;
};

/** A student asks for a residence confirmation. Body: { purpose? }. */
export async function requestConfirmation(actor: Actor, body: unknown, request?: Request): Promise<{ id: string }> {
  if (!canAcceptDocuments(actor)) throw new HttpError(403, NO_PERMISSION);
  const parsed = confirmationRequestSchema.safeParse(body);
  if (!parsed.success) throw new HttpError(400, firstError(parsed));
  return oneAtATime("confirmation", actor.id, async () => {
    const { tablesDB } = adminServices();
    const residence = await residenceFor(actor.id);
    const since = new Date(Date.now() - CONFIRMATION_WINDOW_MS).toISOString();
    const [waiting, recent] = await Promise.all([
      tablesDB.listRows({ ...confirmTable, queries: [Query.equal("studentId", actor.id), Query.equal("status", "waiting"), Query.limit(1)] }),
      tablesDB.listRows({ ...confirmTable, queries: [Query.equal("studentId", actor.id), Query.greaterThan("createdAt", since), Query.limit(1)] }),
    ]);
    const problem = requestProblem(!!residence, waiting.total, recent.total);
    if (problem) {
      // Only the limit of 30 days is a limit; no room and a request that still waits are states.
      const limited = !!residence && waiting.total === 0;
      if (limited) await recordEvent({ type: "rate-limited", outcome: "refused", actorId: actor.id, actorRole: actor.role, targetType: "residence-confirmation", detail: `Limit of ${CONFIRMATIONS_PER_MONTH} residence confirmations in 30 days reached.` }, request);
      throw new HttpError(limited ? 429 : 409, problem);
    }
    const id = ID.unique();
    const at = new Date().toISOString();
    const admins = await administratorIds().catch(() => []);
    await inTransaction(async (transactionId) => {
      await tablesDB.createRow({
        ...confirmTable, rowId: id, transactionId, permissions: [],
        data: { studentId: actor.id, allocationId: residence!.allocationId, dormitoryId: residence!.dormitoryId, purpose: parsed.data.purpose || null, status: "waiting", createdAt: at },
      });
      await recordEvent({ type: "confirmation-requested", outcome: "ok", actorId: actor.id, actorRole: actor.role, targetType: "residence-confirmation", targetId: id, detail: requestedDetail }, request, transactionId);
      for (const adminId of admins) await notify(transactionId, adminId, { type: "confirmation-requested", title: "A student asks for a residence confirmation", body: `${residence!.dormitoryName}. Open Confirmations to answer.`, link: ADMIN_PAGE }, at);
    });
    return { id };
  });
}

/** The administrator's list: the requests that wait first, then the newest answered ones. */
export async function listConfirmations(actor: Actor): Promise<{ requests: ConfirmationRequest[] }> {
  if (!canWriteDocuments(actor)) throw new HttpError(403, NO_PERMISSION);
  const { tablesDB } = adminServices();
  const [waiting, answered, names, dorms] = await Promise.all([
    tablesDB.listRows({ ...confirmTable, queries: [Query.equal("status", "waiting"), Query.orderAsc("createdAt"), Query.limit(200)] }),
    tablesDB.listRows({ ...confirmTable, queries: [Query.notEqual("status", "waiting"), Query.orderDesc("createdAt"), Query.limit(50)] }),
    currentNames(),
    dormitoryNames(),
  ]);
  const rows = [...waiting.rows, ...answered.rows].map(toConfirmation);
  const withText = new Set<string>();
  for (const dormitoryId of new Set(rows.filter((r) => r.status === "waiting").map((r) => r.dormitoryId))) if (await newestOf(dormitoryId, "confirmation")) withText.add(dormitoryId);
  return {
    requests: rows.map(({ studentId, allocationId: _a, dormitoryId, ...rest }) => {
      void _a;
      return { ...rest, studentName: names.get(studentId) ?? null, place: dorms.get(dormitoryId) ?? "", hasText: withText.has(dormitoryId) };
    }),
  };
}

/** Issue a confirmation with the signer's name and position, or refuse it with a reason. Administrators only, once. */
export async function answerConfirmation(actor: Actor, id: string, body: unknown, request?: Request): Promise<{ status: ConfirmationStatus }> {
  if (!canWriteDocuments(actor)) throw new HttpError(403, NO_PERMISSION);
  if (!isId(id)) throw new HttpError(404, NOT_FOUND);
  const parsed = confirmationAnswerSchema.safeParse(body);
  if (!parsed.success) throw new HttpError(400, firstError(parsed));
  const answer = parsed.data;
  return oneAtATime("confirmation-answer", id, async () => {
    const { tablesDB } = adminServices();
    const row = await rowOrNull(tablesDB.getRow({ ...confirmTable, rowId: id }));
    if (!row) throw new HttpError(404, NOT_FOUND);
    const asked = toConfirmation(row);
    const problem = answerProblem(asked.status);
    if (problem) throw new HttpError(409, problem);
    const since = new Date(Date.now() - 60 * 60 * 1000).toISOString();
    const { total } = await tablesDB.listRows({ ...eventTable, queries: [Query.equal("type", "confirmation-decided"), Query.equal("actorId", actor.id), Query.greaterThan("createdAt", since), Query.limit(1)] });
    if (total >= CONFIRMATION_ANSWERS_PER_HOUR) throw new HttpError(429, `At most ${CONFIRMATION_ANSWERS_PER_HOUR} answers can be given in an hour. Please try again later.`);
    const at = new Date().toISOString();
    const base = { type: "confirmation-decided" as const, outcome: "ok" as const, actorId: actor.id, actorRole: actor.role, subjectId: asked.studentId, targetType: "residence-confirmation", targetId: id };
    if (answer.action === "refuse") {
      await inTransaction(async (transactionId) => {
        await tablesDB.updateRow({ ...confirmTable, rowId: id, transactionId, data: { status: "refused", reason: answer.reason, decidedAt: at, decidedById: actor.id } });
        await recordEvent({ ...base, detail: answeredConfirmationDetail("refuse") }, request, transactionId);
        await notify(transactionId, asked.studentId, { type: "confirmation-refused", title: "Your residence confirmation was not issued", body: "Open Rules and documents to read the reason.", link: STUDENT_PAGE }, at);
      });
      return { status: "refused" };
    }
    const template = await newestOf(asked.dormitoryId, "confirmation");
    if (!template) throw new HttpError(409, "The confirmation text of this dormitory is not entered yet. Write it under Dormitory texts first.");
    const facts = await stayFacts(asked.studentId);
    if (!facts || facts.residence.allocationId !== asked.allocationId) throw new HttpError(409, "This student no longer lives in the room of the request. Refuse it with a reason.");
    const profile = await rowOrNull(tablesDB.getRow({ ...db(TABLES.users), rowId: asked.studentId }));
    const issuedText = fillConfirmation(template.body, {
      name: String(profile?.name ?? ""), studentNumber: String(profile?.studentNumber ?? ""), dormitory: facts.dormitory, address: facts.address, room: facts.room, since: facts.from, date: today(),
    });
    await inTransaction(async (transactionId) => {
      await tablesDB.updateRow({
        ...confirmTable, rowId: id, transactionId,
        data: { status: "issued", issuedText, documentId: template.id, signerName: answer.signerName, signerPosition: answer.signerPosition, decidedAt: at, decidedById: actor.id },
      });
      await recordEvent({ ...base, detail: answeredConfirmationDetail("issue") }, request, transactionId);
      await notify(transactionId, asked.studentId, { type: "confirmation-issued", title: "Your residence confirmation is ready", body: "Open Rules and documents to print it.", link: STUDENT_PAGE }, at);
    });
    return { status: "issued" };
  });
}

