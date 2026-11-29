"use client";
import { useWords } from "@/lib/LanguageContext";
import { Brand, btn } from "./ui";

/**
 * Shown instead of a page when the server could not check who is signed in
 * (the identity service did not answer). Nobody is let in and nobody is
 * signed out: the reader is asked to try again.
 */
export function SessionTrouble() {
  const { t } = useWords();
  return (
    <div className="grid min-h-screen place-items-center bg-bg px-4">
      <div className="w-full max-w-sm text-center">
        <div className="flex justify-center">
          <Brand size="lg" />
        </div>
        <p role="alert" className="mt-6 text-sm leading-6 text-ink-2">{t("shell.unavailable")}</p>
        <button type="button" className={`${btn.primary} mt-6`} onClick={() => window.location.reload()}>
          {t("shell.tryAgain")}
        </button>
      </div>
    </div>
  );
}
