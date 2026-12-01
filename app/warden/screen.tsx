"use client";
import { useEffect } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useAuth } from "@/lib/AuthContext";
import { useWords } from "@/lib/LanguageContext";
import { Alert, AppShell, Card, Icon, LoadingScreen, PageHeader, btn } from "@/components/ui";

/**
 * The warden's first page (Phase 1 of the upgrade). A warden runs ONE
 * dormitory; the page says which one. The name comes from the server
 * (/api/auth/me), which reads it from the warden's own record.
 *
 * From here the warden opens the fault reports of that dormitory (Phase
 * 5, Step A: app/warden/reports).
 */
export default function WardenScreen() {
  const { user, role, loading, signOut } = useAuth();
  const router = useRouter();
  const { t } = useWords();

  useEffect(() => {
    if (!loading && (!user || role !== "warden")) router.push("/");
  }, [user, role, loading, router]);

  if (loading || !user || role !== "warden") return <LoadingScreen label={t("shell.checkingSession")} />;

  return (
    <AppShell role="warden" name={user.name || user.email} onSignOut={() => signOut().then(() => router.push("/"))}>
      <PageHeader title={t("warden.title")} />

      {user.wardenDormitory ? (
        <Card className="flex items-start gap-3 p-5 sm:p-6">
          <Icon.Shield width={22} height={22} className="mt-0.5 shrink-0 text-ink" />
          <p className="text-base font-semibold text-ink">{t("warden.dormitory", { dormitory: user.wardenDormitory })}</p>
        </Card>
      ) : (
        <Alert tone="error">{t("warden.noDormitory")}</Alert>
      )}

      {user.wardenDormitory && (
        <Card className="mt-6 p-5 sm:p-6">
          <h2 className="text-base font-semibold text-ink">{t("warden.home.reports.title")}</h2>
          <p className="mt-2 text-sm leading-6 text-ink-2">{t("warden.home.reports.body")}</p>
          <Link href="/warden/reports" className={`${btn.primary} mt-4`}>{t("warden.home.reports.open")}</Link>
        </Card>
      )}
    </AppShell>
  );
}
