import { handle, ok } from "@/lib/server/http";
import { requireCaller } from "@/lib/server/session";
import { listStaff } from "@/lib/server/staff";

/**
 * The Staff page of the administrator (fast mode, section 4): the wardens
 * and the technicians, each with what they cover, their open tasks, the
 * newest of them, and whether they are on leave. Administrators only.
 */
export async function GET(request: Request) {
  return handle(async () => {
    const guard = await requireCaller(request, ["admin"]);
    if (guard.response) return guard.response;
    return ok(await listStaff(guard.caller));
  });
}
