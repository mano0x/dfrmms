import { fail, handle, isSameOrigin, ok, readJson } from "@/lib/server/http";
import { requireCaller } from "@/lib/server/session";
import { applicationsBoard, sendApplication } from "@/lib/server/applications";

/**
 * Applications for a room (2026-12-09, docs/applications.md).
 *
 * GET: the office's list, what waits for a decision first. Administrators only.
 */
export async function GET(request: Request) {
  return handle(async () => {
    const guard = await requireCaller(request, ["admin"]);
    if (guard.response) return guard.response;
    return ok(await applicationsBoard(guard.caller));
  });
}

/**
 * Send an application. Anybody, without an account: this address reads no
 * session. It takes a request only from this site, only the fields of the
 * form (anything else is refused), and at most a few from one network
 * address in 24 hours and a fixed number from everybody in an hour
 * (lib/applications.ts). The answer is the code, shown once.
 */
export async function POST(request: Request) {
  return handle(async () => {
    if (!isSameOrigin(request)) return fail(403, "Request blocked: it did not come from this site.");
    return ok(await sendApplication(await readJson(request), request), 201);
  });
}
