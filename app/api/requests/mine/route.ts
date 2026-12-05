import { handle, ok } from "@/lib/server/http";
import { requireCaller } from "@/lib/server/session";
import { myRequests } from "@/lib/server/requests";

/**
 * The caller's own requests to the office, with the answers. Students
 * only. The address takes nobody's ID: the server uses the session.
 */
export async function GET(request: Request) {
  return handle(async () => {
    const guard = await requireCaller(request, ["student"]);
    if (guard.response) return guard.response;
    return ok(await myRequests(guard.caller));
  });
}
