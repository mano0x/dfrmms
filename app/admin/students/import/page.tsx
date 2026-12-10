import type { Metadata } from "next";
import { SessionTrouble } from "@/components/SessionTrouble";
import { requirePage } from "@/lib/server/page-guard";
import Screen from "./screen";

export const metadata: Metadata = { title: "Add students from a file - DFRMMS" };

/**
 * The server part of the administrator's page "Add students from a file" (Group G, item 30):
 * the visitor's role is checked before anything is produced
 * (lib/server/page-guard.ts). The page itself is in screen.tsx.
 */
export default async function Page() {
  if ((await requirePage("/admin/students/import")).unavailable) return <SessionTrouble />;
  return <Screen />;
}
