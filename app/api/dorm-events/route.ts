import { handle, ok, readJson } from "@/lib/server/http";
import { requireCaller } from "@/lib/server/session";
import { makeEvent, proposeEvent, staffEvents } from "@/lib/server/dorm-events";

/**
 * Events for students (Group G, item 28; docs/dorm-events.md).
 *
 * GET: the events of the warden's own dormitory, or of every dormitory for
 * an administrator. Wardens and administrators only.
 */
export async function GET(request: Request) {
  return handle(async () => {
    const guard = await requireCaller(request, ["warden", "admin"]);
    if (guard.response) return guard.response;
    return ok(await staffEvents(guard.caller));
  });
}

/**
 * POST: a student proposes an event in their own dormitory; a warden or an
 * administrator makes one that is published at once. Body: { title,
 * description, place, date, from, until, capacity } and, for an
 * administrator, dormitoryId. The dormitory of a student or a warden comes
 * from the server's records.
 */
export async function POST(request: Request) {
  return handle(async () => {
    const guard = await requireCaller(request, ["student", "warden", "admin"]);
    if (guard.response) return guard.response;
    const body = await readJson(request);
    return ok(guard.caller.role === "student" ? await proposeEvent(guard.caller, body, request) : await makeEvent(guard.caller, body, request), 201);
  });
}
