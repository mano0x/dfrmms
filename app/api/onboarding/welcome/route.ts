import { handle, ok } from "@/lib/server/http";
import { requireCaller } from "@/lib/server/session";
import { finishWelcome } from "@/lib/server/onboarding";

/** "Skip" or "Done" on the welcome cards: they are not shown again at sign-in. Students only, for their own account. */
export async function POST(request: Request) {
  return handle(async () => {
    const guard = await requireCaller(request, ["student"]);
    if (guard.response) return guard.response;
    return ok(await finishWelcome(guard.caller));
  });
}
