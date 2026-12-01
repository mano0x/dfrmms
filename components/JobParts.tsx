"use client";
import { useState } from "react";
import { useWords } from "@/lib/LanguageContext";
import { dateLocaleOf } from "@/lib/locale";
import type { MessageKey } from "@/lib/messages/en";
import { PARTS_REASON_MAX, PARTS_REASON_MIN, isWaitingForParts } from "@/lib/parts";
import { momentLabel } from "@/lib/queue-words";
import { needParts, partsArrived, type Report } from "@/lib/reports";
import { VISIT_MAX_DAYS, clockParts, clockToUtc, timeFault } from "@/lib/visit-time";
import { Spinner, btn, cx, inputCls } from "@/components/ui";

/** A change that waits for "yes": what it is, in words, and what it does. */
type Pending = { text: string; note: string; apply: () => Promise<Report> };

/**
 * Parts, on the technician's job (Phase 5, Step B, second part;
 * lib/parts.ts). While the work is in progress: "Need parts", with what is
 * missing and the day and time of the next visit. While the job waits for
 * parts: what was written, and "Parts arrived". On any other job nothing is
 * shown.
 *
 * Nothing is sent with one click: each button first asks. The server decides
 * again who may do it. Give the component the job's ID as its `key`, so that
 * another job starts with empty fields.
 */
export function JobParts({ report, busy, run }: { report: Report; busy: boolean; run: (action: () => Promise<Report>) => Promise<boolean> }) {
  const { t, locale } = useWords();
  const dates = dateLocaleOf(locale);
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState("");
  const [day, setDay] = useState("");
  const [time, setTime] = useState("");
  const [pending, setPending] = useState<Pending | null>(null);

  const waiting = isWaitingForParts(report);
  if (!waiting && report.status !== "in-progress") return null;

  const now = new Date();
  const typed = day && time ? clockToUtc(day, time) : null;
  const fault = day && time ? timeFault(typed, now) : null;
  const ready = reason.trim().length >= PARTS_REASON_MIN && !!typed && !fault;
  const heading = "text-xs font-semibold uppercase tracking-wide text-muted";

  const send = async (action: () => Promise<Report>) => {
    if (await run(action)) {
      setOpen(false);
      setReason("");
      setDay("");
      setTime("");
    }
    setPending(null);
  };

  return (
    <section aria-labelledby="job-parts-title">
      <h3 id="job-parts-title" className={heading}>{t("job.parts.title")}</h3>

      {waiting ? (
        <>
          <p className="mt-2 text-sm font-semibold text-ink">{t("job.parts.waiting", { date: momentLabel(report.partsNeededAt, dates) })}</p>
          {report.partsNote && <p className="mt-1 whitespace-pre-wrap break-words text-sm text-ink">{t("job.parts.waiting.reason", { reason: report.partsNote })}</p>}
          <button
            type="button"
            className={cx(btn.primary, "mt-3 w-full")}
            disabled={busy}
            onClick={() => {
              const id = report.id;
              setPending({ text: t("job.parts.arrived.confirm"), note: t("job.parts.arrived.confirm.note"), apply: () => partsArrived(id) });
            }}
          >
            {t("job.parts.arrived")}
          </button>
        </>
      ) : !open ? (
        <>
          <p className="mt-2 text-sm text-ink-2">{t("job.parts.intro")}</p>
          <button type="button" className={cx(btn.secondary, "mt-3 w-full")} disabled={busy} onClick={() => setOpen(true)}>{t("job.parts.open")}</button>
        </>
      ) : (
        <div className="mt-2">
          <p className="text-sm text-ink-2">{t("job.parts.intro")}</p>
          <label htmlFor="job-parts-reason" className="mb-1.5 mt-3 block text-sm font-medium text-ink">{t("job.parts.reason")}</label>
          <textarea id="job-parts-reason" value={reason} onChange={(e) => setReason(e.target.value)} rows={2} maxLength={PARTS_REASON_MAX} placeholder={t("job.parts.reason.placeholder")} className={cx(inputCls, "resize-y")} aria-describedby="job-parts-reason-hint" />
          <p id="job-parts-reason-hint" className="mt-1 text-xs text-ink-2">{t("job.parts.reason.hint")}</p>

          <div role="group" aria-labelledby="job-parts-next" className="mt-3">
            <p id="job-parts-next" className="text-sm font-medium text-ink">{t("job.parts.next")}</p>
            <div className="mt-1.5 grid grid-cols-2 gap-2">
              <div>
                <label htmlFor="job-parts-day" className="mb-1 block text-xs font-medium text-ink">{t("queue.visit.day")}</label>
                <input id="job-parts-day" type="date" value={day} min={clockParts(now).date} onChange={(e) => setDay(e.target.value)} className={inputCls} aria-describedby="job-parts-time-hint" />
              </div>
              <div>
                <label htmlFor="job-parts-time" className="mb-1 block text-xs font-medium text-ink">{t("queue.visit.time")}</label>
                <input id="job-parts-time" type="time" value={time} onChange={(e) => setTime(e.target.value)} className={inputCls} aria-describedby="job-parts-time-hint" />
              </div>
            </div>
            <p id="job-parts-time-hint" className="mt-1 text-xs text-ink-2">{t("queue.visit.hint")}</p>
            {fault && <p role="alert" className="mt-2 text-sm font-medium text-ink">{t(`queue.visit.wrong.${fault}` as MessageKey, { days: VISIT_MAX_DAYS })}</p>}
          </div>

          <div className="mt-3 flex flex-wrap gap-2">
            <button
              type="button"
              className={cx(btn.primary, "flex-1")}
              disabled={busy || !ready}
              onClick={() => {
                const id = report.id, why = reason, d = day, tm = time;
                if (!typed) return;
                setPending({ text: t("job.parts.confirm", { date: momentLabel(typed, dates) }), note: t("job.parts.confirm.note"), apply: () => needParts(id, why, d, tm) });
              }}
            >
              {t("job.parts.send")}
            </button>
            <button type="button" className={btn.ghost} disabled={busy} onClick={() => { setOpen(false); setPending(null); }}>{t("queue.confirm.cancel")}</button>
          </div>
        </div>
      )}

      {/* The change waits for "yes". Nothing is sent before it. */}
      {pending && (
        <div role="alertdialog" aria-labelledby="job-parts-confirm" className="mt-3 rounded-lg border-2 border-ink p-3">
          <p id="job-parts-confirm" className="text-sm font-semibold text-ink">{pending.text}</p>
          <p className="mt-1 text-xs text-ink-2">{pending.note}</p>
          <div className="mt-3 flex flex-wrap gap-2">
            <button type="button" autoFocus className={btn.primary} disabled={busy} onClick={() => send(pending.apply)}>{busy ? <Spinner /> : t("queue.confirm.yes")}</button>
            <button type="button" className={btn.ghost} disabled={busy} onClick={() => setPending(null)}>{t("queue.confirm.cancel")}</button>
          </div>
        </div>
      )}
    </section>
  );
}
