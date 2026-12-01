import { HttpError, handle, ok, readJson } from "@/lib/server/http";
import { requireCaller } from "@/lib/server/session";
import { setLeave } from "@/lib/server/staff";

type Context = { params: Promise<{ id: string }> };

/**
 * Change one staff member (fast mode, section 4). The body names one action:
 *   { action: "leave", onLeave: true | false }   mark as on leave, or as available again
 * Administrators only. The person is told and the change is written to the
 * security event log. Somebody who is not a warden or a technician is "not
 * found".
 */
export async function PATCH(request: Request, { params }: Context) {
  return handle(async () => {
    const guard = await requireCaller(request, ["admin"]);
    if (guard.response) return guard.response;
    const body = (await readJson(request)) as Record<string, unknown> | null;
    if (!body || typeof body !== "object") throw new HttpError(400, "Invalid request.");
    if (body.action !== "leave") throw new HttpError(400, "Unknown action.");
    return ok(await setLeave(guard.caller, (await params).id, body, request));
  });
}
