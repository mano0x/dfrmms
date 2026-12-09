"use client";
import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useAuth } from "@/lib/AuthContext";
import { useWords } from "@/lib/LanguageContext";
import { dateLocaleOf } from "@/lib/locale";
import type { MessageKey } from "@/lib/messages/en";
import {
  NOTICE_MESSAGE_MAX, NOTICE_MESSAGE_MIN, NOTICE_REASON_MAX, NOTICE_REASON_MIN, NOTICE_TITLE_MAX, NOTICE_TITLE_MIN, NOTICE_TYPES, editedTimes, noticeTimes, notifyProblem, startStillToCome, type NoticeType,
} from "@/lib/office-notices";
import { editOfficeNotice, fetchOfficeNotices, publishOfficeNotice, removeOfficeNotice, type OfficeNotice } from "@/lib/office-notices-client";
import { momentLabel } from "@/lib/queue-words";
import { errorMessage } from "@/lib/reports";
import { fetchAccommodation } from "@/lib/rooms";
import { clockParts } from "@/lib/visit-time";
import { DutyNumbersEditor } from "@/components/DutyNumbers";
import { OfficeTimesEditor } from "@/components/OfficeTimes";
import { Alert, AppShell, Card, Field, LoadingScreen, PageHeader, Spinner, btn, cx, inputCls, selectCls } from "@/components/ui";

type Note = { tone: "success" | "error"; text: string } | null;
const EMPTY = { title: "", type: "planned-work" as NoticeType, dormitoryId: "", startsAt: "", endsAt: "", message: "", notify: false };
/** What the form can be asked to do: publish, save as a draft, or save the changes to a published notice. */
type Kind = "publish" | "draft" | "save";
const QUESTION: Record<Kind, { ask: MessageKey; note: MessageKey; yes: MessageKey }> = {
  publish: { ask: "notices.publish.confirm", note: "notices.publish.confirm.note", yes: "notices.publish.yes" },
  draft: { ask: "notices.draft.confirm", note: "notices.draft.confirm.note", yes: "notices.draft.yes" },
  save: { ask: "notices.save.confirm", note: "notices.save.confirm.note", yes: "notices.save.yes" },
};
/** A stored moment as the field for a day and a time wants it, on the dormitory's clock. */
const typed = (iso: string | null): string => {
  if (!iso) return "";
  const { date, time } = clockParts(new Date(iso));
  return `${date}T${time}`;
};

/**
 * The administrator's Notices page (fast mode, section 5), laid out after
 * the owner's prototype (docs/prototype/admin, "phase7-notices"): the form
 * on the left, the notices and the drafts on the right.
 *
 * A notice has a title, a type, who sees it, a start, an end and a message.
 * While it is active, the students it is for see it as a banner on their
 * fault report page. Since Group E of the order of 2026-12-07 (item 16) a
 * notice can be saved as a draft, which no student sees; it can be edited
 * with the same form; and it can be sent once as a notification to the
 * students it is for. Publishing, saving and removing first ask; the server
 * checks the role and every value again (lib/server/office-notices.ts).
 */
