import { handle, ok, readJson } from "@/lib/server/http";
import { requireCaller } from "@/lib/server/session";
import { addNote } from "@/lib/server/students";

type Context = { params: Promise<{ id: string }> };

/** Add a staff note about a student. Administrators only. Notes are added, never changed or removed. */
export async function POST(request: Request, { params }: Context) {
  return handle(async () => {
    const guard = await requireCaller(request, ["admin"]);
    if (guard.response) return guard.response;
    return ok({ note: await addNote(guard.caller, (await params).id, await readJson(request)) }, 201);
  });
}
