"use client";
import { useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { useAuth } from "@/lib/AuthContext";
import { useWords } from "@/lib/LanguageContext";
import { dateLocaleOf } from "@/lib/locale";
import { UNPAID_REASON_MAX, UNPAID_REASON_MIN, centsFromText, centsToText, dayLabel, isMonth, moneyLabel, monthLabel, monthOf, type ChargeLine, type Month } from "@/lib/payments";
import {
  cancelCharge, changeChargeAmount, createRentCharges, fetchPayments, markChargePaid, markChargeUnpaid, markNotReceived, restoreCharge, setRoomTypeRent, type PaymentsBoard,
} from "@/lib/payments-client";
import { momentLabel } from "@/lib/queue-words";
import { errorMessage } from "@/lib/reports";
import { Alert, AppShell, Card, LoadingScreen, PageHeader, Spinner, btn, cx, inputCls, selectInlineCls } from "@/components/ui";
import { OfficeKeyFees } from "@/components/KeyFees";
import { OfficeFines } from "@/components/Fines";

type Note = { tone: "success" | "error"; text: string } | null;
/** Which question is open: creating the charges of the month, something about one charge, or the rent of one room type. */
type Asking = null | { what: "create" } | { what: "paid" | "unpaid" | "amount" | "cancel" | "restore" | "not-received"; id: string } | { what: "rent"; id: string };
type Rent = PaymentsBoard["rents"][number];

const th = "px-2.5 py-3";
const td = "px-2.5 py-3 align-top";

/**
 * The administrator's Payments page (fast mode, section 8), laid out after
 * the owner's prototype (docs/prototype/admin, "parked-phase10-payments"):
 * a month, the sums, "Rent by student" and "Monthly rent per room type".
 *
 * Tracking only: no money moves through this system. "Create charges"
 * makes one charge for each student who has a room in the month; "Mark as
 * paid" records that the money has arrived. Each first asks. The server
 * decides who is charged and how much (lib/server/payments.ts) and writes
 * every mark and every change to the security event log.
 *
 * Since 2026-12-05 the administrator sets the rent of a room type here
 * (FR-PAY-07), corrects the amount of one charge (FR-PAY-08) and cancels
 * or restores a charge (FR-PAY-09). An amount is typed in euros and sent
 * as whole cents (centsFromText); the server checks it again. What the
 * prototype shows beyond this is listed in docs/later.md.
 *
 * Since 2026-12-08 a student can press "I have paid" (FR-PAY-10). Such a
 * charge reads "Waiting for confirmation" and comes first in the list.
 * The administrator marks it as paid, or answers "Money not received"
 * with a reason the student reads (FR-PAY-11). Both first ask.
 */
export default function PaymentsScreen() {
  const { user, role, loading, signOut } = useAuth();
  const router = useRouter();
  const { t, locale } = useWords();
  const dates = dateLocaleOf(locale);
  const [month, setMonth] = useState<Month>(() => monthOf());
  const [board, setBoard] = useState<PaymentsBoard | null>(null);
  const [loadError, setLoadError] = useState(false);
  const [asking, setAsking] = useState<Asking>(null);
  const [reason, setReason] = useState("");
  /** An amount in euros, as it is typed: the new amount of a charge, or the rent of a room type. */
  const [amount, setAmount] = useState("");
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<Note>(null);

  useEffect(() => {
    if (!loading && (!user || role !== "admin")) router.push("/");
  }, [user, role, loading, router]);

  const signedIn = !!user && role === "admin";
  const load = useCallback((of: Month) => fetchPayments(of).then((answer) => { setBoard(answer); setLoadError(false); }).catch(() => setLoadError(true)), []);
  useEffect(() => {
    if (!signedIn) return;
    // An answer for a month that is no longer chosen is dropped.
    let current = true;
    fetchPayments(month)
      .then((answer) => { if (current) { setBoard(answer); setLoadError(false); } })
      .catch(() => { if (current) setLoadError(true); });
    return () => {
      current = false;
    };
  }, [signedIn, month]);

  if (loading || !user || role !== "admin") return <LoadingScreen label={t("payments.loading")} />;

  const choose = (value: string) => {
    if (!isMonth(value) || value === month) return;
    setNote(null);
    setAsking(null);
    setMonth(value);
  };
  const ask = (next: Asking, startAmount = "") => {
    setNote(null);
    setReason("");
    setAmount(startAmount);
    setAsking(next);
  };
  const run = async (work: () => Promise<string>) => {
    setBusy(true);
    setNote(null);
    try {
      const done = await work();
      await load(month);
      setNote({ tone: "success", text: done });
      setAsking(null);
    } catch (err) {
      setNote({ tone: "error", text: errorMessage(err) });
    } finally {
      setBusy(false);
    }
  };
  const create = () => run(async () => {
    const result = await createRentCharges(month);
    return t("payments.done.created", { created: result.created, existing: result.existing });
  });
  const mark = (charge: ChargeLine, what: "paid" | "unpaid") => run(async () => {
    if (what === "paid") await markChargePaid(charge.id);
    else await markChargeUnpaid(charge.id, reason.trim());
    return t(what === "paid" ? "payments.done.paid" : "payments.done.unpaid", { name: charge.studentName });
  });

  const stale = !!board && board.month !== month && !loadError;
  const money = (cents: number) => moneyLabel(cents, dates);
  /** The typed amount in whole cents, or null while it is not an amount. Nothing is sent while it is null. */
  const typedCents = centsFromText(amount);
  const reasonGiven = reason.trim().length >= UNPAID_REASON_MIN;
  const change = (charge: ChargeLine, what: "amount" | "cancel" | "restore") => run(async () => {
    if (what === "amount") {
      if (typedCents === null) throw new Error(t("payments.amount.invalid"));
      await changeChargeAmount(charge.id, typedCents, reason.trim());
      return t("payments.done.amount", { name: charge.studentName, amount: money(typedCents) });
    }
    if (what === "cancel") await cancelCharge(charge.id, reason.trim());
    else await restoreCharge(charge.id);
    return t(what === "cancel" ? "payments.done.cancelled" : "payments.done.restored", { name: charge.studentName });
  });
  const saveRent = (rent: Rent) => run(async () => {
    if (typedCents === null) throw new Error(t("payments.amount.invalid"));
    await setRoomTypeRent(rent.id, typedCents);
    return t("payments.prices.done", { type: rent.roomType, amount: money(typedCents) });
  });
  /** The answer to a student's "I have paid" when the money did not arrive. */
  const notReceived = (charge: ChargeLine) => run(async () => {
    await markNotReceived(charge.id, reason.trim());
    return t("claim.admin.done.notReceived", { name: charge.studentName });
  });
  const monthName = monthLabel(month, dates);
  /** The state of a charge in words, as the prototype writes it. */
  const stateWords = (charge: ChargeLine): string => {
    if (charge.state === "cancelled") return t("payments.state.cancelled");
    if (charge.state === "paid") return t("payments.state.paid", { date: charge.paidAt ? momentLabel(charge.paidAt, dates).split(",")[0] : "" });
    if (charge.state === "overdue") return t(charge.daysOverdue === 1 ? "payments.state.overdue.one" : "payments.state.overdue.many", { days: charge.daysOverdue });
    return t("payments.state.due", { date: dayLabel(charge.dueDate, dates) });
  };
  const totals = board?.totals;
  const tiles = totals
    ? [
        {
          label: t("payments.card.expected"), value: money(totals.expectedCents), strong: false,
          note: t("payments.card.charges", { count: totals.charges }) + (totals.cancelled > 0 ? ` · ${t("payments.card.cancelled", { count: totals.cancelled })}` : ""),
        },
        { label: t("payments.card.received"), value: money(totals.receivedCents), note: t("payments.card.paid", { count: totals.paid }), strong: false },
        { label: t("payments.card.open"), value: money(totals.openCents), note: undefined, strong: false },
        { label: t("payments.card.overdue"), value: money(totals.overdueCents), note: t("payments.card.overdue.note", { count: totals.overdue }), strong: totals.overdue > 0 },
      ]
    : [];

  return (
    <AppShell role="admin" name={user.name || user.email || t("role.badge.admin")} onSignOut={() => signOut().then(() => router.push("/"))}>
      <PageHeader
        title={t("payments.title")}
        subtitle={board && !stale ? t("payments.lead", { month: monthName, date: dayLabel(board.dueDate, dates) }) : undefined}
        action={
          <div className="flex flex-wrap items-end gap-3">
            <div>
              <label htmlFor="payments-month" className="mb-1 block text-xs font-medium text-ink-2">{t("payments.month.label")}</label>
              <select id="payments-month" className={selectInlineCls} value={month} onChange={(e) => choose(e.target.value)}>
                {(board?.months ?? [month]).map((value) => <option key={value} value={value}>{monthLabel(value, dates)}</option>)}
              </select>
            </div>
            <button type="button" className={btn.primary} disabled={busy || !board || stale} onClick={() => ask({ what: "create" })}>{t("payments.create")}</button>
          </div>
        }
      />

      {note && <div className="mb-5" role="status"><Alert tone={note.tone}>{note.text}</Alert></div>}
      {loadError && <div className="mb-5"><Alert tone="error">{t("payments.loadError")}</Alert></div>}

      {/* Creating the charges of a month first asks, and says what happens to students who already have one. */}
      {asking?.what === "create" && (
        <div role="alertdialog" aria-labelledby="create-confirm" className="mb-5 rounded-lg border-2 border-ink bg-surface p-4">
          <p id="create-confirm" className="text-sm font-semibold text-ink">{t("payments.create.confirm", { month: monthName })}</p>
          <p className="mt-1 text-sm text-ink-2">{t("payments.create.confirm.note")}</p>
          <div className="mt-3 flex flex-wrap gap-2">
            <button type="button" autoFocus className={btn.primary} disabled={busy} onClick={create}>{busy ? <Spinner /> : t("payments.create.yes")}</button>
            <button type="button" className={btn.ghost} disabled={busy} onClick={() => setAsking(null)}>{t("queue.confirm.cancel")}</button>
          </div>
        </div>
      )}

      {!board ? (
        !loadError && <p className="flex items-center gap-2 text-sm text-ink-2"><Spinner /> {t("payments.loading")}</p>
      ) : (
        <div className={cx(stale && "opacity-50")} aria-busy={stale}>
          <dl aria-label={t("payments.figures.label")} className="mb-5 grid grid-cols-2 gap-3 lg:grid-cols-4">
            {tiles.map((tile) => (
              <div key={tile.label} className={cx("rounded-xl bg-surface px-4 py-3", tile.strong ? "border-2 border-ink" : "border border-line")}>
                <dt className="text-sm text-ink-2">{tile.label}</dt>
                <dd className="mt-0.5 text-2xl font-bold tabular-nums tracking-tight text-ink">{tile.value}</dd>
                {tile.note && <dd className="mt-0.5 text-xs text-muted">{tile.note}</dd>}
              </div>
            ))}
          </dl>

          {board.withoutCharge > 0 && (
            <div className="mb-5">
              <Alert tone="info">
                {t(board.withoutCharge === 1 ? "payments.missing.one" : "payments.missing.many", { count: board.withoutCharge })}
                {board.withoutRent > 0 && ` ${t("payments.missing.noRent", { count: board.withoutRent })}`}
              </Alert>
            </div>
          )}

          {/* Students who pressed "I have paid": their charges wait for the office's answer. */}
          {board.waiting > 0 && (
            <div className="mb-5">
              <Alert tone="info">{t(board.waiting === 1 ? "claim.admin.count.one" : "claim.admin.count.many", { count: board.waiting })}</Alert>
            </div>
          )}

          <div className="grid gap-5 xl:grid-cols-[minmax(0,1fr)_22rem] xl:items-start">
            <Card className="min-w-0 p-4 sm:p-5">
              <h2 id="payments-rent" className="text-base font-semibold text-ink">{t("payments.rent.title")}</h2>
              {board.charges.length === 0 ? (
                <p className="mt-3 text-sm text-ink-2">{t("payments.rent.empty", { month: monthName })}</p>
              ) : (
                <div className="mt-2 overflow-x-auto">
                  <table aria-labelledby="payments-rent" className="w-full text-sm">
                    <thead>
                      <tr className="border-b border-line text-left text-xs font-semibold uppercase tracking-wide text-muted">
                        <th scope="col" className={th}>{t("payments.col.student")}</th>
                        <th scope="col" className={th}>{t("payments.col.room")}</th>
                        <th scope="col" className={th}>{t("payments.col.type")}</th>
                        <th scope="col" className={cx(th, "text-right")}>{t("payments.col.rent")}</th>
                        <th scope="col" className={th}>{t("payments.col.status")}</th>
                        <th scope="col" className={th}>{t("payments.col.action")}</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-line">
                      {board.charges.map((charge) => {
                        const question = asking && asking.what !== "create" && asking.what !== "rent" && asking.id === charge.id ? asking.what : null;
                        return (
                          <tr key={charge.id} className={cx(charge.state === "overdue" && "bg-surface-2", charge.state === "cancelled" && "text-muted")}>
                            <th scope="row" className={cx(td, "break-words text-left font-semibold", charge.state === "cancelled" ? "text-muted" : "text-ink")}>{charge.studentName || t("payments.student.unknown")}</th>
                            <td className={cx(td, "break-words")}>{charge.place}</td>
                            <td className={cx(td, "break-words")}>{charge.roomType}</td>
                            <td className={cx(td, "text-right tabular-nums")}>
                              {money(charge.amountCents)}
                              {/* A corrected amount says what it was before, and why. */}
                              {charge.amountBeforeCents !== null && (
                                <span className="mt-0.5 block text-xs text-muted">{t("payments.amount.was", { amount: money(charge.amountBeforeCents) })}{charge.amountReason ? ` ${charge.amountReason}` : ""}</span>
                              )}
                            </td>
                            <td className={cx(td, (charge.state === "due" && !charge.waiting) || charge.state === "cancelled" ? "text-ink-2" : "font-semibold text-ink")}>
                              {/* The student pressed "I have paid": the charge waits for the office. What it is underneath (due, overdue) is said below it. */}
                              {charge.waiting && (
                                <>
                                  <span className="mb-1 inline-block rounded-md border-2 border-ink px-1.5 py-0.5 text-xs font-bold text-ink">{t("claim.state.waiting")}</span>
                                  <span className="mb-1 block text-xs font-normal text-ink-2">{t("claim.admin.since", { date: momentLabel(charge.claimedAt, dates) })}</span>
                                </>
                              )}
                              {stateWords(charge)}
                              {charge.cancelReason && <span className="mt-0.5 block break-words text-xs font-normal text-muted">{charge.cancelReason}</span>}
                            </td>
                            <td className={td}>
                              {!question && (charge.state === "due" || charge.state === "overdue") && (
                                <div className="flex flex-wrap gap-2">
                                  <button type="button" className={btn.primary} disabled={busy} onClick={() => ask({ what: "paid", id: charge.id })}>{t("payments.markPaid")}</button>
                                  {charge.waiting && <button type="button" className={btn.secondary} disabled={busy} onClick={() => ask({ what: "not-received", id: charge.id })}>{t("claim.admin.notReceived")}</button>}
                                  <button type="button" className={btn.secondary} disabled={busy} onClick={() => ask({ what: "amount", id: charge.id }, centsToText(charge.amountCents))}>{t("payments.amount.change")}</button>
                                  <button type="button" className={btn.ghost} disabled={busy} onClick={() => ask({ what: "cancel", id: charge.id })}>{t("payments.cancel")}</button>
                                </div>
                              )}
                              {!question && charge.state === "cancelled" && <button type="button" className={btn.ghost} disabled={busy} onClick={() => ask({ what: "restore", id: charge.id })}>{t("payments.restore")}</button>}
                              {!question && charge.state === "paid" && <button type="button" className={btn.ghost} disabled={busy} onClick={() => ask({ what: "unpaid", id: charge.id })}>{t("payments.markUnpaid")}</button>}
                              {/* A corrected amount: the new amount and the reason, then "yes". The server takes whole cents. */}
                              {question === "amount" && (
                                <form
                                  role="alertdialog" aria-labelledby={`amount-${charge.id}`} className="min-w-56 rounded-lg border-2 border-ink p-3"
                                  onSubmit={(e) => { e.preventDefault(); if (!busy && typedCents !== null && reasonGiven) change(charge, "amount"); }}
                                >
                                  <p id={`amount-${charge.id}`} className="text-sm font-semibold text-ink">{t("payments.amount.confirm", { name: charge.studentName, month: monthName })}</p>
                                  <label htmlFor={`amount-new-${charge.id}`} className="mb-1.5 mt-3 block text-sm font-medium text-ink">{t("payments.amount.label")}</label>
                                  <input id={`amount-new-${charge.id}`} inputMode="decimal" autoFocus value={amount} onChange={(e) => setAmount(e.target.value)} maxLength={9} className={inputCls} aria-describedby={`amount-hint-${charge.id}`} />
                                  <p id={`amount-hint-${charge.id}`} className="mt-1 text-xs text-muted">{t(amount.trim() && typedCents === null ? "payments.amount.invalid" : "payments.amount.hint")}</p>
                                  <label htmlFor={`amount-reason-${charge.id}`} className="mb-1.5 mt-3 block text-sm font-medium text-ink">{t("payments.markUnpaid.reason")}</label>
                                  <input id={`amount-reason-${charge.id}`} value={reason} onChange={(e) => setReason(e.target.value)} maxLength={UNPAID_REASON_MAX} className={inputCls} />
                                  <div className="mt-3 flex flex-wrap gap-2">
                                    <button type="submit" className={btn.primary} disabled={busy || typedCents === null || !reasonGiven}>{busy ? <Spinner /> : t("payments.amount.yes")}</button>
                                    <button type="button" className={btn.ghost} disabled={busy} onClick={() => setAsking(null)}>{t("queue.confirm.cancel")}</button>
                                  </div>
                                </form>
                              )}
                              {question === "cancel" && (
                                <div role="alertdialog" aria-labelledby={`cancel-${charge.id}`} className="min-w-56 rounded-lg border-2 border-ink p-3">
                                  <p id={`cancel-${charge.id}`} className="text-sm font-semibold text-ink">{t("payments.cancel.confirm", { name: charge.studentName, month: monthName })}</p>
                                  <p className="mt-1 text-sm text-ink-2">{t("payments.cancel.note")}</p>
                                  <label htmlFor={`cancel-reason-${charge.id}`} className="mb-1.5 mt-3 block text-sm font-medium text-ink">{t("payments.markUnpaid.reason")}</label>
                                  <input id={`cancel-reason-${charge.id}`} value={reason} onChange={(e) => setReason(e.target.value)} maxLength={UNPAID_REASON_MAX} className={inputCls} />
                                  <div className="mt-3 flex flex-wrap gap-2">
                                    <button type="button" className={btn.primary} disabled={busy || !reasonGiven} onClick={() => change(charge, "cancel")}>{busy ? <Spinner /> : t("payments.cancel.yes")}</button>
                                    <button type="button" className={btn.ghost} disabled={busy} onClick={() => setAsking(null)}>{t("queue.confirm.cancel")}</button>
                                  </div>
                                </div>
                              )}
                              {question === "restore" && (
                                <div role="alertdialog" aria-labelledby={`restore-${charge.id}`} className="min-w-56 rounded-lg border-2 border-ink p-3">
                                  <p id={`restore-${charge.id}`} className="text-sm font-semibold text-ink">{t("payments.restore.confirm", { name: charge.studentName, month: monthName })}</p>
                                  <div className="mt-3 flex flex-wrap gap-2">
                                    <button type="button" autoFocus className={btn.primary} disabled={busy} onClick={() => change(charge, "restore")}>{busy ? <Spinner /> : t("payments.restore.yes")}</button>
                                    <button type="button" className={btn.ghost} disabled={busy} onClick={() => setAsking(null)}>{t("queue.confirm.cancel")}</button>
                                  </div>
                                </div>
                              )}
                              {/* "Money not received": the reason for the student, then "yes". */}
                              {question === "not-received" && (
                                <div role="alertdialog" aria-labelledby={`not-received-${charge.id}`} className="min-w-56 rounded-lg border-2 border-ink p-3">
                                  <p id={`not-received-${charge.id}`} className="text-sm font-semibold text-ink">{t("claim.admin.notReceived.confirm", { name: charge.studentName, month: monthName })}</p>
                                  <p className="mt-1 text-sm text-ink-2">{t("claim.admin.notReceived.note")}</p>
                                  <label htmlFor={`not-received-reason-${charge.id}`} className="mb-1.5 mt-3 block text-sm font-medium text-ink">{t("claim.admin.notReceived.reason")}</label>
                                  <input id={`not-received-reason-${charge.id}`} value={reason} onChange={(e) => setReason(e.target.value)} maxLength={UNPAID_REASON_MAX} className={inputCls} />
                                  <div className="mt-3 flex flex-wrap gap-2">
                                    <button type="button" className={btn.primary} disabled={busy || !reasonGiven} onClick={() => notReceived(charge)}>{busy ? <Spinner /> : t("claim.admin.notReceived.yes")}</button>
                                    <button type="button" className={btn.ghost} disabled={busy} onClick={() => setAsking(null)}>{t("queue.confirm.cancel")}</button>
                                  </div>
                                </div>
                              )}
                              {/* Each mark first asks. Nothing is sent before "yes". */}
                              {question === "paid" && (
                                <div role="alertdialog" aria-labelledby={`paid-${charge.id}`} className="min-w-56 rounded-lg border-2 border-ink p-3">
                                  <p id={`paid-${charge.id}`} className="text-sm font-semibold text-ink">{t("payments.markPaid.confirm", { name: charge.studentName, amount: money(charge.amountCents), month: monthName })}</p>
                                  <div className="mt-3 flex flex-wrap gap-2">
                                    <button type="button" autoFocus className={btn.primary} disabled={busy} onClick={() => mark(charge, "paid")}>{busy ? <Spinner /> : t("payments.markPaid.yes")}</button>
                                    <button type="button" className={btn.ghost} disabled={busy} onClick={() => setAsking(null)}>{t("queue.confirm.cancel")}</button>
                                  </div>
                                </div>
                              )}
                              {question === "unpaid" && (
                                <div role="alertdialog" aria-labelledby={`unpaid-${charge.id}`} className="min-w-56 rounded-lg border-2 border-ink p-3">
                                  <p id={`unpaid-${charge.id}`} className="text-sm font-semibold text-ink">{t("payments.markUnpaid.confirm", { name: charge.studentName, month: monthName })}</p>
                                  <label htmlFor={`unpaid-reason-${charge.id}`} className="mb-1.5 mt-3 block text-sm font-medium text-ink">{t("payments.markUnpaid.reason")}</label>
                                  <input id={`unpaid-reason-${charge.id}`} value={reason} onChange={(e) => setReason(e.target.value)} maxLength={UNPAID_REASON_MAX} className={inputCls} />
                                  <div className="mt-3 flex flex-wrap gap-2">
                                    <button type="button" className={btn.primary} disabled={busy || reason.trim().length < UNPAID_REASON_MIN} onClick={() => mark(charge, "unpaid")}>{busy ? <Spinner /> : t("payments.markUnpaid.yes")}</button>
                                    <button type="button" className={btn.ghost} disabled={busy} onClick={() => setAsking(null)}>{t("queue.confirm.cancel")}</button>
                                  </div>
                                </div>
                              )}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}
              <p className="mt-4 text-xs text-muted">{t("payments.note")}</p>
            </Card>

            <Card className="min-w-0 p-4 sm:p-5">
              <h2 id="payments-prices" className="text-base font-semibold text-ink">{t("payments.prices.title")}</h2>
              <div className="mt-2 overflow-x-auto">
                <table aria-labelledby="payments-prices" className="w-full text-sm">
                  <thead>
                    <tr className="border-b border-line text-left text-xs font-semibold uppercase tracking-wide text-muted">
                      <th scope="col" className={th}>{t("payments.col.roomType")}</th>
                      <th scope="col" className={cx(th, "text-right")}>{t("payments.col.rent")}</th>
                      <th scope="col" className={th}>{t("payments.col.action")}</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-line">
                    {board.rents.map((rent) => (
                      <tr key={rent.id}>
                        <th scope="row" className={cx(td, "break-words text-left font-medium text-ink")}>{rent.roomType}</th>
                        <td className={cx(td, "text-right tabular-nums", rent.cents === null && "font-semibold text-ink")}>
                          {rent.cents === null ? t("payments.prices.none") : money(rent.cents)}
                          {/* An amount nobody has set yet is the default one of the settings file, and says so ("Default amount"). */}
                          {rent.sample && <span className="mt-0.5 block text-xs font-semibold text-ink">{t("payments.prices.sampleTag")}</span>}
                        </td>
                        <td className={td}>
                          <button type="button" className={btn.secondary} disabled={busy} onClick={() => ask({ what: "rent", id: rent.id }, rent.cents === null || rent.sample ? "" : centsToText(rent.cents))}>{t("payments.prices.change")}</button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              {/* Setting a rent first asks, and says what happens to the charges that exist. */}
              {board.rents.filter((rent) => asking?.what === "rent" && asking.id === rent.id).map((rent) => (
                <form
                  key={rent.id} role="alertdialog" aria-labelledby="rent-confirm" className="mt-4 rounded-lg border-2 border-ink p-3"
                  onSubmit={(e) => { e.preventDefault(); if (!busy && typedCents !== null) saveRent(rent); }}
                >
                  <p id="rent-confirm" className="text-sm font-semibold text-ink">{t("payments.prices.confirm", { type: rent.roomType })}</p>
                  <p className="mt-1 text-sm text-ink-2">{t("payments.prices.confirm.note")}</p>
                  <label htmlFor="rent-amount" className="mb-1.5 mt-3 block text-sm font-medium text-ink">{t("payments.prices.label")}</label>
                  <input id="rent-amount" inputMode="decimal" autoFocus value={amount} onChange={(e) => setAmount(e.target.value)} maxLength={9} className={inputCls} aria-describedby="rent-hint" />
                  <p id="rent-hint" className="mt-1 text-xs text-muted">{t(amount.trim() && typedCents === null ? "payments.amount.invalid" : "payments.amount.hint")}</p>
                  <div className="mt-3 flex flex-wrap gap-2">
                    <button type="submit" className={btn.primary} disabled={busy || typedCents === null}>{busy ? <Spinner /> : t("payments.prices.yes")}</button>
                    <button type="button" className={btn.ghost} disabled={busy} onClick={() => setAsking(null)}>{t("queue.confirm.cancel")}</button>
                  </div>
                </form>
              ))}
              {board.rents.some((rent) => rent.sample) && <p className="mt-4 rounded-lg border border-line-strong bg-surface-2 px-3.5 py-2.5 text-sm text-ink-2">{t("payments.prices.sample")}</p>}
            </Card>
          </div>
        </div>
      )}

      {/* The fees for a replaced key (Group D, item 12): the warden makes them, the office marks them. */}
      <OfficeKeyFees />
      <OfficeFines />
    </AppShell>
  );
}
