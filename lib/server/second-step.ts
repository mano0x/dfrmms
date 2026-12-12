/**
 * The server part of the second step at sign-in for staff (item 26 of the
 * order of 2026-12-07; FR-06, SEC-18). The rules are in lib/second-step.ts.
 *
 * The secret key of the authenticator app and the recovery codes live in
 * the identity service. This file only asks the service to make, check and
 * remove them; it stores nothing itself and logs no code and no key.
 */
import { cookies } from "next/headers";
import { AuthenticationFactor, AuthenticatorType, Query } from "node-appwrite";
import type { Actor } from "../access";
import { DATABASE_ID, TABLES } from "../appwrite/config";
import { adminServices, sessionServices } from "../appwrite/server";
import { isLockedOut, lockoutMinutesLeft } from "../auth-rules";
import { ROLES } from "../roles";
import {
  SECOND_STEP_WAIT_SECONDS, SERVICE_LIMIT_MESSAGE, WRONG_CODES_PER_HOUR, appCodeSchema, canUseSecondStep, codeSchema, isServiceLimit, isWrongCode, kindOfCode, resetProblem, resetSchema,
  wrongCodeLimitProblem,
  type SecondStepState,
} from "../second-step";
import { recordEvent } from "./events";
import { HttpError } from "./http";
import { getProfile } from "./profiles";
import type { Caller } from "./session";
import { getAttemptState, recordFailedAttempt } from "./throttle";

/* ------------------------------------------------------------------ */
/* Between the password and the code                                    */
/* ------------------------------------------------------------------ */

/**
 * After a right password of an account with a second step, the session is
 * kept in this cookie, NOT in the session cookie: until the code was given
 * the person is not signed in, and no page treats them as such. The cookie
 * is sent only to the one address that takes the code.
 */
export const SECOND_STEP_COOKIE = "dfrmms_second_step";
const SECOND_STEP_PATH = "/api/auth/second-step";
const pendingOptions = { httpOnly: true, sameSite: "strict" as const, secure: process.env.NODE_ENV === "production", path: SECOND_STEP_PATH };

export async function setPendingCookie(secret: string) {
  (await cookies()).set(SECOND_STEP_COOKIE, secret, { ...pendingOptions, maxAge: SECOND_STEP_WAIT_SECONDS });
}
export async function readPendingSecret(): Promise<string | null> {
  return (await cookies()).get(SECOND_STEP_COOKIE)?.value || null;
}
export async function clearPendingCookie() {
  (await cookies()).set(SECOND_STEP_COOKIE, "", { ...pendingOptions, maxAge: 0 });
}

const WRONG_CODE = "This code is not right. Wait for the next code in your app and try again.";
const START_AGAIN = "Sign in with your password again.";

/** End a sign-in that waits for its code: the session is removed at the service and the cookie is cleared. */
export async function cancelSecondStep(): Promise<void> {
  const secret = await readPendingSecret();
  if (secret) await sessionServices(secret).account.deleteSession({ sessionId: "current" }).catch(() => {});
  await clearPendingCookie();
}

/**
 * The second half of a sign-in: check the code for the session that waits
 * in the cookie. Returns the session's secret when the code was right; the
 * route then finishes exactly as after a password alone.
 *
 * A wrong code counts as a failed sign-in of that account, so the lockout
 * of lib/auth-rules.ts also stops somebody who knows the password from
 * trying codes. Who the account is comes from the identity service (the
 * challenge names its user), never from the request.
 */
export async function finishSecondStep(request: Request, body: unknown): Promise<{ secret: string; withRecoveryCode: boolean }> {
  const secret = await readPendingSecret();
  if (!secret) throw new HttpError(401, START_AGAIN);
  const parsed = codeSchema.safeParse(body);
  if (!parsed.success) throw new HttpError(400, parsed.error.issues[0]?.message ?? "Invalid request.");
  const code = parsed.data.code;
  const withRecoveryCode = kindOfCode(code) === "recovery";
  const { account } = sessionServices(secret);

  let challenge: { $id: string; userId: string };
  try {
    challenge = await account.createMFAChallenge({ factor: withRecoveryCode ? AuthenticationFactor.Recoverycode : AuthenticationFactor.Totp });
  } catch (err) {
    const status = (err as { code?: unknown } | null)?.code;
    // The waiting session is gone (too old, or ended): the person starts again with the password.
    if (status === 401 || status === 404) {
      await clearPendingCookie();
      throw new HttpError(401, START_AGAIN);
    }
    // The service's own limit on asking for a code: not a wrong code, nothing is counted.
    if (isServiceLimit(err)) throw new HttpError(429, SERVICE_LIMIT_MESSAGE);
    throw err;
  }

  const user = await adminServices().users.get({ userId: challenge.userId });
  const role = ROLES.find((r) => user.labels?.includes(r)) ?? null;
  const attempts = await getAttemptState(user.email);
  if (isLockedOut(attempts)) {
    await recordEvent({ type: "sign-in-locked", outcome: "refused", detail: "A sign-in code was tried while sign-in is blocked." }, request);
    await cancelSecondStep();
    const minutes = lockoutMinutesLeft(attempts);
    throw new HttpError(429, `Too many failed attempts. Try again in ${minutes} minute${minutes === 1 ? "" : "s"}.`);
  }

  try {
    await account.updateMFAChallenge({ challengeId: challenge.$id, otp: code });
  } catch (err) {
    if (isServiceLimit(err)) throw new HttpError(429, SERVICE_LIMIT_MESSAGE);
    if (!isWrongCode(err)) throw err;
    const next = await recordFailedAttempt(user.email, attempts);
    await recordEvent({ type: "second-step-failed", outcome: "refused", actorId: user.$id, actorRole: role ?? undefined, detail: isLockedOut(next) ? "Wrong sign-in code. Sign-in is now blocked for a while." : "Wrong sign-in code." }, request);
    if (isLockedOut(next)) {
      await cancelSecondStep();
      throw new HttpError(429, `Too many failed attempts. Try again in ${lockoutMinutesLeft(next)} minutes.`);
    }
    throw new HttpError(401, WRONG_CODE);
  }
  return { secret, withRecoveryCode };
}

