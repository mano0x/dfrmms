"use client";
import { useState } from "react";
import { AUTO_CLOSE_DAYS, MAX_NOT_FIXED, autoCloseAt } from "@/lib/confirmation";
import { useWords } from "@/lib/LanguageContext";
import { dateLocaleOf } from "@/lib/locale";
import type { MessageKey } from "@/lib/messages/en";
import { inVilnius } from "@/lib/plain-words";
import { confirmRepair, errorMessage, reportNotFixed, type Report } from "@/lib/reports";
import { Alert, Field, btn, inputCls, selectCls } from "@/components/ui";

const RATINGS = [5, 4, 3, 2, 1];

/**
 * The resident's answer after a repair, shown on their own report while it
 * is marked as resolved: "it is fixed" (with an optional rating) or "it is
 * not fixed" (with a reason). The server decides again whether the answer
 * is allowed (lib/confirmation.ts). The words come from the language files.
 */
export function RepairAnswer({ report, onAnswered }: { report: Report; onAnswered: (updated: Report) => void }) {
  const { t, locale } = useWords();
  const [mode, setMode] = useState<"choose" | "not-fixed">("choose");
  const [rating, setRating] = useState("");
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  if (report.status !== "resolved") {
    // After the answer: show what the resident said.
    if (report.status !== "closed" || (!report.confirmedAt && !report.rating)) return null;
    return <p className="mt-4 text-sm text-ink-2">{report.rating ? t("repair.confirmed.rated", { rating: report.rating }) : t("repair.confirmed")}</p>;
  }

  const send = async (work: () => Promise<Report>) => {
    setBusy(true);
    setError("");
    try {
      onAnswered(await work());
    } catch (err) {
      setError(errorMessage(err, t("repair.failed")));
    } finally {
      setBusy(false);
    }
  };

  const closes = autoCloseAt(report);
  const canSendBack = report.notFixedCount < MAX_NOT_FIXED;

  return (
    <section aria-labelledby="repair-answer" className="mt-6 rounded-xl border border-ink/70 bg-surface p-4">
      <h3 id="repair-answer" className="text-sm font-semibold text-ink">{t("repair.title")}</h3>
      <p className="mt-1 text-sm text-ink-2">
        {t("repair.intro")}{" "}
        {closes ? t("repair.deadline", { date: inVilnius(closes, dateLocaleOf(locale)), days: AUTO_CLOSE_DAYS }) : t("repair.noDeadline")}
      </p>

      {error && <div className="mt-3"><Alert tone="error">{error}</Alert></div>}

      {mode === "choose" ? (
        <div className="mt-4 grid gap-4">
          <Field label={t("repair.rating")} htmlFor="repair-rating">
            <select id="repair-rating" value={rating} onChange={(e) => setRating(e.target.value)} className={selectCls}>
              <option value="">{t("repair.rating.none")}</option>
              {RATINGS.map((value) => <option key={value} value={value}>{t(`repair.rating.${value}` as MessageKey)}</option>)}
            </select>
          </Field>
          <div className="flex flex-wrap gap-2">
            <button type="button" className={btn.primary} disabled={busy} onClick={() => send(() => confirmRepair(report.id, rating ? Number(rating) : null))}>
              {t("repair.yes")}
            </button>
            {canSendBack && (
              <button type="button" className={btn.secondary} disabled={busy} onClick={() => setMode("not-fixed")}>
                {t("repair.no")}
              </button>
            )}
          </div>
          {!canSendBack && <p className="text-xs text-ink-2">{t("repair.limit", { count: MAX_NOT_FIXED })}</p>}
        </div>
      ) : (
        <form
          className="mt-4 grid gap-4"
          onSubmit={(e) => {
            e.preventDefault();
            send(() => reportNotFixed(report.id, reason));
          }}
        >
          <Field label={t("repair.reason")} required htmlFor="repair-reason" hint={t("repair.reason.hint")}>
            <textarea id="repair-reason" required minLength={10} maxLength={300} rows={3} value={reason} onChange={(e) => setReason(e.target.value)} className={inputCls} />
          </Field>
          <div className="flex flex-wrap gap-2">
            <button type="submit" className={btn.primary} disabled={busy}>{t("repair.sendBack")}</button>
            <button type="button" className={btn.ghost} disabled={busy} onClick={() => setMode("choose")}>{t("repair.back")}</button>
          </div>
        </form>
      )}
    </section>
  );
}
