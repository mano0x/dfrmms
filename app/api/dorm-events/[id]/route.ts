import { handle, ok, readJson } from "@/lib/server/http";
import { requireCaller } from "@/lib/server/session";
import { actOnEvent } from "@/lib/server/dorm-events";

type Context = { params: Promise<{ id: string }> };

/**
 * Do one thing with one event. Body: { action }, and a reason with
 * "refuse" and "cancel". A student of the dormitory may "take" a place,
 * "give-back" their place and "withdraw" their own proposal. The warden of
 * the dormitory and an administrator may "publish", "refuse" and
 * "cancel". An event the caller may not see is "not found". Nothing is
 * deleted.
 */
export async function PATCH(request: Request, { params }: Context) {
  return handle(async () => {
    const guard = await requireCaller(request, ["student", "warden", "admin"]);
    if (guard.response) return guard.response;
    return ok(await actOnEvent(guard.caller, (await params).id, await readJson(request), request));
  });
}
