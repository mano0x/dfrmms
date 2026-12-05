"use client";
import { useWords } from "@/lib/LanguageContext";
import { manualIn } from "@/lib/manual";
import { SETTINGS } from "@/lib/settings";
import { PublicPage } from "@/components/PublicPage";
import { Icon, btn, cx } from "@/components/ui";

/**
 * The user manual: a part for everybody and a part for each role, each
 * with its tasks as numbered steps (lib/manual.ts). The names of buttons
 * and tabs are taken from the interface texts themselves, in the language
 * the reader chose, so the manual and the pages cannot disagree.
 *
 * "Print this page" opens the browser's own print window; the header, the
 * contents list and the foot are left out on paper.
 */
export default function ManualScreen() {
  const { t, messages } = useWords();
  const parts = manualIn(messages);

  return (
    <PublicPage
      title={t("manual.title")}
      lead={t("manual.lead")}
      action={
        <button type="button" onClick={() => window.print()} className={cx(btn.secondary, "print:hidden")}>
          {t("public.print")}
        </button>
      }
    >
      <p className="mt-4 flex items-start gap-2 text-sm font-semibold text-ink">
        <Icon.Alert width={18} height={18} className="mt-0.5 shrink-0" />
        {t("signin.emergency", { number: SETTINGS.emergencyNumber })}
      </p>

      <nav aria-labelledby="manual-contents" className="mt-6 rounded-xl border border-line bg-surface p-5 print:hidden">
        <h2 id="manual-contents" className="text-base font-semibold text-ink">{t("public.contents")}</h2>
        <ul className="mt-2 grid gap-x-6 sm:grid-cols-2">
          {parts.map((part) => (
            <li key={part.id}>
              <a href={`#${part.id}`} className="inline-flex min-h-11 items-center text-sm font-medium text-ink-2 underline underline-offset-4 hover:text-ink focus:outline-none focus-visible:ring-4 focus-visible:ring-ring">
                {part.title}
              </a>
            </li>
          ))}
        </ul>
      </nav>

      {parts.map((part) => (
        <section key={part.id} id={part.id} aria-labelledby={`${part.id}-title`} className="mt-10 scroll-mt-4">
          <h2 id={`${part.id}-title`} className="text-xl font-bold tracking-tight text-ink">{part.title}</h2>
          <p className="mt-1 text-sm leading-6 text-ink-2">{part.intro}</p>
          {part.tasks.map((task) => (
            <div key={task.id} className="mt-4 break-inside-avoid rounded-xl border border-line bg-surface p-5">
              <h3 className="text-base font-semibold text-ink">{task.title}</h3>
              <ol className="mt-3 list-decimal space-y-2 pl-5 text-sm leading-6 text-ink-2">
                {task.steps.map((step, i) => (
                  <li key={i}>{step}</li>
                ))}
              </ol>
            </div>
          ))}
        </section>
      ))}

      <p className="mt-10 text-sm text-muted">{t("manual.help", { help: t("help.title") })}</p>
    </PublicPage>
  );
}
