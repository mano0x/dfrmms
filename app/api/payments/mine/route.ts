import { handle, ok } from "@/lib/server/http";
import { requireCaller } from "@/lib/server/session";
import { myRent } from "@/lib/server/payments";

/**
 * A student's own rent charges (fast mode, section 8): what is due, until
 * when, and what was marked as paid. Students only. Whose charges they are
 * comes from the session, never from the request.
 */
export async function GET(request: Request) {
  return handle(async () => {
    const guard = await requireCaller(request, ["student"]);
    if (guard.response) return guard.response;
    return ok(await myRent(guard.caller));
  });
}
