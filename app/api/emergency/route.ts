import { handle, ok } from "@/lib/server/http";
import { requireCaller } from "@/lib/server/session";
import { listDutyPhones } from "@/lib/server/emergency";

/**
 * The duty telephone numbers of the dormitories, for the administrator who
 * sets them (Group E of the order of 2026-12-07, item 21). Administrators
 * only: every dormitory in use, its number if it has one, and who set it.
 *
 * The public page "Emergency help" does not call this address. It is read
 * on the server by the page itself (app/emergency/page.tsx).
 */
export async function GET(request: Request) {
  return handle(async () => {
    const guard = await requireCaller(request, ["admin"]);
    if (guard.response) return guard.response;
    return ok(await listDutyPhones(guard.caller));
  });
}
