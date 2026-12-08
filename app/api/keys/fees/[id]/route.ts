import { handle, ok, readJson } from "@/lib/server/http";
import { requireCaller } from "@/lib/server/session";
import { markKeyFee } from "@/lib/server/keys";

type Context = { params: Promise<{ id: string }> };

/** Mark one key replacement fee as paid, or cancel it with a reason. Administrators only. Body: { action: "paid" } or { action: "cancel", reason }. Nothing is deleted. */
export async function PATCH(request: Request, { params }: Context) {
  return handle(async () => {
    const guard = await requireCaller(request, ["admin"]);
    if (guard.response) return guard.response;
    return ok(await markKeyFee(guard.caller, (await params).id, await readJson(request), request));
  });
}
