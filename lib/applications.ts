/**
 * Applications for a room (item 34 of the owner's order of 2026-12-07, first
 * part; built on 2026-12-09 at the owner's wish: "students are able to apply
 * for a dorm room via a form … the admin … can accept or reject their
 * request with a valid reason"). Pure (no Appwrite, no Next.js, no React)
 * so every rule can be unit tested. Module document: docs/applications.md.
 *
 * The simple version: a person who has no account fills in a public form.
 * No account is made. The person is shown a code once and reads the answer
 * of the office with that code on the same page. Every administrator sees
 * the application and accepts it or rejects it with a reason, once.
 * Nothing is edited and nothing is deleted. After an acceptance the office
 * creates the student's account as before ("Add student").
 *
 * The form is the one place where somebody without a session sends data to
 * the system, so it has two limits (per address and for everybody
 * together) and takes nothing but the fields below.
 */
import { z } from "zod";
import type { Actor } from "./access";
import { isDay, type Day } from "./accommodation";
import { phoneSchema } from "./students";

export const APPLICATION_STATUSES = ["waiting", "accepted", "rejected"] as const;
export type ApplicationStatus = (typeof APPLICATION_STATUSES)[number];

export const APPLICATION_NAME_MIN = 3;
export const APPLICATION_NAME_MAX = 120;
export const APPLICATION_EMAIL_MAX = 254;
export const APPLICATION_MESSAGE_MAX = 1000;
/** How far ahead the day of moving in can be. */
export const APPLICATION_MAX_DAYS_AHEAD = 366;
/** The answer of the office: the reason of a rejection (always) or a note with an acceptance (may be empty). */
export const APPLICATION_ANSWER_MIN = 3;
export const APPLICATION_ANSWER_MAX = 500;

/** How many applications can come from one network address in any 24 hours. */
export const APPLICATIONS_PER_ADDRESS_PER_DAY = 3;
export const APPLICATION_ADDRESS_WINDOW_MS = 24 * 60 * 60 * 1000;
/** How many applications the system takes from everybody together in any 60 minutes. */
export const APPLICATIONS_PER_HOUR_ALL = 30;
export const APPLICATION_ALL_WINDOW_MS = 60 * 60 * 1000;
/** How many applications one administrator can decide in any 60 minutes. */
export const APPLICATION_DECISIONS_PER_HOUR = 60;
export const APPLICATION_DECISION_WINDOW_MS = 60 * 60 * 1000;
/** How many applications the office's page shows. */
export const APPLICATIONS_SHOWN = 200;

/**
 * The code an applicant is shown once. Twelve signs from an alphabet
 * without the look-alikes I, O, 0 and 1: 32 signs, so the code is one of
 * 32^12 (about 10^18) and cannot be found by trying.
 */
export const APPLICATION_CODE_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
export const APPLICATION_CODE_LENGTH = 12;

/** A code as typed ("abcd-efgh 2345") in its one stored form ("ABCDEFGH2345"), or null when it is not a code. */
export function normaliseCode(typed: unknown): string | null {
  if (typeof typed !== "string" || typed.length > 40) return null;
  const code = typed.replace(/[\s-]/g, "").toUpperCase();
  if (code.length !== APPLICATION_CODE_LENGTH) return null;
  for (const sign of code) if (!APPLICATION_CODE_ALPHABET.includes(sign)) return null;
  return code;
}

/** The code as it is shown: in three groups, "ABCD-EFGH-2345". */
export const formatCode = (code: string): string => (code.match(/.{1,4}/g) ?? []).join("-");

/** A code from random bytes (the server gives twelve from its random source). Each byte picks one of the 32 signs, all equally likely. */
export function codeFromBytes(bytes: Uint8Array): string {
  if (bytes.length < APPLICATION_CODE_LENGTH) throw new Error("Not enough random bytes for a code.");
  let code = "";
  for (let i = 0; i < APPLICATION_CODE_LENGTH; i++) code += APPLICATION_CODE_ALPHABET[bytes[i] % APPLICATION_CODE_ALPHABET.length];
  return code;
}

/** An empty field of the form, or one that was left out, counts as "not given". */
const emptyToNothing = (value: unknown): unknown => (value === null || (typeof value === "string" && value.trim() === "") ? undefined : value);

const emailSchema = z.string({ message: "Write your e-mail address." }).trim().toLowerCase()
  .max(APPLICATION_EMAIL_MAX, "The e-mail address is too long.")
  .regex(/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/, "Write a full e-mail address, for example name@example.com.");

/**
 * A new application. Only these fields are taken from the form. The state,
 * the time and the mark of the address are set by the server; a field that
 * is not listed here is refused, so nobody can send a state or a decision.
 */
