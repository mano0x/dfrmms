import { handle, ok } from "@/lib/server/http";
import { requireCaller } from "@/lib/server/session";
import { myMoveOut } from "@/lib/server/move-out";

/** The caller's own request to move out, and whether they have a room to move out of. Students only. */
export async function GET(request: Request) {
  return handle(async () => {
    const guard = await requireCaller(request, ["student"]);
    if (guard.response) return guard.response;
    return ok(await myMoveOut(guard.caller));
  });
}