/* ------------------------------------------------------------------ */
/* Switching it on and off, by the person                               */
/* ------------------------------------------------------------------ */

function requireStaff(caller: Caller) {
  if (!canUseSecondStep(caller.role)) throw new HttpError(403, "A sign-in code from an app is for staff accounts.");
}

/**
 * The brake on the addresses of a signed-in person: after ten wrong codes
 * in an hour nothing of the second step can be changed for a while. The
 * wrong codes are counted from the security event log, which already holds
 * one line for each.
 */
export async function underCodeLimit(caller: Caller, request?: Request): Promise<void> {
  const since = new Date(Date.now() - 60 * 60 * 1000).toISOString();
  const { total } = await adminServices().tablesDB.listRows({
    databaseId: DATABASE_ID, tableId: TABLES.securityEvents,
    queries: [Query.equal("type", "second-step-failed"), Query.equal("actorId", caller.id), Query.greaterThan("createdAt", since), Query.limit(1)],
  });
  const over = wrongCodeLimitProblem(total);
  if (!over) return;
  await recordEvent({ type: "rate-limited", outcome: "refused", actorId: caller.id, actorRole: caller.role, targetType: "second-step", detail: `Hourly limit of ${WRONG_CODES_PER_HOUR} wrong sign-in codes reached.` }, request);
  throw new HttpError(429, over);
}

/** Is the second step on for the signed-in person? */
export async function secondStepState(caller: Caller): Promise<SecondStepState> {
  if (!canUseSecondStep(caller.role)) return { available: false, on: false };
  const user = await sessionServices(caller.sessionSecret).account.get();
  return { available: true, on: user.mfa === true };
}

/**
 * Step 1 of switching on: the service makes a secret key for the app. The
 * key is returned to the person once, to type or open in the app; this
 * system does not keep it. Nothing is on yet.
 */
export async function startSecondStep(caller: Caller): Promise<{ key: string; link: string }> {
  requireStaff(caller);
  const { account } = sessionServices(caller.sessionSecret);
  const user = await account.get();
  if (user.mfa === true) throw new HttpError(409, "Your sign-in code is already on.");
  const type = AuthenticatorType.Totp;
  let made: { secret: string };
  try {
    made = await account.createMFAAuthenticator({ type });
  } catch {
    // A key that was made before and never finished: it was shown once and is replaced by a new one.
    // (The second step is off here, so no working protection is removed.)
    await adminServices().users.deleteMFAAuthenticator({ userId: caller.id, type }).catch(() => {});
    made = await account.createMFAAuthenticator({ type });
  }
  // The link opens an authenticator app on the same phone. It names this system, not the service behind it.
  const label = encodeURIComponent(`DFRMMS:${caller.email}`);
  return { key: made.secret, link: `otpauth://totp/${label}?secret=${encodeURIComponent(made.secret)}&issuer=DFRMMS` };
}

/**
 * Step 2: the person types a code of the app, which proves that the app
 * holds the key. The recovery codes are made and returned once. The second
 * step is still off: it goes on in step 3, after the person said that the
 * recovery codes are saved, so nobody is locked out by a closed page.
 */
export async function confirmSecondStepApp(caller: Caller, body: unknown, request?: Request): Promise<{ recoveryCodes: string[] }> {
  requireStaff(caller);
  const parsed = appCodeSchema.safeParse(body);
  if (!parsed.success) throw new HttpError(400, parsed.error.issues[0]?.message ?? "Invalid request.");
  const { account } = sessionServices(caller.sessionSecret);
  if ((await account.get()).mfa === true) throw new HttpError(409, "Your sign-in code is already on.");
  try {
    await account.updateMFAAuthenticator({ type: AuthenticatorType.Totp, otp: parsed.data.code });
  } catch (err) {
    if (isServiceLimit(err)) throw new HttpError(429, SERVICE_LIMIT_MESSAGE);
    if (!isWrongCode(err)) throw err;
    await recordEvent({ type: "second-step-failed", outcome: "refused", actorId: caller.id, actorRole: caller.role, detail: "Wrong code while switching the sign-in code on." }, request);
    throw new HttpError(400, WRONG_CODE);
  }
  const { users } = adminServices();
  // New codes each time: codes of an earlier, unfinished try stop working.
  const codes = await users.createMFARecoveryCodes({ userId: caller.id }).catch(() => users.updateMFARecoveryCodes({ userId: caller.id }));
  return { recoveryCodes: codes.recoveryCodes };
}

