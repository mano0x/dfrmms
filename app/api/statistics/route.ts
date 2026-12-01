import { handle, ok } from "@/lib/server/http";
import { requireCaller } from "@/lib/server/session";
import { statisticsFor } from "@/lib/server/statistics";

/**
 * The numbers of the administrator's Statistics page (fast mode, section
 * 6): counts for a period, by category, by dormitory, per technician, and
 * the repeat faults. Administrators only. Query: `period` ("this-month",
 * "last-month", "last-90-days" or "all"; this month when it is left out).
 *
 * Counted from the fault reports each time; nothing is stored. The answer
 * names no student.
 */
export async function GET(request: Request) {
  return handle(async () => {
    const guard = await requireCaller(request, ["admin"]);
    if (guard.response) return guard.response;
    const period = new URL(request.url).searchParams.get("period");
    return ok(await statisticsFor(guard.caller, period ? { period } : {}));
  });
}
