/**
 * Community roles (the "partly" rows of 11 December 2026, item 3;
 * docs/community-roles.md; decision D7). Pure (no Appwrite, no Next.js, no
 * React).
 *
 * A student asks for one of three roles in the community of the dormitory.
 * An administrator approves or refuses with a reason, and can end a role
 * with a reason. One role does something: the events of an approved event
 * organiser are published at once, without a review. A floor representative
 * and a council member are named on the student's own profile and allow
 * nothing extra.
 *
 * A community role is not a role of the system: it is never read from a
 * request, it gives no access to anybody's data, and the sign-in role of the
 * account stays "student".
 */
import { z } from "zod";
import type { Actor } from "./access";

export const COMMUNITY_ROLES = ["event-organiser", "floor-representative", "council-member"] as const;
export type CommunityRole = (typeof COMMUNITY_ROLES)[number];
export const ROLE_STATUSES = ["asked", "approved", "refused", "ended"] as const;
export type RoleStatus = (typeof ROLE_STATUSES)[number];
export const ROLE_ACTIONS = ["approve", "refuse", "end"] as const;
export type RoleAction = (typeof ROLE_ACTIONS)[number];

/** The reason of a refusal or of an ending: the student reads it. */
export const ROLE_REASON_MIN = 10;
export const ROLE_REASON_MAX = 300;
/** A student may ask this often in thirty days, and an administrator may decide this often in an hour. */
export const ROLE_ASKS_PER_MONTH = 3;
export const ROLE_ASK_WINDOW_MS = 30 * 24 * 60 * 60 * 1000;
export const ROLE_DECISIONS_PER_HOUR = 60;

export const canAskRole = (actor: Actor): boolean => actor.role === "student";
export const canDecideRoles = (actor: Actor): boolean => actor.role === "admin";

/** What a student sends: the role and nothing else. Who asks comes from the session. */
export const roleAskSchema = z.strictObject({ role: z.enum(COMMUNITY_ROLES, { message: "Choose a role from the list." }) });

const reason = z.string().trim().min(ROLE_REASON_MIN, `Give a reason of at least ${ROLE_REASON_MIN} characters. The student reads it.`).max(ROLE_REASON_MAX, `The reason must be at most ${ROLE_REASON_MAX} characters.`);
/** What an administrator sends. A refusal and an ending need a reason; an approval has none. */
export const roleDecisionSchema = z.discriminatedUnion("action", [
  z.strictObject({ action: z.literal("approve") }),
  z.strictObject({ action: z.literal("refuse"), reason }),
  z.strictObject({ action: z.literal("end"), reason }),
], { message: "Choose what to do." });
export type RoleDecision = z.infer<typeof roleDecisionSchema>;

type Held = { role: string; status: string };
/** Why a student cannot ask for a role now, or null. One request per role at a time, and no request for a role they hold. */
export function askProblem(role: CommunityRole, mine: readonly Held[]): string | null {
  if (mine.some((r) => r.role === role && r.status === "approved")) return "You already have this role.";
  if (mine.some((r) => r.role === role && r.status === "asked")) return "You have already asked for this role. Please wait for the answer.";
  return null;
}
export const askLimitProblem = (asksInWindow: number): string | null =>
  asksInWindow >= ROLE_ASKS_PER_MONTH ? `At most ${ROLE_ASKS_PER_MONTH} requests for a role can be sent in 30 days. Please try again later.` : null;
export const decisionLimitProblem = (decisionsInHour: number): string | null =>
  decisionsInHour >= ROLE_DECISIONS_PER_HOUR ? `At most ${ROLE_DECISIONS_PER_HOUR} decisions about roles can be made in an hour. Please try again later.` : null;

/** Why this cannot be done to a request in this state, or null. A request is answered once; only a role that is held can be ended. */
export function decisionProblem(status: RoleStatus, action: RoleAction): string | null {
  if (action === "end") return status === "approved" ? null : "Only a role that is held can be ended.";
  return status === "asked" ? null : "This request is already answered.";
}
export const statusAfter = (action: RoleAction): RoleStatus => (action === "approve" ? "approved" : action === "refuse" ? "refused" : "ended");

/** True when the student holds the one role that does something: their events need no review (D7). */
export const publishesAtOnce = (held: readonly Held[]): boolean => held.some((r) => r.role === "event-organiser" && r.status === "approved");

/** A request as the student reads it. */
export type MyCommunityRole = { id: string; role: CommunityRole; status: RoleStatus; reason: string | null; createdAt: string; decidedAt: string | null; endedAt: string | null };
/** A request as an administrator reads it: with the name of the student, never the account. */
export type OfficeCommunityRole = MyCommunityRole & { student: string | null };

const ROLE_WORDS: Record<CommunityRole, string> = { "event-organiser": "event organiser", "floor-representative": "floor representative", "council-member": "council member" };
/** The lines of the security event log. They name the role and never a person. */
export const askedDetail = (role: CommunityRole): string => `Asked for the community role "${ROLE_WORDS[role]}".`;
export const decidedDetail = (role: CommunityRole, action: RoleAction): string =>
  `Community role "${ROLE_WORDS[role]}" ${action === "approve" ? "approved" : action === "refuse" ? "refused" : "ended"}.`;

/** What the student is told about the decision. The reason is on their profile, not in the notification. */
export const decisionNotice = (role: CommunityRole, action: RoleAction): { type: string; title: string; body: string; link: string } => ({
  type: "community-role-decided",
  title: action === "approve" ? "Your community role was approved" : action === "refuse" ? "Your request for a community role was refused" : "Your community role was ended",
  body: `${ROLE_WORDS[role][0].toUpperCase()}${ROLE_WORDS[role].slice(1)}. Open My profile to read more.`,
  link: "/student/profile",
});
