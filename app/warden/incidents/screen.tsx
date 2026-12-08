"use client";
import { useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { ConfirmAsk } from "@/components/ConfirmAsk";
import { useAuth } from "@/lib/AuthContext";
import { useWords } from "@/lib/LanguageContext";
import { INCIDENT_ACTION_MAX, INCIDENT_ACTION_MIN, INCIDENT_WHAT_MAX, INCIDENT_WHAT_MIN, earliestIncidentDay, incidentDayLabel } from "@/lib/incidents";
import { fetchIncidentBoard, recordIncident, type IncidentBoard } from "@/lib/incidents-client";
import { dateLocaleOf } from "@/lib/locale";
import { momentLabel } from "@/lib/queue-words";
import { errorMessage } from "@/lib/reports";
import { Alert, AppShell, Card, Field, LoadingScreen, PageHeader, Spinner, btn, cx, inputCls, selectCls } from "@/components/ui";

type Note = { tone: "success" | "error"; text: string } | null;
const EMPTY = { roomId: "", allocationIds: [] as string[], happenedOn: "", what: "", action: "" };

/**
 * The warden's page "Incidents" (Group D, item 13): a form to record what
 * happened (the room, the students concerned, the day, what happened and
 * the action taken), and below it the incidents of the warden's own
 * dormitory with the replies of the students.
 *
 * Recording first asks, because an incident cannot be changed or taken
 * back. The form sends the room and the IDs of stays; the server finds
 * the students and checks everything again (lib/server/incidents.ts).
 */
export default function WardenIncidentsScreen() {
  const { user, role, loading, signOut } = useAuth();
  const router = useRouter();
  const { t, locale } = useWords();
  const dates = dateLocaleOf(locale);
  const [board, setBoard] = useState<IncidentBoard | null>(null);
  const [loadError, setLoadError] = useState(false);
  const [form, setForm] = useState(EMPTY);
  const [asking, setAsking] = useState(false);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<Note>(null);

  useEffect(() => {
    if (!loading && (!user || role !== "warden")) router.push("/");
  }, [user, role, loading, router]);

  const signedIn = !!user && role === "warden";
  const load = useCallback(() => fetchIncidentBoard().then((answer) => { setBoard(answer); setLoadError(false); }).catch(() => setLoadError(true)), []);
  useEffect(() => {
    if (signedIn) load();
  }, [signedIn, load]);

  if (loading || !user || role !== "warden") return <LoadingScreen label={t("incidents.loading")} />;

  const set = <K extends keyof typeof EMPTY>(key: K, value: (typeof EMPTY)[K]) => {
    setForm((current) => ({ ...current, [key]: value }));
    setAsking(false);
  };
  const room = board?.rooms.find((r) => r.roomId === form.roomId) ?? null;
  const toggle = (allocationId: string) => set("allocationIds", form.allocationIds.includes(allocationId) ? form.allocationIds.filter((id) => id !== allocationId) : [...form.allocationIds, allocationId]);
  // The same checks as the server, so that "Record incident" is offered only for an incident the server can take.
  const ready = !!room && form.allocationIds.length > 0 && !!form.happenedOn && form.what.trim().length >= INCIDENT_WHAT_MIN && form.action.trim().length >= INCIDENT_ACTION_MIN;

  const send = async () => {
    setBusy(true);
    setNote(null);
    try {
      await recordIncident({ ...form, what: form.what.trim(), action: form.action.trim() });
      await load();
      setForm(EMPTY);
      setNote({ tone: "success", text: t("incidents.done.recorded") });
    } catch (err) {
      setNote({ tone: "error", text: errorMessage(err) });
    } finally {
      setBusy(false);
      setAsking(false);
    }
  };
  const incidents = board?.incidents ?? [];
  const unknown = t("incidents.unknownStudent");

  return (
    <AppShell role="warden" name={user.name || user.email} onSignOut={() => signOut().then(() => router.push("/"))}>
      <PageHeader title={t("incidents.title")} subtitle={board ? t("incidents.lead", { dormitory: board.dormitory }) : undefined} />

      {note && <div className="mb-5"><Alert tone={note.tone}>{note.text}</Alert></div>}
      {loadError && <div className="mb-5"><Alert tone="error">{t("incidents.loadError")}</Alert></div>}

      <div className="grid gap-5 lg:grid-cols-[minmax(0,26rem)_minmax(0,1fr)] lg:items-start">
        <Card className="p-5">
          <h2 className="text-base font-semibold text-ink">{t("incidents.new")}</h2>
          {board && board.rooms.length === 0 ? (
            <p className="mt-3 rounded-lg border border-line-strong bg-surface-2 px-3.5 py-2.5 text-sm text-ink-2">{t("incidents.noRooms")}</p>
          ) : (
            <form
              className="mt-4 grid gap-4"
              onSubmit={(e) => {
                e.preventDefault();
                if (ready && !busy) setAsking(true);
              }}
            >
              <Field label={t("incidents.field.room")} required htmlFor="incident-room">
                <select id="incident-room" value={form.roomId} className={selectCls} onChange={(e) => { setForm((current) => ({ ...current, roomId: e.target.value, allocationIds: [] })); setAsking(false); }}>
                  <option value="">{t("incidents.field.room.choose")}</option>
                  {(board?.rooms ?? []).map((r) => <option key={r.roomId} value={r.roomId}>{t("incidents.room", { room: r.number })}</option>)}
                </select>
              </Field>
              {room && (
                <fieldset>
                  <legend className="mb-1.5 block text-sm font-medium text-ink">{t("incidents.field.students")} <span aria-hidden="true">*</span></legend>
                  <div className="grid gap-2">
                    {room.residents.map((resident) => (
                      <label key={resident.allocationId} className="flex items-start gap-2.5 text-sm text-ink">
                        <input type="checkbox" checked={form.allocationIds.includes(resident.allocationId)} onChange={() => toggle(resident.allocationId)} className="mt-0.5 h-4 w-4 accent-black" />
                        <span className="break-words">{resident.name ?? unknown}</span>
                      </label>
                    ))}
                  </div>
                </fieldset>
              )}
              <Field label={t("incidents.field.day")} required htmlFor="incident-day">
                <input id="incident-day" type="date" value={form.happenedOn} min={board ? earliestIncidentDay(board.today) : undefined} max={board?.today} onChange={(e) => set("happenedOn", e.target.value)} className={inputCls} />
              </Field>
              <Field label={t("incidents.field.what")} required htmlFor="incident-what" hint={t("incidents.field.count", { count: form.what.length, max: INCIDENT_WHAT_MAX, min: INCIDENT_WHAT_MIN })}>
                <textarea id="incident-what" value={form.what} onChange={(e) => set("what", e.target.value)} rows={5} maxLength={INCIDENT_WHAT_MAX} className={cx(inputCls, "resize-y")} />
              </Field>
              <Field label={t("incidents.field.action")} required htmlFor="incident-action" hint={t("incidents.field.count", { count: form.action.length, max: INCIDENT_ACTION_MAX, min: INCIDENT_ACTION_MIN })}>
                <textarea id="incident-action" value={form.action} onChange={(e) => set("action", e.target.value)} rows={3} maxLength={INCIDENT_ACTION_MAX} className={cx(inputCls, "resize-y")} />
              </Field>
              <p className="-mt-1 text-xs text-ink-2">{t("incidents.privacy")}</p>

              {!asking ? (
                <button type="submit" className={btn.primary} disabled={busy || !ready}>{t("incidents.send")}</button>
              ) : (
                <ConfirmAsk
                  id="incident-confirm" busy={busy} onYes={send} onNo={() => setAsking(false)}
                  question={t("incidents.send.confirm", { room: room?.number ?? "", count: form.allocationIds.length })} note={t("incidents.send.confirm.note")} yes={t("incidents.send.yes")}
                />
              )}
            </form>
          )}
        </Card>

        <section aria-labelledby="incident-list" className="min-w-0">
          <h2 id="incident-list" className="mb-3 text-base font-semibold text-ink">{t("incidents.list")}</h2>
          {!board && !loadError ? (
            <p className="flex items-center gap-2 text-sm text-ink-2"><Spinner /> {t("incidents.loading")}</p>
          ) : incidents.length === 0 ? (
            <Card className="px-6 py-12 text-center">
              <p className="font-semibold text-ink">{t("incidents.empty.title")}</p>
              <p className="mt-1 text-sm text-ink-2">{t("incidents.empty.body")}</p>
            </Card>
          ) : (
            <ul className="space-y-3">
              {incidents.map((incident) => (
                <li key={incident.id}>
                  <Card className="p-4 sm:p-5">
                    <div className="flex flex-wrap items-baseline justify-between gap-2">
                      <h3 className="min-w-0 break-words text-base font-semibold text-ink">{incident.place}</h3>
                      <p className="text-sm font-medium text-ink-2">{incidentDayLabel(incident.happenedOn, dates)}</p>
                    </div>
                    <p className="mt-1 break-words text-sm text-ink">{t("incidents.students", { names: incident.students.map((name) => name ?? unknown).join(", ") })}</p>
                    <p className="mt-3 text-xs font-semibold uppercase tracking-wide text-muted">{t("incidents.what")}</p>
                    <p className="mt-1 whitespace-pre-wrap break-words text-sm text-ink">{incident.what}</p>
                    <p className="mt-3 text-xs font-semibold uppercase tracking-wide text-muted">{t("incidents.action")}</p>
                    <p className="mt-1 whitespace-pre-wrap break-words text-sm text-ink">{incident.action}</p>
                    <p className="mt-2 text-xs text-muted">{t("incidents.recorded", { date: momentLabel(incident.createdAt, dates), name: incident.recordedByName ?? t("incidents.unknownWarden") })}</p>
                    {incident.replies.length === 0 ? (
                      <p className="mt-3 text-sm text-ink-2">{t("incidents.replies.none")}</p>
                    ) : (
                      <ul className="mt-3 space-y-2">
                        {incident.replies.map((reply) => (
                          <li key={reply.id} className="rounded-lg border-2 border-ink p-3">
                            <p className="text-sm font-semibold text-ink">{t("incidents.reply.from", { name: reply.studentName ?? unknown })}</p>
                            <p className="mt-1 whitespace-pre-wrap break-words text-sm text-ink">{reply.text}</p>
                            <p className="mt-1 text-xs text-muted">{momentLabel(reply.createdAt, dates)}</p>
                          </li>
                        ))}
                      </ul>
                    )}
                  </Card>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>
    </AppShell>
  );
}
