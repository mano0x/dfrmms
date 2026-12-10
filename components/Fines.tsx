"use client";
import { useCallback, useEffect, useState } from "react";
import { ConfirmAsk } from "@/components/ConfirmAsk";
import { useWords } from "@/lib/LanguageContext";
import { APPEAL_MAX, APPEAL_MIN, CANCEL_REASON_MAX, DECISION_REASON_MAX, DECISION_REASON_MIN, FINE_REASON_MAX, FINE_REASON_MIN, FINE_RULE_MAX, FINE_RULE_MIN, type FineAction, type MyFine, type OfficeFine } from "@/lib/fines";
import { actOnFine, fetchMyFines, fetchOfficeFines, giveFine, type OfficeFines as OfficeData } from "@/lib/fines-client";
import { dateLocaleOf } from "@/lib/locale";
import { centsFromText, moneyLabel } from "@/lib/payments";
import { momentLabel } from "@/lib/queue-words";
import { errorMessage } from "@/lib/reports";
import { Alert, Card, Field, btn, cx, inputCls, selectCls } from "@/components/ui";

type Note = { tone: "success" | "error"; text: string } | null;

/** The words of one fine, the same on both pages. */
function useFineWords() {
  const { t, locale } = useWords();
  const dates = dateLocaleOf(locale);
  const money = (cents: number) => moneyLabel(cents, dates);
  const stateOf = (fine: MyFine): string =>
    fine.state === "paid" ? t("fines.state.paid", { date: fine.paidAt ? momentLabel(fine.paidAt, dates) : "" })
      : fine.state === "cancelled" ? t("fines.state.cancelled", { date: fine.cancelledAt ? momentLabel(fine.cancelledAt, dates) : "" })
        : fine.appealedAt && !fine.appealDecision ? t("fines.state.appealed") : t("fines.state.open");
  const body = (fine: MyFine) => (
    <>
      <p className="mt-1 break-words text-sm text-ink">{t("fines.rule", { rule: fine.rule })}</p>
      <p className="mt-1 whitespace-pre-wrap break-words text-sm text-ink-2">{t("fines.reason", { reason: fine.reason })}</p>
      <p className="mt-1 text-xs text-muted">{t("fines.created", { date: momentLabel(fine.createdAt, dates) })}{fine.amountBeforeCents !== null ? ` · ${t("fines.loweredFrom", { amount: money(fine.amountBeforeCents) })}` : ""}</p>
      {fine.appealText && <p className="mt-2 whitespace-pre-wrap break-words rounded-lg border border-line-strong p-3 text-sm text-ink">{t("fines.appeal.text", { text: fine.appealText })}</p>}
      {fine.appealDecision && <p className="mt-2 whitespace-pre-wrap break-words rounded-lg border-2 border-ink p-3 text-sm text-ink">{t(`fines.decision.${fine.appealDecision}`, { reason: fine.appealReason ?? "" })}</p>}
      {fine.cancelReason && !fine.appealDecision && <p className="mt-2 whitespace-pre-wrap break-words text-sm text-ink-2">{t("fines.cancelReason", { reason: fine.cancelReason })}</p>}
      <p className={cx("mt-2 text-sm", fine.state === "open" ? "font-bold text-ink" : "font-medium text-ink-2")}>{stateOf(fine)}</p>
    </>
  );
  return { t, dates, money, body };
}

/**
 * The student's fines, on their Payments page (Group G, item 35). Shown only
 * when there is one. An open fine can be appealed once within 14 days, with
 * a reason, after a question. The student pays nothing here: the office
 * marks a fine as paid.
 */
