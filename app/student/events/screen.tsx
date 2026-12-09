"use client";
import { useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { ConfirmAsk } from "@/components/ConfirmAsk";
import { EventForm } from "@/components/EventForm";
import { useAuth } from "@/lib/AuthContext";
import { eventClock, type MyProposal, type StudentEvent } from "@/lib/dorm-events";
import { actOnEvent, fetchStudentEvents, type StudentEvents } from "@/lib/dorm-events-client";
import { guestDayLabel } from "@/lib/guests";
import { useWords } from "@/lib/LanguageContext";
import { dateLocaleOf } from "@/lib/locale";
import { errorMessage } from "@/lib/reports";
import { Alert, AppShell, Card, LoadingScreen, PageHeader, Spinner, btn, cx } from "@/components/ui";

type Asking = { id: string; title: string; action: "take" | "give-back" | "withdraw" } | null;

/**
 * The student's page "Events" (Group G, item 28): the published events of
 * the student's own dormitory with "Take a place" and "Give my place back",
 * the form to propose an event, and the student's own proposals with their
 * answers. Every change first asks. Which dormitory is the server's to
 * know (lib/server/dorm-events.ts); the page never sends it.
 */
export default function StudentEventsScreen() {
  const { user, role, loading, signOut } = useAuth();
  const router = useRouter();
  const { t, locale } = useWords();
  const dates = dateLocaleOf(locale);
  const [mine, setMine] = useState<StudentEvents | null>(null);
  const [loadError, setLoadError] = useState(false);
  const [asking, setAsking] = useState<Asking>(null);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<{ tone: "success" | "error"; text: string } | null>(null);

  useEffect(() => {
    if (!loading && (!user || role !== "student")) router.push("/");
  }, [user, role, loading, router]);

  const signedIn = !!user && role === "student";
  const load = useCallback(() => fetchStudentEvents().then((answer) => { setMine(answer); setLoadError(false); }).catch(() => setLoadError(true)), []);
  useEffect(() => {
    if (signedIn) load();
  }, [signedIn, load]);

  if (loading || !user || role !== "student") return <LoadingScreen label={t("dormEvents.loading")} />;

  const act = async () => {
    if (!asking) return;
    setBusy(true);
    setNote(null);
    try {
      await actOnEvent(asking.id, { action: asking.action });
      setNote({ tone: "success", text: t(asking.action === "take" ? "dormEvents.take.done" : asking.action === "give-back" ? "dormEvents.giveBack.done" : "dormEvents.withdraw.done") });
    } catch (err) {
      setNote({ tone: "error", text: errorMessage(err) });
    } finally {
      await load();
      setBusy(false);
      setAsking(null);
    }
  };

  const when = (e: { startsAt: string; endsAt: string }) => {
    const clock = eventClock(e);
    return t("dormEvents.when", { date: guestDayLabel(clock.date, dates), from: clock.from, until: clock.until });
  };
  const places = (e: StudentEvent) => (e.capacity === null ? t("dormEvents.places.free", { taken: e.taken }) : t("dormEvents.places.limit", { taken: e.taken, capacity: e.capacity }));
  const confirmOf = (a: NonNullable<Asking>) =>
    a.action === "take" ? { question: t("dormEvents.take.confirm", { title: a.title }), note: t("dormEvents.take.note"), yes: t("dormEvents.take.yes") }
      : a.action === "give-back" ? { question: t("dormEvents.giveBack.confirm", { title: a.title }), note: t("dormEvents.giveBack.note"), yes: t("dormEvents.giveBack.yes") }
        : { question: t("dormEvents.withdraw.confirm", { title: a.title }), note: t("dormEvents.withdraw.note"), yes: t("dormEvents.withdraw.yes") };
  const asker = (id: string) => asking?.id === id && <ConfirmAsk id={`event-confirm-${id}`} busy={busy} onYes={act} onNo={() => setAsking(null)} {...confirmOf(asking)} />;
  const events = mine?.events ?? [];
  const proposals = mine?.proposals ?? [];

  return (
    <AppShell role="student" name={user.name || user.email} onSignOut={() => signOut().then(() => router.push("/"))}>
      <PageHeader title={t("dormEvents.student.title")} subtitle={t("dormEvents.student.lead")} />
      {note && <div className="mb-5"><Alert tone={note.tone}>{note.text}</Alert></div>}
      {loadError && <div className="mb-5"><Alert tone="error">{t("dormEvents.loadError")}</Alert></div>}

      <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_minmax(0,26rem)] lg:items-start">
        <section aria-labelledby="events-list" className="min-w-0">
          <h2 id="events-list" className="mb-3 text-base font-semibold text-ink">{mine?.dormitory ? t("dormEvents.list.title", { dormitory: mine.dormitory }) : t("dormEvents.student.title")}</h2>
          {!mine && !loadError ? (
            <p className="flex items-center gap-2 text-sm text-ink-2"><Spinner /> {t("dormEvents.loading")}</p>
          ) : mine && !mine.hasRoom ? (
            <p className="rounded-lg border border-line-strong bg-surface-2 px-3.5 py-2.5 text-sm text-ink-2">{t("dormEvents.noRoom")}</p>
          ) : events.length === 0 ? (
            <Card className="px-6 py-12 text-center">
              <p className="font-semibold text-ink">{t("dormEvents.list.empty.title")}</p>
              <p className="mt-1 text-sm text-ink-2">{t("dormEvents.list.empty.body")}</p>
            </Card>
          ) : (
            <ul className="space-y-3">
              {events.map((e) => (
                <li key={e.id}>
                  <Card className={cx("p-4 sm:p-5", e.mine && "border-2 border-ink")}>
                    <h3 className="break-words text-base font-semibold text-ink">{e.title}</h3>
                    <p className="mt-1 text-sm text-ink-2">{when(e)}</p>
                    <p className="mt-1 text-sm text-ink-2">{t("dormEvents.where", { place: e.place })}</p>
                    <p className="mt-2 whitespace-pre-wrap break-words text-sm text-ink">{e.description}</p>
                    <p className="mt-2 text-xs text-ink-2">{places(e)}{e.capacity !== null && e.taken >= e.capacity ? ` · ${t("dormEvents.places.full")}` : ""}</p>
                    {e.mine && <p className="mt-2 text-sm font-bold text-ink">{t("dormEvents.mine")}</p>}
                    {asker(e.id) || (
                      <div className="mt-3 flex flex-wrap gap-2">
                        {e.canTake && <button type="button" className={btn.primary} disabled={busy} onClick={() => setAsking({ id: e.id, title: e.title, action: "take" })}>{t("dormEvents.take")}</button>}
                        {e.canGiveBack && <button type="button" className={btn.ghost} disabled={busy} onClick={() => setAsking({ id: e.id, title: e.title, action: "give-back" })}>{t("dormEvents.giveBack")}</button>}
                      </div>
                    )}
                  </Card>
                </li>
              ))}
            </ul>
          )}

          {proposals.length > 0 && (
            <section aria-labelledby="events-proposals" className="mt-8">
              <h2 id="events-proposals" className="mb-3 text-base font-semibold text-ink">{t("dormEvents.proposals.title")}</h2>
              <ul className="space-y-3">
                {proposals.map((p: MyProposal) => (
                  <li key={p.id}>
                    <Card className="p-4 sm:p-5">
                      <div className="flex flex-wrap items-start justify-between gap-2">
                        <h3 className="min-w-0 break-words text-base font-semibold text-ink">{p.title}</h3>
                        <span className="rounded-full border border-ink px-2.5 py-0.5 text-xs font-semibold text-ink">{t(`dormEvents.status.${p.status}`)}</span>
                      </div>
                      <p className="mt-1 text-sm text-ink-2">{when(p)}</p>
                      {p.reason && <p className="mt-2 whitespace-pre-wrap break-words rounded-lg border-2 border-ink p-3 text-sm text-ink">{t("dormEvents.reason", { reason: p.reason })}</p>}
                      {p.canWithdraw && (asker(p.id) || (
                        <button type="button" className={cx(btn.ghost, "mt-3")} disabled={busy} onClick={() => setAsking({ id: p.id, title: p.title, action: "withdraw" })}>{t("dormEvents.withdraw")}</button>
                      ))}
                    </Card>
                  </li>
                ))}
              </ul>
            </section>
          )}
        </section>

        {mine?.hasRoom && <EventForm mode="propose" onSent={load} />}
      </div>
    </AppShell>
  );
}
