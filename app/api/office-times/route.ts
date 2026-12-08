import { handle, ok } from "@/lib/server/http";
import { requireCaller } from "@/lib/server/session";
import { listOfficeTimes } from "@/lib/server/office-times";

/**
 * Office times (Group C of the order of 2026-12-07, item 7): on which days
 * and at what times somebody is in the office of a dormitory.
 *
 * GET: an administrator gets every dormitory in use, with who set the
 * times; a student gets the dormitory they live in (or, without a room,
 * every dormitory in use), without that name. Which of the two is decided
 * by the caller's role and room on the server, never by the request.
 */
export async function GET(request: Request) {
  return handle(async () => {
    const guard = await requireCaller(request, ["admin", "student"]);
    if (guard.response) return guard.response;
    return ok(await listOfficeTimes(guard.caller));
  });
}
