"use client";
import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ConfirmAsk } from "@/components/ConfirmAsk";
import { useAuth } from "@/lib/AuthContext";
import { PURPOSE_MAX, nameKey, paragraphsOf, type StudentDocument } from "@/lib/dorm-documents";
import { acceptDocument, fetchMyDocuments, requestConfirmation, type StudentDocuments } from "@/lib/dorm-documents-client";
import { useWords } from "@/lib/LanguageContext";
import { dateLocaleOf } from "@/lib/locale";
import { momentLabel } from "@/lib/queue-words";
import { errorMessage } from "@/lib/reports";
import { Alert, AppShell, Card, Field, LoadingScreen, PageHeader, Spinner, btn, cx, inputCls } from "@/components/ui";

type Asking = "rules" | "agreement" | "confirmation" | null;

/**
 * The student's page "Rules and documents" (Group G, items 29 and 34): the
 * newest rules of the student's dormitory with "I have read the rules", the
 * newest agreement with the facts of the student's stay and acceptance by
 * the typed full name, and the residence confirmations the student asked
 * for. Every step first asks. The texts are the dormitory's own words; the
 * page shows "Not entered yet" until the office has written one.
 */
export default function StudentDocumentsScreen() {
  const { user, role, loading, signOut } = useAuth();
  const router = useRouter();
  const { t, locale } = useWords();
  const dates = dateLocaleOf(locale);
  const [mine, setMine] = useState<StudentDocuments | null>(null);
  const [loadError, setLoadError] = useState(false);
  const [typedName, setTypedName] = useState("");
  const [purpose, setPurpose] = useState("");
  const [asking, setAsking] = useState<Asking>(null);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<{ tone: "success" | "error"; text: string } | null>(null);

  useEffect(() => {
    if (!loading && (!user || role !== "student")) router.push("/");
  }, [user, role, loading, router]);
  const signedIn = !!user && role === "student";
  const load = useCallback(() => fetchMyDocuments().then((a) => { setMine(a); setLoadError(false); }).catch(() => setLoadError(true)), []);
  useEffect(() => {
    if (signedIn) load();
  }, [signedIn, load]);

  if (loading || !user || role !== "student") return <LoadingScreen label={t("documents.loading")} />;

  const act = async () => {
    if (!asking || !mine) return;
    setBusy(true);
    setNote(null);
    try {
      if (asking === "rules") await acceptDocument(mine.rules.current!.id);
      else if (asking === "agreement") await acceptDocument(mine.agreement.current!.id, typedName.trim());
      else await requestConfirmation(purpose.trim());
      setNote({ tone: "success", text: t(asking === "rules" ? "documents.rules.done" : asking === "agreement" ? "documents.agreement.done" : "documents.confirmation.done") });
      if (asking === "confirmation") setPurpose("");
      await load();
    } catch (err) {
      setNote({ tone: "error", text: errorMessage(err) });
    } finally {
      setBusy(false);
      setAsking(null);
    }
  };

  const text = (doc: StudentDocument) => doc.current && (
    <>
      <p className="text-xs text-ink-2">{t("documents.version", { version: doc.current.version, date: momentLabel(doc.current.publishedAt, dates) })}</p>
      <h3 className="mt-2 break-words text-lg font-semibold text-ink">{doc.current.title}</h3>
      <div className="mt-3 max-h-[32rem] space-y-3 overflow-y-auto pr-1 text-sm text-ink">
        {paragraphsOf(doc.current.body).map((p, i) => <p key={i} className="whitespace-pre-wrap break-words">{p}</p>)}
      </div>
    </>
  );
  const notYet = <p className="text-sm text-ink-2">{t("documents.notEntered")}</p>;
  const nameMatches = !!mine && nameKey(typedName) === nameKey(mine.accountName);
  const waitingRequest = (mine?.confirmations ?? []).some((c) => c.status === "waiting");

  return (
    <AppShell role="student" name={user.name || user.email} onSignOut={() => signOut().then(() => router.push("/"))}>
      <PageHeader title={t("documents.title")} subtitle={t("documents.lead")} />
      {note && <div className="mb-5"><Alert tone={note.tone}>{note.text}</Alert></div>}
      {loadError && <div className="mb-5"><Alert tone="error">{t("documents.loadError")}</Alert></div>}
      {!mine && !loadError ? (
        <p className="flex items-center gap-2 text-sm text-ink-2"><Spinner /> {t("documents.loading")}</p>
      ) : mine && !mine.hasRoom ? (
        <p className="rounded-lg border border-line-strong bg-surface-2 px-3.5 py-2.5 text-sm text-ink-2">{t("documents.noRoom")}</p>
      ) : mine && (
        <div className="grid gap-5 lg:grid-cols-2 lg:items-start">
          <Card className="p-5">
            <h2 className="mb-3 text-base font-semibold text-ink">{t("documents.rules.title", { dormitory: mine.dormitory })}</h2>
            {!mine.rules.current ? notYet : (
              <>
                {text(mine.rules)}
                {mine.rules.acceptedAt ? (
                  <p className="mt-4 text-sm font-bold text-ink">{t("documents.rules.confirmed", { version: mine.rules.current.version, date: momentLabel(mine.rules.acceptedAt, dates) })}</p>
                ) : asking === "rules" ? (
                  <ConfirmAsk id="rules-confirm" busy={busy} onYes={act} onNo={() => setAsking(null)} question={t("documents.rules.confirm", { version: mine.rules.current.version })} note={t("documents.rules.note")} yes={t("documents.rules.yes")} />
                ) : (
                  <button type="button" className={cx(btn.primary, "mt-4")} disabled={busy} onClick={() => setAsking("rules")}>{t("documents.rules.button")}</button>
                )}
              </>
            )}
          </Card>

          <Card className="p-5">
            <h2 className="mb-3 text-base font-semibold text-ink">{t("documents.agreement.title")}</h2>
            {!mine.agreement.current ? notYet : (
              <>
                {text(mine.agreement)}
                {mine.agreement.facts && <p className="mt-4 rounded-lg border border-line-strong bg-surface-2 px-3.5 py-2.5 text-sm text-ink">{t("documents.agreement.facts", { facts: mine.agreement.facts })}</p>}
                {mine.agreement.acceptedAt ? (
                  <>
                    <p className="mt-4 text-sm font-bold text-ink">{t("documents.agreement.accepted", { version: mine.agreement.current.version, date: momentLabel(mine.agreement.acceptedAt, dates), name: mine.agreement.typedName ?? "" })}</p>
                    <Link href="/student/documents/print?what=agreement" className={cx(btn.secondary, "mt-3")}>{t("documents.print")}</Link>
                  </>
                ) : (
                  <div className="mt-4 grid gap-3">
                    <Field label={t("documents.agreement.typeName")} required htmlFor="agreement-name" hint={t("documents.agreement.typeName.hint", { name: mine.accountName })}>
                      <input id="agreement-name" value={typedName} onChange={(e) => { setTypedName(e.target.value); setAsking(null); }} maxLength={120} autoComplete="off" className={inputCls} />
                    </Field>
                    {asking === "agreement" ? (
                      <ConfirmAsk id="agreement-confirm" busy={busy} onYes={act} onNo={() => setAsking(null)} question={t("documents.agreement.confirm", { version: mine.agreement.current.version })} note={t("documents.agreement.note")} yes={t("documents.agreement.yes")} />
                    ) : (
                      <button type="button" className={btn.primary} disabled={busy || !nameMatches} onClick={() => setAsking("agreement")}>{t("documents.agreement.button")}</button>
                    )}
                  </div>
                )}
              </>
            )}
          </Card>

          <Card className="p-5 lg:col-span-2">
            <h2 className="text-base font-semibold text-ink">{t("documents.confirmation.title")}</h2>
            <p className="mt-1 text-sm text-ink-2">{t("documents.confirmation.lead")}</p>
            {!mine.confirmationText && <p className="mt-2 text-sm text-ink-2">{t("documents.confirmation.noText")}</p>}
            <div className="mt-4 grid gap-3 sm:max-w-xl">
              <Field label={t("documents.confirmation.purpose")} htmlFor="confirmation-purpose" hint={t("documents.confirmation.purpose.hint")}>
                <input id="confirmation-purpose" value={purpose} onChange={(e) => { setPurpose(e.target.value); setAsking(null); }} maxLength={PURPOSE_MAX} className={inputCls} />
              </Field>
              {asking === "confirmation" ? (
                <ConfirmAsk id="confirmation-confirm" busy={busy} onYes={act} onNo={() => setAsking(null)} question={t("documents.confirmation.confirm")} note={t("documents.confirmation.note")} yes={t("documents.confirmation.yes")} />
              ) : (
                <button type="button" className={btn.primary} disabled={busy || waitingRequest} onClick={() => setAsking("confirmation")}>{t("documents.confirmation.button")}</button>
              )}
            </div>
            {mine.confirmations.length > 0 && (
              <ul className="mt-5 space-y-3">
                {mine.confirmations.map((c) => (
                  <li key={c.id} className="rounded-lg border border-line-strong p-3 text-sm">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="text-ink-2">{t("documents.confirmation.asked", { date: momentLabel(c.createdAt, dates) })}{c.purpose ? ` · ${c.purpose}` : ""}</span>
                      <span className="rounded-full border border-ink px-2.5 py-0.5 text-xs font-semibold text-ink">{t(`confirmations.status.${c.status}`)}</span>
                    </div>
                    {c.reason && <p className="mt-2 break-words text-ink">{t("confirmations.reasonShown", { reason: c.reason })}</p>}
                    {c.status === "issued" && <Link href={`/student/documents/print?what=confirmation&id=${encodeURIComponent(c.id)}`} className={cx(btn.secondary, "mt-3")}>{t("documents.print")}</Link>}
                  </li>
                ))}
              </ul>
            )}
          </Card>
        </div>
      )}
    </AppShell>
  );
}
