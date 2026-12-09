import { adminServices, sessionServices } from "@/lib/appwrite/server";
import { firstError } from "@/lib/maintenance";
import { SIGN_IN_PER_ADDRESS, isLockedOut, lockoutMinutesLeft, loginSchema, networkBlockedMessage } from "@/lib/auth-rules";
import { fail, isSameOrigin, ok, readJson } from "@/lib/server/http";
import { roleFromLabels, setSessionCookie } from "@/lib/server/session";
import { clearAttempts, countRowId, getAttemptState, getCount, networkKey, recordCount, recordFailedAttempt } from "@/lib/server/throttle";
import { getProfile } from "@/lib/server/profiles";
import { residenceFor } from "@/lib/server/accommodation";
import { recordEvent } from "@/lib/server/events";
import { wardenDormitoryOf } from "@/lib/server/wardens";
import { MUST_CHANGE_LABEL } from "@/lib/students";
import { needsSecondStep } from "@/lib/second-step";
import { setPendingCookie } from "@/lib/server/second-step";

/**
 * Sign in. One box for everybody: the caller sends an e-mail address and a
 * password, and the role comes from the account alone. On success the
 * session is stored in an httpOnly cookie.
 */
export async function POST(request: Request) {
  if (!isSameOrigin(request)) {
    await recordEvent({ type: "origin-refused", outcome: "refused", detail: "POST /api/auth/login" }, request);
    return fail(403, "Request blocked: it did not come from this site.");
  }

  const parsed = loginSchema.safeParse(await readJson(request));
  if (!parsed.success) return fail(400, firstError(parsed));
  const { email, password } = parsed.data;

  // Brute-force protection (SEC-02). First the network address (D119): while 30 failures from it in
  // 15 minutes block it, nothing from it reaches the identity service, the right password included.
  // Then the e-mail address: refuse while that address is locked out.
  const addressRow = countRowId("sign-in-address", networkKey(request));
  const [attempts, fromAddress] = await Promise.all([getAttemptState(email), getCount(addressRow)]);
  if (isLockedOut(fromAddress)) {
    await recordEvent({ type: "sign-in-locked", outcome: "refused", detail: "Attempt while sign-in from this network address is blocked." }, request);
    return fail(429, networkBlockedMessage(lockoutMinutesLeft(fromAddress)));
  }
  if (isLockedOut(attempts)) {
    const minutes = lockoutMinutesLeft(attempts);
    // The e-mail address is not written to the log; the address hash shows where the attempts come from.
    await recordEvent({ type: "sign-in-locked", outcome: "refused", detail: "Attempt while sign-in is blocked." }, request);
    return fail(429, `Too many failed attempts. Try again in ${minutes} minute${minutes === 1 ? "" : "s"}.`);
  }

  let secret: string;
  try {
    const session = await adminServices().account.createEmailPasswordSession({ email, password });
    secret = session.secret;
  } catch {
    // Same message for a wrong password and an unknown address, so the
    // response does not reveal which addresses have accounts.
    // The failure counts for the e-mail address and for the network address (D119).
    const [next, nextFromAddress] = await Promise.all([recordFailedAttempt(email, attempts), recordCount(addressRow, fromAddress, SIGN_IN_PER_ADDRESS)]);
    const addressBlocked = isLockedOut(nextFromAddress);
    const detail = addressBlocked
      ? "Wrong password or unknown address. Sign-in from this network address is now blocked for a while."
      : isLockedOut(next) ? "Wrong password or unknown address. Sign-in is now blocked for a while." : "Wrong password or unknown address.";
    await recordEvent({ type: "sign-in-failed", outcome: "refused", detail }, request);
    if (isLockedOut(next)) {
      return fail(429, `Too many failed attempts. Try again in ${lockoutMinutesLeft(next)} minutes.`);
    }
    if (addressBlocked) return fail(429, networkBlockedMessage(lockoutMinutesLeft(nextFromAddress)));
    return fail(401, "Invalid email or password.");
  }

  const session = sessionServices(secret);
  const endSession = () => session.account.deleteSession({ sessionId: "current" }).catch(() => {});

  try {
    const user = await session.account.get();
    const role = roleFromLabels(user.labels);
    if (!role) {
      await endSession();
      return fail(403, "This account has no role yet. Ask your administrator to set it up.");
    }

    // Only the count of this e-mail address is forgotten; the count of the network address stays (D119).
    await clearAttempts(email);
    await setSessionCookie(secret);
    await recordEvent({ type: "sign-in", outcome: "ok", actorId: user.$id, actorRole: role }, request);
    const [profile, residence, wardenOf] = await Promise.all([
      getProfile(user.$id),
      role === "student" ? residenceFor(user.$id) : null,
      role === "warden" ? wardenDormitoryOf(user.$id) : null,
    ]);
    return ok({
      user: {
        uid: user.$id,
        email: user.email,
        name: user.name || profile?.name || user.email,
        role,
        dormitory: residence?.dormitoryName ?? null,
        roomNumber: residence?.roomNumber ?? null,
        specialization: profile?.specialization ?? null,
        wardenDormitory: wardenOf?.name ?? null,
        mustChangePassword: user.labels?.includes(MUST_CHANGE_LABEL) === true,
      },
    });
  } catch (err) {
    // The password was right, and the account has a second step (item 26 of the order of 2026-12-07):
    // the identity service answers nothing about the account until a code was given. The session waits in
    // its own cookie; the session cookie is NOT set, the failed attempts are not forgotten, and nothing
    // about the account is in the answer. app/api/auth/second-step/route.ts finishes or ends the sign-in.
    if (needsSecondStep(err)) {
      await setPendingCookie(secret);
      return ok({ secondStep: true });
    }
    await endSession();
    return fail(500, "Sign-in could not be completed. Please try again.");
  }
}
