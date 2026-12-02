import { HttpError, handle, ok, readJson } from "@/lib/server/http";
import { requireCaller } from "@/lib/server/session";
import { changeArea, removeArea } from "@/lib/server/cleaning";

type Context = { params: Promise<{ id: string }> };

/**
 * Change one cleaning area. Administrators only. The body names one action:
 *   { action: "schedule", label?, days, plannedTime, cleanerId? }   its name, days, time and cleaner
 *   { action: "remove", reason }                                    take it off the schedule; the row is kept
 * An area is never deleted, and its dormitory and kind are never changed.
 */
export async function PATCH(request: Request, { params }: Context) {
  return handle(async () => {
    const guard = await requireCaller(request, ["admin"]);
    if (guard.response) return guard.response;
    const body = (await readJson(request)) as Record<string, unknown> | null;
    if (!body || typeof body !== "object") throw new HttpError(400, "Invalid request.");
    const { id } = await params;
    if (body.action === "schedule") return ok(await changeArea(guard.caller, id, body, request));
    if (body.action === "remove") return ok(await removeArea(guard.caller, id, body, request));
    throw new HttpError(400, "Unknown action.");
  });
}
