import { handle, ok, readJson } from "@/lib/server/http";
import { requireCaller } from "@/lib/server/session";
import { createStudent, listStudents } from "@/lib/server/students";

/** Every student, with where they live and how many faults they reported. Administrators only. */
export async function GET(request: Request) {
  return handle(async () => {
    const guard = await requireCaller(request, ["admin"]);
    if (guard.response) return guard.response;
    return ok(await listStudents(guard.caller));
  });
}

/** Add a student: account, starting password, profile and, when chosen, room and bed. Administrators only. */
export async function POST(request: Request) {
  return handle(async () => {
    const guard = await requireCaller(request, ["admin"]);
    if (guard.response) return guard.response;
    return ok({ student: await createStudent(guard.caller, await readJson(request), request) }, 201);
  });
}
