import { HttpError, handle, ok, readJson } from "@/lib/server/http";
import { requireCaller } from "@/lib/server/session";
import { removeNotice } from "@/lib/server/office-notices";

type Context = { params: Promise<{ id: string }> };

/**
 * Change one notice of the dormitory office. The body names one action:
 *   { action: "remove", reason }   hide it from students; it stays in the database with the reason
 * Administrators only. A notice is never changed in any other way and never deleted.
 */
export async function PATCH(request: Request, { params }: Context) {
  return handle(async () => {
    const guard = await requireCaller(request, ["admin"]);
    if (guard.response) return guard.response;
    const body = (await readJson(request)) as Record<string, unknown> | null;
    if (!body || typeof body !== "object") throw new HttpError(400, "Invalid request.");
    if (body.action !== "remove") throw new HttpError(400, "Unknown action.");
    return ok(await removeNotice(guard.caller, (await params).id, body));
  });
}
