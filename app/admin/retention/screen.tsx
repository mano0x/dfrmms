"use client";
import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useAuth } from "@/lib/AuthContext";
import { api } from "@/lib/api";
import { useWords } from "@/lib/LanguageContext";
import type { MessageKey } from "@/lib/messages/en";
import type { RetentionOverview, RetentionRuleId } from "@/lib/retention";
import { Alert, AppShell, Card, LoadingScreen, PageHeader } from "@/components/ui";

const th = "px-3 py-3 font-medium first:pl-5 last:pr-5";
const td = "px-3 py-3 align-top text-ink-2 first:pl-5 last:pr-5";

/** The moment each period of a rule counts from, in the order the server lists the periods. */
const COUNTS_FROM: Record<RetentionRuleId, MessageKey[]> = {
  "security-events": ["retention.from.written"],
  notifications: ["retention.from.sent"],
  applications: ["retention.from.decided", "retention.from.neverDecided"],
  "guest-visits": ["retention.from.visit"],
  "former-students": ["retention.from.lastStay"],
  "report-photos": ["retention.from.closed"],
  "closed-reports": ["retention.from.closed"],
};

/**
 * The administrator's page "Data retention" (Group F of the owner's order
 * of 2026-12-07, item 25). Read-only: the rules with their periods, what the
 * daily job does with them now, and how many rows are due.
 *
 * Nothing can be changed here. The periods are in the settings file: the
 * owner of the system chose them on 2026-12-09 and no dormitory has
 * confirmed them; the mode is a setting of the
 * server (RETENTION_MODE). One student who has left is anonymised on that
 * student's own page.
 */
export default function RetentionScreen() {
  const { user, role, loading, signOut } = useAuth();
  const router = useRouter();
  const { t } = useWords();
  const [overview, setOverview] = useState<RetentionOverview | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    if (!loading && (!user || role !== "admin")) router.push("/");
  }, [user, role, loading, router]);

  const signedIn = !!user && role === "admin";
  useEffect(() => {
    if (!signedIn) return;
    let active = true;
    api<RetentionOverview>("/api/retention")
      .then((answer) => active && setOverview(answer))
      .catch(() => active && setFailed(true));
    return () => {
      active = false;
    };
  }, [signedIn]);

  if (loading || !user || role !== "admin") return <LoadingScreen label={t("retention.loading")} />;

  return (
    <AppShell role="admin" name={user.name || user.email} onSignOut={() => signOut().then(() => router.push("/"))}>
      <PageHeader title={t("retention.title")} subtitle={t("retention.subtitle")} />

      <Alert tone="info">{t("retention.proposed")}</Alert>
      {/* The two periods for fault reports were chosen two days later (FR-34, D132). */}
      <div className="mt-3"><Alert tone="info">{t("retention.proposed.reports")}</Alert></div>

      {failed && <div className="mt-4"><Alert tone="error">{t("retention.error")}</Alert></div>}
      {!overview && !failed && <p className="mt-4 text-sm text-muted">{t("retention.loading")}</p>}

      {overview && (
        <>
          <Card className="mt-4 p-5">
            <h2 className="text-base font-semibold text-ink">{t("retention.mode.title")}</h2>
            <p className="mt-2 text-sm font-medium text-ink">
              {overview.mode === "on" ? t("retention.mode.on", { rows: overview.caps.rowsPerRule, students: overview.caps.studentsPerRun }) : t(`retention.mode.${overview.mode}`)}
            </p>
            {overview.mode === "on" && <p className="mt-1 text-sm font-medium text-ink">{t("retention.mode.on.reports", { reports: overview.caps.reportsPerRun })}</p>}
            <p className="mt-1 text-sm text-muted">{t("retention.mode.how")}</p>
          </Card>

          <Card className="mt-4">
            <h2 className="px-5 pt-5 text-base font-semibold text-ink">{t("retention.rules.title")}</h2>
            <div className="mt-2 overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-line text-left text-xs uppercase tracking-wide text-muted">
                    <th className={th}>{t("retention.col.what")}</th>
                    <th className={th}>{t("retention.col.period")}</th>
                    <th className={th}>{t("retention.col.then")}</th>
                    <th className={`${th} text-right`}>{t("retention.col.due")}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-line">
                  {overview.rules.map((rule) => (
                    <tr key={rule.id}>
                      <td className={`${td} font-medium text-ink`}>{t(`retention.rule.${rule.id}`)}</td>
                      <td className={td}>
                        {rule.periods.map((period, index) => (
                          <p key={index}>{t("retention.period", { months: period.months, from: COUNTS_FROM[rule.id][index] ? t(COUNTS_FROM[rule.id][index]) : period.countsFrom })}</p>
                        ))}
                      </td>
                      <td className={td}>{t(`retention.action.${rule.action}`)}</td>
                      <td className={`${td} text-right font-semibold tabular-nums text-ink`}>{rule.due === null ? <span className="font-normal text-muted">{t("retention.due.unknown")}</span> : rule.due}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Card>

          <Card className="mt-4 p-5">
            <h2 className="text-base font-semibold text-ink">{t("retention.kept.title")}</h2>
            <p className="mt-2 max-w-3xl text-sm text-ink-2">{t("retention.kept.body")}</p>
            <p className="mt-3 max-w-3xl text-sm text-ink-2">{t("retention.button.note")}</p>
            <Link href="/admin/students" className="mt-1 inline-flex min-h-11 items-center text-sm font-medium underline underline-offset-4">{t("retention.students.link")}</Link>
          </Card>
        </>
      )}
    </AppShell>
  );
}
