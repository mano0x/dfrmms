"use client";
import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useAuth } from "@/lib/AuthContext";
import { useWords } from "@/lib/LanguageContext";
import { dateLocaleOf } from "@/lib/locale";
import { momentLabel, placeLine, valueWord } from "@/lib/queue-words";
import { errorMessage } from "@/lib/reports";
import { STAFF_JOBS_SHOWN, isOnLeave, staffSummary } from "@/lib/staff";
import { fetchStaff, setStaffLeave, type StaffPerson } from "@/lib/staff-client";
import { useWide } from "@/lib/useWide";
import { Alert, AppShell, Card, Icon, LoadingScreen, PageHeader, Spinner, btn, cx } from "@/components/ui";

type Note = { tone: "success" | "error"; text: string } | null;

/**
 * The administrator's Staff page (fast mode, section 4), laid out after the
 * owner's prototype (docs/prototype/admin, "parked-phase6-staff" and
 * "parked-phase6-staff-on-leave"): one list of the technicians and the
 * wardens, and the chosen person in a panel beside the list on a wide
 * screen, or over the page on a narrow one.
 *
 * The simple version: role and work, what a person covers, their open
 * tasks, and "on leave". Marking somebody first asks; the server checks the
 * role, tells the person and writes the change to the security event log
 * (lib/server/staff.ts). A technician on leave gets no new work: the server
 * refuses the assignment. What the prototype shows beyond this is listed in
 * docs/later.md.
 */
