import { handle, ok, readJson } from "@/lib/server/http";
import { requireCaller } from "@/lib/server/session";
import { messageStudent } from "@/lib/server/students";

type Context = { params: Promise<{ id: string }> };

/**
 * "Message student" (the owner's prototype, "phase3-student-details"): a
 * short message from the dormitory office to one student. The student reads
 * it under Notifications; it is kept on the student's page as an internal
 * note. Administrators only. Body: { text }, 5 to 280 characters. It counts
 * towards the administrator's hourly limit for notes.
 */
export async function POST(request: Request, { params }: Context) {
  return handle(async () => {
    const guard = await requireCaller(request, ["admin"]);
    if (guard.response) return guard.response;
    return ok({ note: await messageStudent(guard.caller, (await params).id, await readJson(request)) }, 201);
  });
}
