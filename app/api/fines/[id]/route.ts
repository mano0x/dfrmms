import { handle, ok, readJson } from "@/lib/server/http";
import { requireCaller } from "@/lib/server/session";
import { actOnFine } from "@/lib/server/fines";

type Context = { params: Promise<{ id: string }> };

/**
 * Do one thing with one fine. A student "appeal"s once against their own
 * fine. An administrator decides an appeal ("keep", "lower",
 * "cancel-appeal"), marks the fine "paid" or "unpaid", or "cancel"s it.
 * A fine of somebody else is "not found" for a student. Nothing is deleted.
 */
export async function PATCH(request: Request, { params }: Context) {
  return handle(async () => {
    const guard = await requireCaller(request, ["student", "admin"]);
    if (guard.response) return guard.response;
    return ok(await actOnFine(guard.caller, (await params).id, await readJson(request), request));
  });
}