export default function StaffScreen() {
  const { user, role, loading, signOut } = useAuth();
  const router = useRouter();
  const { t, locale, messages } = useWords();
  const dates = dateLocaleOf(locale);
  const wide = useWide();
  const [staff, setStaff] = useState<StaffPerson[] | null>(null);
  const [loadError, setLoadError] = useState(false);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [asking, setAsking] = useState(false);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<Note>(null);

  useEffect(() => {
    if (!loading && (!user || role !== "admin")) router.push("/");
  }, [user, role, loading, router]);

  const load = useCallback(() => fetchStaff().then((list) => { setStaff(list); setLoadError(false); }).catch(() => setLoadError(true)), []);
  useEffect(() => {
    if (user && role === "admin") load();
  }, [user, role, load]);

  const choose = (id: string | null) => {
    setSelectedId(id);
    setAsking(false);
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

  const people = staff ?? [];
  const summary = staffSummary(people);
  // On a wide screen the first person is shown until one is chosen.
  const current = people.find((p) => p.id === selectedId) ?? (wide ? people[0] ?? null : null);

  const roleAndWork = (p: StaffPerson) =>
    p.role === "warden" ? t("staff.role.warden.work") : p.specialization ? t("staff.role.technician.work", { work: p.specialization }) : t("staff.role.technician");
  const covers = (p: StaffPerson) => (p.role === "technician" ? t("staff.covers.all") : p.dormitoryName ?? t("staff.covers.none"));
  const availability = (p: StaffPerson) =>
    isOnLeave(p) ? (
      <span className="inline-flex items-center gap-1 rounded-md border-2 border-ink px-1.5 py-0.5 text-xs font-bold text-ink"><Icon.Clock width={12} height={12} aria-hidden /> {t("staff.onLeave")}</span>
    ) : (
      <span className="font-semibold text-ink">{t("staff.available")}</span>
    );

  /** Mark the person as on leave or as available, after "yes". The list is read again so every number is right. */
  const changeLeave = async (p: StaffPerson, onLeave: boolean) => {
    setBusy(true);
    setNote(null);
    try {
      await setStaffLeave(p.id, onLeave);
      await load();
      setNote({ tone: "success", text: t(onLeave ? "staff.done.leave" : "staff.done.available", { name: p.name }) });
    } catch (err) {
      setNote({ tone: "error", text: errorMessage(err) });
    } finally {
      setBusy(false);
      setAsking(false);
    }
  };

  const panel = (p: StaffPerson, titleId: string, onClose?: () => void) => {
    const onLeave = isOnLeave(p);
    const fact = "flex flex-wrap justify-between gap-x-3 gap-y-0.5 py-1.5 text-sm";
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
          <div className={fact}><dt className="text-ink-2">{t("staff.col.tasks")}</dt><dd className="font-medium tabular-nums text-ink">{p.openTasks}</dd></div>
          <div className={fact}><dt className="text-ink-2">{t("staff.col.availability")}</dt><dd className="text-right font-medium text-ink">{onLeave ? t("staff.onLeave.since", { date: momentLabel(p.onLeaveAt, dates) }) : t("staff.available")}</dd></div>
        </dl>

        <h3 className="mt-4 text-sm font-semibold text-ink">{t("staff.work")}</h3>
        {p.jobs.length === 0 ? (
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

        {!asking ? (
          <button type="button" className={cx(btn.secondary, "mt-4 w-full")} disabled={busy} onClick={() => { setAsking(true); setNote(null); }}>
            {t(onLeave ? "staff.leave.unmark" : "staff.leave.mark")}
          </button>
        ) : (
          <div role="alertdialog" aria-labelledby={`${titleId}-confirm`} className="mt-4 rounded-lg border-2 border-ink p-3">
            <p id={`${titleId}-confirm`} className="text-sm font-semibold text-ink">{t(onLeave ? "staff.unleave.confirm" : "staff.leave.confirm", { name: p.name })}</p>
            <p className="mt-1 text-xs text-ink-2">{t(onLeave ? "staff.unleave.confirm.note" : p.role === "warden" ? "staff.leave.confirm.note.warden" : "staff.leave.confirm.note")}</p>
            <div className="mt-3 flex flex-wrap gap-2">
              <button type="button" autoFocus className={btn.primary} disabled={busy} onClick={() => changeLeave(p, !onLeave)}>{busy ? <Spinner /> : t("queue.confirm.yes")}</button>
              <button type="button" className={btn.ghost} disabled={busy} onClick={() => setAsking(false)}>{t("queue.confirm.cancel")}</button>
            </div>
          </div>
        )}
      </div>
    );
  };

  return (
    <AppShell role="admin" name={user.name || user.email || t("role.badge.admin")} onSignOut={() => signOut().then(() => router.push("/"))}>
      <PageHeader
        title={t("staff.title")}
        subtitle={staff ? `${t("staff.summary", { total: summary.total, technicians: summary.technicians, wardens: summary.wardens })}${summary.onLeave > 0 ? ` · ${t("staff.summary.leave", { count: summary.onLeave })}` : ""}` : undefined}
        action={<Link href="/admin/users" className={btn.primary}>+ {t("staff.add")}</Link>}
      />

      {loadError && <div className="mb-5"><Alert tone="error">{t("staff.loadError")}</Alert></div>}

      {!staff && !loadError ? (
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
                  <button type="button" onClick={() => choose(p.id)} aria-label={t("staff.open", { name: p.name })} className={cx("w-full rounded-xl border bg-surface p-4 text-left transition focus:outline-none focus-visible:ring-4 focus-visible:ring-ring", isOnLeave(p) ? "border-2 border-ink" : "border-line")}>
                    <span className="block break-words font-semibold text-ink">{p.name}</span>
                    <span className="mt-1 block text-sm text-ink-2">{roleAndWork(p)}</span>
                    <span className="mt-2 flex flex-wrap items-center justify-between gap-2 text-sm">
                      <span className="text-ink-2">{covers(p)} · {t("staff.col.tasks")}: <span className="font-semibold tabular-nums text-ink">{p.openTasks}</span></span>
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
                          <button type="button" aria-pressed={shown} onClick={() => choose(p.id)} className="inline-flex min-h-11 items-center text-left font-semibold text-ink underline underline-offset-4 focus:outline-none focus-visible:ring-4 focus-visible:ring-ring">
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
