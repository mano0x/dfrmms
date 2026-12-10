"use client";
import { useCallback, useEffect, useState } from "react";
import { WELCOME_CARDS } from "@/lib/onboarding";
import { fetchOnboarding, finishWelcome, tickItem, type MyOnboarding } from "@/lib/onboarding-client";
import { useWords } from "@/lib/LanguageContext";
import { errorMessage } from "@/lib/reports";
import { Alert, Card, btn, cx } from "@/components/ui";

/**
 * The three welcome cards (Group G, item 33; FR-UX-21): report a problem,
 * follow it, confirm it is fixed. On the student's first page they are
 * shown until the student presses "Skip" or "Done"; on Help they can be
 * opened again (`again`), and closing them there changes nothing.
 */
export function WelcomeCards({ again = false, onClose }: { again?: boolean; onClose: () => void }) {
  const { t } = useWords();
  const [busy, setBusy] = useState(false);
  const close = async () => {
    if (again) return onClose();
    setBusy(true);
    // Even if the mark cannot be saved, the cards close now; they come back at the next sign-in.
    await finishWelcome().catch(() => undefined);
    setBusy(false);
    onClose();
  };
  return (
    <section aria-labelledby="welcome-title" className="mb-6 rounded-xl border-2 border-ink p-4 sm:p-5">
      <h2 id="welcome-title" className="text-base font-semibold text-ink">{t("welcome.title")}</h2>
      <p className="mt-1 text-sm text-ink-2">{t("welcome.lead")}</p>
      <ol className="mt-4 grid gap-3 sm:grid-cols-3">
        {WELCOME_CARDS.map((card, i) => (
          <li key={card}>
            <Card className="h-full p-4">
              <p className="text-xs font-semibold text-ink-2">{t("welcome.step", { n: i + 1 })}</p>
              <p className="mt-1 text-sm font-semibold text-ink">{t(`welcome.${card}.title`)}</p>
              <p className="mt-1 text-sm text-ink-2">{t(`welcome.${card}.body`)}</p>
            </Card>
          </li>
        ))}
      </ol>
      <div className="mt-4 flex flex-wrap gap-2">
        <button type="button" className={btn.primary} disabled={busy} onClick={close}>{t("welcome.done")}</button>
        {!again && <button type="button" className={btn.ghost} disabled={busy} onClick={close}>{t("welcome.skip")}</button>}
      </div>
    </section>
  );
}

/**
 * The student's onboarding on their first page (Group G, item 33): the
 * welcome cards until they are closed, and the first-week checklist of the
 * dormitory during the first 30 days of the stay. Only the student sees
 * their own ticks. Nothing is shown when there is nothing to show.
 */
export function StudentOnboarding() {
  const { t } = useWords();
  const [mine, setMine] = useState<MyOnboarding | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState("");
  const load = useCallback(() => fetchOnboarding().then(setMine).catch(() => setMine(null)), []);
  useEffect(() => {
    load();
  }, [load]);
  if (!mine) return null;
  const tick = async (key: string, done: boolean) => {
    setBusy(key);
    setError("");
    try {
      await tickItem(key, done);
      setMine((m) => m && m.checklist ? { ...m, checklist: { ...m.checklist, items: m.checklist.items.map((item) => (item.key === key ? { ...item, done } : item)) } } : m);
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(null);
    }
  };
  const list = mine.checklist;
  const done = list ? list.items.filter((item) => item.done).length : 0;
  return (
    <>
      {/* Item 36 (FR-LO-01): where the dormitory is, on a public map. No map is drawn inside the site. */}
      {mine.map && (
        <p className="mb-4 text-sm text-ink-2">
          {t("map.line", { dormitory: mine.map.dormitory })}{" "}
          <a href={mine.map.link} target="_blank" rel="noopener noreferrer" className="inline-flex min-h-11 items-center font-medium text-ink underline underline-offset-4">{t("newHere.map")}</a>
        </p>
      )}
      {!mine.welcomeDone && <WelcomeCards onClose={() => setMine((m) => (m ? { ...m, welcomeDone: true } : m))} />}
      {list && list.items.length > 0 && (
        <section aria-labelledby="checklist-title" className="mb-6">
          <Card className="p-4 sm:p-5">
            <h2 id="checklist-title" className="text-base font-semibold text-ink">{t("checklist.title", { dormitory: list.dormitory })}</h2>
            <p className="mt-1 text-sm text-ink-2">{t("checklist.lead", { done, total: list.items.length })}</p>
            {error && <div className="mt-3"><Alert tone="error">{error}</Alert></div>}
            <ul className="mt-3 space-y-1">
              {list.items.map((item) => (
                <li key={item.key}>
                  <label className={cx("flex min-h-11 cursor-pointer items-center gap-3 rounded-lg px-2 text-sm", item.done ? "text-ink-2 line-through" : "text-ink")}>
                    <input type="checkbox" className="h-5 w-5 accent-black" checked={item.done} disabled={busy === item.key} onChange={(e) => tick(item.key, e.target.checked)} />
                    <span className="break-words">{item.text}</span>
                  </label>
                </li>
              ))}
            </ul>
            <p className="mt-2 text-xs text-muted">{t("checklist.private")}</p>
          </Card>
        </section>
      )}
    </>
  );
}

/** On Help: a button that opens the welcome cards again. Closing them there changes nothing. */
export function WelcomeAgain() {
  const { t } = useWords();
  const [open, setOpen] = useState(false);
  return open ? (
    <div className="mt-6"><WelcomeCards again onClose={() => setOpen(false)} /></div>
  ) : (
    <button type="button" className={cx(btn.secondary, "mt-6")} onClick={() => setOpen(true)}>{t("welcome.again")}</button>
  );
}
