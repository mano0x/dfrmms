"use client";
import { useState } from "react";
import { useWords } from "@/lib/LanguageContext";
import type { Month } from "@/lib/payments";
import { claimPaid } from "@/lib/payments-client";
import { errorMessage } from "@/lib/reports";
import { Alert, Spinner, btn } from "@/components/ui";

/**
 * "I have paid", on one of the student's own charges that is due
 * (lib/payments.ts, FR-PAY-10). The button asks first. The press sends
 * only the month: whose charge it is, the server knows from the session.
 * It moves no money and marks nothing as paid; the charge then waits for
 * the office.
 */
export function PaidClaim({ month, monthName, amount, onDone }: { month: Month; monthName: string; amount: string; onDone: () => void | Promise<unknown> }) {
  const { t } = useWords();
  const [asking, setAsking] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const send = async () => {
    setBusy(true);
    setError("");
    try {
      await claimPaid(month);
      await onDone();
      setAsking(false);
    } catch (err) {
      setError(errorMessage(err, t("claim.failed")));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="mt-2 w-full">
      {error && <div className="mb-2"><Alert tone="error">{error}</Alert></div>}
      {!asking ? (
        <button type="button" className={btn.secondary} onClick={() => { setError(""); setAsking(true); }}>{t("claim.button")}</button>
      ) : (
        <div role="alertdialog" aria-labelledby={`claim-${month}`} className="rounded-lg border-2 border-ink p-3">
          <p id={`claim-${month}`} className="text-sm font-semibold text-ink">{t("claim.confirm", { amount, month: monthName })}</p>
          <p className="mt-1 text-xs text-ink-2">{t("claim.confirm.note")}</p>
          <div className="mt-3 flex flex-wrap gap-2">
            <button type="button" autoFocus className={btn.primary} disabled={busy} onClick={send}>{busy ? <Spinner /> : t("claim.yes")}</button>
            <button type="button" className={btn.ghost} disabled={busy} onClick={() => setAsking(false)}>{t("queue.confirm.cancel")}</button>
          </div>
        </div>
      )}
    </div>
  );
}
