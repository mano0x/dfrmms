import type { Metadata } from "next";
import { connection } from "next/server";
import type { DormitoryChoice } from "@/lib/applications";
import { dormitoryChoices } from "@/lib/server/applications";
import Screen from "./screen";

export const metadata: Metadata = {
  title: "Apply for a room - DFRMMS",
  description: "Ask for a place in a dormitory with a form. No account is needed.",
};

/**
 * "Apply for a room" (item 34 of the order of 2026-12-07, first part;
 * 2026-12-09; FR-APP-01, FR-APP-02). A public page (PUBLIC_PAGES in
 * lib/roles.ts): anybody may open it without signing in, so it has no
 * check of the visitor and reads no account.
 *
 * The names of the dormitories in use are read here, on the server, each
 * time the page is asked for. When they cannot be read the form still
 * works: the applicant then asks for "any dormitory".
 */
export default async function Page() {
  await connection();
  let dormitories: DormitoryChoice[] = [];
  try {
    dormitories = await dormitoryChoices();
  } catch {
    dormitories = [];
  }
  return <Screen dormitories={dormitories} />;
}
