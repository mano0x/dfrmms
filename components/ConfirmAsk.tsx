"use client";
import type { ReactNode } from "react";
import { useWords } from "@/lib/LanguageContext";
import { Spinner, btn } from "@/components/ui";

/**
 * The question before a change: what will happen, "Yes, ..." and
 * "Cancel". Nothing is sent before "Yes" is pressed. Extra fields that
 * belong to the answer (a reason) are given as children.
 */
export function ConfirmAsk({ id, question, note, yes, busy, disabled, onYes, onNo, children }: {
  id: string; question: string; note?: string; yes: string; busy: boolean; disabled?: boolean; onYes: () => void; onNo: () => void; children?: ReactNode;
}) {
  const { t } = useWords();
  return (
    <div role="alertdialog" aria-labelledby={id} className="mt-3 rounded-lg border-2 border-ink p-3">
      <p id={id} className="text-sm font-semibold text-ink">{question}</p>
      {note && <p className="mt-1 text-xs text-ink-2">{note}</p>}
      {children}
      <div className="mt-3 flex flex-wrap gap-2">
        <button type="button" autoFocus={!children} className={btn.primary} disabled={busy || disabled} onClick={onYes}>{busy ? <Spinner /> : yes}</button>
        <button type="button" className={btn.ghost} disabled={busy} onClick={onNo}>{t("queue.confirm.cancel")}</button>
      </div>
    </div>
  );
}
