import type { Metadata } from "next";
import { SessionTrouble } from "@/components/SessionTrouble";
import { requirePage } from "@/lib/server/page-guard";
import Screen from "./screen";

export const metadata: Metadata = { title: "Applications for a room - DFRMMS" };

/**
 * The server part of the administrator's page "Applications for a room":
 * the visitor's role is checked before anything is produced
 * (lib/server/page-guard.ts). The page itself is in screen.tsx.
 */
export default async function Page() {
  if ((await requirePage("/admin/applications")).unavailable) return <SessionTrouble />;
  return <Screen />;
}
