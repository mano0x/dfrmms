"use client";
import { useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { ConfirmAsk } from "@/components/ConfirmAsk";
import { useAuth } from "@/lib/AuthContext";
import { useWords } from "@/lib/LanguageContext";
import { GUEST_REASON_MAX, GUEST_REASON_MIN, groupForWarden, guestDayLabel, type GuestAction, type WardenGuest } from "@/lib/guests";
import { actOnGuest, fetchGuestBoard, type GuestBoard } from "@/lib/guests-client";
import { dateLocaleOf } from "@/lib/locale";
import type { MessageKey } from "@/lib/messages/en";
import { momentLabel } from "@/lib/queue-words";
import { errorMessage } from "@/lib/reports";
import { Alert, AppShell, Card, LoadingScreen, PageHeader, Spinner, btn, cx, inputCls } from "@/components/ui";

type Note = { tone: "success" | "error"; text: string } | null;
type Act = "approve" | "refuse" | "check-in" | "check-out";
type Asking = { id: string; action: Act } | null;

const WORDS: Record<Act, { button: MessageKey; confirm: MessageKey; yes: MessageKey; done: MessageKey }> = {
  approve: { button: "guests.approve", confirm: "guests.approve.confirm", yes: "guests.approve.yes", done: "guests.done.approved" },
  refuse: { button: "guests.refuse", confirm: "guests.refuse.confirm", yes: "guests.refuse.yes", done: "guests.done.refused" },
  "check-in": { button: "guests.checkin", confirm: "guests.checkin.confirm", yes: "guests.checkin.yes", done: "guests.done.checkedIn" },
  "check-out": { button: "guests.checkout", confirm: "guests.checkout.confirm", yes: "guests.checkout.yes", done: "guests.done.checkedOut" },
};

/**
 * The warden's page "Guests" (Group D, item 11): the visits of the
 * warden's own dormitory in groups. What waits for an answer; who is in
 * the building now; who is expected today; later visits; what is over.
 *
 * The rule of the door is the server's (lib/guests.ts): only a visit that
 * is approved for today can be checked in, so "Check in" is offered only
 * there. Every change first asks; a refusal needs a reason.
 */
export default function WardenGuestsScreen() {
  const { user, role, loading, signOut } = useAuth();
  const router = useRouter();
  const { t, locale } = useWords();
  const dates = dateLocaleOf(locale);
  const [board, setBoard] = useState<GuestBoard | null>(null);
  const [loadError, setLoadError] = useState(false);
  const [asking, setAsking] = useState<Asking>(null);
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<Note>(null);

  useEffect(() => {
    if (!loading && (!user || role !== "warden")) router.push("/");
  }, [user, role, loading, router]);

  const signedIn = !!user && role === "warden";
  const load = useCallback(() => fetchGuestBoard().then((answer) => { setBoard(answer); setLoadError(false); }).catch(() => setLoadError(true)), []);
  useEffect(() => {
    if (signedIn) load();
  }, [signedIn, load]);

  if (loading || !user || role !== "warden") return <LoadingScreen label={t("guests.loading")} />;

  const ask = (id: string, action: Act) => {
    setAsking({ id, action });
    setReason("");
    setNote(null);
  };
  const act = async () => {
    if (!asking) return;
    setBusy(true);
    setNote(null);
    try {
      const body: GuestAction = asking.action === "refuse" ? { action: "refuse", reason: reason.trim() } : { action: asking.action };
      await actOnGuest(asking.id, body);
      await load();
      setNote({ tone: "success", text: t(WORDS[asking.action].done) });
    } catch (err) {
      setNote({ tone: "error", text: errorMessage(err) });
      await load();
    } finally {
      setBusy(false);
      setAsking(null);
    }
  };

  const groups = board ? groupForWarden(board.visits, board.today) : null;
  const statusOf = (v: WardenGuest): string => {
    if (v.checkedOutAt) return t("guests.status.left", { time: momentLabel(v.checkedOutAt, dates) });
    if (v.checkedInAt) return t("guests.status.inside", { time: momentLabel(v.checkedInAt, dates) });
    if (v.status === "waiting-roommate") return t("guests.board.status.roommates");
    if (v.status === "waiting-warden") return t("guests.status.waiting-warden");
    if (v.status === "refused") return t(v.refusedBy === "roommate" ? "guests.status.refused.roommate" : "guests.status.refused.warden");
    if (v.status === "cancelled") return t("guests.status.cancelled");
    return board && v.visitDate < board.today ? t("guests.status.missed") : t("guests.status.approved");
  };

  const row = (v: WardenGuest, actions: Act[]) => (
    <li key={v.id}>
      <Card className={cx("p-4 sm:p-5", v.late && "border-2 border-ink")}>
        <div className="flex flex-wrap items-start justify-between gap-2">
          <h3 className="min-w-0 break-words text-base font-semibold text-ink">{v.guestName}</h3>
          {v.overnight && <span className="rounded-full border border-ink px-2.5 py-0.5 text-xs font-semibold text-ink">{t("guests.overnight.tag")}</span>}
        </div>
        <p className="mt-1 break-words text-sm text-ink">{t("guests.board.host", { host: v.hostName ?? t("guests.board.unknownHost"), place: v.place })}</p>
        <p className="mt-1 text-sm text-ink-2">{t(v.overnight ? "guests.when.overnight" : "guests.when.day", { date: guestDayLabel(v.visitDate, dates), from: v.from, until: v.until })}</p>
        <p className="mt-2 text-sm font-medium text-ink-2">{statusOf(v)}</p>
        {v.late && <p className="mt-1 text-sm font-bold text-ink">{t("guests.late", { time: v.until })}</p>}
        {v.reason && <p className="mt-2 whitespace-pre-wrap break-words text-sm text-ink-2">{t("guests.reason", { reason: v.reason })}</p>}
        {actions.length > 0 && (
          asking?.id === v.id ? (
            <ConfirmAsk
              id={`guest-act-${v.id}`} busy={busy} onYes={act} onNo={() => setAsking(null)}
              question={t(WORDS[asking.action].confirm, { name: v.guestName })} yes={t(WORDS[asking.action].yes)}
              disabled={asking.action === "refuse" && reason.trim().length < GUEST_REASON_MIN}
            >
              {asking.action === "refuse" && (
                <div className="mt-3">
                  <label htmlFor={`guest-reason-${v.id}`} className="mb-1.5 block text-sm font-medium text-ink">{t("guests.refuse.reason")}</label>
                  <textarea id={`guest-reason-${v.id}`} autoFocus value={reason} onChange={(e) => setReason(e.target.value)} rows={2} maxLength={GUEST_REASON_MAX} className={cx(inputCls, "resize-y")} />
                </div>
              )}
            </ConfirmAsk>
          ) : (
            <div className="mt-3 flex flex-wrap gap-2">
              {actions.map((action, index) => (
                <button key={action} type="button" className={index === 0 ? btn.primary : btn.secondary} disabled={busy} onClick={() => ask(v.id, action)}>{t(WORDS[action].button)}</button>
              ))}
            </div>
          )
        )}
      </Card>
    </li>
  );

  const group = (id: string, title: string, list: WardenGuest[], actions: Act[], always: boolean) =>
    (always || list.length > 0) && (
      <section aria-labelledby={id} className="mb-7">
        <h2 id={id} className="mb-3 text-base font-semibold text-ink">{title}</h2>
        {list.length === 0 ? <p className="text-sm text-ink-2">{t("guests.board.none")}</p> : <ul className="grid gap-3 lg:grid-cols-2">{list.map((v) => row(v, actions))}</ul>}
      </section>
    );

  return (
    <AppShell role="warden" name={user.name || user.email} onSignOut={() => signOut().then(() => router.push("/"))}>
      <PageHeader title={t("guests.board.title")} subtitle={board ? t("guests.board.lead", { dormitory: board.dormitory }) : undefined} />

      {note && <div className="mb-5"><Alert tone={note.tone}>{note.text}</Alert></div>}
      {loadError && <div className="mb-5"><Alert tone="error">{t("guests.loadError")}</Alert></div>}

      {!groups ? (
        !loadError && <p className="flex items-center gap-2 text-sm text-ink-2"><Spinner /> {t("guests.loading")}</p>
      ) : (
        <>
          {group("guests-waiting", t("guests.board.waiting", { count: groups.waiting.length }), groups.waiting, ["approve", "refuse"], true)}
          {group("guests-inside", t("guests.board.inside", { count: groups.inside.length }), groups.inside, ["check-out"], true)}
          {group("guests-today", t("guests.board.today", { count: groups.today.length }), groups.today, ["check-in"], true)}
          {group("guests-upcoming", t("guests.board.upcoming", { count: groups.upcoming.length }), groups.upcoming, [], false)}
          {group("guests-past", t("guests.board.past"), groups.past, [], false)}
        </>
      )}
    </AppShell>
  );
}