export const applicationInputSchema = z.strictObject({
  fullName: z.string({ message: "Write your first name and surname." }).trim()
    .min(APPLICATION_NAME_MIN, `The name must be at least ${APPLICATION_NAME_MIN} characters.`)
    .max(APPLICATION_NAME_MAX, `The name must be at most ${APPLICATION_NAME_MAX} characters.`),
  email: emailSchema,
  /** Optional: the office may also call. */
  phone: z.preprocess(emptyToNothing, phoneSchema.optional()).transform((value) => value ?? null),
  /** The dormitory the applicant asks for, or empty for any. The server checks that it exists and is open. */
  dormitoryId: z.preprocess(emptyToNothing, z.string({ message: "Choose a dormitory from the list." }).regex(/^[A-Za-z0-9._-]{1,36}$/, "Choose a dormitory from the list.").optional()).transform((value) => value ?? null),
  moveInDate: z.string({ message: "Choose the day you want to move in." }).refine(isDay, "Choose the day you want to move in."),
  message: z.string().trim().max(APPLICATION_MESSAGE_MAX, `The message must be at most ${APPLICATION_MESSAGE_MAX} characters.`).optional().transform((value) => value || null),
  language: z.enum(["en", "lt"]).optional().transform((value) => value ?? "en"),
  /** The applicant says that they read what is stored about them. Without it nothing is stored. */
  privacyRead: z.literal(true, { message: "Tick the box to say that you have read the privacy notice." }),
}, { message: "The form has a field the system does not know." });
export type ApplicationInput = z.infer<typeof applicationInputSchema>;

/** The office's decision. A rejection always has a reason; an acceptance may have a note. */
export const applicationDecisionSchema = z.discriminatedUnion("action", [
  z.strictObject({
    action: z.literal("accept"),
    text: z.string().trim().max(APPLICATION_ANSWER_MAX, `The note must be at most ${APPLICATION_ANSWER_MAX} characters.`).optional().transform((value) => value || null),
  }),
  z.strictObject({
    action: z.literal("reject"),
    text: z.string({ message: "Write the reason." }).trim()
      .min(APPLICATION_ANSWER_MIN, `The reason must be at least ${APPLICATION_ANSWER_MIN} characters.`)
      .max(APPLICATION_ANSWER_MAX, `The reason must be at most ${APPLICATION_ANSWER_MAX} characters.`),
  }),
], { message: "Unknown action." });
export type ApplicationDecision = z.infer<typeof applicationDecisionSchema>;

/** Only an administrator reads the applications and decides them. */
export const canDecideApplications = (actor: Actor): boolean => actor.role === "admin";

const plusDays = (day: Day, days: number): Day => {
  const date = new Date(`${day}T00:00:00.000Z`);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
};

/** Why this day of moving in is refused, or null. Today counts; the past and a day too far ahead do not. */
export function moveInProblem(moveInDate: Day, todayIs: Day): string | null {
  if (moveInDate < todayIs) return "The day of moving in has already passed. Choose today or a later day.";
  if (moveInDate > plusDays(todayIs, APPLICATION_MAX_DAYS_AHEAD)) return `Choose a day within the next ${APPLICATION_MAX_DAYS_AHEAD} days.`;
  return null;
}

/** Why the form is not taken now, or null. The limit per address is checked first. */
export const addressLimitProblem = (fromThisAddressInLastDay: number): string | null =>
  fromThisAddressInLastDay >= APPLICATIONS_PER_ADDRESS_PER_DAY ? `At most ${APPLICATIONS_PER_ADDRESS_PER_DAY} applications can be sent from one place in 24 hours. Please try again later.` : null;
export const allLimitProblem = (fromEverybodyInLastHour: number): string | null =>
  fromEverybodyInLastHour >= APPLICATIONS_PER_HOUR_ALL ? "Too many applications are being sent right now. Please try again in an hour." : null;
export const decisionLimitProblem = (decidedInLastHour: number): string | null =>
  decidedInLastHour >= APPLICATION_DECISIONS_PER_HOUR ? `At most ${APPLICATION_DECISIONS_PER_HOUR} applications can be decided in an hour. Please try again later.` : null;

/** Why this application cannot be decided, or null. An application is decided once. */
export const decisionProblem = (application: { status: string }): string | null =>
  application.status === "waiting" ? null : "This application is already decided.";

/** What the security event log says. Never the name, the address or the text: the log is not the place for what a person wrote. */
export const sentDetail = (dormitoryName: string | null): string => `Application for a room sent (${dormitoryName ? `for ${dormitoryName}` : "any dormitory"}).`;
export const decidedDetail = (action: "accept" | "reject"): string => `Application for a room ${action === "accept" ? "accepted" : "rejected"}.`;

/**
 * The order of the office's list: the applications that wait first, the
 * one that has waited longest on top; then the decided ones, the newest
 * decision first.
 */
export function sortForOffice<T extends { status: string; createdAt: string; decidedAt: string | null }>(applications: readonly T[]): T[] {
  return [...applications].sort((a, b) => {
    const waitA = a.status === "waiting", waitB = b.status === "waiting";
    if (waitA !== waitB) return waitA ? -1 : 1;
    return waitA ? a.createdAt.localeCompare(b.createdAt) : (b.decidedAt ?? "").localeCompare(a.decidedAt ?? "");
  });
}

/**
 * What the holder of a code reads: the state and the answer of the office.
 * No name, no address and no telephone number: a code that somebody else
 * got hold of shows nothing about the person.
 */
export type ApplicationAnswer = {
  status: ApplicationStatus; sentAt: string; moveInDate: string; dormitoryName: string | null;
  answer: string | null; decidedAt: string | null;
};

/** An application as the office sees it: with the contact details, which the office needs to reach the applicant. */
export type OfficeApplication = {
  id: string; fullName: string; email: string; phone: string | null; dormitoryName: string | null;
  moveInDate: string; message: string | null; language: string; createdAt: string;
  status: ApplicationStatus; answer: string | null; decidedAt: string | null; decidedByName: string | null;
};
export type ApplicationsBoard = { applications: OfficeApplication[]; waiting: number };
/** The dormitories the form offers: the open ones, by name. */
export type DormitoryChoice = { id: string; name: string };
