import { handle, ok, readJson } from "@/lib/server/http";
import { requireCaller } from "@/lib/server/session";
import { markRound } from "@/lib/server/cleaning";

type Context = { params: Promise<{ areaId: string }> };

/**
 * The cleaner marks today's round of one area. Cleaners only, and only for
 * an area that is theirs; any other area is "not found".
 * Body: { outcome: "done" }, or { outcome: "could-not", category, reason }.
 * "Could not clean" also creates a fault report about the area. A round is
 * marked once and never changed.
 */
export async function POST(request: Request, { params }: Context) {
  return handle(async () => {
    const guard = await requireCaller(request, ["cleaner"]);
    if (guard.response) return guard.response;
    return ok(await markRound(guard.caller, (await params).areaId, await readJson(request), request), 201);
  });
}
