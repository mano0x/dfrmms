import { handle, ok } from "@/lib/server/http";
import { requireCaller } from "@/lib/server/session";
import { statisticsFor, statisticsQuery } from "@/lib/server/statistics";

/**
 * The numbers of the administrator's Statistics page (fast mode, section
 * 6): counts for a period, by category, by dormitory, per technician, and
 * the repeat faults. Administrators only. Query: `period` ("this-month",
 * "last-month", "last-90-days", "all" or "custom"; this month when it is
 * left out), `from` and `to` (the two days of a "custom" period) and
 * `dormitoryId` (the numbers of one dormitory), the last three since
 * Group E of the order of 2026-12-07.
 *
 * Counted from the fault reports each time; nothing is stored. The answer
 * names no student.
 */
export async function GET(request: Request) {
  return handle(async () => {
    const guard = await requireCaller(request, ["admin"]);
    if (guard.response) return guard.response;
    return ok(await statisticsFor(guard.caller, statisticsQuery(request, ["period", "from", "to", "dormitoryId"])));
  });
}
