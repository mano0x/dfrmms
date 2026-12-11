import { handle, ok } from "@/lib/server/http";
import { requireCaller } from "@/lib/server/session";
import { myCommunityRoles } from "@/lib/server/community-roles";

/** The student's own requests for a community role and the roles they hold. Students only. */
export async function GET(request: Request) {
  return handle(async () => {
    const guard = await requireCaller(request, ["student"]);
    if (guard.response) return guard.response;
    return ok(await myCommunityRoles(guard.caller));
  });
}
