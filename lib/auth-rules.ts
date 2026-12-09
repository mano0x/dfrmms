/**
 * Authentication rules: input validation and the brute-force lockout policy.
 * Pure (no Appwrite, no Next.js) so it can be unit tested.
 */
import { z } from "zod";

export const passwordSchema = z
  .string()
  .min(8, "The password must be at least 8 characters.")
  .max(128, "The password is too long.");

export const loginSchema = z.object({
  email: z.string().trim().toLowerCase().email("Enter a valid email address.").max(320),
  // Only the length is checked at sign-in, so that the error never reveals the password rules.
  password: z.string().min(1, "Enter your password.").max(128),
  // No role is asked for: the server reads it from the account (FR-UX-01). A role sent anyway is ignored.
});

export const recoveryRequestSchema = z.object({
  email: z.string().trim().toLowerCase().email("Enter a valid email address.").max(320),
});

export const recoveryConfirmSchema = z.object({
  userId: z.string().min(1).max(36),
  secret: z.string().min(1).max(512),
  password: passwordSchema,
});

/* ------------------------------------------------------------------ */
/* Brute-force lockout                                                 */
/* ------------------------------------------------------------------ */

/** After this many failed sign-ins inside the window, the account is locked. */
export const MAX_FAILED_ATTEMPTS = 5;
export const ATTEMPT_WINDOW_MINUTES = 15;
export const LOCKOUT_MINUTES = 15;

const MINUTE_MS = 60 * 1000;

export type AttemptState = { failedCount: number; windowStart: Date; lockedUntil: Date | null };

/** True while a lockout is in force. */
export function isLockedOut(state: AttemptState | null, now: Date = new Date()): boolean {
  return !!state?.lockedUntil && now.getTime() < state.lockedUntil.getTime();
}

/** Whole minutes until the lockout ends (at least 1 while locked). */
export function lockoutMinutesLeft(state: AttemptState | null, now: Date = new Date()): number {
  if (!isLockedOut(state, now)) return 0;
  return Math.max(1, Math.ceil((state!.lockedUntil!.getTime() - now.getTime()) / MINUTE_MS));
}

/**
 * A limit that counts events inside a fixed window: when the count reaches
 * `max`, further events are refused for `blockMinutes`. An old window, or a
 * block that has ended, starts a new count.
 */
export type CountPolicy = { max: number; windowMinutes: number; blockMinutes: number };

/** Failed sign-ins for one e-mail address (SEC-02): the lockout above. */
export const SIGN_IN_PER_EMAIL: CountPolicy = { max: MAX_FAILED_ATTEMPTS, windowMinutes: ATTEMPT_WINDOW_MINUTES, blockMinutes: LOCKOUT_MINUTES };

/**
 * Failed sign-ins from one network address (SEC-02, decision D119), whatever
 * e-mail addresses were tried. It stops one computer from trying many
 * accounts, which the count per e-mail address cannot see. The number is far
 * above the 5 of one e-mail address because the residents of one building
 * often share one public address: 30 failures in 15 minutes from a whole
 * building should not happen by mistake. While the block lasts, a sign-in
 * from that address is refused even with the right password, and a
 * successful sign-in does not reset the count (otherwise an attacker with an
 * account of their own could reset it after every 29 tries).
 */
export const SIGN_IN_PER_ADDRESS: CountPolicy = { max: 30, windowMinutes: 15, blockMinutes: 15 };

/** Requests for a password-reset e-mail for one e-mail address (SEC-13, D119): stops the flooding of a mailbox. */
export const RESET_PER_EMAIL: CountPolicy = { max: 3, windowMinutes: 60, blockMinutes: 60 };

/** Requests for a password-reset e-mail from one network address (SEC-13, D119), whatever addresses were asked for. */
export const RESET_PER_ADDRESS: CountPolicy = { max: 10, windowMinutes: 60, blockMinutes: 60 };

/** The counter after one more counted event under a policy. */
export function afterCounted(state: AttemptState | null, policy: CountPolicy, now: Date = new Date()): AttemptState {
  const windowExpired = !state || now.getTime() - state.windowStart.getTime() > policy.windowMinutes * MINUTE_MS;
  const lockExpired = !!state?.lockedUntil && now.getTime() >= state.lockedUntil.getTime();
  if (windowExpired || lockExpired) {
    return { failedCount: 1, windowStart: now, lockedUntil: policy.max <= 1 ? new Date(now.getTime() + policy.blockMinutes * MINUTE_MS) : null };
  }
  const failedCount = state!.failedCount + 1;
  return {
    failedCount,
    windowStart: state!.windowStart,
    lockedUntil: failedCount >= policy.max ? new Date(now.getTime() + policy.blockMinutes * MINUTE_MS) : null,
  };
}

/**
 * The counter after one more failed sign-in. Failures are counted inside a
 * fixed window; an old window (or an expired lockout) starts a new count.
 */
export function afterFailedAttempt(state: AttemptState | null, now: Date = new Date()): AttemptState {
  return afterCounted(state, SIGN_IN_PER_EMAIL, now);
}

/**
 * True for an address of the computer itself. Such a request is not counted
 * per network address: it happens on a developer's computer, where every
 * request, the automated tests included, comes from that one address. On the
 * hosting platform the address is the visitor's public one.
 */
export function isLoopbackAddress(address: string): boolean {
  const a = address.trim().toLowerCase();
  return a === "::1" || a === "localhost" || a.startsWith("127.") || a.startsWith("::ffff:127.");
}

const minutesText = (minutes: number) => `${minutes} minute${minutes === 1 ? "" : "s"}`;

/** The answer while sign-in from a network address is blocked. It says nothing about any account. */
export const networkBlockedMessage = (minutes: number) => `Too many failed sign-ins from this network. Try again in ${minutesText(minutes)}.`;

/** The answer while a limit on reset requests holds. It is the same whether or not the address has an account. */
export const resetLimitedMessage = (minutes: number) => `Too many requests for a reset link. Try again in ${minutesText(minutes)}.`;

export type ResetRefusal = { by: "email" | "address"; minutes: number; detail: string };

/**
 * Whether a request for a reset e-mail is refused, given the counts for the
 * e-mail address and for the network address (null: no count kept). When
 * both limits hold, the longer wait is given. The detail is for the security
 * event log and holds no e-mail address.
 */
export function resetRefusal(forEmail: AttemptState | null, fromAddress: AttemptState | null, now: Date = new Date()): ResetRefusal | null {
  const byEmail = lockoutMinutesLeft(forEmail, now);
  const byAddress = lockoutMinutesLeft(fromAddress, now);
  if (byEmail === 0 && byAddress === 0) return null;
  if (byEmail >= byAddress) {
    return { by: "email", minutes: byEmail, detail: `Request for a reset link refused: at most ${RESET_PER_EMAIL.max} an hour for one e-mail address.` };
  }
  return { by: "address", minutes: byAddress, detail: `Request for a reset link refused: at most ${RESET_PER_ADDRESS.max} an hour from one network address.` };
}
