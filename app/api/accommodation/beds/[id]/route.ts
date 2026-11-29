import { handle, ok, readJson } from "@/lib/server/http";
import { requireCaller } from "@/lib/server/session";
import { setBedBlocked } from "@/lib/server/accommodation";

type Context = { params: Promise<{ id: string }> };

/**
 * Block one bed with a reason, or unblock it. Administrators only.
 * Body: { blocked: true, reason: "..." } | { blocked: false }
 */
export async function PATCH(request: Request, { params }: Context) {
  return handle(async () => {
    const guard = await requireCaller(request, ["admin"]);
    if (guard.response) return guard.response;
    return ok({ bed: await setBedBlocked(guard.caller, (await params).id, await readJson(request)) });
  });
}
