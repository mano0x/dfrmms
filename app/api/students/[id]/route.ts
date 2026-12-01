import { HttpError, handle, ok, readJson } from "@/lib/server/http";
import { requireCaller } from "@/lib/server/session";
import { moveResident } from "@/lib/server/accommodation";
import { getStudent, setStartingPassword, setSuspended, updateStudent } from "@/lib/server/students";

type Context = { params: Promise<{ id: string }> };

/** One student, as an administrator sees them. The telephone and the emergency contact are not included. */
export async function GET(request: Request, { params }: Context) {
  return handle(async () => {
    const guard = await requireCaller(request, ["admin"]);
    if (guard.response) return guard.response;
    return ok(await getStudent(guard.caller, (await params).id));
  });
}

/**
 * Change something about a student. Administrators only. The body names one action:
 *   { action: "edit", name: "...", studentNumber: "..." | null, university: "..." | null }   only these three fields are read
 *   { action: "suspend", suspended: true, reason: "..." } | { action: "suspend", suspended: false }
 *   { action: "password", password: "..." }   a new starting password, to be replaced at the next sign-in
 *   { action: "move", roomId: "...", bedId: "..." | null }
 */
export async function PATCH(request: Request, { params }: Context) {
  return handle(async () => {
    const guard = await requireCaller(request, ["admin"]);
    if (guard.response) return guard.response;
    const body = (await readJson(request)) as Record<string, unknown> | null;
    if (!body || typeof body !== "object") throw new HttpError(400, "Invalid request.");
    const id = (await params).id;
    if (body.action === "edit") return ok(await updateStudent(guard.caller, id, { name: body.name, studentNumber: body.studentNumber, university: body.university }, request));
    if (body.action === "suspend") return ok(await setSuspended(guard.caller, id, { suspended: body.suspended, reason: body.reason }, request));
    if (body.action === "password") return ok(await setStartingPassword(guard.caller, id, { password: body.password }, request));
    if (body.action === "move") {
      // Only a student is moved from here; anything else is "not found", like any other unknown student.
      await getStudent(guard.caller, id);
      return ok({ allocation: await moveResident(guard.caller, id, { roomId: body.roomId, bedId: body.bedId ?? null }) });
    }
    throw new HttpError(400, "Unknown action.");
  });
}
