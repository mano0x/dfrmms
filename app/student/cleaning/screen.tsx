"use client";
import { useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { ConfirmAsk } from "@/components/ConfirmAsk";
import { RequestLine } from "@/components/CleaningRequests";
import { useAuth } from "@/lib/AuthContext";
import { areaName, daysLabel } from "@/lib/cleaning";
import { COMPLAINT_MAX, COMPLAINT_MIN } from "@/lib/cleaning-requests";
import { fetchMyCleaning, sendCleaningRequest, type MyCleaning } from "@/lib/cleaning-requests-client";
import { useWords } from "@/lib/LanguageContext";
import { errorMessage } from "@/lib/reports";
import { Alert, AppShell, Card, Field, LoadingScreen, PageHeader, Spinner, btn, cx, inputCls, selectCls } from "@/components/ui";

/**
 * The student's page "Cleaning" (Group G, item 31): the cleaning schedule of
 * the student's own dormitory (area, days, time; no cleaner's name), a form
 * to complain about one area, and the student's own complaints with the
 * answers. Sending first asks. The dormitory is the server's to know.
 */
export default function StudentCleaningScreen() {
  const { user, role, loading, signOut } = useAuth();
  const router = useRouter();
  const { t, messages } = useWords();
  const [mine, setMine] = useState<MyCleaning | null>(null);
  const [loadError, setLoadError] = useState(false);
  const [form, setForm] = useState({ areaId: "", text: "" });
  const [asking, setAsking] = useState(false);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<{ tone: "success" | "error"; text: string } | null>(null);

  useEffect(() => {
    if (!loading && (!user || role !== "student")) router.push("/");
  }, [user, role, loading, router]);
  const signedIn = !!user && role === "student";
  const load = useCallback(() => fetchMyCleaning().then((a) => { setMine(a); setLoadError(false); }).catch(() => setLoadError(true)), []);
  useEffect(() => {
    if (signedIn) load();
  }, [signedIn, load]);

  if (loading || !user || role !== "student") return <LoadingScreen label={t("cleaningReq.loading")} />;
  const ready = !!form.areaId && form.text.trim().length >= COMPLAINT_MIN;
  const send = async () => {
    setBusy(true);
    setNote(null);
    try {
      await sendCleaningRequest({ areaId: form.areaId, text: form.text.trim() });
      setForm({ areaId: "", text: "" });
      setNote({ tone: "success", text: t("cleaningReq.complaint.done") });
      await load();
    } catch (err) {
      setNote({ tone: "error", text: errorMessage(err) });
    } finally {
      setBusy(false);
      setAsking(false);
    }
  };
  const set = (key: "areaId" | "text", value: string) => {
    setForm((f) => ({ ...f, [key]: value }));
    setAsking(false);
  };

  return (
    <AppShell role="student" name={user.name || user.email} onSignOut={() => signOut().then(() => router.push("/"))}>
      <PageHeader title={t("cleaningReq.student.title")} subtitle={t("cleaningReq.student.lead")} />
      {note && <div className="mb-5"><Alert tone={note.tone}>{note.text}</Alert></div>}
      {loadError && <div className="mb-5"><Alert tone="error">{t("cleaningReq.loadError")}</Alert></div>}
      {!mine && !loadError ? (
        <p className="flex items-center gap-2 text-sm text-ink-2"><Spinner /> {t("cleaningReq.loading")}</p>
      ) : mine && !mine.dormitory ? (
        <p className="rounded-lg border border-line-strong bg-surface-2 px-3.5 py-2.5 text-sm text-ink-2">{t("cleaningReq.noRoom")}</p>
      ) : mine && (
        <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_minmax(0,26rem)] lg:items-start">
          <section aria-labelledby="cleaning-schedule" className="min-w-0">
            <h2 id="cleaning-schedule" className="mb-3 text-base font-semibold text-ink">{t("cleaningReq.schedule", { dormitory: mine.dormitory })}</h2>
            {mine.schedule.length === 0 ? (
              <p className="text-sm text-ink-2">{t("cleaningReq.schedule.none")}</p>
            ) : (
              <Card className="overflow-x-auto">
                <table className="w-full text-left text-sm">
                  <thead className="border-b border-line text-xs uppercase text-ink-2">
                    <tr><th className="px-4 py-3 font-medium">{t("cleaningReq.col.area")}</th><th className="px-4 py-3 font-medium">{t("cleaningReq.col.days")}</th><th className="px-4 py-3 font-medium">{t("cleaningReq.col.time")}</th></tr>
                  </thead>
                  <tbody>
                    {mine.schedule.map((line) => (
                      <tr key={line.areaId} className="border-b border-line last:border-0">
                        <td className="px-4 py-3 text-ink">{areaName(line, messages)}</td>
                        <td className="px-4 py-3 text-ink-2">{daysLabel(line.days, messages)}</td>
                        <td className="px-4 py-3 tabular-nums text-ink-2">{line.plannedTime}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </Card>
            )}
            {mine.mine.length > 0 && (
              <section aria-labelledby="cleaning-mine" className="mt-8">
                <h2 id="cleaning-mine" className="mb-3 text-base font-semibold text-ink">{t("cleaningReq.mine")}</h2>
                <ul className="space-y-3">{mine.mine.map((r) => <li key={r.id}><Card className="p-4"><RequestLine request={r} /></Card></li>)}</ul>
              </section>
            )}
          </section>
          {mine.schedule.length > 0 && (
            <Card className="p-5">
              <h2 className="text-base font-semibold text-ink">{t("cleaningReq.complaint.title")}</h2>
              <p className="mt-1 text-sm text-ink-2">{t("cleaningReq.complaint.lead")}</p>
              <form className="mt-4 grid gap-4" onSubmit={(e) => { e.preventDefault(); if (ready && !busy) setAsking(true); }}>
                <Field label={t("cleaningReq.col.area")} required htmlFor="complaint-area">
                  <select id="complaint-area" value={form.areaId} onChange={(e) => set("areaId", e.target.value)} className={selectCls}>
                    <option value="">{t("cleaningReq.area.choose")}</option>
                    {mine.schedule.map((line) => <option key={line.areaId} value={line.areaId}>{areaName(line, messages)}</option>)}
                  </select>
                </Field>
                <Field label={t("cleaningReq.complaint.field")} required htmlFor="complaint-text">
                  <textarea id="complaint-text" value={form.text} onChange={(e) => set("text", e.target.value)} rows={3} maxLength={COMPLAINT_MAX} className={cx(inputCls, "resize-y")} />
                </Field>
                {asking ? (
                  <ConfirmAsk id="complaint-confirm" busy={busy} onYes={send} onNo={() => setAsking(false)} question={t("cleaningReq.complaint.confirm")} note={t("cleaningReq.complaint.note")} yes={t("cleaningReq.complaint.yes")} />
                ) : (
                  <button type="submit" className={btn.primary} disabled={busy || !ready}>{t("cleaningReq.complaint.send")}</button>
                )}
              </form>
            </Card>
          )}
        </div>
      )}
    </AppShell>
  );
}
