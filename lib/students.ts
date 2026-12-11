/**
 * Students and their profiles: what is stored about a student, who may see
 * and change it, and the words for the state of an account. Pure (no
 * Appwrite, no React), so every rule has a unit test. Phase 3 of the upgrade
 * (docs/students-and-profiles.md).
 *
 * Three kinds of data, with three different rules:
 *   - What the office decides (name, e-mail address, student ID, room, bed,
 *     whether the account is suspended): only an administrator changes it.
 *   - What the student decides (telephone, emergency contact, how a repair
 *     visit should go): only the student changes it.
 *   - The contact details (telephone and emergency contact) are stored
 *     encrypted. An administrator sees them only after giving a reason; the
 *     look is recorded and the student can see that it happened (decision
 *     D61).
 */
import { z } from "zod";
import { VISIT_SLOTS_MAX, isVisitSlot } from "./visit-slots";
import type { Actor } from "./access";
import { passwordSchema } from "./auth-rules";
import { SETTINGS } from "./settings";

/* ------------------------------------------------------------------ */
/* The fields                                                          */
/* ------------------------------------------------------------------ */

/** The student ID as it is stored: without surrounding spaces, in capital letters, so "ab-12" and "AB-12" are one ID. */
export const studentNumberKey = (value: string): string => value.trim().toUpperCase();

export const studentNumberSchema = z
  .string()
  .trim()
  .min(3, "The student ID must be at least 3 characters.")
  .max(20, "The student ID must be at most 20 characters.")
  .regex(/^[A-Za-z0-9][A-Za-z0-9./-]*$/, "The student ID may contain letters, digits and . / - only.")
  .transform(studentNumberKey);

/** A telephone number as people write it: digits, spaces and + ( ) - with 6 to 15 digits in all. */
export const phoneSchema = z
  .string()
  .trim()
  .max(24, "The telephone number is too long.")
  .regex(/^\+?[0-9 ()-]+$/, "A telephone number may contain digits, spaces and + ( ) - only.")
  .refine((value) => {
    const digits = value.replace(/\D/g, "").length;
    return digits >= 6 && digits <= 15;
  }, "A telephone number has 6 to 15 digits.")
  .transform((value) => value.replace(/\s+/g, " "));

const emptyToNull = <T extends z.ZodTypeAny>(schema: T) => z.preprocess((value) => (typeof value === "string" && value.trim() === "" ? null : value), schema.nullable());

export const VISIT_NOTIFY_VALUES = ["app", "phone"] as const;
export type VisitNotify = (typeof VISIT_NOTIFY_VALUES)[number];

/** A home address is at most this long, and a student has at most this many emergency contacts besides the first. */
export const HOME_ADDRESS_MAX = 200;
export const MORE_CONTACTS_MAX = 2;
/** The length of the two encrypted columns (scripts/appwrite-setup.mjs). A value that would not fit is refused, not cut. */
export const HOME_ADDRESS_STORED_MAX = 1400;
export const MORE_CONTACTS_STORED_MAX = 1200;
export const TOO_LONG_TO_STORE = "This is too long to be stored. Please shorten it.";

export const emergencyContactSchema = z.object({
  name: z.string().trim().min(2, "Enter the name of your emergency contact.").max(80, "The name must be at most 80 characters."),
  phone: phoneSchema,
  relation: z.string().trim().max(40, "The relationship must be at most 40 characters.").default(""),
});
export type EmergencyContact = z.infer<typeof emergencyContactSchema>;

/**
 * What a student may change about themselves: their telephone, their
 * emergency contact and how a repair visit should go. Nothing else is read
 * from the request: name, e-mail address, student ID, room and bed are not
 * the student's to set.
 */
export const ownProfileInputSchema = z.object({
  phone: emptyToNull(phoneSchema).optional(),
  // null removes the emergency contact.
  emergency: emergencyContactSchema.nullable().optional(),
  entryWhenOut: z.boolean({ message: "Say whether staff may enter when you are out." }).optional(),
  bestVisitTime: emptyToNull(z.string().trim().max(80, "The best time must be at most 80 characters.")).optional(),
  visitNotify: z.enum(VISIT_NOTIFY_VALUES, { message: "Choose how you want to be told about a visit." }).optional(),
  // The "partly" rows of 11 December 2026 (docs/partly-plan.md), items 7 and 4: when the student is usually in the
  // room; a home address; and a second and third emergency contact.
  visitSlots: z.array(z.string().refine(isVisitSlot, "Choose the times from the list.")).max(VISIT_SLOTS_MAX, "Choose the times from the list.").optional(),
  homeAddress: emptyToNull(z.string().trim().max(HOME_ADDRESS_MAX, `The home address must be at most ${HOME_ADDRESS_MAX} characters.`)).optional(),
  moreContacts: z.array(emergencyContactSchema).max(MORE_CONTACTS_MAX, `At most ${MORE_CONTACTS_MAX + 1} emergency contacts can be stored.`).optional(),
});
export type OwnProfileInput = z.infer<typeof ownProfileInputSchema>;

