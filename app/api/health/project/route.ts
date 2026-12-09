import { APPWRITE_PROJECT_ID } from "@/lib/appwrite/config";
import { projectTag } from "@/lib/project-tag";
import { ok } from "@/lib/server/http";

/**
 * Which Appwrite project this server works on, as a short mark
 * (lib/project-tag.ts). The server tests ask this before their first
 * request and stop when the mark is not the one of their own settings, so
 * that a test run can never write through a server of one project and clean
 * up in another (item 23 of the order of 2026-12-07).
 *
 * The answer is the start of a hash of the project ID: not the ID, not a
 * secret, and nothing about a person. The address reads nothing from the
 * database and needs no sign-in. The answer of `/api/health` is unchanged.
 */
export async function GET() {
  return ok({ projectTag: projectTag(APPWRITE_PROJECT_ID) });
}