export function MyFines() {
  const { t, dates, money, body } = useFineWords();
  const [data, setData] = useState<{ fines: MyFine[]; openCents: number } | null>(null);
  const [appealing, setAppealing] = useState<string | null>(null);
  const [text, setText] = useState("");
  const [asking, setAsking] = useState(false);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<Note>(null);
  const load = useCallback(() => fetchMyFines().then(setData).catch(() => undefined), []);
  useEffect(() => {
    load();
  }, [load]);

  if (!data || data.fines.length === 0) return null;
  const send = async () => {
    if (!appealing) return;
    setBusy(true);
    setNote(null);
    try {
      await actOnFine(appealing, { action: "appeal", text: text.trim() });
      setNote({ tone: "success", text: t("fines.appeal.done") });
      setAppealing(null);
      setText("");
      await load();
    } catch (err) {
      setNote({ tone: "error", text: errorMessage(err) });
    } finally {
      setBusy(false);
      setAsking(false);
    }
  };
  return (
    <section aria-labelledby="my-fines" className="mx-auto mt-8 max-w-2xl">
      <h2 id="my-fines" className="mb-3 text-base font-semibold text-ink">{t("fines.my.title")}</h2>
      {data.openCents > 0 && <p className="mb-3 text-sm text-ink-2">{t("fines.my.total")}: <span className="text-lg font-bold tabular-nums text-ink">{money(data.openCents)}</span></p>}
      {note && <div className="mb-3"><Alert tone={note.tone}>{note.text}</Alert></div>}
      <ul className="space-y-3">
        {data.fines.map((fine) => (
          <li key={fine.id}>
            <Card className={cx("p-4 sm:p-5", fine.state === "open" && "border-2 border-ink")}>
              <div className="flex flex-wrap items-baseline justify-between gap-2">
                <p className="text-sm font-semibold text-ink">{t("fines.line")}</p>
                <p className="text-lg font-bold tabular-nums text-ink">{money(fine.amountCents)}</p>
              </div>
              {body(fine)}
              {fine.canAppeal && (appealing === fine.id ? (
                <div className="mt-3 grid gap-3">
                  <Field label={t("fines.appeal.field")} required htmlFor={`appeal-${fine.id}`} hint={t("fines.appeal.until", { date: momentLabel(fine.appealUntil, dates) })}>
                    <textarea id={`appeal-${fine.id}`} autoFocus value={text} onChange={(e) => { setText(e.target.value); setAsking(false); }} rows={3} maxLength={APPEAL_MAX} className={cx(inputCls, "resize-y")} />
                  </Field>
                  {asking ? (
                    <ConfirmAsk id={`appeal-ask-${fine.id}`} busy={busy} onYes={send} onNo={() => setAsking(false)} question={t("fines.appeal.confirm")} note={t("fines.appeal.note")} yes={t("fines.appeal.yes")} />
                  ) : (
                    <div className="flex flex-wrap gap-2">
                      <button type="button" className={btn.primary} disabled={busy || text.trim().length < APPEAL_MIN} onClick={() => setAsking(true)}>{t("fines.appeal.send")}</button>
                      <button type="button" className={btn.ghost} disabled={busy} onClick={() => { setAppealing(null); setText(""); }}>{t("queue.confirm.cancel")}</button>
                    </div>
                  )}
                </div>
              ) : (
                <button type="button" className={cx(btn.secondary, "mt-3")} onClick={() => { setAppealing(fine.id); setText(""); setAsking(false); }}>{t("fines.appeal.button")}</button>
              ))}
            </Card>
          </li>
        ))}
      </ul>
    </section>
  );
}

type Asking = { id: string; action: "keep" | "lower" | "cancel-appeal" | "paid" | "unpaid" | "cancel" } | null;
const EMPTY = { studentId: "", amount: "", rule: "", reason: "" };

/**
 * The fines on the administrator's Payments page (Group G, item 35): the
 * form to give a fine, and every fine with what can be done with it. An
 * appeal that waits comes first. Every change first asks; deciding an
 * appeal and cancelling need a reason.
 */
