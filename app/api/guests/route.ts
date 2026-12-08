import { handle, ok, readJson } from "@/lib/server/http";
import { requireCaller } from "@/lib/server/session";
import { guestBoard, registerGuest } from "@/lib/server/guests";

/**
 * Guests (Group D, item 11; docs/guests.md).
 *
 * GET: the board of the warden's own dormitory. Wardens only.
 */
export async function GET(request: Request) {
  return handle(async () => {
    const guard = await requireCaller(request, ["warden"]);
    if (guard.response) return guard.response;
    return ok(await guestBoard(guard.caller));
  });
}

/** Register a guest. Students only. Body: { guestName, date, from, until, overnight }. Who the host is and where they live come from the server's records. */
export async function POST(request: Request) {
  return handle(async () => {
    const guard = await requireCaller(request, ["student"]);
    if (guard.response) return guard.response;
    return ok(await registerGuest(guard.caller, await readJson(request), request), 201);
  });
}
