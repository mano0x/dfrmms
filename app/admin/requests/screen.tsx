"use client";
import { useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { useAuth } from "@/lib/AuthContext";
import { useWords } from "@/lib/LanguageContext";
import { dateLocaleOf } from "@/lib/locale";
import { momentLabel } from "@/lib/queue-words";
import { errorMessage } from "@/lib/reports";
import { REQUEST_ANSWER_MAX, REQUEST_ANSWER_MIN, type OfficeRequest } from "@/lib/requests";
import { answerOfficeRequest, fetchRequests, type RequestsBoard } from "@/lib/requests-client";
import { Alert, AppShell, Card, LoadingScreen, PageHeader, Spinner, btn, cx, inputCls } from "@/components/ui";
import { MoveOutBoard } from "@/components/MoveOut";

type Note = { tone: "success" | "error"; text: string } | null;

/**
 * The administrator's page "Requests from students" (2026-12-06): what
 * students wrote to the office, the ones that wait for an answer first.
 *
 * "Answer" opens a field for the answer; sending it first asks, because a
 * request is answered once and the answer cannot be changed. The server
 * checks the role and the text again, stores who answered and when, and
 * tells the student (lib/server/requests.ts). Nothing is deleted here.
 */
export default function RequestsScreen() {
  const { user, role, loading, signOut } = useAuth();
  const router = useRouter();
  const { t, locale } = useWords();
  const dates = dateLocaleOf(locale);
  const [board, setBoard] = useState<RequestsBoard | null>(null);
  const [loadError, setLoadError] = useState(false);
  const [answering, setAnswering] = useState<string | null>(null);
  const [text, setText] = useState("");
  const [asking, setAsking] = useState(false);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<Note>(null);

  useEffect(() => {
    if (!loading && (!user || role !== "admin")) router.push("/");
  }, [user, role, loading, router]);

  const signedIn = !!user && role === "admin";
  const load = useCallback(() => fetchRequests().then((answer) => { setBoard(answer); setLoadError(false); }).catch(() => setLoadError(true)), []);
  useEffect(() => {
    if (signedIn) load();
  }, [signedIn, load]);

  if (loading || !user || role !== "admin") return <LoadingScreen label={t("requests.loading")} />;

  const requests = board?.requests ?? [];
  const ready = text.trim().length >= REQUEST_ANSWER_MIN;
  const nameOf = (r: OfficeRequest) => r.senderName ?? t("requests.from.unknown");

  const answer = async (r: OfficeRequest) => {
    setBusy(true);
    setNote(null);
    try {
      await answerOfficeRequest(r.id, text);
      await load();
      setNote({ tone: "success", text: t("requests.done.answered") });
      setAnswering(null);
      setText("");
    } catch (err) {
      setNote({ tone: "error", text: errorMessage(err) });
    } finally {
      setBusy(false);
      setAsking(false);
    }
  };

  return (
    <AppShell role="admin" name={user.name || user.email || t("role.badge.admin")} onSignOut={() => signOut().then(() => router.push("/"))}>
      <PageHeader title={t("requests.title")} subtitle={t("requests.lead")} />

      {/* Students who said they move out: confirm or refuse (lib/move-out.ts). */}
      <MoveOutBoard />

      {note && <div className="mb-5"><Alert tone={note.tone}>{note.text}</Alert></div>}
      {loadError && <div className="mb-4"><Alert tone="error">{t("requests.loadError")}</Alert></div>}

      {!board && !loadError ? (
        <p className="flex items-center gap-2 text-sm text-ink-2"><Spinner /> {t("requests.loading")}</p>
      ) : requests.length === 0 ? (
        <Card className="px-6 py-12 text-center">
          <p className="font-semibold text-ink">{t("requests.empty.title")}</p>
          <p className="mt-1 text-sm text-ink-2">{t("requests.empty.body")}</p>
        </Card>
      ) : (
        <section aria-labelledby="requests-list">
          <h2 id="requests-list" className="mb-3 text-base font-semibold text-ink">{t("requests.open.count", { count: board?.open ?? 0 })}</h2>
          <ul className="space-y-3">
            {requests.map((r) => (
              <li key={r.id}>
                <Card className={cx("p-4 sm:p-5", r.status === "open" && "border-2 border-ink")}>
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <p className="flex flex-wrap items-center gap-2 text-sm text-ink-2">
                      <span className="rounded-full border border-ink px-2.5 py-0.5 text-xs font-semibold text-ink">{t(`requests.topic.${r.topic}`)}</span>
                      <span>{t("requests.from", { name: nameOf(r) })}</span>
                      <span className="text-muted">· {r.place || t("requests.noRoom")}</span>
                    </p>
                    <p className={cx("text-sm", r.status === "open" ? "font-bold text-ink" : "font-medium text-ink-2")}>{t(`requests.status.${r.status}`)}</p>
                  </div>
                  <h3 className="mt-2 break-words text-base font-semibold text-ink">{r.subject}</h3>
                  <p className="mt-1 whitespace-pre-wrap break-words text-sm text-ink-2">{r.body}</p>
                  <p className="mt-2 text-xs text-muted">{t("requests.sent", { date: momentLabel(r.createdAt, dates) })}</p>

                  {r.answer && (
                    <div className="mt-3 rounded-lg border border-line-strong bg-surface-2 p-3">
                      <p className="text-sm font-semibold text-ink">{t("requests.answer.title")}</p>
                      <p className="mt-1 whitespace-pre-wrap break-words text-sm text-ink">{r.answer}</p>
                      {r.answeredAt && <p className="mt-2 text-xs text-muted">{t("requests.answeredBy", { name: r.answeredByName ?? t("role.badge.admin"), date: momentLabel(r.answeredAt, dates) })}</p>}
                    </div>
                  )}

                  {r.status === "open" && answering !== r.id && (
                    <button type="button" className={cx(btn.primary, "mt-3")} disabled={busy} onClick={() => { setAnswering(r.id); setText(""); setAsking(false); setNote(null); }}>{t("requests.answer")}</button>
                  )}
                  {/* The answer is typed first; sending it asks for "yes". Nothing is sent before it. */}
                  {r.status === "open" && answering === r.id && (
                    <form
                      className="mt-3"
                      onSubmit={(e) => {
                        e.preventDefault();
                        if (ready && !busy) setAsking(true);
                      }}
                    >
                      <label htmlFor={`answer-${r.id}`} className="mb-1.5 block text-sm font-medium text-ink">{t("requests.answer.label")}</label>
                      <textarea
                        id={`answer-${r.id}`} value={text} rows={4} maxLength={REQUEST_ANSWER_MAX} className={cx(inputCls, "resize-y")} aria-describedby={`answer-hint-${r.id}`}
                        onChange={(e) => { setText(e.target.value); setAsking(false); }}
                      />
                      <p id={`answer-hint-${r.id}`} className="mt-1 text-xs text-ink-2">{t("requests.answer.hint", { count: text.length, max: REQUEST_ANSWER_MAX })}</p>
                      {!asking ? (
                        <div className="mt-3 flex flex-wrap gap-2">
                          <button type="submit" className={btn.primary} disabled={busy || !ready}>{t("requests.answer")}</button>
                          <button type="button" className={btn.ghost} disabled={busy} onClick={() => setAnswering(null)}>{t("queue.confirm.cancel")}</button>
                        </div>
                      ) : (
                        <div role="alertdialog" aria-labelledby={`answer-confirm-${r.id}`} className="mt-3 rounded-lg border-2 border-ink p-3">
                          <p id={`answer-confirm-${r.id}`} className="text-sm font-semibold text-ink">{t("requests.answer.confirm", { name: nameOf(r) })}</p>
                          <p className="mt-1 text-xs text-ink-2">{t("requests.answer.confirm.note")}</p>
                          <div className="mt-3 flex flex-wrap gap-2">
                            <button type="button" autoFocus className={btn.primary} disabled={busy} onClick={() => answer(r)}>{busy ? <Spinner /> : t("requests.answer.yes")}</button>
                            <button type="button" className={btn.ghost} disabled={busy} onClick={() => setAsking(false)}>{t("queue.confirm.cancel")}</button>
                          </div>
                        </div>
                      )}
                    </form>
                  )}
                </Card>
              </li>
            ))}
          </ul>
        </section>
      )}

      <p className="mt-5 rounded-lg border border-line-strong bg-surface-2 px-3.5 py-2.5 text-sm text-ink-2">{t("requests.note")}</p>
    </AppShell>
  );
}
