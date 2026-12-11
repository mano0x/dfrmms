import { handle, ok, readJson } from "@/lib/server/http";
import { requireCaller } from "@/lib/server/session";
import { askCommunityRole, officeCommunityRoles } from "@/lib/server/community-roles";

/**
 * Community roles (docs/community-roles.md).
 *
 * GET: every request and role, the waiting ones first. Administrators only.
 */
export async function GET(request: Request) {
  return handle(async () => {
    const guard = await requireCaller(request, ["admin"]);
    if (guard.response) return guard.response;
    return ok(await officeCommunityRoles(guard.caller));
  });
}

/** POST: a student asks for a role. Body: { role }. */
export async function POST(request: Request) {
  return handle(async () => {
    const guard = await requireCaller(request, ["student"]);
    if (guard.response) return guard.response;
    return ok(await askCommunityRole(guard.caller, await readJson(request), request), 201);
  });
}
