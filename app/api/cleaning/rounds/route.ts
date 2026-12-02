import { handle, ok } from "@/lib/server/http";
import { requireCaller } from "@/lib/server/session";
import { myRounds } from "@/lib/server/cleaning";

/**
 * The cleaner's own rounds of today (fast mode, section 7): the areas that
 * are theirs and are cleaned today, each with its state. Cleaners only.
 * Whose rounds they are comes from the session, never from the request.
 */
export async function GET(request: Request) {
  return handle(async () => {
    const guard = await requireCaller(request, ["cleaner"]);
    if (guard.response) return guard.response;
    return ok(await myRounds(guard.caller));
  });
}
