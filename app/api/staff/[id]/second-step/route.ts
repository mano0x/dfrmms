import { handle, ok, readJson } from "@/lib/server/http";
import { resetSecondStepOf, secondStepOf } from "@/lib/server/second-step";
import { requireCaller } from "@/lib/server/session";

type Context = { params: Promise<{ id: string }> };

/**
 * The second step at sign-in of one staff member, for the administrator's
 * Staff page (item 26 of the order of 2026-12-07; FR-06, SEC-18).
 * Administrators only. GET says whether it is on, and nothing else: the
 * key and the recovery codes never leave the identity service.
 */
export async function GET(request: Request, { params }: Context) {
  return handle(async () => {
    const guard = await requireCaller(request, ["admin"]);
    if (guard.response) return guard.response;
    return ok(await secondStepOf(guard.caller, (await params).id));
  });
}

/**
 * Switch it off for a staff member who lost the phone. Body: { reason }.
 * The reason is required and is written to the security event log with
 * who did it. An administrator cannot do this for their own account.
 */
export async function POST(request: Request, { params }: Context) {
  return handle(async () => {
    const guard = await requireCaller(request, ["admin"]);
    if (guard.response) return guard.response;
    return ok(await resetSecondStepOf(guard.caller, (await params).id, await readJson(request), request));
  });
}
