/**
 * Server-side operations on students and their profiles (Phase 3 of the
 * upgrade). Each function authorises the caller and applies the rules of
 * lib/students.ts. Server only.
 *
 * Who the caller is always comes from the session. Which student an
 * administrator works on comes from the path of the request and is looked
 * up here; a student's own profile is always the caller's own record.
 *
 * The telephone number and the emergency contact are stored encrypted
 * (lib/server/crypto.ts), bound to the student's record. They leave the
 * server in two cases only: to the student themselves, and to an
 * administrator who gave a reason, which is written to the security event
 * log where the student can read it (decision D61).
 */
import { randomBytes } from "node:crypto";
import { ID, Query } from "node-appwrite";
import { adminServices, guestServices } from "../appwrite/server";
import { DATABASE_ID, TABLES } from "../appwrite/config";
import type { Actor } from "../access";
import { allocationState, holdsPlace, today, type Allocation } from "../accommodation";
import { isActiveStatus } from "../maintenance";
import {
  MUST_CHANGE_LABEL, STUDENT_LIMITS, STUDENT_LIMIT_WINDOW_MS, accountStatusOf, canManageStudents, canUseOwnProfile, changedFields, contactReasonSchema, correctionNotice, editDetail, editProblem,
  HOME_ADDRESS_STORED_MAX, MORE_CONTACTS_MAX, MORE_CONTACTS_STORED_MAX, TOO_LONG_TO_STORE, asksInvitation, invitedStudentSchema, messageNoteText, newStudentSchema, noteInputSchema, officeMessageNotice, ownProfileInputSchema, placementProblem, startingPasswordSchema, studentEditSchema, studentLimitProblem, studentMessageSchema, suspendInputSchema,
  type AccountStatus, type EditableField, type EditableValues, type EmergencyContact, type InvitedStudentInput, type NewStudentInput, type OwnProfileInput, type StudentEditInput, type StudentLimitKind,
  type StudentRow, type VisitNotify,
} from "../students";
import { allocate } from "./accommodation";
import { decryptField, encryptField } from "./crypto";
import { recordEvent } from "./events";
import { HttpError, siteOrigin } from "./http";
import { currentNames } from "./names";
import { notify } from "./notifications";
import { roleFromLabels } from "./session";
import { slotsFromText, slotsToText } from "../visit-slots";
import { INVITES_PER_HOUR, invitationDetail } from "../student-import";
import { inTransaction } from "./transaction";

type Target = { databaseId: string; tableId: string };
const table = (tableId: string): Target => ({ databaseId: DATABASE_ID, tableId });
const profiles = table(TABLES.users);
const allocations = table(TABLES.allocations);
const rooms = table(TABLES.rooms);
const beds = table(TABLES.beds);
const dormitories = table(TABLES.dormitories);
const roomTypes = table(TABLES.roomTypes);
const reports = table(TABLES.reports);
const notes = table(TABLES.staffNotes);
const events = table(TABLES.securityEvents);

/* eslint-disable @typescript-eslint/no-explicit-any */
type Row = any;

/** Every row of a table that matches the queries, read page by page. */
async function allRows(target: Target, queries: string[] = []): Promise<Row[]> {
  const { tablesDB } = adminServices();
  const found: Row[] = [];
  for (let cursor: string | null = null; ; ) {
    const page: { rows: Row[] } = await tablesDB.listRows({ ...target, queries: [...queries, Query.limit(100), ...(cursor ? [Query.cursorAfter(cursor)] : [])] });
    found.push(...page.rows);
    if (page.rows.length < 100) return found;
    cursor = page.rows[page.rows.length - 1].$id;
  }
}

function parse<T>(schema: { safeParse: (v: unknown) => any }, body: unknown): T {
  const parsed = schema.safeParse(body);
  if (!parsed.success) throw new HttpError(400, parsed.error.issues[0]?.message ?? "Invalid request.");
  return parsed.data as T;
}
/* eslint-enable @typescript-eslint/no-explicit-any */

const NOT_FOUND = "Student not found.";
const isId = (value: string) => /^[A-Za-z0-9._-]{1,36}$/.test(value);

function requireAdmin(actor: Actor) {
  if (!canManageStudents(actor)) throw new HttpError(403, "You do not have permission to do this.");
}

/**
 * Refuses with "too many" when the hourly limit of a kind is reached. The
 * count comes from the stored rows, so it holds whichever server answers.
 * Students are counted for all administrators together; notes and looks at
 * contact details for the administrator who is asking.
 */
