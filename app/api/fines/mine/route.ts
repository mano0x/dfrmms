import { handle, ok } from "@/lib/server/http";
import { requireCaller } from "@/lib/server/session";
import { myFines } from "@/lib/server/fines";

/** The student's own fines. Students only. */
export async function GET(request: Request) {
  return handle(async () => {
    const guard = await requireCaller(request, ["student"]);
    if (guard.response) return guard.response;
    return ok(await myFines(guard.caller));
  });
}
