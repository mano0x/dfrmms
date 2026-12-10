"use client";
import { useCallback, useEffect, useState } from "react";
import { OfficeCleaningRequests } from "@/components/CleaningRequests";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useAuth } from "@/lib/AuthContext";
import { useWords } from "@/lib/LanguageContext";
import { AREA_LABEL_MAX, CLEANING_KINDS, REMOVE_REASON_MAX, REMOVE_REASON_MIN, WEEKDAYS, areaName, daysLabel, type AreaLine, type CleaningKind, type RoundLine } from "@/lib/cleaning";
import { addCleaningArea, changeCleaningArea, fetchCleaning, removeCleaningArea, type CleaningBoard } from "@/lib/cleaning-client";
import { dateLocaleOf } from "@/lib/locale";
import { valueWord } from "@/lib/queue-words";
import { errorMessage } from "@/lib/reports";
import { clockParts } from "@/lib/visit-time";
import { Alert, AppShell, Card, Field, LoadingScreen, PageHeader, Spinner, btn, cx, inputCls, selectCls } from "@/components/ui";

type Note = { tone: "success" | "error"; text: string } | null;
type Form = { dormitoryId: string; kind: CleaningKind; label: string; days: number[]; plannedTime: string; cleanerId: string };
const EMPTY: Form = { dormitoryId: "", kind: "kitchen", label: "", days: [1, 2, 3, 4, 5, 6, 7], plannedTime: "08:00", cleanerId: "" };

const th = "px-2.5 py-3";
const td = "px-2.5 py-3 align-top";

/**
 * The administrator's Cleaning page (fast mode, section 7), laid out after
 * the owner's prototype (docs/prototype/admin, "parked-phase8-cleaning"):
 * four numbers, today's rounds, and the weekly schedule with "+ Add area".
 *
 * The simple version: areas, a weekly schedule, today's rounds. The cleaner
 * marks a round on their own page; this page shows it. Adding, changing and
 * removing an area first asks, and the server checks the role, the
 * dormitory and the cleaner again and writes the change to the security
 * event log (lib/server/cleaning.ts). What the prototype shows beyond this
 * is listed in docs/later.md.
 */
