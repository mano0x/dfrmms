import { handle, ok, readJson } from "@/lib/server/http";
import { requireCaller } from "@/lib/server/session";
import { setDutyPhone } from "@/lib/server/emergency";

type Context = { params: Promise<{ id: string }> };

/**
 * Set the duty telephone number of one dormitory, or take it off the public
 * page with an empty one. Administrators only. Body: { phone }.
 * The number and the entry in the security event log are written together.
 */
export async function PATCH(request: Request, { params }: Context) {
  return handle(async () => {
    const guard = await requireCaller(request, ["admin"]);
    if (guard.response) return guard.response;
    return ok(await setDutyPhone(guard.caller, (await params).id, await readJson(request), request));
  });
}
