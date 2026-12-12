/**
 * A second step at sign-in for staff (item 26 of the order of 2026-12-07;
 * FR-06, SEC-18): after the password, a 6-digit code from an authenticator
 * app on the person's phone.
 *
 * The rules are here, without any call to a service, so that unit tests can
 * run them (tests/unit/second-step.test.ts). The server part is in
 * lib/server/second-step.ts.
 *
 * How it is built, in four sentences. The secret key of the app and the
 * recovery codes are kept by the identity service (Appwrite), never in this
 * system's own tables. A staff member switches the second step on from "My
 * profile"; nobody can switch it on for somebody else. While it is on, a
 * sign-in with the password alone opens nothing: the identity service
 * itself refuses every question about the account until a code was given.
 * A wrong code counts like a wrong password, so the same lockout applies.
 */
import { z } from "zod";
import type { Role } from "./roles";

/** Who can have a second step: everybody who is not a student. */
export const SECOND_STEP_ROLES: readonly Role[] = ["admin", "technician", "warden", "cleaner"];
export const canUseSecondStep = (role: Role | null | undefined): boolean => !!role && SECOND_STEP_ROLES.includes(role);

/** How long a sign-in may wait between the password and the code. After that the person starts again. */
export const SECOND_STEP_WAIT_SECONDS = 10 * 60;

/** A code of the app: exactly six digits. Spaces that a person types between the groups are ignored. */
export const APP_CODE = /^\d{6}$/;
/** A recovery code: letters and digits, written with or without dashes and spaces. */
export const RECOVERY_CODE = /^[A-Za-z0-9]{8,64}$/;

export type CodeKind = "app" | "recovery";

/** What was typed, without spaces and dashes. */
export const tidyCode = (typed: string): string => typed.replace(/[\s-]+/g, "");

/** Which kind of code this is, or null when it can be neither. */
export function kindOfCode(typed: string): CodeKind | null {
  const code = tidyCode(typed);
  if (APP_CODE.test(code)) return "app";
  if (RECOVERY_CODE.test(code)) return "recovery";
  return null;
}

export const CODE_MESSAGE = "Enter the 6-digit code from your app, or one of your recovery codes.";

/** The body of every request that carries a code. */
export const codeSchema = z.object({
  code: z
    .string({ message: CODE_MESSAGE })
    .max(100, CODE_MESSAGE)
    .transform(tidyCode)
    .refine((code) => kindOfCode(code) !== null, CODE_MESSAGE),
});

/** Only a code of the app confirms the app when it is set up; a recovery code does not exist yet at that moment. */
export const appCodeSchema = z.object({
  code: z.string({ message: "Enter the 6-digit code from your app." }).max(100).transform(tidyCode).refine((code) => APP_CODE.test(code), "Enter the 6-digit code from your app."),
});

/** An administrator switches off the second step of a staff member who lost the phone: a reason is required. */
export const resetSchema = z.object({
  reason: z.string({ message: "Write why the sign-in code is switched off." }).trim().min(5, "Write why the sign-in code is switched off (at least 5 characters).").max(200, "The reason is too long (at most 200 characters)."),
});

/**
 * The identity service answers a question about an account like this while
 * the second step of its session is still open. It is the one answer that
 * means "the password was right, a code is still needed".
 */
export const MORE_FACTORS_TYPE = "user_more_factors_required";
export const needsSecondStep = (err: unknown): boolean => (err as { type?: unknown } | null)?.type === MORE_FACTORS_TYPE;

/** The service's answers to a wrong or used code. Anything else is a failure of the service, not of the person. */
const WRONG_CODE_TYPES = ["user_invalid_token", "user_challenge_required", "general_argument_invalid", "user_recovery_codes_not_found", "user_authenticator_not_found"];
export function isWrongCode(err: unknown): boolean {
  const e = err as { type?: unknown; code?: unknown } | null;
  if (typeof e?.type === "string" && WRONG_CODE_TYPES.includes(e.type)) return true;
  // A refusal (400 or 401) of the step that checks the code is a wrong code; 429 and 5xx are not.
  return e?.code === 400 || e?.code === 401;
}

/**
 * The identity service has a limit of its own on how often a code may be
 * asked for or checked, and answers 429 when it is reached. That is not a
 * wrong code, so nothing is counted; the person is told to try again later
 * instead of getting a plain error (found on 12 December 2026, when the
 * server test of five wrong codes first ran against the real service).
 */
export function isServiceLimit(err: unknown): boolean {
  const e = err as { type?: unknown; code?: unknown } | null;
  return e?.code === 429 || e?.type === "general_rate_limit_exceeded";
}

export const SERVICE_LIMIT_MESSAGE = "Too many attempts. Try again later.";

/** A signed-in person who types wrong codes again and again is stopped for a while (lib/server/second-step.ts). */
export const WRONG_CODES_PER_HOUR = 10;
export const wrongCodeLimitProblem = (wrongInTheLastHour: number): string | null =>
  wrongInTheLastHour >= WRONG_CODES_PER_HOUR ? "Too many wrong codes. Try again in an hour." : null;

/** The secret key as a person types it into the app: groups of four, easier to read. */
export const keyInGroups = (key: string): string => (key.match(/.{1,4}/g) ?? []).join(" ");

/**
 * May this administrator switch off the second step of that person?
 * Never one's own (that needs a code: the person proves the phone is at
 * hand), and only for staff.
 */
export function resetProblem(actor: { id: string; role: Role }, target: { id: string; role: Role }): string | null {
  if (actor.role !== "admin") return "Only an administrator can do this.";
  if (!canUseSecondStep(target.role)) return "This person is not a member of staff.";
  if (actor.id === target.id) return "Switch off your own sign-in code from \"My profile\", with a code from your app or a recovery code.";
  return null;
}

/** What the page of the signed-in person is told. Never the key itself. */
export type SecondStepState = { available: boolean; on: boolean };
