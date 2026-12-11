import { handle, ok, readJson } from "@/lib/server/http";
import { requireCaller } from "@/lib/server/session";
import { decideCommunityRole } from "@/lib/server/community-roles";

type Context = { params: Promise<{ id: string }> };

/** Approve or refuse a request for a community role, or end a role. Administrators only. Body: { action: "approve" | "refuse" | "end", reason? }. */
export async function PATCH(request: Request, { params }: Context) {
  return handle(async () => {
    const guard = await requireCaller(request, ["admin"]);
    if (guard.response) return guard.response;
    return ok(await decideCommunityRole(guard.caller, (await params).id, await readJson(request), request));
  });
}
