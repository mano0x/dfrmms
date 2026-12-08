"use client";
import { useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { ConfirmAsk } from "@/components/ConfirmAsk";
import { today } from "@/lib/accommodation";
import { useAuth } from "@/lib/AuthContext";
import { useWords } from "@/lib/LanguageContext";
import { GUEST_DAYS_AHEAD, GUEST_NAME_MAX, GUEST_NAME_MIN, guestDayLabel, isTime, plusDays, type MyGuest } from "@/lib/guests";
import { actOnGuest, fetchMyGuests, registerGuest, type MyGuests } from "@/lib/guests-client";
import { dateLocaleOf } from "@/lib/locale";
import { momentLabel } from "@/lib/queue-words";
import { errorMessage } from "@/lib/reports";
import { Alert, AppShell, Card, Field, LoadingScreen, PageHeader, Spinner, btn, cx, inputCls } from "@/components/ui";

type Note = { tone: "success" | "error"; text: string } | null;
type Asking = { id: string; action: "agree" | "disagree" | "cancel" } | null;
const EMPTY = { guestName: "", date: "", from: "", until: "", overnight: false };

/**
 * The student's page "Guests" (Group D, item 11): a form to register a
 * guest before the visit, the overnight guests of roommates the student
 * is asked about, and the student's own guests with the answers.
 *
 * Every change first asks. The form sends only the guest's name, the day
 * and the times: who the host is, where they live and who the roommates
 * are is the server's to know (lib/server/guests.ts).
 */
export default function MyGuestsScreen() {
  const { user, role, loading, signOut } = useAuth();
  const router = useRouter();
  const { t, locale } = useWords();
  const dates = dateLocaleOf(locale);
  const [mine, setMine] = useState<MyGuests | null>(null);
  const [loadError, setLoadError] = useState(false);
  const [form, setForm] = useState(EMPTY);
  const [sending, setSending] = useState(false);
  const [asking, setAsking] = useState<Asking>(null);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<Note>(null);

  useEffect(() => {
    if (!loading && (!user || role !== "student")) router.push("/");
  }, [user, role, loading, router]);

  const signedIn = !!user && role === "student";
  const load = useCallback(() => fetchMyGuests().then((answer) => { setMine(answer); setLoadError(false); }).catch(() => setLoadError(true)), []);
  useEffect(() => {
    if (signedIn) load();
  }, [signedIn, load]);

  if (loading || !user || role !== "student") return <LoadingScreen label={t("guests.loading")} />;

  const set = <K extends keyof typeof EMPTY>(key: K, value: (typeof EMPTY)[K]) => {
    setForm((current) => ({ ...current, [key]: value }));
    setSending(false);
  };
  const on = today();
  // The same checks as the server, so that "Register guest" is offered only for a visit the server can take.
  const ready = form.guestName.trim().length >= GUEST_NAME_MIN && !!form.date && isTime(form.from) && isTime(form.until) && (form.overnight || form.until > form.from);
  const roommates = mine?.roommates ?? 0;
  const when = (v: { visitDate: string; from: string; until: string; overnight?: boolean }, overnight: boolean) =>
    t(overnight ? "guests.when.overnight" : "guests.when.day", { date: guestDayLabel(v.visitDate, dates), from: v.from, until: v.until });

  const send = async () => {
    setBusy(true);
    setNote(null);
    try {
      const made = await registerGuest({ ...form, guestName: form.guestName.trim() });
      await load();
      setForm(EMPTY);
      setNote({ tone: "success", text: t(made.status === "waiting-roommate" ? "guests.done.sent.roommates" : "guests.done.sent.warden") });
    } catch (err) {
      setNote({ tone: "error", text: errorMessage(err) });
    } finally {
      setBusy(false);
      setSending(false);
    }
  };

  const act = async () => {
    if (!asking) return;
    setBusy(true);
    setNote(null);
    try {
      await actOnGuest(asking.id, { action: asking.action });
      await load();
      setNote({ tone: "success", text: t(asking.action === "agree" ? "guests.done.agreed" : asking.action === "disagree" ? "guests.done.disagreed" : "guests.done.cancelled") });
    } catch (err) {
      setNote({ tone: "error", text: errorMessage(err) });
      await load();
    } finally {
      setBusy(false);
      setAsking(null);
    }
  };

  const statusOf = (v: MyGuest): string => {
    if (v.checkedOutAt) return t("guests.status.left", { time: momentLabel(v.checkedOutAt, dates) });
    if (v.checkedInAt) return t("guests.status.inside", { time: momentLabel(v.checkedInAt, dates) });
    if (v.status === "waiting-roommate") return t("guests.status.waiting-roommate", { count: v.waitingFor });
    if (v.status === "waiting-warden") return t("guests.status.waiting-warden");
    if (v.status === "refused") return t(v.refusedBy === "roommate" ? "guests.status.refused.roommate" : "guests.status.refused.warden");
    if (v.status === "cancelled") return t("guests.status.cancelled");
    return v.visitDate < on ? t("guests.status.missed") : t("guests.status.approved");
  };
  const waits = (v: MyGuest) => v.status === "waiting-roommate" || v.status === "waiting-warden" || (v.status === "approved" && !v.checkedOutAt && v.visitDate >= on);
  const visits = mine?.visits ?? [];
  const asked = mine?.asked ?? [];

  return (
    <AppShell role="student" name={user.name || user.email} onSignOut={() => signOut().then(() => router.push("/"))}>
      <PageHeader title={t("guests.my.title")} subtitle={t("guests.my.lead")} />

      {note && <div className="mb-5"><Alert tone={note.tone}>{note.text}</Alert></div>}
      {loadError && <div className="mb-5"><Alert tone="error">{t("guests.loadError")}</Alert></div>}

      {asked.length > 0 && (
        <section aria-labelledby="guests-asked" className="mb-6">
          <h2 id="guests-asked" className="mb-3 text-base font-semibold text-ink">{t("guests.asked.title")}</h2>
          <ul className="space-y-3">
            {asked.map((a) => (
              <li key={a.id}>
                <Card className="border-2 border-ink p-4 sm:p-5">
                  <p className="break-words text-sm font-semibold text-ink">{t("guests.asked.line", { host: a.hostName ?? t("guests.asked.unknownHost"), name: a.guestName })}</p>
                  <p className="mt-1 text-sm text-ink-2">{when(a, true)}</p>
                  {asking?.id === a.id && asking.action !== "cancel" ? (
                    <ConfirmAsk
                      id={`guest-ask-${a.id}`} busy={busy} onYes={act} onNo={() => setAsking(null)}
                      question={t(asking.action === "agree" ? "guests.agree.confirm" : "guests.disagree.confirm")}
                      note={asking.action === "disagree" ? t("guests.disagree.note") : undefined}
                      yes={t(asking.action === "agree" ? "guests.agree.yes" : "guests.disagree.yes")}
                    />
                  ) : (
                    <div className="mt-3 flex flex-wrap gap-2">
                      <button type="button" className={btn.primary} disabled={busy} onClick={() => setAsking({ id: a.id, action: "agree" })}>{t("guests.agree")}</button>
                      <button type="button" className={btn.secondary} disabled={busy} onClick={() => setAsking({ id: a.id, action: "disagree" })}>{t("guests.disagree")}</button>
                    </div>
                  )}
                </Card>
              </li>
            ))}
          </ul>
        </section>
      )}

      <div className="grid gap-5 lg:grid-cols-[minmax(0,26rem)_minmax(0,1fr)] lg:items-start">
        <Card className="p-5">
          <h2 className="text-base font-semibold text-ink">{t("guests.new")}</h2>
          {mine && !mine.hasRoom ? (
            <p className="mt-3 rounded-lg border border-line-strong bg-surface-2 px-3.5 py-2.5 text-sm text-ink-2">{t("guests.noRoom")}</p>
          ) : (
            <form
              className="mt-4 grid gap-4"
              onSubmit={(e) => {
                e.preventDefault();
                if (ready && !busy) setSending(true);
              }}
            >
              <Field label={t("guests.field.name")} required htmlFor="guest-name">
                <input id="guest-name" value={form.guestName} onChange={(e) => set("guestName", e.target.value)} maxLength={GUEST_NAME_MAX} autoComplete="off" className={inputCls} />
              </Field>
              <Field label={t("guests.field.date")} required htmlFor="guest-date" hint={t("guests.field.date.hint", { days: GUEST_DAYS_AHEAD })}>
                <input id="guest-date" type="date" value={form.date} min={on} max={plusDays(on, GUEST_DAYS_AHEAD)} onChange={(e) => set("date", e.target.value)} className={inputCls} />
              </Field>
              <div className="grid grid-cols-2 gap-3">
                <Field label={t("guests.field.from")} required htmlFor="guest-from">
                  <input id="guest-from" type="time" value={form.from} onChange={(e) => set("from", e.target.value)} className={inputCls} />
                </Field>
                <Field label={t(form.overnight ? "guests.field.until.next" : "guests.field.until")} required htmlFor="guest-until">
                  <input id="guest-until" type="time" value={form.until} onChange={(e) => set("until", e.target.value)} className={inputCls} />
                </Field>
              </div>
              <label className="flex items-start gap-2.5 text-sm text-ink">
                <input type="checkbox" checked={form.overnight} onChange={(e) => set("overnight", e.target.checked)} className="mt-0.5 h-4 w-4 accent-black" />
                <span className="font-medium">{t("guests.field.overnight")}</span>
              </label>
              {form.overnight && mine && (
                <p className="-mt-2 text-xs text-ink-2">{roommates > 0 ? t("guests.overnight.note.roommates", { count: roommates }) : t("guests.overnight.note.alone")}</p>
              )}
              <p className="-mt-1 text-xs text-ink-2">{t("guests.privacy")}</p>

              {!sending ? (
                <button type="submit" className={btn.primary} disabled={busy || !ready || !mine}>{t("guests.send")}</button>
              ) : (
                <ConfirmAsk
                  id="guest-confirm" busy={busy} onYes={send} onNo={() => setSending(false)}
                  question={t("guests.send.confirm", { name: form.guestName.trim(), date: guestDayLabel(form.date, dates) })}
                  note={t("guests.send.confirm.note")} yes={t("guests.send.yes")}
                />
              )}
            </form>
          )}
        </Card>

        <section aria-labelledby="my-guests" className="min-w-0">
          <h2 id="my-guests" className="mb-3 text-base font-semibold text-ink">{t("guests.my.list")}</h2>
          {!mine && !loadError ? (
            <p className="flex items-center gap-2 text-sm text-ink-2"><Spinner /> {t("guests.loading")}</p>
          ) : visits.length === 0 ? (
            <Card className="px-6 py-12 text-center">
              <p className="font-semibold text-ink">{t("guests.my.empty.title")}</p>
              <p className="mt-1 text-sm text-ink-2">{t("guests.my.empty.body")}</p>
            </Card>
          ) : (
            <ul className="space-y-3">
              {visits.map((v) => (
                <li key={v.id}>
                  <Card className="p-4 sm:p-5">
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <h3 className="min-w-0 break-words text-base font-semibold text-ink">{v.guestName}</h3>
                      {v.overnight && <span className="rounded-full border border-ink px-2.5 py-0.5 text-xs font-semibold text-ink">{t("guests.overnight.tag")}</span>}
                    </div>
                    <p className="mt-1 text-sm text-ink-2">{when(v, v.overnight)}</p>
                    <p className={cx("mt-2 text-sm", waits(v) ? "font-bold text-ink" : "font-medium text-ink-2")}>{statusOf(v)}</p>
                    {v.reason && <p className="mt-2 whitespace-pre-wrap break-words rounded-lg border-2 border-ink p-3 text-sm text-ink">{t("guests.reason", { reason: v.reason })}</p>}
                    {v.canCancel && v.visitDate >= on && (
                      asking?.id === v.id && asking.action === "cancel" ? (
                        <ConfirmAsk id={`guest-cancel-${v.id}`} busy={busy} onYes={act} onNo={() => setAsking(null)} question={t("guests.cancel.confirm")} note={t("guests.cancel.note")} yes={t("guests.cancel.yes")} />
                      ) : (
                        <button type="button" className={cx(btn.ghost, "mt-3")} disabled={busy} onClick={() => setAsking({ id: v.id, action: "cancel" })}>{t("guests.cancel")}</button>
                      )
                    )}
                  </Card>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>
    </AppShell>
  );
}