async function checkLimit(kind: StudentLimitKind, actor: Actor, request?: Request) {
  const since = new Date(Date.now() - STUDENT_LIMIT_WINDOW_MS).toISOString();
  const counted: Record<StudentLimitKind, { target: Target; queries: string[] }> = {
    students: { target: profiles, queries: [Query.equal("role", "student")] },
    notes: { target: notes, queries: [Query.equal("authorId", actor.id)] },
    contactLooks: { target: events, queries: [Query.equal("type", "contact-viewed"), Query.equal("actorId", actor.id)] },
  };
  const { target, queries } = counted[kind];
  const { total } = await adminServices().tablesDB.listRows({ ...target, queries: [...queries, Query.greaterThan("createdAt", since), Query.limit(1)] });
  const problem = studentLimitProblem(kind, total);
  if (!problem) return;
  await recordEvent({ type: "rate-limited", outcome: "refused", actorId: actor.id, actorRole: actor.role, targetType: kind, detail: `Hourly limit of ${STUDENT_LIMITS[kind]} reached.` }, request);
  throw new HttpError(429, problem);
}

/** The profile row of a student. Anything else (no row, a row of another role, a value that is not an ID) is "not found". */
async function studentRow(studentId: string): Promise<Row> {
  if (!isId(studentId)) throw new HttpError(404, NOT_FOUND);
  const row = await adminServices().tablesDB.getRow({ ...profiles, rowId: studentId }).catch(() => null);
  if (!row || row.role !== "student") throw new HttpError(404, NOT_FOUND);
  return row;
}

const toStay = (row: Row): Allocation & { bedId: string | null } => ({
  id: row.$id, residentId: row.residentId, roomId: row.roomId, dormitoryId: row.dormitoryId, startDate: row.startDate,
  endDate: row.endDate ?? null, status: row.status, rentOverrideCents: row.rentOverrideCents ?? null, bedId: row.bedId ?? null,
});

/** The stay a student is living under today, or else the next one that is coming. */
function stayOf<S extends Allocation>(stays: readonly S[], on: string): S | null {
  return stays.find((s) => allocationState(s, on) === "current") ?? [...stays].filter((s) => allocationState(s, on) === "upcoming").sort((a, b) => a.startDate.localeCompare(b.startDate))[0] ?? null;
}

const phoneContext = (studentId: string) => `users.phone.${studentId}`;
const emergencyContext = (studentId: string) => `users.emergency.${studentId}`;
const moreContactsContext = (studentId: string) => `users.emergencyMore.${studentId}`;
const homeContext = (studentId: string) => `users.homeAddress.${studentId}`;

/** A stored value that cannot be read (a changed key, a damaged value) is treated as "none", and said so in the server log without the value. */
function readSecret(stored: string | null | undefined, context: string): string | null {
  if (!stored) return null;
  try {
    return decryptField(stored, context);
  } catch {
    console.error("A stored contact value could not be decrypted:", context.split(".").slice(0, 2).join("."));
    return null;
  }
}
/** The telephone number stored for a student's profile row, readable, or null. For the technician's "Call student" (lib/server/call-student.ts), which logs the look before it uses this. */
export const storedPhoneOf = (row: { $id: string; phoneEnc?: string | null }): string | null => readSecret(row.phoneEnc, phoneContext(row.$id));

const readEmergency = (row: Row): EmergencyContact | null => {
  const text = readSecret(row.emergencyEnc, emergencyContext(row.$id));
  if (!text) return null;
  try {
    const value = JSON.parse(text) as EmergencyContact;
    return { name: String(value.name ?? ""), phone: String(value.phone ?? ""), relation: String(value.relation ?? "") };
  } catch {
    return null;
  }
};

/** An encrypted value that fits its column, or a refusal the student can read. Unusual letters take more room than the count of characters says. */
const fitting = (stored: string, max: number): string => {
  if (stored.length > max) throw new HttpError(400, TOO_LONG_TO_STORE);
  return stored;
};

/** The second and third emergency contact of a student (docs/partly-plan.md, item 4), or none. A value that cannot be read is none. */
const readMoreContacts = (row: Row): EmergencyContact[] => {
  const text = readSecret(row.emergencyMoreEnc, moreContactsContext(row.$id));
  if (!text) return [];
  try {
    const list = JSON.parse(text) as EmergencyContact[];
    return Array.isArray(list) ? list.slice(0, MORE_CONTACTS_MAX).map((value) => ({ name: String(value.name ?? ""), phone: String(value.phone ?? ""), relation: String(value.relation ?? "") })) : [];
  } catch {
    return [];
  }
};

/* ------------------------------------------------------------------ */
/* The list                                                            */
/* ------------------------------------------------------------------ */

export type StudentsData = { students: StudentRow[]; dormitories: { id: string; name: string }[] };

