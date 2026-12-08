import { handle, ok, readJson } from "@/lib/server/http";
import { requireCaller } from "@/lib/server/session";
import { markCharge } from "@/lib/server/payments";

type Context = { params: Promise<{ id: string }> };

/**
 * Change one rent charge. Administrators only. The body names one action:
 *   { action: "paid" }                          the money has arrived
 *   { action: "unpaid", reason }                it was marked by mistake
 *   { action: "amount", amountCents, reason }   the amount was wrong
 *   { action: "cancel", reason }                the charge should not exist
 *   { action: "restore" }                       it was cancelled by mistake
 *   { action: "not-received", reason }          the answer to a student's "I have paid" when the money did not arrive
 * A charge is never deleted. Each change is written to the security event log.
 */
export async function PATCH(request: Request, { params }: Context) {
  return handle(async () => {
    const guard = await requireCaller(request, ["admin"]);
    if (guard.response) return guard.response;
    return ok(await markCharge(guard.caller, (await params).id, await readJson(request), request));
  });
}
