import { handle, ok } from "@/lib/server/http";
import { requireCaller } from "@/lib/server/session";
import { listJoinedReports, listSharedReports } from "@/lib/server/me-too";

/**
 * Reports about shared areas, in the short form a student of the dormitory
 * may see (lib/me-too.ts): never who reported, never a description.
 *   ?area=kitchen   the unfinished reports of that area in the caller's own dormitory
 *   ?joined=1       the reports the caller joined with "Me too"
 * Students only. The dormitory comes from the caller's stay in the server's
 * records; no dormitory can be named in the request.
 */
export async function GET(request: Request) {
  return handle(async () => {
    const guard = await requireCaller(request, ["student"]);
    if (guard.response) return guard.response;
    const params = new URL(request.url).searchParams;
    if (params.get("joined") === "1") return ok({ reports: await listJoinedReports(guard.caller) });
    return ok({ reports: await listSharedReports(guard.caller, params.get("area")) });
  });
}
