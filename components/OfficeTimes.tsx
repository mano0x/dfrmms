"use client";
import { useCallback, useEffect, useState } from "react";
import { useWords } from "@/lib/LanguageContext";
import { dateLocaleOf } from "@/lib/locale";
import type { MessageKey } from "@/lib/messages/en";
import { OFFICE_NOTE_MAX, WEEK_DAYS, officeToday, weekProblem, type DayTimes, type OfficeTimes } from "@/lib/office-times";
import { fetchOfficeTimes, fetchOfficeTimesForAdmin, saveOfficeTimes, type OfficeTimesForAdmin } from "@/lib/office-times-client";
import { momentLabel } from "@/lib/queue-words";
import { errorMessage } from "@/lib/reports";
import { Alert, Card, Spinner, btn, cx, inputCls, selectCls } from "@/components/ui";

const dayKey = (index: number): MessageKey => `office.day.${WEEK_DAYS[index]}` as MessageKey;

/** The seven days of one office as a small table, today's row marked. */
function Week({ office, now }: { office: OfficeTimes; now: Date }) {
  const { t } = useWords();
  if (!office.days) return <p className="mt-2 text-sm text-ink-2">{t("office.notSet")}</p>;
  const today = officeToday(office.days, now);
  return (
    <>
      <p className="mt-2 text-sm font-semibold text-ink">{today.openNow && today.times ? t("office.now.open", { time: today.times.to }) : t("office.now.closed")}</p>
      <table className="mt-2 w-full max-w-sm text-sm">
        <tbody>
          {office.days.map((times, index) => (
            <tr key={WEEK_DAYS[index]} className={cx(index === today.day ? "font-semibold text-ink" : "text-ink-2")}>
              <th scope="row" className="py-0.5 pr-4 text-left font-[inherit]">
                {t(dayKey(index))}
                {index === today.day && <span className="font-normal text-muted"> ({t("office.today")})</span>}
              </th>
              <td className="py-0.5 text-right tabular-nums">{times ? `${times.from}–${times.to}` : t("office.closed")}</td>
            </tr>
          ))}
        </tbody>
      </table>
      {office.note && (
        <p className="mt-3 whitespace-pre-wrap break-words rounded-lg border border-line-strong bg-surface-2 px-3 py-2 text-sm text-ink">
          <span className="font-semibold">{t("office.note")}</span> {office.note}
        </p>
      )}
    </>
  );
}

/**
 * The office times as a student sees them, on their first page and in Help
 * (Group C of the order of 2026-12-07, item 7). The server sends the
 * dormitory the student lives in, or every dormitory in use when they have
 * no room (lib/server/office-times.ts). If the times cannot be read,
 * nothing is shown and the page works as before.
 */
export function OfficeTimesCard({ className }: { className?: string }) {
  const { t } = useWords();
  const [offices, setOffices] = useState<OfficeTimes[] | null>(null);
  const [own, setOwn] = useState(false);
  const [now] = useState(() => new Date());

  useEffect(() => {
    let active = true;
    fetchOfficeTimes().then((list) => { if (active) { setOffices(list.offices); setOwn(list.own); } }).catch(() => {});
    return () => {
      active = false;
    };
  }, []);

  if (!offices || offices.length === 0) return null;
  return (
    <Card className={cx("p-5", className)}>
      <h2 className="text-base font-semibold text-ink">{t("office.title")}</h2>
      <p className="mt-1 text-sm text-ink-2">{own ? t("office.lead.own", { dormitory: offices[0].dormitoryName }) : t("office.lead.all")}</p>
      <div className={cx("mt-1", !own && "grid gap-5 sm:grid-cols-2")}>
        {offices.map((office) => (
          <section key={office.dormitoryId} aria-label={office.dormitoryName}>
            {!own && <h3 className="mt-3 text-sm font-semibold text-ink">{office.dormitoryName}</h3>}
            <Week office={office} now={now} />
          </section>
        ))}
      </div>
      <p className="mt-3 text-xs text-muted">{t("office.clock")}</p>
    </Card>
  );
}

type Row = { open: boolean; from: string; to: string };
const DEFAULT_ROW: Row = { open: false, from: "09:00", to: "17:00" };
const rowsOf = (days: readonly DayTimes[] | null): Row[] => WEEK_DAYS.map((_, index) => (days?.[index] ? { open: true, from: days[index]!.from, to: days[index]!.to } : { ...DEFAULT_ROW }));
const daysOf = (rows: readonly Row[]): DayTimes[] => rows.map((row) => (row.open ? { from: row.from, to: row.to } : null));

/**
 * The administrator's block "Office times" on the Notices page: choose a
 * dormitory, say for each day whether somebody is in the office and from
 * when to when, add a note, save. Saving first asks; the server checks the
 * role and every value again and writes the change to the security event
 * log (lib/server/office-times.ts).
 */
