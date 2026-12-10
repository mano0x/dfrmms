import { handle, ok, readJson } from "@/lib/server/http";
import { requireCaller } from "@/lib/server/session";
import { answerConfirmation } from "@/lib/server/dorm-documents";

type Context = { params: Promise<{ id: string }> };

/** Issue a residence confirmation (signer's name and position) or refuse it with a reason, once. Administrators only. Body: { action, ... }. */
export async function PATCH(request: Request, { params }: Context) {
  return handle(async () => {
    const guard = await requireCaller(request, ["admin"]);
    if (guard.response) return guard.response;
    return ok(await answerConfirmation(guard.caller, (await params).id, await readJson(request), request));
  });
}
