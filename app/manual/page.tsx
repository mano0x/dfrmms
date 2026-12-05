import type { Metadata } from "next";
import Screen from "./screen";

export const metadata: Metadata = {
  title: "User manual - DFRMMS",
  description: "What each role can do in the system, step by step.",
};

/**
 * The user manual. A public page (PUBLIC_PAGES in lib/roles.ts): anybody
 * may read it without signing in, so it has no check of the visitor. It
 * shows text only, reads no account and calls no address under /api.
 */
export default function Page() {
  return <Screen />;
}
