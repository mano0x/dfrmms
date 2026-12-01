import { handle, readJson } from "@/lib/server/http";
import { requireCaller } from "@/lib/server/session";
import { exportStatistics } from "@/lib/server/statistics";

/**
 * "Export report" of the Statistics page (fast mode, section 6): the
 * numbers of the chosen period as a CSV file that is safe to open in a
 * spreadsheet program (lib/statistics.ts). Administrators only.
 * Body: `period` and `lang` ("en" or "lt"), both optional.
 *
 * It is a POST although it only reads: every export is written to the
 * security event log, so the request must pass the same-origin check like
 * every change. One administrator has an hourly limit. The file names no
 * student.
 */
export async function POST(request: Request) {
  return handle(async () => {
    const guard = await requireCaller(request, ["admin"]);
    if (guard.response) return guard.response;
    const file = await exportStatistics(guard.caller, await readJson(request), request);
    return new Response(file.csv, {
      status: 200,
      headers: {
        "Content-Type": "text/csv; charset=utf-8",
        "Content-Disposition": `attachment; filename="${file.fileName}"`,
        "Cache-Control": "no-store",
        "X-Content-Type-Options": "nosniff",
      },
    });
  });
}