export default function CleaningScreen() {
  const { user, role, loading, signOut } = useAuth();
  const router = useRouter();
  const { t, locale, messages } = useWords();
  const dates = dateLocaleOf(locale);
  const [board, setBoard] = useState<CleaningBoard | null>(null);
  const [loadError, setLoadError] = useState(false);
  /** Closed, a new area, or the ID of the area that is being changed. */
  const [editing, setEditing] = useState<null | "new" | string>(null);
  const [form, setForm] = useState<Form>(EMPTY);
  const [asking, setAsking] = useState(false);
  const [removing, setRemoving] = useState<string | null>(null);
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<Note>(null);

  useEffect(() => {
    if (!loading && (!user || role !== "admin")) router.push("/");
  }, [user, role, loading, router]);

  const load = useCallback(() => fetchCleaning().then((answer) => { setBoard(answer); setLoadError(false); }).catch(() => setLoadError(true)), []);
  useEffect(() => {
    if (user && role === "admin") load();
  }, [user, role, load]);

  if (loading || !user || role !== "admin") return <LoadingScreen label={t("cleaning.loading")} />;

  const set = <K extends keyof Form>(key: K, value: Form[K]) => {
    setForm((current) => ({ ...current, [key]: value }));
    setAsking(false);
  };
  const open = (area?: AreaLine) => {
    setNote(null);
    setAsking(false);
    setRemoving(null);
    setEditing(area ? area.id : "new");
    setForm(area
      ? { dormitoryId: area.dormitoryId, kind: area.kind as CleaningKind, label: area.label, days: [...area.days], plannedTime: area.plannedTime, cleanerId: area.cleanerId ?? "" }
      : { ...EMPTY, dormitoryId: board?.dormitories[0]?.id ?? "" });
  };
  const toggleDay = (day: number) => set("days", form.days.includes(day) ? form.days.filter((d) => d !== day) : [...form.days, day].sort((a, b) => a - b));
  const ready = !!form.dormitoryId && form.days.length > 0 && /^([01]\d|2[0-3]):[0-5]\d$/.test(form.plannedTime);
  const formName = areaName(form, messages);
  const formDormitory = board?.dormitories.find((d) => d.id === form.dormitoryId)?.name ?? "";

  const save = async () => {
    setBusy(true);
    setNote(null);
    try {
      const schedule = { label: form.label.trim(), days: form.days as AreaLine["days"], plannedTime: form.plannedTime, cleanerId: form.cleanerId || null };
      if (editing === "new") await addCleaningArea({ dormitoryId: form.dormitoryId, kind: form.kind, ...schedule });
      else if (editing) await changeCleaningArea(editing, schedule);
      await load();
      setNote({ tone: "success", text: t(editing === "new" ? "cleaning.done.added" : "cleaning.done.changed") });
      setEditing(null);
    } catch (err) {
      setNote({ tone: "error", text: errorMessage(err) });
    } finally {
      setBusy(false);
      setAsking(false);
    }
  };
  const remove = async (id: string) => {
    setBusy(true);
    setNote(null);
    try {
      await removeCleaningArea(id, reason);
      await load();
      setNote({ tone: "success", text: t("cleaning.done.removed") });
      setRemoving(null);
      setReason("");
    } catch (err) {
      setNote({ tone: "error", text: errorMessage(err) });
    } finally {
      setBusy(false);
    }
  };

  const today = board ? new Intl.DateTimeFormat(dates, { weekday: "long", day: "numeric", month: "long", timeZone: "UTC" }).format(new Date(`${board.day}T12:00:00.000Z`)) : "";
  /** The state of a round in words, as the prototype writes it. */
  const stateWords = (round: RoundLine): string => {
    if (round.state === "done") return t("cleaning.state.done", { time: round.markedAt ? clockParts(new Date(round.markedAt)).time : "" });
    if (round.state === "could-not") return t("cleaning.state.couldNot", { reason: round.note ?? "" });
    return t(round.state === "late" ? "cleaning.state.late" : "cleaning.state.due");
  };
  const counts = board?.counts;
  const tiles = counts
    ? [
        { label: t("cleaning.card.cleaned"), value: counts.cleaned, strong: false },
        { label: t("cleaning.card.due"), value: counts.due, strong: false },
        { label: t("cleaning.card.late"), value: counts.late, strong: counts.late > 0 },
        { label: t("cleaning.card.couldNot"), value: counts.couldNot, strong: counts.couldNot > 0 },
      ]
    : [];

  return (
    <AppShell role="admin" name={user.name || user.email || t("role.badge.admin")} onSignOut={() => signOut().then(() => router.push("/"))}>
      <PageHeader
        title={t("cleaning.title")}
        subtitle={board ? t("cleaning.lead", { date: today }) : undefined}
        action={<button type="button" className={btn.primary} disabled={!board || busy} onClick={() => open()}>+ {t("cleaning.add")}</button>}
      />

      {note && <div className="mb-5" role="status"><Alert tone={note.tone}>{note.text}</Alert></div>}
      {loadError && <div className="mb-5"><Alert tone="error">{t("cleaning.loadError")}</Alert></div>}

      {!board ? (
        !loadError && <p className="flex items-center gap-2 text-sm text-ink-2"><Spinner /> {t("cleaning.loading")}</p>
      ) : (
        <>
          <dl aria-label={t("cleaning.figures.label")} className="mb-5 grid grid-cols-2 gap-3 md:grid-cols-4">
            {tiles.map((tile) => (
              <div key={tile.label} className={cx("rounded-xl bg-surface px-4 py-3", tile.strong ? "border-2 border-ink" : "border border-line")}>
                <dt className="text-sm text-ink-2">{tile.label}</dt>
                <dd className="mt-0.5 text-2xl font-bold tabular-nums tracking-tight text-ink">{tile.value}</dd>
              </div>
            ))}
          </dl>

          {editing && (
            <Card className="mb-5 p-5">
              <h2 className="text-base font-semibold text-ink">{t(editing === "new" ? "cleaning.form.new" : "cleaning.form.edit")}</h2>
              <form
                className="mt-4 grid gap-4"
                onSubmit={(e) => {
                  e.preventDefault();
                  if (ready && !busy) setAsking(true);
                }}
              >
                <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                  <Field label={t("cleaning.field.dormitory")} required htmlFor="area-dormitory">
                    {/* The dormitory and the kind of an area are chosen once: a fault report about the area names them. */}
                    <select id="area-dormitory" value={form.dormitoryId} onChange={(e) => set("dormitoryId", e.target.value)} disabled={editing !== "new"} className={selectCls}>
                      {board.dormitories.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
                    </select>
                  </Field>
                  <Field label={t("cleaning.field.kind")} required htmlFor="area-kind">
                    <select id="area-kind" value={form.kind} onChange={(e) => set("kind", e.target.value as CleaningKind)} disabled={editing !== "new"} className={selectCls}>
                      {CLEANING_KINDS.map((kind) => <option key={kind} value={kind}>{valueWord(messages, "area", kind)}</option>)}
                    </select>
                  </Field>
                  <Field label={t("cleaning.field.label")} htmlFor="area-label" hint={t("cleaning.field.label.hint")}>
                    <input id="area-label" value={form.label} onChange={(e) => set("label", e.target.value)} maxLength={AREA_LABEL_MAX} className={inputCls} />
                  </Field>
                </div>
                <fieldset>
                  <legend className="mb-1.5 block text-sm font-medium text-ink">{t("cleaning.field.days")} <span aria-hidden>*</span></legend>
                  <div className="flex flex-wrap gap-2">
                    {WEEKDAYS.map((day) => (
                      <label key={day} className={cx("inline-flex min-h-11 cursor-pointer items-center gap-2 rounded-lg border px-3 text-sm font-medium focus-within:ring-4 focus-within:ring-ring", form.days.includes(day) ? "border-ink bg-ink text-on-brand" : "border-line bg-surface text-ink")}>
                        <input type="checkbox" className="sr-only" checked={form.days.includes(day)} onChange={() => toggleDay(day)} />
                        {t(`cleaning.day.${day}`)}
                      </label>
                    ))}
                  </div>
                  {form.days.length === 0 && <p role="alert" className="mt-1.5 text-sm font-medium text-ink">{t("cleaning.field.days.none")}</p>}
                </fieldset>
                <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                  <Field label={t("cleaning.field.time")} required htmlFor="area-time" hint={t("cleaning.field.time.hint")}>
                    <input id="area-time" type="time" value={form.plannedTime} onChange={(e) => set("plannedTime", e.target.value)} className={inputCls} />
                  </Field>
                  <Field label={t("cleaning.field.cleaner")} htmlFor="area-cleaner" hint={board.cleaners.length === 0 ? t("cleaning.cleaner.missing") : undefined}>
                    <select id="area-cleaner" value={form.cleanerId} onChange={(e) => set("cleanerId", e.target.value)} className={selectCls}>
                      <option value="">{t("cleaning.nobody")}</option>
                      {board.cleaners.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
                    </select>
                  </Field>
                </div>
                {board.cleaners.length === 0 && (
                  <p className="-mt-2 text-sm text-ink-2">
                    <Link href="/admin/users" className="inline-flex min-h-11 items-center font-medium text-ink underline underline-offset-4">{t("nav.users")}</Link>
                  </p>
                )}

                {!asking ? (
                  <div className="flex flex-wrap gap-2">
                    <button type="submit" className={btn.primary} disabled={busy || !ready}>{t(editing === "new" ? "cleaning.save.add" : "cleaning.save.edit")}</button>
                    <button type="button" className={btn.ghost} disabled={busy} onClick={() => setEditing(null)}>{t("queue.confirm.cancel")}</button>
                  </div>
                ) : (
                  <div role="alertdialog" aria-labelledby="area-confirm" className="rounded-lg border-2 border-ink p-3">
                    <p id="area-confirm" className="text-sm font-semibold text-ink">{t(editing === "new" ? "cleaning.confirm.add" : "cleaning.confirm.edit", { area: formName, dormitory: formDormitory })}</p>
                    <p className="mt-1 text-xs text-ink-2">{t("cleaning.confirm.note")}</p>
                    <div className="mt-3 flex flex-wrap gap-2">
                      <button type="button" autoFocus className={btn.primary} disabled={busy} onClick={save}>{busy ? <Spinner /> : t(editing === "new" ? "cleaning.yes.add" : "cleaning.yes.edit")}</button>
                      <button type="button" className={btn.ghost} disabled={busy} onClick={() => setAsking(false)}>{t("queue.confirm.cancel")}</button>
                    </div>
                  </div>
                )}
              </form>
            </Card>
          )}

          <div className="grid gap-5 xl:grid-cols-[minmax(0,1fr)_24rem] xl:items-start">
            <Card className="min-w-0 p-4 sm:p-5">
              <h2 id="cleaning-rounds" className="text-base font-semibold text-ink">{t("cleaning.rounds.title")}</h2>
              {board.rounds.length === 0 ? (
                <p className="mt-3 text-sm text-ink-2">{t("cleaning.rounds.empty")}</p>
              ) : (
                <div className="mt-2 overflow-x-auto">
                  <table aria-labelledby="cleaning-rounds" className="w-full text-sm">
                    <thead>
                      <tr className="border-b border-line text-left text-xs font-semibold uppercase tracking-wide text-muted">
                        <th scope="col" className={th}>{t("cleaning.col.area")}</th>
                        <th scope="col" className={th}>{t("cleaning.col.cleaner")}</th>
                        <th scope="col" className={th}>{t("cleaning.col.planned")}</th>
                        <th scope="col" className={th}>{t("cleaning.col.status")}</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-line">
                      {board.rounds.map((round) => (
                        <tr key={round.areaId} className={cx(round.state === "late" && "bg-surface-2")}>
                          <th scope="row" className={cx(td, "break-words text-left font-semibold text-ink")}>{round.dormitory} · {areaName(round, messages)}</th>
                          <td className={cx(td, "break-words")}>{round.cleanerName ?? <span className="font-semibold text-ink">{t("cleaning.nobody")}</span>}</td>
                          <td className={cx(td, "tabular-nums")}>{round.plannedTime}</td>
                          <td className={cx(td, "break-words", round.state === "due" ? "text-ink-2" : "font-semibold text-ink")}>{stateWords(round)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
              <p className="mt-4 text-xs text-muted">{t("cleaning.rounds.note", { minutes: board.lateMinutes })}</p>
            </Card>

            <section aria-labelledby="cleaning-schedule" className="min-w-0">
              <h2 id="cleaning-schedule" className="mb-3 text-base font-semibold text-ink">{t("cleaning.schedule.title")}</h2>
              {board.areas.length === 0 ? (
                <Card className="px-6 py-10 text-center">
                  <p className="font-semibold text-ink">{t("cleaning.schedule.empty.title")}</p>
                  <p className="mt-1 text-sm text-ink-2">{t("cleaning.schedule.empty.body")}</p>
                </Card>
              ) : (
                <ul className="space-y-3">
                  {board.areas.map((area) => (
                    <li key={area.id}>
                      <Card className="p-4">
                        <h3 className="break-words text-sm font-semibold text-ink">{area.dormitory} · {areaName(area, messages)}</h3>
                        <p className="mt-1 text-sm text-ink-2">{daysLabel(area.days, messages)} · <span className="tabular-nums">{area.plannedTime}</span></p>
                        <p className="mt-0.5 break-words text-sm text-ink-2">{t("cleaning.col.cleaner")}: {area.cleanerName ?? <span className="font-semibold text-ink">{t("cleaning.nobody")}</span>}</p>
                        {removing !== area.id ? (
                          <div className="mt-2 flex flex-wrap gap-2">
                            <button type="button" className={btn.secondary} disabled={busy} onClick={() => open(area)}>{t("cleaning.edit")}</button>
                            <button type="button" className={btn.ghost} disabled={busy} onClick={() => { setRemoving(area.id); setReason(""); setNote(null); setEditing(null); }}>{t("cleaning.remove")}</button>
                          </div>
                        ) : (
                          // Removing asks for a reason and for "yes". Nothing is sent before it.
                          <div role="alertdialog" aria-labelledby={`remove-${area.id}`} className="mt-3 rounded-lg border-2 border-ink p-3">
                            <p id={`remove-${area.id}`} className="text-sm font-semibold text-ink">{t("cleaning.remove.confirm", { area: areaName(area, messages) })}</p>
                            <p className="mt-1 text-xs text-ink-2">{t("cleaning.remove.confirm.note")}</p>
                            <label htmlFor={`remove-reason-${area.id}`} className="mb-1.5 mt-3 block text-sm font-medium text-ink">{t("cleaning.remove.reason")}</label>
                            <input id={`remove-reason-${area.id}`} value={reason} onChange={(e) => setReason(e.target.value)} maxLength={REMOVE_REASON_MAX} className={inputCls} />
                            <div className="mt-3 flex flex-wrap gap-2">
                              <button type="button" className={btn.primary} disabled={busy || reason.trim().length < REMOVE_REASON_MIN} onClick={() => remove(area.id)}>{busy ? <Spinner /> : t("cleaning.remove.yes")}</button>
                              <button type="button" className={btn.ghost} disabled={busy} onClick={() => setRemoving(null)}>{t("queue.confirm.cancel")}</button>
                            </div>
                          </div>
                        )}
                      </Card>
                    </li>
                  ))}
                </ul>
              )}
            </section>
          </div>
        </>
      )}
      <OfficeCleaningRequests />
    </AppShell>
  );
}
