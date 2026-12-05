"use client";
import { useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { useAuth } from "@/lib/AuthContext";
import { useWords } from "@/lib/LanguageContext";
import { dateLocaleOf } from "@/lib/locale";
import { momentLabel } from "@/lib/queue-words";
import { errorMessage } from "@/lib/reports";
import { REQUEST_BODY_MAX, REQUEST_BODY_MIN, REQUEST_SUBJECT_MAX, REQUEST_SUBJECT_MIN, REQUEST_TOPICS, type RequestTopic } from "@/lib/requests";
import { fetchMyRequests, sendOfficeRequest, type MyRequests } from "@/lib/requests-client";
import { Alert, AppShell, Card, Field, LoadingScreen, PageHeader, Spinner, btn, cx, inputCls, selectCls } from "@/components/ui";

type Note = { tone: "success" | "error"; text: string } | null;
const EMPTY = { topic: "room" as RequestTopic, subject: "", body: "" };

/**
 * The student's page "Requests to the office" (2026-12-06): a form with a
 * topic, a subject and a message, and below it the student's own requests
 * with the answers of the office.
 *
 * Sending first asks, because a request cannot be changed or taken back.
 * The form sends only the three fields: who the student is and where they
 * live are the server's to know (lib/server/requests.ts). The server sends
 * back the student's own requests and nobody else's.
 */
export default function MyRequestsScreen() {
  const { user, role, loading, signOut } = useAuth();
  const router = useRouter();
  const { t, locale } = useWords();
  const dates = dateLocaleOf(locale);
  const [mine, setMine] = useState<MyRequests | null>(null);
  const [loadError, setLoadError] = useState(false);
  const [form, setForm] = useState(EMPTY);
  const [asking, setAsking] = useState(false);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<Note>(null);

  useEffect(() => {
    if (!loading && (!user || role !== "student")) router.push("/");
  }, [user, role, loading, router]);

  const signedIn = !!user && role === "student";
  const load = useCallback(() => fetchMyRequests().then((answer) => { setMine(answer); setLoadError(false); }).catch(() => setLoadError(true)), []);
  useEffect(() => {
    if (signedIn) load();
  }, [signedIn, load]);

  if (loading || !user || role !== "student") return <LoadingScreen label={t("requests.my.loading")} />;

  const set = <K extends keyof typeof EMPTY>(key: K, value: (typeof EMPTY)[K]) => {
    setForm((current) => ({ ...current, [key]: value }));
    setAsking(false);
  };
  // The same checks as the server, so that "Send request" is offered only for a request the server will take.
  const left = mine?.left ?? null;
  const ready = form.subject.trim().length >= REQUEST_SUBJECT_MIN && form.body.trim().length >= REQUEST_BODY_MIN && left !== 0;

  const send = async () => {
    setBusy(true);
    setNote(null);
    try {
      await sendOfficeRequest(form);
      await load();
      setForm(EMPTY);
      setNote({ tone: "success", text: t("requests.done.sent") });
    } catch (err) {
      setNote({ tone: "error", text: errorMessage(err) });
    } finally {
      setBusy(false);
      setAsking(false);
    }
  };
  const requests = mine?.requests ?? [];

  return (
    <AppShell role="student" name={user.name || user.email} onSignOut={() => signOut().then(() => router.push("/"))}>
      <PageHeader title={t("requests.my.title")} subtitle={t("requests.my.lead")} />

      {note && <div className="mb-5"><Alert tone={note.tone}>{note.text}</Alert></div>}

      <div className="grid gap-5 lg:grid-cols-[minmax(0,26rem)_minmax(0,1fr)] lg:items-start">
        <Card className="p-5">
          <h2 className="text-base font-semibold text-ink">{t("requests.new")}</h2>
          <p className="mt-2 rounded-lg border border-line-strong bg-surface-2 px-3.5 py-2.5 text-sm text-ink-2">{t("requests.notFault", { faults: t("nav.faultReports") })}</p>
          <form
            className="mt-4 grid gap-4"
            onSubmit={(e) => {
              e.preventDefault();
              if (ready && !busy) setAsking(true);
            }}
          >
            <Field label={t("requests.field.topic")} required htmlFor="request-topic">
              <select id="request-topic" value={form.topic} onChange={(e) => set("topic", e.target.value as RequestTopic)} className={selectCls}>
                {REQUEST_TOPICS.map((topic) => <option key={topic} value={topic}>{t(`requests.topic.${topic}`)}</option>)}
              </select>
            </Field>
            <Field label={t("requests.field.subject")} required htmlFor="request-subject" hint={t("requests.field.subject.hint")}>
              <input id="request-subject" value={form.subject} onChange={(e) => set("subject", e.target.value)} maxLength={REQUEST_SUBJECT_MAX} className={inputCls} />
            </Field>
            <Field label={t("requests.field.body")} required htmlFor="request-body" hint={t("requests.field.body.hint", { count: form.body.length, max: REQUEST_BODY_MAX, min: REQUEST_BODY_MIN })}>
              <textarea id="request-body" value={form.body} onChange={(e) => set("body", e.target.value)} rows={6} maxLength={REQUEST_BODY_MAX} className={cx(inputCls, "resize-y")} />
            </Field>
            <p className="-mt-1 text-xs text-ink-2">{t("requests.privacy")}</p>
            {left !== null && <p className="-mt-2 text-xs text-ink-2">{left > 0 ? t("requests.left", { count: left }) : t("requests.left.none")}</p>}

            {!asking ? (
              <button type="submit" className={btn.primary} disabled={busy || !ready}>{t("requests.send")}</button>
            ) : (
              <div role="alertdialog" aria-labelledby="request-confirm" className="rounded-lg border-2 border-ink p-3">
                <p id="request-confirm" className="text-sm font-semibold text-ink">{t("requests.send.confirm")}</p>
                <p className="mt-1 text-xs text-ink-2">{t("requests.send.confirm.note")}</p>
                <div className="mt-3 flex flex-wrap gap-2">
                  <button type="button" autoFocus className={btn.primary} disabled={busy} onClick={send}>{busy ? <Spinner /> : t("requests.send.yes")}</button>
                  <button type="button" className={btn.ghost} disabled={busy} onClick={() => setAsking(false)}>{t("queue.confirm.cancel")}</button>
                </div>
              </div>
            )}
          </form>
        </Card>

        <section aria-labelledby="my-requests" className="min-w-0">
          <h2 id="my-requests" className="mb-3 text-base font-semibold text-ink">{t("requests.my.list")}</h2>
          {loadError && <div className="mb-4"><Alert tone="error">{t("requests.loadError")}</Alert></div>}
          {!mine && !loadError ? (
            <p className="flex items-center gap-2 text-sm text-ink-2"><Spinner /> {t("requests.my.loading")}</p>
          ) : requests.length === 0 ? (
            <Card className="px-6 py-12 text-center">
              <p className="font-semibold text-ink">{t("requests.my.empty.title")}</p>
              <p className="mt-1 text-sm text-ink-2">{t("requests.my.empty.body")}</p>
            </Card>
          ) : (
            <ul className="space-y-3">
              {requests.map((r) => (
                <li key={r.id}>
                  <Card className="p-4 sm:p-5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="rounded-full border border-ink px-2.5 py-0.5 text-xs font-semibold text-ink">{t(`requests.topic.${r.topic}`)}</span>
                      <p className={cx("text-sm", r.status === "open" ? "font-bold text-ink" : "font-medium text-ink-2")}>{t(`requests.status.${r.status}`)}</p>
                    </div>
                    <h3 className="mt-2 break-words text-base font-semibold text-ink">{r.subject}</h3>
                    <p className="mt-1 whitespace-pre-wrap break-words text-sm text-ink-2">{r.body}</p>
                    <p className="mt-2 text-xs text-muted">{t("requests.sent", { date: momentLabel(r.createdAt, dates) })}</p>
                    {r.answer && (
                      <div className="mt-3 rounded-lg border-2 border-ink p-3">
                        <p className="text-sm font-semibold text-ink">{t("requests.answer.title")}</p>
                        <p className="mt-1 whitespace-pre-wrap break-words text-sm text-ink">{r.answer}</p>
                        {r.answeredAt && <p className="mt-2 text-xs text-muted">{t("requests.answer.when", { date: momentLabel(r.answeredAt, dates) })}</p>}
                      </div>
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
