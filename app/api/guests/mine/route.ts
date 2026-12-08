import { handle, ok } from "@/lib/server/http";
import { requireCaller } from "@/lib/server/session";
import { myGuests } from "@/lib/server/guests";

/** The student's own guests, and the overnight guests of roommates they are asked about. Students only. */
export async function GET(request: Request) {
  return handle(async () => {
    const guard = await requireCaller(request, ["student"]);
    if (guard.response) return guard.response;
    return ok(await myGuests(guard.caller));
  });
}
