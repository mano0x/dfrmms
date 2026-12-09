import type { Metadata } from "next";
import { connection } from "next/server";
import type { DutyNumber } from "@/lib/emergency";
import { dutyNumbers } from "@/lib/server/emergency";
import Screen from "./screen";

export const metadata: Metadata = {
  title: "Emergency help - DFRMMS",
  description: "Call 112 in an emergency. The duty numbers of the dormitories.",
};

/**
 * Emergency help (Group E of the order of 2026-12-07, item 21; FR-UX-03).
 * A public page (PUBLIC_PAGES in lib/roles.ts): anybody may read it without
 * signing in, so it has no check of the visitor and reads no account.
 *
 * It is the one public page that shows something from the database: the
 * name and the duty number of each dormitory that has one. They are read
 * here, on the server, each time the page is asked for; the browser gets
 * them as text and calls no address under /api. When they cannot be read
 * the page still says "Call 112".
 */
export default async function Page() {
  // The numbers can change at any time: the page is made for each request, not once when the site is built.
  await connection();
  let numbers: DutyNumber[] = [];
  let failed = false;
  try {
    numbers = await dutyNumbers();
  } catch {
    failed = true;
  }
  return <Screen numbers={numbers} failed={failed} />;
}
