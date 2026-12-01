import { handle, ok, readJson } from "@/lib/server/http";
import { requireCaller } from "@/lib/server/session";
import { forDisplay, reviewReport } from "@/lib/server/reports";

type Context = { params: Promise<{ id: string }> };

/**
 * The warden's decision about a new report of their own dormitory (Phase
 * 5, lib/review.ts):
 *   { decision: "checked" }               it is a real fault
 *   { decision: "not-a-fault", reason }   it is rejected, with a reason the student reads
 * Wardens only. Which dormitory the warden runs comes from the warden's own
 * record on the server; a report of another dormitory is "not found". A
 * warden assigns nobody and changes no status, urgency or note: the address
 * for those changes does not let a warden in.
 */
export async function POST(request: Request, { params }: Context) {
  return handle(async () => {
    const guard = await requireCaller(request, ["warden"]);
    if (guard.response) return guard.response;
    const { caller } = guard;
    return ok({ report: await forDisplay(caller, await reviewReport(caller, (await params).id, await readJson(request))) });
  });
}
