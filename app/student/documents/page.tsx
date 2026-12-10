import type { Metadata } from "next";
import { SessionTrouble } from "@/components/SessionTrouble";
import { requirePage } from "@/lib/server/page-guard";
import Screen from "./screen";

export const metadata: Metadata = { title: "Rules and documents - DFRMMS" };

/**
 * The server part of the student's page "Rules and documents" (Group G of the order of
 * 2026-12-07): the visitor's role is checked before anything is produced
 * (lib/server/page-guard.ts). The page itself is in screen.tsx.
 */
export default async function Page() {
  if ((await requirePage("/student/documents")).unavailable) return <SessionTrouble />;
  return <Screen />;
}
