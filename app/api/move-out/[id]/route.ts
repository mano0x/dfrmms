import { handle, ok, readJson } from "@/lib/server/http";
import { requireCaller } from "@/lib/server/session";
import { decideMoveOut } from "@/lib/server/move-out";

type Context = { params: Promise<{ id: string }> };

/**
 * Decide one request to move out, once. Administrators only. Body:
 * { action: "confirm" } or { action: "refuse", reason }. Confirming ends
 * the stay, frees the bed and suspends the account; it is possible only
 * from the day of moving out on. Nothing is deleted.
 */
export async function PATCH(request: Request, { params }: Context) {
  return handle(async () => {
    const guard = await requireCaller(request, ["admin"]);
    if (guard.response) return guard.response;
    return ok(await decideMoveOut(guard.caller, (await params).id, await readJson(request), request));
  });
}
