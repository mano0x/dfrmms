import { HttpError, handle, ok, readJson } from "@/lib/server/http";
import { requireCaller } from "@/lib/server/session";
import { editNotice, removeNotice } from "@/lib/server/office-notices";

type Context = { params: Promise<{ id: string }> };

/**
 * Change one notice of the dormitory office. The body names one action:
 *   { action: "remove", reason }   hide it from students; it stays in the database with the reason
 *   { action: "edit", title, message, type, dormitoryId?, startsAt?, endsAt?, draft?, notify? }
 *                                  edit it, publish a draft, or send it once as a notification
 * Administrators only. A notice is never deleted. The second action was
 * added in Group E of the order of 2026-12-07 (item 16).
 */
export async function PATCH(request: Request, { params }: Context) {
  return handle(async () => {
    const guard = await requireCaller(request, ["admin"]);
    if (guard.response) return guard.response;
    const body = (await readJson(request)) as Record<string, unknown> | null;
    if (!body || typeof body !== "object") throw new HttpError(400, "Invalid request.");
    const { id } = await params;
    if (body.action === "remove") return ok(await removeNotice(guard.caller, id, body));
    if (body.action === "edit") return ok(await editNotice(guard.caller, id, body, request));
    throw new HttpError(400, "Unknown action.");
  });
}
