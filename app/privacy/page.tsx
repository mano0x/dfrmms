import type { Metadata } from "next";
import Screen from "./screen";

export const metadata: Metadata = {
  title: "Privacy notice (draft) - DFRMMS",
  description: "What the system stores, who can read it and where it is kept.",
};

/**
 * The privacy notice, as a draft. A public page (PUBLIC_PAGES in
 * lib/roles.ts): anybody may read it without signing in. It shows text
 * only, reads no account and calls no address under /api.
 */
export default function Page() {
  return <Screen />;
}
