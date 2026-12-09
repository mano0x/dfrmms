import { PHOTO_BUCKET_ID } from "@/lib/appwrite/config";
import { handle, ok } from "@/lib/server/http";
import { requireCaller } from "@/lib/server/session";
import { acceptUpload } from "@/lib/server/uploads";

/**
 * Upload a photo for a fault report: a resident's photo of the fault, or,
 * since Group E of the order of 2026-12-07, a technician's photo of the
 * finished repair. At most 20 for one person in 24 hours. The file is
 * checked by its content (not its name), decoded and written anew without
 * hidden data such as a GPS position, stored in the private bucket with no
 * browser access, and named after its uploader so it can only be attached
 * by that person: by a resident to their own report, by a technician to a
 * job that is theirs (lib/server/uploads.ts). Returns the file ID to send
 * with the report.
 */
export async function POST(request: Request) {
  return handle(async () => {
    const guard = await requireCaller(request, ["student", "technician"]);
    if (guard.response) return guard.response;
    return ok({ photoFileId: await acceptUpload(request, guard.caller, PHOTO_BUCKET_ID, "fault-photo") }, 201);
  });
}
