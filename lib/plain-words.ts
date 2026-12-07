/**
 * Plain words for what a person sees: the status of a report, what happens
 * next, and who is who. Pure (no Appwrite, no Next.js, no React) so every
 * rule can be unit tested.
 *
 * Only the words on screen change. The stored status values ("open",
 * "assigned", ...), the routes and the rules stay exactly as they are.
 *
 * A resident reads plain words ("Waiting for a technician") and never the
 * word "administrator": to them the people who run the dormitory are "the
 * dormitory office". Staff keep the short working words ("Open").
 *
 * Every time shown is real: the target comes from the report's own priority
 * and submission time (lib/maintenance.ts), the closing date from when it
 * was resolved (lib/confirmation.ts). Nothing here invents a duration.
 */
import { autoCloseAt } from "./confirmation";
import { isSharedArea } from "./fault-location";
import { dueDate, isActiveStatus, type Role } from "./maintenance";
import { ROLES } from "./roles";
import { en, message, type MessageKey, type Messages } from "./messages/en";

export type Reader = Role | null | undefined;

/** Staff read the short words; everybody else, and a reader of unknown role, reads the resident's plain words. */
const isResident = (reader: Reader): boolean => reader !== "technician" && reader !== "admin" && reader !== "warden";

const KNOWN_STATUSES = ["open", "assigned", "in-progress", "resolved", "closed"];
const KNOWN_ROLES: readonly string[] = ROLES;

/** The word for a status as this reader should see it. An unknown value is shown as it is. */
export function statusWord(status: string | null | undefined, reader: Reader, messages: Messages = en): string {
  if (!status || !KNOWN_STATUSES.includes(status)) return status || "—";
  return message(`status.${isResident(reader) ? "resident" : "staff"}.${status}` as MessageKey, {}, messages);
}

/** The word for a role as this reader should see it: a resident reads "Dormitory office" for an administrator. */
export function roleWord(role: string | null | undefined, reader: Reader, messages: Messages = en): string {
  if (!role || !KNOWN_ROLES.includes(role)) return role || "";
  return message(`role.${isResident(reader) ? "forResident" : "forStaff"}.${role}` as MessageKey, {}, messages);
}

/** A date and time in the dormitory's time zone, for example "28 Nov, 14:30". */
export function inVilnius(at: Date, locale = "en-GB"): string {
  return new Intl.DateTimeFormat(locale, { timeZone: "Europe/Vilnius", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).format(at);
}

/** The parts of a report these words need. */
export type Progress = {
  status: string;
  createdAt: string;
  priority: string;
  resolvedAt?: string | null;
  assignedTo?: string | null;
  locationType?: string | null;
  area?: string | null;
  /** Set while the report waits for the technician's visit because a part is missing (lib/parts.ts). */
  partsNeededAt?: string | null;
};

/**
 * What happens next with a report, for the resident who sent it: one or two
 * sentences. While the fault is not yet repaired the report's real target
 * time is added, or, once that has passed, the plain fact that it is late.
 */
export function whatHappensNext(report: Progress, now: Date = new Date(), messages: Messages = en, locale = "en-GB"): string {
  const say = (key: MessageKey, values: Record<string, string> = {}) => message(key, values, messages);
  const technician = report.assignedTo || say("next.technician");

  let first: string;
  switch (report.status) {
    case "open":
      first = say("next.open");
      break;
    case "assigned":
      // A report that waits for parts says so; otherwise the technician's first visit is still to come.
      first = report.partsNeededAt
        ? say(isSharedArea(report) ? "next.waiting-parts.shared" : "next.waiting-parts.room", { technician })
        : say(isSharedArea(report) ? "next.assigned.shared" : "next.assigned.room", { technician });
      break;
    case "in-progress":
      first = say("next.in-progress");
      break;
    case "resolved": {
      const closes = autoCloseAt({ resolvedAt: report.resolvedAt ?? null });
      return closes ? say("next.resolved.deadline", { date: inVilnius(closes, locale) }) : say("next.resolved");
    }
    case "closed":
      return say("next.closed");
    default:
      return "";
  }

  const created = new Date(report.createdAt);
  if (!isActiveStatus(report.status) || Number.isNaN(created.getTime())) return first;
  const target = dueDate(created, report.priority);
  const date = inVilnius(target, locale);
  return `${first} ${say(now.getTime() > target.getTime() ? "next.overdue" : "next.target", { date })}`;
}

/* ------------------------------------------------------------------ */
/* Help                                                                */
/* ------------------------------------------------------------------ */

export const HELP_QUESTIONS = 5;

/**
 * The buttons and tabs an answer names. An answer never types such a name:
 * it has a gap, and the gap is filled with the text the page itself shows,
 * in the reader's language (as in the user manual, lib/manual.ts). So an
 * answer cannot name a button that does not exist, and a button that is
 * renamed is renamed in the answer too.
 */
export const HELP_WORDS: Partial<Record<MessageKey, Record<string, MessageKey>>> = {
  "help.student.a1": { section: "nav.faultReports", tab: "report.tab.submit" },
  "help.student.a2": { mine: "report.tab.mine" },
  "help.student.a3": { make: "visit.make", mine: "report.tab.mine" },
  "help.student.a4": { no: "repair.no" },
  "help.technician.a1": { jobs: "nav.workQueue" },
  "help.technician.a3": { absent: "job.visit.noAccess" },
  "help.technician.a4": { done: "job.done.mark" },
  "help.technician.a5": { assigned: "status.staff.assigned" },
  "help.admin.a2": { students: "nav.students", add: "students.add", users: "nav.users", more: "nav.more" },
  "help.admin.a3": { assign: "queue.assign" },
  "help.admin.a5": { events: "nav.securityEvents", more: "nav.more" },
  "help.warden.a1": { reports: "nav.faultReports", real: "warden.check.real", not: "warden.check.notFault" },
  "help.warden.a2": { home: "nav.myDormitory" },
  "help.cleaner.a1": { rounds: "nav.myRounds" },
  "help.cleaner.a2": { done: "cleaning.my.done" },
  "help.cleaner.a3": { could: "cleaning.my.couldNot" },
};

/**
 * The common questions for one role, from the texts file. Since 2026-12-05
 * (the owner's order, decision D87) the answers are no longer marked SAMPLE:
 * each says what the system does, and nothing about the dormitory that
 * nobody has decided (no opening hours, no telephone number, no price).
 */
export function helpFor(role: Role, messages: Messages = en): { question: string; answer: string }[] {
  return Array.from({ length: HELP_QUESTIONS }, (_, i) => {
    const answer = `help.${role}.a${i + 1}` as MessageKey;
    const words = Object.fromEntries(Object.entries(HELP_WORDS[answer] ?? {}).map(([name, key]) => [name, message(key, {}, messages)]));
    return { question: message(`help.${role}.q${i + 1}` as MessageKey, {}, messages), answer: message(answer, words, messages) };
  });
}
