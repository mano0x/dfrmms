import type { Metadata } from "next";
import { SessionTrouble } from "@/components/SessionTrouble";
import { requirePage } from "@/lib/server/page-guard";
import Screen from "./screen";

export const metadata: Metadata = { title: "My profile - DFRMMS" };

/**
 * The server part of this page: the visitor must be signed in, whatever
 * their role (lib/server/page-guard.ts, SHARED_PAGES in lib/roles.ts). The
 * page itself is in screen.tsx.
 */
export default async function Page() {
  if ((await requirePage("/profile")).unavailable) return <SessionTrouble />;
  return <Screen />;
}
