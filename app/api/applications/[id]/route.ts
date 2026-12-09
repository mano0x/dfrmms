import { handle, ok, readJson } from "@/lib/server/http";
import { requireCaller } from "@/lib/server/session";
import { decideApplication } from "@/lib/server/applications";

type Context = { params: Promise<{ id: string }> };

/**
 * Accept or reject one application for a room. Administrators only. Body:
 * { action: "accept", text? } or { action: "reject", text }. A rejection
 * always has a reason. An application is decided once, and never changed
 * in any other way or deleted. The decision is written to the security
 * event log (without its text) in the same transaction.
 */
export async function PATCH(request: Request, { params }: Context) {
  return handle(async () => {
    const guard = await requireCaller(request, ["admin"]);
    if (guard.response) return guard.response;
    return ok(await decideApplication(guard.caller, (await params).id, await readJson(request), request));
  });
}