/** Every student, with where they live and how many faults they reported. Administrators only. No telephone numbers. */
export async function listStudents(actor: Actor): Promise<StudentsData> {
  requireAdmin(actor);
  const [profileRows, stayRows, roomRows, bedRows, dormitoryRows, reportRows, names] = await Promise.all([
    allRows(profiles, [Query.equal("role", "student")]), allRows(allocations), allRows(rooms), allRows(beds), allRows(dormitories),
    allRows(reports, [Query.select(["studentId"])]), currentNames(),
  ]);
  const on = today();
  const roomNumber = new Map(roomRows.map((r) => [r.$id as string, r.number as string]));
  const bedLetter = new Map(bedRows.map((b) => [b.$id as string, b.letter as string]));
  const dormitoryName = new Map(dormitoryRows.map((d) => [d.$id as string, d.name as string]));
  const reportCount = new Map<string, number>();
  for (const r of reportRows) reportCount.set(r.studentId, (reportCount.get(r.studentId) ?? 0) + 1);
  const staysOf = new Map<string, (Allocation & { bedId: string | null })[]>();
  for (const s of stayRows.map(toStay)) staysOf.set(s.residentId, [...(staysOf.get(s.residentId) ?? []), s]);

  const students = profileRows
    .map((p): StudentRow => {
      const stays = staysOf.get(p.$id) ?? [];
      const stay = stayOf(stays, on);
      return {
        id: p.$id,
        name: names.get(p.$id) || p.name,
        email: p.email,
        studentNumber: p.studentNumber ?? null,
        dormitoryId: stay?.dormitoryId ?? null,
        dormitoryName: stay ? dormitoryName.get(stay.dormitoryId) ?? null : null,
        roomNumber: stay ? roomNumber.get(stay.roomId) ?? null : null,
        bedLetter: stay?.bedId ? bedLetter.get(stay.bedId) ?? null : null,
        reports: reportCount.get(p.$id) ?? 0,
        status: accountStatusOf({ suspended: !!p.suspendedAt, hasStay: stays.some((s) => holdsPlace(s, on)), hadStay: stays.some((s) => s.status !== "cancelled") }),
        stayEnds: stay?.endDate ?? null,
      };
    })
    .sort((a, b) => a.name.localeCompare(b.name));
  return { students, dormitories: dormitoryRows.map((d) => ({ id: d.$id as string, name: d.name as string })).sort((a, b) => a.name.localeCompare(b.name)) };
}

/* ------------------------------------------------------------------ */
/* One student                                                         */
/* ------------------------------------------------------------------ */

export type StayView = {
  allocationId: string; dormitoryName: string; roomId: string; roomNumber: string; roomTypeName: string; bedLetter: string | null;
  startDate: string; endDate: string | null; current: boolean; roommates: { name: string; bedLetter: string | null }[];
};
export type StudentReportView = { id: string; title: string; category: string; urgency: string; technician: string | null; createdAt: string; status: string };
export type NoteView = { id: string; text: string; authorName: string; createdAt: string };
export type StudentDetails = {
  student: {
    id: string; name: string; email: string; studentNumber: string | null; university: string | null; preferredLanguage: string | null;
    status: AccountStatus; suspendedReason: string | null; mustChangePassword: boolean; registeredAt: string | null; lastSignInAt: string | null;
  };
  stay: StayView | null;
  /** Whether a telephone, emergency contacts and a home address are stored. The values themselves are not here. */
  contact: { hasPhone: boolean; hasEmergency: boolean; hasMoreContacts: boolean; hasHomeAddress: boolean };
  visit: { entryWhenOut: boolean; bestVisitTime: string | null; visitNotify: VisitNotify | null; visitSlots: string[] };
  reports: StudentReportView[];
  reportCounts: { total: number; inProgress: number; resolved: number; closed: number };
  notes: NoteView[];
};

/** Where a student lives, with the names of the people in the same room. */
async function stayView(studentId: string, names: ReadonlyMap<string, string>): Promise<{ view: StayView | null; hasStay: boolean; hadStay: boolean }> {
  const on = today();
  const own = (await allRows(allocations, [Query.equal("residentId", studentId)])).map(toStay);
  const facts = { hasStay: own.some((s) => holdsPlace(s, on)), hadStay: own.some((s) => s.status !== "cancelled") };
  const stay = stayOf(own, on);
  if (!stay) return { view: null, ...facts };
  const { tablesDB } = adminServices();
  const [room, dormitory, bedRows, others] = await Promise.all([
    tablesDB.getRow({ ...rooms, rowId: stay.roomId }).catch(() => null),
    tablesDB.getRow({ ...dormitories, rowId: stay.dormitoryId }).catch(() => null),
    allRows(beds, [Query.equal("roomId", stay.roomId)]),
    allRows(allocations, [Query.equal("roomId", stay.roomId), Query.equal("status", "active")]),
  ]);
  const type = room ? await tablesDB.getRow({ ...roomTypes, rowId: room.roomTypeId }).catch(() => null) : null;
  const letter = (bedId: string | null) => (bedId ? (bedRows.find((b) => b.$id === bedId)?.letter as string | undefined) ?? null : null);
  const roommates = others
    .map(toStay)
    .filter((s) => s.residentId !== studentId && allocationState(s, on) === "current")
    .map((s) => ({ name: names.get(s.residentId) ?? "A resident", bedLetter: letter(s.bedId) }))
    .sort((a, b) => a.name.localeCompare(b.name));
  return {
    view: {
      allocationId: stay.id, dormitoryName: dormitory?.name ?? "", roomId: stay.roomId, roomNumber: room?.number ?? "", roomTypeName: type?.name ?? "",
      bedLetter: letter(stay.bedId), startDate: stay.startDate, endDate: stay.endDate, current: allocationState(stay, on) === "current", roommates,
    },
    ...facts,
  };
}

