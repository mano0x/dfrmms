"use client";
import { useCallback, useEffect, useState } from "react";
import { today } from "@/lib/accommodation";
import { useWords } from "@/lib/LanguageContext";
import { dateLocaleOf } from "@/lib/locale";
import type { MessageKey } from "@/lib/messages/en";
import { MOVE_OUT_REASON_MAX, MOVE_OUT_REASON_MIN, moveOutDateProblem, moveOutDayLabel, type OfficeMoveOut } from "@/lib/move-out";
import { askToMoveOut, confirmMoveOut, fetchMoveOuts, fetchMyMoveOut, refuseMoveOut, type MoveOutBoard as Board, type MyMoveOutState } from "@/lib/move-out-client";
import { momentLabel } from "@/lib/queue-words";
import { errorMessage } from "@/lib/reports";
import { Alert, Card, Spinner, btn, cx, inputCls } from "@/components/ui";

type Note = { tone: "success" | "error"; text: string } | null;

/**
 * "I am moving out", on the student's own profile (lib/move-out.ts). The
 * student gives the day; sending first asks. While a request waits, only
 * its state is shown. A refusal is shown with the reason of the office,
 * and a new request can be sent. A student without a room sees nothing.
 */
export function MoveOutCard() {
  const { t, locale } = useWords();
  const dates = dateLocaleOf(locale);
  const [state, setState] = useState<MyMoveOutState | null>(null);
  const [date, setDate] = useState("");
  const [asking, setAsking] = useState(false);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<Note>(null);

  const load = useCallback(() => fetchMyMoveOut().then(setState).catch(() => setNote({ tone: "error", text: t("moveout.loadError") })), [t]);
  useEffect(() => {
    load();
  }, [load]);

  if (!state) return note ? <Alert tone={note.tone}>{note.text}</Alert> : null;
  const { latest } = state;
  const waits = latest?.status === "waiting";
  if (!state.hasStay && !waits) return null;

  // The same rule as on the server, so a slip is shown before anything is sent.
  const problem = !date ? t("moveout.problem.date") : moveOutDateProblem(date, { startDate: date, endDate: state.stayEnds });

  const send = async () => {
    setBusy(true);
    setNote(null);
    try {
      await askToMoveOut(date);
      await load();
      setNote({ tone: "success", text: t("moveout.sent") });
      setDate("");
    } catch (err) {
      setNote({ tone: "error", text: errorMessage(err) });
    } finally {
      setBusy(false);
      setAsking(false);
    }
  };

  return (
    <Card className="p-5">
      <h2 className="text-base font-semibold text-ink">{t("moveout.title")}</h2>
      {note && <div className="mt-3"><Alert tone={note.tone}>{note.text}</Alert></div>}

      {waits && latest ? (
        <div className="mt-3 rounded-lg border-2 border-ink p-3">
          <p className="text-sm font-semibold text-ink">{t("moveout.waiting", { date: moveOutDayLabel(latest.moveOutDate, dates) })}</p>
          <p className="mt-1 text-sm text-ink-2">{t("moveout.waiting.note")}</p>
        </div>
      ) : (
        <>
          <p className="mt-2 text-sm text-ink-2">{t("moveout.lead")}</p>
          {latest?.status === "refused" && (
            <div className="mt-3 rounded-lg border border-line-strong bg-surface-2 p-3">
              <p className="text-sm font-semibold text-ink">{t("moveout.refused", { date: moveOutDayLabel(latest.moveOutDate, dates) })}</p>
              {latest.reason && <p className="mt-1 whitespace-pre-wrap break-words text-sm text-ink">{t("moveout.reason", { reason: latest.reason })}</p>}
              <p className="mt-1 text-sm text-ink-2">{t("moveout.again")}</p>
            </div>
          )}
          <form
            className="mt-4"
            onSubmit={(e) => {
              e.preventDefault();
              if (problem) setNote({ tone: "error", text: problem });
              else if (!busy) { setNote(null); setAsking(true); }
            }}
          >
            <label htmlFor="move-out-date" className="mb-1.5 block text-sm font-medium text-ink">{t("moveout.date")}</label>
            <input
              id="move-out-date" type="date" value={date} min={today()} max={state.stayEnds ?? undefined} className={inputCls} aria-describedby="move-out-hint"
              onChange={(e) => { setDate(e.target.value); setAsking(false); }}
            />
            <p id="move-out-hint" className="mt-1 text-xs text-ink-2">
              {state.stayEnds ? t("moveout.date.hint.ends", { date: moveOutDayLabel(state.stayEnds, dates) }) : t("moveout.date.hint.open")}
            </p>
            {!asking ? (
              <button type="submit" className={cx(btn.secondary, "mt-3")} disabled={busy}>{t("moveout.button")}</button>
            ) : (
              <div role="alertdialog" aria-labelledby="move-out-confirm" className="mt-3 rounded-lg border-2 border-ink p-3">
                <p id="move-out-confirm" className="text-sm font-semibold text-ink">{t("moveout.confirm", { date: moveOutDayLabel(date, dates) })}</p>
                <p className="mt-1 text-xs text-ink-2">{t("moveout.confirm.note")}</p>
                <div className="mt-3 flex flex-wrap gap-2">
                  <button type="button" autoFocus className={btn.primary} disabled={busy} onClick={send}>{busy ? <Spinner /> : t("moveout.yes")}</button>
                  <button type="button" className={btn.ghost} disabled={busy} onClick={() => setAsking(false)}>{t("queue.confirm.cancel")}</button>
                </div>
              </div>
            )}
          </form>
        </>
      )}
    </Card>
  );
}