export function OfficeTimesEditor() {
  const { t, locale } = useWords();
  const dates = dateLocaleOf(locale);
  const [offices, setOffices] = useState<OfficeTimesForAdmin[] | null>(null);
  const [loadError, setLoadError] = useState(false);
  const [chosen, setChosen] = useState("");
  const [rows, setRows] = useState<Row[]>(() => rowsOf(null));
  const [text, setText] = useState("");
  const [asking, setAsking] = useState(false);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<{ tone: "success" | "error"; text: string } | null>(null);

  const show = useCallback((office: OfficeTimesForAdmin | undefined) => {
    setChosen(office?.dormitoryId ?? "");
    setRows(rowsOf(office?.days ?? null));
    setText(office?.note ?? "");
    setAsking(false);
  }, []);
  useEffect(() => {
    let active = true;
    fetchOfficeTimesForAdmin()
      .then((list) => { if (active) { setOffices(list); show(list[0]); } })
      .catch(() => { if (active) setLoadError(true); });
    return () => {
      active = false;
    };
  }, [show]);

  const office = offices?.find((one) => one.dormitoryId === chosen);
  const problem = weekProblem(daysOf(rows));
  const setRow = (index: number, change: Partial<Row>) => {
    setRows((current) => current.map((row, at) => (at === index ? { ...row, ...change } : row)));
    setAsking(false);
    setNote(null);
  };
  const save = async () => {
    if (!office) return;
    setBusy(true);
    setNote(null);
    try {
      const saved = await saveOfficeTimes(office.dormitoryId, daysOf(rows), text);
      setOffices((current) => (current ?? []).map((one) => (one.dormitoryId === saved.dormitoryId ? saved : one)));
      setNote({ tone: "success", text: t("office.edit.done") });
    } catch (err) {
      setNote({ tone: "error", text: errorMessage(err) });
    } finally {
      setBusy(false);
      setAsking(false);
    }
  };

  return (
    <Card className="mt-6 p-5">
      <h2 className="text-base font-semibold text-ink">{t("office.edit.title")}</h2>
      <p className="mt-1 text-sm text-ink-2">{t("office.edit.lead")}</p>
      {loadError && <div className="mt-3"><Alert tone="error">{t("office.edit.loadError")}</Alert></div>}
      {!offices && !loadError && <p className="mt-3 flex items-center gap-2 text-sm text-ink-2"><Spinner /> {t("notices.loading")}</p>}
      {office && (
        <form
          className="mt-4 grid max-w-2xl gap-4"
          onSubmit={(e) => {
            e.preventDefault();
            if (!problem && !busy) setAsking(true);
          }}
        >
          <div>
            <label htmlFor="office-dormitory" className="mb-1.5 block text-sm font-medium text-ink">{t("office.edit.dormitory")}</label>
            <select id="office-dormitory" value={chosen} className={cx(selectCls, "max-w-xs")} disabled={busy} onChange={(e) => { show(offices?.find((one) => one.dormitoryId === e.target.value)); setNote(null); }}>
              {(offices ?? []).map((one) => <option key={one.dormitoryId} value={one.dormitoryId}>{one.dormitoryName}</option>)}
            </select>
            <p className="mt-1.5 text-xs text-ink-2">
              {office.setAt ? t("office.edit.setBy", { name: office.setByName ?? t("role.badge.admin"), date: momentLabel(office.setAt, dates) }) : t("office.edit.never")}
            </p>
          </div>

          <ul className="grid gap-2">
            {rows.map((row, index) => {
              const day = t(dayKey(index));
              return (
                <li key={WEEK_DAYS[index]} className="flex flex-wrap items-center gap-x-4 gap-y-2 rounded-lg border border-line px-3 py-2">
                  <label className="flex min-h-11 w-40 items-center gap-2 text-sm font-medium text-ink">
                    <input type="checkbox" className="h-5 w-5 accent-black" checked={row.open} disabled={busy} onChange={(e) => setRow(index, { open: e.target.checked })} />
                    {day}
                  </label>
                  {row.open ? (
                    <div className="flex flex-wrap items-center gap-2">
                      <input type="time" aria-label={t("office.edit.day.from", { day })} value={row.from} disabled={busy} className={cx(inputCls, "w-32")} onChange={(e) => setRow(index, { from: e.target.value })} />
                      <span aria-hidden className="text-ink-2">–</span>
                      <input type="time" aria-label={t("office.edit.day.to", { day })} value={row.to} disabled={busy} className={cx(inputCls, "w-32")} onChange={(e) => setRow(index, { to: e.target.value })} />
                    </div>
                  ) : (
                    <span className="text-sm text-ink-2">{t("office.closed")}</span>
                  )}
                </li>
              );
            })}
          </ul>
          <p className="-mt-2 text-xs text-muted">{t("office.clock")}</p>
          {problem && <p role="alert" className="-mt-2 text-sm font-medium text-ink">{t("office.edit.problem")}</p>}

          <div>
            <label htmlFor="office-note" className="mb-1.5 block text-sm font-medium text-ink">{t("office.edit.note")}</label>
            <textarea id="office-note" value={text} rows={2} maxLength={OFFICE_NOTE_MAX} disabled={busy} className={cx(inputCls, "resize-y")} aria-describedby="office-note-hint" onChange={(e) => { setText(e.target.value); setAsking(false); setNote(null); }} />
            <p id="office-note-hint" className="mt-1 text-xs text-ink-2">{t("office.edit.note.hint", { count: text.length, max: OFFICE_NOTE_MAX })}</p>
          </div>

          {note && <Alert tone={note.tone}>{note.text}</Alert>}

          {!asking ? (
            <div><button type="submit" className={btn.primary} disabled={busy || !!problem}>{t("office.edit.save")}</button></div>
          ) : (
            <div role="alertdialog" aria-labelledby="office-confirm" className="rounded-lg border-2 border-ink p-3">
              <p id="office-confirm" className="text-sm font-semibold text-ink">{t("office.edit.confirm", { dormitory: office.dormitoryName })}</p>
              <p className="mt-1 text-xs text-ink-2">{t("office.edit.confirm.note")}</p>
              <div className="mt-3 flex flex-wrap gap-2">
                <button type="button" autoFocus className={btn.primary} disabled={busy} onClick={save}>{busy ? <Spinner /> : t("office.edit.yes")}</button>
                <button type="button" className={btn.ghost} disabled={busy} onClick={() => setAsking(false)}>{t("queue.confirm.cancel")}</button>
              </div>
            </div>
          )}
        </form>
      )}
    </Card>
  );
}

/** The week of office times, for other pages that show one (Group G, item 33: "New here?"). */
export { Week as OfficeWeek };