const toReport = (row: Row): StudentReportView => ({
  id: row.$id, title: row.title, category: row.category, urgency: row.urgency, technician: row.assignedTo ?? null, createdAt: row.createdAt, status: row.status,
});

/** One student as an administrator sees them. The telephone and the emergency contact are not included; see `revealContact`. */
export async function getStudent(actor: Actor, studentId: string): Promise<StudentDetails> {
  requireAdmin(actor);
  const row = await studentRow(studentId);
  const names = await currentNames();
  const [account, place, reportRows, noteRows] = await Promise.all([
    adminServices().users.get({ userId: row.$id }).catch(() => null),
    stayView(row.$id, names),
    allRows(reports, [Query.equal("studentId", row.$id), Query.orderDesc("createdAt")]),
    // A project where the database step of Phase 3 has not been run has no table of notes yet: that is "none".
    allRows(notes, [Query.equal("studentId", row.$id), Query.orderDesc("createdAt")]).catch((err) => {
      if ((err as { code?: number })?.code === 404) return [];
      throw err;
    }),
  ]);
  const list = reportRows.map(toReport);
  return {
    student: {
      id: row.$id, name: names.get(row.$id) || row.name, email: row.email, studentNumber: row.studentNumber ?? null, university: row.university ?? null,
      preferredLanguage: row.preferredLanguage ?? null,
      status: accountStatusOf({ suspended: !!row.suspendedAt, hasStay: place.hasStay, hadStay: place.hadStay }),
      suspendedReason: row.suspendedAt ? row.suspendedReason ?? null : null,
      mustChangePassword: account?.labels?.includes(MUST_CHANGE_LABEL) === true,
      registeredAt: account?.registration ?? row.createdAt ?? null,
      lastSignInAt: account?.accessedAt || null,
    },
    stay: place.view,
    contact: { hasPhone: !!row.phoneEnc, hasEmergency: !!row.emergencyEnc, hasMoreContacts: !!row.emergencyMoreEnc, hasHomeAddress: !!row.homeAddressEnc },
    visit: { entryWhenOut: row.entryWhenOut === true, bestVisitTime: row.bestVisitTime ?? null, visitNotify: row.visitNotify ?? null, visitSlots: slotsFromText(row.visitSlots) },
    reports: list.slice(0, 50),
    reportCounts: {
      total: list.length,
      inProgress: list.filter((r) => isActiveStatus(r.status)).length,
      resolved: list.filter((r) => r.status === "resolved").length,
      closed: list.filter((r) => r.status === "closed").length,
    },
    notes: noteRows.map((n) => ({ id: n.$id, text: n.text, authorName: names.get(n.authorId) ?? "Staff", createdAt: n.createdAt })),
  };
}

/**
 * Show an administrator a student's telephone and emergency contact. A
 * reason is required. The look is written to the security event log with the
 * reason, and the student can read that entry (without the administrator's
 * name) under "Access to your data".
 */
export async function revealContact(actor: Actor, studentId: string, body: unknown, request?: Request): Promise<{ phone: string | null; emergency: EmergencyContact | null; moreContacts: EmergencyContact[]; homeAddress: string | null }> {
  requireAdmin(actor);
  const { reason } = parse<{ reason: string }>(contactReasonSchema, body);
  const row = await studentRow(studentId);
  await checkLimit("contactLooks", actor, request);
  // The entry is written before anything is returned, and in a transaction: if it cannot be saved the request fails, so a look that is not recorded does not happen.
  await inTransaction(async (transactionId) => {
    await recordEvent({
      type: "contact-viewed", outcome: "ok", actorId: actor.id, actorRole: actor.role, subjectId: row.$id,
      targetType: "account", targetId: row.$id, detail: `Reason given: ${reason}`,
    }, request, transactionId);
  });
  // The further contacts and the home address are shown in the same look, with the same reason and the same line in the log.
  return { phone: readSecret(row.phoneEnc, phoneContext(row.$id)), emergency: readEmergency(row), moreContacts: readMoreContacts(row), homeAddress: readSecret(row.homeAddressEnc, homeContext(row.$id)) };
}

