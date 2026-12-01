"use client";
import { useState } from "react";
import { useWords } from "@/lib/LanguageContext";
import { dateLocaleOf } from "@/lib/locale";
import type { MessageKey } from "@/lib/messages/en";
import { momentLabel } from "@/lib/queue-words";
import { planVisit, removeVisitPlan, type Report } from "@/lib/reports";
import { VISIT_MAX_DAYS, clockParts, clockToUtc, planObstacle, timeFault, visitState } from "@/lib/visit-time";
import { Spinner, btn, cx, inputCls } from "@/components/ui";

/** A change that waits for "yes": what it is, in words, and what it does. */
type Pending = { text: string; apply: () => Promise<Report> };

/**
 * The planned time of the visit, for the technician whose job it is (Phase
 * 5, Step B): what is planned now, and a day and a time to set or move it.
 * The time is typed as the dormitory's clock shows it; the server stores it
 * in UTC and tells the student (lib/visit-time.ts). Nothing is sent with one
 * click: each button first asks. The server decides again who may plan.
 *
 * Give the component the job's ID as its `key`, so that another job starts
 * with its own time.
 */
export function VisitPlan({ report, busy, run, idPrefix }: { report: Report; busy: boolean; run: (action: () => Promise<Report>) => Promise<boolean>; idPrefix: string }) {
  const { t, locale } = useWords();
  const dates = dateLocaleOf(locale);
  const planned = report.visitAt ? clockParts(new Date(report.visitAt)) : null;
  const [day, setDay] = useState(planned?.date ?? "");
  const [time, setTime] = useState(planned?.time ?? "");
  const [pending, setPending] = useState<Pending | null>(null);

  const now = new Date();
  const obstacle = planObstacle(report);
  const visit = visitState(report, now);
  const typed = day && time ? clockToUtc(day, time) : null;
  const fault = day && time ? timeFault(typed, now) : null;
  const same = !!typed && !!report.visitAt && typed.getTime() === new Date(report.visitAt).getTime();
  const heading = "text-xs font-semibold uppercase tracking-wide text-muted";

  const send = async (action: () => Promise<Report>) => {
    await run(action);
    setPending(null);
  };

  return (
    <div>
      <p id={`${idPrefix}-plan`} className={heading}>{t("queue.visit")}</p>
      <p className="mt-2 text-sm text-ink">
        {visit === "none" ? t("queue.visit.now.none") : t(visit === "passed" ? "queue.visit.now.passed" : "queue.visit.now", { date: momentLabel(report.visitAt, dates) })}
      </p>
      {obstacle ? (
        <p className="mt-1 text-sm text-ink-2">{t(obstacle === "technician" ? "queue.visit.needsTechnician" : "queue.visit.finished")}</p>
      ) : (
        <div role="group" aria-labelledby={`${idPrefix}-plan`} className="mt-2">
          <p className="text-sm text-ink-2">{t("job.plan.note")}</p>
          <div className="mt-2 grid grid-cols-2 gap-2">
            <div>
              <label htmlFor={`${idPrefix}-plan-day`} className="mb-1 block text-xs font-medium text-ink">{t("queue.visit.day")}</label>
              <input id={`${idPrefix}-plan-day`} type="date" value={day} min={clockParts(now).date} onChange={(e) => setDay(e.target.value)} className={inputCls} aria-describedby={`${idPrefix}-plan-hint`} />
            </div>
            <div>
              <label htmlFor={`${idPrefix}-plan-time`} className="mb-1 block text-xs font-medium text-ink">{t("queue.visit.time")}</label>
              <input id={`${idPrefix}-plan-time`} type="time" value={time} onChange={(e) => setTime(e.target.value)} className={inputCls} aria-describedby={`${idPrefix}-plan-hint`} />
            </div>
          </div>
          <p id={`${idPrefix}-plan-hint`} className="mt-1 text-xs text-ink-2">{t("queue.visit.hint")}</p>
          {fault && <p role="alert" className="mt-2 text-sm font-medium text-ink">{t(`queue.visit.wrong.${fault}` as MessageKey, { days: VISIT_MAX_DAYS })}</p>}
          <div className="mt-3 flex flex-wrap gap-2">
            <button
              type="button"
              className={cx(btn.secondary, "flex-1")}
              disabled={busy || !typed || !!fault || same}
              onClick={() => {
                const id = report.id, d = day, tm = time;
                if (!typed) return;
                setPending({ text: t("queue.confirm.visit", { date: momentLabel(typed, dates) }), apply: () => planVisit(id, d, tm) });
              }}
            >
              {t("queue.visit.set")}
            </button>
            {report.visitAt && (
              <button
                type="button"
                className={btn.ghost}
                disabled={busy}
                onClick={() => {
                  const id = report.id;
                  setPending({ text: t("queue.confirm.visit.remove", { date: momentLabel(report.visitAt, dates) }), apply: () => removeVisitPlan(id) });
                }}
              >
                {t("queue.visit.remove")}
              </button>
            )}
          </div>
        </div>
      )}
      {pending && (
        <div role="alertdialog" aria-labelledby={`${idPrefix}-plan-confirm`} className="mt-3 rounded-lg border-2 border-ink p-3">
          <p id={`${idPrefix}-plan-confirm`} className="text-sm font-semibold text-ink">{pending.text}</p>
          <p className="mt-1 text-xs text-ink-2">{t("job.plan.confirm.note")}</p>
          <div className="mt-3 flex flex-wrap gap-2">
            <button type="button" autoFocus className={btn.primary} disabled={busy} onClick={() => send(pending.apply)}>{busy ? <Spinner /> : t("queue.confirm.yes")}</button>
            <button type="button" className={btn.ghost} disabled={busy} onClick={() => setPending(null)}>{t("queue.confirm.cancel")}</button>
          </div>
        </div>
      )}
    </div>
  );
}
