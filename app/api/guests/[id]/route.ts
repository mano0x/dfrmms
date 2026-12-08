import { handle, ok, readJson } from "@/lib/server/http";
import { requireCaller } from "@/lib/server/session";
import { actOnGuest } from "@/lib/server/guests";

type Context = { params: Promise<{ id: string }> };

/**
 * Do one thing with one guest visit. Body: { action }, and a reason with
 * "refuse". A student may "agree" or "disagree" as a roommate who was
 * asked, and "cancel" their own visit. The warden of the dormitory may
 * "approve", "refuse", "check-in" and "check-out". The server decides from
 * its own records which of these the caller may use; a visit of somebody
 * else is "not found". Nothing is deleted.
 */
export async function PATCH(request: Request, { params }: Context) {
  return handle(async () => {
    const guard = await requireCaller(request, ["student", "warden"]);
    if (guard.response) return guard.response;
    return ok(await actOnGuest(guard.caller, (await params).id, await readJson(request), request));
  });
}