/* ------------------------------------------------------------------ */
/* Adding a student                                                    */
/* ------------------------------------------------------------------ */

/**
 * Create a student: the sign-in account, its role, the mark that the
 * starting password must be replaced, the profile and, when a room was
 * chosen, the stay in it (with the bed, if one was chosen). Administrators
 * only. A failure half-way removes what was made, so no account is left
 * without a profile.
 */
export async function createStudent(actor: Actor, body: unknown, request?: Request): Promise<{ id: string; name: string; email: string; invitationSent?: boolean }> {
  requireAdmin(actor);
  // Group G, item 30: with "invite": true there is no typed password; the student gets an invitation e-mail.
  const invited = asksInvitation(body);
  const input = invited ? { ...parse<InvitedStudentInput>(invitedStudentSchema, body), password: randomBytes(24).toString("base64url") } : parse<NewStudentInput>(newStudentSchema, body);
  const problem = placementProblem(input);
  if (problem) throw new HttpError(400, problem);
  await checkLimit("students", actor, request);

  const { users, tablesDB } = adminServices();
  const taken = await tablesDB.listRows({ ...profiles, queries: [Query.equal("studentNumber", input.studentNumber), Query.limit(1)] });
  if (taken.total > 0) throw new HttpError(409, "A student with this student ID already exists.");
  if (input.roomId) {
    // Checked before the account exists, so a wrong room leaves nothing behind.
    const room = await tablesDB.getRow({ ...rooms, rowId: input.roomId }).catch(() => null);
    if (!room) throw new HttpError(400, "Choose a room from the list.");
  }

  const userId = ID.unique();
  try {
    await users.create({ userId, email: input.email, password: input.password, name: input.name });
  } catch (err) {
    const e = err as { code?: number; type?: string };
    if (e.code === 409) throw new HttpError(409, "An account with this email already exists.");
    if (e.type === "password_recently_used" || e.type === "password_personal_data" || e.type === "user_password_mismatch") throw new HttpError(400, "That password is not allowed. Choose a different one.");
    if (e.code === 400) throw new HttpError(400, "The account could not be created. Check the email address and password.");
    console.error("Student account creation failed:", e.type ?? "unknown error");
    throw new HttpError(500, "Could not create the student. Please try again.");
  }

  try {
    // An invited student chooses their own password with the link, so they are not asked for a new one at first sign-in.
    await users.updateLabels({ userId, labels: invited ? ["student"] : ["student", MUST_CHANGE_LABEL] });
    await tablesDB.createRow({
      ...profiles, rowId: userId, permissions: [],
      data: {
        name: input.name, email: input.email, role: "student", studentNumber: input.studentNumber, university: input.university ?? null,
        preferredLanguage: input.preferredLanguage ?? null, entryWhenOut: false,
        ...(input.phone ? { phoneEnc: encryptField(input.phone, phoneContext(userId)) } : {}),
        createdAt: new Date().toISOString(),
      },
    });
    if (input.roomId) await allocate(actor, { residentId: userId, roomId: input.roomId, bedId: input.bedId ?? null, startDate: input.startDate ?? today(), endDate: input.endDate ?? null });
    await recordEvent({ type: "account-created", outcome: "ok", actorId: actor.id, actorRole: actor.role, subjectId: userId, targetType: "account", targetId: userId, detail: "Role: student." }, request);
    if (!invited) return { id: userId, name: input.name, email: input.email };
    // The account is made; a mail problem must not undo it. "Send the invitation again" repeats the e-mail.
    const invitationSent = await sendInvitation(actor, userId, input.email, request);
    return { id: userId, name: input.name, email: input.email, invitationSent };
  } catch (err) {
    // Do not leave a sign-in account without a role, a profile or the chosen room behind.
    await tablesDB.deleteRow({ ...profiles, rowId: userId }).catch(() => {});
    await users.delete({ userId }).catch(() => {});
    if (err instanceof HttpError) throw err;
    if ((err as { code?: number })?.code === 409) throw new HttpError(409, "A student with this student ID already exists.");
    console.error("Student setup failed, account removed:", (err as { type?: string })?.type ?? "unknown error");
    throw new HttpError(500, "Could not create the student. Please try again.");
  }
}

/**
 * Send the invitation e-mail: Appwrite's own e-mail with a link to the page
 * that sets a password (the e-mail of "Forgot your password?"). Returns
 * whether Appwrite took it; the reason of a failure is logged, never the
 * address. Group G, item 30 (FR-UX-16).
 */
