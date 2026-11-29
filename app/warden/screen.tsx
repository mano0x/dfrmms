"use client";
import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { useAuth } from "@/lib/AuthContext";
import { useWords } from "@/lib/LanguageContext";
import { Alert, AppShell, Card, Icon, LoadingScreen, PageHeader } from "@/components/ui";

/**
 * The warden's first page (Phase 1 of the upgrade). A warden runs ONE
 * dormitory; the page says which one. The name comes from the server
 * (/api/auth/me), which reads it from the warden's own record.
 *
 * Nothing else is here yet: the warden's work with fault reports is built
 * in Phase 5, and until then every other server route refuses a warden.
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

      <Card className="mt-6 p-5 sm:p-6">
        <h2 className="text-base font-semibold text-ink">{t("warden.later.title")}</h2>
        <p className="mt-2 text-sm leading-6 text-ink-2">{t("warden.later.body")}</p>
      </Card>
    </AppShell>
  );
}
