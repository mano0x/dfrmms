"use client";
import { useCallback, useEffect, useState } from "react";
import { useWords } from "@/lib/LanguageContext";
import { dateLocaleOf } from "@/lib/locale";
import { followerStatusKey, joinState, joinedCountKey } from "@/lib/me-too";
import { momentLabel, valueWord } from "@/lib/queue-words";
import { errorMessage, fetchSharedReports, joinReport, type SharedReport } from "@/lib/reports";
import { Alert, Spinner, btn } from "@/components/ui";

/** One report in the short form: the title, then category, status and day, then how many joined. Nothing in it names a person. */
export function SharedReportLine({ report }: { report: SharedReport }) {
  const { t, locale, messages } = useWords();
  const statusKey = followerStatusKey(report.status);
  return (
    <div className="min-w-0">
      <p className="break-words text-sm font-semibold text-ink">{report.title}</p>
      <p className="mt-0.5 text-xs text-ink-2">
        {valueWord(messages, "category", report.category)} · {statusKey ? t(statusKey) : report.status} · {momentLabel(report.createdAt, dateLocaleOf(locale))}
      </p>
      {report.joinedCount > 0 && <p className="mt-0.5 text-xs text-ink-2">{t(joinedCountKey(report.joinedCount), { count: report.joinedCount })}</p>}
    </div>
  );
}

/**
 * "Me too" on the report form (Phase 4, Step C): when the student has
 * chosen a shared area, the unfinished reports about that area in their
 * dormitory, each with a button to join it in place of sending a duplicate.
 * The server decides which reports are shown and who may join
 * (lib/me-too.ts); what it sends never says who reported.
 *
 * Give the component the area as its `key`, so that another area starts
 * with an empty list.
 */
export function SharedReports({ area, onJoined }: { area: string; onJoined?: () => void }) {
  const { t } = useWords();
  const [reports, setReports] = useState<SharedReport[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const [done, setDone] = useState(false);
  const [error, setError] = useState("");

  const load = useCallback(async () => {
    try {
      setReports(await fetchSharedReports(area));
      setFailed(false);
    } catch {
      setFailed(true);
    }
  }, [area]);

  useEffect(() => {
    let active = true;
    fetchSharedReports(area)
      .then((list) => {
        if (!active) return;
        setReports(list);
        setFailed(false);
      })
      .catch(() => active && setFailed(true));
    return () => {
      active = false;
    };
  }, [area]);

  const join = async (report: SharedReport) => {
    setBusy(report.id);
    setError("");
    setDone(false);
    try {
      const { joinedCount } = await joinReport(report.id);
      setReports((current) => current?.map((r) => (r.id === report.id ? { ...r, joined: true, joinedCount } : r)) ?? current);
      setDone(true);
      onJoined?.();
    } catch (err) {
      setError(errorMessage(err, t("metoo.joinFailed")));
    } finally {
      setBusy(null);
    }
  };

  return (
    <section aria-labelledby="me-too-title" className="rounded-xl border border-line-strong bg-surface-2/60 p-4">
      <h3 id="me-too-title" className="text-sm font-semibold text-ink">{t("metoo.title")}</h3>

      <div className="mt-2" aria-live="polite">
        {failed ? (
          <div className="flex flex-wrap items-center gap-3">
            <p className="text-sm text-ink">{t("metoo.failed")}</p>
            <button type="button" className={btn.secondary} onClick={load}>{t("messages.retry")}</button>
          </div>
        ) : reports === null ? (
          <p className="flex items-center gap-2 text-sm text-ink-2"><Spinner /> {t("metoo.loading")}</p>
        ) : reports.length === 0 ? (
          <p className="text-sm text-ink-2">{t("metoo.empty")}</p>
        ) : (
          <>
            <p className="text-sm text-ink-2">{t("metoo.intro")}</p>
            <ul aria-label={t("metoo.list")} className="mt-3 space-y-2">
              {reports.map((report) => {
                const state = joinState(report);
                return (
                  <li key={report.id} className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-line bg-surface px-3 py-2">
                    <SharedReportLine report={report} />
                    {state === "can-join" ? (
                      <button type="button" className={btn.secondary} disabled={busy !== null} aria-label={t("metoo.button.label", { title: report.title })} onClick={() => join(report)}>
                        {busy === report.id ? <Spinner /> : null} {t("metoo.button")}
                      </button>
                    ) : (
                      <span className="inline-flex min-h-11 items-center rounded-md border border-ink px-2.5 text-xs font-semibold text-ink">{t(state === "mine" ? "metoo.mine" : "metoo.joined")}</span>
                    )}
                  </li>
                );
              })}
            </ul>
          </>
        )}
        {done && <div className="mt-3"><Alert tone="success">{t("metoo.done")}</Alert></div>}
        {error && <div className="mt-3"><Alert tone="error">{error}</Alert></div>}
      </div>

      <p className="mt-3 text-xs text-ink-2">{t("metoo.visible")}</p>
    </section>
  );
}
