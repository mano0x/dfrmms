/**
 * Fines and appeals (Group G of the owner's order of 2026-12-07, item 35).
 * Pure (no Appwrite, no Next.js, no React) so every rule can be unit tested.
 * Module document: docs/fines.md.
 *
 * The simple version: an administrator gives a fine to a student for
 * breaking a dormitory rule: an amount, the rule, the reason, and an
 * incident if there is one. A fine is never for damage: damage charges are
 * on the owner's list of things not to build. The student sees it on the
 * Payments page and may appeal once, within 14 days, with a reason. An
 * administrator keeps the fine, lowers it or cancels it, always with a
 * reason. Only an administrator marks a fine as paid. No money moves
 * through the system, and nothing is deleted.
 */
import { z } from "zod";
import type { Actor } from "./access";

/** A fine is at least 1 cent and at most 1,000 euros, in whole cents. */
export const FINE_MIN_CENTS = 1;
export const FINE_MAX_CENTS = 100_000;
export const FINE_RULE_MIN = 3;
export const FINE_RULE_MAX = 200;
export const FINE_REASON_MIN = 10;
export const FINE_REASON_MAX = 500;
export const APPEAL_MIN = 10;
export const APPEAL_MAX = 1000;
export const DECISION_REASON_MIN = 3;
export const DECISION_REASON_MAX = 300;
export const CANCEL_REASON_MAX = 200;
/** How many days after the fine a student may appeal. */
export const APPEAL_DAYS = 14;
export const APPEAL_WINDOW_MS = APPEAL_DAYS * 24 * 60 * 60 * 1000;
/** How many fines, marks and decisions one administrator makes in any 60 minutes. */
export const FINE_CHANGES_PER_HOUR = 30;
export const FINE_WINDOW_MS = 60 * 60 * 1000;

export const FINE_STATES = ["open", "paid", "cancelled"] as const;
export type FineState = (typeof FINE_STATES)[number];
export const APPEAL_DECISIONS = ["kept", "lowered", "cancelled"] as const;
export type AppealDecision = (typeof APPEAL_DECISIONS)[number];

/** Only an administrator gives fines, marks them and decides appeals. */
export const canGiveFines = (actor: Actor): boolean => actor.role === "admin";
/** Only a student reads their own fines and appeals. */
export const canAppeal = (actor: Actor): boolean => actor.role === "student";

const cents = (what: string) => z.number({ message: `Write the ${what} in euros and cents.` }).int(`The ${what} must be whole cents.`)
  .min(FINE_MIN_CENTS, `The ${what} must be at least 0.01 EUR.`).max(FINE_MAX_CENTS, `The ${what} must be at most 1,000.00 EUR.`);

/** A new fine, as the administrator's form sends it. Who gives it and when are the server's to know. */
export const fineInputSchema = z.object({
  studentId: z.string({ message: "Choose the student." }).trim().min(1, "Choose the student.").max(36),
  amountCents: cents("amount"),
  rule: z.string({ message: "Write which rule was broken." }).trim()
    .min(FINE_RULE_MIN, `The rule must be at least ${FINE_RULE_MIN} characters.`).max(FINE_RULE_MAX, `The rule must be at most ${FINE_RULE_MAX} characters.`),
  reason: z.string({ message: "Write the reason for the fine." }).trim()
    .min(FINE_REASON_MIN, `The reason must be at least ${FINE_REASON_MIN} characters.`).max(FINE_REASON_MAX, `The reason must be at most ${FINE_REASON_MAX} characters.`),
  incidentId: z.string().trim().max(36).optional(),
}).strict();
export type FineInput = z.infer<typeof fineInputSchema>;

const decisionReason = z.string({ message: "Write the reason." }).trim()
  .min(DECISION_REASON_MIN, `The reason must be at least ${DECISION_REASON_MIN} characters.`).max(DECISION_REASON_MAX, `The reason must be at most ${DECISION_REASON_MAX} characters.`);

/** What can be done with one fine. A student only appeals; an administrator does the rest. */
export const fineActionSchema = z.discriminatedUnion("action", [
  z.object({ action: z.literal("appeal"), text: z.string({ message: "Write why you appeal." }).trim().min(APPEAL_MIN, `The appeal must be at least ${APPEAL_MIN} characters.`).max(APPEAL_MAX, `The appeal must be at most ${APPEAL_MAX} characters.`) }),
  z.object({ action: z.literal("keep"), reason: decisionReason }),
  z.object({ action: z.literal("lower"), amountCents: cents("new amount"), reason: decisionReason }),
  z.object({ action: z.literal("cancel-appeal"), reason: decisionReason }),
  z.object({ action: z.literal("paid") }),
  z.object({ action: z.literal("unpaid") }),
  z.object({ action: z.literal("cancel"), reason: z.string({ message: "Write the reason." }).trim().min(DECISION_REASON_MIN, `The reason must be at least ${DECISION_REASON_MIN} characters.`).max(CANCEL_REASON_MAX, `The reason must be at most ${CANCEL_REASON_MAX} characters.`) }),
], { message: "Unknown action." });
export type FineAction = z.infer<typeof fineActionSchema>;
export const STUDENT_FINE_ACTIONS = ["appeal"] as const;

