import { handle, ok, readJson } from "@/lib/server/http";
import { requireCaller } from "@/lib/server/session";
import { adminDocument, publishDocument } from "@/lib/server/dorm-documents";

/**
 * Dormitory texts with versions (Group G, items 29, 33 and 34;
 * docs/dorm-documents.md). Administrators only.
 *
 * GET ?dormitoryId=&kind=: the newest version of one text of one
 * dormitory, its versions and, for the rules and the agreement, how many
 * students have accepted it.
 */
export async function GET(request: Request) {
  return handle(async () => {
    const guard = await requireCaller(request, ["admin"]);
    if (guard.response) return guard.response;
    const query = new URL(request.url).searchParams;
    return ok(await adminDocument(guard.caller, query.get("dormitoryId") ?? "", query.get("kind") ?? ""));
  });
}

/** POST: publish a new version. Body: { dormitoryId, kind, title, body, changeNote? }. */
export async function POST(request: Request) {
  return handle(async () => {
    const guard = await requireCaller(request, ["admin"]);
    if (guard.response) return guard.response;
    return ok(await publishDocument(guard.caller, await readJson(request), request), 201);
  });
}