async function sendInvitation(actor: Actor, userId: string, email: string, request?: Request): Promise<boolean> {
  try {
    await guestServices().account.createRecovery({ email, url: `${request ? siteOrigin(request) : "http://localhost:3000"}/reset-password` });
  } catch (err) {
    console.error("The invitation e-mail could not be sent:", (err as { type?: string })?.type ?? "unknown error");
    await recordEvent({ type: "invitation-sent", outcome: "failed", actorId: actor.id, actorRole: actor.role, subjectId: userId, targetType: "account", targetId: userId, detail: "Invitation e-mail could not be sent." }, request);
    return false;
  }
  await recordEvent({ type: "invitation-sent", outcome: "ok", actorId: actor.id, actorRole: actor.role, subjectId: userId, targetType: "account", targetId: userId, detail: invitationDetail }, request);
  return true;
}

/** "Send the invitation again" for one student. Administrators only; at most 50 an hour for one administrator. */
export async function inviteStudent(actor: Actor, studentId: string, request?: Request): Promise<{ invitationSent: boolean }> {
  requireAdmin(actor);
  const row = await studentRow(studentId);
  const since = new Date(Date.now() - STUDENT_LIMIT_WINDOW_MS).toISOString();
  const { total } = await adminServices().tablesDB.listRows({ ...events, queries: [Query.equal("type", "invitation-sent"), Query.equal("actorId", actor.id), Query.greaterThan("createdAt", since), Query.limit(1)] });
  if (total >= INVITES_PER_HOUR) {
    await recordEvent({ type: "rate-limited", outcome: "refused", actorId: actor.id, actorRole: actor.role, targetType: "invitation", detail: `Hourly limit of ${INVITES_PER_HOUR} invitations reached.` }, request);
    throw new HttpError(429, `At most ${INVITES_PER_HOUR} invitations can be sent in an hour. Please try again later.`);
  }
  return { invitationSent: await sendInvitation(actor, row.$id, String(row.email), request) };
}

/* ------------------------------------------------------------------ */
/* Correcting a student's details                                      */
/* ------------------------------------------------------------------ */

const ID_TAKEN = "A student with this student ID already exists.";

/**
 * Correct a student's name, student ID or university. Administrators only.
 * The name lives in the sign-in account, the one place a name is edited,
 * and the profile keeps a copy: both are changed, or neither. The security
 * event log records which fields were changed, by whom and when, and not
 * the values. Nothing else about the student can be changed from here: the
 * e-mail address, the room and the state of the account are not read.
 */
export async function updateStudent(actor: Actor, studentId: string, body: unknown, request?: Request): Promise<{ changed: EditableField[] }> {
  requireAdmin(actor);
  const input = parse<StudentEditInput>(studentEditSchema, body);
  const row = await studentRow(studentId);
  const { users, tablesDB } = adminServices();
  const account = await users.get({ userId: row.$id }).catch(() => null);
  if (!account || roleFromLabels(account.labels) !== "student") throw new HttpError(404, NOT_FOUND);

  const before: EditableValues = { name: account.name || row.name || "", studentNumber: row.studentNumber ?? null, university: row.university ?? null };
  const problem = editProblem(before, input);
  if (problem) throw new HttpError(400, problem);
  const changed = changedFields(before, input);
  // Saving what is already there writes nothing and logs nothing.
  if (changed.length === 0) return { changed };

  if (changed.includes("studentNumber") && input.studentNumber) {
    const taken = await tablesDB.listRows({ ...profiles, queries: [Query.equal("studentNumber", input.studentNumber), Query.limit(2)] });
    if (taken.rows.some((other: Row) => other.$id !== row.$id)) throw new HttpError(409, ID_TAKEN);
  }

  // The sign-in account first, as for a suspension: if the record cannot be written afterwards, the name goes back.
  if (changed.includes("name")) await users.updateName({ userId: row.$id, name: input.name });
  try {
    await inTransaction(async (transactionId) => {
      await tablesDB.updateRow({ ...profiles, rowId: row.$id, transactionId, data: { name: input.name, studentNumber: input.studentNumber, university: input.university } });
      await recordEvent({
        type: "account-changed", outcome: "ok", actorId: actor.id, actorRole: actor.role, subjectId: row.$id,
        targetType: "account", targetId: row.$id, detail: editDetail(changed),
      }, request, transactionId);
      // The student is told which of their details were corrected, in the same transaction; the values are read on "My profile".
      await notify(transactionId, row.$id, correctionNotice(changed), new Date().toISOString());
    });
  } catch (err) {
    if (changed.includes("name")) await users.updateName({ userId: row.$id, name: before.name ?? "" }).catch(() => {});
    // Two administrators gave two students the same ID at the same moment: the unique index refused the second.
    if ((err as { code?: number })?.code === 409) throw new HttpError(409, ID_TAKEN);
    throw err;
  }
  return { changed };
}

