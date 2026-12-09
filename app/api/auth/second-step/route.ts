import { sessionServices } from "@/lib/appwrite/server";
import { fail, handle, isSameOrigin, ok, readJson } from "@/lib/server/http";
import { recordEvent } from "@/lib/server/events";
import { cancelSecondStep, clearPendingCookie, finishSecondStep } from "@/lib/server/second-step";
import { roleFromLabels, setSessionCookie } from "@/lib/server/session";
import { signedInUser } from "@/lib/server/signed-in";
import { clearAttempts } from "@/lib/server/throttle";

const BLOCKED = "Request blocked: it did not come from this site.";

/**
 * The second half of a sign-in (item 26 of the order of 2026-12-07; FR-06,
 * SEC-18): the 6-digit code of the authenticator app, or a recovery code.
 *
 * The first half (app/api/auth/login/route.ts) accepted the password and
 * left the session waiting in its own cookie. Only when the code is right
 * does this route set the session cookie; until then no page and no other
 * address treats the person as signed in. A wrong code counts as a failed
 * sign-in of the account (lib/server/second-step.ts).
 */
export async function POST(request: Request) {
  if (!isSameOrigin(request)) {
    await recordEvent({ type: "origin-refused", outcome: "refused", detail: "POST /api/auth/second-step" }, request);
    return fail(403, BLOCKED);
  }
  return handle(async () => {
    const { secret, withRecoveryCode } = await finishSecondStep(request, await readJson(request));
    const session = sessionServices(secret);
    const user = await session.account.get();
    const role = roleFromLabels(user.labels);
    if (!role) {
      await cancelSecondStep();
      return fail(403, "This account has no role yet. Ask your administrator to set it up.");
    }
    await clearAttempts(user.email);
    await setSessionCookie(secret);
    await clearPendingCookie();
    await recordEvent({ type: "sign-in", outcome: "ok", actorId: user.$id, actorRole: role, detail: withRecoveryCode ? "With a recovery code as the second step." : "With a code from the app as the second step." }, request);
    return ok({ user: await signedInUser(user, role) });
  });
}

/** "Back" on the page that asks for the code: the waiting session is ended and its cookie is cleared. */
export async function DELETE(request: Request) {
  if (!isSameOrigin(request)) {
    await recordEvent({ type: "origin-refused", outcome: "refused", detail: "DELETE /api/auth/second-step" }, request);
    return fail(403, BLOCKED);
  }
  return handle(async () => {
    await cancelSecondStep();
    return ok();
  });
}
