import { handle, ok } from "@/lib/server/http";
import { requireCaller } from "@/lib/server/session";
import { keyFees } from "@/lib/server/keys";

/** The key replacement fees: a student gets their own, an administrator gets all of them. */
export async function GET(request: Request) {
  return handle(async () => {
    const guard = await requireCaller(request, ["student", "admin"]);
    if (guard.response) return guard.response;
    return ok(await keyFees(guard.caller));
  });
}
