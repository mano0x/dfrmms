import { handle, ok, readJson } from "@/lib/server/http";
import { requireCaller } from "@/lib/server/session";
import { acceptDocument } from "@/lib/server/dorm-documents";

/** Confirm the newest rules as read, or accept the newest agreement with the typed full name. Students only. Body: { documentId, typedName? }. */
export async function POST(request: Request) {
  return handle(async () => {
    const guard = await requireCaller(request, ["student"]);
    if (guard.response) return guard.response;
    return ok(await acceptDocument(guard.caller, await readJson(request), request), 201);
  });
}
