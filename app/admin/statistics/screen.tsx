"use client";
import { useEffect, useMemo, useState, type ReactNode } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useAuth } from "@/lib/AuthContext";
import { useWords } from "@/lib/LanguageContext";
import { fixTimeLabel } from "@/lib/queue-extras";
import { placeLine, valueWord } from "@/lib/queue-words";
import { errorMessage } from "@/lib/reports";
import {
  CUSTOM_PERIOD, DEFAULT_PERIOD, STAT_CHOICES, chartsOf, dormitoryLabel, isStatChoice, percentLabel, periodLabel, rangeBounds, rangeLabel, ratingLabel, technicianLabel,
  type StatChoice, type StatPick,
} from "@/lib/statistics";
import { exportStatistics, fetchStatistics, type StatAsk, type StatisticsAnswer } from "@/lib/statistics-client";
import { BarChart } from "@/components/BarChart";
import { StatNumber, StatReports, type Opened } from "@/components/StatReports";
import { Alert, AppShell, Card, LoadingScreen, PageHeader, Spinner, btn, cx, inputCls, selectInlineCls } from "@/components/ui";

type Note = { tone: "success" | "error"; text: string } | null;

/** A field for a day that is as wide as its day, like the lists beside it. */
const dayCls = inputCls.replace("w-full", "w-auto");

/** True when the numbers on the page are the ones that are asked for now. */
const shows = (answer: StatisticsAnswer, ask: StatAsk): boolean =>
  answer.period === ask.period && (answer.range?.from ?? "") === (ask.from ?? "") && (answer.range?.to ?? "") === (ask.to ?? "") && (answer.dormitoryId ?? "") === (ask.dormitoryId ?? "");

