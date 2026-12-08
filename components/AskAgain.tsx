"use client";
import { useState } from "react";
import { ASK_AGAIN_HOURS, askAgainState } from "@/lib/ask-again";
import { useWords } from "@/lib/LanguageContext";
import { dateLocaleOf } from "@/lib/locale";
import { momentLabel } from "@/lib/queue-words";
import { askAgain, errorMessage, type Report } from "@/lib/reports";
import { Alert, Spinner, btn } from "@/components/ui";

/**
 * "Ask again", on the student's own report (lib/ask-again.ts). Shown only
 * when the report has waited longer than promised. The button asks first;
 * after the press the student reads when they asked and when they can ask
 * once more. The server decides again whether the press is allowed.
 */
export function AskAgain({ report, onAsked }: { report: Report; onAsked: (updated: Report) => void }) {
  const { t, locale } = useWords();
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const dates = dateLocaleOf(locale);
  const { state, promised, next } = askAgainState(report);
  if (state === "none" || !promised) return null;

  const send = async () => {
    setBusy(true);
    setError("");
    try {
      onAsked(await askAgain(report.id));
      setConfirming(false);
    } catch (err) {
      setError(errorMessage(err, t("ask.failed")));
    } finally {
      setBusy(false);
    }
  };

  return (
    <section aria-labelledby="ask-again-title" className="mt-3 rounded-xl border-2 border-ink p-4">
      <h3 id="ask-again-title" className="text-sm font-semibold text-ink">{t("ask.title")}</h3>
      {state === "asked" ? (
        <>
          <p className="mt-1 text-sm text-ink">{t("ask.asked", { date: momentLabel(report.askedAgainAt, dates) })}</p>
          {next && <p className="mt-1 text-sm text-ink-2">{t("ask.next", { date: momentLabel(next.toISOString(), dates) })}</p>}
        </>
      ) : (
        <>
          <p className="mt-1 text-sm text-ink-2">{t("ask.can", { date: momentLabel(promised.toISOString(), dates) })}</p>
          {error && <div className="mt-3"><Alert tone="error">{error}</Alert></div>}
          {confirming ? (
            <div role="alertdialog" aria-labelledby="ask-again-confirm" className="mt-3 rounded-lg border border-line-strong bg-surface-2 p-3">
              <p id="ask-again-confirm" className="text-sm font-semibold text-ink">{t("ask.confirm")}</p>
              <p className="mt-1 text-sm text-ink-2">{t("ask.confirm.note", { hours: ASK_AGAIN_HOURS })}</p>
              <div className="mt-3 flex flex-wrap gap-2">
                <button type="button" className={btn.primary} disabled={busy} onClick={send}>
                  {busy ? <Spinner /> : null} {t("ask.yes")}
                </button>
                <button type="button" className={btn.ghost} disabled={busy} onClick={() => setConfirming(false)}>{t("queue.confirm.cancel")}</button>
              </div>
            </div>
          ) : (
            <div className="mt-3">
              <button type="button" className={btn.secondary} onClick={() => { setError(""); setConfirming(true); }}>{t("ask.button")}</button>
            </div>
          )}
        </>
      )}
    </section>
  );
}
