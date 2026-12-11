import { handle, ok, readJson } from "@/lib/server/http";
import { requireCaller } from "@/lib/server/session";
import { acceptAndAddStudent } from "@/lib/server/applications";

type Context = { params: Promise<{ id: string }> };

/**
 * "Accept and add the student" (docs/applications.md): accept one
 * application that waits and make the student's account from it, with an
 * invitation e-mail. Administrators only. Body: { studentNumber, text? }.
 * The name and the e-mail address come from the stored application.
 */
export async function POST(request: Request, { params }: Context) {
  return handle(async () => {
    const guard = await requireCaller(request, ["admin"]);
    if (guard.response) return guard.response;
    return ok(await acceptAndAddStudent(guard.caller, (await params).id, await readJson(request), request), 201);
  });
}
