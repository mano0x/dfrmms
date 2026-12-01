import { handle, ok, readJson } from "@/lib/server/http";
import { requireCaller } from "@/lib/server/session";
import { listMessages, sendMessage } from "@/lib/server/report-messages";

type Context = { params: Promise<{ id: string }> };

/**
 * The messages about one report, oldest first. Only the student who sent
 * the report, administrators and the warden of the report's dormitory: a
 * technician is refused here, before anything is read. A report the caller
 * may not see (for a warden: a report of another dormitory) is "not found".
 */
export async function GET(request: Request, { params }: Context) {
  return handle(async () => {
    const guard = await requireCaller(request, ["student", "admin", "warden"]);
    if (guard.response) return guard.response;
    return ok(await listMessages(guard.caller, (await params).id));
  });
}

/**
 * Add a message: { text }. Who writes comes from the session and never from
 * the body. Each person has an hourly limit (lib/report-messages.ts). A
 * message cannot be changed or removed: this route has no PATCH and no DELETE.
 */
export async function POST(request: Request, { params }: Context) {
  return handle(async () => {
    const guard = await requireCaller(request, ["student", "admin", "warden"]);
    if (guard.response) return guard.response;
    return ok({ message: await sendMessage(guard.caller, (await params).id, await readJson(request), request) }, 201);
  });
}
