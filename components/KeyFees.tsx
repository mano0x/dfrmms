"use client";
import { useCallback, useEffect, useState } from "react";
import { ConfirmAsk } from "@/components/ConfirmAsk";
import { useWords } from "@/lib/LanguageContext";
import { KEY_FEE_REASON_MAX, KEY_FEE_REASON_MIN, type KeyFees, type MyKeyFee, type OfficeKeyFee } from "@/lib/keys";
import { fetchMyKeyFees, fetchOfficeKeyFees, markKeyFee } from "@/lib/keys-client";
import { dateLocaleOf } from "@/lib/locale";
import { moneyLabel } from "@/lib/payments";
import { momentLabel } from "@/lib/queue-words";
import { errorMessage } from "@/lib/reports";
import { Alert, Card, btn, cx, inputCls } from "@/components/ui";

type Note = { tone: "success" | "error"; text: string } | null;

/** The state of one fee in words, the same on both pages. */
function useFeeWords() {
  const { t, locale } = useWords();
  const dates = dateLocaleOf(locale);
  const stateOf = (fee: MyKeyFee): string =>
    fee.state === "paid" ? t("keyfees.state.paid", { date: fee.paidAt ? momentLabel(fee.paidAt, dates) : "" })
      : fee.state === "cancelled" ? t("keyfees.state.cancelled", { date: fee.cancelledAt ? momentLabel(fee.cancelledAt, dates) : "" })
        : t("keyfees.state.open");
  return { t, dates, stateOf, money: (cents: number) => moneyLabel(cents, dates) };
}

/**
 * The student's key replacement fees, on their Payments page (Group D,
 * item 12). Shown only when there is one. A student pays nothing here:
 * the office marks the fee as paid. The server sends the student's own
 * fees and nobody else's (lib/server/keys.ts).
 */
export function MyKeyFees() {
  const { t, dates, stateOf, money } = useFeeWords();
  const [fees, setFees] = useState<KeyFees<MyKeyFee> | null>(null);

  useEffect(() => {
    let current = true;
    // A student without a fee sees nothing, also when the fees could not be read.
    fetchMyKeyFees().then((answer) => { if (current) setFees(answer); }).catch(() => undefined);
    return () => {
      current = false;
    };
  }, []);

  if (!fees || fees.fees.length === 0) return null;
  return (
    <section aria-labelledby="key-fees" className="mx-auto mt-8 max-w-2xl">
      <h2 id="key-fees" className="mb-3 text-base font-semibold text-ink">{t("keyfees.my.title")}</h2>
      {fees.openCents > 0 && <p className="mb-3 text-sm text-ink-2">{t("keyfees.my.total")}: <span className="text-lg font-bold tabular-nums text-ink">{money(fees.openCents)}</span></p>}
      <ul className="space-y-3">
        {fees.fees.map((fee) => (
          <li key={fee.id}>
            <Card className={cx("p-4 sm:p-5", fee.state === "open" && "border-2 border-ink")}>
              <div className="flex flex-wrap items-baseline justify-between gap-2">
                <p className="break-words text-sm font-semibold text-ink">{t("keyfees.line", { place: fee.place })}</p>
                <p className="text-lg font-bold tabular-nums text-ink">{money(fee.amountCents)}</p>
              </div>
              <p className="mt-1 text-xs text-muted">{t("keyfees.created", { date: momentLabel(fee.createdAt, dates) })}</p>
              <p className={cx("mt-2 text-sm", fee.state === "open" ? "font-bold text-ink" : "font-medium text-ink-2")}>{stateOf(fee)}</p>
              {fee.cancelReason && <p className="mt-1 whitespace-pre-wrap break-words text-sm text-ink-2">{t("keyfees.reason", { reason: fee.cancelReason })}</p>}
            </Card>
          </li>
        ))}
      </ul>
      <p className="mt-4 rounded-lg border border-line-strong bg-surface-2 px-3.5 py-2.5 text-sm text-ink-2">{t("keyfees.my.note")}</p>
    </section>
  );
}

/**
 * The office's list of key replacement fees, on the administrator's
 * Payments page. "Mark as paid" and "Cancel" both ask first; a
 * cancellation needs a reason, which the student reads. The server checks
 * the role and the fee again and writes who decided.
 */
