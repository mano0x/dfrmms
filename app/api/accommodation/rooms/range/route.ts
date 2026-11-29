import { handle, ok, readJson } from "@/lib/server/http";
import { requireCaller } from "@/lib/server/session";
import { createRoomRange } from "@/lib/server/accommodation";

/**
 * Add the rooms numbered from one number to another on one floor, each with
 * its beds. Administrators only. Numbers the dormitory already has are
 * skipped and named in the answer.
 */
export async function POST(request: Request) {
  return handle(async () => {
    const guard = await requireCaller(request, ["admin"]);
    if (guard.response) return guard.response;
    return ok(await createRoomRange(guard.caller, await readJson(request)), 201);
  });
}
