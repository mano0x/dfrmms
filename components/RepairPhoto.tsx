"use client";
import { useState } from "react";
import { completionPhotoOpen } from "@/lib/completion-photo";
import { useWords } from "@/lib/LanguageContext";
import { attachRepairPhoto, photoUrl, uploadPhoto, type Report } from "@/lib/reports";
import { ConfirmAsk } from "@/components/ConfirmAsk";
import { FilePicker, btn, cx } from "@/components/ui";

/**
 * The photo of the finished repair, as everybody who may see the report
 * sees it (Group E of the order of 2026-12-07, item 20;
 * lib/completion-photo.ts). Nothing is shown when the report has none. The
 * picture comes from the application's own address, which checks access on
 * every request.
 */
export function RepairPhotoView({ report, className }: { report: Report; className?: string }) {
  const { t } = useWords();
  if (!report.completionPhotoId) return null;
  return (
    <div className={className}>
      <p className="text-xs font-semibold uppercase tracking-wide text-muted">{t("repairPhoto.title")}</p>
      <a href={photoUrl(report.completionPhotoId)} target="_blank" rel="noreferrer" className="mt-1.5 block rounded-lg focus:outline-none focus-visible:ring-4 focus-visible:ring-ring">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={photoUrl(report.completionPhotoId)} alt={t("repairPhoto.alt", { title: report.title })} className="max-h-56 w-full rounded-lg border border-line bg-surface-2 object-contain" />
      </a>
    </div>
  );
}

/**
 * The same photo for the technician of the job, with the way to add or
 * replace it while the work is in progress or marked as done. The photo is
 * uploaded and attached only after "yes"; the server checks that the job is
 * this technician's and that the file is theirs.
 */
export function RepairPhoto({ report, busy, run }: { report: Report; busy: boolean; run: (action: () => Promise<Report>) => Promise<boolean> }) {
  const { t } = useWords();
  const [file, setFile] = useState<File | null>(null);
  const [asking, setAsking] = useState(false);
  const open = completionPhotoOpen(report.status);
  if (!open && !report.completionPhotoId) return null;

  return (
    <div>
      {report.completionPhotoId ? <RepairPhotoView report={report} /> : <p className="text-sm font-semibold text-ink">{t("repairPhoto.title")}</p>}
      {open && (
        <div className="mt-3">
          <p className="mb-2 text-xs text-ink-2">{t("repairPhoto.hint")}</p>
          <FilePicker file={file} onChange={(next) => { setFile(next); setAsking(false); }} label={t("repairPhoto.choose")} />
          {!asking ? (
            <button type="button" className={cx(btn.secondary, "mt-2 w-full")} disabled={busy || !file} onClick={() => setAsking(true)}>
              {t(report.completionPhotoId ? "repairPhoto.replace" : "repairPhoto.add")}
            </button>
          ) : (
            <ConfirmAsk
              id="repair-photo-confirm"
              question={t("repairPhoto.confirm")}
              note={t("repairPhoto.confirm.note")}
              yes={t("repairPhoto.yes")}
              busy={busy}
              disabled={!file}
              onYes={async () => {
                const id = report.id, chosen = file;
                if (!chosen) return;
                if (await run(async () => attachRepairPhoto(id, await uploadPhoto(chosen)))) setFile(null);
                setAsking(false);
              }}
              onNo={() => setAsking(false)}
            />
          )}
        </div>
      )}
    </div>
  );
}
