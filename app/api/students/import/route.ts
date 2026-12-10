import { handle, ok, readJson } from "@/lib/server/http";
import { requireCaller } from "@/lib/server/session";
import { importStudents } from "@/lib/server/student-import";
import { IMPORT_MAX_CHARS } from "@/lib/student-import";

/**
 * Students from a file (Group G, item 30; FR-UX-13; docs/student-import.md).
 * Administrators only. Body: { csv } checks the file and saves nothing;
 * { csv, create: [line numbers] } makes the students of at most five lines,
 * each with the code of "Add student" and an invitation e-mail.
 */
export async function POST(request: Request) {
  return handle(async () => {
    const guard = await requireCaller(request, ["admin"]);
    if (guard.response) return guard.response;
    // The body holds the file: more than the 20 KB of other routes, and no more than the file may be.
    return ok(await importStudents(guard.caller, await readJson(request, IMPORT_MAX_CHARS + 2048), request));
  });
}
