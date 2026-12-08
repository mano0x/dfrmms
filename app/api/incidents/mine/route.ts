import { handle, ok } from "@/lib/server/http";
import { requireCaller } from "@/lib/server/session";
import { myIncidents } from "@/lib/server/incidents";

/** The incidents that name the student, with the student's own replies. Students only. */
export async function GET(request: Request) {
  return handle(async () => {
    const guard = await requireCaller(request, ["student"]);
    if (guard.response) return guard.response;
    return ok(await myIncidents(guard.caller));
  });
}
