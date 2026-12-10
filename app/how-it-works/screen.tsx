"use client";
import { useState } from "react";
import Link from "next/link";
import { PublicPage } from "@/components/PublicPage";
import { useWords } from "@/lib/LanguageContext";
import { WALKTHROUGH_STEPS } from "@/lib/onboarding";
import { Card, btn, cx } from "@/components/ui";

/**
 * The walk-through: one pretend report, "The kitchen tap drips", goes
 * through the five steps a real one goes through. "Next" and "Back" move
 * between the steps. Everything is on this page only: nothing is sent.
 */
export default function HowItWorksScreen() {
  const { t } = useWords();
  const [step, setStep] = useState(0);
  const at = WALKTHROUGH_STEPS[step];
  return (
    <PublicPage title={t("howItWorks.title")}>
      <p className="mt-4 text-sm leading-6 text-ink-2">{t("howItWorks.lead")}</p>
      <ol className="mt-6 flex flex-wrap gap-2" aria-label={t("howItWorks.steps")}>
        {WALKTHROUGH_STEPS.map((name, i) => (
          <li key={name} aria-current={i === step ? "step" : undefined} className={cx("rounded-full border px-3 py-1 text-xs font-semibold", i === step ? "border-ink bg-ink text-white" : i < step ? "border-ink text-ink" : "border-line text-ink-2")}>
            {i + 1}. {t(`howItWorks.${name}.short`)}
          </li>
        ))}
      </ol>
      <Card className="mt-5 p-5" aria-live="polite">
        <p className="text-xs font-semibold uppercase text-ink-2">{t("howItWorks.pretend")}</p>
        <h2 className="mt-1 text-lg font-semibold text-ink">{t("howItWorks.report")}</h2>
        <p className="mt-3 text-sm font-semibold text-ink">{t(`howItWorks.${at}.title`)}</p>
        <p className="mt-1 text-sm leading-6 text-ink-2">{t(`howItWorks.${at}.body`)}</p>
      </Card>
      <div className="mt-5 flex flex-wrap gap-2">
        <button type="button" className={btn.secondary} disabled={step === 0} onClick={() => setStep((s) => Math.max(0, s - 1))}>{t("howItWorks.back")}</button>
        {step < WALKTHROUGH_STEPS.length - 1 ? (
          <button type="button" className={btn.primary} onClick={() => setStep((s) => Math.min(WALKTHROUGH_STEPS.length - 1, s + 1))}>{t("howItWorks.next")}</button>
        ) : (
          <Link href="/" className={btn.primary}>{t("howItWorks.signIn")}</Link>
        )}
      </div>
      <p className="mt-6 text-xs text-muted">{t("howItWorks.nothingSaved")}</p>
    </PublicPage>
  );
}
