import { handle, ok, readJson } from "@/lib/server/http";
import { requireCaller } from "@/lib/server/session";
import { getOwnProfile, updateOwnProfile } from "@/lib/server/students";

/** The caller's own profile. Students only; always the caller's own record. */
export async function GET(request: Request) {
  return handle(async () => {
    const guard = await requireCaller(request, ["student"]);
    if (guard.response) return guard.response;
    return ok({ profile: await getOwnProfile(guard.caller) });
  });
}

/** Change the caller's own telephone, emergency contact and visit preferences. Nothing else is read from the request. */
export async function PATCH(request: Request) {
  return handle(async () => {
    const guard = await requireCaller(request, ["student"]);
    if (guard.response) return guard.response;
    return ok({ profile: await updateOwnProfile(guard.caller, await readJson(request)) });
  });
}
