"use client";
import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ConfirmAsk } from "@/components/ConfirmAsk";
import { useAuth } from "@/lib/AuthContext";
import { CONFIRMATION_REASON_MAX, CONFIRMATION_REASON_MIN, SIGNER_MAX, SIGNER_MIN, paragraphsOf } from "@/lib/dorm-documents";
import { answerConfirmation, fetchConfirmations, type ConfirmationRequest } from "@/lib/dorm-documents-client";
import { useWords } from "@/lib/LanguageContext";
import { dateLocaleOf } from "@/lib/locale";
import { momentLabel } from "@/lib/queue-words";
import { errorMessage } from "@/lib/reports";
import { Alert, AppShell, Card, EmptyState, Field, LoadingScreen, PageHeader, Spinner, btn, cx, inputCls } from "@/components/ui";

type Asking = { id: string; action: "issue" | "refuse" } | null;

/**
 * The administrator's page "Residence confirmations" (Group G, item 34):
 * the requests of students, the ones that wait first. A request is issued
 * with the name and the position of the person who signs, or refused with
 * a reason, once, after a question. The words come from the dormitory's
 * confirmation text (Dormitory texts); the server fills in the facts.
 */
export default function ConfirmationsScreen() {
  const { user, role, loading, signOut } = useAuth();
  const router = useRouter();
  const { t, locale } = useWords();
  const dates = dateLocaleOf(locale);
  const [requests, setRequests] = useState<ConfirmationRequest[] | null>(null);
  const [loadError, setLoadError] = useState(false);
  const [asking, setAsking] = useState<Asking>(null);
  const [fields, setFields] = useState({ signerName: "", signerPosition: "", reason: "" });
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<{ tone: "success" | "error"; text: string } | null>(null);

  useEffect(() => {
    if (!loading && (!user || role !== "admin")) router.push("/");
  }, [user, role, loading, router]);
  const signedIn = !!user && role === "admin";
  const load = useCallback(() => fetchConfirmations().then((a) => { setRequests(a.requests); setLoadError(false); }).catch(() => setLoadError(true)), []);
  useEffect(() => {
    if (signedIn) load();
  }, [signedIn, load]);

  if (loading || !user || role !== "admin") return <LoadingScreen label={t("confirmations.loading")} />;

  const ask = (next: Asking) => {
    setAsking(next);
    setFields((f) => ({ ...f, reason: "" }));
  };
  const act = async () => {
    if (!asking) return;
    setBusy(true);
    setNote(null);
    try {
      await answerConfirmation(asking.id, asking.action === "issue" ? { action: "issue", signerName: fields.signerName.trim(), signerPosition: fields.signerPosition.trim() } : { action: "refuse", reason: fields.reason.trim() });
      setNote({ tone: "success", text: t(asking.action === "issue" ? "confirmations.issued" : "confirmations.refused") });
    } catch (err) {
      setNote({ tone: "error", text: errorMessage(err) });
    } finally {
      await load();
      setBusy(false);
      ask(null);
    }
  };
  const issueReady = fields.signerName.trim().length >= SIGNER_MIN && fields.signerPosition.trim().length >= SIGNER_MIN;
  const waiting = (requests ?? []).filter((r) => r.status === "waiting");
  const answered = (requests ?? []).filter((r) => r.status !== "waiting");

  return (
    <AppShell role="admin" name={user.name || user.email} onSignOut={() => signOut().then(() => router.push("/"))}>
      <PageHeader title={t("confirmations.title")} subtitle={t("confirmations.lead")} />
      {note && <div className="mb-5"><Alert tone={note.tone}>{note.text}</Alert></div>}
      {loadError && <div className="mb-5"><Alert tone="error">{t("confirmations.loadError")}</Alert></div>}
      {!requests && !loadError ? (
        <p className="flex items-center gap-2 text-sm text-ink-2"><Spinner /> {t("confirmations.loading")}</p>
      ) : (
        <>
          <section aria-labelledby="confirmations-waiting" className="mb-8">
            <h2 id="confirmations-waiting" className="mb-3 text-base font-semibold text-ink">{t("confirmations.waiting", { count: waiting.length })}</h2>
            {waiting.length === 0 ? (
              <EmptyState title={t("confirmations.none")} body={t("confirmations.none.body")} />
            ) : (
              <ul className="space-y-3">
                {waiting.map((r) => (
                  <li key={r.id}>
                    <Card className="border-2 border-ink p-4 sm:p-5">
                      <p className="text-base font-semibold text-ink">{r.studentName ?? t("confirmations.unknown")}</p>
                      <p className="mt-1 text-sm text-ink-2">{r.place} · {t("confirmations.asked", { date: momentLabel(r.createdAt, dates) })}</p>
                      {r.purpose && <p className="mt-2 break-words text-sm text-ink">{t("confirmations.purpose", { purpose: r.purpose })}</p>}
                      {!r.hasText && (
                        <p className="mt-2 text-sm font-semibold text-ink">{t("confirmations.noText")} <Link href="/admin/texts" className="inline-flex min-h-11 items-center font-medium text-ink underline underline-offset-4">{t("nav.dormTexts")}</Link></p>
                      )}
                      {asking?.id === r.id ? (
                        <ConfirmAsk
                          id={`confirm-ask-${r.id}`} busy={busy} onYes={act} onNo={() => ask(null)}
                          question={t(asking.action === "issue" ? "confirmations.issue.confirm" : "confirmations.refuse.confirm", { name: r.studentName ?? "" })}
                          note={t(asking.action === "issue" ? "confirmations.issue.note" : "confirmations.refuse.note")}
                          yes={t(asking.action === "issue" ? "confirmations.issue.yes" : "confirmations.refuse.yes")}
                          disabled={asking.action === "issue" ? !issueReady : fields.reason.trim().length < CONFIRMATION_REASON_MIN}
                        >
                          {asking.action === "issue" ? (
                            <div className="mt-3 grid gap-3 sm:grid-cols-2">
                              <Field label={t("confirmations.signerName")} required htmlFor={`signer-${r.id}`}>
                                <input id={`signer-${r.id}`} autoFocus value={fields.signerName} onChange={(e) => setFields((f) => ({ ...f, signerName: e.target.value }))} maxLength={SIGNER_MAX} className={inputCls} />
                              </Field>
                              <Field label={t("confirmations.signerPosition")} required htmlFor={`position-${r.id}`}>
                                <input id={`position-${r.id}`} value={fields.signerPosition} onChange={(e) => setFields((f) => ({ ...f, signerPosition: e.target.value }))} maxLength={SIGNER_MAX} className={inputCls} />
                              </Field>
                            </div>
                          ) : (
                            <div className="mt-3">
                              <label htmlFor={`refuse-${r.id}`} className="mb-1.5 block text-sm font-medium text-ink">{t("confirmations.reason")}</label>
                              <textarea id={`refuse-${r.id}`} autoFocus value={fields.reason} onChange={(e) => setFields((f) => ({ ...f, reason: e.target.value }))} rows={2} maxLength={CONFIRMATION_REASON_MAX} className={cx(inputCls, "resize-y")} />
                            </div>
                          )}
                        </ConfirmAsk>
                      ) : (
                        <div className="mt-3 flex flex-wrap gap-2">
                          <button type="button" className={btn.primary} disabled={busy || !r.hasText} onClick={() => ask({ id: r.id, action: "issue" })}>{t("confirmations.issue")}</button>
                          <button type="button" className={btn.secondary} disabled={busy} onClick={() => ask({ id: r.id, action: "refuse" })}>{t("confirmations.refuse")}</button>
                        </div>
                      )}
                    </Card>
                  </li>
                ))}
              </ul>
            )}
          </section>
          {answered.length > 0 && (
            <section aria-labelledby="confirmations-answered">
              <h2 id="confirmations-answered" className="mb-3 text-base font-semibold text-ink">{t("confirmations.answered")}</h2>
              <ul className="space-y-3">
                {answered.map((r) => (
                  <li key={r.id}>
                    <Card className="p-4 sm:p-5">
                      <div className="flex flex-wrap items-start justify-between gap-2">
                        <p className="font-semibold text-ink">{r.studentName ?? t("confirmations.unknown")}</p>
                        <span className="rounded-full border border-ink px-2.5 py-0.5 text-xs font-semibold text-ink">{t(`confirmations.status.${r.status}`)}</span>
                      </div>
                      <p className="mt-1 text-sm text-ink-2">{r.place}{r.decidedAt ? ` · ${momentLabel(r.decidedAt, dates)}` : ""}</p>
                      {r.reason && <p className="mt-2 break-words text-sm text-ink-2">{t("confirmations.reasonShown", { reason: r.reason })}</p>}
                      {r.issuedText && (
                        <div className="mt-2 rounded-lg border border-line-strong p-3 text-sm">
                          <p className="text-ink-2">{t("confirmations.text")}</p>
                          <div className="mt-2 space-y-2 text-ink">{paragraphsOf(r.issuedText).map((p, i) => <p key={i} className="whitespace-pre-wrap break-words">{p}</p>)}</div>
                          <p className="mt-2 text-ink-2">{r.signerName}, {r.signerPosition}</p>
                        </div>
                      )}
                    </Card>
                  </li>
                ))}
              </ul>
            </section>
          )}
        </>
      )}
    </AppShell>
  );
}