/* ------------------------------------------------------------------ */
/* Notes, suspension, a new starting password                          */
/* ------------------------------------------------------------------ */

/** Add a note about a student. Notes are only ever added: there is no operation that changes or removes one. */
export async function addNote(actor: Actor, studentId: string, body: unknown): Promise<NoteView> {
  requireAdmin(actor);
  const { text } = parse<{ text: string }>(noteInputSchema, body);
  const row = await studentRow(studentId);
  await checkLimit("notes", actor);
  const at = new Date().toISOString();
  const note = await adminServices().tablesDB.createRow({ ...notes, rowId: ID.unique(), permissions: [], data: { studentId: row.$id, authorId: actor.id, text, createdAt: at } });
  return { id: note.$id, text, authorName: actor.name, createdAt: at };
}

/**
 * "Message student": a short message from the dormitory office to one
 * student. The student gets it as a notification; the same text is kept on
 * the student's page as an internal note, so the office can see later what
 * was written, by whom and when. Both are saved together or not at all. It
 * counts towards the hourly limit for notes.
 */
export async function messageStudent(actor: Actor, studentId: string, body: unknown): Promise<NoteView> {
  requireAdmin(actor);
  const { text } = parse<{ text: string }>(studentMessageSchema, body);
  const row = await studentRow(studentId);
  await checkLimit("notes", actor);
  const at = new Date().toISOString();
  const noteId = ID.unique();
  const kept = messageNoteText(text);
  await inTransaction(async (transactionId) => {
    await adminServices().tablesDB.createRow({ ...notes, rowId: noteId, transactionId, permissions: [], data: { studentId: row.$id, authorId: actor.id, text: kept, createdAt: at } });
    await notify(transactionId, row.$id, officeMessageNotice(text), at);
  });
  return { id: noteId, text: kept, authorName: actor.name, createdAt: at };
}

/**
 * Suspend a student's account, or reactivate it. A suspended account cannot
 * sign in and loses its sessions; the room and the bed stay as they are.
 */
export async function setSuspended(actor: Actor, studentId: string, body: unknown, request?: Request): Promise<{ status: AccountStatus }> {
  requireAdmin(actor);
  const input = parse<{ suspended: boolean; reason?: string | null }>(suspendInputSchema, body);
  const row = await studentRow(studentId);
  const { users, tablesDB } = adminServices();
  const at = new Date().toISOString();
  // The sign-in account first: if that fails, the record does not claim a suspension that is not in force.
  await users.updateStatus({ userId: row.$id, status: !input.suspended });
  if (input.suspended) await users.deleteSessions({ userId: row.$id }).catch(() => {});
  try {
    await tablesDB.updateRow({
      ...profiles, rowId: row.$id,
      data: input.suspended ? { suspendedAt: at, suspendedById: actor.id, suspendedReason: input.reason ?? null } : { suspendedAt: null, suspendedById: null, suspendedReason: null },
    });
  } catch (err) {
    // The record could not be written: the sign-in account goes back to what it was, so the page and the account never disagree.
    await users.updateStatus({ userId: row.$id, status: input.suspended }).catch(() => {});
    throw err;
  }
  await recordEvent({
    type: input.suspended ? "account-suspended" : "account-reactivated", outcome: "ok", actorId: actor.id, actorRole: actor.role, subjectId: row.$id,
    targetType: "account", targetId: row.$id, detail: input.suspended ? `Reason given: ${input.reason}` : null,
  }, request);
  const own = (await allRows(allocations, [Query.equal("residentId", row.$id)])).map(toStay);
  const on = today();
  return { status: accountStatusOf({ suspended: input.suspended, hasStay: own.some((s) => holdsPlace(s, on)), hadStay: own.some((s) => s.status !== "cancelled") }) };
}

/**
 * Give a student a new starting password, typed by the administrator
 * (decision D54). The student is signed out everywhere and must choose
 * their own password at the next sign-in. The password is not logged,
 * stored or returned by this application.
 */
export async function setStartingPassword(actor: Actor, studentId: string, body: unknown, request?: Request): Promise<{ mustChangePassword: true }> {
  requireAdmin(actor);
  const { password } = parse<{ password: string }>(startingPasswordSchema, body);
  const row = await studentRow(studentId);
  const { users } = adminServices();
  const account = await users.get({ userId: row.$id }).catch(() => null);
  if (!account || roleFromLabels(account.labels) !== "student") throw new HttpError(404, NOT_FOUND);
  try {
    await users.updatePassword({ userId: row.$id, password });
  } catch (err) {
    const e = err as { code?: number; type?: string };
    if (e.code === 400 || e.type?.startsWith("password_")) throw new HttpError(400, "That password is not allowed. Choose a different one.");
    throw err;
  }
  await users.updateLabels({ userId: row.$id, labels: ["student", MUST_CHANGE_LABEL] });
  await users.deleteSessions({ userId: row.$id }).catch(() => {});
  await recordEvent({ type: "password-reset", outcome: "ok", actorId: actor.id, actorRole: actor.role, subjectId: row.$id, targetType: "account", targetId: row.$id }, request);
  return { mustChangePassword: true };
}

