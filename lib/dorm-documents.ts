/**
 * Dormitory texts with versions (Group G of the owner's order of 2026-12-07,
 * items 29, 33 and 34). Pure (no Appwrite, no Next.js, no React) so every
 * rule can be unit tested. Module document: docs/dorm-documents.md.
 *
 * An administrator writes, for one dormitory, five kinds of text and
 * publishes each as version 1, 2, 3 and so on: the rules, the agreement, the
 * text of a residence confirmation, the welcome text of "New here?" and the
 * first-week checklist. A version is never changed and never deleted; a new
 * version says in one line what changed. The tool writes none of these texts
 * itself: until an administrator writes one, the pages say "Not entered yet".
 *
 * Students of the dormitory confirm that they have read the newest rules,
 * and accept the newest agreement by typing their full name. A residence
 * confirmation is asked for by the student and issued by an administrator,
 * with the facts of the stay filled into the dormitory's confirmation text.
 *
 * Texts are shown as plain paragraphs, never as HTML.
 */
import { z } from "zod";
import type { Actor } from "./access";

export const DOCUMENT_KINDS = ["rules", "agreement", "confirmation", "welcome", "checklist"] as const;
export type DocumentKind = (typeof DOCUMENT_KINDS)[number];
/** The kinds a student confirms or accepts. */
export const ACCEPTED_KINDS = ["rules", "agreement"] as const;
export type AcceptedKind = (typeof ACCEPTED_KINDS)[number];

export const DOC_TITLE_MIN = 3;
export const DOC_TITLE_MAX = 120;
export const DOC_BODY_MIN = 20;
export const DOC_BODY_MAX = 12000;
export const DOC_NOTE_MIN = 3;
export const DOC_NOTE_MAX = 200;
/** The first-week checklist: at most this many items, one per line, each this long. */
export const CHECKLIST_MAX_ITEMS = 15;
export const CHECKLIST_ITEM_MIN = 3;
export const CHECKLIST_ITEM_MAX = 120;
/** How many versions an administrator publishes in any 60 minutes. */
export const DOC_PUBLISH_PER_HOUR = 20;
export const DOC_PUBLISH_WINDOW_MS = 60 * 60 * 1000;
/** How many versions of one text the administrator's page lists. */
export const DOC_VERSIONS_SHOWN = 20;

/** The placeholders a confirmation text may contain. The server fills them in from its records when the confirmation is issued. */
export const CONFIRMATION_PLACEHOLDERS = ["name", "studentNumber", "dormitory", "address", "room", "since", "date"] as const;
export type ConfirmationFacts = Record<(typeof CONFIRMATION_PLACEHOLDERS)[number], string>;

/** A confirmation text is kept, filled in, with each confirmation, in a column of 3,000 characters. */
export const CONFIRMATION_TEXT_MAX = 2500;
export const PURPOSE_MAX = 120;
export const SIGNER_MIN = 3;
export const SIGNER_MAX = 80;
export const CONFIRMATION_REASON_MIN = 3;
export const CONFIRMATION_REASON_MAX = 200;
/** How many confirmations one student asks for in any 30 days, and how many may wait at once. */
export const CONFIRMATIONS_PER_MONTH = 5;
export const CONFIRMATION_WINDOW_MS = 30 * 24 * 60 * 60 * 1000;
export const CONFIRMATIONS_WAITING_MAX = 1;
/** How many answers one administrator gives in any 60 minutes. */
export const CONFIRMATION_ANSWERS_PER_HOUR = 60;

/** Only an administrator writes and publishes the texts of a dormitory. */
export const canWriteDocuments = (actor: Actor): boolean => actor.role === "admin";
/** Only a student reads the texts of their own dormitory as a resident, confirms, accepts and asks for a confirmation. */
export const canAcceptDocuments = (actor: Actor): boolean => actor.role === "student";

/** The words of a text without the line endings of one system or another, and without spaces at the ends of lines. */
export const cleanBody = (text: string): string => text.replace(/\r\n?/g, "\n").split("\n").map((line) => line.trimEnd()).join("\n").trim();

/** The items of a checklist: one per line, without empty lines and without a "-" or "*" at the start. */
export const checklistItems = (body: string): string[] =>
  cleanBody(body).split("\n").map((line) => line.replace(/^[-*•]\s*/, "").trim()).filter(Boolean);

/** The placeholders in braces that a text uses. */
export const placeholdersIn = (text: string): string[] => [...new Set([...text.matchAll(/\{(\w+)\}/g)].map((m) => m[1]))];

