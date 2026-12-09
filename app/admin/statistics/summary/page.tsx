import { SessionTrouble } from "@/components/SessionTrouble";
import { requirePage } from "@/lib/server/page-guard";
import Screen from "./screen";

/**
 * The server part of the monthly summary (Group E of the order of
 * 2026-12-07, item 22; FR-UX-15): the visitor's role is checked before
 * anything is produced (lib/server/page-guard.ts). The page itself is in
 * screen.tsx.
 */
export default async function Page() {
  if ((await requirePage("/admin/statistics/summary")).unavailable) return <SessionTrouble />;
  return <Screen />;
}
