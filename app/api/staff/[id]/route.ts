import { HttpError, handle, ok, readJson } from "@/lib/server/http";
import { requireCaller } from "@/lib/server/session";
import { editStaff, reassignWork, setLeave, setStaffClosed } from "@/lib/server/staff";

type Context = { params: Promise<{ id: string }> };

/**
 * Change one staff member. The body names one action:
 *   { action: "leave", onLeave: true | false }            mark as on leave, or as available again
 *   { action: "edit", name, dormitoryId?, trades? }       the name; a warden's dormitory; a technician's trades
 *   { action: "close", closed: true | false, reason? }    close the account with a reason, or open it again
 *   { action: "reassign", toId }                          all open work to another person of the same role
 * Administrators only. Each change is written to the security event log.
 * Who the person is and which role they hold are read on the server;
 * somebody who is not staff is "not found". The last three actions were
 * added in Group E of the order of 2026-12-07 (items 17 and 19).
 */
export async function PATCH(request: Request, { params }: Context) {
  return handle(async () => {
    const guard = await requireCaller(request, ["admin"]);
    if (guard.response) return guard.response;
    const body = (await readJson(request)) as Record<string, unknown> | null;
    if (!body || typeof body !== "object") throw new HttpError(400, "Invalid request.");
    const { id } = await params;
    const { action, ...rest } = body;
    if (action === "leave") return ok(await setLeave(guard.caller, id, body, request));
    if (action === "edit") return ok(await editStaff(guard.caller, id, rest, request));
    if (action === "close") return ok(await setStaffClosed(guard.caller, id, rest, request));
    if (action === "reassign") return ok(await reassignWork(guard.caller, id, rest, request));
    throw new HttpError(400, "Unknown action.");
  });
}
