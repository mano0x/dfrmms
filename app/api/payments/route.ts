import { handle, ok, readJson } from "@/lib/server/http";
import { requireCaller } from "@/lib/server/session";
import { createCharges, paymentsBoard } from "@/lib/server/payments";

/**
 * Payments (fast mode, section 8): the rent charges of a month.
 * Administrators only. Tracking only: no money moves through this system.
 *
 * GET: the charges of one month with their sums. Query: `month`
 * ("2026-12"); the present month when it is left out.
 * POST: create the charges of a month, one for each student who has a room
 * in it and has none yet. Body: { month }.
 */
export async function GET(request: Request) {
  return handle(async () => {
    const guard = await requireCaller(request, ["admin"]);
    if (guard.response) return guard.response;
    return ok(await paymentsBoard(guard.caller, { month: new URL(request.url).searchParams.get("month") }));
  });
}

export async function POST(request: Request) {
  return handle(async () => {
    const guard = await requireCaller(request, ["admin"]);
    if (guard.response) return guard.response;
    return ok(await createCharges(guard.caller, await readJson(request), request), 201);
  });
}
