import type { Metadata } from "next";
import { SessionTrouble } from "@/components/SessionTrouble";
import { requirePage } from "@/lib/server/page-guard";
import Screen from "./screen";

export const metadata: Metadata = { title: "Cleaning - DFRMMS" };

/**
 * The server part of the student's page "Cleaning" (Group G, item 31): the
 * visitor's role is checked before anything is produced
 * (lib/server/page-guard.ts). The page itself is in screen.tsx.
 */
export default async function Page() {
  if ((await requirePage("/student/cleaning")).unavailable) return <SessionTrouble />;
  return <Screen />;
}
