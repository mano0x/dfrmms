import { handle, ok } from "@/lib/server/http";
import { requireCaller } from "@/lib/server/session";
import { phoneForJob } from "@/lib/server/call-student";

type Context = { params: Promise<{ id: string }> };

/**
 * "Call student" (lib/call-student.ts, decision D73): the student's
 * telephone number, for the technician of this report and nobody else.
 * Technicians only; a report that is not the caller's own job is "not
 * found". The number is sent only when the student chose "by phone" and has
 * a number stored, while the repair is not finished. Each look is written to
 * the security event log before the number is sent, the student can read
 * that entry, and one technician has an hourly limit of looks.
 *
 * It is a POST although it only reads: it writes a log entry, so it must
 * pass the same-origin check like every change. Like every answer of this
 * site it is marked "no-store", so no cache keeps the number.
 */
export async function POST(request: Request, { params }: Context) {
  return handle(async () => {
    const guard = await requireCaller(request, ["technician"]);
    if (guard.response) return guard.response;
    return ok(await phoneForJob(guard.caller, (await params).id, request));
  });
}
