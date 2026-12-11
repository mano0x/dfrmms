"use client";
import { useWords } from "@/lib/LanguageContext";
import { dateLocaleOf } from "@/lib/locale";
import { RETENTION_MONTHS } from "@/lib/retention";
import { dayLabel } from "@/lib/students";

/**
 * A line on a fault report whose photos were removed by the retention rule
 * (FR-34; lib/retention.ts): the report stays and says since when its
 * photos are gone. Nothing is shown for every other report.
 */
export function PhotosRemovedNote({ at }: { at: string | null | undefined }) {
  const { t, locale } = useWords();
  if (!at) return null;
  return <p className="mb-4 rounded-lg border border-line-strong bg-surface-2 px-3.5 py-2.5 text-sm text-ink-2">{t("report.photosRemoved", { date: dayLabel(at, dateLocaleOf(locale)), months: RETENTION_MONTHS.reportPhotos })}</p>;
}
