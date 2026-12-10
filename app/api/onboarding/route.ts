import { handle, ok } from "@/lib/server/http";
import { requireCaller } from "@/lib/server/session";
import { myOnboarding } from "@/lib/server/onboarding";

/** The student's welcome cards and first-week checklist (Group G, item 33; docs/onboarding.md). Students only. */
export async function GET(request: Request) {
  return handle(async () => {
    const guard = await requireCaller(request, ["student"]);
    if (guard.response) return guard.response;
    return ok(await myOnboarding(guard.caller));
  });
}
