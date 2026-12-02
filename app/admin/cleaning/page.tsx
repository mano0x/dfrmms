import { SessionTrouble } from "@/components/SessionTrouble";
import { requirePage } from "@/lib/server/page-guard";
import Screen from "./screen";

/**
 * The server part of the administrator's Cleaning page (fast mode, section
 * 7): the visitor's role is checked before anything is produced
 * (lib/server/page-guard.ts). The page itself is in screen.tsx.
 */
export default async function Page() {
  if ((await requirePage("/admin/cleaning")).unavailable) return <SessionTrouble />;
  return <Screen />;
}
