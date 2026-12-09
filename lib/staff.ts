/**
 * Staff: the wardens and the technicians as the administrator sees them,
 * and "on leave" (fast mode, section 4; the owner's prototype
 * "parked-phase6-staff"). Pure (no Appwrite, no Next.js, no React) so every
 * rule can be unit tested. Module document: docs/staff.md.
 *
 * The simple version: one list by role, with the dormitory a person covers,
 * their open tasks and whether they are on leave. A person on leave gets no
 * new work: a report cannot be assigned to a technician who is on leave.
 * Leave does not take away work a person already has, and it does not close
 * their account.
 *
 * Group E of the order of 2026-12-07 added: the cleaners in the list and
 * "give all work to somebody else" (item 19), the trades of a technician
 * (item 15), and editing and closing a staff account (item 17). They are
 * at the end of this file.
 */
import { z } from "zod";
import type { Actor } from "./access";
import { CATEGORY_VALUES, type Category } from "./maintenance";
import { isUnfinishedJob } from "./queue-extras";
import { SETTINGS } from "./settings";

/** The roles the Staff page lists. The cleaner joined them in Group E of the order of 2026-12-07 (item 19). */
export const STAFF_ROLES = ["technician", "warden", "cleaner"] as const;
export type StaffRole = (typeof STAFF_ROLES)[number];
export const isStaffRole = (role: unknown): role is StaffRole => typeof role === "string" && (STAFF_ROLES as readonly string[]).includes(role);

/** The roles that can be marked as on leave. A cleaner has no leave here: their areas are given to somebody else. */
export const LEAVE_ROLES = ["technician", "warden"] as const;
export const canHaveLeave = (role: unknown): boolean => typeof role === "string" && (LEAVE_ROLES as readonly string[]).includes(role);

/** Only an administrator sees the list and marks somebody as on leave. */
export const canManageStaff = (actor: Actor): boolean => actor.role === "admin";

/** How many of a person's tasks the page lists under "Current work". */
export const STAFF_JOBS_SHOWN = 5;
/** How often one administrator can change somebody's leave in any 60 minutes. Each change tells the person and is logged. */
export const LEAVE_CHANGES_PER_HOUR = SETTINGS.staffLeaveChangesPerHour;
export const LEAVE_WINDOW_MS = 60 * 60 * 1000;

/* ------------------------------------------------------------------ */
/* On leave                                                            */
/* ------------------------------------------------------------------ */

/** A person is on leave from the moment that is stored, until the mark is taken away. */
export const isOnLeave = (person: { onLeaveAt?: string | null }): boolean => !!person.onLeaveAt;

export const leaveInputSchema = z.object({
  onLeave: z.boolean({ message: "Say whether the person is on leave." }),
});

/**
 * Why this person cannot change the leave of that account, or null. Only an
 * administrator, and only for a warden or a technician: a student has no
 * leave, and an administrator is not marked by another one here.
 */
export function leaveProblem(actor: Actor, target: { role: string | null | undefined }): string | null {
  if (!canManageStaff(actor)) return "Only an administrator can mark staff as on leave.";
  if (!canHaveLeave(target.role)) return "Only a warden or a technician can be marked as on leave.";
  return null;
}

export const leaveLimitProblem = (changesInLastHour: number): string | null =>
  changesInLastHour >= LEAVE_CHANGES_PER_HOUR ? `At most ${LEAVE_CHANGES_PER_HOUR} changes of leave are allowed in an hour. Please try again later.` : null;

export const ON_LEAVE_MESSAGE = "This technician is on leave. Choose somebody else, or mark them as available first.";

/**
 * Why a report cannot be given to this technician, or null. A technician on
 * leave gets no new work. Leaving a report with the technician it already
 * has is not new work, so it is not refused.
 */
export function assignOnLeaveProblem(technician: { id: string; onLeaveAt?: string | null }, assignedNowId: string | null | undefined): string | null {
  if (!isOnLeave(technician) || technician.id === assignedNowId) return null;
  return ON_LEAVE_MESSAGE;
}

/** What the person is told. No name of an administrator is in it. */
export const leaveNotice = (onLeave: boolean): { type: string; title: string; body: string } =>
  onLeave
    ? { type: "staff-leave", title: "You were marked as on leave", body: "The dormitory office marked you as on leave. No new work is given to you. The work you already have stays with you until the office gives it to somebody else." }
    : { type: "staff-leave", title: "You were marked as available again", body: "The dormitory office marked you as available. New work can be given to you again." };

