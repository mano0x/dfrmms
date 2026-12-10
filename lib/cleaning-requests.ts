/**
 * Cleaning for students and supplies for cleaners (Group G of the owner's
 * order of 2026-12-07, item 31). Pure (no Appwrite, no Next.js, no React) so
 * every rule can be unit tested. Module document: docs/cleaning-requests.md.
 *
 * The simple version: a student sees the cleaning schedule of their own
 * dormitory (area, days, time; no cleaner's name) and writes a complaint
 * about one of its areas. A cleaner asks for supplies for a dormitory where
 * they clean. An administrator answers each once: "done" with an answer, or
 * "refused" with a reason. Nothing is deleted.
 */
import { z } from "zod";
import type { Actor } from "./access";

export const CLEANING_REQUEST_KINDS = ["complaint", "supplies"] as const;
export type CleaningRequestKind = (typeof CLEANING_REQUEST_KINDS)[number];
export const CLEANING_REQUEST_STATUSES = ["open", "done", "refused"] as const;
export type CleaningRequestStatus = (typeof CLEANING_REQUEST_STATUSES)[number];

export const COMPLAINT_MIN = 5;
export const COMPLAINT_MAX = 500;
export const SUPPLIES_MIN = 3;
export const SUPPLIES_MAX = 300;
export const ANSWER_MIN = 3;
export const ANSWER_MAX = 300;
/** How many complaints one student, and how many requests for supplies one cleaner, send in any 24 hours. */
export const COMPLAINTS_PER_DAY = 3;
export const SUPPLIES_PER_DAY = 10;
export const REQUEST_WINDOW_MS = 24 * 60 * 60 * 1000;
/** How many answers one administrator gives in any 60 minutes. */
export const ANSWERS_PER_HOUR = 60;

/** Who sends which kind: a student complains, a cleaner asks for supplies. */
export const kindFor = (actor: Actor): CleaningRequestKind | null => (actor.role === "student" ? "complaint" : actor.role === "cleaner" ? "supplies" : null);
/** Only an administrator answers. */
export const canAnswerCleaning = (actor: Actor): boolean => actor.role === "admin";

/** A student's complaint: the area, from the schedule of their own dormitory, and what is wrong. */
export const complaintSchema = z.object({
  areaId: z.string({ message: "Choose the area." }).trim().min(1, "Choose the area.").max(36),
  text: z.string({ message: "Write what is wrong." }).trim()
    .min(COMPLAINT_MIN, `Write at least ${COMPLAINT_MIN} characters.`).max(COMPLAINT_MAX, `Write at most ${COMPLAINT_MAX} characters.`),
}).strict();
/** A cleaner's request: the dormitory, one where they clean, and what is needed. */
export const suppliesSchema = z.object({
  dormitoryId: z.string({ message: "Choose the dormitory." }).trim().min(1, "Choose the dormitory.").max(36),
  text: z.string({ message: "Write what is needed." }).trim()
    .min(SUPPLIES_MIN, `Write at least ${SUPPLIES_MIN} characters.`).max(SUPPLIES_MAX, `Write at most ${SUPPLIES_MAX} characters.`),
}).strict();
/** The administrator's answer: done with an answer, or refused with a reason. */
export const cleaningAnswerSchema = z.object({
  status: z.enum(["done", "refused"], { message: "Choose done or refused." }),
  answer: z.string({ message: "Write the answer." }).trim()
    .min(ANSWER_MIN, `The answer must be at least ${ANSWER_MIN} characters.`).max(ANSWER_MAX, `The answer must be at most ${ANSWER_MAX} characters.`),
}).strict();

export const sendLimitProblem = (kind: CleaningRequestKind, sentInLastDay: number): string | null => {
  const max = kind === "complaint" ? COMPLAINTS_PER_DAY : SUPPLIES_PER_DAY;
  return sentInLastDay >= max ? `At most ${max} ${kind === "complaint" ? "complaints" : "requests for supplies"} can be sent in 24 hours. Please try again later.` : null;
};
export const answerLimitProblem = (answersInLastHour: number): string | null =>
  answersInLastHour >= ANSWERS_PER_HOUR ? `At most ${ANSWERS_PER_HOUR} answers can be given in an hour. Please try again later.` : null;
/** A request is answered once. */
export const cleaningAnswerProblem = (status: CleaningRequestStatus): string | null => (status === "open" ? null : "This has already been answered.");

/** What the security event log says. Never the text or the answer. */
export const sentDetail = (kind: CleaningRequestKind): string => (kind === "complaint" ? "Complaint about the cleaning of an area sent." : "Request for cleaning supplies sent.");
export const answeredDetail = (kind: CleaningRequestKind, status: "done" | "refused"): string =>
  `${kind === "complaint" ? "Complaint about the cleaning" : "Request for supplies"} answered: ${status === "done" ? "done" : "refused"}.`;

/** One line of the schedule as a student sees it: no cleaner. */
export type ScheduleLine = { areaId: string; kind: string; label: string; days: number[]; plannedTime: string };
/** A request as its author sees it. */
export type MyCleaningRequest = { id: string; kind: CleaningRequestKind; dormitory: string; area: { kind: string; label: string } | null; text: string; status: CleaningRequestStatus; answer: string | null; answeredAt: string | null; createdAt: string };
/** What the student's page and the cleaner's form get. */
export type MyCleaning = { dormitory: string; schedule: ScheduleLine[]; dormitories: { id: string; name: string }[]; mine: MyCleaningRequest[] };
/** A request as the administrator sees it: with the author's name. */
export type OfficeCleaningRequest = MyCleaningRequest & { author: string | null };