const rowId = z.string().regex(/^[A-Za-z0-9._-]{1,36}$/, "Invalid reference.");
const day = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Enter a valid day.");

export const LANGUAGE_VALUES = ["en", "lt"] as const;

/**
 * Adding a student, as on the owner's form: who they are, a starting
 * password, and optionally where they live, from which day and until when.
 * The telephone is optional here; the student can add or change it later.
 */
export const newStudentSchema = z.object({
  name: z.string().trim().min(2, "Enter the student's full name.").max(80, "The name must be at most 80 characters."),
  studentNumber: studentNumberSchema,
  email: z.string().trim().toLowerCase().email("Enter a valid email address.").max(320),
  password: z.string().min(8, "The starting password must be at least 8 characters.").max(128, "The password is too long."),
  phone: emptyToNull(phoneSchema).optional(),
  university: emptyToNull(z.string().trim().max(80, "The university must be at most 80 characters.")).optional(),
  preferredLanguage: z.enum(LANGUAGE_VALUES, { message: "Choose a language from the list." }).nullish(),
  roomId: rowId.nullish(),
  bedId: rowId.nullish(),
  startDate: day.nullish(),
  endDate: day.nullish(),
});
export type NewStudentInput = z.infer<typeof newStudentSchema>;

/**
 * A new student with an invitation in place of a typed password (Group G of
 * the order of 2026-12-07, item 30; FR-UX-16): the same fields without the
 * password, and "invite": true. The account gets a random password that
 * nobody sees, and Appwrite's own e-mail sends a link to set a password.
 */
export const invitedStudentSchema = newStudentSchema.omit({ password: true }).extend({ invite: z.literal(true) });
export type InvitedStudentInput = z.infer<typeof invitedStudentSchema>;
/** True when the body asks for an invitation. The schema then decides whether the rest is right. */
export const asksInvitation = (body: unknown): boolean => typeof body === "object" && body !== null && (body as { invite?: unknown }).invite === true;

/** A bed, a move-in day and a contract end only make sense with a room, and the contract cannot end before it starts. Returns the problem, or null. */
export const placementProblem = (input: { roomId?: string | null; bedId?: string | null; startDate?: string | null; endDate?: string | null }): string | null => {
  if (input.bedId && !input.roomId) return "Choose the room before the bed.";
  if (input.startDate && !input.roomId) return "A move-in day needs a room.";
  if (input.endDate && !input.roomId) return "A contract end needs a room.";
  if (input.startDate && input.endDate && input.endDate < input.startDate) return "The contract cannot end before the move-in day.";
  return null;
};

/** Moving a student to another room, optionally straight into one of its beds. */
export const moveInputSchema = z.object({ roomId: rowId, bedId: rowId.nullish() });

/* ------------------------------------------------------------------ */
/* The state of an account                                             */
/* ------------------------------------------------------------------ */

export type AccountStatus = "active" | "suspended" | "moved-out";

/**
 * The state of a student's account, worked out and never typed in.
 * Suspended comes first: it is the one an administrator set on purpose.
 * "Moved out" is a student who had a room and has none now or coming.
 */
export function accountStatusOf(facts: { suspended: boolean; hasStay: boolean; hadStay: boolean }): AccountStatus {
  if (facts.suspended) return "suspended";
  return !facts.hasStay && facts.hadStay ? "moved-out" : "active";
}

export const suspendInputSchema = z
  .object({
    suspended: z.boolean({ message: "Say whether the account is suspended." }),
    reason: z.string().trim().max(200, "The reason must be at most 200 characters.").nullish(),
  })
  .refine((input) => !input.suspended || (input.reason ?? "").length >= 3, "Say in a few words why the account is suspended.");

/* ------------------------------------------------------------------ */
/* Correcting a student's details                                      */
/* ------------------------------------------------------------------ */

/**
 * What an administrator may correct about a student: the name, the student
 * ID and the university. Nothing else is read from the request. The e-mail
 * address is the sign-in name and stays; the room, the bed and the state of
 * the account have their own actions. An empty student ID or university
 * means "none". All three are sent every time, so the server always knows
 * the whole of what the administrator saw and saved.
 */
export const studentEditSchema = z.object({
  name: z.string().trim().min(2, "Enter the student's full name.").max(80, "The name must be at most 80 characters."),
  studentNumber: emptyToNull(studentNumberSchema),
  university: emptyToNull(z.string().trim().max(80, "The university must be at most 80 characters.")),
});
export type StudentEditInput = z.infer<typeof studentEditSchema>;

