"use client";
import { useEffect, useState } from "react";
import { errorMessage, fetchReport, fetchVisitCode, requestVisitCode, setEntryPermission, toDate, type Report, type VisitCodeView } from "@/lib/reports";
import { Alert, btn } from "@/components/ui";
import { isSharedArea } from "@/lib/fault-location";
import { useWords } from "@/lib/LanguageContext";
import { dateLocaleOf } from "@/lib/locale";
import type { MessageKey } from "@/lib/messages/en";
import { momentLabel } from "@/lib/queue-words";
import { CODE_TTL_MINUTES, MAX_CODES_PER_HOUR } from "@/lib/visit";

/** How the technician got in, as a key of the language files. */
const ENTRY_KEY: Record<string, MessageKey> = {
  code: "visit.entry.code",
  absence: "visit.entry.absence",
  emergency: "visit.entry.emergency",
  shared: "visit.entry.shared",
};

/** The hour and minute of a moment on the dormitory's clock, for "valid until 14:35". */
const clockTime = (at: Date | null, dateLocale: string): string | null =>
  at ? new Intl.DateTimeFormat(dateLocale, { timeZone: "Europe/Vilnius", hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).format(at) : null;

/** The question on the report form: may a technician enter when the resident is not there? No answer is chosen in advance. */
export function EntryChoice({ name, value, onChange }: { name: string; value: boolean | null; onChange: (value: boolean) => void }) {
  const { t } = useWords();
  const options = [
    { value: true, label: t("report.entry.yes") },
    { value: false, label: t("report.entry.no") },
  ];
  return (
    <fieldset>
      <legend className="text-sm font-medium text-ink">{t("report.entry.question")} <span aria-hidden>*</span></legend>
      <p className="mt-1 text-xs text-muted">{t("report.entry.note")}</p>
      <div className="mt-2 grid gap-1">
        {options.map((o) => (
          <label key={String(o.value)} className="flex min-h-11 cursor-pointer items-center gap-2 text-sm text-ink">
            <input type="radio" name={name} required checked={value === o.value} onChange={() => onChange(o.value)} className="h-4 w-4 accent-black" />
            {o.label}
          </label>
        ))}
      </div>
    </fieldset>
  );
}

/**
 * The resident's side of a technician's visit, shown on their own report.
 * While a technician is assigned and has not started, the resident can make
 * a one-time code and tell it to the technician at the door. The code comes
 * from the server once and is kept only in this component: it is gone when
 * the dialog closes. The server decides again who may ask (lib/visit.ts).
 * The words come from the language files. Three numbered steps say when
 * and where the code is made: at the door, with the button of this box.
 *
 * Below the code is the student's switch (Phase 5, Step B, decision D72):
 * "Allow the technician to enter without me", for this one report, and the
 * way to take it back, while the report waits for the visit. It first asks.
 * Only the student who sent the report gets this box at all.
 */
export function VisitCode({ report, onChanged }: { report: Report; onChanged: (updated: Report) => void }) {
  const { t, locale } = useWords();
  const dates = dateLocaleOf(locale);
  const waiting = report.status === "assigned" && !!report.assignedToId;
  const shared = isSharedArea(report);
  const [view, setView] = useState<VisitCodeView | null>(null);
  const [code, setCode] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [stateFailed, setStateFailed] = useState(false);
  // The switch waits for "yes" before anything is sent.
  const [asking, setAsking] = useState(false);

  useEffect(() => {
    if (!waiting || shared) return;
    let cancelled = false;
    fetchVisitCode(report.id)
      .then((v) => {
        if (cancelled) return;
        setView(v);
        setStateFailed(false);
      })
      .catch(() => {
        if (!cancelled) setStateFailed(true);
      });
    return () => {
      cancelled = true;
    };
  }, [report.id, report.updatedAt, waiting, shared]);

  const technician = report.assignedTo || t("visit.aTechnician");

  if (!waiting) {
    // After the visit: who was let in, how and when.
    const started = ["in-progress", "resolved", "closed"].includes(report.status) && report.workStartedAt && report.entryMode;
    if (!started) return null;
    return (
      <p className="mt-4 text-sm text-ink-2">
        <span className="font-medium text-ink">{t(ENTRY_KEY[report.entryMode ?? ""] ?? "visit.entry.shared")}:</span>{" "}
        {report.assignedTo || t("next.technician")}, {momentLabel(report.workStartedAt, dates)}
      </p>
    );
  }

  if (shared) return <p className="mt-4 text-sm text-ink-2">{t("visit.shared", { name: technician })}</p>;

  const act = async (work: () => Promise<void>, fallback: MessageKey) => {
    setBusy(true);
    setError("");
    try {
      await work();
    } catch (err) {
      setError(errorMessage(err, t(fallback)));
    } finally {
      setBusy(false);
    }
  };
  const makeCode = () =>
    act(async () => {
      const made = await requestVisitCode(report.id);
      setCode(made.code);
      setStateFailed(false);
      setView({ state: made.state, expiresAt: made.expiresAt, codesLeftThisHour: made.codesLeftThisHour });
    }, "visit.error.make");
  const refresh = () =>
    act(async () => {
      const updated = await fetchReport(report.id);
      setCode(null);
      onChanged(updated);
      if (updated.status === "assigned") setView(await fetchVisitCode(report.id));
    }, "visit.error.report");

  const changeEntry = (allowed: boolean) =>
    act(async () => {
      const updated = await setEntryPermission(report.id, allowed);
      setAsking(false);
      onChanged(updated);
    }, "visit.error.switch");

  const until = clockTime(view?.expiresAt ? toDate(view.expiresAt) : null, dates);
  const noneLeft = view !== null && view.codesLeftThisHour === 0;

  return (
    <section aria-labelledby="visit-code" className="mt-6 rounded-xl border border-ink/70 bg-surface p-4">
      <h3 id="visit-code" className="text-sm font-semibold text-ink">{t("visit.title")}</h3>
      <p className="mt-1 text-sm text-ink-2">{t("visit.intro", { name: technician })}</p>
      {/* When and where the code is made, in three plain steps. */}
      <h4 id="visit-steps" className="mt-3 text-sm font-semibold text-ink">{t("visit.steps.title")}</h4>
      <ol aria-labelledby="visit-steps" className="mt-2 space-y-2 text-sm text-ink">
        {[t("visit.step.1", { minutes: CODE_TTL_MINUTES }), t("visit.step.2", { make: t("visit.make"), mine: t("report.tab.mine") }), t("visit.step.3")].map((step, i) => (
          <li key={i} className="flex gap-2.5">
            <span aria-hidden className="grid h-5 w-5 shrink-0 place-items-center rounded-full border border-ink text-xs font-semibold text-ink">{i + 1}</span>
            <span>{step}</span>
          </li>
        ))}
      </ol>
      <p className="mt-3 text-sm font-medium text-ink">{t("visit.warning")}</p>

      {(error || stateFailed) && <div className="mt-3"><Alert tone="error">{error || t("visit.error.state")}</Alert></div>}

      {code && view?.state === "active" ? (
        <div className="mt-4" aria-live="polite">
          <p className="text-xs font-semibold uppercase tracking-wide text-muted">{t("visit.code")}</p>
          <p className="mt-1 break-all font-mono text-3xl font-semibold tracking-[0.3em] text-ink">{code}</p>
          <p className="mt-1 text-sm text-ink-2">{until ? t("visit.validUntil", { time: until }) : t("visit.validOnce")}</p>
        </div>
      ) : (
        view && view.state !== "none" && (
          <p className="mt-4 text-sm text-ink-2" aria-live="polite">
            {view.state === "active" && t("visit.earlier", { time: until ?? "—" })}
            {view.state === "expired" && t("visit.expired")}
            {view.state === "used" && t("visit.used")}
            {view.state === "void" && t("visit.void")}
          </p>
        )
      )}

      <div className="mt-4 flex flex-wrap gap-2">
        <button type="button" className={code ? btn.secondary : btn.primary} disabled={busy || noneLeft} onClick={makeCode}>
          {code || (view && view.state !== "none") ? t("visit.makeNew") : t("visit.make")}
        </button>
        <button type="button" className={btn.ghost} disabled={busy} onClick={refresh}>
          {t("visit.check")}
        </button>
      </div>
      {noneLeft && <p className="mt-2 text-xs text-muted">{t("visit.noneLeft", { count: MAX_CODES_PER_HOUR })}</p>}

      {/* The student's own choice for this report: may the technician enter when nobody is in? */}
      <div className="mt-4 border-t border-line pt-4">
        <h4 id="visit-switch" className="text-sm font-semibold text-ink">{t("visit.switch.title")}</h4>
        <p className="mt-1 text-sm text-ink-2">
          {t(report.entryAllowed ? "visit.allowed" : "visit.notAllowed")}
          {report.entryAuthorisedAt && ` ${t("visit.authorised")}`}
        </p>
        {!asking ? (
          <button type="button" className={`${btn.secondary} mt-3`} disabled={busy} onClick={() => setAsking(true)}>
            {t(report.entryAllowed ? "visit.switch.withdraw" : "visit.switch.allow")}
          </button>
        ) : (
          <div role="alertdialog" aria-labelledby="visit-switch-confirm" className="mt-3 rounded-lg border-2 border-ink p-3">
            <p id="visit-switch-confirm" className="text-sm font-semibold text-ink">{t(report.entryAllowed ? "visit.switch.withdraw.confirm" : "visit.switch.allow.confirm")}</p>
            <p className="mt-1 text-xs text-ink-2">{t(report.entryAllowed ? "visit.switch.withdraw.note" : "visit.switch.allow.note")}</p>
            <div className="mt-3 flex flex-wrap gap-2">
              <button type="button" autoFocus className={btn.primary} disabled={busy} onClick={() => changeEntry(!report.entryAllowed)}>{t("queue.confirm.yes")}</button>
              <button type="button" className={btn.ghost} disabled={busy} onClick={() => setAsking(false)}>{t("queue.confirm.cancel")}</button>
            </div>
          </div>
        )}
      </div>
    </section>
  );
}
