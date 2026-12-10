import { handle, ok, readJson } from "@/lib/server/http";
import { requireCaller } from "@/lib/server/session";
import { giveFine, officeFines } from "@/lib/server/fines";

/**
 * Fines (Group G, item 35; docs/fines.md). Administrators only.
 *
 * GET: every fine, the ones with an appeal that waits first, and the
 * students who live in a dormitory today, for the form.
 */
export async function GET(request: Request) {
  return handle(async () => {
    const guard = await requireCaller(request, ["admin"]);
    if (guard.response) return guard.response;
    return ok(await officeFines(guard.caller));
  });
}

/** POST: give a fine. Body: { studentId, amountCents, rule, reason, incidentId? }. */
export async function POST(request: Request) {
  return handle(async () => {
    const guard = await requireCaller(request, ["admin"]);
    if (guard.response) return guard.response;
    return ok(await giveFine(guard.caller, await readJson(request), request), 201);
  });
}
