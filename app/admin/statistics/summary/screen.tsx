"use client";
import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useAuth } from "@/lib/AuthContext";
import { useWords } from "@/lib/LanguageContext";
import { dateLocaleOf } from "@/lib/locale";
import { monthName, summaryMonths } from "@/lib/poster";
import { fixTimeLabel } from "@/lib/queue-extras";
import { momentLabel, placeLine, valueWord } from "@/lib/queue-words";
import { CUSTOM_PERIOD, dormitoryLabel, percentLabel, ratingLabel } from "@/lib/statistics";
import { fetchStatistics, type StatAsk, type StatisticsAnswer } from "@/lib/statistics-client";
import { Alert, AppShell, LoadingScreen, PageHeader, Spinner, btn, cx, selectInlineCls } from "@/components/ui";

const th = "border-b border-ink px-2 py-2 text-left text-xs font-semibold uppercase tracking-wide text-ink-2";
const td = "border-b border-line px-2 py-2";
const num = "border-b border-line px-2 py-2 text-right tabular-nums";

/**
 * The monthly summary to print (Group E of the order of 2026-12-07, item
 * 22; FR-UX-15): the Statistics of one month of the calendar on one plain
 * page. It is the same answer of the server as the Statistics page gets for
 * the two days of that month (lib/server/statistics.ts), shown without the
 * table of the technicians, so it names no student and no technician.
 *
 * "Print this page" opens the browser's own print window; the header, the
 * tabs and the buttons are left out on paper.
 */
