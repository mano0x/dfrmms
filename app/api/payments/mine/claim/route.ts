import { handle, ok, readJson } from "@/lib/server/http";
import { requireCaller } from "@/lib/server/session";
import { claimPayment } from "@/lib/server/payments";

/**
 * "I have paid" (Group C, item 10; FR-PAY-10). Students only. Body:
 * { month }. The charge is the caller's own charge of that month: whose it
 * is comes from the session, never from the request. The charge then waits
 * for confirmation; only an administrator marks it as paid.
 */
export async function POST(request: Request) {
  return handle(async () => {
    const guard = await requireCaller(request, ["student"]);
    if (guard.response) return guard.response;
    return ok(await claimPayment(guard.caller, await readJson(request), request));
  });
}
