import { handle, ok } from "@/lib/server/http";
import { requireCaller } from "@/lib/server/session";
import { studentDocuments } from "@/lib/server/dorm-documents";

/** The newest rules and agreement of the student's own dormitory, whether they accepted them, and their residence confirmations. Students only. */
export async function GET(request: Request) {
  return handle(async () => {
    const guard = await requireCaller(request, ["student"]);
    if (guard.response) return guard.response;
    return ok(await studentDocuments(guard.caller));
  });
}
