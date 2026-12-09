import { handle, ok, readJson } from "@/lib/server/http";
import { requireCaller } from "@/lib/server/session";
import { bannersForStudent, listNotices, publishNotice } from "@/lib/server/office-notices";

/**
 * Notices of the dormitory office (fast mode, section 5).
 *
 * GET: an administrator gets the list of notices with their state; a
 * student gets the banners that are for them now (active, and for all
 * dormitories or the one they live in). Which of the two is decided by the
 * caller's role on the server, never by the request.
 */
export async function GET(request: Request) {
  return handle(async () => {
    const guard = await requireCaller(request, ["admin", "student"]);
    if (guard.response) return guard.response;
    return ok(guard.caller.role === "admin" ? await listNotices(guard.caller) : await bannersForStudent(guard.caller));
  });
}

/** Publish a notice, or save it as a draft. Administrators only. Body: { title, message, type, dormitoryId?, startsAt?, endsAt?, draft?, notify? }. */
export async function POST(request: Request) {
  return handle(async () => {
    const guard = await requireCaller(request, ["admin"]);
    if (guard.response) return guard.response;
    return ok(await publishNotice(guard.caller, await readJson(request), request), 201);
  });
}
