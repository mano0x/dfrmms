import { handle, ok, readJson } from "@/lib/server/http";
import { requireCaller } from "@/lib/server/session";
import { addArea, cleaningBoard } from "@/lib/server/cleaning";

/**
 * Cleaning of the shared areas (fast mode, section 7). Administrators only.
 *
 * GET: today's rounds with their numbers, the weekly schedule, and the
 * dormitories and cleaners the form chooses from.
 * POST: add an area. Body: { dormitoryId, kind, label?, days, plannedTime, cleanerId? }.
 */
export async function GET(request: Request) {
  return handle(async () => {
    const guard = await requireCaller(request, ["admin"]);
    if (guard.response) return guard.response;
    return ok(await cleaningBoard(guard.caller));
  });
}

export async function POST(request: Request) {
  return handle(async () => {
    const guard = await requireCaller(request, ["admin"]);
    if (guard.response) return guard.response;
    return ok(await addArea(guard.caller, await readJson(request), request), 201);
  });
}
