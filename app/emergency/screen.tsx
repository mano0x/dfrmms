"use client";
import { EMERGENCY_NUMBER, telHref, type DutyNumber } from "@/lib/emergency";
import { useWords } from "@/lib/LanguageContext";
import { PublicPage } from "@/components/PublicPage";
import { Icon, btn, cx } from "@/components/ui";

/**
 * Emergency help, as anybody sees it without signing in: "Emergency? Call
 * 112" first and largest, then the duty number of each dormitory that has
 * one. Every number is a telephone link, so a phone can call it with one
 * touch. The numbers come from the server part of the page
 * (app/emergency/page.tsx); this part asks the server for nothing.
 */
export default function EmergencyScreen({ numbers, failed }: { numbers: DutyNumber[]; failed: boolean }) {
  const { t } = useWords();
  return (
    <PublicPage title={t("emergency.title")}>
      <section aria-labelledby="emergency-call" className="mt-6 rounded-xl border-2 border-ink bg-surface p-5 sm:p-6">
        <h2 id="emergency-call" className="flex items-start gap-3 text-2xl font-bold tracking-tight text-ink sm:text-3xl">
          <Icon.Alert width={30} height={30} className="mt-0.5 shrink-0" />
          {t("emergency.call", { number: EMERGENCY_NUMBER })}
        </h2>
        <p className="mt-3 text-sm leading-6 text-ink-2">{t("emergency.call.body", { number: EMERGENCY_NUMBER })}</p>
        <a href={telHref(EMERGENCY_NUMBER)} className={cx(btn.primary, "mt-4 text-lg")}>{EMERGENCY_NUMBER}</a>
      </section>

      <section aria-labelledby="emergency-duty" className="mt-8">
        <h2 id="emergency-duty" className="text-lg font-bold tracking-tight text-ink">{t("emergency.duty.title")}</h2>
        <p className="mt-2 text-sm leading-6 text-ink-2">{t("emergency.duty.lead")}</p>
        {failed ? (
          <p role="alert" className="mt-4 rounded-lg border border-line-strong bg-surface-2 px-3.5 py-2.5 text-sm font-medium text-ink">{t("emergency.duty.failed", { number: EMERGENCY_NUMBER })}</p>
        ) : numbers.length === 0 ? (
          <p className="mt-4 rounded-lg border border-line-strong bg-surface-2 px-3.5 py-2.5 text-sm text-ink">{t("emergency.duty.none", { number: EMERGENCY_NUMBER })}</p>
        ) : (
          <ul className="mt-4 divide-y divide-line rounded-xl border border-line bg-surface">
            {numbers.map((line) => (
              <li key={`${line.dormitory}-${line.phone}`} className="flex flex-wrap items-center justify-between gap-3 px-4 py-3">
                <span className="break-words text-base font-semibold text-ink">{line.dormitory}</span>
                <a href={telHref(line.phone)} className={cx(btn.secondary, "text-base font-semibold text-ink")} aria-label={t("emergency.duty.call", { dormitory: line.dormitory, phone: line.phone })}>{line.phone}</a>
              </li>
            ))}
          </ul>
        )}
      </section>

      <p className="mt-8 text-sm text-ink-2">{t("emergency.report")}</p>
    </PublicPage>
  );
}