export const EDITABLE_FIELDS = ["name", "studentNumber", "university"] as const;
export type EditableField = (typeof EDITABLE_FIELDS)[number];
export type EditableValues = Record<EditableField, string | null>;

/**
 * A student ID that was given can be corrected and not removed: it is how
 * the office tells two students with the same name apart. A student from
 * before Phase 3 who has none may stay without one. Returns the problem, or
 * null.
 */
export const editProblem = (before: Pick<EditableValues, "studentNumber">, after: Pick<EditableValues, "studentNumber">): string | null =>
  before.studentNumber && !after.studentNumber ? "A student ID cannot be removed. Enter the correct one." : null;

/** Which of the three fields would change. Both sides are compared as they are stored; "none" is one value, however it is written. */
export const changedFields = (before: EditableValues, after: EditableValues): EditableField[] =>
  EDITABLE_FIELDS.filter((field) => (before[field] || null) !== (after[field] || null));

const FIELD_WORDS: Record<EditableField, string> = { name: "name", studentNumber: "student ID", university: "university" };

/** The line for the event log: which fields were changed and never their values, because a name is personal text. */
export const editDetail = (fields: readonly EditableField[]): string => `Changed: ${fields.map((field) => FIELD_WORDS[field]).join(", ")}.`;

/**
 * What a student is told after the dormitory office corrected their
 * details: which of them were corrected, never the old or the new values.
 * They read the values on "My profile".
 */
export const correctionNotice = (fields: readonly EditableField[]): { type: string; title: string; body: string; link: string } => ({
  type: "account-changed",
  title: "The dormitory office corrected your details",
  body: `Corrected: ${fields.map((field) => FIELD_WORDS[field]).join(", ")}. Open "My profile" to see them.`,
  link: "/student/profile",
});

/* ------------------------------------------------------------------ */
/* A message from the office to one student                            */
/* ------------------------------------------------------------------ */

export const STUDENT_MESSAGE_MIN = 5;
/** A notification holds 300 characters; the message must fit into one. */
export const STUDENT_MESSAGE_MAX = 280;

/** "Message student": a short message from the dormitory office. The student reads it under Notifications and cannot answer there. */
export const studentMessageSchema = z.object({
  text: z
    .string({ message: "Write the message." })
    .trim()
    .min(STUDENT_MESSAGE_MIN, `Write at least ${STUDENT_MESSAGE_MIN} characters.`)
    .max(STUDENT_MESSAGE_MAX, `A message is at most ${STUDENT_MESSAGE_MAX} characters.`),
});

/** What the student gets: the text itself, in a notification only that student can read. */
export const officeMessageNotice = (text: string): { type: string; title: string; body: string } => ({
  type: "office-message",
  title: "Message from the dormitory office",
  body: text,
});

/** How the message is kept on the student's page: as an internal note, which can never be changed or removed. */
export const MESSAGE_NOTE_PREFIX = "Message sent to the student: ";
export const messageNoteText = (text: string): string => `${MESSAGE_NOTE_PREFIX}${text}`;

/* ------------------------------------------------------------------ */
/* Staff notes, the reason for looking, passwords                      */
/* ------------------------------------------------------------------ */

/** A note staff keep about a student. Notes are added, never changed or removed. */
export const noteInputSchema = z.object({
  text: z.string().trim().min(3, "Write at least 3 characters.").max(1000, "A note is at most 1000 characters."),
});

/** Why an administrator needs to see a student's telephone and emergency contact. The student can read this reason. */
export const contactReasonSchema = z.object({
  reason: z.string().trim().min(10, "Say in at least 10 characters why you need the contact details.").max(300, "The reason must be at most 300 characters."),
});

export const startingPasswordSchema = z.object({ password: passwordSchema });

/** Changing one's own password: the current one proves who is asking, and the new one must differ. */
export const passwordChangeSchema = z
  .object({ current: z.string().min(1, "Enter your current password.").max(128), next: passwordSchema })
  .refine((input) => input.current !== input.next, "The new password must be different from the current one.");

/** The label on a sign-in account whose password was typed by somebody else and must be replaced. Only the server sets it. */
export const MUST_CHANGE_LABEL = "mustchangepw";

/** Where a person who must change their password is allowed to be. Everything else sends them here. */
export const CHANGE_PASSWORD_PAGE = "/change-password";

/* ------------------------------------------------------------------ */
/* Limits against misuse                                               */
/* ------------------------------------------------------------------ */

/** The limits below are counted over any 60 minutes. */
export const STUDENT_LIMIT_WINDOW_MS = 60 * 60 * 1000;

