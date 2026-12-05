import { handle, ok, readJson } from "@/lib/server/http";
import { requireCaller } from "@/lib/server/session";
import { setRent } from "@/lib/server/payments";

type Context = { params: Promise<{ id: string }> };

/**
 * Set the monthly rent of one room type (FR-PAY-07). Administrators only.
 * Body: { rentCents }, whole cents. `id` is the ID of the room type.
 * New charges use the rent; charges that exist keep their amount. The
 * change is written to the security event log.
 */
export async function PATCH(request: Request, { params }: Context) {
  return handle(async () => {
    const guard = await requireCaller(request, ["admin"]);
    if (guard.response) return guard.response;
    return ok(await setRent(guard.caller, (await params).id, await readJson(request), request));
  });
}
