import { handle, ok, readJson } from "@/lib/server/http";
import { requireCaller } from "@/lib/server/session";
import { listConfirmations, requestConfirmation } from "@/lib/server/dorm-documents";

/**
 * Residence confirmations (Group G, item 34; docs/dorm-documents.md).
 *
 * GET: every request, the ones that wait first. Administrators only.
 */
export async function GET(request: Request) {
  return handle(async () => {
    const guard = await requireCaller(request, ["admin"]);
    if (guard.response) return guard.response;
    return ok(await listConfirmations(guard.caller));
  });
}

/** POST: a student asks for a residence confirmation. Body: { purpose? }. Where they live comes from the server's records. */
export async function POST(request: Request) {
  return handle(async () => {
    const guard = await requireCaller(request, ["student"]);
    if (guard.response) return guard.response;
    return ok(await requestConfirmation(guard.caller, await readJson(request), request), 201);
  });
}
