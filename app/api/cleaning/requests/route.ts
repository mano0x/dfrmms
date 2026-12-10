import { handle, ok, readJson } from "@/lib/server/http";
import { requireCaller } from "@/lib/server/session";
import { officeCleaningRequests, sendCleaningRequest } from "@/lib/server/cleaning-requests";

/**
 * Complaints about the cleaning and requests for supplies (Group G, item 31;
 * docs/cleaning-requests.md).
 *
 * GET: every request, the open ones first. Administrators only.
 */
export async function GET(request: Request) {
  return handle(async () => {
    const guard = await requireCaller(request, ["admin"]);
    if (guard.response) return guard.response;
    return ok(await officeCleaningRequests(guard.caller));
  });
}

/** POST: a student sends a complaint ({ areaId, text }); a cleaner a request for supplies ({ dormitoryId, text }). */
export async function POST(request: Request) {
  return handle(async () => {
    const guard = await requireCaller(request, ["student", "cleaner"]);
    if (guard.response) return guard.response;
    return ok(await sendCleaningRequest(guard.caller, await readJson(request), request), 201);
  });
}