/** May this caller use this action at all? Whether it fits the fine is checked after it. */
export const mayUseFineAction = (actor: Actor, action: FineAction["action"]): boolean =>
  action === "appeal" ? canAppeal(actor) : canGiveFines(actor);

/** What the rules need to know of a fine. */
export type FineFacts = { amountCents: number; createdAt: string; paidAt: string | null; cancelledAt: string | null; appealedAt: string | null; appealDecision: AppealDecision | null };

export const stateOf = (fine: Pick<FineFacts, "paidAt" | "cancelledAt">): FineState => (fine.cancelledAt ? "cancelled" : fine.paidAt ? "paid" : "open");
/** The last moment of the appeal: 14 days after the fine. */
export const appealUntil = (fine: Pick<FineFacts, "createdAt">): string => new Date(new Date(fine.createdAt).getTime() + APPEAL_WINDOW_MS).toISOString();
/** True while the appeal waits for a decision. */
export const appealWaits = (fine: Pick<FineFacts, "appealedAt" | "appealDecision">): boolean => !!fine.appealedAt && !fine.appealDecision;

/** Why the student cannot appeal now, or null. Once, within 14 days, and only against an open fine. */
export function appealProblem(fine: FineFacts, now: Date = new Date()): string | null {
  if (fine.appealedAt) return "You have already appealed against this fine.";
  if (stateOf(fine) !== "open") return "Only an open fine can be appealed against.";
  if (now.getTime() > new Date(appealUntil(fine)).getTime()) return `An appeal must be sent within ${APPEAL_DAYS} days of the fine.`;
  return null;
}

/** Why the administrator cannot decide the appeal this way now, or null. A lower amount must be lower. */
export function decisionProblem(fine: FineFacts, action: "keep" | "lower" | "cancel-appeal", newCents?: number): string | null {
  if (!appealWaits(fine)) return "No appeal waits for a decision on this fine.";
  if (stateOf(fine) !== "open") return "This fine is no longer open.";
  if (action === "lower" && (newCents === undefined || newCents >= fine.amountCents)) return "The new amount must be lower than the fine.";
  return null;
}

/** Why the administrator cannot mark this fine so now, or null. While an appeal waits the fine is not marked as paid. */
export function markProblem(fine: FineFacts, action: "paid" | "unpaid" | "cancel"): string | null {
  const state = stateOf(fine);
  if (state === "cancelled") return "This fine is cancelled.";
  if (action === "paid") {
    if (state === "paid") return "This fine is already marked as paid.";
    if (appealWaits(fine)) return "An appeal waits for a decision. Decide it first.";
    return null;
  }
  if (action === "unpaid") return state === "paid" ? null : "This fine is not marked as paid.";
  return null;
}

/** What the state of a fine becomes after a decision on its appeal. */
export const afterDecision = (action: "keep" | "lower" | "cancel-appeal"): AppealDecision => (action === "keep" ? "kept" : action === "lower" ? "lowered" : "cancelled");

export const fineLimitProblem = (changesInLastHour: number): string | null =>
  changesInLastHour >= FINE_CHANGES_PER_HOUR ? `At most ${FINE_CHANGES_PER_HOUR} fines, marks and decisions can be made in an hour. Please try again later.` : null;

/** What the security event log says. Never the rule, the reason or the text of an appeal. */
export const givenDetail = (amountCents: number): string => `Fine of ${(amountCents / 100).toFixed(2)} EUR given.`;
export const markedDetail = (action: "paid" | "unpaid" | "cancel"): string => (action === "paid" ? "Fine marked as paid." : action === "unpaid" ? "Mark \"paid\" taken back from a fine." : "Fine cancelled, with a reason.");
export const appealedDetail = "Appeal against a fine sent.";
export const decidedAppealDetail = (decision: AppealDecision): string => `Appeal against a fine decided: ${decision === "kept" ? "fine kept" : decision === "lowered" ? "fine lowered" : "fine cancelled"}, with a reason.`;

/** A fine as its student sees it: no account IDs and not which administrator did what. */
export type MyFine = {
  id: string; amountCents: number; amountBeforeCents: number | null; rule: string; reason: string; createdAt: string; state: FineState; paidAt: string | null; cancelledAt: string | null; cancelReason: string | null;
  appealText: string | null; appealedAt: string | null; appealDecision: AppealDecision | null; appealReason: string | null; appealUntil: string; canAppeal: boolean;
};
/** A fine as the administrator sees it: with the student's name and dormitory. */
export type OfficeFine = MyFine & { studentName: string | null; dormitory: string; appealWaits: boolean; incident: boolean };
export type OfficeFines = { fines: OfficeFine[]; students: { id: string; name: string; dormitory: string }[] };
