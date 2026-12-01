import { handle, ok } from "@/lib/server/http";
import { requireCaller } from "@/lib/server/session";
import { joinReport, joinedCountFor } from "@/lib/server/me-too";

type Context = { params: Promise<{ id: string }> };

/** How many students joined this report with "Me too". For an administrator or a technician who may see the report. A number, never names. */
export async function GET(request: Request, { params }: Context) {
  return handle(async () => {
    const guard = await requireCaller(request, ["admin", "technician"]);
    if (guard.response) return guard.response;
    return ok({ joinedCount: await joinedCountFor(guard.caller, (await params).id) });
  });
}

/**
 * "Me too": the caller joins this report. Students only. The request has no
 * body that matters: who joins comes from the session and where they live
 * from the server's records. Each student has an hourly limit. There is no
 * route that removes a join.
 */
export async function POST(request: Request, { params }: Context) {
  return handle(async () => {
    const guard = await requireCaller(request, ["student"]);
    if (guard.response) return guard.response;
    return ok(await joinReport(guard.caller, (await params).id, request), 201);
  });
}