/** Why this text cannot be a version of this kind, or null. */
export function bodyProblem(kind: DocumentKind, body: string): string | null {
  if (kind === "checklist") {
    const items = checklistItems(body);
    if (items.length === 0) return "Write at least one item, one per line.";
    if (items.length > CHECKLIST_MAX_ITEMS) return `A checklist has at most ${CHECKLIST_MAX_ITEMS} items.`;
    const long = items.find((item) => item.length > CHECKLIST_ITEM_MAX || item.length < CHECKLIST_ITEM_MIN);
    if (long) return `Each item must be ${CHECKLIST_ITEM_MIN} to ${CHECKLIST_ITEM_MAX} characters long.`;
    return null;
  }
  if (kind === "confirmation") {
    if (body.length > CONFIRMATION_TEXT_MAX) return `A confirmation text must be at most ${CONFIRMATION_TEXT_MAX} characters.`;
    const unknown = placeholdersIn(body).filter((name) => !(CONFIRMATION_PLACEHOLDERS as readonly string[]).includes(name));
    if (unknown.length) return `The text names a placeholder that does not exist: {${unknown[0]}}. Use only ${CONFIRMATION_PLACEHOLDERS.map((p) => `{${p}}`).join(", ")}.`;
    if (!placeholdersIn(body).includes("name")) return "A confirmation must contain the placeholder {name}.";
  }
  return null;
}

/** A new version, as the administrator's form sends it. Who publishes it and its number are the server's to decide. */
export const documentInputSchema = z.object({
  dormitoryId: z.string({ message: "Choose the dormitory." }).trim().min(1, "Choose the dormitory.").max(36),
  kind: z.enum(DOCUMENT_KINDS, { message: "Choose which text this is." }),
  title: z.string({ message: "Write the title." }).trim()
    .min(DOC_TITLE_MIN, `The title must be at least ${DOC_TITLE_MIN} characters.`)
    .max(DOC_TITLE_MAX, `The title must be at most ${DOC_TITLE_MAX} characters.`),
  body: z.string({ message: "Write the text." }).transform(cleanBody)
    .pipe(z.string().min(DOC_BODY_MIN, `The text must be at least ${DOC_BODY_MIN} characters.`).max(DOC_BODY_MAX, `The text must be at most ${DOC_BODY_MAX} characters.`)),
  changeNote: z.string().trim().max(DOC_NOTE_MAX, `The note on what changed must be at most ${DOC_NOTE_MAX} characters.`).optional(),
}).strict();
export type DocumentInput = z.infer<typeof documentInputSchema>;

/** Why a new version cannot be published with this note on what changed, or null. Version 1 needs none; every later one does. */
export const changeNoteProblem = (nextVersion: number, note: string | undefined): string | null =>
  nextVersion > 1 && (note ?? "").trim().length < DOC_NOTE_MIN ? `Say in one line what changed since version ${nextVersion - 1} (at least ${DOC_NOTE_MIN} characters).` : null;

export const publishLimitProblem = (publishedInLastHour: number): string | null =>
  publishedInLastHour >= DOC_PUBLISH_PER_HOUR ? `At most ${DOC_PUBLISH_PER_HOUR} versions can be published in an hour. Please try again later.` : null;

/** A name as a person types it, for comparing: no spaces at the ends, one space between words, small letters. */
export const nameKey = (name: string): string => name.normalize("NFC").trim().replace(/\s+/g, " ").toLocaleLowerCase("lt");

/** What a student sends to confirm the rules or accept the agreement. */
export const acceptInputSchema = z.object({
  documentId: z.string({ message: "Choose the text." }).trim().min(1).max(36),
  typedName: z.string().trim().max(120, "The name must be at most 120 characters.").optional(),
}).strict();

/** Why this student cannot accept this version now, or null. Only the newest version of the student's own dormitory is accepted, once. */
export function acceptProblem(doc: { kind: string; dormitoryId: string; isNewest: boolean }, studentDormitoryId: string | null, alreadyAccepted: boolean, typedName: string | undefined, accountName: string): string | null {
  if (!(ACCEPTED_KINDS as readonly string[]).includes(doc.kind)) return "This text is not one that students confirm.";
  if (!studentDormitoryId || doc.dormitoryId !== studentDormitoryId) return "This text is not for your dormitory.";
  if (!doc.isNewest) return "A newer version of this text was published. Please read the newest one.";
  if (alreadyAccepted) return doc.kind === "rules" ? "You have already confirmed this version." : "You have already accepted this version.";
  if (doc.kind === "agreement") {
    if (!typedName || nameKey(typedName) !== nameKey(accountName)) return `Type your full name as it is on your account: ${accountName}.`;
  }
  return null;
}

/** The facts of a stay that an agreement shows, in one line, as they are kept with an acceptance. */
export function agreementFactsLine(facts: { dormitory: string; room: string; bed: string | null; from: string; until: string | null; rentCents: number | null }): string {
  const rent = facts.rentCents === null ? "monthly rent not set" : `monthly rent ${(facts.rentCents / 100).toFixed(2)} EUR`;
  return `${facts.dormitory}, room ${facts.room}${facts.bed ? `, bed ${facts.bed}` : ""}; from ${facts.from}${facts.until ? ` until ${facts.until}` : ", no end date"}; ${rent}.`;
}

