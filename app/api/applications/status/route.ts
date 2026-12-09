import { fail, handle, isSameOrigin, ok, readJson } from "@/lib/server/http";
import { applicationAnswer } from "@/lib/server/applications";

/**
 * The answer to an application, for the holder of its code. Anybody,
 * without an account: this address reads no session. Body: { code }. The
 * code travels in the body, never in the address of the page. The answer
 * has the state and the words of the office, and nothing about the person.
 * A wrong code is "not found".
 */
export async function POST(request: Request) {
  return handle(async () => {
    if (!isSameOrigin(request)) return fail(403, "Request blocked: it did not come from this site.");
    return ok(await applicationAnswer(await readJson(request)));
  });
}
