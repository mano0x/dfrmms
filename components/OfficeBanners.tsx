"use client";
import { useEffect, useState } from "react";
import { useWords } from "@/lib/LanguageContext";
import { dateLocaleOf } from "@/lib/locale";
import { fetchNoticeBanners, type NoticeBanner } from "@/lib/office-notices-client";
import { momentLabel } from "@/lib/queue-words";
import { Icon, cx } from "@/components/ui";

/**
 * The notices of the dormitory office as banners on the student's fault
 * report page (fast mode, section 5): what the office already knows, so
 * that students need not report it. The server sends only the notices that
 * are active now and are for all dormitories or for the student's own
 * (lib/server/office-notices.ts). If they cannot be read, nothing is shown
 * and the page works as before.
 */
export function OfficeBanners() {
  const { t, locale } = useWords();
  const dates = dateLocaleOf(locale);
  const [banners, setBanners] = useState<NoticeBanner[]>([]);

  useEffect(() => {
    let active = true;
    fetchNoticeBanners().then((list) => active && setBanners(list)).catch(() => {});
    return () => {
      active = false;
    };
  }, []);

  if (banners.length === 0) return null;
  return (
    <section aria-label={t("notices.student.label")} className="mb-6 space-y-2">
      {banners.map((n) => (
        <div key={n.id} className={cx("rounded-xl bg-surface-2 px-4 py-3", n.type === "urgent" ? "border-2 border-ink" : "border border-line-strong")}>
          <p className="flex flex-wrap items-center gap-2 text-sm font-semibold text-ink">
            {n.type === "urgent" && <Icon.Alert width={16} height={16} strokeWidth={2.4} aria-hidden />}
            <span className="rounded-full border border-ink px-2 py-0.5 text-xs">{t(`notices.type.${n.type}`)}</span>
            <span className="break-words">{n.title}</span>
          </p>
          <p className="mt-1 whitespace-pre-wrap break-words text-sm text-ink">{n.message}</p>
          {n.endsAt && <p className="mt-1 text-xs text-ink-2">{t("notices.student.until", { date: momentLabel(n.endsAt, dates) })}</p>}
        </div>
      ))}
    </section>
  );
}
