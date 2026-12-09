import { handle, ok } from "@/lib/server/http";
import { requireCaller } from "@/lib/server/session";
import { statisticsQuery, statisticsReports } from "@/lib/server/statistics";

/**
 * The reports behind one number of the Statistics page (Group E of the
 * order of 2026-12-07, item 18). Administrators only. Query: the same as
 * for the numbers (`period`, `from`, `to`, `dormitoryId`), and `pick` (which
 * number) with `key` (the category, or the line of a dormitory).
 *
 * It only reads. The list holds the title, the category, the place and the
 * state of each report, the newest first: no student, no account, no ID.
 */
export async function GET(request: Request) {
  return handle(async () => {
    const guard = await requireCaller(request, ["admin"]);
    if (guard.response) return guard.response;
    return ok(await statisticsReports(guard.caller, statisticsQuery(request, ["period", "from", "to", "dormitoryId", "pick", "key"])));
  });
}
