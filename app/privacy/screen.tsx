"use client";
import { useWords } from "@/lib/LanguageContext";
import type { MessageKey } from "@/lib/messages/en";
import { PRIVACY_SECTIONS } from "@/lib/privacy";
import { PublicPage } from "@/components/PublicPage";

/**
 * The privacy notice: what is stored, who can read it, where it is kept,
 * what is in the browser and how long it is kept (lib/privacy.ts lists the
 * sections; docs/data-inventory.md is the source of the facts).
 *
 * It is a DRAFT and says so at the top. It states what the system does. It
 * holds no legal wording: who is responsible, the periods and the way to
 * make a request are marked "not entered yet" for the organisation to fill in.
 */
export default function PrivacyScreen() {
  const { t } = useWords();
  return (
    <PublicPage title={t("privacy.title")}>
      <p role="note" className="mt-4 rounded-lg border border-line-strong bg-surface-2 px-3.5 py-2.5 text-sm leading-6 text-ink">{t("privacy.draft")}</p>

      {PRIVACY_SECTIONS.map((section) => (
        <section key={section.id} aria-labelledby={`privacy-${section.id}`} className="mt-8 break-inside-avoid">
          <h2 id={`privacy-${section.id}`} className="text-lg font-bold tracking-tight text-ink">{t(`privacy.${section.id}.title` as MessageKey)}</h2>
          {section.points.length === 1 ? (
            <p className="mt-2 text-sm leading-6 text-ink-2">{t(section.points[0])}</p>
          ) : (
            <ul className="mt-2 list-disc space-y-2 pl-5 text-sm leading-6 text-ink-2">
              {section.points.map((point) => (
                <li key={point}>{t(point)}</li>
              ))}
            </ul>
          )}
        </section>
      ))}
    </PublicPage>
  );
}
