"use client";
import { useEffect, useState } from "react";
import { ApiError } from "@/lib/api";
import { useWords } from "@/lib/LanguageContext";
import { fetchStaffSecondStep, resetStaffSecondStep, secondStepErrorKey } from "@/lib/second-step-client";
import { ConfirmAsk } from "@/components/ConfirmAsk";
import { Alert, Field, btn, inputCls } from "@/components/ui";

/**
 * One line in the box of a staff member on the administrator's Staff page:
 * is the sign-in code from an app on, and the way to switch it off for
 * somebody who lost the phone (item 26 of the order of 2026-12-07; FR-06,
 * SEC-18). The change asks first, needs a reason, and is checked and
 * logged by the server. Nothing else about the second step is shown: the
 * key and the recovery codes never reach this page.
 */
export function StaffSecondStep({ staffId, name }: { staffId: string; name: string }) {
  const { t, locale } = useWords();
  const [on, setOn] = useState<boolean | null | "unknown">(null);
  const [asking, setAsking] = useState(false);
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [done, setDone] = useState("");

  useEffect(() => {
    let active = true;
    fetchStaffSecondStep(staffId)
      .then((answer) => active && setOn(answer.on))
      .catch(() => active && setOn("unknown"));
    return () => {
      active = false;
    };
  }, [staffId]);

  const reset = async () => {
    setBusy(true);
    setError("");
    try {
      const answer = await resetStaffSecondStep(staffId, reason.trim());
      setOn(answer.on);
      setAsking(false);
      setReason("");
      setDone(t("secondStep.staff.done", { name }));
    } catch (err) {
      setError(locale === "en" && err instanceof ApiError ? err.message : t(secondStepErrorKey(err)));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="mt-3">
      <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 text-sm">
        <span className="text-ink-2">{t("secondStep.staff.label")}</span>
        <span className="font-medium text-ink">{on === null ? "…" : on === "unknown" ? t("secondStep.staff.unknown") : t(on ? "secondStep.staff.on" : "secondStep.staff.off")}</span>
      </div>
      {on === true && !asking && (
        <button type="button" className={`${btn.secondary} mt-2 w-full`} onClick={() => { setDone(""); setError(""); setAsking(true); }}>{t("secondStep.staff.reset")}</button>
      )}
      {asking && (
        <ConfirmAsk
          id={`second-step-reset-${staffId}`}
          question={t("secondStep.staff.confirm", { name })}
          note={t("secondStep.staff.note", { name })}
          yes={t("secondStep.staff.yes")}
          busy={busy}
          disabled={reason.trim().length < 5}
          onYes={reset}
          onNo={() => { setAsking(false); setReason(""); setError(""); }}
        >
          <div className="mt-3">
            <Field label={t("secondStep.staff.reason")} htmlFor={`second-step-reason-${staffId}`} required>
              <input id={`second-step-reason-${staffId}`} value={reason} onChange={(e) => setReason(e.target.value)} maxLength={200} className={inputCls} />
            </Field>
          </div>
        </ConfirmAsk>
      )}
      {error && <div className="mt-2"><Alert tone="error">{error}</Alert></div>}
      {done && <div className="mt-2"><Alert tone="success">{done}</Alert></div>}
    </div>
  );
}