/** What the security event log says. */
export const leaveDetail = (onLeave: boolean): string => (onLeave ? "Marked as on leave." : "Marked as available again.");

/* ------------------------------------------------------------------ */
/* The list                                                            */
/* ------------------------------------------------------------------ */

/** One task under "Current work": a report, as a short line without the name of a student. */
export type StaffJob = { id: string; title: string; status: string; priority: string; dormitory: string; roomNumber: string; locationType: string; area: string | null; bedLetter: string | null };

/** One person of the list, as the administrator sees them. */
export type StaffPerson = {
  id: string;
  name: string;
  role: StaffRole;
  email: string;
  /** For a technician: their kind of work, as the administrator typed it. */
  specialization: string | null;
  /** For a warden: the one dormitory they run. A technician covers all dormitories. */
  dormitoryName: string | null;
  onLeaveAt: string | null;
  /** For a warden: the ID of the dormitory they run, for the edit form. It is not the ID of an account. */
  dormitoryId: string | null;
  /** For a technician: the kinds of fault they repair. Empty: every kind. */
  trades: Category[];
  /** Since when the account is closed, and the reason the administrator gave. Null while it is open. */
  closedAt: string | null;
  closedReason: string | null;
  /** All open tasks, counted by the server. For a cleaner: the cleaning areas they have. */
  openTasks: number;
  /** The newest few of them, for "Current work". */
  jobs: StaffJob[];
};

/** The parts of a report these rules need. */
export type TaskReport = { status: string; assignedToId?: string | null; dormitoryId?: string | null; reviewedAt?: string | null };

/**
 * Whether a report is an open task of this person:
 *   - for a technician, a report assigned to them that waits for the visit
 *     or is in progress;
 *   - for a warden, a new report of their dormitory that is not checked yet.
 * A cleaner has no reports: their work is counted in cleaning areas.
 */
export function isOpenTaskOf(person: { id: string; role: StaffRole; wardenDormitoryId?: string | null }, report: TaskReport): boolean {
  if (person.role === "technician") return report.assignedToId === person.id && isUnfinishedJob(report.status);
  if (person.role !== "warden") return false;
  return !!person.wardenDormitoryId && report.dormitoryId === person.wardenDormitoryId && report.status === "open" && !report.reviewedAt;
}

/** The order of the list: technicians, then wardens (as in the prototype), then cleaners; by name within a role. */
export function sortStaff<T extends { role: StaffRole; name: string }>(people: readonly T[]): T[] {
  return [...people].sort((a, b) => STAFF_ROLES.indexOf(a.role) - STAFF_ROLES.indexOf(b.role) || a.name.localeCompare(b.name));
}

/** The numbers under the title: how many people, and how many of each role. */
export function staffSummary(people: readonly { role: StaffRole; onLeaveAt?: string | null; closedAt?: string | null }[]): { total: number; technicians: number; wardens: number; cleaners: number; onLeave: number; closed: number } {
  return {
    total: people.length,
    technicians: people.filter((p) => p.role === "technician").length,
    wardens: people.filter((p) => p.role === "warden").length,
    cleaners: people.filter((p) => p.role === "cleaner").length,
    onLeave: people.filter(isOnLeave).length,
    closed: people.filter((p) => !!p.closedAt).length,
  };
}

/* ------------------------------------------------------------------ */
/* Trades (Group E of the order of 2026-12-07, item 15)                */
/* ------------------------------------------------------------------ */

/** A trade is a category of fault. A technician with no trade repairs every kind. */
export const TRADE_VALUES = CATEGORY_VALUES;

/** The trades stored for a technician, as a list: only known categories, each once, in the order of the settings. */
export function parseTrades(text: string | null | undefined): Category[] {
  const named = new Set(String(text ?? "").split(",").map((part) => part.trim()));
  return TRADE_VALUES.filter((category) => named.has(category));
}

/** The list as it is stored: the names with commas between them, or null for "every kind". */
export const tradesText = (trades: readonly string[]): string | null => parseTrades(trades.join(",")).join(",") || null;

/** Whether a technician with these trades repairs a fault of this category. No trades: every kind. */
export const fitsTrade = (trades: readonly string[] | null | undefined, category: string): boolean => !trades || trades.length === 0 || trades.includes(category);

/**
 * The technicians "Assign to" offers for a report of this kind of fault:
 * those whose account is open and who repair it. The technician the report
 * already has is always in the list, so the page can show who has the job.
 * The server checks the same again (assignTradeProblem).
 */
