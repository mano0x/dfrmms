"use client";
import { useEffect, useState } from "react";
import { fetchTimeline, type LogEntry } from "@/lib/reports";
import { isOverdue, targetLabel } from "@/lib/maintenance";
import { Icon, Spinner, cx } from "@/components/ui";
import { roleWord, type Reader } from "@/lib/plain-words";
import { useWords } from "@/lib/LanguageContext";
import { dateLocaleOf } from "@/lib/locale";
import { describeEntry } from "@/lib/history-words";
import { momentLabel } from "@/lib/queue-words";

/** History of one report: who did what and when, oldest first. */
export function Timeline({ reportId, refreshKey = 0, reader }: { reportId: string; refreshKey?: number; reader: Reader }) {
  const { t, locale, messages } = useWords();
  const dates = dateLocaleOf(locale);
  const [entries, setEntries] = useState<LogEntry[] | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let cancelled = false;
    fetchTimeline(reportId)
      .then((list) => {
        if (cancelled) return;
        setEntries(list);
        setFailed(false);
      })
      .catch((err) => {
        console.error("Could not load report history:", err);
        if (!cancelled) setFailed(true);
      });
    return () => {
      cancelled = true;
    };
  }, [reportId, refreshKey]);

  if (failed) return <p className="text-sm text-muted">{t("history.failed")}</p>;
  if (entries === null) {
    return (
      <p className="flex items-center gap-2 text-sm text-muted">
        <Spinner /> {t("history.loading")}
      </p>
    );
  }
  if (entries.length === 0) return <p className="text-sm text-muted">{t("history.empty")}</p>;

  return (
    <ol className="space-y-4">
      {entries.map((e, i) => {
        const { text, detail } = describeEntry(e, reader, messages, dates);
        const who = e.actorName;
        const role = e.actorRole ? roleWord(e.actorRole, reader, messages) : undefined;
        return (
          <li key={e.id} className="relative flex gap-3">
            {i < entries.length - 1 && <span aria-hidden className="absolute left-[5px] top-4 h-full w-px bg-line" />}
            <span aria-hidden className="relative mt-1.5 h-[11px] w-[11px] shrink-0 rounded-full border-2 border-ink bg-surface" />
            <div className="min-w-0">
              <p className="text-sm font-medium text-ink">{text}</p>
              {detail && <p className="mt-0.5 whitespace-pre-wrap break-words text-sm text-ink-2">{detail}</p>}
              <p className="mt-0.5 text-xs text-muted">
                {who ? `${who}${role ? ` (${role})` : ""} · ` : ""}
                {momentLabel(e.timestamp, dates)}
              </p>
            </div>
          </li>
        );
      })}
    </ol>
  );
}

/** Time left until (or past) the target resolution time of an active report. */
export function TargetBadge({ createdAt, priority, status }: { createdAt: Date | null | undefined; priority: string; status: string }) {
  const label = targetLabel(createdAt, priority, status);
  if (!label) return null;
  const overdue = isOverdue(createdAt, priority, status);
  return (
    <span
      className={cx(
        "inline-flex items-center gap-1 whitespace-nowrap rounded-full px-2 py-0.5 text-xs font-medium",
        overdue ? "bg-ink text-on-brand" : "text-muted ring-1 ring-inset ring-line"
      )}
      title="Target resolution time for this priority"
    >
      <Icon.Clock width={12} height={12} />
      {label}
    </span>
  );
}