export function OfficeFines() {
  const { t, money, body } = useFineWords();
  const [data, setData] = useState<OfficeData | null>(null);
  const [form, setForm] = useState(EMPTY);
  const [giving, setGiving] = useState(false);
  const [asking, setAsking] = useState<Asking>(null);
  const [reason, setReason] = useState("");
  const [lowerTo, setLowerTo] = useState("");
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<Note>(null);
  const load = useCallback(() => fetchOfficeFines().then(setData).catch(() => setNote({ tone: "error", text: t("fines.loadError") })), [t]);
  useEffect(() => {
    load();
  }, [load]);

  const amountCents = centsFromText(form.amount);
  const ready = !!form.studentId && amountCents !== null && amountCents > 0 && form.rule.trim().length >= FINE_RULE_MIN && form.reason.trim().length >= FINE_REASON_MIN;
  const give = async () => {
    setBusy(true);
    setNote(null);
    try {
      await giveFine({ studentId: form.studentId, amountCents: amountCents!, rule: form.rule.trim(), reason: form.reason.trim() });
      setForm(EMPTY);
      setNote({ tone: "success", text: t("fines.give.done") });
      await load();
    } catch (err) {
      setNote({ tone: "error", text: errorMessage(err) });
    } finally {
      setBusy(false);
      setGiving(false);
    }
  };
  const ask = (next: Asking) => {
    setAsking(next);
    setReason("");
    setLowerTo("");
  };
  const act = async () => {
    if (!asking) return;
    setBusy(true);
    setNote(null);
    try {
      const r = reason.trim();
      const action: FineAction = asking.action === "lower" ? { action: "lower", amountCents: centsFromText(lowerTo) ?? 0, reason: r }
        : asking.action === "keep" || asking.action === "cancel-appeal" || asking.action === "cancel" ? { action: asking.action, reason: r } : { action: asking.action };
      await actOnFine(asking.id, action);
      setNote({ tone: "success", text: t(`fines.done.${asking.action}`) });
    } catch (err) {
      setNote({ tone: "error", text: errorMessage(err) });
    } finally {
      await load();
      setBusy(false);
      ask(null);
    }
  };
  const needsReason = asking && asking.action !== "paid" && asking.action !== "unpaid";
  const actionReady = !asking || (!needsReason || reason.trim().length >= DECISION_REASON_MIN) && (asking.action !== "lower" || (centsFromText(lowerTo) ?? 0) > 0);
  const buttons = (fine: OfficeFine) => {
    const list: Asking[] = fine.appealWaits && fine.state === "open"
      ? [{ id: fine.id, action: "keep" }, { id: fine.id, action: "lower" }, { id: fine.id, action: "cancel-appeal" }]
      : fine.state === "open" ? [{ id: fine.id, action: "paid" }, { id: fine.id, action: "cancel" }]
        : fine.state === "paid" ? [{ id: fine.id, action: "unpaid" }] : [];
    return list;
  };

  return (
    <section aria-labelledby="office-fines" className="mt-10">
      <h2 id="office-fines" className="mb-1 text-lg font-semibold text-ink">{t("fines.office.title")}</h2>
      <p className="mb-4 text-sm text-ink-2">{t("fines.office.lead")}</p>
      {note && <div className="mb-4"><Alert tone={note.tone}>{note.text}</Alert></div>}
      <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_minmax(0,24rem)] lg:items-start">
        <div className="min-w-0">
          {!data ? null : data.fines.length === 0 ? (
            <p className="text-sm text-ink-2">{t("fines.office.none")}</p>
          ) : (
            <ul className="space-y-3">
              {data.fines.map((fine) => (
                <li key={fine.id}>
                  <Card className={cx("p-4 sm:p-5", fine.appealWaits && fine.state === "open" && "border-2 border-ink")}>
                    <div className="flex flex-wrap items-baseline justify-between gap-2">
                      <p className="text-sm font-semibold text-ink">{fine.studentName ?? t("fines.office.unknown")}{fine.dormitory ? ` · ${fine.dormitory}` : ""}</p>
                      <p className="text-lg font-bold tabular-nums text-ink">{money(fine.amountCents)}</p>
                    </div>
                    {body(fine)}
                    {asking?.id === fine.id ? (
                      <ConfirmAsk
                        id={`fine-ask-${fine.id}`} busy={busy} onYes={act} onNo={() => ask(null)} disabled={!actionReady}
                        question={t(`fines.ask.${asking.action}`, { amount: money(fine.amountCents) })} note={t(`fines.ask.${asking.action}.note`)} yes={t(`fines.ask.${asking.action}.yes`)}
                      >
                        {asking.action === "lower" && (
                          <div className="mt-3">
                            <label htmlFor={`fine-lower-${fine.id}`} className="mb-1.5 block text-sm font-medium text-ink">{t("fines.lower.field")}</label>
                            <input id={`fine-lower-${fine.id}`} inputMode="decimal" value={lowerTo} onChange={(e) => setLowerTo(e.target.value)} className={inputCls} />
                          </div>
                        )}
                        {needsReason && (
                          <div className="mt-3">
                            <label htmlFor={`fine-reason-${fine.id}`} className="mb-1.5 block text-sm font-medium text-ink">{t("fines.reason.field")}</label>
                            <textarea id={`fine-reason-${fine.id}`} value={reason} onChange={(e) => setReason(e.target.value)} rows={2} maxLength={asking.action === "cancel" ? CANCEL_REASON_MAX : DECISION_REASON_MAX} className={cx(inputCls, "resize-y")} />
                          </div>
                        )}
                      </ConfirmAsk>
                    ) : buttons(fine).length > 0 && (
                      <div className="mt-3 flex flex-wrap gap-2">
                        {buttons(fine).map((b, i) => <button key={b!.action} type="button" className={i === 0 ? btn.primary : btn.secondary} disabled={busy} onClick={() => ask(b)}>{t(`fines.button.${b!.action}`)}</button>)}
                      </div>
                    )}
                  </Card>
                </li>
              ))}
            </ul>
          )}
        </div>

        <Card className="p-5">
          <h3 className="text-base font-semibold text-ink">{t("fines.give.title")}</h3>
          <p className="mt-1 text-sm text-ink-2">{t("fines.give.lead")}</p>
          <form className="mt-4 grid gap-4" onSubmit={(e) => { e.preventDefault(); if (ready && !busy) setGiving(true); }}>
            <Field label={t("fines.give.student")} required htmlFor="fine-student">
              <select id="fine-student" value={form.studentId} onChange={(e) => { setForm((f) => ({ ...f, studentId: e.target.value })); setGiving(false); }} className={selectCls}>
                <option value="">{t("fines.give.student.choose")}</option>
                {(data?.students ?? []).map((s) => <option key={s.id} value={s.id}>{s.name}{s.dormitory ? ` (${s.dormitory})` : ""}</option>)}
              </select>
            </Field>
            <Field label={t("fines.give.amount")} required htmlFor="fine-amount" hint={t("fines.give.amount.hint")}>
              <input id="fine-amount" inputMode="decimal" value={form.amount} onChange={(e) => { setForm((f) => ({ ...f, amount: e.target.value })); setGiving(false); }} className={inputCls} />
            </Field>
            <Field label={t("fines.give.rule")} required htmlFor="fine-rule" hint={t("fines.give.rule.hint")}>
              <input id="fine-rule" value={form.rule} onChange={(e) => { setForm((f) => ({ ...f, rule: e.target.value })); setGiving(false); }} maxLength={FINE_RULE_MAX} className={inputCls} />
            </Field>
            <Field label={t("fines.give.reason")} required htmlFor="fine-reason">
              <textarea id="fine-reason" value={form.reason} onChange={(e) => { setForm((f) => ({ ...f, reason: e.target.value })); setGiving(false); }} rows={3} maxLength={FINE_REASON_MAX} className={cx(inputCls, "resize-y")} />
            </Field>
            {!giving ? (
              <button type="submit" className={btn.primary} disabled={busy || !ready}>{t("fines.give.send")}</button>
            ) : (
              <ConfirmAsk id="fine-give-confirm" busy={busy} onYes={give} onNo={() => setGiving(false)} question={t("fines.give.confirm", { amount: amountCents ? money(amountCents) : "" })} note={t("fines.give.note")} yes={t("fines.give.yes")} />
            )}
          </form>
        </Card>
      </div>
    </section>
  );
}
