import { handle, ok, readJson } from "@/lib/server/http";
import { requireCaller } from "@/lib/server/session";
import { tickItem } from "@/lib/server/onboarding";

/** Tick an item of the first-week checklist, or take the tick back. Students only. Body: { itemKey, done }. */
export async function POST(request: Request) {
  return handle(async () => {
    const guard = await requireCaller(request, ["student"]);
    if (guard.response) return guard.response;
    return ok(await tickItem(guard.caller, await readJson(request)));
  });
}