export default function SummaryScreen() {
  const { user, role, loading, signOut } = useAuth();
  const router = useRouter();
  const { t, locale, messages } = useWords();
  const dates = dateLocaleOf(locale);
  const [months] = useState(() => summaryMonths());
  // The month before this one is the one a summary is usually made for.
  const [month, setMonth] = useState(() => (months[1] ?? months[0]).value);
  const [stats, setStats] = useState<StatisticsAnswer | null>(null);
  const [loadError, setLoadError] = useState(false);

  useEffect(() => {
    if (!loading && (!user || role !== "admin")) router.push("/");
  }, [user, role, loading, router]);

  const signedIn = !!user && role === "admin";
  const ask = useMemo<StatAsk>(() => {
    const chosen = months.find((m) => m.value === month) ?? months[0];
    return { period: CUSTOM_PERIOD, from: chosen.from, to: chosen.to };
  }, [months, month]);
  useEffect(() => {
    if (!signedIn) return;
    // An answer for a month that is no longer chosen is dropped.
    let current = true;
    fetchStatistics(ask)
      .then((answer) => { if (current) { setStats(answer); setLoadError(false); } })
      .catch(() => { if (current) setLoadError(true); });
    return () => {
      current = false;
    };
  }, [signedIn, ask]);

  if (loading || !user || role !== "admin") return <LoadingScreen label={t("stats.loading")} />;

  const stale = !!stats && (stats.range?.from !== ask.from || stats.range?.to !== ask.to) && !loadError;
  const time = (minutes: number | null) => fixTimeLabel(minutes, messages);

  return (
    <AppShell role="admin" name={user.name || user.email || t("role.badge.admin")} onSignOut={() => signOut().then(() => router.push("/"))}>
      <div className="print:hidden">
        <PageHeader
          title={t("summary.title")}
          subtitle={t("summary.lead")}
          action={
            <div className="flex flex-wrap items-end gap-3">
              <div>
                <label htmlFor="summary-month" className="mb-1 block text-xs font-medium text-ink-2">{t("summary.month")}</label>
                <select id="summary-month" className={selectInlineCls} value={month} onChange={(e) => setMonth(e.target.value)}>
                  {months.map((m) => <option key={m.value} value={m.value}>{monthName(m.value, dates)}</option>)}
                </select>
              </div>
              <button type="button" className={btn.primary} onClick={() => window.print()} disabled={!stats || stale}>{t("public.print")}</button>
              <Link href="/admin/statistics" className={btn.ghost}>{t("summary.back")}</Link>
            </div>
          }
        />
      </div>

      {loadError && <div className="mb-5 print:hidden"><Alert tone="error">{t("stats.loadError")}</Alert></div>}

      {!stats ? (
        !loadError && <p className="flex items-center gap-2 text-sm text-ink-2"><Spinner /> {t("stats.loading")}</p>
      ) : (
        <article className={cx("max-w-3xl overflow-x-auto rounded-xl border border-line bg-surface p-6 text-sm text-ink sm:p-8 print:max-w-none print:overflow-visible print:border-0 print:p-0", stale && "opacity-50")} aria-busy={stale}>
          <p className="text-xs font-semibold uppercase tracking-widest text-ink-2">DFRMMS · {t("shell.system")}</p>
          <h2 className="mt-1 text-2xl font-bold tracking-tight">{t("summary.heading", { month: monthName(month, dates) })}</h2>
          <p className="mt-1 text-ink-2">{t("summary.made", { date: momentLabel(stats.to, dates) })}</p>

          <h3 id="summary-numbers" className="mt-6 text-base font-semibold">{t("stats.figures.label")}</h3>
          <table aria-labelledby="summary-numbers" className="mt-2 w-full">
            <tbody>
              <tr><th scope="row" className={cx(td, "text-left font-medium")}>{t("stats.card.received")}</th><td className={num}>{stats.totals.received}</td></tr>
              <tr><th scope="row" className={cx(td, "text-left font-medium")}>{t("stats.chart.repaired")}</th><td className={num}>{stats.totals.repaired}</td></tr>
              <tr><th scope="row" className={cx(td, "text-left font-medium")}>{t("stats.card.average")}</th><td className={num}>{time(stats.totals.averageFixMinutes)}</td></tr>
              <tr>
                <th scope="row" className={cx(td, "text-left font-medium")}>{t("stats.card.target")}</th>
                <td className={num}>
                  {percentLabel(stats.totals.withinTargetPercent, messages)}
                  {stats.totals.repaired > 0 && <span className="text-ink-2"> ({t("stats.card.target.note", { within: stats.totals.withinTarget, repaired: stats.totals.repaired })})</span>}
                </td>
              </tr>
              <tr><th scope="row" className={cx(td, "text-left font-medium")}>{t("stats.card.sentBack")}</th><td className={num}>{stats.totals.sentBack}</td></tr>
              <tr>
                <th scope="row" className={cx(td, "text-left font-medium")}>{t("stats.card.rating")}</th>
                <td className={num}>{ratingLabel(stats.totals.rating, messages)} <span className="text-ink-2">({t("stats.rating.note", { count: stats.totals.ratings })})</span></td>
              </tr>
            </tbody>
          </table>

          <h3 id="summary-category" className="mt-6 break-after-avoid text-base font-semibold">{t("stats.category.title")}</h3>
          {stats.byCategory.length === 0 ? (
            <p className="mt-2 text-ink-2">{t("stats.empty")}</p>
          ) : (
            <table aria-labelledby="summary-category" className="mt-2 w-full">
              <thead>
                <tr>
                  <th scope="col" className={th}>{t("stats.col.category")}</th>
                  <th scope="col" className={cx(th, "text-right")}>{t("stats.col.reports")}</th>
                  <th scope="col" className={cx(th, "text-right")}>{t("stats.col.share")}</th>
                  <th scope="col" className={cx(th, "text-right")}>{t("stats.col.average")}</th>
                </tr>
              </thead>
              <tbody>
                {stats.byCategory.map((line) => (
                  <tr key={line.category}>
                    <th scope="row" className={cx(td, "text-left font-medium")}>{valueWord(messages, "category", line.category)}</th>
                    <td className={num}>{line.reports}</td>
                    <td className={num}>{line.sharePercent}%</td>
                    <td className={num}>{time(line.averageFixMinutes)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}

          <h3 id="summary-dormitory" className="mt-6 break-after-avoid text-base font-semibold">{t("stats.dormitory.title")}</h3>
          <table aria-labelledby="summary-dormitory" className="mt-2 w-full">
            <thead>
              <tr>
                <th scope="col" className={th}>{t("stats.col.dormitory")}</th>
                <th scope="col" className={cx(th, "text-right")}>{t("stats.col.reports")}</th>
                <th scope="col" className={cx(th, "text-right")}>{t("stats.col.openNow")}</th>
                <th scope="col" className={cx(th, "text-right")}>{t("stats.col.overdue")}</th>
                <th scope="col" className={cx(th, "text-right")}>{t("stats.col.average")}</th>
              </tr>
            </thead>
            <tbody>
              {stats.byDormitory.map((line) => (
                <tr key={line.key}>
                  <th scope="row" className={cx(td, "text-left font-medium")}>{dormitoryLabel(line.dormitory, messages)}</th>
                  <td className={num}>{line.reports}</td>
                  <td className={num}>{line.openNow}</td>
                  <td className={num}>{line.overdueNow}</td>
                  <td className={num}>{time(line.averageFixMinutes)}</td>
                </tr>
              ))}
            </tbody>
          </table>

          <h3 id="summary-repeat" className="mt-6 break-after-avoid text-base font-semibold">{t("stats.repeat.title")}</h3>
          <p className="mt-1 text-ink-2">{t("summary.repeat.note", { days: stats.repeatDays })}</p>
          {stats.repeats.length === 0 ? (
            <p className="mt-2 text-ink-2">{t("stats.repeat.empty", { days: stats.repeatDays })}</p>
          ) : (
            <table aria-labelledby="summary-repeat" className="mt-2 w-full">
              <thead>
                <tr>
                  <th scope="col" className={th}>{t("stats.col.location")}</th>
                  <th scope="col" className={th}>{t("stats.col.category")}</th>
                  <th scope="col" className={cx(th, "text-right")}>{t("stats.col.reports")}</th>
                </tr>
              </thead>
              <tbody>
                {stats.repeats.map((line, index) => (
                  <tr key={index}>
                    <th scope="row" className={cx(td, "text-left font-medium")}>{placeLine(messages, line.place)}</th>
                    <td className={td}>{valueWord(messages, "category", line.category)}</td>
                    <td className={num}>{line.reports}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}

          <p className="mt-6 text-xs text-ink-2">{t("stats.note")}</p>
        </article>
      )}
    </AppShell>
  );
}