export function OfficeKeyFees() {
  const { t, dates, stateOf, money } = useFeeWords();
  const [fees, setFees] = useState<KeyFees<OfficeKeyFee> | null>(null);
  const [loadError, setLoadError] = useState(false);
  const [asking, setAsking] = useState<{ id: string; action: "paid" | "cancel" } | null>(null);
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<Note>(null);

  const load = useCallback(() => fetchOfficeKeyFees().then((answer) => { setFees(answer); setLoadError(false); }).catch(() => setLoadError(true)), []);
  useEffect(() => {
    load();
  }, [load]);

  const act = async () => {
    if (!asking) return;
    setBusy(true);
    setNote(null);
    try {
      await markKeyFee(asking.id, asking.action === "paid" ? { action: "paid" } : { action: "cancel", reason: reason.trim() });
      await load();
      setNote({ tone: "success", text: t(asking.action === "paid" ? "keyfees.done.paid" : "keyfees.done.cancelled") });
    } catch (err) {
      setNote({ tone: "error", text: errorMessage(err) });
      await load();
    } finally {
      setBusy(false);
      setAsking(null);
    }
  };

  return (
    <section aria-labelledby="office-key-fees" className="mt-10">
      <h2 id="office-key-fees" className="text-base font-semibold text-ink">{t("keyfees.office.title")}</h2>
      <p className="mb-3 mt-1 text-sm text-ink-2">{t("keyfees.office.lead")}</p>
      {note && <div className="mb-3"><Alert tone={note.tone}>{note.text}</Alert></div>}
      {loadError && <div className="mb-3"><Alert tone="error">{t("keyfees.loadError")}</Alert></div>}
      {fees && fees.fees.length === 0 && <p className="text-sm text-ink-2">{t("keyfees.office.none")}</p>}
      {fees && fees.fees.length > 0 && (
        <>
          <p className="mb-3 text-sm text-ink-2">{t("keyfees.office.total")}: <span className="text-lg font-bold tabular-nums text-ink">{money(fees.openCents)}</span></p>
          <ul className="grid gap-3 lg:grid-cols-2">
            {fees.fees.map((fee) => (
              <li key={fee.id}>
                <Card className={cx("p-4 sm:p-5", fee.state === "open" && "border-2 border-ink")}>
                  <div className="flex flex-wrap items-baseline justify-between gap-2">
                    <p className="min-w-0 break-words text-sm font-semibold text-ink">{fee.studentName ?? t("keyfees.unknownStudent")}</p>
                    <p className="text-lg font-bold tabular-nums text-ink">{money(fee.amountCents)}</p>
                  </div>
                  <p className="mt-1 break-words text-sm text-ink-2">{t("keyfees.line", { place: fee.place })}</p>
                  <p className="mt-1 text-xs text-muted">{t("keyfees.created", { date: momentLabel(fee.createdAt, dates) })}</p>
                  <p className={cx("mt-2 text-sm", fee.state === "open" ? "font-bold text-ink" : "font-medium text-ink-2")}>{stateOf(fee)}</p>
                  {fee.cancelReason && <p className="mt-1 whitespace-pre-wrap break-words text-sm text-ink-2">{t("keyfees.reason", { reason: fee.cancelReason })}</p>}
                  {fee.state === "open" && (
                    asking?.id === fee.id ? (
                      <ConfirmAsk
                        id={`key-fee-ask-${fee.id}`} busy={busy} onYes={act} onNo={() => setAsking(null)}
                        question={t(asking.action === "paid" ? "keyfees.paid.confirm" : "keyfees.cancel.confirm", { amount: money(fee.amountCents) })}
                        yes={t(asking.action === "paid" ? "keyfees.paid.yes" : "keyfees.cancel.yes")}
                        disabled={asking.action === "cancel" && reason.trim().length < KEY_FEE_REASON_MIN}
                      >
                        {asking.action === "cancel" && (
                          <div className="mt-3">
                            <label htmlFor={`key-fee-reason-${fee.id}`} className="mb-1.5 block text-sm font-medium text-ink">{t("keyfees.cancel.reason")}</label>
                            <textarea id={`key-fee-reason-${fee.id}`} autoFocus value={reason} onChange={(e) => setReason(e.target.value)} rows={2} maxLength={KEY_FEE_REASON_MAX} className={cx(inputCls, "resize-y")} />
                          </div>
                        )}
                      </ConfirmAsk>
                    ) : (
                      <div className="mt-3 flex flex-wrap gap-2">
                        <button type="button" className={btn.primary} disabled={busy} onClick={() => { setNote(null); setReason(""); setAsking({ id: fee.id, action: "paid" }); }}>{t("keyfees.paid")}</button>
                        <button type="button" className={btn.ghost} disabled={busy} onClick={() => { setNote(null); setReason(""); setAsking({ id: fee.id, action: "cancel" }); }}>{t("keyfees.cancel")}</button>
                      </div>
                    )
                  )}
                </Card>
              </li>
            ))}
          </ul>
        </>
      )}
    </section>
  );
}
