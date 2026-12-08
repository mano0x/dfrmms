"use client";
import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useAuth } from "@/lib/AuthContext";
import { useWords } from "@/lib/LanguageContext";
import { dateLocaleOf } from "@/lib/locale";
import type { MessageKey } from "@/lib/messages/en";
import { NOTICE_MESSAGE_MAX, NOTICE_MESSAGE_MIN, NOTICE_REASON_MAX, NOTICE_REASON_MIN, NOTICE_TITLE_MAX, NOTICE_TITLE_MIN, NOTICE_TYPES, noticeTimes, type NoticeType } from "@/lib/office-notices";
import { fetchOfficeNotices, publishOfficeNotice, removeOfficeNotice, type OfficeNotice } from "@/lib/office-notices-client";
import { momentLabel } from "@/lib/queue-words";
import { errorMessage } from "@/lib/reports";
import { fetchAccommodation } from "@/lib/rooms";
import { OfficeTimesEditor } from "@/components/OfficeTimes";
import { Alert, AppShell, Card, Field, LoadingScreen, PageHeader, Spinner, btn, cx, inputCls, selectCls } from "@/components/ui";

type Note = { tone: "success" | "error"; text: string } | null;
const EMPTY = { title: "", type: "planned-work" as NoticeType, dormitoryId: "", startsAt: "", endsAt: "", message: "" };

/**
 * The administrator's Notices page (fast mode, section 5), laid out after
 * the owner's prototype (docs/prototype/admin, "phase7-notices"): the form
 * "New notice" on the left, the published notices on the right.
 *
 * The simple version: a title, a type, who sees it, a start, an end and a
 * message. While a notice is active, the students it is for see it as a
 * banner on their fault report page. Publishing and removing first ask;
 * the server checks the role and every value again
 * (lib/server/office-notices.ts). A notice is never changed: to correct
 * one, it is removed and a new one is published. What the prototype shows
 * beyond this is listed in docs/later.md.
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
  const [asking, setAsking] = useState(false);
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
    setAsking(false);
  };
  // The same checks as the server, so that "Publish notice" is offered only for a notice the server will take.
  const timed = noticeTimes(form);
  const ready = form.title.trim().length >= NOTICE_TITLE_MIN && form.message.trim().length >= NOTICE_MESSAGE_MIN && timed.ok;
  const who = form.dormitoryId ? dormitories.find((d) => d.id === form.dormitoryId)?.name ?? "" : t("notices.who.all");

  const publish = async () => {
    setBusy(true);
    setNote(null);
    try {
      await publishOfficeNotice({ ...form, dormitoryId: form.dormitoryId || null });
      await load();
      setForm(EMPTY);
      setNote({ tone: "success", text: t("notices.done.published") });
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
      await removeOfficeNotice(id, reason);
      await load();
      setNote({ tone: "success", text: t("notices.done.removed") });
      setRemoving(null);
      setReason("");
    } catch (err) {
      setNote({ tone: "error", text: errorMessage(err) });
    } finally {
      setBusy(false);
    }
  };
  /** When a notice is shown: "Since ...", "From ...", or a range. */
  const when = (n: OfficeNotice) =>
    n.endsAt ? t("notices.when.range", { from: momentLabel(n.startsAt, dates), to: momentLabel(n.endsAt, dates) }) : t(n.state === "scheduled" ? "notices.when.from" : "notices.when.since", { date: momentLabel(n.startsAt, dates) });

  return (
    <AppShell role="admin" name={user.name || user.email || t("role.badge.admin")} onSignOut={() => signOut().then(() => router.push("/"))}>
      <PageHeader title={t("notices.title")} subtitle={t("notices.lead")} />

      {note && <div className="mb-5"><Alert tone={note.tone}>{note.text}</Alert></div>}

      <div className="grid gap-5 lg:grid-cols-[minmax(0,26rem)_minmax(0,1fr)] lg:items-start">
        <Card className="p-5">
          <h2 className="text-base font-semibold text-ink">{t("notices.new")}</h2>
          <form
            className="mt-4 grid gap-4"
            onSubmit={(e) => {
              e.preventDefault();
              if (ready && !busy) setAsking(true);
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

            {!asking ? (
              <button type="submit" className={btn.primary} disabled={busy || !ready}>{t("notices.publish")}</button>
            ) : (
              <div role="alertdialog" aria-labelledby="notice-confirm" className="rounded-lg border-2 border-ink p-3">
                <p id="notice-confirm" className="text-sm font-semibold text-ink">{t("notices.publish.confirm", { who })}</p>
                <p className="mt-1 text-xs text-ink-2">{t("notices.publish.confirm.note")}</p>
                <div className="mt-3 flex flex-wrap gap-2">
                  <button type="button" autoFocus className={btn.primary} disabled={busy} onClick={publish}>{busy ? <Spinner /> : t("notices.publish.yes")}</button>
                  <button type="button" className={btn.ghost} disabled={busy} onClick={() => setAsking(false)}>{t("queue.confirm.cancel")}</button>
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
                  <Card className={cx("p-4 sm:p-5", n.state === "active" && n.type === "urgent" && "border-2 border-ink")}>
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <p className="flex flex-wrap items-center gap-2 text-sm text-ink-2">
                        <span className="rounded-full border border-ink px-2.5 py-0.5 text-xs font-semibold text-ink">{t(`notices.type.${n.type}`)}</span>
                        {n.dormitoryId ? n.dormitoryName ?? "—" : t("notices.who.all")}
                      </p>
                      <p className={cx("text-sm", n.state === "active" ? "font-bold text-ink" : "font-medium text-ink-2")}>{t(`notices.state.${n.state}` as MessageKey)}</p>
                    </div>
                    <h3 className="mt-2 break-words text-base font-semibold text-ink">{n.title}</h3>
                    <p className="mt-1 whitespace-pre-wrap break-words text-sm text-ink-2">{n.message}</p>
                    <div className="mt-3 flex flex-wrap items-center justify-between gap-2 text-sm text-ink-2">
                      <p>{when(n)}{n.authorName && <span className="text-muted"> · {t("notices.by", { name: n.authorName })}</span>}</p>
                      {removing !== n.id && (
                        <button type="button" className={btn.ghost} disabled={busy} onClick={() => { setRemoving(n.id); setReason(""); setNote(null); }}>{t("notices.remove")}</button>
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
    </AppShell>
  );
}
