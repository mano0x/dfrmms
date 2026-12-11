import { fail, handle, isSameOrigin, ok, readJson } from "@/lib/server/http";
import { withdrawApplication } from "@/lib/server/applications";

/**
 * The applicant withdraws an application that still waits (docs/applications.md).
 * Anybody, without an account: this address reads no session. Body:
 * { code }. The code travels in the body, never in the address of the page.
 * A wrong code is "not found". Nothing is deleted: the application gets the
 * state "withdrawn".
 */
export async function POST(request: Request) {
  return handle(async () => {
    if (!isSameOrigin(request)) return fail(403, "Request blocked: it did not come from this site.");
    return ok(await withdrawApplication(await readJson(request), request));
  });
}
