import { SECOND_STEP_ROLES } from "@/lib/second-step";
import { HttpError, handle, ok, readJson } from "@/lib/server/http";
import { confirmSecondStepApp, secondStepState, startSecondStep, switchOffSecondStep, switchOnSecondStep, underCodeLimit } from "@/lib/server/second-step";
import { requireCaller } from "@/lib/server/session";

/**
 * The signed-in staff member and their own second step at sign-in (item 26
 * of the order of 2026-12-07; FR-06, SEC-18). Staff only: a student is
 * refused by the role check. Nobody can reach somebody else's second step
 * here: every action works on the caller's own account, which the server
 * reads from the session.
 */
export async function GET(request: Request) {
  return handle(async () => {
    const guard = await requireCaller(request, SECOND_STEP_ROLES);
    if (guard.response) return guard.response;
    return ok(await secondStepState(guard.caller));
  });
}

/**
 * The body names one action:
 *   { action: "start" }              a new key for the app; nothing is on yet
 *   { action: "confirm", code }      the app's code proves the key; the recovery codes are returned once
 *   { action: "on" }                 the second step is switched on
 *   { action: "off", code }          switched off again, only with a code
 */
export async function POST(request: Request) {
  return handle(async () => {
    const guard = await requireCaller(request, SECOND_STEP_ROLES);
    if (guard.response) return guard.response;
    const body = (await readJson(request)) as Record<string, unknown> | null;
    if (!body || typeof body !== "object") throw new HttpError(400, "Invalid request.");
    const { action, ...rest } = body;
    if (action !== "start" && action !== "confirm" && action !== "on" && action !== "off") throw new HttpError(400, "Unknown action.");
    // At most ten wrong codes in an hour: after that nothing here works for a while.
    await underCodeLimit(guard.caller, request);
    if (action === "start") return ok(await startSecondStep(guard.caller));
    if (action === "confirm") return ok(await confirmSecondStepApp(guard.caller, rest, request));
    if (action === "on") return ok(await switchOnSecondStep(guard.caller, request));
    return ok(await switchOffSecondStep(guard.caller, rest, request));
  });
}
