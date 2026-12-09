import { handle, ok } from "@/lib/server/http";
import { requireCaller } from "@/lib/server/session";
import { duplicateInfo } from "@/lib/server/reports";

type Context = { params: Promise<{ id: string }> };

/**
 * What the reports queue shows about duplicates of one report (Group E of
 * the order of 2026-12-07, item 14): the reports it could be merged into,
 * how many reports were merged into it, and, for a merged report, the one
 * that was kept. Administrators only. The lines name no student. Merging
 * itself is the action "merge" of PATCH /api/reports/[id].
 */
export async function GET(request: Request, { params }: Context) {
  return handle(async () => {
    const guard = await requireCaller(request, ["admin"]);
    if (guard.response) return guard.response;
    return ok(await duplicateInfo(guard.caller, (await params).id));
  });
}
