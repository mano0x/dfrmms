"use client";
import Link from "next/link";
import { useWords } from "@/lib/LanguageContext";
import type { MessageKey } from "@/lib/messages/en";
import { MANUAL_ROLES } from "@/lib/manual";
import type { Role } from "@/lib/roles";
import { PublicFooter } from "@/components/PublicPage";
import { Icon, btn } from "@/components/ui";

const STEPS = [1, 2, 3] as const;
const POINTS = [1, 2, 3, 4] as const;
const ROLE_ICON: Record<Role, typeof Icon.Clipboard> = { student: Icon.Clipboard, technician: Icon.Wrench, warden: Icon.Pin, cleaner: Icon.Check, admin: Icon.Users };

const sectionCls = "mx-auto max-w-5xl px-4 py-10 sm:px-8 sm:py-12";
const h2Cls = "text-xl font-bold tracking-tight text-ink sm:text-2xl";
const cardCls = "rounded-xl border border-line bg-surface p-5";

/**
 * What the first screen says below the sign-in box: how a fault report
 * goes, what each of the five roles gets, how personal data is treated, and
 * the way to the user manual and the privacy notice.
 *
 * The sign-in box stays at the top of the first screen (FR-UX-01): somebody
 * who comes to report a fault is not asked to click through a page first.
 * Everything here is text from lib/messages. It states what the system does
 * today, and no telephone number, address, price or promised time.
 */
export function Landing() {
  const { t } = useWords();
  return (
    <div id="how" className="scroll-mt-2 border-t border-line bg-bg">
      <section aria-labelledby="landing-how" className={sectionCls}>
        <h2 id="landing-how" className={h2Cls}>{t("landing.how.title")}</h2>
        <ol className="mt-6 grid gap-4 sm:grid-cols-3">
          {STEPS.map((n) => (
            <li key={n} className={cardCls}>
              <span aria-hidden className="grid h-9 w-9 place-items-center rounded-full bg-ink text-sm font-bold text-on-brand">{n}</span>
              <h3 className="mt-3 text-base font-semibold text-ink">{t(`landing.how.s${n}.title` as MessageKey)}</h3>
              <p className="mt-1 text-sm leading-6 text-ink-2">{t(`landing.how.s${n}.body` as MessageKey)}</p>
            </li>
          ))}
        </ol>
        {/* Group G, item 33: the walk-through of a pretend fault, and the page for people who are new (FR-UX-18, FR-UX-05). */}
        <div className="mt-6 flex flex-wrap gap-2">
          <Link href="/how-it-works" className={btn.secondary}>{t("landing.how.walk")}</Link>
          <Link href="/new-here" className={btn.secondary}>{t("landing.newHere")}</Link>
        </div>
      </section>

      <section aria-labelledby="landing-who" className="border-t border-line bg-surface-2">
        <div className={sectionCls}>
          <h2 id="landing-who" className={h2Cls}>{t("landing.who.title")}</h2>
          <ul className="mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {MANUAL_ROLES.map((role) => {
              const I = ROLE_ICON[role];
              return (
                <li key={role} className={cardCls}>
                  <I width={22} height={22} className="text-ink" />
                  <h3 className="mt-3 text-base font-semibold text-ink">{t(`landing.who.${role}.title` as MessageKey)}</h3>
                  <p className="mt-1 text-sm leading-6 text-ink-2">{t(`landing.who.${role}.body` as MessageKey)}</p>
                </li>
              );
            })}
          </ul>
        </div>
      </section>

      <section aria-labelledby="landing-data" className={sectionCls}>
        <h2 id="landing-data" className={h2Cls}>{t("landing.data.title")}</h2>
        <ul className="mt-6 grid gap-3 sm:grid-cols-2">
          {POINTS.map((n) => (
            <li key={n} className="flex gap-3 text-sm leading-6 text-ink-2">
              <Icon.Shield width={20} height={20} className="mt-0.5 shrink-0 text-ink" />
              {t(`landing.data.p${n}` as MessageKey)}
            </li>
          ))}
        </ul>
      </section>

      <section aria-labelledby="landing-links" className="border-t border-line bg-surface-2">
        <div className={sectionCls}>
          <h2 id="landing-links" className={h2Cls}>{t("landing.links.title")}</h2>
          <div className="mt-6 grid gap-4 sm:grid-cols-2">
            {([["/manual", "public.manual", "landing.links.manual.body"], ["/privacy", "public.privacy", "landing.links.privacy.body"], ["/apply", "public.apply", "landing.links.apply.body"]] as const).map(([href, title, body]) => (
              <Link key={href} href={href} className={`${cardCls} block min-h-11 transition hover:border-line-strong focus:outline-none focus-visible:ring-4 focus-visible:ring-ring`}>
                <span className="text-base font-semibold text-ink underline underline-offset-4">{t(title)}</span>
                <span className="mt-1 block text-sm leading-6 text-ink-2">{t(body)}</span>
              </Link>
            ))}
          </div>
          <a href="#top" className="mt-6 inline-flex min-h-11 items-center text-sm font-medium text-ink-2 underline underline-offset-4 hover:text-ink focus:outline-none focus-visible:ring-4 focus-visible:ring-ring">
            {t("landing.top")}
          </a>
        </div>
      </section>

      <PublicFooter />
    </div>
  );
}