/**
 * The office's block "Moving out" on the Requests page: the requests that
 * wait first. "Confirm" and "Refuse" both ask before anything is sent; a
 * refusal needs a reason. The server checks the role, the day and the
 * request again and writes who decided (lib/server/move-out.ts).
 */
export function MoveOutBoard() {
  const { t, locale } = useWords();
  const dates = dateLocaleOf(locale);
  const [board, setBoard] = useState<Board | null>(null);
  const [loadError, setLoadError] = useState(false);
  const [open, setOpen] = useState<{ id: string; action: "confirm" | "refuse" } | null>(null);
  const [reason, setReason] = useState("");
  const [asking, setAsking] = useState(false);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<Note>(null);

  const load = useCallback(() => fetchMoveOuts().then((answer) => { setBoard(answer); setLoadError(false); }).catch(() => setLoadError(true)), []);
  useEffect(() => {
    load();
  }, [load]);

  const requests = board?.requests ?? [];
  const nameOf = (r: OfficeMoveOut) => r.studentName ?? t("moveout.admin.unknown");
  const ready = reason.trim().length >= MOVE_OUT_REASON_MIN;
  const start = (id: string, action: "confirm" | "refuse") => { setOpen({ id, action }); setReason(""); setAsking(action === "confirm"); setNote(null); };

  const decide = async (r: OfficeMoveOut, action: "confirm" | "refuse") => {
    setBusy(true);
    setNote(null);
    try {
      const answer = action === "confirm" ? await confirmMoveOut(r.id) : await refuseMoveOut(r.id, reason);
      await load();
      setNote({ tone: "success", text: t(action === "refuse" ? "moveout.admin.done.refused" : answer.suspended ? "moveout.admin.done.confirmed" : "moveout.admin.done.notSuspended") });
      setOpen(null);
      setReason("");
    } catch (err) {
      setNote({ tone: "error", text: errorMessage(err) });
    } finally {
      setBusy(false);
      setAsking(false);
    }
  };

  return (
    <section aria-labelledby="move-out-list" className="mb-8">
      <h2 id="move-out-list" className="text-base font-semibold text-ink">{t("moveout.admin.title")}</h2>
      <p className="mt-1 text-sm text-ink-2">{t("moveout.admin.lead")}</p>
      {note && <div className="mt-3"><Alert tone={note.tone}>{note.text}</Alert></div>}
      {loadError && <div className="mt-3"><Alert tone="error">{t("moveout.admin.loadError")}</Alert></div>}

      {!board && !loadError ? (
        <p className="mt-3 flex items-center gap-2 text-sm text-ink-2"><Spinner /> {t("requests.loading")}</p>
      ) : requests.length === 0 ? (
        !loadError && <p className="mt-3 rounded-lg border border-line px-3.5 py-2.5 text-sm text-ink-2">{t("moveout.admin.empty")}</p>
      ) : (
        <>
          <p className="mt-3 text-sm font-semibold text-ink">{t("moveout.admin.count", { count: board?.waiting ?? 0 })}</p>
          <ul className="mt-2 space-y-3">
            {requests.map((r) => {
              const mine = open?.id === r.id ? open.action : null;
              const day = moveOutDayLabel(r.moveOutDate, dates);
              return (
                <li key={r.id}>
                  <Card className={cx("p-4 sm:p-5", r.status === "waiting" && "border-2 border-ink")}>
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <p className="text-sm text-ink-2"><span className="font-semibold text-ink">{nameOf(r)}</span> <span className="text-muted">· {r.place || t("requests.noRoom")}</span></p>
                      <p className={cx("text-sm", r.status === "waiting" ? "font-bold text-ink" : "font-medium text-ink-2")}>{t(`moveout.status.${r.status}` as MessageKey)}</p>
                    </div>
                    <p className="mt-2 text-base font-semibold text-ink">{t("moveout.admin.day", { date: day })}</p>
                    <p className="mt-1 text-xs text-muted">{t("moveout.admin.asked", { date: momentLabel(r.createdAt, dates) })}</p>
                    {r.status !== "waiting" && r.decidedAt && (
                      <p className="mt-1 text-xs text-muted">{t("moveout.admin.decidedBy", { name: r.decidedByName ?? t("role.badge.admin"), date: momentLabel(r.decidedAt, dates) })}</p>
                    )}
                    {r.reason && <p className="mt-2 whitespace-pre-wrap break-words rounded-lg border border-line-strong bg-surface-2 p-3 text-sm text-ink">{t("moveout.reason", { reason: r.reason })}</p>}

                    {r.status === "waiting" && !r.canConfirm && <p className="mt-2 text-sm text-ink-2">{t("moveout.admin.early", { date: day })}</p>}
                    {r.status === "waiting" && !mine && (
                      <div className="mt-3 flex flex-wrap gap-2">
                        <button type="button" className={btn.primary} disabled={busy || !r.canConfirm} onClick={() => start(r.id, "confirm")}>{t("moveout.admin.confirm")}</button>
                        <button type="button" className={btn.secondary} disabled={busy} onClick={() => start(r.id, "refuse")}>{t("moveout.admin.refuse")}</button>
                      </div>
                    )}

                    {/* Confirming asks for "yes" first: it ends the stay and suspends the account. */}
                    {r.status === "waiting" && mine === "confirm" && (
                      <div role="alertdialog" aria-labelledby={`move-out-yes-${r.id}`} className="mt-3 rounded-lg border-2 border-ink p-3">
                        <p id={`move-out-yes-${r.id}`} className="text-sm font-semibold text-ink">{t("moveout.admin.confirm.ask", { name: nameOf(r) })}</p>
                        <p className="mt-1 text-xs text-ink-2">{t("moveout.admin.confirm.note", { date: day })}</p>
                        <div className="mt-3 flex flex-wrap gap-2">
                          <button type="button" autoFocus className={btn.primary} disabled={busy} onClick={() => decide(r, "confirm")}>{busy ? <Spinner /> : t("moveout.admin.confirm.yes")}</button>
                          <button type="button" className={btn.ghost} disabled={busy} onClick={() => setOpen(null)}>{t("queue.confirm.cancel")}</button>
                        </div>
                      </div>
                    )}

                    {/* The reason is typed first; sending it asks for "yes". Nothing is sent before it. */}
                    {r.status === "waiting" && mine === "refuse" && (
                      <form
                        className="mt-3"
                        onSubmit={(e) => {
                          e.preventDefault();
                          if (ready && !busy) setAsking(true);
                        }}
                      >
                        <label htmlFor={`move-out-reason-${r.id}`} className="mb-1.5 block text-sm font-medium text-ink">{t("moveout.admin.reason")}</label>
                        <textarea
                          id={`move-out-reason-${r.id}`} value={reason} rows={3} maxLength={MOVE_OUT_REASON_MAX} className={cx(inputCls, "resize-y")} aria-describedby={`move-out-reason-hint-${r.id}`}
                          onChange={(e) => { setReason(e.target.value); setAsking(false); }}
                        />
                        <p id={`move-out-reason-hint-${r.id}`} className="mt-1 text-xs text-ink-2">{t("moveout.admin.reason.hint", { count: reason.length, max: MOVE_OUT_REASON_MAX })}</p>
                        {!asking ? (
                          <div className="mt-3 flex flex-wrap gap-2">
                            <button type="submit" className={btn.primary} disabled={busy || !ready}>{t("moveout.admin.refuse")}</button>
                            <button type="button" className={btn.ghost} disabled={busy} onClick={() => setOpen(null)}>{t("queue.confirm.cancel")}</button>
                          </div>
                        ) : (
                          <div role="alertdialog" aria-labelledby={`move-out-no-${r.id}`} className="mt-3 rounded-lg border-2 border-ink p-3">
                            <p id={`move-out-no-${r.id}`} className="text-sm font-semibold text-ink">{t("moveout.admin.refuse.ask", { name: nameOf(r) })}</p>
                            <p className="mt-1 text-xs text-ink-2">{t("moveout.admin.refuse.note")}</p>
                            <div className="mt-3 flex flex-wrap gap-2">
                              <button type="button" autoFocus className={btn.primary} disabled={busy} onClick={() => decide(r, "refuse")}>{busy ? <Spinner /> : t("moveout.admin.refuse.yes")}</button>
                              <button type="button" className={btn.ghost} disabled={busy} onClick={() => setAsking(false)}>{t("queue.confirm.cancel")}</button>
                            </div>
                          </div>
                        )}
                      </form>
                    )}
                  </Card>
                </li>
              );
            })}
          </ul>
        </>
      )}
    </section>
  );
}