/* ------------------------------------------------------------------ */
/* The student's own profile                                           */
/* ------------------------------------------------------------------ */

export type OwnProfile = {
  name: string; email: string; studentNumber: string | null; university: string | null;
  phone: string | null; emergency: EmergencyContact | null; moreContacts: EmergencyContact[]; homeAddress: string | null;
  visit: { entryWhenOut: boolean; bestVisitTime: string | null; visitNotify: VisitNotify | null; visitSlots: string[] };
  home: { dormitoryName: string; roomNumber: string; roomTypeName: string; bedLetter: string | null; roommates: string[] } | null;
  reports: { total: number; unfinished: number; finished: number };
};

/** The caller's own profile. A student reads their own data in full, including their telephone and emergency contact. */
export async function getOwnProfile(actor: Actor): Promise<OwnProfile> {
  if (!canUseOwnProfile(actor)) throw new HttpError(403, "You do not have permission to do this.");
  const row = await studentRow(actor.id);
  const names = await currentNames();
  const [place, reportRows] = await Promise.all([stayView(row.$id, names), allRows(reports, [Query.equal("studentId", row.$id), Query.select(["status"])])]);
  const stay = place.view?.current ? place.view : null;
  return {
    name: names.get(row.$id) || row.name, email: row.email, studentNumber: row.studentNumber ?? null, university: row.university ?? null,
    phone: readSecret(row.phoneEnc, phoneContext(row.$id)), emergency: readEmergency(row), moreContacts: readMoreContacts(row), homeAddress: readSecret(row.homeAddressEnc, homeContext(row.$id)),
    visit: { entryWhenOut: row.entryWhenOut === true, bestVisitTime: row.bestVisitTime ?? null, visitNotify: row.visitNotify ?? null, visitSlots: slotsFromText(row.visitSlots) },
    // A roommate is a name and nothing else.
    home: stay ? { dormitoryName: stay.dormitoryName, roomNumber: stay.roomNumber, roomTypeName: stay.roomTypeName, bedLetter: stay.bedLetter, roommates: stay.roommates.map((r) => r.name) } : null,
    reports: {
      total: reportRows.length,
      unfinished: reportRows.filter((r) => r.status !== "closed" && r.status !== "resolved").length,
      finished: reportRows.filter((r) => r.status === "closed" || r.status === "resolved").length,
    },
  };
}

/**
 * Change the caller's own telephone, emergency contact and visit
 * preferences. Only these fields are read from the request; the record that
 * is changed is always the caller's own.
 */
export async function updateOwnProfile(actor: Actor, body: unknown): Promise<OwnProfile> {
  if (!canUseOwnProfile(actor)) throw new HttpError(403, "You do not have permission to do this.");
  const input = parse<OwnProfileInput>(ownProfileInputSchema, body);
  const row = await studentRow(actor.id);
  const data: Record<string, unknown> = {};
  if (input.phone !== undefined) data.phoneEnc = input.phone ? encryptField(input.phone, phoneContext(row.$id)) : null;
  if (input.emergency !== undefined) data.emergencyEnc = input.emergency ? encryptField(JSON.stringify(input.emergency), emergencyContext(row.$id)) : null;
  if (input.entryWhenOut !== undefined) data.entryWhenOut = input.entryWhenOut;
  if (input.bestVisitTime !== undefined) data.bestVisitTime = input.bestVisitTime;
  // docs/partly-plan.md, items 7 and 4. The ticks are stored as short codes; the address and the further contacts encrypted.
  if (input.visitSlots !== undefined) data.visitSlots = slotsToText(input.visitSlots) || null;
  if (input.homeAddress !== undefined) data.homeAddressEnc = input.homeAddress ? fitting(encryptField(input.homeAddress, homeContext(row.$id)), HOME_ADDRESS_STORED_MAX) : null;
  if (input.moreContacts !== undefined) data.emergencyMoreEnc = input.moreContacts.length ? fitting(encryptField(JSON.stringify(input.moreContacts), moreContactsContext(row.$id)), MORE_CONTACTS_STORED_MAX) : null;
  if (input.visitNotify !== undefined) data.visitNotify = input.visitNotify;
  if (Object.keys(data).length) await adminServices().tablesDB.updateRow({ ...profiles, rowId: row.$id, data });
  return getOwnProfile(actor);
}
