/**
 * A short mark of the Appwrite project a server works on (item 23 of the
 * order of 2026-12-07: a separate database for tests).
 *
 * The server tests talk to a running server and, beside it, read and remove
 * rows with their own key. Both must work on the SAME project. If the tests
 * held the key of the test project while the server worked on the live one
 * (or the other way round), the tests would write through the server into
 * one project and clean up in the other. So the address
 * `/api/health/project` gives this mark, and the tests compare it with the mark of their own settings before
 * the first request (`sameProjectVerdict`).
 *
 * The mark is the start of a SHA-256 hash of the project ID. It is not the
 * ID and not a secret; it only answers "the same project or not".
 */
import { createHash } from "node:crypto";

export const PROJECT_TAG_LENGTH = 12;

export function projectTag(projectId: string | undefined | null): string | null {
  const id = (projectId ?? "").trim();
  if (!id) return null;
  return createHash("sha256").update(`dfrmms-project:${id}`).digest("hex").slice(0, PROJECT_TAG_LENGTH);
}

export type ProjectVerdict = { ok: true } | { ok: false; message: string };

/**
 * May a test run start? `ownProjectId` is the project of the settings the
 * tests were started with; `health` is what the server answered at
 * `/api/health/project` (or null when it did not answer).
 */
export function sameProjectVerdict(ownProjectId: string | undefined | null, health: unknown, base: string): ProjectVerdict {
  const own = projectTag(ownProjectId);
  if (!own) return { ok: false, message: "The settings of this test run name no Appwrite project (NEXT_PUBLIC_APPWRITE_PROJECT_ID). Nothing was run." };
  if (!health || typeof health !== "object") return { ok: false, message: `The server at ${base} did not answer at /api/health/project. Start it first. Nothing was run.` };
  const theirs = (health as { projectTag?: unknown }).projectTag;
  if (typeof theirs !== "string" || !theirs) return { ok: false, message: `The server at ${base} does not say which project it works on (an older version of the code?). Nothing was run.` };
  if (theirs !== own) {
    return {
      ok: false,
      message: `STOPPED: the server at ${base} works on a DIFFERENT Appwrite project than the settings of this test run. ` +
        "The tests would write into one project and clean up in the other. Nothing was run. " +
        "Use `npm run test:api` with the server of `npm run dev`, or `npm run tp:test-api` with the server of `npm run tp:dev`.",
    };
  }
  return { ok: true };
}
