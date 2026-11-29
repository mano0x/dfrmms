import { adminServices, sessionServices } from "@/lib/appwrite/server";
import { isLockedOut, lockoutMinutesLeft } from "@/lib/auth-rules";
import { MUST_CHANGE_LABEL, passwordChangeSchema } from "@/lib/students";
import { recordEvent } from "@/lib/server/events";
import { fail, isSameOrigin, ok, readJson } from "@/lib/server/http";
import { SessionUnavailable, clearSessionCookie, getCaller, sessionUnavailableResponse } from "@/lib/server/session";
import { clearAttempts, getAttemptState, recordFailedAttempt } from "@/lib/server/throttle";

/**
 * Change one's own password. Any signed-in person, also one who still has
 * a starting password (this is the one thing such a person may do).
 *
 * The current password proves that the person at the keyboard is the owner
 * of the account and not somebody at an unlocked computer. Wrong tries are
 * counted like wrong sign-ins, so the route cannot be used to guess a
 * password. Afterwards every session of the account ends, this one too: the
 * person signs in again with the new password. Neither password is logged,
 * stored or returned.
 */
export async function POST(request: Request) {
  if (!isSameOrigin(request)) {
    await recordEvent({ type: "origin-refused", outcome: "refused", detail: "POST /api/auth/password" }, request);
    return fail(403, "Request blocked: it did not come from this site.");
  }
  let caller: Awaited<ReturnType<typeof getCaller>>;
  try {
    caller = await getCaller();
  } catch (err) {
    if (err instanceof SessionUnavailable) return sessionUnavailableResponse();
    throw err;
  }
  if (!caller) return fail(401, "You are not signed in.");

  const parsed = passwordChangeSchema.safeParse(await readJson(request));
  if (!parsed.success) return fail(400, parsed.error.issues[0]?.message ?? "Invalid request.");
  const { current, next } = parsed.data;

  const attempts = await getAttemptState(caller.email);
  if (isLockedOut(attempts)) return fail(429, `Too many failed attempts. Try again in ${lockoutMinutesLeft(attempts)} minutes.`);

  // The current password is checked by signing in with it once more; that extra session is ended at once.
  let proof: string;
  try {
    proof = (await adminServices().account.createEmailPasswordSession({ email: caller.email, password: current })).secret;
  } catch {
    const state = await recordFailedAttempt(caller.email, attempts);
    await recordEvent({ type: "sign-in-failed", outcome: "refused", actorId: caller.id, actorRole: caller.role, detail: "Wrong current password when changing the password." }, request);
    if (isLockedOut(state)) return fail(429, `Too many failed attempts. Try again in ${lockoutMinutesLeft(state)} minutes.`);
    return fail(400, "The current password is not right.");
  }
  await sessionServices(proof).account.deleteSession({ sessionId: "current" }).catch(() => {});

  const { users } = adminServices();
  try {
    await users.updatePassword({ userId: caller.id, password: next });
  } catch (err) {
    const e = err as { code?: number; type?: string };
    if (e.code === 400 || e.type?.startsWith("password_")) return fail(400, "That password is not allowed. Choose a different one.");
    console.error("Password change failed:", e.type ?? "unknown error");
    return fail(500, "The password could not be changed. Please try again.");
  }
  // The mark "must change the password" goes; the role stays.
  const account = await users.get({ userId: caller.id });
  await users.updateLabels({ userId: caller.id, labels: (account.labels ?? []).filter((label) => label !== MUST_CHANGE_LABEL) });
  await clearAttempts(caller.email);
  await recordEvent({ type: "password-changed", outcome: "ok", actorId: caller.id, actorRole: caller.role }, request);
  // Every session ends, this one included.
  await users.deleteSessions({ userId: caller.id }).catch(() => {});
  await clearSessionCookie();
  return ok({ changed: true });
}
