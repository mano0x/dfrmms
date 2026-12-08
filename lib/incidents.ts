/**
 * Incidents (Group D of the owner's order of 2026-12-07, item 13). Pure
 * (no Appwrite, no Next.js, no React) so every rule can be unit tested.
 * Module document: docs/incidents.md.
 *
 * The simple version: the warden of a dormitory records what happened:
 * the room, the students concerned, the day, what happened and the action
 * taken. Each student concerned is told, can read it and can reply. A
 * student never learns who else is named, and reads only their own
 * replies. An incident and a reply are never changed and never deleted.
 */
import { z } from "zod";
import type { Actor } from "./access";
import { isDay, today, type Day } from "./accommodation";

export const INCIDENT_WHAT_MIN = 10;
export const INCIDENT_WHAT_MAX = 1000;
export const INCIDENT_ACTION_MIN = 3;
export const INCIDENT_ACTION_MAX = 500;
/** The most students one incident can name (a room has at most 12 places). */
export const INCIDENT_STUDENTS_MAX = 12;
/** An incident is recorded at most this many days after it happened. */
export const INCIDENT_DAYS_BACK = 30;
export const INCIDENT_REPLY_MIN = 2;
export const INCIDENT_REPLY_MAX = 500;
/** How often one student can reply to one incident. */
export const INCIDENT_REPLIES_MAX = 3;
/** How many incidents one warden can record in any 60 minutes. */
export const INCIDENTS_PER_HOUR = 30;
export const INCIDENT_WINDOW_MS = 60 * 60 * 1000;
/** How many of the newest incidents the pages show. */
export const INCIDENTS_SHOWN = 50;

const id = (what: string) => z.string({ message: `Choose ${what}.` }).regex(/^[A-Za-z0-9._-]{1,36}$/, `Choose ${what}.`);

/**
 * A new incident, as the warden's form sends it. The students are chosen
 * by the IDs of their stays in that room, never by the IDs of accounts;
 * the dormitory is the warden's own, from the server's records.
 */
export const incidentInputSchema = z.object({
  roomId: id("the room"),
  allocationIds: z.array(id("the students"), { message: "Choose the students concerned." })
    .min(1, "Choose at least one student.").max(INCIDENT_STUDENTS_MAX, `At most ${INCIDENT_STUDENTS_MAX} students can be named.`),
  happenedOn: z.string({ message: "Choose the day it happened." }).refine(isDay, "Choose the day it happened."),
  what: z.string({ message: "Write what happened." }).trim()
    .min(INCIDENT_WHAT_MIN, `Write what happened, in at least ${INCIDENT_WHAT_MIN} characters.`)
    .max(INCIDENT_WHAT_MAX, `"What happened" must be at most ${INCIDENT_WHAT_MAX} characters.`),
  action: z.string({ message: "Write the action taken." }).trim()
    .min(INCIDENT_ACTION_MIN, `Write the action taken, in at least ${INCIDENT_ACTION_MIN} characters.`)
    .max(INCIDENT_ACTION_MAX, `The action taken must be at most ${INCIDENT_ACTION_MAX} characters.`),
});
export type IncidentInput = z.infer<typeof incidentInputSchema>;

export const incidentReplySchema = z.object({
  text: z.string({ message: "Write your reply." }).trim()
    .min(INCIDENT_REPLY_MIN, `The reply must be at least ${INCIDENT_REPLY_MIN} characters.`)
    .max(INCIDENT_REPLY_MAX, `The reply must be at most ${INCIDENT_REPLY_MAX} characters.`),
});

/** Only a warden who has a dormitory records incidents, and reads those of that dormitory. */
export const canRecordIncident = (actor: Actor): boolean => actor.role === "warden" && !!actor.dormitoryId;
/** Only a student reads the incidents that name them, and replies. */
export const canReadOwnIncidents = (actor: Actor): boolean => actor.role === "student";

const minusDays = (day: Day, days: number): Day => {
  const date = new Date(`${day}T00:00:00.000Z`);
  date.setUTCDate(date.getUTCDate() - days);
  return date.toISOString().slice(0, 10);
};
/** The earliest day an incident recorded today can have happened on. */
export const earliestIncidentDay = (on: Day = today()): Day => minusDays(on, INCIDENT_DAYS_BACK);

/** Why this day cannot be the day of an incident, or null. */
export function happenedOnProblem(day: Day, on: Day = today()): string | null {
  if (day > on) return "The day of an incident cannot be in the future.";
  if (day < earliestIncidentDay(on)) return `An incident can be recorded at most ${INCIDENT_DAYS_BACK} days after it happened.`;
  return null;
}

/** True when this student is named in the incident. */
export const isConcerned = (incident: { studentIds: readonly string[] }, studentId: string): boolean => incident.studentIds.includes(studentId);

/** Why this student cannot reply now, or null. */
export const replyProblem = (repliesByThisStudent: number): string | null =>
  repliesByThisStudent >= INCIDENT_REPLIES_MAX ? `You can reply at most ${INCIDENT_REPLIES_MAX} times to one incident. Please talk to the warden.` : null;

export const recordLimitProblem = (recordedInLastHour: number): string | null =>
  recordedInLastHour >= INCIDENTS_PER_HOUR ? `At most ${INCIDENTS_PER_HOUR} incidents can be recorded in an hour. Please try again later.` : null;

/** What the security event log says. Never what happened, never a name: the log is not the place for them. */
export const recordedDetail = (place: string, students: number): string => `Incident recorded for ${place}; students concerned: ${students}.`;
export const repliedDetail = (place: string): string => `A student concerned replied to an incident of ${place}.`;

/** A reply as the warden reads it: with the student's name. */
export type IncidentReply = { id: string; studentName: string | null; text: string; createdAt: string };
/** An incident as the wardens of the dormitory read it: names, never the ID of an account. */
export type WardenIncident = {
  id: string; place: string; happenedOn: Day; what: string; action: string; students: (string | null)[]; recordedByName: string | null; createdAt: string; replies: IncidentReply[];
};
/** A room of the warden's dormitory with the students who live there today, each chosen by the ID of their stay. */
export type IncidentRoom = { roomId: string; number: string; residents: { allocationId: string; name: string | null }[] };
export type IncidentBoard = { dormitory: string; today: Day; rooms: IncidentRoom[]; incidents: WardenIncident[] };

/** An incident as a student concerned reads it: not who else is named, and only their own replies. */
export type MyIncident = {
  id: string; place: string; happenedOn: Day; what: string; action: string; createdAt: string;
  /** How many other students the incident names. */
  others: number; myReplies: { id: string; text: string; createdAt: string }[]; repliesLeft: number;
};
export type MyIncidents = { incidents: MyIncident[] };

/** A calendar day in words, "10 December 2026", in the way of the given language. */
export const incidentDayLabel = (day: Day, dateLocale = "en-GB"): string =>
  isDay(day) ? new Intl.DateTimeFormat(dateLocale, { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" }).format(new Date(`${day}T12:00:00.000Z`)) : "";
