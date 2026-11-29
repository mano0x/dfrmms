"use client";
import { LOCALES } from "@/lib/locale";
import { useWords } from "@/lib/LanguageContext";

/**
 * The language switch: English or Lithuanian. Two buttons, each at least
 * 44 px tall; the chosen one is filled. Each button names its language in
 * that language, so a reader finds their own whatever the page shows now.
 */
export function LanguageSwitch() {
  const { locale, setLocale, t } = useWords();
  return (
    <div role="group" aria-label={t("lang.label")} className="inline-flex shrink-0 rounded-lg border border-line bg-surface p-0.5">
      {LOCALES.map((option) => {
        const on = option === locale;
        return (
          <button
            key={option}
            type="button"
            lang={option}
            aria-pressed={on}
            aria-label={t(`lang.${option}`)}
            title={t(`lang.${option}`)}
            onClick={() => setLocale(option)}
            className={`min-h-11 min-w-11 rounded-md px-2 text-xs font-semibold uppercase tracking-wide transition focus:outline-none focus-visible:ring-4 focus-visible:ring-ring ${
              on ? "bg-ink text-on-brand" : "text-ink-2 hover:bg-surface-2 hover:text-ink"
            }`}
          >
            {option}
          </button>
        );
      })}
    </div>
  );
}

/** The note that the chosen language is an unchecked draft. Shown nowhere when the language is English. */
export function DraftNote({ className = "" }: { className?: string }) {
  const { draft, t } = useWords();
  if (!draft) return null;
  return <p className={`text-xs text-muted ${className}`}>{t("lang.draft")}</p>;
}
