import type { Metadata } from "next";
import { headers } from "next/headers";
import type { DutyNumber } from "@/lib/emergency";
import { siteAddress } from "@/lib/poster";
import { dutyNumbers } from "@/lib/server/emergency";
import Screen from "./screen";

export const metadata: Metadata = {
  title: "Poster - DFRMMS",
  description: "A page to print on A4: the address of the system, three steps to report a fault and the emergency numbers.",
};

/**
 * The poster (Group E of the order of 2026-12-07, item 22; FR-UX-19). A
 * public page (PUBLIC_PAGES in lib/roles.ts): anybody may open and print
 * it, so it has no check of the visitor and reads no account.
 *
 * Two things are worked out here, on the server, for each request: the
 * address of the site as the visitor typed it, to print in big letters,
 * and the duty numbers of the dormitories, as on the page "Emergency
 * help". The browser gets them as text and calls no address under /api.
 * It carries no QR code.
 */
export default async function Page() {
  const address = siteAddress((await headers()).get("host"));
  let numbers: DutyNumber[] = [];
  try {
    numbers = await dutyNumbers();
  } catch {
    // Without the duty numbers the poster still has the address, the steps and 112.
  }
  return <Screen address={address} numbers={numbers} />;
}
