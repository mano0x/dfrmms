"use client";
import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useAuth } from "@/lib/AuthContext";
import { useWords } from "@/lib/LanguageContext";
import { dateLocaleOf } from "@/lib/locale";
import { momentLabel, placeLine, valueWord } from "@/lib/queue-words";
import { errorMessage } from "@/lib/reports";
import { STAFF_JOBS_SHOWN, TRADE_VALUES, canHaveLeave, isOnLeave, staffSummary } from "@/lib/staff";
import { editStaff, fetchStaffList, reassignStaffWork, setStaffClosed, setStaffLeave, type StaffList, type StaffPerson } from "@/lib/staff-client";
import { useWide } from "@/lib/useWide";
import { ConfirmAsk } from "@/components/ConfirmAsk";
import { StaffSecondStep } from "@/components/StaffSecondStep";
import { Alert, AppShell, Card, Field, Icon, LoadingScreen, PageHeader, Spinner, btn, cx, inputCls, selectCls } from "@/components/ui";

type Note = { tone: "success" | "error"; text: string } | null;
/** The one question that is open in the panel, if any. */
type Asking = null | "leave" | "edit" | "close" | "reassign";

/**
 * The administrator's Staff page (fast mode, section 4), laid out after the
 * owner's prototype (docs/prototype/admin, "parked-phase6-staff" and
 * "parked-phase6-staff-on-leave"): one list of the technicians, the wardens
 * and the cleaners, and the chosen person in a panel beside the list on a
 * wide screen, or over the page on a narrow one.
 *
 * What it does: role and work, what a person covers, their open tasks, and
 * "on leave". Since Group E of the order of 2026-12-07 also: editing an
 * account (the name, a warden's dormitory, a technician's trades), closing
 * it with a reason and opening it again, and giving all open work of one
 * person to another. Every change first asks; the server checks the role
 * and writes the change to the security event log (lib/server/staff.ts).
 */
