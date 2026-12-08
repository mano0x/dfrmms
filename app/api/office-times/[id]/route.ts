import { handle, ok, readJson } from "@/lib/server/http";
import { requireCaller } from "@/lib/server/session";
import { setOfficeTimes } from "@/lib/server/office-times";

type Context = { params: Promise<{ id: string }> };

/**
 * Save the office times of one dormitory. Administrators only.
 * Body: { days: seven of null (closed) or { from, to }, note? }.
 * The times and the entry in the security event log are written together.
 */
export async function PATCH(request: Request, { params }: Context) {
  return handle(async () => {
    const guard = await requireCaller(request, ["admin"]);
    if (guard.response) return guard.response;
    return ok(await setOfficeTimes(guard.caller, (await params).id, await readJson(request), request));
  });
}
