import { handle, ok, readJson } from "@/lib/server/http";
import { requireCaller } from "@/lib/server/session";
import { incidentBoard, recordIncident } from "@/lib/server/incidents";

/**
 * Incidents (Group D, item 13; docs/incidents.md).
 *
 * GET: the incidents of the warden's own dormitory with their replies, and the rooms to choose from. Wardens only.
 */
export async function GET(request: Request) {
  return handle(async () => {
    const guard = await requireCaller(request, ["warden"]);
    if (guard.response) return guard.response;
    return ok(await incidentBoard(guard.caller));
  });
}

/** Record an incident. Wardens only. Body: { roomId, allocationIds, happenedOn, what, action }. The dormitory and the students come from the server's records. */
export async function POST(request: Request) {
  return handle(async () => {
    const guard = await requireCaller(request, ["warden"]);
    if (guard.response) return guard.response;
    return ok(await recordIncident(guard.caller, await readJson(request), request), 201);
  });
}
