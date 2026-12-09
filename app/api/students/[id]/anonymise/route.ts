import { handle, ok, readJson } from "@/lib/server/http";
import { requireCaller } from "@/lib/server/session";
import { anonymiseByAdministrator, anonymiseState } from "@/lib/server/retention";

type Context = { params: Promise<{ id: string }> };

/**
 * Can this student be anonymised? Administrators only. The answer is one of
 *   { state: "done", at }            already anonymised, and since when
 *   { state: "possible" }
 *   { state: "blocked", problem }    with the reason in words
 */
export async function GET(request: Request, { params }: Context) {
  return handle(async () => {
    const guard = await requireCaller(request, ["admin"]);
    if (guard.response) return guard.response;
    return ok(await anonymiseState(guard.caller, (await params).id));
  });
}

/**
 * Anonymise a student who has left. Administrators only; the page asks "are
 * you sure" first. Body: { reason: "..." }. Which student comes from the
 * address; who asks comes from the session. The name, the addresses and the
 * sign-in account go; reports, stays and money rows stay (lib/retention.ts).
 * It cannot be undone.
 */
export async function POST(request: Request, { params }: Context) {
  return handle(async () => {
    const guard = await requireCaller(request, ["admin"]);
    if (guard.response) return guard.response;
    return ok(await anonymiseByAdministrator(guard.caller, (await params).id, await readJson(request), request));
  });
}
