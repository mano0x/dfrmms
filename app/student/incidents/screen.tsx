"use client";
import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ConfirmAsk } from "@/components/ConfirmAsk";
import { useAuth } from "@/lib/AuthContext";
import { useWords } from "@/lib/LanguageContext";
import { INCIDENT_REPLY_MAX, INCIDENT_REPLY_MIN, incidentDayLabel } from "@/lib/incidents";
import { fetchMyIncidents, replyToIncident, type MyIncidents } from "@/lib/incidents-client";
import { dateLocaleOf } from "@/lib/locale";
import { momentLabel } from "@/lib/queue-words";
import { errorMessage } from "@/lib/reports";
import { Alert, AppShell, Card, LoadingScreen, PageHeader, Spinner, btn, cx, inputCls } from "@/components/ui";

type Note = { tone: "success" | "error"; text: string } | null;

/**
 * The student's page "Incidents" (Group D, item 13): what the warden
 * recorded about the student, and the student's replies. The server sends
 * only the incidents that name this student, without the names of other
 * students and with the student's own replies only
 * (lib/server/incidents.ts).
 *
 * Sending a reply first asks, because a reply cannot be changed or taken
 * back.
 */
export default function MyIncidentsScreen() {
  const { user, role, loading, signOut } = useAuth();
  const router = useRouter();
  const { t, locale } = useWords();
  const dates = dateLocaleOf(locale);
  const [mine, setMine] = useState<MyIncidents | null>(null);
  const [loadError, setLoadError] = useState(false);
  const [texts, setTexts] = useState<Record<string, string>>({});
  const [asking, setAsking] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<Note>(null);

  useEffect(() => {
    if (!loading && (!user || role !== "student")) router.push("/");
  }, [user, role, loading, router]);

  const signedIn = !!user && role === "student";
  const load = useCallback(() => fetchMyIncidents().then((answer) => { setMine(answer); setLoadError(false); }).catch(() => setLoadError(true)), []);
  useEffect(() => {
    if (signedIn) load();
  }, [signedIn, load]);

  if (loading || !user || role !== "student") return <LoadingScreen label={t("incidents.loading")} />;

  const send = async (id: string) => {
    setBusy(true);
    setNote(null);
    try {
      await replyToIncident(id, (texts[id] ?? "").trim());
      await load();
      setTexts((current) => ({ ...current, [id]: "" }));
      setNote({ tone: "success", text: t("incidents.done.replied") });
    } catch (err) {
      setNote({ tone: "error", text: errorMessage(err) });
    } finally {
      setBusy(false);
      setAsking(null);
    }
  };
  const incidents = mine?.incidents ?? [];

  return (
    <AppShell role="student" name={user.name || user.email} onSignOut={() => signOut().then(() => router.push("/"))}>
      <PageHeader title={t("incidents.my.title")} subtitle={t("incidents.my.lead")} action={<Link href="/student/profile" className={btn.ghost}>{t("incidents.my.back")}</Link>} />

      {note && <div className="mb-5"><Alert tone={note.tone}>{note.text}</Alert></div>}
      {loadError && <div className="mb-5"><Alert tone="error">{t("incidents.loadError")}</Alert></div>}

      <div className="mx-auto max-w-2xl">
        {!mine && !loadError ? (
          <p className="flex items-center gap-2 text-sm text-ink-2"><Spinner /> {t("incidents.loading")}</p>
        ) : incidents.length === 0 ? (
          <Card className="px-6 py-12 text-center">
            <p className="font-semibold text-ink">{t("incidents.my.empty.title")}</p>
            <p className="mt-1 text-sm text-ink-2">{t("incidents.my.empty.body")}</p>
          </Card>
        ) : (
          <ul className="space-y-4">
            {incidents.map((incident) => {
              const text = texts[incident.id] ?? "";
              const ready = text.trim().length >= INCIDENT_REPLY_MIN;
              return (
                <li key={incident.id}>
                  <Card className="p-4 sm:p-5">
                    <div className="flex flex-wrap items-baseline justify-between gap-2">
                      <h2 className="min-w-0 break-words text-base font-semibold text-ink">{incident.place}</h2>
                      <p className="text-sm font-medium text-ink-2">{incidentDayLabel(incident.happenedOn, dates)}</p>
                    </div>
                    {incident.others > 0 && <p className="mt-1 text-xs text-ink-2">{t("incidents.my.others", { count: incident.others })}</p>}
                    <p className="mt-3 text-xs font-semibold uppercase tracking-wide text-muted">{t("incidents.what")}</p>
                    <p className="mt-1 whitespace-pre-wrap break-words text-sm text-ink">{incident.what}</p>
                    <p className="mt-3 text-xs font-semibold uppercase tracking-wide text-muted">{t("incidents.action")}</p>
                    <p className="mt-1 whitespace-pre-wrap break-words text-sm text-ink">{incident.action}</p>
                    <p className="mt-2 text-xs text-muted">{t("incidents.my.recorded", { date: momentLabel(incident.createdAt, dates) })}</p>

                    {incident.myReplies.length > 0 && (
                      <ul className="mt-3 space-y-2">
                        {incident.myReplies.map((reply) => (
                          <li key={reply.id} className="rounded-lg border-2 border-ink p-3">
                            <p className="text-sm font-semibold text-ink">{t("incidents.my.reply")}</p>
                            <p className="mt-1 whitespace-pre-wrap break-words text-sm text-ink">{reply.text}</p>
                            <p className="mt-1 text-xs text-muted">{momentLabel(reply.createdAt, dates)}</p>
                          </li>
                        ))}
                      </ul>
                    )}

                    {incident.repliesLeft === 0 ? (
                      <p className="mt-3 text-sm text-ink-2">{t("incidents.my.noMore")}</p>
                    ) : (
                      <form
                        className="mt-4"
                        onSubmit={(e) => {
                          e.preventDefault();
                          if (ready && !busy) { setNote(null); setAsking(incident.id); }
                        }}
                      >
                        <label htmlFor={`incident-reply-${incident.id}`} className="mb-1.5 block text-sm font-medium text-ink">{t("incidents.my.reply.label")}</label>
                        <textarea
                          id={`incident-reply-${incident.id}`} value={text} rows={3} maxLength={INCIDENT_REPLY_MAX} className={cx(inputCls, "resize-y")}
                          onChange={(e) => { setTexts((current) => ({ ...current, [incident.id]: e.target.value })); setAsking(null); }}
                        />
                        <p className="mt-1 text-xs text-ink-2">{t("incidents.my.reply.hint", { count: text.length, max: INCIDENT_REPLY_MAX, left: incident.repliesLeft })}</p>
                        {asking === incident.id ? (
                          <ConfirmAsk id={`incident-reply-ask-${incident.id}`} busy={busy} onYes={() => send(incident.id)} onNo={() => setAsking(null)} question={t("incidents.my.reply.confirm")} note={t("incidents.my.reply.confirm.note")} yes={t("incidents.my.reply.yes")} />
                        ) : (
                          <button type="submit" className={cx(btn.secondary, "mt-3")} disabled={busy || !ready}>{t("incidents.my.reply.send")}</button>
                        )}
                      </form>
                    )}
                  </Card>
                </li>
              );
            })}
          </ul>
        )}
      </div>
    </AppShell>
  );
}
