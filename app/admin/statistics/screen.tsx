"use client";
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { useAuth } from "@/lib/AuthContext";
import { useWords } from "@/lib/LanguageContext";
import { fixTimeLabel } from "@/lib/queue-extras";
import { placeLine, valueWord } from "@/lib/queue-words";
import { errorMessage } from "@/lib/reports";
import { DEFAULT_PERIOD, STAT_PERIODS, chartsOf, dormitoryLabel, isStatPeriod, percentLabel, periodLabel, ratingLabel, technicianLabel, type StatPeriod } from "@/lib/statistics";
import { exportStatistics, fetchStatistics, type Statistics } from "@/lib/statistics-client";
import { BarChart } from "@/components/BarChart";
import { Alert, AppShell, Card, LoadingScreen, PageHeader, Spinner, btn, cx, selectInlineCls } from "@/components/ui";

type Note = { tone: "success" | "error"; text: string } | null;

/** One number with its name, and a short line under it when there is something to add. */
function Figure({ label, value, note, words }: { label: string; value: string | number; note?: string; words?: boolean }) {
  return (
    <div className="rounded-xl border border-line bg-surface px-4 py-3">
      <dt className="text-sm text-ink-2">{label}</dt>
      <dd className={cx("mt-0.5 font-bold tabular-nums tracking-tight text-ink", words ? "text-base" : "text-2xl")}>{value}</dd>
      {note && <dd className="mt-0.5 text-xs text-muted">{note}</dd>}
    </div>
  );
}

const th = "px-2.5 py-3";
const td = "px-2.5 py-3";
const num = "px-2.5 py-3 text-right tabular-nums";

/**
 * The administrator's Statistics page (fast mode, section 6), laid out
 * after the owner's prototype (docs/prototype/admin, "phase7-statistics"):
 * a period and "Export report" at the top, five numbers, then the tables
 * by category, per technician and by dormitory, and the repeat faults.
 *
 * The simple version: numbers and tables, no charts. The server counts
 * everything from the fault reports (lib/server/statistics.ts) and sends no
 * name of a student. An export is written to the security event log. What
 * the prototype shows beyond this is listed in docs/later.md.
 */
