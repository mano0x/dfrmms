import { handle, ok, readJson } from "@/lib/server/http";
import { requireCaller } from "@/lib/server/session";
import { listApplication } from "@/lib/server/applications";

type Context = { params: Promise<{ id: string }> };

/**
 * Put one application that waits on the waiting list (docs/applications.md).
 * Administrators only. Body: { text? }, a note the applicant reads with the
 * code. The application still waits and is decided later.
 */
export async function POST(request: Request, { params }: Context) {
  return handle(async () => {
    const guard = await requireCaller(request, ["admin"]);
    if (guard.response) return guard.response;
    return ok(await listApplication(guard.caller, (await params).id, await readJson(request), request));
  });
}