/** One number with its name, and a short line under it when there is something to add. `value` can be a number that opens its reports. */
function Figure({ label, value, note, words }: { label: string; value: ReactNode; note?: string; words?: boolean }) {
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
 * The server counts everything from the fault reports
 * (lib/server/statistics.ts) and sends no name of a student. An export is
 * written to the security event log. What the prototype shows beyond this
 * is listed in docs/later.md.
 *
 * Since Group E of the order of 2026-12-07 (item 18): the period can be two
 * typed days, the numbers can be those of one dormitory, and a number in a
 * frame opens the list of the reports it counts (components/StatReports.tsx).
 */
export default function StatisticsScreen() {
  const { user, role, loading, signOut } = useAuth();
  const router = useRouter();
  const { t, locale, messages } = useWords();
  const [period, setPeriod] = useState<StatChoice>(DEFAULT_PERIOD);
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [dormitoryId, setDormitoryId] = useState("");
  const [opened, setOpened] = useState<Opened | null>(null);
  const [stats, setStats] = useState<StatisticsAnswer | null>(null);
  const [loadError, setLoadError] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [note, setNote] = useState<Note>(null);

  useEffect(() => {
    if (!loading && (!user || role !== "admin")) router.push("/");
  }, [user, role, loading, router]);

  const signedIn = !!user && role === "admin";
  // The same rule as the server checks the two typed days, so nothing is asked for that the server would refuse.
  const typed = period === CUSTOM_PERIOD ? rangeBounds(from, to) : null;
  const rangeProblem = typed && !typed.ok ? typed.problem : null;
  const ask = useMemo<StatAsk | null>(
    () => (rangeProblem ? null : { period, ...(period === CUSTOM_PERIOD ? { from, to } : {}), ...(dormitoryId ? { dormitoryId } : {}) }),
    [rangeProblem, period, from, to, dormitoryId],
  );
  useEffect(() => {
    if (!signedIn || !ask) return;
    // An answer for a period or a dormitory that is no longer chosen is dropped.
    let current = true;
    fetchStatistics(ask)
      .then((answer) => { if (current) { setStats(answer); setLoadError(false); } })
      .catch(() => { if (current) setLoadError(true); });
    return () => {
      current = false;
    };
  }, [signedIn, ask]);

  if (loading || !user || role !== "admin") return <LoadingScreen label={t("stats.loading")} />;

  const choose = (value: string) => {
    if (!isStatChoice(value) || value === period) return;
    setNote(null);
    setOpened(null);
    setPeriod(value);
  };
  /** Another day or another dormitory: the list behind a number belongs to the old numbers and is closed. */
  const narrow = (change: () => void) => {
    setNote(null);
    setOpened(null);
    change();
  };

  const save = async () => {
    if (!ask) return;
    setNote(null);
    setExporting(true);
    try {
      await exportStatistics(ask, locale);
      setNote({ tone: "success", text: t("stats.export.done") });
    } catch (err) {
      setNote({ tone: "error", text: locale === "en" ? errorMessage(err, t("stats.export.error")) : t("stats.export.error") });
    } finally {
      setExporting(false);
    }
  };

  // The numbers on the page are those that were asked for; while others load, or while the typed days cannot be used, the old ones are dimmed.
  const stale = !!stats && (!ask || !shows(stats, ask)) && !loadError;
  const time = (minutes: number | null) => fixTimeLabel(minutes, messages);
  /** Open the list behind a number. Nothing is opened while the numbers are old. */
  const open = (pick: StatPick, key?: string) => (name: string) => {
    if (!stale) setOpened({ pick, key, name });
  };
  const dormitories = stats?.dormitories ?? [];
  const periodText = period === CUSTOM_PERIOD && !rangeProblem ? rangeLabel({ from, to }) : periodLabel(period, messages);
  const dormitoryText = dormitoryId ? dormitories.find((d) => d.key === dormitoryId)?.name ?? "" : t("stats.filter.all");

  return (
    <AppShell role="admin" name={user.name || user.email || t("role.badge.admin")} onSignOut={() => signOut().then(() => router.push("/"))}>
      <PageHeader
        title={t("stats.title")}
        subtitle={t("stats.subtitle", { period: periodText, dormitory: dormitoryText })}
        action={
          <div className="flex flex-wrap items-end gap-3 print:hidden">
            <div>
              <label htmlFor="stats-period" className="mb-1 block text-xs font-medium text-ink-2">{t("stats.period.label")}</label>
              <select id="stats-period" className={selectInlineCls} value={period} onChange={(e) => choose(e.target.value)}>
                {STAT_CHOICES.map((value) => <option key={value} value={value}>{periodLabel(value, messages)}</option>)}
              </select>
            </div>
            {period === CUSTOM_PERIOD && (
              <>
                <div>
                  <label htmlFor="stats-from" className="mb-1 block text-xs font-medium text-ink-2">{t("stats.from")}</label>
                  <input id="stats-from" type="date" className={dayCls} value={from} onChange={(e) => narrow(() => setFrom(e.target.value))} aria-describedby="stats-range-hint" />
                </div>
                <div>
                  <label htmlFor="stats-to" className="mb-1 block text-xs font-medium text-ink-2">{t("stats.to")}</label>
                  <input id="stats-to" type="date" className={dayCls} value={to} onChange={(e) => narrow(() => setTo(e.target.value))} aria-describedby="stats-range-hint" />
                </div>
              </>
            )}
            <div>
              <label htmlFor="stats-dormitory-filter" className="mb-1 block text-xs font-medium text-ink-2">{t("stats.col.dormitory")}</label>
              <select id="stats-dormitory-filter" className={selectInlineCls} value={dormitoryId} onChange={(e) => narrow(() => setDormitoryId(e.target.value))}>
                <option value="">{t("stats.filter.all")}</option>
                {dormitories.map((d) => <option key={d.key} value={d.key}>{d.name}</option>)}
              </select>
            </div>
            <button type="button" className={btn.secondary} onClick={save} disabled={exporting || !stats || stale}>
              {exporting && <Spinner />}
              {t(exporting ? "stats.export.busy" : "stats.export")}
            </button>
            {/* The numbers of one month on a page that prints well (Group E, item 22). */}
            <Link href="/admin/statistics/summary" className={btn.ghost}>{t("summary.open")}</Link>
            {/* Group G, item 32 (FR-STA-11): this page as a report on paper, or as a PDF from the browser's print window. */}
            <button type="button" className={btn.secondary} onClick={() => window.print()} disabled={!stats || stale}>{t("stats.print")}</button>
          </div>
        }
      />

      {/* The two typed days: what is wrong with them, or how they are counted. */}
      {period === CUSTOM_PERIOD && (
        <p id="stats-range-hint" className={cx("mb-4 text-sm", from && to && rangeProblem ? "font-medium text-ink" : "text-ink-2")} role={from && to && rangeProblem ? "alert" : undefined}>
          {from && to && rangeProblem ? rangeProblem : t("stats.range.hint")}
        </p>
      )}
      {note && <div className="mb-5 print:hidden" role="status"><Alert tone={note.tone}>{note.text}</Alert></div>}
      {loadError && <div className="mb-5"><Alert tone="error">{t("stats.loadError")}</Alert></div>}
      {/* Only on paper: what this report is, and when it was printed. */}
      <p className="mb-4 hidden text-sm text-ink print:block">{t("stats.print.line", { date: new Date().toLocaleString(locale === "lt" ? "lt-LT" : "en-GB", { timeZone: "Europe/Vilnius" }) })}</p>

      {!stats ? (
        !loadError && <p className="flex items-center gap-2 text-sm text-ink-2"><Spinner /> {t("stats.loading")}</p>
      ) : (
        <div className={cx(stale && "opacity-50")} aria-busy={stale}>
          <dl aria-label={t("stats.figures.label")} className="mb-5 grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-5">
            <Figure label={t("stats.card.received")} value={<StatNumber count={stats.totals.received} name={t("stats.card.received")} onOpen={open("received")} />} />
            <Figure
              label={t("stats.card.average")}
              value={<StatNumber count={stats.totals.repaired} name={t("stats.chart.repaired")} onOpen={open("repaired")}>{time(stats.totals.averageFixMinutes)}</StatNumber>}
              words={stats.totals.averageFixMinutes === null}
              note={t("stats.card.repairs", { count: stats.totals.repaired })}
            />
            <Figure
              label={t("stats.card.target")}
              value={<StatNumber count={stats.totals.withinTarget} name={t("stats.card.target")} onOpen={open("within-target")}>{percentLabel(stats.totals.withinTargetPercent, messages)}</StatNumber>}
              words={stats.totals.withinTargetPercent === null}
              note={stats.totals.repaired > 0 ? t("stats.card.target.note", { within: stats.totals.withinTarget, repaired: stats.totals.repaired }) : undefined}
            />
            <Figure label={t("stats.card.sentBack")} value={<StatNumber count={stats.totals.sentBack} name={t("stats.card.sentBack")} onOpen={open("sent-back")} />} note={t("stats.card.sentBack.note")} />
            <Figure
              label={t("stats.card.rating")}
              value={<StatNumber count={stats.totals.ratings} name={t("stats.card.rating")} onOpen={open("rated")}>{ratingLabel(stats.totals.rating, messages)}</StatNumber>}
              words={stats.totals.rating === null}
              note={t("stats.rating.note", { count: stats.totals.ratings })}
            />
          </dl>
          <p className="-mt-2 mb-5 text-xs text-muted">{t("stats.behind.hint")}</p>

          {/* The reports behind the number that was opened (Group E, item 18). */}
          {opened && ask && !stale && <StatReports key={`${opened.pick}:${opened.key ?? ""}`} ask={ask} opened={opened} onClose={() => setOpened(null)} />}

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
                          <td className={num}><StatNumber count={line.reports} name={`${t("stats.col.category")}: ${valueWord(messages, "category", line.category)}`} onOpen={open("category", line.category)} /></td>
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
                          <td className={num}><StatNumber count={line.reports} name={`${dormitoryLabel(line.dormitory, messages)}: ${t("stats.col.reports")}`} onOpen={open("dormitory", line.key)} /></td>
                          <td className={num}><StatNumber count={line.openNow} name={`${dormitoryLabel(line.dormitory, messages)}: ${t("stats.col.openNow")}`} onOpen={open("dormitory-open", line.key)} /></td>
                          <td className={num}><StatNumber count={line.overdueNow} name={`${dormitoryLabel(line.dormitory, messages)}: ${t("stats.col.overdue")}`} onOpen={open("dormitory-overdue", line.key)} /></td>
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