/** The confirmation text with the facts filled in. Every placeholder is known (bodyProblem), so nothing is left in braces. */
export const fillConfirmation = (template: string, facts: ConfirmationFacts): string =>
  template.replace(/\{(\w+)\}/g, (whole, name: string) => ((CONFIRMATION_PLACEHOLDERS as readonly string[]).includes(name) ? facts[name as keyof ConfirmationFacts] : whole));

export const confirmationRequestSchema = z.object({
  purpose: z.string().trim().max(PURPOSE_MAX, `The purpose must be at most ${PURPOSE_MAX} characters.`).optional(),
}).strict();

const reason = z.string({ message: "Write the reason." }).trim()
  .min(CONFIRMATION_REASON_MIN, `The reason must be at least ${CONFIRMATION_REASON_MIN} characters.`)
  .max(CONFIRMATION_REASON_MAX, `The reason must be at most ${CONFIRMATION_REASON_MAX} characters.`);
const signer = (what: string) => z.string({ message: `Write the ${what} of the person who signs.` }).trim()
  .min(SIGNER_MIN, `The ${what} must be at least ${SIGNER_MIN} characters.`).max(SIGNER_MAX, `The ${what} must be at most ${SIGNER_MAX} characters.`);

/** The administrator's answer to a request for a residence confirmation. */
export const confirmationAnswerSchema = z.discriminatedUnion("action", [
  z.object({ action: z.literal("issue"), signerName: signer("name"), signerPosition: signer("position") }),
  z.object({ action: z.literal("refuse"), reason }),
], { message: "Unknown action." });

export const CONFIRMATION_STATUSES = ["waiting", "issued", "refused"] as const;
export type ConfirmationStatus = (typeof CONFIRMATION_STATUSES)[number];

/** Why a student cannot ask for a confirmation now, or null. */
export function requestProblem(hasStay: boolean, waiting: number, inLastMonth: number): string | null {
  if (!hasStay) return "You need a room in a dormitory to ask for a residence confirmation.";
  if (waiting >= CONFIRMATIONS_WAITING_MAX) return "You have a request that waits for an answer. Please wait for it first.";
  if (inLastMonth >= CONFIRMATIONS_PER_MONTH) return `At most ${CONFIRMATIONS_PER_MONTH} confirmations can be asked for in 30 days.`;
  return null;
}

/** Why the administrator cannot answer this request now, or null. A request is answered once. */
export const answerProblem = (status: ConfirmationStatus): string | null => (status === "waiting" ? null : "This request has already been answered.");

/** Plain paragraphs of a text: blank lines separate them. Shown with the line breaks kept, never as HTML. */
export const paragraphsOf = (body: string): string[] => cleanBody(body).split(/\n{2,}/).filter((p) => p.trim().length > 0);

/** What the security event log says. Never a text, a name or a reason. */
export const publishedDetail = (kind: DocumentKind, version: number): string => `Version ${version} of the ${kind} text of a dormitory published.`;
export const acceptedDetail = (kind: AcceptedKind, version: number): string => (kind === "rules" ? `Rules, version ${version}, confirmed as read.` : `Agreement, version ${version}, accepted with the typed name.`);
export const requestedDetail = "Residence confirmation asked for.";
export const answeredConfirmationDetail = (action: "issue" | "refuse"): string => (action === "issue" ? "Residence confirmation issued." : "Residence confirmation refused, with a reason.");

/** A version as the pages show it: no account IDs, the name of who published it. */
export type DocumentVersion = { id: string; kind: DocumentKind; version: number; title: string; body: string; changeNote: string | null; publishedAt: string; publishedBy: string | null; sha256: string };
/** The administrator's view of one text of one dormitory. */
export type DocumentAdminView = {
  dormitories: { id: string; name: string }[];
  current: DocumentVersion | null;
  versions: Omit<DocumentVersion, "body">[];
  /** For the rules and the agreement: how many of today's students of the dormitory accepted the newest version, and the names of those who have not. */
  readers: { total: number; accepted: number; notYet: string[] } | null;
};
/** One text as a student sees it, with whether they accepted the newest version. */
export type StudentDocument = { current: DocumentVersion | null; acceptedAt: string | null; typedName: string | null; acceptedVersion: number | null };
/** A residence confirmation as its student sees it. */
export type MyConfirmation = { id: string; purpose: string | null; status: ConfirmationStatus; issuedText: string | null; signerName: string | null; signerPosition: string | null; decidedAt: string | null; reason: string | null; createdAt: string };
/** The student's page "Rules and documents". */
export type StudentDocuments = {
  hasRoom: boolean; dormitory: string; accountName: string;
  rules: StudentDocument; agreement: StudentDocument & { facts: string | null };
  confirmationText: boolean; confirmations: MyConfirmation[];
};
/** A request for a confirmation as the administrator sees it: the student's name and place, no account ID. */
export type ConfirmationRequest = MyConfirmation & { studentName: string | null; place: string; hasText: boolean };
