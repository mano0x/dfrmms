"use client";
import { useEffect, type ReactNode } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useAuth } from "@/lib/AuthContext";
import { useWords } from "@/lib/LanguageContext";
import { STUDENT_PROFILE_PAGE } from "@/lib/roles";
import { LanguageSwitch } from "@/components/LanguageSwitch";
import { SecondStepCard } from "@/components/SecondStepCard";
import { AppShell, Card, LoadingScreen, PageHeader, btn } from "@/components/ui";

function Row({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="grid grid-cols-[minmax(0,2fr)_minmax(0,3fr)] gap-3 py-1.5 text-sm">
      <dt className="text-muted">{label}</dt>
      <dd className="min-w-0 break-words font-medium text-ink">{children}</dd>
    </div>
  );
}

/**
 * My profile, for everybody who is signed in (FR-UX-38, 2026-12-05): the
 * account as the system holds it, the way to a new password, the language,
 * and the pages that explain the system.
 *
 * The page asks the server for nothing of its own. What it shows is the
 * answer to "who is signed in" that every page already has (useAuth): the
 * caller's own name, e-mail address and role, read by the server from its
 * own records. The page itself changes nothing and sends nothing.
 *
 * One box has its own life since item 26 of the order of 2026-12-07: the
 * sign-in code from an app (components/SecondStepCard.tsx). It asks the
 * server for the state of the caller's own second step and can switch it
 * on or off. This page is for staff only, and so is that box.
 *
 * A student has a fuller page of their own (/student/profile), with the
 * room and what they may change, and is sent there.
 */
export default function AccountScreen() {
  const { user, role, loading, signOut } = useAuth();
  const router = useRouter();
  const { t } = useWords();

  useEffect(() => {
    if (loading) return;
    if (!user || !role) router.push("/");
    else if (role === "student") router.replace(STUDENT_PROFILE_PAGE);
  }, [user, role, loading, router]);

  if (loading || !user || !role || role === "student") return <LoadingScreen label={t("profile.loading")} />;

  return (
    <AppShell role={role} name={user.name || user.email} onSignOut={() => signOut().then(() => router.push("/"))}>
      <PageHeader title={t("profile.title")} subtitle={t("account.subtitle")} />

      <div className="grid gap-5 lg:grid-cols-2">
        <Card className="p-5">
          <h2 className="text-base font-semibold text-ink">{t("account.title")}</h2>
          <dl className="mt-3">
            <Row label={t("student.row.name")}>{user.name || <span className="font-normal text-muted">{t("student.none")}</span>}</Row>
            <Row label={t("student.row.email")}>{user.email}</Row>
            <Row label={t("student.row.role")}>{t(`role.badge.${role}`)}</Row>
            {role === "warden" && (
              <Row label={t("student.row.dormitory")}>{user.wardenDormitory ?? <span className="font-normal text-muted">{t("warden.noDormitory")}</span>}</Row>
            )}
            {role === "admin" && <Row label={t("student.row.dormitory")}>{t("shell.allDormitories")}</Row>}
          </dl>
          <p className="mt-2 text-xs text-muted">{t("account.fixed")}</p>
        </Card>

        <div className="space-y-5">
          <Card className="p-5">
            <h2 className="text-base font-semibold text-ink">{t("profile.password")}</h2>
            <p className="mt-2 text-sm leading-6 text-ink-2">{t("account.password.hint")}</p>
            <Link href="/change-password" className={`${btn.secondary} mt-3`}>{t("profile.password.link")}</Link>
          </Card>

          <SecondStepCard />

          <Card className="p-5">
            <h2 className="text-base font-semibold text-ink">{t("lang.label")}</h2>
            <p className="mt-2 text-sm leading-6 text-ink-2">{t("account.language.hint")}</p>
            <div className="mt-3"><LanguageSwitch /></div>
          </Card>

          <Card className="p-5">
            <h2 className="text-base font-semibold text-ink">{t("account.more")}</h2>
            <p className="mt-2 text-sm leading-6 text-ink-2">{t("account.more.hint")}</p>
            <div className="mt-3 flex flex-wrap gap-2">
              <Link href="/help" className={btn.secondary}>{t("shell.help")}</Link>
              <Link href="/manual" className={btn.secondary}>{t("public.manual")}</Link>
              <Link href="/privacy" className={btn.secondary}>{t("public.privacy")}</Link>
            </div>
          </Card>
        </div>
      </div>
    </AppShell>
  );
}
