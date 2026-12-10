import type { Metadata } from "next";
import Screen from "./screen";

export const metadata: Metadata = { title: "See how it works - DFRMMS" };

/**
 * "See how it works" (Group G of the order of 2026-12-07, item 33;
 * FR-UX-18). A public page: a pretend fault from "sent" to "fixed" in five
 * steps, on screen only. Nothing is read or saved and no account is made.
 */
export default function Page() {
  return <Screen />;
}
