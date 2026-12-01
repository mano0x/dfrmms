import { handle, readJson } from "@/lib/server/http";
import { requireCaller } from "@/lib/server/session";
import { exportReports } from "@/lib/server/queue-extras";

/**
 * "Export list" of the administrator's reports queue (Phase 5, Step C): the
 * reports the filters show, as a CSV file that is safe to open in a
 * spreadsheet program (lib/queue-extras.ts). Administrators only.
 * Body: the filters of the list as they are set, and `lang` ("en" or "lt").
 *
 * It is a POST although it only reads: every export is written to the
 * security event log, so the request must pass the same-origin check like
 * every change. One administrator has an hourly limit. The file holds no
 * name, telephone number or e-mail address of a student.
 */
export async function POST(request: Request) {
  return handle(async () => {
    const guard = await requireCaller(request, ["admin"]);
    if (guard.response) return guard.response;
    const file = await exportReports(guard.caller, await readJson(request), request);
    return new Response(file.csv, {
      status: 200,
      headers: {
        "Content-Type": "text/csv; charset=utf-8",
        "Content-Disposition": `attachment; filename="${file.fileName}"`,
        "Cache-Control": "no-store",
        "X-Content-Type-Options": "nosniff",
        "X-Exported-Rows": String(file.count),
        "X-Export-Cut": file.cut ? "1" : "0",
      },
    });
  });
}
