"use client";
import { useCallback, useEffect, useState } from "react";
import { SuppliesForm } from "@/components/CleaningRequests";
import { useRouter } from "next/navigation";
import { useAuth } from "@/lib/AuthContext";
import { useWords } from "@/lib/LanguageContext";
import { CLEANING_REASON_MAX, CLEANING_REASON_MIN, areaName, type MyRound } from "@/lib/cleaning";
import { fetchMyRounds, markCleaningRound, type MyRounds } from "@/lib/cleaning-client";
import { dateLocaleOf } from "@/lib/locale";
import { CATEGORY_VALUES } from "@/lib/maintenance";
import { valueWord } from "@/lib/queue-words";
import { errorMessage } from "@/lib/reports";
import { clockParts } from "@/lib/visit-time";
import { Alert, AppShell, Card, LoadingScreen, PageHeader, Spinner, btn, cx, inputCls, selectCls } from "@/components/ui";

type Note = { tone: "success" | "error"; text: string } | null;
type Category = (typeof CATEGORY_VALUES)[number];
/** Which question is open for which round: "done", or "could not clean". */
type Asking = { areaId: string; what: "done" | "could-not" } | null;

/**
 * The cleaner's page "My rounds" (fast mode, section 7), made for a phone:
 * today's rounds of the areas that are theirs, each with "Mark done" and
 * "Could not clean". Each first asks. "Could not clean" asks what is wrong
 * and why, and the server creates a fault report about the area
 * (lib/server/cleaning.ts). A round is marked once and cannot be changed.
 *
 * The server sends only this cleaner's own rounds and decides again, at
 * every mark, whether the area is theirs.
 */
