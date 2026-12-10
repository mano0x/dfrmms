import { handle, ok } from "@/lib/server/http";
import { requireCaller } from "@/lib/server/session";
import { myCleaning } from "@/lib/server/cleaning-requests";

/** For a student: the cleaning schedule of their own dormitory and their complaints. For a cleaner: where they clean and their requests for supplies. */
export async function GET(request: Request) {
  return handle(async () => {
    const guard = await requireCaller(request, ["student", "cleaner"]);
    if (guard.response) return guard.response;
    return ok(await myCleaning(guard.caller));
  });
}
