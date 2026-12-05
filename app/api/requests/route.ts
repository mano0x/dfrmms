import { handle, ok, readJson } from "@/lib/server/http";
import { requireCaller } from "@/lib/server/session";
import { requestsBoard, sendRequest } from "@/lib/server/requests";

/**
 * Requests to the office (2026-12-06, docs/requests.md).
 *
 * GET: the office's list, what waits for an answer first. Administrators only.
 */
export async function GET(request: Request) {
  return handle(async () => {
    const guard = await requireCaller(request, ["admin"]);
    if (guard.response) return guard.response;
    return ok(await requestsBoard(guard.caller));
  });
}

/** Send a request. Students only. Body: { topic, subject, body }. Who sends it and where they live come from the server's records. */
export async function POST(request: Request) {
  return handle(async () => {
    const guard = await requireCaller(request, ["student"]);
    if (guard.response) return guard.response;
    return ok(await sendRequest(guard.caller, await readJson(request), request), 201);
  });
}