export function offeredTechnicians<T extends { id: string; trades?: readonly string[] | null; closed?: boolean }>(technicians: readonly T[], category: string, assignedNowId: string | null | undefined): T[] {
  return technicians.filter((technician) => technician.id === assignedNowId || (!technician.closed && fitsTrade(technician.trades, category)));
}

export const WRONG_TRADE_MESSAGE = "This technician does not repair this kind of fault. Choose somebody else, or change the trades on the Staff page.";
export const CLOSED_ACCOUNT_MESSAGE = "This account is closed. Choose somebody else, or open the account again on the Staff page.";

/**
 * Why a report of this category cannot be given to this technician, or
 * null: the account is closed, or the trades are set and do not hold the
 * category. Leaving a report with the technician it has is not refused.
 */
export function assignTradeProblem(technician: { id: string; trades?: readonly string[] | null; closedAt?: string | null }, category: string, assignedNowId: string | null | undefined): string | null {
  if (technician.id === assignedNowId) return null;
  if (technician.closedAt) return CLOSED_ACCOUNT_MESSAGE;
  return fitsTrade(technician.trades, category) ? null : WRONG_TRADE_MESSAGE;
}

/* ------------------------------------------------------------------ */
/* Editing and closing a staff account (Group E, item 17)              */
/* ------------------------------------------------------------------ */

/** How often one administrator can edit, close, open or empty staff accounts in any 60 minutes. Each change is logged. */
export const STAFF_CHANGES_PER_HOUR = SETTINGS.staffAccountChangesPerHour;
/** The entries of the security event log that count for that limit. */
export const STAFF_CHANGE_EVENTS = ["account-changed", "account-suspended", "account-reactivated", "work-reassigned"] as const;
/**
 * What such an entry says it is about. The same types are also written on the Students page, with another target;
 * the limit counts only the entries with this one, so the two pages do not use up each other's limit.
 */
export const STAFF_CHANGE_TARGET = "staff-account";
export const staffLimitProblem = (changesInLastHour: number): string | null =>
  changesInLastHour >= STAFF_CHANGES_PER_HOUR ? `At most ${STAFF_CHANGES_PER_HOUR} changes of staff accounts are allowed in an hour. Please try again later.` : null;

const listId = z.string().regex(/^[A-Za-z0-9._-]{1,36}$/, "Choose from the list.");

export const staffEditSchema = z.object({
  name: z.string().trim().min(2, "The name must have at least 2 characters.").max(80, "The name must be at most 80 characters."),
  /** Only for a warden: the one dormitory they run. */
  dormitoryId: listId.nullish().transform((value) => value || null),
  /** Only for a technician: the kinds of fault they repair. Empty: every kind. */
  trades: z.array(z.enum(TRADE_VALUES, { message: "Choose the trades from the list." })).max(TRADE_VALUES.length, "Choose the trades from the list.").nullish().transform((value) => value ?? []),
});

/**
 * Why this person cannot edit or close that account, or null. Only an
 * administrator; only the account of a technician, a warden or a cleaner
 * (a student is changed on the Students page, and an administrator is not
 * changed by another one here); never the own account.
 */
export function staffChangeProblem(actor: Actor, target: { id: string; role: string | null | undefined }): string | null {
  if (!canManageStaff(actor)) return "Only an administrator can change a staff account.";
  if (!isStaffRole(target.role)) return "Only the account of a technician, a warden or a cleaner can be changed here.";
  if (target.id === actor.id) return "You cannot change your own account here.";
  return null;
}

export const WARDEN_NEEDS_DORMITORY_MESSAGE = "Choose the dormitory this warden runs.";

/**
 * What an edit writes, by role: everybody has a name; only a warden has a
 * dormitory; only a technician has trades. A value that does not belong to
 * the role is not written at all, whatever the request holds.
 */
export function editedFields(role: StaffRole, input: { name: string; dormitoryId: string | null; trades: readonly string[] }): { name: string; wardenDormitoryId?: string | null; trades?: string | null } {
  if (role === "warden") return { name: input.name, wardenDormitoryId: input.dormitoryId };
  if (role === "technician") return { name: input.name, trades: tradesText(input.trades) };
  return { name: input.name };
}

