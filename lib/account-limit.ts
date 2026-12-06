/**
 * The limit on new accounts on the page "Users" (SEC-13). Pure (no Appwrite,
 * no Next.js, no React) so the rule can be unit tested. The server part is
 * in app/api/users/route.ts.
 *
 * How it is counted. Every account created on that page writes one
 * "account-created" line to the security event log, and the detail of that
 * line starts with a fixed mark. The server counts the lines of the
 * administrator who is asking that carry the mark and are younger than one
 * hour. The log is append-only, so the count cannot be lowered.
 *
 * The page "Students" writes the same kind of line without the mark. The
 * many students an office adds there at the start of a term have a limit of
 * their own (lib/students.ts) and do not use up this one.
 */
import { SETTINGS } from "./settings";

/** How many accounts one administrator can create on the page "Users" in the period below. */
export const ACCOUNTS_PER_HOUR = SETTINGS.accountsPerHour;

/** The limit is counted over any 60 minutes. */
export const ACCOUNT_WINDOW_MS = 60 * 60 * 1000;

/** How the detail of the log line starts. The server asks the log for exactly this beginning. */
export const USERS_PAGE_MARK = "Added on the page Users.";

/** The detail of the log line: the mark, the role and, for a warden, the dormitory. Never the name or the e-mail address of the person. */
export const accountCreatedDetail = (role: string, wardenDormitory?: string | null): string =>
  `${USERS_PAGE_MARK} Role: ${role}.${wardenDormitory ? ` Dormitory: ${wardenDormitory}.` : ""}`;

/** The refusal when the limit is reached, or null while there is room. `createdInLastHour` is counted from the log on the server, never sent by a browser. */
export const accountLimitProblem = (createdInLastHour: number): string | null =>
  createdInLastHour >= ACCOUNTS_PER_HOUR ? `At most ${ACCOUNTS_PER_HOUR} accounts can be created on this page in one hour. Please try again later.` : null;
