"use client";
import { useWords } from "@/lib/LanguageContext";
import type { MessageKey } from "@/lib/messages/en";
import { EMERGENCY_NUMBER, URGENCY_ORDER, callLink, responseHours, showsEmergencyWarning } from "@/lib/report-form";
import { Icon, btn, cx } from "@/components/ui";

/**
 * "How urgent is it?" on the report form (Phase 4, Step A): three cards,
 * each with everyday examples and the time within which the dormitory office
 * first reacts (from the settings file). Nothing is chosen for the resident.
 * Choosing "Emergency" shows a warning with a button that calls the
 * emergency number of the settings file.
 *
 * The chosen card is shown by a thick black border and a tick, never by
 * colour.
 */
export function UrgencyCards({ name, value, onChange }: { name: string; value: string; onChange: (value: string) => void }) {
  const { t } = useWords();
  return (
    <fieldset>
      <legend className="text-sm font-medium text-ink">{t("report.field.urgency")} <span aria-hidden>*</span></legend>
      <div className="mt-2 grid gap-2 md:grid-cols-3">
        {URGENCY_ORDER.map((urgency) => {
          const on = value === urgency;
          return (
            <label
              key={urgency}
              className={cx(
                "relative flex min-h-11 cursor-pointer flex-col rounded-lg border bg-surface p-3 text-left transition focus-within:ring-4 focus-within:ring-ring",
                on ? "border-2 border-ink bg-surface-2" : "border-line hover:border-line-strong",
              )}
            >
              <input type="radio" name={name} value={urgency} required checked={on} onChange={() => onChange(urgency)} className="sr-only" />
              <span className="flex items-center justify-between gap-2">
                <span className={cx("text-sm text-ink", on ? "font-bold" : "font-semibold")}>{t(`report.urgency.${urgency}` as MessageKey)}</span>
                {on && <Icon.Check width={16} height={16} aria-hidden />}
              </span>
              <span className="mt-1 text-xs leading-5 text-ink-2">{t(`report.urgency.${urgency}.examples` as MessageKey)}</span>
              <span className="mt-2 text-xs font-medium text-ink">{t("report.urgency.response", { hours: String(responseHours(urgency)) })}</span>
            </label>
          );
        })}
      </div>
      <p className="mt-2 text-xs text-muted">{t("report.urgency.note")}</p>
      {showsEmergencyWarning(value) && (
        <div role="alert" className="mt-3 rounded-lg border-2 border-ink bg-surface-2 p-4">
          <p className="flex items-start gap-2 text-sm font-bold text-ink">
            <Icon.Alert width={18} height={18} className="mt-0.5 shrink-0" aria-hidden />
            {t("report.emergency.title", { number: EMERGENCY_NUMBER })}
          </p>
          <p className="mt-1 text-sm text-ink-2">{t("report.emergency.body")}</p>
          <a href={callLink()} className={cx(btn.primary, "mt-3")}>{t("report.emergency.call", { number: EMERGENCY_NUMBER })}</a>
        </div>
      )}
    </fieldset>
  );
}