export default function StatisticsScreen() {
  const { user, role, loading, signOut } = useAuth();
  const router = useRouter();
  const { t, locale, messages } = useWords();
  const [period, setPeriod] = useState<StatPeriod>(DEFAULT_PERIOD);
  const [stats, setStats] = useState<Statistics | null>(null);
  const [loadError, setLoadError] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [note, setNote] = useState<Note>(null);

  useEffect(() => {
    if (!loading && (!user || role !== "admin")) router.push("/");
  }, [user, role, loading, router]);

  const signedIn = !!user && role === "admin";
  useEffect(() => {
    if (!signedIn) return;
    // An answer for a period that is no longer chosen is dropped.
    let current = true;
    fetchStatistics(period)
      .then((answer) => { if (current) { setStats(answer); setLoadError(false); } })
      .catch(() => { if (current) setLoadError(true); });
    return () => {
      current = false;
    };
  }, [signedIn, period]);

  if (loading || !user || role !== "admin") return <LoadingScreen label={t("stats.loading")} />;

  const choose = (value: string) => {
    if (!isStatPeriod(value) || value === period) return;
    setNote(null);
    setPeriod(value);
  };

  const save = async () => {
    setNote(null);
    setExporting(true);
    try {
      await exportStatistics(period, locale);
      setNote({ tone: "success", text: t("stats.export.done") });
    } catch (err) {
      setNote({ tone: "error", text: locale === "en" ? errorMessage(err, t("stats.export.error")) : t("stats.export.error") });
    } finally {
      setExporting(false);
    }
  };

  // The numbers on the page are those of the chosen period; while another period loads, the old ones are dimmed.
  const stale = !!stats && stats.period !== period && !loadError;
  const time = (minutes: number | null) => fixTimeLabel(minutes, messages);

  return (
    <AppShell role="admin" name={user.name || user.email || t("role.badge.admin")} onSignOut={() => signOut().then(() => router.push("/"))}>
      <PageHeader
        title={t("stats.title")}
        subtitle={t("stats.subtitle", { period: periodLabel(period, messages) })}
        action={
          <div className="flex flex-wrap items-end gap-3">
            <div>
              <label htmlFor="stats-period" className="mb-1 block text-xs font-medium text-ink-2">{t("stats.period.label")}</label>
              <select id="stats-period" className={selectInlineCls} value={period} onChange={(e) => choose(e.target.value)}>
                {STAT_PERIODS.map((value) => <option key={value} value={value}>{periodLabel(value, messages)}</option>)}
              </select>
            </div>
            <button type="button" className={btn.secondary} onClick={save} disabled={exporting || !stats || stale}>
              {exporting && <Spinner />}
              {t(exporting ? "stats.export.busy" : "stats.export")}
            </button>
          </div>
        }
      />

      {note && <div className="mb-5" role="status"><Alert tone={note.tone}>{note.text}</Alert></div>}
      {loadError && <div className="mb-5"><Alert tone="error">{t("stats.loadError")}</Alert></div>}

      {!stats ? (
        !loadError && <p className="flex items-center gap-2 text-sm text-ink-2"><Spinner /> {t("stats.loading")}</p>
      ) : (
        <div className={cx(stale && "opacity-50")} aria-busy={stale}>
          <dl aria-label={t("stats.figures.label")} className="mb-5 grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-5">
            <Figure label={t("stats.card.received")} value={stats.totals.received} />
            <Figure label={t("stats.card.average")} value={time(stats.totals.averageFixMinutes)} words={stats.totals.averageFixMinutes === null} note={t("stats.card.repairs", { count: stats.totals.repaired })} />
            <Figure
              label={t("stats.card.target")}
              value={percentLabel(stats.totals.withinTargetPercent, messages)}
              words={stats.totals.withinTargetPercent === null}
              note={stats.totals.repaired > 0 ? t("stats.card.target.note", { within: stats.totals.withinTarget, repaired: stats.totals.repaired }) : undefined}
            />
            <Figure label={t("stats.card.sentBack")} value={stats.totals.sentBack} note={t("stats.card.sentBack.note")} />
            <Figure label={t("stats.card.rating")} value={ratingLabel(stats.totals.rating, messages)} words={stats.totals.rating === null} note={t("stats.rating.note", { count: stats.totals.ratings })} />
          </dl>

          {/* Graphs (FR-STA-08): the numbers of the tables below, as bars. */}
          <Card className="mb-5 p-4 sm:p-5">
            <h2 id="stats-graphs" className="text-base font-semibold text-ink">{t("stats.charts.title")}</h2>
            <p className="mt-1 text-sm text-ink-2">{t("stats.charts.lead")}</p>
            <div className="mt-4 grid gap-x-8 gap-y-6 md:grid-cols-2 xl:grid-cols-4">
              <BarChart id="graph-outcome" title={t("stats.chart.outcome")} rows={chartsOf(stats, messages).outcome} empty={t("stats.empty")} />
              <BarChart id="graph-category" title={t("stats.category.title")} rows={chartsOf(stats, messages).category} empty={t("stats.empty")} />
              <BarChart id="graph-dormitory" title={t("stats.chart.dormitory")} rows={chartsOf(stats, messages).dormitory} empty={t("stats.empty")} />
              <BarChart id="graph-technician" title={t("stats.chart.technician")} rows={chartsOf(stats, messages).technician} empty={t("stats.technician.empty")} />
            </div>
          </Card>

          <div className="grid gap-5 xl:grid-cols-3 xl:items-start">
            <Card className="min-w-0 p-4 sm:p-5">
              <h2 id="stats-category" className="text-base font-semibold text-ink">{t("stats.category.title")}</h2>
              {stats.byCategory.length === 0 ? (
                <p className="mt-3 text-sm text-ink-2">{t("stats.empty")}</p>
              ) : (
                <div className="mt-2 overflow-x-auto">
                  <table aria-labelledby="stats-category" className="w-full text-sm">
                    <thead>
                      <tr className="border-b border-line text-left text-xs font-semibold uppercase tracking-wide text-muted">
                        <th scope="col" className={th}>{t("stats.col.category")}</th>
                        <th scope="col" className={cx(th, "text-right")}>{t("stats.col.reports")}</th>
                        <th scope="col" className={cx(th, "text-right")}>{t("stats.col.share")}</th>
                        <th scope="col" className={cx(th, "text-right")}>{t("stats.col.average")}</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-line">
                      {stats.byCategory.map((line) => (
                        <tr key={line.category}>
                          <th scope="row" className={cx(td, "text-left font-medium text-ink")}>{valueWord(messages, "category", line.category)}</th>
                          <td className={num}>{line.reports}</td>
                          <td className={num}>{line.sharePercent}%</td>
                          <td className={num}>{time(line.averageFixMinutes)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </Card>

            <Card className="min-w-0 p-4 sm:p-5">
              <h2 id="stats-technician" className="text-base font-semibold text-ink">{t("stats.technician.title")}</h2>
              {stats.technicians.length === 0 ? (
                <p className="mt-3 text-sm text-ink-2">{t("stats.technician.empty")}</p>
              ) : (
                <div className="mt-2 overflow-x-auto">
                  <table aria-labelledby="stats-technician" className="w-full text-sm">
                    <thead>
                      <tr className="border-b border-line text-left text-xs font-semibold uppercase tracking-wide text-muted">
                        <th scope="col" className={th}>{t("stats.col.technician")}</th>
                        <th scope="col" className={cx(th, "text-right")}>{t("stats.col.openNow")}</th>
                        <th scope="col" className={cx(th, "text-right")}>{t("stats.col.fixed")}</th>
                        <th scope="col" className={cx(th, "text-right")}>{t("stats.col.average")}</th>
                        <th scope="col" className={cx(th, "text-right")}>{t("stats.col.rating")}</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-line">
                      {stats.technicians.map((line, index) => (
                        <tr key={`${line.name}-${index}`}>
                          <th scope="row" className={cx(td, "break-words text-left font-medium text-ink")}>{technicianLabel(line.name, messages)}</th>
                          <td className={num}>{line.openNow}</td>
                          <td className={num}>{line.fixed}</td>
                          <td className={num}>{time(line.averageFixMinutes)}</td>
                          <td className={num}>{ratingLabel(line.rating, messages)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </Card>

            {/* The box the administrator should look at first. The prototype marks it with a colour; here it is a thick black border. */}
            <section aria-labelledby="stats-repeat" className="min-w-0 rounded-xl border-2 border-ink bg-surface p-4 sm:p-5">
              <h2 id="stats-repeat" className="text-base font-semibold text-ink">{t("stats.repeat.title")}</h2>
              <p className="mt-1 text-sm text-ink-2">{t("stats.repeat.lead", { days: stats.repeatDays })}</p>
              {stats.repeats.length === 0 ? (
                <p className="mt-3 text-sm text-ink-2">{t("stats.repeat.empty", { days: stats.repeatDays })}</p>
              ) : (
                <div className="mt-2 overflow-x-auto">
                  <table aria-labelledby="stats-repeat" className="w-full text-sm">
                    <thead>
                      <tr className="border-b border-line text-left text-xs font-semibold uppercase tracking-wide text-muted">
                        <th scope="col" className={th}>{t("stats.col.location")}</th>
                        <th scope="col" className={th}>{t("stats.col.category")}</th>
                        <th scope="col" className={cx(th, "text-right")}>{t("stats.col.reports")}</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-line">
                      {stats.repeats.map((line, index) => (
                        <tr key={index}>
                          <th scope="row" className={cx(td, "break-words text-left font-medium text-ink")}>{placeLine(messages, line.place)}</th>
                          <td className={td}>{valueWord(messages, "category", line.category)}</td>
                          <td className={num}>{line.reports}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </section>

            <Card className="min-w-0 p-4 sm:p-5">
              <h2 id="stats-dormitory" className="text-base font-semibold text-ink">{t("stats.dormitory.title")}</h2>
              {stats.byDormitory.length === 0 ? (
                <p className="mt-3 text-sm text-ink-2">{t("stats.empty")}</p>
              ) : (
                <div className="mt-2 overflow-x-auto">
                  <table aria-labelledby="stats-dormitory" className="w-full text-sm">
                    <thead>
                      <tr className="border-b border-line text-left text-xs font-semibold uppercase tracking-wide text-muted">
                        <th scope="col" className={th}>{t("stats.col.dormitory")}</th>
                        <th scope="col" className={cx(th, "text-right")}>{t("stats.col.reports")}</th>
                        <th scope="col" className={cx(th, "text-right")}>{t("stats.col.openNow")}</th>
                        <th scope="col" className={cx(th, "text-right")}>{t("stats.col.overdue")}</th>
                        <th scope="col" className={cx(th, "text-right")}>{t("stats.col.average")}</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-line">
                      {stats.byDormitory.map((line, index) => (
                        <tr key={`${line.dormitory ?? "none"}-${index}`}>
                          <th scope="row" className={cx(td, "break-words text-left font-medium text-ink")}>{dormitoryLabel(line.dormitory, messages)}</th>
                          <td className={num}>{line.reports}</td>
                          <td className={num}>{line.openNow}</td>
                          <td className={num}>{line.overdueNow}</td>
                          <td className={num}>{time(line.averageFixMinutes)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </Card>
          </div>

          <p className="mt-5 max-w-3xl text-xs text-muted">{t("stats.note")}</p>
        </div>
      )}
    </AppShell>
  );
}
