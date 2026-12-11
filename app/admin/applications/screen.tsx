"use client";
import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useAuth } from "@/lib/AuthContext";
import { APPLICATION_ANSWER_MAX, APPLICATION_ANSWER_MIN, type OfficeApplication } from "@/lib/applications";
import { decideRoomApplication, fetchApplications, type ApplicationsBoard } from "@/lib/applications-client";
import { useWords } from "@/lib/LanguageContext";
import { dateLocaleOf } from "@/lib/locale";
import { momentLabel } from "@/lib/queue-words";
import { errorMessage } from "@/lib/reports";
import { dayLabel } from "@/lib/students";
import { Alert, AppShell, Card, LoadingScreen, PageHeader, Spinner, btn, cx, inputCls } from "@/components/ui";
import { ApplicationMore } from "@/components/ApplicationMore";

type Note = { tone: "success" | "error"; text: string } | null;
type Deciding = { id: string; action: "accept" | "reject" } | null;

/**
 * The administrator's page "Applications for a room" (2026-12-09): what
 * people without an account sent with the public form, the ones that wait
 * for a decision first.
 *
 * "Accept" and "Reject" open a field for the words to the applicant (a
 * reason is needed to reject); sending first asks, because an application
 * is decided once and the decision cannot be changed. The server checks
 * the role and the text again and stores who decided and when
 * (lib/server/applications.ts). Nothing is deleted here. Accepting makes no
 * account: the office creates it under "Students", as before.
 */
