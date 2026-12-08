import { handle, ok, readJson } from "@/lib/server/http";
import { requireCaller } from "@/lib/server/session";
import { askToMoveOut, moveOutBoard } from "@/lib/server/move-out";

/**
 * Moving out (Group C, item 9; docs/move-out.md).
 *
 * GET: the office's list, what waits first. Administrators only.
 */
export async function GET(request: Request) {
  return handle(async () => {
    const guard = await requireCaller(request, ["admin"]);
    if (guard.response) return guard.response;
    return ok(await moveOutBoard(guard.caller));
  });
}

/** "I am moving out". Students only. Body: { date }. Who asks and which stay it is come from the server's records. */
export async function POST(request: Request) {
  return handle(async () => {
    const guard = await requireCaller(request, ["student"]);
    if (guard.response) return guard.response;
    return ok(await askToMoveOut(guard.caller, await readJson(request), request), 201);
  });
}
