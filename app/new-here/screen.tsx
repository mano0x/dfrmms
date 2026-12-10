"use client";
import Link from "next/link";
import { OfficeWeek } from "@/components/OfficeTimes";
import { PublicPage } from "@/components/PublicPage";
import { paragraphsOf } from "@/lib/dorm-documents";
import { useWords } from "@/lib/LanguageContext";
import type { NewHereDormitory } from "@/lib/onboarding";
import { Card, btn, cx } from "@/components/ui";

/**
 * "New here?" as anybody sees it: how to get a place, the dormitories with
 * their address, office times, map link and welcome text, and where to go
 * next. The facts come from the server part of the page; this part asks the
 * server for nothing. A text the office has not written is left out.
 */
export default function NewHereScreen({ dormitories, failed }: { dormitories: NewHereDormitory[]; failed: boolean }) {
  const { t } = useWords();
  const now = new Date();
  return (
    <PublicPage title={t("newHere.title")}>
      <p className="mt-4 text-sm leading-6 text-ink-2">{t("newHere.lead")}</p>
      <div className="mt-5 flex flex-wrap gap-2">
        <Link href="/apply" className={btn.primary}>{t("newHere.apply")}</Link>
        <Link href="/how-it-works" className={btn.secondary}>{t("newHere.how")}</Link>
        <Link href="/emergency" className={btn.secondary}>{t("newHere.emergency")}</Link>
        <Link href="/" className={btn.ghost}>{t("newHere.signIn")}</Link>
      </div>

      <section aria-labelledby="new-here-dormitories" className="mt-8">
        <h2 id="new-here-dormitories" className="text-lg font-bold tracking-tight text-ink">{t("newHere.dormitories")}</h2>
        {failed ? (
          <p role="alert" className="mt-4 rounded-lg border border-line-strong bg-surface-2 px-3.5 py-2.5 text-sm text-ink">{t("newHere.failed")}</p>
        ) : dormitories.length === 0 ? (
          <p className="mt-4 text-sm text-ink-2">{t("newHere.none")}</p>
        ) : (
          <ul className="mt-4 space-y-4">
            {dormitories.map((d) => (
              <li key={d.name}>
                <Card className="p-5">
                  <h3 className="text-base font-semibold text-ink">{d.name}</h3>
                  <p className="mt-1 text-sm text-ink-2">{d.address ?? t("newHere.noAddress")}</p>
                  {d.map && <a href={d.map} target="_blank" rel="noopener noreferrer" className={cx(btn.secondary, "mt-3")}>{t("newHere.map")}</a>}
                  <div className="mt-4">
                    <p className="text-sm font-semibold text-ink">{t("newHere.office")}</p>
                    {d.officeDays ? <OfficeWeek office={{ dormitoryId: "", dormitoryName: d.name, days: d.officeDays, note: d.officeNote, setAt: null }} now={now} /> : <p className="mt-1 text-sm text-ink-2">{t("newHere.noOffice")}</p>}
                  </div>
                  {d.welcome && (
                    <div className="mt-4 border-t border-line pt-4">
                      <p className="text-sm font-semibold text-ink">{d.welcome.title}</p>
                      <div className="mt-2 space-y-2 text-sm text-ink">{paragraphsOf(d.welcome.body).map((p, i) => <p key={i} className="whitespace-pre-wrap break-words">{p}</p>)}</div>
                    </div>
                  )}
                </Card>
              </li>
            ))}
          </ul>
        )}
      </section>
    </PublicPage>
  );
}
