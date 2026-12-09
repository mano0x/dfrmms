"use client";
import { EMERGENCY_NUMBER, type DutyNumber } from "@/lib/emergency";
import { useWords } from "@/lib/LanguageContext";
import { en, message, type Messages } from "@/lib/messages/en";
import { lt } from "@/lib/messages/lt";
import { POSTER_STEPS } from "@/lib/poster";
import { PublicPage } from "@/components/PublicPage";
import { btn, cx } from "@/components/ui";

/** The poster's words in one language: the heading and the three steps. */
function Steps({ messages, lang }: { messages: Messages; lang: string }) {
  const say = (key: Parameters<typeof message>[0], values: Record<string, string | number> = {}) => message(key, values, messages);
  return (
    <section lang={lang} className="break-inside-avoid">
      <h2 className="text-2xl font-bold tracking-tight text-ink">{say("poster.heading")}</h2>
      <ol className="mt-3 list-decimal space-y-2 pl-6 text-base leading-7 text-ink">
        {POSTER_STEPS.map((step) => (
          <li key={step}>{say(step, { button: say("report.tab.submit") })}</li>
        ))}
      </ol>
    </section>
  );
}

/**
 * The poster as it is printed: the name of the system, the address in big
 * letters, the three steps in English and in Lithuanian, and the emergency
 * numbers. Both languages are always on the page, whatever language the
 * reader chose. "Print this page" opens the browser's own print window; the
 * header, the note above the poster and the foot are left out on paper.
 */
export default function PosterScreen({ address, numbers }: { address: string; numbers: DutyNumber[] }) {
  const { t } = useWords();
  return (
    <PublicPage
      title={t("poster.title")}
      action={
        <button type="button" onClick={() => window.print()} className={cx(btn.secondary, "print:hidden")}>
          {t("public.print")}
        </button>
      }
    >
      <p className="mt-2 max-w-2xl text-sm leading-6 text-ink-2 print:hidden">{t("poster.lead")}</p>

      <article className="mt-6 rounded-xl border-2 border-ink bg-surface p-6 sm:p-8 print:mt-0 print:border-0 print:p-0">
        <p className="text-sm font-semibold uppercase tracking-widest text-ink-2">DFRMMS · {message("shell.system", {}, en)}</p>

        {address && (
          <div className="mt-4 break-inside-avoid border-y-2 border-ink py-5 text-center">
            <p className="text-sm text-ink-2">{message("poster.address", {}, en)} · <span lang="lt">{message("poster.address", {}, lt)}</span></p>
            <p className="mt-2 break-all text-4xl font-bold tracking-tight text-ink sm:text-5xl">{address}</p>
          </div>
        )}

        <div className="mt-6 grid gap-8 sm:grid-cols-2 print:grid-cols-2">
          <Steps messages={en} lang="en" />
          <Steps messages={lt} lang="lt" />
        </div>

        <section className="mt-8 break-inside-avoid rounded-xl border-2 border-ink p-4 text-center">
          <p className="text-2xl font-bold tracking-tight text-ink">
            {message("emergency.call", { number: EMERGENCY_NUMBER }, en)} · <span lang="lt">{message("emergency.call", { number: EMERGENCY_NUMBER }, lt)}</span>
          </p>
          {numbers.length > 0 && (
            <ul className="mt-3 space-y-1 text-base text-ink">
              {numbers.map((line) => (
                <li key={`${line.dormitory}-${line.phone}`}>
                  {message("poster.duty", { dormitory: line.dormitory, phone: line.phone }, en)} · <span lang="lt">{message("poster.duty", { dormitory: line.dormitory, phone: line.phone }, lt)}</span>
                </li>
              ))}
            </ul>
          )}
        </section>
      </article>
    </PublicPage>
  );
}
