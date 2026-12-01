"use client";
import { useState } from "react";
import { openDoors } from "@/lib/visit";
import { useWords } from "@/lib/LanguageContext";
import { valueWord } from "@/lib/queue-words";
import { recordNoAccess, startWithoutCode, verifyVisit, type Report } from "@/lib/reports";
import { Field, btn, inputCls } from "@/components/ui";
import { isSharedArea } from "@/lib/fault-location";

/**
 * The technician's side of a visit, shown on a job that waits for the
 * visit. Work starts with the student's code, or through a way the report
 * allows; otherwise the technician records "nobody was there". There is no
 * plain "start" button for a fault in a room (owner's decision D52). The
 * buttons only mirror the rules: the server decides again (lib/visit.ts).
 * The words come from the language files.
 */
export function VisitStart({ report, busy, run }: { report: Report; busy: boolean; run: (action: () => Promise<Report>) => Promise<boolean> }) {
  const { t, messages } = useWords();
  const [code, setCode] = useState("");
  const [note, setNote] = useState("");
  const doors = openDoors({
    studentId: report.studentId, status: report.status, assignedToId: report.assignedToId,
    entryAllowed: report.entryAllowed, entryAuthorisedAt: report.entryAuthorisedAt, sharedArea: isSharedArea(report),
  });
  if (!doors.code && !doors.shared) return null;
  const heading = "text-xs font-semibold uppercase tracking-wide text-muted";

  if (doors.shared) {
    return (
      <div>
        <p className={heading}>{t("job.visit.title")}</p>
        <p className="mt-2 text-sm text-ink-2">{t("job.visit.shared", { place: valueWord(messages, "area", report.area) })}</p>
        <button type="button" className={`${btn.primary} mt-3 w-full sm:w-auto`} disabled={busy} onClick={() => run(() => startWithoutCode(report.id, "shared"))}>
          {t("job.visit.start")}
        </button>
      </div>
    );
  }

  return (
    <div>
      <p className={heading}>{t("job.visit.title")}</p>
      <p className="mt-2 text-sm text-ink-2">{t("job.visit.intro")}</p>
      <form
        className="mt-3 flex flex-wrap items-end gap-2"
        onSubmit={async (e) => {
          e.preventDefault();
          await run(() => verifyVisit(report.id, code));
          setCode("");
        }}
      >
        <div className="w-40">
          <Field label={t("visit.code")} required htmlFor={`visit-code-${report.id}`}>
            <input
              id={`visit-code-${report.id}`}
              value={code}
              onChange={(e) => setCode(e.target.value.replace(/\D/g, "").slice(0, 6))}
              inputMode="numeric"
              autoComplete="off"
              required
              pattern="[0-9]{6}"
              maxLength={6}
              placeholder={t("job.visit.code.placeholder")}
              className={`${inputCls} font-mono tracking-widest`}
            />
          </Field>
        </div>
        <button type="submit" className={btn.primary} disabled={busy || code.length !== 6}>{t("job.visit.start")}</button>
      </form>

      <p className={`${heading} mt-5`}>{t("job.visit.absent.title")}</p>
      {doors.absence ? (
        <div className="mt-2">
          <p className="text-sm text-ink-2">{t("job.visit.absent.allowed")}</p>
          <button type="button" className={`${btn.secondary} mt-2`} disabled={busy} onClick={() => run(() => startWithoutCode(report.id, "absence"))}>
            {t("job.visit.absent.enter")}
          </button>
        </div>
      ) : (
        <p className="mt-2 text-sm text-ink-2">{t("job.visit.absent.notAllowed")}</p>
      )}
      {doors.emergency && (
        <div className="mt-3">
          <p className="text-sm text-ink-2">{t("job.visit.emergency")}</p>
          <button type="button" className={`${btn.secondary} mt-2`} disabled={busy} onClick={() => run(() => startWithoutCode(report.id, "emergency"))}>
            {t("job.visit.emergency.enter")}
          </button>
        </div>
      )}
      <form
        className="mt-3 flex flex-wrap items-end gap-2"
        onSubmit={async (e) => {
          e.preventDefault();
          if (await run(() => recordNoAccess(report.id, note))) setNote("");
        }}
      >
        <div className="min-w-0 flex-1 basis-56">
          <Field label={t("job.visit.noAccess.note")} htmlFor={`no-access-${report.id}`}>
            <input id={`no-access-${report.id}`} value={note} onChange={(e) => setNote(e.target.value)} maxLength={300} placeholder={t("job.visit.noAccess.placeholder")} className={inputCls} />
          </Field>
        </div>
        <button type="submit" className={btn.secondary} disabled={busy}>{t("job.visit.noAccess")}</button>
      </form>
    </div>
  );
}
