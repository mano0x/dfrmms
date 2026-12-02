import { handle, ok, readJson } from "@/lib/server/http";
import { requireCaller } from "@/lib/server/session";
import { markCharge } from "@/lib/server/payments";

type Context = { params: Promise<{ id: string }> };

/**
 * Mark one rent charge. Administrators only. The body names one action:
 *   { action: "paid" }             the money has arrived
 *   { action: "unpaid", reason }   it was marked by mistake
 * Nothing else about a charge can be changed, and a charge is never deleted.
 * Each mark is written to the security event log.
 */
export async function PATCH(request: Request, { params }: Context) {
  return handle(async () => {
    const guard = await requireCaller(request, ["admin"]);
    if (guard.response) return guard.response;
    return ok(await markCharge(guard.caller, (await params).id, await readJson(request), request));
  });
}
