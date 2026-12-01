import { handle, ok } from "@/lib/server/http";
import { requireCaller } from "@/lib/server/session";
import { placeHistoryFor } from "@/lib/server/queue-extras";

type Context = { params: Promise<{ id: string }> };

/**
 * The history of the place of one report (Phase 5, Step C): how many
 * earlier reports came from the same room or shared area, how many of them
 * were of the same category, and the newest few as short lines without the
 * name of any person. Administrators only.
 */
export async function GET(request: Request, { params }: Context) {
  return handle(async () => {
    const guard = await requireCaller(request, ["admin"]);
    if (guard.response) return guard.response;
    return ok({ place: await placeHistoryFor(guard.caller, (await params).id) });
  });
}