export default function NoticesScreen() {
  const { user, role, loading, signOut } = useAuth();
  const router = useRouter();
  const { t, locale } = useWords();
  const dates = dateLocaleOf(locale);
  const [notices, setNotices] = useState<OfficeNotice[] | null>(null);
  const [dormitories, setDormitories] = useState<{ id: string; name: string }[]>([]);
  const [loadError, setLoadError] = useState(false);
  const [form, setForm] = useState(EMPTY);
  const [editing, setEditing] = useState<OfficeNotice | null>(null);
  const [asking, setAsking] = useState<Kind | null>(null);
  const [removing, setRemoving] = useState<string | null>(null);
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<Note>(null);

  useEffect(() => {
    if (!loading && (!user || role !== "admin")) router.push("/");
  }, [user, role, loading, router]);

  const load = useCallback(() => fetchOfficeNotices().then((list) => { setNotices(list); setLoadError(false); }).catch(() => setLoadError(true)), []);
  useEffect(() => {
    if (!user || role !== "admin") return;
    load();
    // The dormitories for "Who sees it", from a route that only answers administrators.
    fetchAccommodation().then((data) => setDormitories(data.dormitories.filter((d) => d.active).map((d) => ({ id: d.id, name: d.name })))).catch(() => {});
  }, [user, role, load]);

  if (loading || !user || role !== "admin") return <LoadingScreen label={t("notices.loading")} />;

  const set = <K extends keyof typeof EMPTY>(key: K, value: (typeof EMPTY)[K]) => {
    setForm((current) => ({ ...current, [key]: value }));
    setAsking(null);
  };
  const editingDraft = editing?.state === "draft";
  /** What the main button does: a published notice is saved, everything else is published. */
  const mainKind: Kind = editing && !editingDraft ? "save" : "publish";
  // The same checks as the server, so that a button is offered only for a notice the server will take.
  const timed = editing ? editedTimes(form, { startsAt: editing.startsAt, draft: editingDraft }) : noticeTimes(form);
  const ready = form.title.trim().length >= NOTICE_TITLE_MIN && form.message.trim().length >= NOTICE_MESSAGE_MIN && timed.ok;
  // "Also send it as a notification" is offered once, and only for a notice that is shown or still to come.
  const canNotify = timed.ok && !notifyProblem({ startsAt: timed.times.startsAt.toISOString(), endsAt: timed.times.endsAt?.toISOString() ?? null, removedAt: null, draft: false, notifiedAt: editing?.notifiedAt ?? null });
  const who = form.dormitoryId ? dormitories.find((d) => d.id === form.dormitoryId)?.name ?? editing?.dormitoryName ?? "" : t("notices.who.all");

  const startEdit = (n: OfficeNotice) => {
    // A draft has not started: a start that has passed is left empty, which means "now" when it is published.
    const keepStart = n.state !== "draft" || startStillToCome(n.startsAt);
    setEditing(n);
    setForm({ title: n.title, type: n.type, dormitoryId: n.dormitoryId ?? "", startsAt: keepStart ? typed(n.startsAt) : "", endsAt: typed(n.endsAt), message: n.message, notify: false });
    setAsking(null);
    setRemoving(null);
    setNote(null);
    document.getElementById("notice-title")?.focus();
  };
  const stopEdit = () => {
    setEditing(null);
    setForm(EMPTY);
    setAsking(null);
  };
  /** Publish, save as a draft, or save the changes. Sent only from "yes". */
  const send = async (kind: Kind) => {
    setBusy(true);
    setNote(null);
    try {
      const draft = kind === "draft";
      const input = { ...form, dormitoryId: form.dormitoryId || null, draft, notify: !draft && canNotify && form.notify };
      let done: MessageKey | null = draft ? "notices.done.draft" : "notices.done.published";
      let told: number | null;
      if (editing) {
        const result = await editOfficeNotice(editing.id, input);
        told = result.told;
        done = result.published ? "notices.done.published" : result.changed.length === 0 ? null : draft ? "notices.done.draft" : "notices.done.saved";
      } else {
        told = (await publishOfficeNotice(input)).told;
      }
      await load();
      setForm(EMPTY);
      setEditing(null);
      const said = [done ? t(done) : null, told !== null ? t("notices.done.told", { count: told }) : null].filter(Boolean).join(" ");
      setNote({ tone: "success", text: said || t("notices.done.nothing") });
    } catch (err) {
      setNote({ tone: "error", text: errorMessage(err) });
    } finally {
      setBusy(false);
      setAsking(null);
    }
  };
  const remove = async (id: string) => {
    setBusy(true);
    setNote(null);
    try {
      await removeOfficeNotice(id, reason);
      await load();
      if (editing?.id === id) stopEdit();
      setNote({ tone: "success", text: t("notices.done.removed") });
      setRemoving(null);
      setReason("");
    } catch (err) {
      setNote({ tone: "error", text: errorMessage(err) });
    } finally {
      setBusy(false);
    }
  };
  /** When a notice is shown: "Since ...", "From ...", or a range. A draft is shown to nobody. */
  const when = (n: OfficeNotice) =>
    n.state === "draft" ? t("notices.when.draft")
      : n.endsAt ? t("notices.when.range", { from: momentLabel(n.startsAt, dates), to: momentLabel(n.endsAt, dates) })
        : t(n.state === "scheduled" ? "notices.when.from" : "notices.when.since", { date: momentLabel(n.startsAt, dates) });

  return (
    <AppShell role="admin" name={user.name || user.email || t("role.badge.admin")} onSignOut={() => signOut().then(() => router.push("/"))}>
      <PageHeader title={t("notices.title")} subtitle={t("notices.lead")} />

      {note && <div className="mb-5"><Alert tone={note.tone}>{note.text}</Alert></div>}

      <div className="grid gap-5 lg:grid-cols-[minmax(0,26rem)_minmax(0,1fr)] lg:items-start">
        <Card className="p-5">
          <h2 className="text-base font-semibold text-ink">{t(editing ? "notices.edit.title" : "notices.new")}</h2>
          <form
            className="mt-4 grid gap-4"
            onSubmit={(e) => {
              e.preventDefault();
              if (ready && !busy) setAsking(mainKind);
            }}
          >
            <Field label={t("notices.field.title")} required htmlFor="notice-title" hint={t("notices.field.title.hint")}>
              <input id="notice-title" value={form.title} onChange={(e) => set("title", e.target.value)} maxLength={NOTICE_TITLE_MAX} className={inputCls} />
            </Field>
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label={t("notices.field.type")} required htmlFor="notice-type">
                <select id="notice-type" value={form.type} onChange={(e) => set("type", e.target.value as NoticeType)} className={selectCls}>
                  {NOTICE_TYPES.map((type) => <option key={type} value={type}>{t(`notices.type.${type}`)}</option>)}
                </select>
              </Field>
              <Field label={t("notices.field.who")} required htmlFor="notice-who">
                <select id="notice-who" value={form.dormitoryId} onChange={(e) => set("dormitoryId", e.target.value)} className={selectCls}>
                  <option value="">{t("notices.who.all")}</option>
                  {dormitories.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
                  {/* The dormitory of the notice being edited stays in the list even when it is no longer active. */}
                  {editing?.dormitoryId && !dormitories.some((d) => d.id === editing.dormitoryId) && <option value={editing.dormitoryId}>{editing.dormitoryName ?? "—"}</option>}
                </select>
              </Field>
            </div>
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label={t("notices.field.starts")} htmlFor="notice-starts" hint={t("notices.field.starts.hint")}>
                <input id="notice-starts" type="datetime-local" value={form.startsAt} onChange={(e) => set("startsAt", e.target.value)} className={inputCls} />
              </Field>
              <Field label={t("notices.field.ends")} htmlFor="notice-ends" hint={t("notices.field.ends.hint")}>
                <input id="notice-ends" type="datetime-local" value={form.endsAt} onChange={(e) => set("endsAt", e.target.value)} className={inputCls} />
              </Field>
            </div>
            <p className="-mt-2 text-xs text-muted">{t("notices.clock")}</p>
            {!timed.ok && (form.startsAt || form.endsAt) && <p role="alert" className="-mt-2 text-sm font-medium text-ink">{timed.problem}</p>}
            <Field label={t("notices.field.message")} required htmlFor="notice-message" hint={t("notices.field.message.hint", { count: form.message.length, max: NOTICE_MESSAGE_MAX })}>
              <textarea id="notice-message" value={form.message} onChange={(e) => set("message", e.target.value)} rows={4} maxLength={NOTICE_MESSAGE_MAX} className={cx(inputCls, "resize-y")} />
            </Field>
            <p className="rounded-lg border border-line-strong bg-surface-2 px-3.5 py-2.5 text-sm text-ink-2">{t("notices.banner.note")}</p>
            {canNotify && (
              <div>
                <label htmlFor="notice-notify" className="flex min-h-11 items-center gap-2.5 text-sm font-medium text-ink">
                  <input id="notice-notify" type="checkbox" checked={form.notify} onChange={(e) => set("notify", e.target.checked)} className="h-4 w-4 accent-black" aria-describedby="notice-notify-hint" />
                  {t("notices.notify")}
                </label>
                <p id="notice-notify-hint" className="text-xs text-ink-2">{t("notices.notify.hint")}</p>
              </div>
            )}

            {!asking ? (
              <div className="flex flex-wrap gap-2">
                <button type="submit" className={btn.primary} disabled={busy || !ready}>{t(mainKind === "save" ? "notices.save" : "notices.publish")}</button>
                {/* A notice students have seen does not become a draft again: only a new notice or a draft is saved as one. */}
                {mainKind === "publish" && <button type="button" className={btn.secondary} disabled={busy || !ready} onClick={() => setAsking("draft")}>{t("notices.draft.save")}</button>}
                {editing && <button type="button" className={btn.ghost} disabled={busy} onClick={stopEdit}>{t("notices.edit.stop")}</button>}
              </div>
            ) : (
              <div role="alertdialog" aria-labelledby="notice-confirm" className="rounded-lg border-2 border-ink p-3">
                <p id="notice-confirm" className="text-sm font-semibold text-ink">{t(QUESTION[asking].ask, { who })}</p>
                <p className="mt-1 text-xs text-ink-2">{t(QUESTION[asking].note)}</p>
                {asking !== "draft" && canNotify && form.notify && <p className="mt-1 text-xs font-semibold text-ink">{t("notices.notify.confirm.note")}</p>}
                <div className="mt-3 flex flex-wrap gap-2">
                  <button type="button" autoFocus className={btn.primary} disabled={busy} onClick={() => send(asking)}>{busy ? <Spinner /> : t(QUESTION[asking].yes)}</button>
                  <button type="button" className={btn.ghost} disabled={busy} onClick={() => setAsking(null)}>{t("queue.confirm.cancel")}</button>
                </div>
              </div>
            )}
          </form>
        </Card>

        <section aria-labelledby="notices-list" className="min-w-0">
          <h2 id="notices-list" className="mb-3 text-base font-semibold text-ink">{t("notices.list")}</h2>
          {loadError && <div className="mb-4"><Alert tone="error">{t("notices.loadError")}</Alert></div>}
          {!notices && !loadError ? (
            <p className="flex items-center gap-2 text-sm text-ink-2"><Spinner /> {t("notices.loading")}</p>
          ) : (notices ?? []).length === 0 ? (
            <Card className="px-6 py-12 text-center">
              <p className="font-semibold text-ink">{t("notices.empty.title")}</p>
              <p className="mt-1 text-sm text-ink-2">{t("notices.empty.body")}</p>
            </Card>
          ) : (
            <ul className="space-y-3">
              {(notices ?? []).map((n) => (
                <li key={n.id}>
                  <Card className={cx("p-4 sm:p-5", n.state === "active" && n.type === "urgent" && "border-2 border-ink", n.state === "draft" && "border-dashed")}>
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <p className="flex flex-wrap items-center gap-2 text-sm text-ink-2">
                        <span className="rounded-full border border-ink px-2.5 py-0.5 text-xs font-semibold text-ink">{t(`notices.type.${n.type}`)}</span>
                        {n.dormitoryId ? n.dormitoryName ?? "—" : t("notices.who.all")}
                      </p>
                      <p className={cx("text-sm", n.state === "active" ? "font-bold text-ink" : "font-medium text-ink-2")}>{t(`notices.state.${n.state}` as MessageKey)}</p>
                    </div>
                    <h3 className="mt-2 break-words text-base font-semibold text-ink">{n.title}</h3>
                    <p className="mt-1 whitespace-pre-wrap break-words text-sm text-ink-2">{n.message}</p>
                    {(n.editedAt || n.notifiedAt) && (
                      <p className="mt-2 text-xs text-ink-2">
                        {[n.editedAt ? t("notices.edited", { date: momentLabel(n.editedAt, dates) }) : null, n.notifiedAt ? t("notices.notified", { date: momentLabel(n.notifiedAt, dates) }) : null].filter(Boolean).join(" · ")}
                      </p>
                    )}
                    <div className="mt-3 flex flex-wrap items-center justify-between gap-2 text-sm text-ink-2">
                      <p>{when(n)}{n.authorName && <span className="text-muted"> · {t("notices.by", { name: n.authorName })}</span>}</p>
                      {removing !== n.id && (
                        <div className="flex flex-wrap gap-2">
                          <button type="button" className={btn.ghost} disabled={busy} aria-pressed={editing?.id === n.id} onClick={() => startEdit(n)}>{t("notices.edit")}</button>
                          <button type="button" className={btn.ghost} disabled={busy} onClick={() => { setRemoving(n.id); setReason(""); setNote(null); }}>{t("notices.remove")}</button>
                        </div>
                      )}
                    </div>
                    {/* Removing asks for a reason and for "yes". Nothing is sent before it. */}
                    {removing === n.id && (
                      <div role="alertdialog" aria-labelledby={`remove-${n.id}`} className="mt-3 rounded-lg border-2 border-ink p-3">
                        <p id={`remove-${n.id}`} className="text-sm font-semibold text-ink">{t("notices.remove.confirm", { title: n.title })}</p>
                        <p className="mt-1 text-xs text-ink-2">{t("notices.remove.confirm.note")}</p>
                        <label htmlFor={`remove-reason-${n.id}`} className="mb-1.5 mt-3 block text-sm font-medium text-ink">{t("notices.remove.reason")}</label>
                        <input id={`remove-reason-${n.id}`} value={reason} onChange={(e) => setReason(e.target.value)} maxLength={NOTICE_REASON_MAX} className={inputCls} aria-describedby={`remove-hint-${n.id}`} />
                        <p id={`remove-hint-${n.id}`} className="mt-1 text-xs text-ink-2">{t("notices.remove.reason.hint")}</p>
                        <div className="mt-3 flex flex-wrap gap-2">
                          <button type="button" className={btn.primary} disabled={busy || reason.trim().length < NOTICE_REASON_MIN} onClick={() => remove(n.id)}>{busy ? <Spinner /> : t("notices.remove.yes")}</button>
                          <button type="button" className={btn.ghost} disabled={busy} onClick={() => setRemoving(null)}>{t("queue.confirm.cancel")}</button>
                        </div>
                      </div>
                    )}
                  </Card>
                </li>
              ))}
            </ul>
          )}
          {/* The notices students write about their neighbours are another thing, on a page of their own. */}
          <p className="mt-5 text-sm text-ink-2">
            {t("planned.notices.also")}{" "}
            <Link href="/admin/neighbour" className="inline-flex min-h-11 items-center font-medium text-ink underline underline-offset-4">{t("nav.neighbourNotices")}</Link>
          </p>
        </section>
      </div>

      {/* When somebody is in the office of each dormitory (Group C of the order of 2026-12-07, item 7). */}
      <OfficeTimesEditor />

      {/* The duty number of each dormitory, for the public page "Emergency help" (Group E, item 21). */}
      <DutyNumbersEditor />
    </AppShell>
  );
}
