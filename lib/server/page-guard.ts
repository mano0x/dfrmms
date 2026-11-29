/**
 * The server's check before a page is rendered. Server only.
 *
 * Every page that belongs to a role (or to signed-in people in general) has
 * a small server part that calls `requirePage` with its own path. The role
 * is read from the account, as for every server route (lib/server/session.ts);
 * the rule itself is `mayOpen` in lib/roles.ts. A visitor who may not open
 * the page is sent away before anything of the page is produced: to the
 * sign-in box, or to the first page of their own role.
 *
 * This follows the Next.js 16 guidance: check in the page, close to what it
 * shows, and not in a layout or in the proxy (a layout is not run again on
 * every navigation, and the proxy should not ask the database).
 *
 * This check keeps people out of pages. It does not protect data: every
 * server route under /api checks the caller again, and that is the check
 * that matters.
 */
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { mayOpen, sendAwayTo } from "../roles";
import { CHANGE_PASSWORD_PAGE } from "../students";
import { recordEvent } from "./events";
import { SessionUnavailable, getCaller } from "./session";

/**
 * Lets the visitor through only if their role may open `path`; otherwise
 * redirects. Returns `{ unavailable: true }` when the identity service could
 * not be asked: the page then shows "try again" and nothing else.
 */
export async function requirePage(path: string): Promise<{ unavailable: boolean }> {
  let caller: Awaited<ReturnType<typeof getCaller>>;
  try {
    caller = await getCaller();
  } catch (err) {
    if (err instanceof SessionUnavailable) return { unavailable: true };
    throw err;
  }
  const role = caller?.role ?? null;
  // Somebody with a starting password is taken to the page where they choose their own, whatever they asked for.
  if (caller?.mustChangePassword && path !== CHANGE_PASSWORD_PAGE) redirect(CHANGE_PASSWORD_PAGE);
  if (mayOpen(role, path)) return { unavailable: false };

  if (caller) {
    // A signed-in account asked for a page of another role. Written to the security event log, like a refused action.
    const request = new Request(`http://page${path}`, { headers: new Headers(await headers()) });
    await recordEvent({ type: "access-refused", outcome: "refused", actorId: caller.id, actorRole: caller.role, detail: `GET ${path} (page)` }, request);
  }
  redirect(sendAwayTo(role));
}
