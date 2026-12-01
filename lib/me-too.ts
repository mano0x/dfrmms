/**
 * "Me too": a student joins a fault report about a shared area that another
 * student of the same dormitory already sent, in place of sending a
 * duplicate. Pure (no Appwrite, no Next.js, no React) so every rule can be
 * unit tested.
 *
 *   - When a student chooses a shared area on the report form, the form
 *     shows the reports of that area in their dormitory that are not
 *     finished: the title, the category, the status and the day. Never who
 *     reported it, never its description, its photo or its technician.
 *   - "Me too" joins one of them. Only a student, only for a report of
 *     their own dormitory that is not finished, not for their own report,
 *     and once.
 *   - Staff and students see how many joined: a number, never names.
 *   - Everyone who joined is told when the status of the report changes.
 *
 * The student's dormitory always comes from the server's own records (the
 * stay they have today), never from the request.
 */
import { z } from "zod";
import type { Actor } from "./access";
import { FAULT_AREA_VALUES, isSharedArea } from "./fault-location";
import { isActiveStatus } from "./maintenance";
import type { MessageKey } from "./messages/en";
import { SETTINGS } from "./settings";

/** "Me too" can be pressed this often by one student in any 60 minutes. */
export const ME_TOO_PER_HOUR = SETTINGS.meTooPerHour;
export const ME_TOO_WINDOW_MS = 60 * 60 * 1000;
/** How many reports of one area the form shows: the newest ones. */
export const SHARED_LIST_LIMIT = 20;
/** How many joined reports "My reports" shows: the newest joins. */
export const JOINED_LIST_LIMIT = 50;

export const sharedAreaSchema = z.enum(FAULT_AREA_VALUES, { message: "Choose a valid shared area." });

/** The parts of a stored report these rules need. */
export type SharedSource = {
  id: string;
  title: string;
  category: string;
  status: string;
  studentId: string;
  dormitoryId: string | null;
  locationType: string | null;
  area: string | null;
  createdAt: string;
};

/**
 * A report as another student of the dormitory may see it. `mine` and
 * `joined` say what the reader has to do with it; `joinedCount` is how many
 * students pressed "Me too". Nothing in it names a person.
 */
export type SharedReportView = {
  id: string;
  title: string;
  category: string;
  status: string;
  area: string;
  createdAt: string;
  mine: boolean;
  joined: boolean;
  joinedCount: number;
};

/** A report about a shared area of this dormitory. A report without a stored dormitory matches none. */
const inDormitory = (report: SharedSource, dormitoryId: string | null | undefined): boolean =>
  isSharedArea(report) && !!report.dormitoryId && !!dormitoryId && report.dormitoryId === dormitoryId;

/** True when the report is shown on the form of a student of this dormitory who chose this area: same dormitory, same area, not finished. */
export function listedFor(report: SharedSource, dormitoryId: string | null | undefined, area: string): boolean {
  return inDormitory(report, dormitoryId) && report.area === area && isActiveStatus(report.status);
}

/**
 * Why this person cannot join this report, or null. `kind` says how the
 * server answers: "hidden" for a report this person may not even know of
 * (answered "not found"), "refused" for one they may see and cannot join.
 * `dormitoryId` is where the student lives today, from the server's records.
 */
export type JoinProblem = { kind: "hidden" | "refused"; message: string };

export function joinProblem(actor: Actor, report: SharedSource, dormitoryId: string | null | undefined): JoinProblem | null {
  if (actor.role !== "student") return { kind: "refused", message: "Only residents can join a report." };
  if (report.studentId === actor.id) return { kind: "refused", message: "This is your own report. You are told about every change already." };
  if (!inDormitory(report, dormitoryId)) return { kind: "hidden", message: "Report not found." };
  if (!isActiveStatus(report.status)) return { kind: "refused", message: "This report is already repaired or closed. If the fault is back, send a new report." };
  return null;
}

/** The moment from which presses of "Me too" count towards the hourly limit. */
export const meTooWindowStart = (now: Date = new Date()): string => new Date(now.getTime() - ME_TOO_WINDOW_MS).toISOString();

/** Why this student cannot join one more report now, or null. `joined` is the number of reports they joined in the last 60 minutes. */
export const meTooLimitProblem = (joined: number): string | null =>
  joined < ME_TOO_PER_HOUR ? null : `You can press "Me too" at most ${ME_TOO_PER_HOUR} times in one hour. Please try again later.`;

/** The report as it is sent to a student of the dormitory: the few fields above and nothing else. */
export function sharedView(report: SharedSource, viewerId: string, joined: boolean, joinedCount: number): SharedReportView {
  return {
    id: report.id,
    title: report.title,
    category: report.category,
    status: report.status,
    area: report.area ?? "",
    createdAt: report.createdAt,
    mine: report.studentId === viewerId,
    joined,
    joinedCount: Math.max(0, Math.floor(joinedCount)),
  };
}

/**
 * The words for a status as a student who joined reads it. They cannot
 * confirm the repair, so "repaired" is said plainly and not as "please
 * confirm". A status without words gives null and is shown as it is stored.
 */
const FOLLOWER_STATUS_KEY: Record<string, MessageKey> = {
  open: "status.resident.open", assigned: "status.resident.assigned", "in-progress": "status.resident.in-progress", resolved: "steps.repaired", closed: "status.resident.closed",
};
export const followerStatusKey = (status: string): MessageKey | null => FOLLOWER_STATUS_KEY[status] ?? null;

/** The key of "1 student joined" or "3 students joined". */
export const joinedCountKey = (count: number): MessageKey => (count === 1 ? "metoo.count.one" : "metoo.count.many");

/** What the form does with one listed report: nothing for the reader's own, a note for one they joined, a button for the rest. */
export type JoinState = "mine" | "joined" | "can-join";
export const joinState = (report: Pick<SharedReportView, "mine" | "joined">): JoinState => (report.mine ? "mine" : report.joined ? "joined" : "can-join");