export default function StaffScreen() {
  const { user, role, loading, signOut } = useAuth();
  const router = useRouter();
  const { t, locale, messages } = useWords();
  const dates = dateLocaleOf(locale);
  const wide = useWide();
  const [list, setList] = useState<StaffList | null>(null);
  const [loadError, setLoadError] = useState(false);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [asking, setAsking] = useState<Asking>(null);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<Note>(null);
  // The fields of the open question.
  const [name, setName] = useState("");
  const [dormitoryId, setDormitoryId] = useState("");
  const [trades, setTrades] = useState<string[]>([]);
  const [reason, setReason] = useState("");
  const [toId, setToId] = useState("");

  useEffect(() => {
    if (!loading && (!user || role !== "admin")) router.push("/");
  }, [user, role, loading, router]);

  const load = useCallback(() => fetchStaffList().then((answer) => { setList(answer); setLoadError(false); }).catch(() => setLoadError(true)), []);
  useEffect(() => {
    if (user && role === "admin") load();
  }, [user, role, load]);

  const choose = (id: string | null) => {
    setSelectedId(id);
    setAsking(null);
    setNote(null);
  };

  // The person shown over the page closes with Escape.
  const overPage = !wide && selectedId !== null;
  useEffect(() => {
    if (!overPage) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && choose(null);
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [overPage]);

  if (loading || !user || role !== "admin") return <LoadingScreen label={t("staff.loading")} />;

  const people = list?.staff ?? [];
  const summary = staffSummary(people);
  // On a wide screen the first person is shown until one is chosen.
  const current = people.find((p) => p.id === selectedId) ?? (wide ? people[0] ?? null : null);

  const roleAndWork = (p: StaffPerson) =>
    p.role === "warden" ? t("staff.role.warden.work") : p.role === "cleaner" ? t("staff.role.cleaner.work") : p.specialization ? t("staff.role.technician.work", { work: p.specialization }) : t("staff.role.technician");
  const covers = (p: StaffPerson) => (p.role === "technician" ? t("staff.covers.all") : p.role === "cleaner" ? t("staff.covers.cleaner") : p.dormitoryName ?? t("staff.covers.none"));
  const tradeWords = (p: StaffPerson) => (p.trades.length === 0 ? t("staff.trades.all") : p.trades.map((trade) => valueWord(messages, "category", trade)).join(", "));
  const badge = "inline-flex items-center gap-1 rounded-md border-2 border-ink px-1.5 py-0.5 text-xs font-bold text-ink";
  const availability = (p: StaffPerson) =>
    p.closedAt ? (
      <span className={badge}><Icon.X width={12} height={12} aria-hidden /> {t("staff.closed")}</span>
    ) : isOnLeave(p) ? (
      <span className={badge}><Icon.Clock width={12} height={12} aria-hidden /> {t("staff.onLeave")}</span>
    ) : (
      <span className="font-semibold text-ink">{t("staff.available")}</span>
    );
  /** The people the work of this person can go to: the same role, an open account, not on leave. The server checks the same. */
  const receivers = (p: StaffPerson) => people.filter((other) => other.role === p.role && other.id !== p.id && !other.closedAt && !isOnLeave(other));

  /** Open one question, with its fields set from the person. */
  const ask = (p: StaffPerson, which: Exclude<Asking, null>) => {
    setName(p.name);
    setDormitoryId(p.dormitoryId ?? "");
    setTrades([...p.trades]);
    setReason("");
    setToId("");
    setNote(null);
    setAsking(which);
  };

  /** Send one change after "yes". The list is read again so every number is right. */
  const run = async (work: () => Promise<string>) => {
    setBusy(true);
    setNote(null);
    try {
      const text = await work();
      await load();
      setNote({ tone: "success", text });
      setAsking(null);
    } catch (err) {
      setNote({ tone: "error", text: errorMessage(err) });
    } finally {
      setBusy(false);
    }
  };

  const panel = (p: StaffPerson, titleId: string, onClose?: () => void) => {
    const onLeave = isOnLeave(p);
    const closed = !!p.closedAt;
    const fact = "flex flex-wrap justify-between gap-x-3 gap-y-0.5 py-1.5 text-sm";
    const others = receivers(p);
    return (
      <div>
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <p className="text-xs font-semibold uppercase tracking-wide text-muted">{t("staff.selected")}</p>
            <h2 id={titleId} className="mt-1 break-words text-lg font-bold text-ink">{p.name}</h2>
            <p className="text-sm text-ink-2">{roleAndWork(p)}</p>
          </div>
          {onClose && <button type="button" className={btn.ghost} onClick={onClose} aria-label={t("staff.close")}><Icon.X /></button>}
        </div>

        <dl className="mt-3 divide-y divide-line border-y border-line">
          <div className={fact}><dt className="text-ink-2">{t("staff.row.email")}</dt><dd className="min-w-0 break-all text-right font-medium text-ink">{p.email || "—"}</dd></div>
          <div className={fact}><dt className="text-ink-2">{t("staff.col.covers")}</dt><dd className="text-right font-medium text-ink">{covers(p)}</dd></div>
          {p.role === "technician" && <div className={fact}><dt className="text-ink-2">{t("staff.row.trades")}</dt><dd className="text-right font-medium text-ink">{tradeWords(p)}</dd></div>}
          <div className={fact}><dt className="text-ink-2">{t(p.role === "cleaner" ? "staff.row.areas" : "staff.col.tasks")}</dt><dd className="font-medium tabular-nums text-ink">{p.openTasks}</dd></div>
          {canHaveLeave(p.role) && <div className={fact}><dt className="text-ink-2">{t("staff.col.availability")}</dt><dd className="text-right font-medium text-ink">{onLeave ? t("staff.onLeave.since", { date: momentLabel(p.onLeaveAt, dates) }) : t("staff.available")}</dd></div>}
          <div className={fact}><dt className="text-ink-2">{t("staff.row.account")}</dt><dd className="text-right font-medium text-ink">{closed ? t("staff.account.closed", { date: momentLabel(p.closedAt, dates) }) : t("staff.account.open")}</dd></div>
          {closed && p.closedReason && <div className={fact}><dt className="text-ink-2">{t("staff.row.reason")}</dt><dd className="min-w-0 break-words text-right font-medium text-ink">{p.closedReason}</dd></div>}
        </dl>

        {/* Item 26 of the order of 2026-12-07: the sign-in code of this person, and switching it off after a lost phone. */}
        <StaffSecondStep key={p.id} staffId={p.id} name={p.name} />

        <h3 className="mt-4 text-sm font-semibold text-ink">{t("staff.work")}</h3>
        {p.role === "cleaner" ? (
          <>
            <p className="mt-1 text-sm text-ink-2">{p.openTasks === 0 ? t("staff.work.none.cleaner") : t("staff.work.cleaner", { count: p.openTasks })}</p>
            <Link href="/admin/cleaning" className={cx(btn.secondary, "mt-3 w-full")}>{t("staff.cleaning")}</Link>
          </>
        ) : p.jobs.length === 0 ? (
          <p className="mt-1 text-sm text-ink-2">{t(p.role === "warden" ? "staff.work.none.warden" : "staff.work.none.technician")}</p>
        ) : (
          <>
            <ul className="mt-2 space-y-2">
              {p.jobs.map((job) => (
                <li key={job.id} className="rounded-lg border border-line p-3">
                  <span className="block break-words text-sm font-semibold text-ink">{job.title}</span>
                  <span className="mt-0.5 block text-xs text-ink-2">{placeLine(messages, job)} · {valueWord(messages, "status.staff", job.status)} · {valueWord(messages, "priority", job.priority)}</span>
                </li>
              ))}
            </ul>
            {p.openTasks > p.jobs.length && <p className="mt-2 text-xs text-ink-2">{t("staff.work.more", { shown: STAFF_JOBS_SHOWN })}</p>}
          </>
        )}

        {/* As in the prototype: what "on leave" means, and where the present work is given to somebody else. */}
        {onLeave && (
          <div className="mt-4 rounded-xl border-2 border-ink bg-surface-2 p-3">
            <p className="text-sm text-ink"><span className="font-bold">{t("staff.onLeave")}.</span> {t(p.role === "warden" ? "staff.leave.band.warden" : "staff.leave.band")}</p>
            <Link href="/admin" className={cx(btn.secondary, "mt-3 w-full")}>{t("staff.queue")}</Link>
          </div>
        )}

        {note && <div className="mt-4"><Alert tone={note.tone}>{note.text}</Alert></div>}

        {asking === null && (
          <div className="mt-4 space-y-2">
            {canHaveLeave(p.role) && !closed && <button type="button" className={cx(btn.secondary, "w-full")} disabled={busy} onClick={() => ask(p, "leave")}>{t(onLeave ? "staff.leave.unmark" : "staff.leave.mark")}</button>}
            <button type="button" className={cx(btn.secondary, "w-full")} disabled={busy} onClick={() => ask(p, "edit")}>{t("staff.edit")}</button>
            {p.role !== "warden" && p.openTasks > 0 && <button type="button" className={cx(btn.secondary, "w-full")} disabled={busy} onClick={() => ask(p, "reassign")}>{t("staff.reassign")}</button>}
            <button type="button" className={cx(btn.secondary, "w-full")} disabled={busy} onClick={() => ask(p, "close")}>{t(closed ? "staff.account.reopen" : "staff.account.close")}</button>
          </div>
        )}

        {asking === "leave" && (
          <ConfirmAsk
            id={`${titleId}-confirm`}
            question={t(onLeave ? "staff.unleave.confirm" : "staff.leave.confirm", { name: p.name })}
            note={t(onLeave ? "staff.unleave.confirm.note" : p.role === "warden" ? "staff.leave.confirm.note.warden" : "staff.leave.confirm.note")}
            yes={t("queue.confirm.yes")}
            busy={busy}
            onYes={() => run(async () => { await setStaffLeave(p.id, !onLeave); return t(onLeave ? "staff.done.available" : "staff.done.leave", { name: p.name }); })}
            onNo={() => setAsking(null)}
          />
        )}

        {asking === "edit" && (
          <ConfirmAsk
            id={`${titleId}-confirm`}
            question={t("staff.edit.confirm", { name: p.name })}
            note={t("staff.edit.note")}
            yes={t("staff.edit.yes")}
            busy={busy}
            disabled={name.trim().length < 2 || (p.role === "warden" && !dormitoryId)}
            onYes={() => run(async () => {
              const { changed } = await editStaff(p.id, { name: name.trim(), dormitoryId: p.role === "warden" ? dormitoryId || null : null, trades: p.role === "technician" ? trades : [] });
              return changed.length === 0 ? t("staff.done.edit.none") : t("staff.done.edit", { name: name.trim() });
            })}
            onNo={() => setAsking(null)}
          >
            <div className="mt-3 space-y-3">
              <Field label={t("staff.edit.name")} htmlFor={`${titleId}-name`} required>
                <input id={`${titleId}-name`} value={name} onChange={(e) => setName(e.target.value)} maxLength={80} className={inputCls} />
              </Field>
              {p.role === "warden" && (
                <Field label={t("staff.edit.dormitory")} htmlFor={`${titleId}-dormitory`} required>
                  <select id={`${titleId}-dormitory`} value={dormitoryId} onChange={(e) => setDormitoryId(e.target.value)} className={selectCls}>
                    <option value="">{t("staff.edit.dormitory.choose")}</option>
                    {(list?.dormitories ?? []).map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
                  </select>
                </Field>
              )}
              {p.role === "technician" && (
                <fieldset>
                  <legend className="mb-1.5 block text-sm font-medium text-ink-2">{t("staff.edit.trades")}</legend>
                  <div className="grid grid-cols-2 gap-x-3 gap-y-1">
                    {TRADE_VALUES.map((trade) => (
                      <label key={trade} className="flex min-h-9 items-center gap-2 text-sm text-ink">
                        <input type="checkbox" className="h-4 w-4 accent-black" checked={trades.includes(trade)} onChange={(e) => setTrades(e.target.checked ? [...trades, trade] : trades.filter((other) => other !== trade))} />
                        {valueWord(messages, "category", trade)}
                      </label>
                    ))}
                  </div>
                  <p className="mt-1.5 text-xs text-muted">{t("staff.edit.trades.hint")}</p>
                </fieldset>
              )}
            </div>
          </ConfirmAsk>
        )}

        {asking === "close" && (closed ? (
          <ConfirmAsk
            id={`${titleId}-confirm`}
            question={t("staff.reopen.confirm", { name: p.name })}
            note={t("staff.reopen.note")}
            yes={t("staff.reopen.yes")}
            busy={busy}
            onYes={() => run(async () => { await setStaffClosed(p.id, false); return t("staff.done.reopen", { name: p.name }); })}
            onNo={() => setAsking(null)}
          />
        ) : (
          <ConfirmAsk
            id={`${titleId}-confirm`}
            question={t("staff.close.confirm", { name: p.name })}
            note={t("staff.close.note")}
            yes={t("staff.close.yes")}
            busy={busy}
            disabled={reason.trim().length < 3}
            onYes={() => run(async () => { await setStaffClosed(p.id, true, reason.trim()); return t("staff.done.close", { name: p.name }); })}
            onNo={() => setAsking(null)}
          >
            <div className="mt-3">
              <Field label={t("staff.close.reason")} htmlFor={`${titleId}-reason`} required>
                <input id={`${titleId}-reason`} value={reason} onChange={(e) => setReason(e.target.value)} maxLength={200} className={inputCls} />
              </Field>
            </div>
          </ConfirmAsk>
        ))}

        {asking === "reassign" && (
          <ConfirmAsk
            id={`${titleId}-confirm`}
            question={t(p.role === "cleaner" ? "staff.reassign.confirm.cleaner" : "staff.reassign.confirm.technician", { name: p.name })}
            note={t(p.role === "cleaner" ? "staff.reassign.note.cleaner" : "staff.reassign.note.technician")}
            yes={t("staff.reassign.yes")}
            busy={busy}
            disabled={!toId}
            onYes={() => run(async () => { const { moved, stayed } = await reassignStaffWork(p.id, toId); return t(stayed > 0 ? "staff.done.reassign.stayed" : "staff.done.reassign", { moved, stayed }); })}
            onNo={() => setAsking(null)}
          >
            <div className="mt-3">
              {others.length === 0 ? (
                <p className="text-sm text-ink">{t("staff.reassign.nobody")}</p>
              ) : (
                <Field label={t("staff.reassign.to")} htmlFor={`${titleId}-to`} required>
                  <select id={`${titleId}-to`} value={toId} onChange={(e) => setToId(e.target.value)} className={selectCls}>
                    <option value="">{t("staff.reassign.choose")}</option>
                    {others.map((other) => <option key={other.id} value={other.id}>{other.name}</option>)}
                  </select>
                </Field>
              )}
            </div>
          </ConfirmAsk>
        )}
      </div>
    );
  };

  return (
    <AppShell role="admin" name={user.name || user.email || t("role.badge.admin")} onSignOut={() => signOut().then(() => router.push("/"))}>
      <PageHeader
        title={t("staff.title")}
        subtitle={list ? `${t("staff.summary", { total: summary.total, technicians: summary.technicians, wardens: summary.wardens, cleaners: summary.cleaners })}${summary.onLeave > 0 ? ` ${t("staff.summary.leave", { count: summary.onLeave })}` : ""}${summary.closed > 0 ? ` ${t("staff.summary.closed", { count: summary.closed })}` : ""}` : undefined}
        action={<Link href="/admin/users" className={btn.primary}>+ {t("staff.add")}</Link>}
      />

      {loadError && <div className="mb-5"><Alert tone="error">{t("staff.loadError")}</Alert></div>}

      {!list && !loadError ? (
        <p className="flex items-center gap-2 text-sm text-ink-2"><Spinner /> {t("staff.loading")}</p>
      ) : people.length === 0 ? (
        <Card className="px-6 py-12 text-center">
          <p className="font-semibold text-ink">{t("staff.empty.title")}</p>
          <p className="mt-1 text-sm text-ink-2">{t("staff.empty.body")}</p>
        </Card>
      ) : (
        <div className="xl:grid xl:grid-cols-[minmax(0,1fr)_23.5rem] xl:items-start xl:gap-5">
          <Card className="min-w-0 p-4 sm:p-5">
            {/* On a phone each person is a card. */}
            <ul className="space-y-3 md:hidden">
              {people.map((p) => (
                <li key={p.id}>
                  <button type="button" onClick={() => choose(p.id)} aria-label={t("staff.open", { name: p.name })} className={cx("min-h-11 w-full rounded-xl border bg-surface p-4 text-left transition focus:outline-none focus-visible:ring-4 focus-visible:ring-ring", isOnLeave(p) || p.closedAt ? "border-2 border-ink" : "border-line")}>
                    <span className="block break-words font-semibold text-ink">{p.name}</span>
                    <span className="mt-1 block text-sm text-ink-2">{roleAndWork(p)}</span>
                    <span className="mt-2 flex flex-wrap items-center justify-between gap-2 text-sm">
                      <span className="text-ink-2">{covers(p)} · {t(p.role === "cleaner" ? "staff.row.areas" : "staff.col.tasks")}: <span className="font-semibold tabular-nums text-ink">{p.openTasks}</span></span>
                      {availability(p)}
                    </span>
                  </button>
                </li>
              ))}
            </ul>

            {/* From medium width a table, with the columns of the owner's prototype that this version has. */}
            <div className="hidden overflow-x-auto md:block">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-line text-left text-xs font-semibold uppercase tracking-wide text-muted">
                    <th scope="col" className="px-2.5 py-3">{t("staff.col.name")}</th>
                    <th scope="col" className="px-2.5 py-3">{t("staff.col.role")}</th>
                    <th scope="col" className="px-2.5 py-3">{t("staff.col.covers")}</th>
                    <th scope="col" className="px-2.5 py-3 text-right">{t("staff.col.tasks")}</th>
                    <th scope="col" className="px-2.5 py-3">{t("staff.col.availability")}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-line">
                  {people.map((p) => {
                    const shown = current?.id === p.id;
                    return (
                      <tr key={p.id} className={cx("align-top transition", shown ? "bg-surface-2" : "hover:bg-surface-2/50")}>
                        <td className="px-2.5 py-2">
                          <button type="button" aria-pressed={shown} onClick={() => choose(p.id)} className={cx(btn.open, "font-semibold")}>
                            <span className="break-words">{p.name}</span>
                          </button>
                        </td>
                        <td className="px-2.5 py-3.5 text-ink">{roleAndWork(p)}</td>
                        <td className="px-2.5 py-3.5 text-ink">{covers(p)}</td>
                        <td className="px-2.5 py-3.5 text-right font-medium tabular-nums text-ink">{p.openTasks}</td>
                        <td className="px-2.5 py-3.5">{availability(p)}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
            <p className="mt-3 text-xs text-muted">{t("staff.tasks.hint")}</p>
          </Card>

          {/* On a wide screen the chosen person stays beside the list. */}
          {wide && (
            <aside className="sticky top-20 max-h-[calc(100vh-6rem)] overflow-y-auto rounded-xl">
              <Card className="p-5">
                {current ? panel(current, "staff-person-title") : <p className="text-sm text-ink-2">{t("staff.choose")}</p>}
              </Card>
            </aside>
          )}
        </div>
      )}

      {/* On a narrower screen the chosen person opens over the page. */}
      {overPage && current && (
        <div className="fixed inset-0 z-30 flex items-end justify-center bg-black/50 sm:items-center sm:p-4" role="presentation" onClick={() => choose(null)}>
          <section role="dialog" aria-modal="true" aria-labelledby="staff-person-title" className="max-h-[92vh] w-full max-w-xl overflow-y-auto rounded-t-2xl border border-line bg-surface p-5 shadow-pop sm:rounded-2xl sm:p-6" onClick={(e) => e.stopPropagation()}>
            {panel(current, "staff-person-title", () => choose(null))}
          </section>
        </div>
      )}
    </AppShell>
  );
}
