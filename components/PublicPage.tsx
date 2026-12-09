"use client";
import Link from "next/link";
import type { ReactNode } from "react";
import { useWords } from "@/lib/LanguageContext";
import { SETTINGS } from "@/lib/settings";
import { DraftNote, LanguageSwitch } from "@/components/LanguageSwitch";
import { Brand, btn } from "@/components/ui";

const linkCls = "inline-flex min-h-11 items-center rounded-lg px-1 text-sm font-medium text-ink-2 underline underline-offset-4 hover:text-ink focus:outline-none focus-visible:ring-4 focus-visible:ring-ring";

/**
 * The foot of every page that can be read without signing in: the pages
 * for everybody, the full name of the system and the emergency line.
 * Text only; it asks the server for nothing.
 */
export function PublicFooter() {
  const { t } = useWords();
  return (
    <footer className="border-t border-line bg-surface-2 print:hidden">
      <div className="mx-auto max-w-5xl px-4 py-6 sm:px-8">
        <nav aria-label={t("public.links")} className="flex flex-wrap gap-x-6 gap-y-1">
          <Link href="/" className={linkCls}>{t("public.signin")}</Link>
          <Link href="/manual" className={linkCls}>{t("public.manual")}</Link>
          <Link href="/privacy" className={linkCls}>{t("public.privacy")}</Link>
          <Link href="/emergency" className={linkCls}>{t("emergency.title")}</Link>
          <Link href="/apply" className={linkCls}>{t("public.apply")}</Link>
        </nav>
        <p className="mt-3 text-sm font-semibold text-ink">{t("signin.emergency", { number: SETTINGS.emergencyNumber })}</p>
        <p className="mt-1 text-xs text-muted">DFRMMS · {t("shell.system")}</p>
      </div>
    </footer>
  );
}

/**
 * The frame of a page that anybody may read without signing in (the user
 * manual, the privacy notice): the name of the system, the language switch
 * and the way to the sign-in box at the top, the content in one column that
 * is easy to read on a phone and on paper, and the foot above.
 *
 * Such a page shows text from lib/messages only. It reads no account and
 * calls no address under /api, so it has nothing to protect and nothing
 * that could leak (PUBLIC_PAGES in lib/roles.ts).
 */
export function PublicPage({ title, lead, action, children }: { title: string; lead?: string; action?: ReactNode; children: ReactNode }) {
  const { t } = useWords();
  return (
    <div className="flex min-h-screen flex-col bg-bg">
      <header className="border-b border-line bg-surface print:hidden">
        <div className="mx-auto flex max-w-3xl flex-wrap items-center justify-between gap-3 px-4 py-3 sm:px-6">
          <Link href="/" className="inline-flex min-h-11 items-center rounded-lg focus:outline-none focus-visible:ring-4 focus-visible:ring-ring">
            <Brand />
          </Link>
          <div className="flex items-center gap-2">
            <LanguageSwitch />
            <Link href="/" className={btn.primary}>{t("public.signin")}</Link>
          </div>
        </div>
      </header>

      <main className="mx-auto w-full max-w-3xl flex-1 px-4 py-8 sm:px-6 sm:py-10">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <h1 className="text-2xl font-bold tracking-tight text-ink sm:text-[28px]">{title}</h1>
          {action}
        </div>
        {lead && <p className="mt-2 max-w-2xl text-sm leading-6 text-ink-2">{lead}</p>}
        <DraftNote className="mt-2" />
        {children}
      </main>

      <PublicFooter />
    </div>
  );
}
