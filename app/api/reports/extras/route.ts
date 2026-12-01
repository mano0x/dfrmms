import { handle, ok } from "@/lib/server/http";
import { requireCaller } from "@/lib/server/session";
import { queueExtras } from "@/lib/server/queue-extras";

/**
 * For the administrator's reports queue (Phase 5, Step C): how many
 * unfinished jobs each technician has, how many reports were resolved this
 * week, and the average time to fix over the last days of the settings
 * file. Administrators only. Counted by the server over all reports.
 */
export async function GET(request: Request) {
  return handle(async () => {
    const guard = await requireCaller(request, ["admin"]);
    if (guard.response) return guard.response;
    return ok({ extras: await queueExtras(guard.caller) });
  });
}
