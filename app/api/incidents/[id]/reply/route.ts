import { handle, ok, readJson } from "@/lib/server/http";
import { requireCaller } from "@/lib/server/session";
import { replyToIncident } from "@/lib/server/incidents";

type Context = { params: Promise<{ id: string }> };

/** Reply to an incident. Only a student the incident names; for anybody else it is "not found". Body: { text }. */
export async function POST(request: Request, { params }: Context) {
  return handle(async () => {
    const guard = await requireCaller(request, ["student"]);
    if (guard.response) return guard.response;
    return ok(await replyToIncident(guard.caller, (await params).id, await readJson(request), request), 201);
  });
}
