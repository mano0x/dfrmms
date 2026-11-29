import { SessionTrouble } from "@/components/SessionTrouble";
import { requirePage } from "@/lib/server/page-guard";
import Screen from "./screen";

/**
 * The server part of this page: the visitor's role is checked before
 * anything is produced (lib/server/page-guard.ts). The page itself is in
 * screen.tsx.
 */
export default async function Page() {
  if ((await requirePage("/admin/accommodation/add")).unavailable) return <SessionTrouble />;
  return <Screen />;
}