export default function MyRoundsScreen() {
  const { user, role, loading, signOut } = useAuth();
  const router = useRouter();
  const { t, locale, messages } = useWords();
  const dates = dateLocaleOf(locale);
  const [mine, setMine] = useState<MyRounds | null>(null);
  const [loadError, setLoadError] = useState(false);
  const [asking, setAsking] = useState<Asking>(null);
  const [category, setCategory] = useState<Category>("other");
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<Note>(null);

  useEffect(() => {
    if (!loading && (!user || role !== "cleaner")) router.push("/");
  }, [user, role, loading, router]);

  const load = useCallback(() => fetchMyRounds().then((answer) => { setMine(answer); setLoadError(false); }).catch(() => setLoadError(true)), []);
  useEffect(() => {
    if (user && role === "cleaner") load();
  }, [user, role, load]);

  if (loading || !user || role !== "cleaner") return <LoadingScreen label={t("cleaning.my.loading")} />;

  const ask = (areaId: string, what: "done" | "could-not") => {
    setNote(null);
    setCategory("other");
    setReason("");
    setAsking({ areaId, what });
  };
  const mark = async (round: MyRound) => {
    if (!asking) return;
    setBusy(true);
    setNote(null);
    try {
      await markCleaningRound(round.areaId, asking.what === "done" ? { outcome: "done" } : { outcome: "could-not", category, reason: reason.trim() });
      await load();
      setNote({ tone: "success", text: t(asking.what === "done" ? "cleaning.my.saved.done" : "cleaning.my.saved.couldNot") });
      setAsking(null);
    } catch (err) {
      setNote({ tone: "error", text: errorMessage(err) });
    } finally {
      setBusy(false);
    }
  };

  const rounds = mine?.rounds ?? [];
  const cleaned = rounds.filter((round) => round.state === "done" || round.state === "could-not").length;
  const today = mine ? new Intl.DateTimeFormat(dates, { weekday: "long", day: "numeric", month: "long", timeZone: "UTC" }).format(new Date(`${mine.day}T12:00:00.000Z`)) : "";
  const timeOf = (at: string | null) => (at ? clockParts(new Date(at)).time : "");

  return (
    <AppShell role="cleaner" name={user.name || user.email} onSignOut={() => signOut().then(() => router.push("/"))}>
      <PageHeader title={t("cleaning.my.title")} subtitle={mine ? t("cleaning.my.lead", { date: today }) : undefined} />

      {note && <div className="mb-4" role="status"><Alert tone={note.tone}>{note.text}</Alert></div>}
      {loadError && <div className="mb-4"><Alert tone="error">{t("cleaning.my.loadError")}</Alert></div>}

      {!mine ? (
        !loadError && <p className="flex items-center gap-2 text-sm text-ink-2"><Spinner /> {t("cleaning.my.loading")}</p>
      ) : rounds.length === 0 ? (
        <Card className="px-6 py-12 text-center">
          <p className="font-semibold text-ink">{t("cleaning.my.empty.title")}</p>
          <p className="mt-1 text-sm text-ink-2">{t("cleaning.my.empty.body")}</p>
        </Card>
      ) : (
        <>
          <p className="mb-4 text-sm text-ink-2">{t("cleaning.my.counts", { marked: cleaned, total: rounds.length })}</p>
          <ul className="mx-auto max-w-2xl space-y-3">
            {rounds.map((round) => {
              const name = areaName(round, messages);
              const open = round.state === "due" || round.state === "late";
              const question = asking?.areaId === round.areaId ? asking.what : null;
              return (
                <li key={round.areaId}>
                  <Card className={cx("p-4", round.state === "late" && "border-2 border-ink")}>
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div className="min-w-0">
                        <h2 className="break-words text-base font-semibold text-ink">{name}</h2>
                        <p className="text-sm text-ink-2">{round.dormitory} · {t("cleaning.my.planned", { time: round.plannedTime })}</p>
                      </div>
                      <p className={cx("text-sm", round.state === "due" ? "text-ink-2" : "font-bold text-ink")}>
                        {round.state === "done" ? t("cleaning.state.done", { time: timeOf(round.markedAt) }) : round.state === "could-not" ? t("cleaning.card.couldNot") : t(round.state === "late" ? "cleaning.state.late" : "cleaning.state.due")}
                      </p>
                    </div>
                    {round.state === "could-not" && round.note && <p className="mt-2 break-words text-sm text-ink-2">{round.note}</p>}

                    {open && !question && (
                      <div className="mt-3 grid gap-2 sm:grid-cols-2">
                        <button type="button" className={btn.primary} disabled={busy} onClick={() => ask(round.areaId, "done")}>{t("cleaning.my.done")}</button>
                        <button type="button" className={btn.secondary} disabled={busy} onClick={() => ask(round.areaId, "could-not")}>{t("cleaning.my.couldNot")}</button>
                      </div>
                    )}

                    {/* Each mark first asks. Nothing is sent before "yes". */}
                    {open && question === "done" && (
                      <div role="alertdialog" aria-labelledby={`done-${round.areaId}`} className="mt-3 rounded-lg border-2 border-ink p-3">
                        <p id={`done-${round.areaId}`} className="text-sm font-semibold text-ink">{t("cleaning.my.done.confirm", { area: name })}</p>
                        <p className="mt-1 text-xs text-ink-2">{t("cleaning.my.once")}</p>
                        <div className="mt-3 flex flex-wrap gap-2">
                          <button type="button" autoFocus className={btn.primary} disabled={busy} onClick={() => mark(round)}>{busy ? <Spinner /> : t("cleaning.my.done.yes")}</button>
                          <button type="button" className={btn.ghost} disabled={busy} onClick={() => setAsking(null)}>{t("queue.confirm.cancel")}</button>
                        </div>
                      </div>
                    )}
                    {open && question === "could-not" && (
                      <div role="alertdialog" aria-labelledby={`not-${round.areaId}`} className="mt-3 rounded-lg border-2 border-ink p-3">
                        <p id={`not-${round.areaId}`} className="text-sm font-semibold text-ink">{t("cleaning.my.couldNot.title", { area: name })}</p>
                        <p className="mt-1 text-xs text-ink-2">{t("cleaning.my.couldNot.note")} {t("cleaning.my.once")}</p>
                        <label htmlFor={`not-category-${round.areaId}`} className="mb-1.5 mt-3 block text-sm font-medium text-ink">{t("cleaning.my.category")}</label>
                        <select id={`not-category-${round.areaId}`} value={category} onChange={(e) => setCategory(e.target.value as Category)} className={selectCls}>
                          {CATEGORY_VALUES.map((value) => <option key={value} value={value}>{valueWord(messages, "category", value)}</option>)}
                        </select>
                        <label htmlFor={`not-reason-${round.areaId}`} className="mb-1.5 mt-3 block text-sm font-medium text-ink">{t("cleaning.my.reason")}</label>
                        <textarea id={`not-reason-${round.areaId}`} value={reason} onChange={(e) => setReason(e.target.value)} rows={3} maxLength={CLEANING_REASON_MAX} className={cx(inputCls, "resize-y")} aria-describedby={`not-hint-${round.areaId}`} />
                        <p id={`not-hint-${round.areaId}`} className="mt-1 text-xs text-ink-2">{t("cleaning.my.reason.hint")}</p>
                        <div className="mt-3 flex flex-wrap gap-2">
                          <button type="button" className={btn.primary} disabled={busy || reason.trim().length < CLEANING_REASON_MIN} onClick={() => mark(round)}>{busy ? <Spinner /> : t("cleaning.my.couldNot.yes")}</button>
                          <button type="button" className={btn.ghost} disabled={busy} onClick={() => setAsking(null)}>{t("queue.confirm.cancel")}</button>
                        </div>
                      </div>
                    )}
                  </Card>
                </li>
              );
            })}
          </ul>
        </>
      )}
      <SuppliesForm />
    </AppShell>
  );
}
