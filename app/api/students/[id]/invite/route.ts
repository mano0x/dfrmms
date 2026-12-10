import { handle, ok } from "@/lib/server/http";
import { requireCaller } from "@/lib/server/session";
import { inviteStudent } from "@/lib/server/students";

type Context = { params: Promise<{ id: string }> };

/** Send the invitation e-mail to one student again (Group G, item 30; FR-UX-16). Administrators only. */
export async function POST(request: Request, { params }: Context) {
  return handle(async () => {
    const guard = await requireCaller(request, ["admin"]);
    if (guard.response) return guard.response;
    return ok(await inviteStudent(guard.caller, (await params).id, request));
  });
}
