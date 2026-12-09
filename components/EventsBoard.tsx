"use client";
import { useCallback, useEffect, useState } from "react";
import { ConfirmAsk } from "@/components/ConfirmAsk";
import { EventForm } from "@/components/EventForm";
import { EVENT_REASON_MAX, EVENT_REASON_MIN, eventClock, groupForStaff, type EventAction, type StaffEvent } from "@/lib/dorm-events";
import { actOnEvent, fetchStaffEvents, type StaffEvents } from "@/lib/dorm-events-client";
import { guestDayLabel } from "@/lib/guests";
import { useWords } from "@/lib/LanguageContext";
import { dateLocaleOf } from "@/lib/locale";
import { errorMessage } from "@/lib/reports";
import { Alert, Card, PageHeader, Spinner, btn, cx, inputCls } from "@/components/ui";

type Asking = { id: string; action: "publish" | "refuse" | "cancel" } | null;

/**
 * The events board of staff (Group G, item 28): proposals that wait for an
 * answer, published events that have not ended, and what is over. The same
 * board serves the warden (their own dormitory) and the administrator
 * (every dormitory); the server decides which events each one gets.
 * Every change first asks; refusing and cancelling need a reason.
 */
export function EventsBoard({ role }: { role: "warden" | "admin" }) {
  const { t, locale } = useWords();
  const dates = dateLocaleOf(locale);
  const [board, setBoard] = useState<StaffEvents | null>(null);
  const [loadError, setLoadError] = useState(false);
  const [asking, setAsking] = useState<Asking>(null);
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<{ tone: "success" | "error"; text: string } | null>(null);

  const load = useCallback(() => fetchStaffEvents().then((answer) => { setBoard(answer); setLoadError(false); }).catch(() => setLoadError(true)), []);
  useEffect(() => {
    load();
  }, [load]);

  const ask = (next: Asking) => {
    setAsking(next);
    setReason("");
  };
  const act = async () => {
    if (!asking) return;
    setBusy(true);
    setNote(null);
    try {
      const body: EventAction = asking.action === "publish" ? { action: "publish" } : { action: asking.action, reason: reason.trim() };
      await actOnEvent(asking.id, body);
      setNote({ tone: "success", text: t(`dormEvents.${asking.action}.done`) });
    } catch (err) {
      setNote({ tone: "error", text: errorMessage(err) });
    } finally {
      await load();
      setBusy(false);
      ask(null);
    }
  };

  const groups = groupForStaff(board?.events ?? []);
  const when = (e: StaffEvent) => {
    const clock = eventClock(e);
    return t("dormEvents.when", { date: guestDayLabel(clock.date, dates), from: clock.from, until: clock.until });
  };
  const places = (e: StaffEvent) => (e.capacity === null ? t("dormEvents.places.free", { taken: e.taken }) : t("dormEvents.places.limit", { taken: e.taken, capacity: e.capacity }));
  const by = (e: StaffEvent) => t(e.proposedByRole === "student" ? "dormEvents.staff.by" : "dormEvents.staff.by.staff", { name: e.proposedBy ?? t("dormEvents.staff.by.unknown") });

  const card = (e: StaffEvent, strong: boolean) => (
    <li key={e.id}>
      <Card className={cx("p-4 sm:p-5", strong && "border-2 border-ink")}>
        <div className="flex flex-wrap items-start justify-between gap-2">
          <h3 className="min-w-0 break-words text-base font-semibold text-ink">{e.title}</h3>
          <span className="rounded-full border border-ink px-2.5 py-0.5 text-xs font-semibold text-ink">{t(`dormEvents.status.${e.status}`)}</span>
        </div>
        <p className="mt-1 text-sm text-ink-2">{when(e)}{role === "admin" && e.dormitory ? ` · ${e.dormitory}` : ""}</p>
        <p className="mt-1 text-sm text-ink-2">{t("dormEvents.where", { place: e.place })}</p>
        <p className="mt-2 whitespace-pre-wrap break-words text-sm text-ink">{e.description}</p>
        <p className="mt-2 text-xs text-ink-2">{by(e)} · {places(e)}</p>
        {e.reason && <p className="mt-2 whitespace-pre-wrap break-words text-sm text-ink-2">{t("dormEvents.reason", { reason: e.reason })}</p>}
        {asking?.id === e.id ? (
          <ConfirmAsk
            id={`event-ask-${e.id}`} busy={busy} onYes={act} onNo={() => ask(null)}
            question={t(`dormEvents.${asking.action}.confirm`, { title: e.title })}
            note={t(`dormEvents.${asking.action}.note`)} yes={t(`dormEvents.${asking.action}.yes`)}
            disabled={asking.action !== "publish" && reason.trim().length < EVENT_REASON_MIN}
          >
            {asking.action !== "publish" && (
              <div className="mt-3">
                <label htmlFor={`event-reason-${e.id}`} className="mb-1.5 block text-sm font-medium text-ink">{t(`dormEvents.${asking.action}.reason`)}</label>
                <textarea id={`event-reason-${e.id}`} autoFocus value={reason} onChange={(ev) => setReason(ev.target.value)} rows={2} maxLength={EVENT_REASON_MAX} className={cx(inputCls, "resize-y")} />
              </div>
            )}
          </ConfirmAsk>
        ) : e.status === "proposed" ? (
          <div className="mt-3 flex flex-wrap gap-2">
            <button type="button" className={btn.primary} disabled={busy} onClick={() => ask({ id: e.id, action: "publish" })}>{t("dormEvents.publish")}</button>
            <button type="button" className={btn.secondary} disabled={busy} onClick={() => ask({ id: e.id, action: "refuse" })}>{t("dormEvents.refuse")}</button>
          </div>
        ) : e.status === "published" && groups.coming.includes(e) ? (
          <button type="button" className={cx(btn.ghost, "mt-3")} disabled={busy} onClick={() => ask({ id: e.id, action: "cancel" })}>{t("dormEvents.cancel")}</button>
        ) : null}
      </Card>
    </li>
  );

  const section = (id: string, title: string, list: StaffEvent[], strong = false) => (
    <section aria-labelledby={id} className="mb-6">
      <h2 id={id} className="mb-3 text-base font-semibold text-ink">{title} ({list.length})</h2>
      {list.length === 0 ? <p className="text-sm text-ink-2">{t("dormEvents.staff.empty")}</p> : <ul className="space-y-3">{list.map((e) => card(e, strong))}</ul>}
    </section>
  );

  return (
    <>
      <PageHeader title={t("dormEvents.staff.title")} subtitle={t(role === "admin" ? "dormEvents.staff.lead.admin" : "dormEvents.staff.lead.warden")} />
      {note && <div className="mb-5"><Alert tone={note.tone}>{note.text}</Alert></div>}
      {loadError && <div className="mb-5"><Alert tone="error">{t("dormEvents.loadError")}</Alert></div>}
      <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_minmax(0,26rem)] lg:items-start">
        <div className="min-w-0">
          {!board && !loadError ? (
            <p className="flex items-center gap-2 text-sm text-ink-2"><Spinner /> {t("dormEvents.loading")}</p>
          ) : (
            <>
              {section("events-waiting", t("dormEvents.staff.waiting"), groups.waiting, true)}
              {section("events-coming", t("dormEvents.staff.coming"), groups.coming)}
              {section("events-past", t("dormEvents.staff.past"), groups.past)}
            </>
          )}
        </div>
        {board && board.dormitories.length > 0 && <EventForm mode="make" dormitories={board.dormitories} onSent={load} />}
      </div>
    </>
  );
}
