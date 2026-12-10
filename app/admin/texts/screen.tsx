"use client";
import { useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { ConfirmAsk } from "@/components/ConfirmAsk";
import { useAuth } from "@/lib/AuthContext";
import { CHECKLIST_MAX_ITEMS, CONFIRMATION_PLACEHOLDERS, CONFIRMATION_TEXT_MAX, DOC_BODY_MAX, DOC_BODY_MIN, DOC_NOTE_MAX, DOC_NOTE_MIN, DOC_TITLE_MAX, DOC_TITLE_MIN, DOCUMENT_KINDS, bodyProblem, cleanBody, paragraphsOf, type DocumentKind } from "@/lib/dorm-documents";
import { fetchDocument, publishDocument, type DocumentAdminView } from "@/lib/dorm-documents-client";
import { useWords } from "@/lib/LanguageContext";
import { dateLocaleOf } from "@/lib/locale";
import { momentLabel } from "@/lib/queue-words";
import { errorMessage } from "@/lib/reports";
import { Alert, AppShell, Card, Field, LoadingScreen, PageHeader, Spinner, btn, cx, inputCls, selectCls } from "@/components/ui";

/**
 * The administrator's page "Dormitory texts" (Group G, items 29, 33 and
 * 34): for one dormitory and one kind of text, the newest version, the
 * versions before it, who has confirmed or accepted it, and the form for
 * the next version. A version is never changed; publishing first asks.
 * The tool writes none of these texts: they are the dormitory's own words.
 */
export default function DormitoryTextsScreen() {
  const { user, role, loading, signOut } = useAuth();
  const router = useRouter();
  const { t, locale } = useWords();
  const dates = dateLocaleOf(locale);
  const [dormitoryId, setDormitoryId] = useState("");
  const [kind, setKind] = useState<DocumentKind>("rules");
  const [view, setView] = useState<DocumentAdminView | null>(null);
  const [loadError, setLoadError] = useState(false);
  const [form, setForm] = useState({ title: "", body: "", changeNote: "" });
  const [asking, setAsking] = useState(false);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<{ tone: "success" | "error"; text: string } | null>(null);

  useEffect(() => {
    if (!loading && (!user || role !== "admin")) router.push("/");
  }, [user, role, loading, router]);

  const signedIn = !!user && role === "admin";
  const load = useCallback((dorm: string, which: DocumentKind) =>
    fetchDocument(dorm, dorm ? which : "")
      .then((answer) => {
        setView(answer);
        setLoadError(false);
        if (!dorm && answer.dormitories.length === 1) setDormitoryId(answer.dormitories[0].id);
        // The form starts from the newest version, so a change is an edit of the words in use.
        setForm({ title: answer.current?.title ?? "", body: answer.current?.body ?? "", changeNote: "" });
      })
      .catch(() => setLoadError(true)), []);
  useEffect(() => {
    if (signedIn) load(dormitoryId, kind);
  }, [signedIn, load, dormitoryId, kind]);

  if (loading || !user || role !== "admin") return <LoadingScreen label={t("texts.loading")} />;

  const current = view?.current ?? null;
  const next = (current?.version ?? 0) + 1;
  const body = cleanBody(form.body);
  const problem = form.body.trim() ? bodyProblem(kind, body) : null;
  const ready = !!dormitoryId && form.title.trim().length >= DOC_TITLE_MIN && body.length >= DOC_BODY_MIN && !problem && (next === 1 || form.changeNote.trim().length >= DOC_NOTE_MIN);
  const set = (key: keyof typeof form, value: string) => {
    setForm((f) => ({ ...f, [key]: value }));
    setAsking(false);
  };

  const publish = async () => {
    setBusy(true);
    setNote(null);
    try {
      const made = await publishDocument({ dormitoryId, kind, title: form.title.trim(), body, ...(next > 1 ? { changeNote: form.changeNote.trim() } : {}) });
      setNote({ tone: "success", text: t("texts.published", { version: made.version }) });
      await load(dormitoryId, kind);
    } catch (err) {
      setNote({ tone: "error", text: errorMessage(err) });
    } finally {
      setBusy(false);
      setAsking(false);
    }
  };

  return (
    <AppShell role="admin" name={user.name || user.email} onSignOut={() => signOut().then(() => router.push("/"))}>
      <PageHeader title={t("texts.title")} subtitle={t("texts.lead")} />
      {note && <div className="mb-5"><Alert tone={note.tone}>{note.text}</Alert></div>}
      {loadError && <div className="mb-5"><Alert tone="error">{t("texts.loadError")}</Alert></div>}

      <Card className="mb-5 grid gap-4 p-5 sm:grid-cols-2">
        <Field label={t("texts.dormitory")} required htmlFor="texts-dormitory">
          <select id="texts-dormitory" value={dormitoryId} onChange={(e) => setDormitoryId(e.target.value)} className={selectCls}>
            <option value="">{t("texts.dormitory.choose")}</option>
            {(view?.dormitories ?? []).map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
          </select>
        </Field>
        <Field label={t("texts.kind")} required htmlFor="texts-kind">
          <select id="texts-kind" value={kind} onChange={(e) => setKind(e.target.value as DocumentKind)} className={selectCls}>
            {DOCUMENT_KINDS.map((k) => <option key={k} value={k}>{t(`texts.kind.${k}`)}</option>)}
          </select>
        </Field>
        <p className="text-sm text-ink-2 sm:col-span-2">{t(`texts.kind.${kind}.about`)}</p>
      </Card>

      {!view && !loadError ? (
        <p className="flex items-center gap-2 text-sm text-ink-2"><Spinner /> {t("texts.loading")}</p>
      ) : !dormitoryId ? null : (
        <div className="grid gap-5 lg:grid-cols-2 lg:items-start">
          <section aria-labelledby="texts-current" className="min-w-0">
            <h2 id="texts-current" className="mb-3 text-base font-semibold text-ink">{t("texts.current")}</h2>
            {!current ? (
              <Card className="px-6 py-10 text-center">
                <p className="font-semibold text-ink">{t("texts.none")}</p>
                <p className="mt-1 text-sm text-ink-2">{t("texts.none.body")}</p>
              </Card>
            ) : (
              <Card className="p-5">
                <p className="text-xs text-ink-2">{t("texts.version.line", { version: current.version, date: momentLabel(current.publishedAt, dates), name: current.publishedBy ?? t("texts.unknown") })}</p>
                <h3 className="mt-2 break-words text-lg font-semibold text-ink">{current.title}</h3>
                <div className="mt-3 space-y-3 text-sm text-ink">
                  {paragraphsOf(current.body).map((p, i) => <p key={i} className="whitespace-pre-wrap break-words">{p}</p>)}
                </div>
                {view?.readers && (
                  <div className="mt-4 rounded-lg border-2 border-ink p-3 text-sm">
                    <p className="font-semibold text-ink">{t(kind === "rules" ? "texts.readers.rules" : "texts.readers.agreement", { accepted: view.readers.accepted, total: view.readers.total })}</p>
                    {view.readers.notYet.length > 0 && (
                      <div className="mt-2">
                        <p className="text-ink-2">{t("texts.readers.notYet", { count: view.readers.notYet.length })}</p>
                        <ul className="mt-1 max-h-48 list-disc overflow-y-auto pl-5 text-ink-2">{view.readers.notYet.map((name, i) => <li key={i}>{name}</li>)}</ul>
                      </div>
                    )}
                  </div>
                )}
              </Card>
            )}
            {(view?.versions.length ?? 0) > 1 && (
              <div className="mt-5">
                <h3 className="mb-2 text-sm font-semibold text-ink">{t("texts.versions")}</h3>
                <ul className="space-y-1 text-sm text-ink-2">
                  {view!.versions.map((v) => (
                    <li key={v.id}>{t("texts.version.short", { version: v.version, date: momentLabel(v.publishedAt, dates) })}{v.changeNote ? ` · ${v.changeNote}` : ""}</li>
                  ))}
                </ul>
              </div>
            )}
          </section>

          <Card className="p-5">
            <h2 className="text-base font-semibold text-ink">{t("texts.new", { version: next })}</h2>
            <p className="mt-1 text-sm text-ink-2">{t("texts.new.lead")}</p>
            <form
              className="mt-4 grid gap-4"
              onSubmit={(e) => {
                e.preventDefault();
                if (ready && !busy) setAsking(true);
              }}
            >
              <Field label={t("texts.field.title")} required htmlFor="texts-title">
                <input id="texts-title" value={form.title} onChange={(e) => set("title", e.target.value)} maxLength={DOC_TITLE_MAX} className={inputCls} />
              </Field>
              <Field
                label={t("texts.field.body")} required htmlFor="texts-body"
                hint={kind === "checklist" ? t("texts.hint.checklist", { max: CHECKLIST_MAX_ITEMS }) : kind === "confirmation" ? t("texts.hint.confirmation", { list: CONFIRMATION_PLACEHOLDERS.map((p) => `{${p}}`).join(", "), max: CONFIRMATION_TEXT_MAX }) : t("texts.hint.plain")}
              >
                <textarea id="texts-body" value={form.body} onChange={(e) => set("body", e.target.value)} rows={14} maxLength={DOC_BODY_MAX} className={cx(inputCls, "resize-y font-mono text-sm")} />
              </Field>
              {problem && <p className="-mt-2 text-sm font-semibold text-ink" role="status">{problem}</p>}
              {next > 1 && (
                <Field label={t("texts.field.changeNote")} required htmlFor="texts-note" hint={t("texts.field.changeNote.hint")}>
                  <input id="texts-note" value={form.changeNote} onChange={(e) => set("changeNote", e.target.value)} maxLength={DOC_NOTE_MAX} className={inputCls} />
                </Field>
              )}
              {!asking ? (
                <button type="submit" className={btn.primary} disabled={busy || !ready}>{t("texts.publish", { version: next })}</button>
              ) : (
                <ConfirmAsk
                  id="texts-confirm" busy={busy} onYes={publish} onNo={() => setAsking(false)}
                  question={t("texts.publish.confirm", { version: next, kind: t(`texts.kind.${kind}`) })}
                  note={t(kind === "rules" || kind === "agreement" ? "texts.publish.note.accept" : "texts.publish.note")} yes={t("texts.publish.yes")}
                />
              )}
            </form>
          </Card>
        </div>
      )}
    </AppShell>
  );
}
