import { handle, ok } from "@/lib/server/http";
import { requireCaller } from "@/lib/server/session";
import { retentionOverviewFor } from "@/lib/server/retention";

/**
 * The retention rules for the page "Data retention": each rule with its
 * period, the mode of the switch, and how many rows are due now, as numbers.
 * Administrators only. Reading it changes nothing.
 */
export async function GET(request: Request) {
  return handle(async () => {
    const guard = await requireCaller(request, ["admin"]);
    if (guard.response) return guard.response;
    return ok(await retentionOverviewFor(guard.caller));
  });
}
