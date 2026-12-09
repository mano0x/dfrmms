"use client";
import { useEffect, useState } from "react";
import { canBeRejected } from "@/lib/closing";
import { useWords } from "@/lib/LanguageContext";
import { placeLine, valueWord } from "@/lib/queue-words";
import { errorMessage, fetchDuplicateInfo, mergeReport, type DuplicateInfo, type Report } from "@/lib/reports";
import { ConfirmAsk } from "@/components/ConfirmAsk";
import { Alert, btn, cx, selectCls } from "@/components/ui";

/**
 * Duplicates, in the administrator's reports queue (Group E of the order of
 * 2026-12-07, item 14; lib/duplicates.ts). It shows how many reports were
 * merged into this one, or which report this one was merged into, and,
 * before work has started, lets the administrator merge this report into
 * another unfinished report of the same dormitory. The server offers the
 * reports and checks the merge again; nothing is sent before "yes".
 */
export function MergeDuplicate({ report, titleId, onMerged }: { report: Report; titleId: string; onMerged: (updated: Report) => void }) {
  const { t, messages } = useWords();
  const [info, setInfo] = useState<DuplicateInfo | null>(null);
  const [failed, setFailed] = useState(false);
  const [asking, setAsking] = useState(false);
  const [intoId, setIntoId] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    let active = true;
    fetchDuplicateInfo(report.id)
      .then((answer) => { if (active) { setInfo(answer); setFailed(false); } })
      .catch(() => active && setFailed(true));
    return () => {
      active = false;
    };
  }, [report.id, report.status]);

  const mergeable = canBeRejected(report.status);
  if (!mergeable && !info?.into && !(info && info.merged > 0)) return null;

  const merge = async () => {
    setBusy(true);
    setError("");
    try {
      const updated = await mergeReport(report.id, intoId);
      setAsking(false);
      setIntoId("");
      onMerged(updated);
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="rounded-xl border border-line p-4">
      <p className="mb-1.5 block text-sm font-medium text-ink">{t("merge.title")}</p>
      {info?.into && <p className="text-sm text-ink">{t("merge.into", { title: info.into.title })}</p>}
      {info && info.merged > 0 && <p className="text-sm text-ink">{info.merged === 1 ? t("merge.count.one") : t("merge.count.many", { count: info.merged })}</p>}
      {mergeable && (
        <>
          <p className="mb-3 text-xs text-muted">{t("merge.hint")}</p>
          {error && <div className="mb-3"><Alert tone="error">{error}</Alert></div>}
          {!asking ? (
            <button type="button" className={cx(btn.secondary, "w-full")} disabled={busy} onClick={() => { setAsking(true); setError(""); }}>{t("merge.open")}</button>
          ) : (
            <ConfirmAsk id={`${titleId}-merge-confirm`} question={t("merge.confirm")} note={t("merge.confirm.note")} yes={t("merge.yes")} busy={busy} disabled={!intoId} onYes={merge} onNo={() => setAsking(false)}>
              <div className="mt-3">
                {failed ? (
                  <p className="text-sm text-ink">{t("merge.failed")}</p>
                ) : !info ? (
                  <p className="text-sm text-ink-2">{t("merge.loading")}</p>
                ) : info.candidates.length === 0 ? (
                  <p className="text-sm text-ink">{t("merge.none")}</p>
                ) : (
                  <>
                    <label htmlFor={`${titleId}-merge-into`} className="mb-1.5 block text-sm font-medium text-ink-2">{t("merge.keep")}</label>
                    <select id={`${titleId}-merge-into`} value={intoId} onChange={(e) => setIntoId(e.target.value)} className={selectCls}>
                      <option value="">{t("merge.choose")}</option>
                      {info.candidates.map((other) => {
                        const marks = [other.samePlace && t("merge.mark.place"), other.sameCategory && t("merge.mark.kind")].filter(Boolean).join(", ");
                        return <option key={other.id} value={other.id}>{`${other.title} · ${placeLine(messages, other)} · ${valueWord(messages, "status.staff", other.status)}${marks ? ` (${marks})` : ""}`}</option>;
                      })}
                    </select>
                  </>
                )}
              </div>
            </ConfirmAsk>
          )}
        </>
      )}
    </div>
  );
}
