"use client";
import { useEffect, useState } from "react";
import { isSharedArea } from "@/lib/fault-location";
import { useWords } from "@/lib/LanguageContext";
import { dateLocaleOf } from "@/lib/locale";
import { PLACE_HISTORY_SHOWN, type PlaceHistory as History } from "@/lib/queue-extras";
import { momentLabel, valueWord } from "@/lib/queue-words";
import { fetchPlaceHistory, type Report } from "@/lib/reports";
import { btn } from "@/components/ui";

/**
 * "Room history" in the administrator's report panel (Phase 5, Step C;
 * owner's prototype "phase5-reports-queue"): how many earlier reports came
 * from the same room or shared area, how many of them were of the same
 * category, and, behind "See history", the newest few as short lines. The
 * server counts them and sends no name of any person
 * (lib/server/queue-extras.ts).
 *
 * The panel it sits in is given the report's ID as its `key`, so for
 * another report this box starts closed and reads that report's history.
 */
export function PlaceHistory({ report, idPrefix }: { report: Report; idPrefix: string }) {
  const { t, locale, messages } = useWords();
  const dates = dateLocaleOf(locale);
  const [history, setHistory] = useState<History | null>(null);
  const [failed, setFailed] = useState(false);
  const [open, setOpen] = useState(false);

  useEffect(() => {
    let active = true;
    fetchPlaceHistory(report.id)
      .then((place) => active && setHistory(place))
      .catch(() => active && setFailed(true));
    return () => {
      active = false;
    };
  }, [report.id]);

  const listId = `${idPrefix}-place-list`;

  return (
    <section aria-labelledby={`${idPrefix}-place`} className="mt-5 rounded-xl bg-surface-2 p-4">
      <h3 id={`${idPrefix}-place`} className="text-sm font-semibold text-ink">{t(isSharedArea(report) ? "queue.place.title.shared" : "queue.place.title")}</h3>
      {failed ? (
        <p className="mt-1 text-sm text-ink-2">{t("queue.place.failed")}</p>
      ) : !history ? (
        <p className="mt-1 text-sm text-ink-2">…</p>
      ) : history.earlier === 0 ? (
        <p className="mt-1 text-sm text-ink-2">{t("queue.place.none")}</p>
      ) : (
        <>
          <p className="mt-1 text-sm text-ink">{t(history.earlier === 1 ? "queue.place.one" : "queue.place.many", { count: history.earlier, same: history.sameCategory })}</p>
          <button type="button" className={`${btn.ghost} -ml-3 mt-1 underline underline-offset-4`} aria-expanded={open} aria-controls={listId} onClick={() => setOpen(!open)}>
            {t(open ? "queue.place.hide" : "queue.place.see")}
          </button>
          {open && (
            <div id={listId}>
              <ul className="mt-1 divide-y divide-line border-y border-line">
                {history.latest.map((line) => (
                  <li key={line.id} className="py-2 text-sm">
                    <span className="block break-words font-medium text-ink">{line.title}</span>
                    <span className="block text-xs text-ink-2">{valueWord(messages, "category", line.category)} · {valueWord(messages, "status.staff", line.status)} · {momentLabel(line.createdAt, dates)}</span>
                  </li>
                ))}
              </ul>
              {history.earlier > history.latest.length && <p className="mt-2 text-xs text-ink-2">{t("queue.place.more", { shown: PLACE_HISTORY_SHOWN })}</p>}
            </div>
          )}
        </>
      )}
    </section>
  );
}
