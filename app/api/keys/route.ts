import { handle, ok, readJson } from "@/lib/server/http";
import { requireCaller } from "@/lib/server/session";
import { changeKey, keyBoard } from "@/lib/server/keys";

/**
 * Keys (Group D, item 12; docs/keys.md).
 *
 * GET: every room and bed of the warden's own dormitory and where each key is. Wardens only.
 */
export async function GET(request: Request) {
  return handle(async () => {
    const guard = await requireCaller(request, ["warden"]);
    if (guard.response) return guard.response;
    return ok(await keyBoard(guard.caller));
  });
}

/**
 * Hand a key over, take it back or give a replacement. Wardens only.
 * Body: { action: "hand-over", bedId, allocationId }, { action: "take-back", bedId }
 * or { action: "replace", bedId }. The dormitory and the student come from the server's records.
 */
export async function POST(request: Request) {
  return handle(async () => {
    const guard = await requireCaller(request, ["warden"]);
    if (guard.response) return guard.response;
    return ok(await changeKey(guard.caller, await readJson(request), request), 201);
  });
}
