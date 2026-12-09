"use client";
import { useState } from "react";
import { ConfirmAsk } from "@/components/ConfirmAsk";
import { today } from "@/lib/accommodation";
import { EVENT_CAPACITY_MAX, EVENT_DAYS_AHEAD, EVENT_PLACE_MAX, EVENT_PLACE_MIN, EVENT_TEXT_MAX, EVENT_TEXT_MIN, EVENT_TITLE_MAX, EVENT_TITLE_MIN } from "@/lib/dorm-events";
import { sendEvent } from "@/lib/dorm-events-client";
import { isTime, plusDays, guestDayLabel } from "@/lib/guests";
import { useWords } from "@/lib/LanguageContext";
import { dateLocaleOf } from "@/lib/locale";
import { errorMessage } from "@/lib/reports";
import { Alert, Card, Field, btn, cx, inputCls, selectCls } from "@/components/ui";

const EMPTY = { title: "", description: "", place: "", date: "", from: "", until: "", capacity: "", dormitoryId: "" };

/**
 * The form for one event (Group G, item 28): a student's proposal, or an
 * event that a warden or an administrator publishes at once. Only an
 * administrator chooses the dormitory; for everybody else the server takes
 * it from its own records. Nothing is sent before the question is answered.
 */
export function EventForm({ mode, dormitories = [], onSent }: { mode: "propose" | "make"; dormitories?: { id: string; name: string }[]; onSent: () => Promise<unknown> | void }) {
  const { t, locale } = useWords();
  const dates = dateLocaleOf(locale);
  const [form, setForm] = useState(EMPTY);
  const [asking, setAsking] = useState(false);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<{ tone: "success" | "error"; text: string } | null>(null);
  const choosesDormitory = mode === "make" && dormitories.length > 1;
  const on = today();
  const set = (key: keyof typeof EMPTY, value: string) => {
    setForm((current) => ({ ...current, [key]: value }));
    setAsking(false);
  };
  const capacity = form.capacity.trim() === "" ? null : Number(form.capacity);
  // The same checks as the server, so that the button is offered only for an event the server can take.
  const ready = form.title.trim().length >= EVENT_TITLE_MIN && form.description.trim().length >= EVENT_TEXT_MIN && form.place.trim().length >= EVENT_PLACE_MIN
    && !!form.date && isTime(form.from) && isTime(form.until) && form.until > form.from
    && (capacity === null || (Number.isInteger(capacity) && capacity >= 1 && capacity <= EVENT_CAPACITY_MAX))
    && (!choosesDormitory || !!form.dormitoryId);

  const send = async () => {
    setBusy(true);
    setNote(null);
    try {
      const dormitoryId = mode === "make" ? (choosesDormitory ? form.dormitoryId : dormitories[0]?.id) : undefined;
      await sendEvent({
        title: form.title.trim(), description: form.description.trim(), place: form.place.trim(), date: form.date, from: form.from, until: form.until, capacity,
        ...(mode === "make" && dormitoryId ? { dormitoryId } : {}),
      });
      setForm(EMPTY);
      setNote({ tone: "success", text: t(mode === "make" ? "dormEvents.make.done" : "dormEvents.propose.done") });
      await onSent();
    } catch (err) {
      setNote({ tone: "error", text: errorMessage(err) });
    } finally {
      setBusy(false);
      setAsking(false);
    }
  };

  return (
    <Card className="p-5">
      <h2 className="text-base font-semibold text-ink">{t(mode === "make" ? "dormEvents.make.title" : "dormEvents.propose.title")}</h2>
      <p className="mt-1 text-sm text-ink-2">{t(mode === "make" ? "dormEvents.make.lead" : "dormEvents.propose.lead")}</p>
      {note && <div className="mt-3"><Alert tone={note.tone}>{note.text}</Alert></div>}
      <form
        className="mt-4 grid gap-4"
        onSubmit={(e) => {
          e.preventDefault();
          if (ready && !busy) setAsking(true);
        }}
      >
        {choosesDormitory && (
          <Field label={t("dormEvents.field.dormitory")} required htmlFor={`event-${mode}-dormitory`}>
            <select id={`event-${mode}-dormitory`} value={form.dormitoryId} onChange={(e) => set("dormitoryId", e.target.value)} className={selectCls}>
              <option value="">{t("dormEvents.field.dormitory.choose")}</option>
              {dormitories.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
            </select>
          </Field>
        )}
        <Field label={t("dormEvents.field.title")} required htmlFor={`event-${mode}-title`}>
          <input id={`event-${mode}-title`} value={form.title} onChange={(e) => set("title", e.target.value)} maxLength={EVENT_TITLE_MAX} autoComplete="off" className={inputCls} />
        </Field>
        <Field label={t("dormEvents.field.description")} required htmlFor={`event-${mode}-description`}>
          <textarea id={`event-${mode}-description`} value={form.description} onChange={(e) => set("description", e.target.value)} rows={3} maxLength={EVENT_TEXT_MAX} className={cx(inputCls, "resize-y")} />
        </Field>
        <Field label={t("dormEvents.field.place")} required htmlFor={`event-${mode}-place`} hint={t("dormEvents.field.place.hint")}>
          <input id={`event-${mode}-place`} value={form.place} onChange={(e) => set("place", e.target.value)} maxLength={EVENT_PLACE_MAX} autoComplete="off" className={inputCls} />
        </Field>
        <Field label={t("dormEvents.field.date")} required htmlFor={`event-${mode}-date`}>
          <input id={`event-${mode}-date`} type="date" value={form.date} min={on} max={plusDays(on, EVENT_DAYS_AHEAD)} onChange={(e) => set("date", e.target.value)} className={inputCls} />
        </Field>
        <div className="grid grid-cols-2 gap-3">
          <Field label={t("dormEvents.field.from")} required htmlFor={`event-${mode}-from`}>
            <input id={`event-${mode}-from`} type="time" value={form.from} onChange={(e) => set("from", e.target.value)} className={inputCls} />
          </Field>
          <Field label={t("dormEvents.field.until")} required htmlFor={`event-${mode}-until`}>
            <input id={`event-${mode}-until`} type="time" value={form.until} onChange={(e) => set("until", e.target.value)} className={inputCls} />
          </Field>
        </div>
        <Field label={t("dormEvents.field.capacity")} htmlFor={`event-${mode}-capacity`} hint={t("dormEvents.field.capacity.hint")}>
          <input id={`event-${mode}-capacity`} type="number" inputMode="numeric" min={1} max={EVENT_CAPACITY_MAX} step={1} value={form.capacity} onChange={(e) => set("capacity", e.target.value)} className={inputCls} />
        </Field>
        {!asking ? (
          <button type="submit" className={btn.primary} disabled={busy || !ready}>{t(mode === "make" ? "dormEvents.make.send" : "dormEvents.propose.send")}</button>
        ) : (
          <ConfirmAsk
            id={`event-${mode}-confirm`} busy={busy} onYes={send} onNo={() => setAsking(false)}
            question={t(mode === "make" ? "dormEvents.make.confirm" : "dormEvents.propose.confirm", { title: form.title.trim(), date: guestDayLabel(form.date, dates) })}
            note={t(mode === "make" ? "dormEvents.make.note" : "dormEvents.propose.note")}
            yes={t(mode === "make" ? "dormEvents.make.yes" : "dormEvents.propose.yes")}
          />
        )}
      </form>
    </Card>
  );
}
