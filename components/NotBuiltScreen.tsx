"use client";
import { useEffect } from "react";

import { useRouter } from "next/navigation";
import { useAuth } from "@/lib/AuthContext";
import { useWords } from "@/lib/LanguageContext";
import { plannedSection, type PlannedSlug } from "@/lib/roles";
import { AppShell, Card, LoadingScreen } from "@/components/ui";

/**
 * The page of a section of the administrator's part that is planned and
 * not built (decision D64). It says so, says in a few lines what will be
 * there (from the owner's upgrade document) and which phase builds it.
 *
 * On purpose it shows no data and has no control that does nothing: no
 * example rows, no buttons. It asks the server for nothing but who is
 * signed in. The server part of each such page checks the role first
 * (lib/server/page-guard.ts).
 */
export function NotBuiltScreen({ slug }: { slug: PlannedSlug }) {
  const { user, role, loading, signOut } = useAuth();
  const router = useRouter();
  const { t } = useWords();

  useEffect(() => {
    if (!loading && (!user || role !== "admin")) router.push("/");
  }, [user, role, loading, router]);

  if (loading || !user || role !== "admin") return <LoadingScreen label={t("shell.checkingSession")} />;

  const section = plannedSection(slug);

  return (
    <AppShell role="admin" name={user.name || user.email} onSignOut={() => signOut().then(() => router.push("/"))}>
      <div className="flex flex-wrap items-center gap-3">
        <h1 className="text-2xl font-bold tracking-tight text-ink">{t(section.label)}</h1>
        <span className="rounded-md border border-ink px-2 py-0.5 text-xs font-semibold text-ink">{t("planned.badge")}</span>
      </div>
      <p className="mt-1 text-sm text-muted">{t("planned.lead")}</p>

      <Card className="mt-6 max-w-3xl p-5 sm:p-6">
        <h2 className="text-base font-semibold text-ink">{t("planned.what")}</h2>
        <p className="mt-2 text-sm leading-6 text-ink-2">{t(section.what)}</p>

        <h2 className="mt-6 text-base font-semibold text-ink">{t("planned.when")}</h2>
        <p className="mt-2 text-sm leading-6 text-ink-2">{t(section.parked ? "planned.phase.parked" : "planned.phase", { phase: section.phase })}</p>
      </Card>
    </AppShell>
  );
}