/**
 * How much of each kind may happen in one hour (the numbers are in
 * lib/settings.ts). They are far above normal use and exist to stop a
 * runaway script or a stolen administrator session. The limit on looking at
 * contact details also stops one person from reading everybody's telephone
 * number in one go.
 */
export const STUDENT_LIMITS = {
  students: SETTINGS.studentsAddedPerHour,
  notes: SETTINGS.staffNotesPerHour,
  contactLooks: SETTINGS.contactLooksPerHour,
} as const;
export type StudentLimitKind = keyof typeof STUDENT_LIMITS;

const LIMIT_WORDS: Record<StudentLimitKind, string> = {
  students: "students can be added",
  notes: "notes can be added",
  contactLooks: "looks at contact details are allowed",
};

/** The refusal when a limit is reached, or null while there is room. `usedInWindow` is counted from stored rows, never sent by a browser. */
export const studentLimitProblem = (kind: StudentLimitKind, usedInWindow: number): string | null =>
  usedInWindow >= STUDENT_LIMITS[kind] ? `At most ${STUDENT_LIMITS[kind]} ${LIMIT_WORDS[kind]} in one hour. Please try again later.` : null;

/* ------------------------------------------------------------------ */
/* Who may see and do what                                             */
/* ------------------------------------------------------------------ */

/** Only administrators see the list of students, a student's page and the staff notes. */
export const canManageStudents = (actor: Actor): boolean => actor.role === "admin";

/** A student reads and changes their own profile, and nobody else's. Staff have no profile of this kind. */
export const canUseOwnProfile = (actor: Actor): boolean => actor.role === "student";

/* ------------------------------------------------------------------ */
/* What is shown                                                       */
/* ------------------------------------------------------------------ */

/** One line of the list of students, for administrators. The e-mail address is there for the search; no telephone number. */
export type StudentRow = {
  id: string;
  name: string;
  email: string;
  studentNumber: string | null;
  dormitoryId: string | null;
  dormitoryName: string | null;
  roomNumber: string | null;
  bedLetter: string | null;
  reports: number;
  status: AccountStatus;
  /** The last day of the stay; null when it is open-ended or there is none. */
  stayEnds: string | null;
};

export type StudentFilter = { status?: AccountStatus | ""; dormitoryId?: string; q?: string };

/** Does a student pass the filters of the list? The search looks at the name, the student ID, the room number and the e-mail address. */
export function studentMatches(student: StudentRow, filter: StudentFilter): boolean {
  if (filter.status && student.status !== filter.status) return false;
  if (filter.dormitoryId && student.dormitoryId !== filter.dormitoryId) return false;
  const q = (filter.q ?? "").trim().toLowerCase();
  if (!q) return true;
  return [student.name, student.studentNumber ?? "", student.roomNumber ?? "", student.email].some((text) => text.toLowerCase().includes(q));
}

/** Where a student lives, as in the owner's list: "Dormitory A · 204, bed B", "Dormitory A · 204" when no bed is chosen, or an empty text for no room. */
export function placeLine(student: Pick<StudentRow, "dormitoryName" | "roomNumber" | "bedLetter">): string {
  if (!student.roomNumber) return "";
  return `${student.dormitoryName ?? ""} · ${student.roomNumber}${student.bedLetter ? `, bed ${student.bedLetter}` : ""}`.replace(/^ · /, "");
}

/**
 * A day as people read it: "30 Jun 2027". Takes a calendar day
 * (YYYY-MM-DD) or a full date and time; a calendar day is not shifted by a
 * time zone. Null or an unreadable value gives an empty text.
 */
export function dayLabel(value: string | null | undefined, locale = "en-GB"): string {
  if (!value) return "";
  const isDay = /^\d{4}-\d{2}-\d{2}$/.test(value);
  const date = new Date(isDay ? `${value}T00:00:00.000Z` : value);
  if (Number.isNaN(date.getTime())) return "";
  return new Intl.DateTimeFormat(locale, { day: "numeric", month: "short", year: "numeric", timeZone: isDay ? "UTC" : "Europe/Vilnius" }).format(date);
}

/**
 * The names of the people who live in the same room today. A student sees
 * names and nothing else about a roommate.
 */
export function roommateNames(
  stays: readonly { residentId: string; roomId: string; current: boolean }[],
  residentId: string,
  nameOf: (id: string) => string,
): string[] {
  const mine = stays.find((stay) => stay.residentId === residentId && stay.current);
  if (!mine) return [];
  return stays
    .filter((stay) => stay.current && stay.roomId === mine.roomId && stay.residentId !== residentId)
    .map((stay) => nameOf(stay.residentId))
    .sort((a, b) => a.localeCompare(b));
}
