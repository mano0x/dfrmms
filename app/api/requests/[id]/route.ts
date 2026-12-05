import { handle, ok, readJson } from "@/lib/server/http";
import { requireCaller } from "@/lib/server/session";
import { answerRequest } from "@/lib/server/requests";

type Context = { params: Promise<{ id: string }> };

/**
 * Answer one request to the office. Administrators only. Body: { answer }.
 * A request is answered once, and never changed in any other way or
 * deleted. The answer is written to the security event log (without its
 * text) and the sender is notified, in the same transaction.
 */
export async function PATCH(request: Request, { params }: Context) {
  return handle(async () => {
    const guard = await requireCaller(request, ["admin"]);
    if (guard.response) return guard.response;
    return ok(await answerRequest(guard.caller, (await params).id, await readJson(request), request));
  });
}
