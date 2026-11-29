import { NotBuiltScreen } from "@/components/NotBuiltScreen";
import { SessionTrouble } from "@/components/SessionTrouble";
import { requirePage } from "@/lib/server/page-guard";

/**
 * A section that is planned and not built (decision D64). The server part
 * checks the visitor's role before anything is produced
 * (lib/server/page-guard.ts); the page then only says what will be here
 * and in which phase.
 */
export default async function Page() {
  if ((await requirePage("/admin/statistics")).unavailable) return <SessionTrouble />;
  return <NotBuiltScreen slug="statistics" />;
}
