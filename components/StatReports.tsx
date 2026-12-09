"use client";
import { useEffect, useState, type ReactNode } from "react";
import { useWords } from "@/lib/LanguageContext";
import { dateLocaleOf } from "@/lib/locale";
import { momentLabel, placeLine, valueWord } from "@/lib/queue-words";
import type { StatPick } from "@/lib/statistics";
import { fetchStatReports, type ListedReport, type StatAsk } from "@/lib/statistics-client";
import { Alert, Card, Spinner, btn, cx } from "@/components/ui";

/** Which number of the Statistics page was opened: what it counts, its key, and its name in words. */
export type Opened = { pick: StatPick; key?: string; name: string };

const numberBtn =
  "inline-flex min-h-11 min-w-11 items-center justify-center rounded-lg border border-line-strong bg-surface px-2.5 tabular-nums text-ink transition hover:bg-surface-2 focus:outline-none focus-visible:ring-4 focus-visible:ring-ring";

/**
 * A number of the Statistics page that can be opened to see its reports
 * (Group E of the order of 2026-12-07, item 18). A number that counts
 * nothing is plain text: there is no list behind it.
 */
export function StatNumber({ count, name, onOpen, className, children }: { count: number; name: string; onOpen: (name: string) => void; className?: string; children?: ReactNode }) {
  const { t } = useWords();
  if (count <= 0) return <>{children ?? count}</>;
  return (
    <button type="button" className={cx(numberBtn, className)} aria-label={t("stats.behind.open", { name })} onClick={() => onOpen(name)}>
      {children ?? count}
    </button>
  );
}

/**
 * The reports behind one number: how many there are, and the newest of them
 * with title, category, place, state and day. The server counts them again
 * with the rules of the number (lib/statistics.ts, "reportsBehind") and
 * sends no name of a student.
 */
export function StatReports({ ask, opened, onClose }: { ask: StatAsk; opened: Opened; onClose: () => void }) {
  const { t, locale, messages } = useWords();
  const dates = dateLocaleOf(locale);
  const [answer, setAnswer] = useState<{ total: number; reports: ListedReport[] } | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    // An answer for a number that is no longer open is dropped.
    let current = true;
    fetchStatReports(ask, opened.pick, opened.key)
      .then((found) => { if (current) setAnswer(found); })
      .catch(() => { if (current) setFailed(true); });
    return () => {
      current = false;
    };
  }, [ask, opened.pick, opened.key]);

  return (
    <Card className="mb-5 p-4 sm:p-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <h2 id="stats-behind" className="text-base font-semibold text-ink">{t("stats.behind.title", { name: opened.name })}</h2>
        <button type="button" className={btn.ghost} onClick={onClose}>{t("stats.behind.close")}</button>
      </div>
      {failed ? (
        <div className="mt-3"><Alert tone="error">{t("stats.behind.error")}</Alert></div>
      ) : !answer ? (
        <p className="mt-3 flex items-center gap-2 text-sm text-ink-2"><Spinner /> {t("stats.behind.loading")}</p>
      ) : answer.total === 0 ? (
        <p className="mt-3 text-sm text-ink-2">{t("stats.behind.empty")}</p>
      ) : (
        <>
          <p className="mt-1 text-sm text-ink-2" role="status">
            {t("stats.behind.count", { total: answer.total })}
            {answer.total > answer.reports.length && <> {t("stats.behind.cut", { shown: answer.reports.length })}</>}
          </p>
          <div className="mt-2 overflow-x-auto">
            <table aria-labelledby="stats-behind" className="w-full text-sm">
              <thead>
                <tr className="border-b border-line text-left text-xs font-semibold uppercase tracking-wide text-muted">
                  <th scope="col" className="px-2.5 py-3">{t("stats.col.report")}</th>
                  <th scope="col" className="px-2.5 py-3">{t("stats.col.category")}</th>
                  <th scope="col" className="px-2.5 py-3">{t("stats.col.location")}</th>
                  <th scope="col" className="px-2.5 py-3">{t("stats.col.status")}</th>
                  <th scope="col" className="px-2.5 py-3">{t("stats.col.sent")}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {answer.reports.map((report, index) => (
                  <tr key={index}>
                    <th scope="row" className="break-words px-2.5 py-3 text-left font-medium text-ink">{report.title}</th>
                    <td className="px-2.5 py-3">{valueWord(messages, "category", report.category)}</td>
                    <td className="break-words px-2.5 py-3">{placeLine(messages, report)}</td>
                    <td className="px-2.5 py-3">{valueWord(messages, "status.staff", report.status)}</td>
                    <td className="whitespace-nowrap px-2.5 py-3">{momentLabel(report.createdAt, dates)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}
    </Card>
  );
}
