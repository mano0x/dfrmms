import { handle, ok, readJson } from "@/lib/server/http";
import { requireCaller } from "@/lib/server/session";
import { revealContact } from "@/lib/server/students";

type Context = { params: Promise<{ id: string }> };

/**
 * Show a student's telephone and emergency contact to an administrator who
 * gives a reason. The look is recorded, and the student can see it.
 * Body: { reason: "..." }
 */
export async function POST(request: Request, { params }: Context) {
  return handle(async () => {
    const guard = await requireCaller(request, ["admin"]);
    if (guard.response) return guard.response;
    return ok({ contact: await revealContact(guard.caller, (await params).id, await readJson(request), request) });
  });
}