/** Step 3: switch it on. Refused when step 2 was not done (the service then has no app to ask). */
export async function switchOnSecondStep(caller: Caller, request?: Request): Promise<SecondStepState> {
  requireStaff(caller);
  const { users } = adminServices();
  const factors = await users.listMFAFactors({ userId: caller.id });
  if (!factors.totp) throw new HttpError(409, "Add the app first, and confirm it with a code.");
  await users.updateMFA({ userId: caller.id, mfa: true });
  await recordEvent({ type: "second-step-on", outcome: "ok", actorId: caller.id, actorRole: caller.role, subjectId: caller.id, targetType: "account", targetId: caller.id }, request);
  return { available: true, on: true };
}

/** Switch it off again: only with a code, so that an open, unattended session cannot do it. */
export async function switchOffSecondStep(caller: Caller, body: unknown, request?: Request): Promise<SecondStepState> {
  requireStaff(caller);
  const parsed = codeSchema.safeParse(body);
  if (!parsed.success) throw new HttpError(400, parsed.error.issues[0]?.message ?? "Invalid request.");
  const code = parsed.data.code;
  const { account } = sessionServices(caller.sessionSecret);
  if ((await account.get()).mfa !== true) return { available: true, on: false };
  try {
    const challenge = await account.createMFAChallenge({ factor: kindOfCode(code) === "recovery" ? AuthenticationFactor.Recoverycode : AuthenticationFactor.Totp });
    await account.updateMFAChallenge({ challengeId: challenge.$id, otp: code });
  } catch (err) {
    if (isServiceLimit(err)) throw new HttpError(429, SERVICE_LIMIT_MESSAGE);
    if (!isWrongCode(err)) throw err;
    await recordEvent({ type: "second-step-failed", outcome: "refused", actorId: caller.id, actorRole: caller.role, detail: "Wrong code while switching the sign-in code off." }, request);
    throw new HttpError(400, WRONG_CODE);
  }
  const { users } = adminServices();
  await users.updateMFA({ userId: caller.id, mfa: false });
  await users.deleteMFAAuthenticator({ userId: caller.id, type: AuthenticatorType.Totp }).catch(() => {});
  await recordEvent({ type: "second-step-off", outcome: "ok", actorId: caller.id, actorRole: caller.role, subjectId: caller.id, targetType: "account", targetId: caller.id }, request);
  return { available: true, on: false };
}

/* ------------------------------------------------------------------ */
/* An administrator and somebody else's second step                     */
/* ------------------------------------------------------------------ */

const NOT_FOUND = "This person was not found.";
const isId = (value: string) => /^[A-Za-z0-9._-]{1,36}$/.test(value);

async function staffMember(actor: Actor, staffId: string) {
  if (actor.role !== "admin") throw new HttpError(403, "You do not have permission to do this.");
  const profile = isId(staffId) ? await getProfile(staffId) : null;
  // A student, or nobody: "not found", as everywhere.
  if (!profile || !canUseSecondStep(profile.role)) throw new HttpError(404, NOT_FOUND);
  return profile;
}

/** For the Staff page: is the second step of this staff member on? Nothing else about it is told. */
export async function secondStepOf(actor: Actor, staffId: string): Promise<{ on: boolean }> {
  await staffMember(actor, staffId);
  const user = await adminServices().users.get({ userId: staffId });
  return { on: user.mfa === true };
}

/**
 * A staff member lost the phone: an administrator switches the second step
 * off, with a reason. The person then signs in with the password alone and
 * can switch it on again with a new app. Written to the security event log
 * with who did it; the reason is the detail.
 */
export async function resetSecondStepOf(actor: Actor, staffId: string, body: unknown, request?: Request): Promise<{ on: boolean; changed: boolean }> {
  const profile = await staffMember(actor, staffId);
  const problem = resetProblem(actor, { id: staffId, role: profile.role });
  if (problem) throw new HttpError(403, problem);
  const parsed = resetSchema.safeParse(body);
  if (!parsed.success) throw new HttpError(400, parsed.error.issues[0]?.message ?? "Invalid request.");
  const { users } = adminServices();
  const user = await users.get({ userId: staffId });
  if (user.mfa !== true) return { on: false, changed: false };
  await users.updateMFA({ userId: staffId, mfa: false });
  await users.deleteMFAAuthenticator({ userId: staffId, type: AuthenticatorType.Totp }).catch(() => {});
  await recordEvent({ type: "second-step-reset", outcome: "ok", actorId: actor.id, actorRole: actor.role, subjectId: staffId, targetType: "account", targetId: staffId, detail: parsed.data.reason }, request);
  return { on: false, changed: true };
}
