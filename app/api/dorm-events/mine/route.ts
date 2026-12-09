import { handle, ok } from "@/lib/server/http";
import { requireCaller } from "@/lib/server/session";
import { studentEvents } from "@/lib/server/dorm-events";

/** The published events of the student's own dormitory and the student's own proposals. Students only. */
export async function GET(request: Request) {
  return handle(async () => {
    const guard = await requireCaller(request, ["student"]);
    if (guard.response) return guard.response;
    return ok(await studentEvents(guard.caller));
  });
}
