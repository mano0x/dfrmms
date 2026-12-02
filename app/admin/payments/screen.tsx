"use client";
import { useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { useAuth } from "@/lib/AuthContext";
import { useWords } from "@/lib/LanguageContext";
import { dateLocaleOf } from "@/lib/locale";
import { UNPAID_REASON_MAX, UNPAID_REASON_MIN, dayLabel, isMonth, moneyLabel, monthLabel, monthOf, type ChargeLine, type Month } from "@/lib/payments";
import { createRentCharges, fetchPayments, markChargePaid, markChargeUnpaid, type PaymentsBoard } from "@/lib/payments-client";
import { momentLabel } from "@/lib/queue-words";
import { errorMessage } from "@/lib/reports";
import { Alert, AppShell, Card, LoadingScreen, PageHeader, Spinner, btn, cx, inputCls, selectInlineCls } from "@/components/ui";

type Note = { tone: "success" | "error"; text: string } | null;
/** Which question is open: creating the charges of the month, or marking one charge. */
type Asking = null | { what: "create" } | { what: "paid" | "unpaid"; id: string };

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
 * decides who is charged and how much (lib/server/payments.ts), from the
 * rent in the settings file, and writes every mark to the security event
 * log. What the prototype shows beyond this is listed in docs/later.md.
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
  const ask = (next: Asking) => {
    setNote(null);
    setReason("");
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
  const monthName = monthLabel(month, dates);
  /** The state of a charge in words, as the prototype writes it. */
  const stateWords = (charge: ChargeLine): string => {
    if (charge.state === "paid") return t("payments.state.paid", { date: charge.paidAt ? momentLabel(charge.paidAt, dates).split(",")[0] : "" });
    if (charge.state === "overdue") return t(charge.daysOverdue === 1 ? "payments.state.overdue.one" : "payments.state.overdue.many", { days: charge.daysOverdue });
    return t("payments.state.due", { date: dayLabel(charge.dueDate, dates) });
  };
  const totals = board?.totals;
  const tiles = totals
    ? [
        { label: t("payments.card.expected"), value: money(totals.expectedCents), note: t("payments.card.charges", { count: totals.charges }), strong: false },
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
                        const question = asking && asking.what !== "create" && asking.id === charge.id ? asking.what : null;
                        return (
                          <tr key={charge.id} className={cx(charge.state === "overdue" && "bg-surface-2")}>
                            <th scope="row" className={cx(td, "break-words text-left font-semibold text-ink")}>{charge.studentName || t("payments.student.unknown")}</th>
                            <td className={cx(td, "break-words")}>{charge.place}</td>
                            <td className={cx(td, "break-words")}>{charge.roomType}</td>
                            <td className={cx(td, "text-right tabular-nums")}>{money(charge.amountCents)}</td>
                            <td className={cx(td, charge.state === "due" ? "text-ink-2" : "font-semibold text-ink")}>{stateWords(charge)}</td>
                            <td className={td}>
                              {!question && charge.state !== "paid" && <button type="button" className={btn.primary} disabled={busy} onClick={() => ask({ what: "paid", id: charge.id })}>{t("payments.markPaid")}</button>}
                              {!question && charge.state === "paid" && <button type="button" className={cx(btn.ghost, "underline underline-offset-4")} disabled={busy} onClick={() => ask({ what: "unpaid", id: charge.id })}>{t("payments.markUnpaid")}</button>}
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
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-line">
                    {board.rents.map((rent) => (
                      <tr key={rent.roomType}>
                        <th scope="row" className={cx(td, "break-words text-left font-medium text-ink")}>{rent.roomType}</th>
                        <td className={cx(td, "text-right tabular-nums", rent.cents === null && "font-semibold text-ink")}>{rent.cents === null ? t("payments.prices.none") : money(rent.cents)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <p className="mt-4 rounded-lg border border-line-strong bg-surface-2 px-3.5 py-2.5 text-sm text-ink-2">{t("payments.prices.sample")}</p>
            </Card>
          </div>
        </div>
      )}
    </AppShell>
  );
}