export default function ApplicationsScreen() {
  const { user, role, loading, signOut } = useAuth();
  const router = useRouter();
  const { t, locale } = useWords();
  const dates = dateLocaleOf(locale);
  const [board, setBoard] = useState<ApplicationsBoard | null>(null);
  const [loadError, setLoadError] = useState(false);
  const [deciding, setDeciding] = useState<Deciding>(null);
  const [text, setText] = useState("");
  const [asking, setAsking] = useState(false);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<Note>(null);

  useEffect(() => {
    if (!loading && (!user || role !== "admin")) router.push("/");
  }, [user, role, loading, router]);

  const signedIn = !!user && role === "admin";
  const load = useCallback(() => fetchApplications().then((answer) => { setBoard(answer); setLoadError(false); }).catch(() => setLoadError(true)), []);
  useEffect(() => {
    if (signedIn) load();
  }, [signedIn, load]);

  if (loading || !user || role !== "admin") return <LoadingScreen label={t("applications.loading")} />;

  const applications = board?.applications ?? [];
  // A rejection always has a reason; a note with an acceptance may be left empty.
  const ready = deciding?.action === "accept" || text.trim().length >= APPLICATION_ANSWER_MIN;
  const open = (a: OfficeApplication, action: "accept" | "reject") => { setDeciding({ id: a.id, action }); setText(""); setAsking(false); setNote(null); };

  const decide = async (a: OfficeApplication, action: "accept" | "reject") => {
    setBusy(true);
    setNote(null);
    try {
      await decideRoomApplication(a.id, action, text);
      await load();
      setNote({ tone: "success", text: t(action === "accept" ? "applications.done.accepted" : "applications.done.rejected") });
      setDeciding(null);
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
      <PageHeader title={t("applications.title")} subtitle={t("applications.lead")} />

      {note && <div className="mb-5"><Alert tone={note.tone}>{note.text}</Alert></div>}
      {loadError && <div className="mb-4"><Alert tone="error">{t("applications.loadError")}</Alert></div>}

      {!board && !loadError ? (
        <p className="flex items-center gap-2 text-sm text-ink-2"><Spinner /> {t("applications.loading")}</p>
      ) : applications.length === 0 ? (
        <Card className="px-6 py-12 text-center">
          <p className="font-semibold text-ink">{t("applications.empty.title")}</p>
          <p className="mt-1 text-sm text-ink-2">{t("applications.empty.body")}</p>
        </Card>
      ) : (
        <section aria-labelledby="applications-list">
          <h2 id="applications-list" className="mb-3 text-base font-semibold text-ink">{t("applications.waiting.count", { count: board?.waiting ?? 0 })}</h2>
          <ul className="space-y-3">
            {applications.map((a) => {
              const mine = deciding?.id === a.id ? deciding : null;
              return (
                <li key={a.id}>
                  <Card className={cx("p-4 sm:p-5", a.status === "waiting" && "border-2 border-ink")}>
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <h3 className="break-words text-base font-semibold text-ink">{a.fullName}</h3>
                      <p className={cx("text-sm", a.status === "waiting" ? "font-bold text-ink" : "font-medium text-ink-2")}>{t(a.status === "waiting" && a.listedAt ? "appMore.status.listed" : `applications.status.${a.status}`)}</p>
                    </div>
                    <dl className="mt-2 grid gap-x-6 gap-y-1 text-sm text-ink-2 sm:grid-cols-2">
                      <div className="flex flex-wrap gap-x-2"><dt className="font-medium text-ink">{t("applications.dormitory")}</dt><dd>{a.dormitoryName ?? t("apply.dormitory.any")}</dd></div>
                      <div className="flex flex-wrap gap-x-2"><dt className="font-medium text-ink">{t("applications.day")}</dt><dd>{dayLabel(a.moveInDate, dates)}</dd></div>
                      <div className="flex flex-wrap gap-x-2"><dt className="font-medium text-ink">{t("applications.email")}</dt><dd className="break-all">{a.email}</dd></div>
                      <div className="flex flex-wrap gap-x-2"><dt className="font-medium text-ink">{t("applications.phone")}</dt><dd>{a.phone ?? t("applications.phone.none")}</dd></div>
                    </dl>
                    {a.message && <p className="mt-2 whitespace-pre-wrap break-words text-sm text-ink-2">{a.message}</p>}
                    <p className="mt-2 text-xs text-muted">{t("applications.sent", { date: momentLabel(a.createdAt, dates), language: t(a.language === "lt" ? "applications.language.lt" : "applications.language.en") })}</p>

                    {a.status !== "waiting" && (
                      <div className="mt-3 rounded-lg border border-line-strong bg-surface-2 p-3">
                        <p className="text-sm font-semibold text-ink">{t(a.status === "accepted" ? "applications.answer.accepted" : a.status === "withdrawn" ? "appMore.answer.withdrawn" : "applications.answer.rejected")}</p>
                        {a.answer && <p className="mt-1 whitespace-pre-wrap break-words text-sm text-ink">{a.answer}</p>}
                        {a.decidedAt && <p className="mt-2 text-xs text-muted">{t("applications.decidedBy", { name: a.decidedByName ?? t("role.badge.admin"), date: momentLabel(a.decidedAt, dates) })}</p>}
                        {a.status === "accepted" && !a.studentId && (
                          <p className="mt-2 text-sm text-ink-2">
                            {t("applications.next")}{" "}
                            <Link href="/admin/students" className="inline-flex min-h-11 items-center font-medium text-ink underline underline-offset-4 focus:outline-none focus-visible:ring-4 focus-visible:ring-ring">{t("applications.next.link")}</Link>
                          </p>
                        )}
                      </div>
                    )}

                    {a.status === "waiting" && !mine && (
                      <div className="mt-3 flex flex-wrap gap-2">
                        <button type="button" className={btn.primary} disabled={busy} onClick={() => open(a, "accept")}>{t("applications.accept")}</button>
                        <button type="button" className={btn.secondary} disabled={busy} onClick={() => open(a, "reject")}>{t("applications.reject")}</button>
                      </div>
                    )}
                    {/* Since 11 December 2026: the note of the waiting list, "Put on the waiting list" and "Accept and add the student"; and the link to the student an application became. */}
                    {a.status === "waiting" && a.listedAt && a.answer && <p className="mt-3 whitespace-pre-wrap break-words rounded-lg border border-line-strong bg-surface-2 p-3 text-sm text-ink">{a.answer}</p>}
                    {!mine && <ApplicationMore application={a} onChanged={load} />}
                    {/* The words to the applicant are typed first; sending asks for "yes". Nothing is sent before it. */}
                    {a.status === "waiting" && mine && (
                      <form
                        className="mt-3"
                        onSubmit={(e) => {
                          e.preventDefault();
                          if (ready && !busy) setAsking(true);
                        }}
                      >
                        <label htmlFor={`decision-${a.id}`} className="mb-1.5 block text-sm font-medium text-ink">{t(mine.action === "accept" ? "applications.note.label" : "applications.reason.label")}</label>
                        <textarea
                          id={`decision-${a.id}`} value={text} rows={3} maxLength={APPLICATION_ANSWER_MAX} className={cx(inputCls, "resize-y")} aria-describedby={`decision-hint-${a.id}`}
                          onChange={(e) => { setText(e.target.value); setAsking(false); }}
                        />
                        <p id={`decision-hint-${a.id}`} className="mt-1 text-xs text-ink-2">{t("applications.text.hint", { count: text.length, max: APPLICATION_ANSWER_MAX })}</p>
                        {!asking ? (
                          <div className="mt-3 flex flex-wrap gap-2">
                            <button type="submit" className={btn.primary} disabled={busy || !ready}>{t(mine.action === "accept" ? "applications.accept" : "applications.reject")}</button>
                            <button type="button" className={btn.ghost} disabled={busy} onClick={() => setDeciding(null)}>{t("queue.confirm.cancel")}</button>
                          </div>
                        ) : (
                          <div role="alertdialog" aria-labelledby={`decision-confirm-${a.id}`} className="mt-3 rounded-lg border-2 border-ink p-3">
                            <p id={`decision-confirm-${a.id}`} className="text-sm font-semibold text-ink">{t(mine.action === "accept" ? "applications.accept.confirm" : "applications.reject.confirm", { name: a.fullName })}</p>
                            <p className="mt-1 text-xs text-ink-2">{t("applications.confirm.note")}</p>
                            <div className="mt-3 flex flex-wrap gap-2">
                              <button type="button" autoFocus className={btn.primary} disabled={busy} onClick={() => decide(a, mine.action)}>{busy ? <Spinner /> : t(mine.action === "accept" ? "applications.accept.yes" : "applications.reject.yes")}</button>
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
        </section>
      )}

      <p className="mt-5 rounded-lg border border-line-strong bg-surface-2 px-3.5 py-2.5 text-sm text-ink-2">{t("applications.note")}</p>
    </AppShell>
  );
}
