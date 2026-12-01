"use client";
import { useState } from "react";
import { telHref } from "@/lib/call-student";
import { useWords } from "@/lib/LanguageContext";
import { errorMessage, fetchStudentPhone, type Report } from "@/lib/reports";
import { Alert, Spinner, btn, cx } from "@/components/ui";

/**
 * "Call student", on the technician's job (Phase 5, Step B, second part;
 * lib/call-student.ts, decision D73). Shown only when the server says the
 * student asked to be called and has a number stored. The number is not on
 * the page until the technician asks for it; the server logs each such look
 * before it answers, and the page says so before the button. The number is
 * kept only in this component: it is gone when the job is closed.
 *
 * Give the component the job's ID as its `key`, so that a number shown for
 * one job is never shown on another.
 */
export function CallStudent({ report }: { report: Report }) {
  const { t } = useWords();
  const [phone, setPhone] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  if (!report.canCall) return null;

  const show = async () => {
    setBusy(true);
    setError("");
    try {
      setPhone(await fetchStudentPhone(report.id));
    } catch (err) {
      setError(errorMessage(err, t("job.call.failed")));
    } finally {
      setBusy(false);
    }
  };

  return (
    <section aria-labelledby="job-call-title">
      <h3 id="job-call-title" className="text-xs font-semibold uppercase tracking-wide text-muted">{t("job.call.title")}</h3>
      <p id="job-call-note" className="mt-2 text-sm text-ink-2">{t("job.call.note")}</p>
      {error && <div className="mt-3"><Alert tone="error">{error}</Alert></div>}
      {phone ? (
        <a href={telHref(phone)} className={cx(btn.primary, "mt-3 w-full")}>
          {t("job.call.dial", { number: phone })}
        </a>
      ) : (
        <button type="button" className={cx(btn.secondary, "mt-3 w-full")} disabled={busy} onClick={show} aria-describedby="job-call-note">
          {busy ? <Spinner /> : t("job.call.show")}
        </button>
      )}
    </section>
  );
}