/** Which parts an edit changes, as the security event log names them. The log holds the names of the parts, never a value. */
export function changedParts(before: { name: string; wardenDormitoryId?: string | null; trades?: string | null }, after: { name: string; wardenDormitoryId?: string | null; trades?: string | null }): string[] {
  const parts: string[] = [];
  if (after.name !== before.name) parts.push("name");
  if ("wardenDormitoryId" in after && (after.wardenDormitoryId ?? null) !== (before.wardenDormitoryId ?? null)) parts.push("dormitory");
  if ("trades" in after && (after.trades ?? null) !== (before.trades ?? null)) parts.push("trades");
  return parts;
}
export const staffEditDetail = (parts: readonly string[]): string => `Staff account edited: ${parts.join(", ")}.`;
/** What the person is told after an edit: which parts changed, never by whom and never a value. */
export const staffEditNotice = (parts: readonly string[]): { type: string; title: string; body: string } => ({
  type: "account-changed",
  title: "The dormitory office changed your account",
  body: `Changed: ${parts.join(", ")}. If something is wrong, tell the dormitory office.`,
});

export const staffCloseSchema = z
  .object({
    closed: z.boolean({ message: "Say whether the account is closed." }),
    reason: z.string().trim().max(200, "The reason must be at most 200 characters.").nullish(),
  })
  .refine((input) => !input.closed || (input.reason ?? "").length >= 3, "Say in a few words why the account is closed.");

/**
 * Why the account cannot be closed now, or null. A technician with
 * unfinished jobs and a cleaner with areas keep the account until that work
 * is given to somebody else, so that no job is left with a person who
 * cannot sign in. A warden has no work of their own: the new reports of
 * the dormitory wait for the office.
 */
export function closeWorkProblem(role: StaffRole, openWork: number): string | null {
  if (openWork <= 0) return null;
  if (role === "technician") return `This technician still has ${openWork} unfinished ${openWork === 1 ? "job" : "jobs"}. Give them to somebody else first.`;
  if (role === "cleaner") return `This cleaner still has ${openWork} cleaning ${openWork === 1 ? "area" : "areas"}. Give them to somebody else first.`;
  return null;
}

/* ------------------------------------------------------------------ */
/* All work to somebody else (Group E, item 19)                        */
/* ------------------------------------------------------------------ */

export const reassignSchema = z.object({ toId: listId });

/**
 * Why the work of one person cannot be given to the other, or null. Only
 * an administrator; only the jobs of a technician or the areas of a
 * cleaner; only to another person of the same role whose account is open
 * and who is not on leave.
 */
export function reassignProblem(
  actor: Actor,
  from: { id: string; role: string | null | undefined },
  to: { id: string; role: string | null | undefined; onLeaveAt?: string | null; closedAt?: string | null } | null,
): string | null {
  if (!canManageStaff(actor)) return "Only an administrator can give work to somebody else.";
  if (from.role !== "technician" && from.role !== "cleaner") return "Only the work of a technician or a cleaner can be given to somebody else in one step.";
  if (!to || to.role !== from.role) return from.role === "technician" ? "Choose a technician from the list." : "Choose a cleaner from the list.";
  if (to.id === from.id) return "Choose another person.";
  if (to.closedAt) return CLOSED_ACCOUNT_MESSAGE;
  if (isOnLeave(to)) return ON_LEAVE_MESSAGE;
  return null;
}

/** The jobs that can go to a technician with these trades, and the ones that stay where they are. */
export function splitByTrade<T extends { category: string }>(jobs: readonly T[], trades: readonly string[] | null | undefined): { move: T[]; stay: T[] } {
  return { move: jobs.filter((job) => fitsTrade(trades, job.category)), stay: jobs.filter((job) => !fitsTrade(trades, job.category)) };
}

/** What the security event log says: numbers, never a name. */
export const reassignDetail = (role: "technician" | "cleaner", moved: number, stayed: number): string =>
  role === "technician" ? `Jobs given to another technician: ${moved}. Stayed because of the trade: ${stayed}.` : `Cleaning areas given to another cleaner: ${moved}.`;

/**
 * What a cleaner who gets the areas of another cleaner is told. No name is
 * in it. A technician gets no such message: every job that moves tells them
 * itself, exactly as when the office assigns one job.
 */
export const areasNotice = (moved: number): { type: string; title: string; body: string; link: string } => ({
  type: "work-reassigned",
  title: "You were given the areas of a colleague",
  body: `The dormitory office gave you ${moved} cleaning ${moved === 1 ? "area" : "areas"} of another cleaner. Open My rounds.`,
  link: "/cleaner",
});
