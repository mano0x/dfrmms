import { handle, ok, readJson } from "@/lib/server/http";
import { requireCaller } from "@/lib/server/session";
import { answerCleaningRequest } from "@/lib/server/cleaning-requests";

type Context = { params: Promise<{ id: string }> };

/** Answer a complaint or a request for supplies once. Administrators only. Body: { status: "done" | "refused", answer }. */
export async function PATCH(request: Request, { params }: Context) {
  return handle(async () => {
    const guard = await requireCaller(request, ["admin"]);
    if (guard.response) return guard.response;
    return ok(await answerCleaningRequest(guard.caller, (await params).id, await readJson(request), request));
  });
}
