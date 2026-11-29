"use client";
import { message } from "@/lib/messages/en";
import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { api } from "@/lib/api";
import { useReportList } from "@/lib/useReportList";
import { useAuth } from "@/lib/AuthContext";
import { allowedNextStatuses, priorityForClassification, type Priority, type Status } from "@/lib/maintenance";
import {
  ADMIN_VIEWS, DEFAULT_VIEW, EMPTY_TODAY, VIEW_LABEL,
  formatDay, leadSentence, locationText, needsAction, rowMarks, todayCards, viewFilter, waitingText, type AdminView,
} from "@/lib/admin-today";
import {
  assignTechnician, changeStatus, errorMessage, formatDateTime, overridePriority, photoUrl, toDate,
  type Report,
} from "@/lib/reports";
import { TargetBadge, Timeline } from "@/components/Timeline";
import { EntryAuthorise } from "@/components/EntryAuthorise";
import { isSharedArea } from "@/lib/fault-location";
import {
  Alert, AppShell, Card, Detail, Icon, LoadingScreen, PRIORITIES, PageHeader, PriorityBadge,
  Spinner, StatusBadge, Tag, URGENCIES, btn, categoryLabel, cx, inputCls, selectCls, selectInlineCls, statusLabel,
} from "@/components/ui";

type Technician = { id: string; name: string };
/** A change that waits for the administrator's "yes": what it is, in words, and what it does. */
type Pending = { where: "status" | "technician" | "priority"; text: string; apply: () => Promise<Report> };

/** A label for the technician of a report: a name, or a dashed "No technician". */
function TechnicianLabel({ name }: { name: string | null }) {
  return name ? (
    <span className="inline-flex items-center gap-1 text-sm text-ink"><Icon.Wrench width={13} height={13} className="shrink-0 text-muted" />{name}</span>
  ) : (
    <span className="inline-flex rounded-full border border-dashed border-line-strong px-2.5 py-0.5 text-xs font-medium text-ink-2">No technician</span>
  );
}

/**
 * The administrator's main page: what needs action today, four cards that
 * filter the list, and the reports. Status and technician are shown as
 * labels in the list and changed inside a report, with a confirmation.
 * The counts and the list come from the server (lib/admin-today.ts says
 * what each number means); the server checks the role on every request.
 */
export default function FaultReportsPage() {
  const { user, role, loading, signOut } = useAuth();
  const router = useRouter();
  const [view, setView] = useState<AdminView>(DEFAULT_VIEW);
  const [search, setSearch] = useState("");
  const [filterPriority, setFilterPriority] = useState("all");
  const [technicians, setTechnicians] = useState<Technician[]>([]);
  const [loadError, setLoadError] = useState("");

  // The list is searched, filtered and cut into pages on the server. Typing waits a moment before it searches.
  const [appliedSearch, setAppliedSearch] = useState("");
  useEffect(() => {
    const timer = setTimeout(() => setAppliedSearch(search.trim().length >= 2 ? search.trim() : ""), 400);
    return () => clearTimeout(timer);
  }, [search]);
  const list = useReportList(!!user && role === "admin", {
    ...viewFilter(view),
    ...(filterPriority !== "all" && view !== "emergency" ? { priority: filterPriority as Priority } : {}),
    q: appliedSearch || undefined,
  });
  const reports = list.reports;
  const today = list.summary.today ?? EMPTY_TODAY;

  // One report open in the dialog, and a change inside it that waits for confirmation.
  const [selected, setSelected] = useState<Report | null>(null);
  const [busy, setBusy] = useState(false);
  const [actionError, setActionError] = useState("");
  const [historyVersion, setHistoryVersion] = useState(0);
  const [pending, setPending] = useState<Pending | null>(null);
  const [nextStatus, setNextStatus] = useState("");
  const [nextTechnician, setNextTechnician] = useState("");
  const [triagePriority, setTriagePriority] = useState<Priority>("low");
  const [triageReason, setTriageReason] = useState("");

  useEffect(() => {
    if (!loading && (!user || role !== "admin")) router.push("/");
  }, [user, role, loading, router]);

  useEffect(() => {
    if (!user || role !== "admin") return;
    let active = true;
    // The technicians for the "assign" list, from a route that only answers administrators.
    api<{ users: { id: string; name: string; role: string }[] }>("/api/users")
      .then(({ users }) => active && setTechnicians(users.filter((u) => u.role === "technician").map((u) => ({ id: u.id, name: u.name }))))
      .catch(() => active && setLoadError("The list of technicians could not be loaded. Please refresh the page."));
    return () => {
      active = false;
    };
  }, [user, role]);

  const open = (report: Report) => {
    setSelected(report);
    setPending(null);
    setNextStatus("");
    setNextTechnician(report.assignedToId ?? "");
    setTriagePriority((PRIORITIES.find((p) => p.value === report.priority)?.value ?? "low") as Priority);
    setTriageReason("");
    setActionError("");
  };
  const close = () => {
    setSelected(null);
    setPending(null);
  };

  // Close the details dialog with Escape
  useEffect(() => {
    if (!selected) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && close();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [selected]);

  // Run one change on the open report; show a message if it fails. The list and the counts are read again afterwards.
  const run = async (action: () => Promise<Report>) => {
    setBusy(true);
    setActionError("");
    try {
      const updated = await action();
      setSelected(updated);
      setNextStatus("");
      setNextTechnician(updated.assignedToId ?? "");
      setHistoryVersion((v) => v + 1);
      list.reload();
      return true;
    } catch (err) {
      console.error("Report update failed:", err);
      setActionError(errorMessage(err));
      return false;
    } finally {
      setBusy(false);
      setPending(null);
    }
  };

  if (loading || !user || role !== "admin" || (list.loading && reports.length === 0 && !list.error)) {
    return <LoadingScreen label="Loading fault reports…" />;
  }

  const filtersActive = !!search || filterPriority !== "all" || view !== DEFAULT_VIEW;
  const actions = needsAction(today);
  const cardIcon: Record<string, React.ReactNode> = {
    fresh: <Icon.Inbox width={16} height={16} />,
    unassigned: <Icon.Users width={16} height={16} />,
    overdue: <Icon.Clock width={16} height={16} />,
    awaiting: <Icon.Check width={16} height={16} />,
  };
  const technicianName = (id: string) => technicians.find((t) => t.id === id)?.name ?? "";
  const statusChoices = selected ? allowedNextStatuses("admin", selected.status, !!(selected.assignedToId || selected.assignedTo)) : [];

  /** A change that waits for "yes", shown right under the button that was pressed. Nothing is sent before it. */
  const confirmation = (where: Pending["where"]) =>
    pending?.where === where && (
      <div role="alertdialog" aria-labelledby="confirm-change" className="mt-3 rounded-lg border-2 border-ink p-3">
        <p id="confirm-change" className="text-sm font-semibold text-ink">{pending.text}</p>
        <p className="mt-1 text-xs text-muted">The resident and the technician are told, and the change is kept in the history.</p>
        <div className="mt-3 flex flex-wrap gap-2">
          <button type="button" autoFocus className={btn.primary} disabled={busy} onClick={() => run(pending.apply)}>{busy ? <Spinner /> : "Yes, change it"}</button>
          <button type="button" className={btn.ghost} disabled={busy} onClick={() => setPending(null)}>Cancel</button>
        </div>
      </div>
    );

  /** The marks, the title and the small print of a report, the same in the table and on a card. */
  const describe = (r: Report) => {
    const marks = rowMarks(r);
    const waiting = waitingText(r);
    return { marks, small: `${r.studentName || "—"} · ${formatDay(r.createdAt)}${waiting ? ` · ${waiting}` : ""}` };
  };
  const titleOf = (r: Report, standsOut: boolean) => (
    <span className={cx("flex min-w-0 items-center gap-1.5 text-ink", standsOut ? "font-bold" : "font-medium")}>
      {standsOut && <Icon.Alert width={15} height={15} strokeWidth={2.4} className="shrink-0" aria-hidden />}
      <span className="truncate">{r.title}</span>
      {standsOut && <span className="sr-only"> (needs attention)</span>}
    </span>
  );

  return (
    <AppShell role="admin" name={user.name || user.email || "Administrator"} onSignOut={() => signOut().then(() => router.push("/"))}>
      <PageHeader
        title="Fault reports"
        subtitle={leadSentence(today)}
        action={<Link href="/admin/users" className={btn.secondary}><Icon.Users width={16} height={16} /> Users</Link>}
      />

      {/* Today: what needs action, most pressing first. Each line shows the reports it counts. */}
      {actions.length > 0 && (
        <Card className="mb-5 p-4 sm:p-5">
          <h2 className="text-xs font-semibold uppercase tracking-wide text-muted">Needs action today</h2>
          <ul className="mt-2 grid gap-1.5">
            {actions.map((item) => (
              <li key={item.view}>
                <button
                  type="button"
                  onClick={() => setView(item.view)}
                  className="flex w-full items-center gap-2 rounded-lg px-2 py-1.5 text-left text-sm font-semibold text-ink underline-offset-4 hover:bg-surface-2 hover:underline focus:outline-none focus-visible:ring-4 focus-visible:ring-ring"
                >
                  <Icon.Alert width={15} height={15} strokeWidth={2.4} className="shrink-0" aria-hidden />
                  {item.text.charAt(0).toUpperCase() + item.text.slice(1)}
                </button>
              </li>
            ))}
          </ul>
        </Card>
      )}

      {/* The four cards. Clicking one filters the list to what it counts; clicking it again shows the active reports. */}
      <div className="mb-6 grid grid-cols-2 gap-3 lg:grid-cols-4">
        {todayCards(today).map((card) => {
          const on = view === card.view;
          return (
            <button
              key={card.view}
              type="button"
              aria-pressed={on}
              onClick={() => setView(on ? DEFAULT_VIEW : card.view)}
              className={cx(
                "rounded-xl border bg-surface p-4 text-left shadow-card transition focus:outline-none focus-visible:ring-4 focus-visible:ring-ring sm:p-5",
                on ? "border-ink ring-1 ring-ink" : "border-line hover:border-line-strong",
              )}
            >
              <span className="flex items-start justify-between gap-2">
                <span className="text-sm font-medium text-ink-2">{card.label}</span>
                <span className={cx("grid h-8 w-8 shrink-0 place-items-center rounded-lg", on ? "bg-ink text-on-brand" : "bg-surface-2 text-ink-2")}>{cardIcon[card.view]}</span>
              </span>
              <span className="mt-2 block text-3xl font-bold tabular-nums tracking-tight text-ink">{card.count}</span>
            </button>
          );
        })}
      </div>

      {(loadError || list.error) && <div className="mb-5"><Alert tone="error">{loadError || list.error}</Alert></div>}

      <div className="mb-4 flex flex-wrap items-center gap-3">
        <div className="relative min-w-[200px] flex-1">
          <Icon.Search className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-muted" width={16} height={16} />
          <input aria-label="Search reports" value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search by title, resident or room…" className={cx(inputCls, "pl-10")} />
        </div>
        <select aria-label="Which reports to show" value={view} onChange={(e) => setView(e.target.value as AdminView)} className={cx(selectInlineCls, "min-w-44")}>
          {ADMIN_VIEWS.map((v) => <option key={v} value={v}>{VIEW_LABEL[v]}</option>)}
        </select>
        <select aria-label="Filter by priority" value={view === "emergency" ? "critical" : filterPriority} disabled={view === "emergency"} onChange={(e) => setFilterPriority(e.target.value)} className={cx(selectInlineCls, "min-w-36")}>
          <option value="all">All priorities</option>
          {PRIORITIES.map((p) => <option key={p.value} value={p.value}>{p.label}</option>)}
        </select>
        {filtersActive && (
          <button className={btn.ghost} onClick={() => { setSearch(""); setFilterPriority("all"); setView(DEFAULT_VIEW); }}>
            <Icon.X width={16} height={16} /> Clear
          </button>
        )}
      </div>

      <p className="mb-3 text-sm text-ink-2" aria-live="polite">
        <span className="font-semibold text-ink">{VIEW_LABEL[view]}</span>
        {view === DEFAULT_VIEW && " · closed reports are hidden"}
      </p>

      {reports.length === 0 ? (
        <Card className="px-4 py-14 text-center">
          <p className="font-medium text-ink">{message("empty.admin.reports.title")}</p>
          <p className="mt-1 text-sm text-muted">{message("empty.admin.reports.body")}</p>
        </Card>
      ) : (
        <>
          {/* On a phone each report is a card. */}
          <ul className="space-y-3 md:hidden">
            {reports.map((r) => {
              const { marks, small } = describe(r);
              return (
                <li key={r.id}>
                  <button
                    type="button"
                    onClick={() => open(r)}
                    aria-label={`Open ${r.title}`}
                    className={cx(
                      "w-full rounded-xl border bg-surface p-4 text-left shadow-card transition focus:outline-none focus-visible:ring-4 focus-visible:ring-ring",
                      marks.standsOut ? "border-ink" : "border-line",
                    )}
                  >
                    {titleOf(r, marks.standsOut)}
                    <span className="mt-1 block text-xs text-muted">{small}</span>
                    <span className="mt-1 block text-sm text-ink-2">{locationText(r)}</span>
                    <span className="mt-2.5 flex flex-wrap items-center gap-2">
                      <StatusBadge status={r.status} />
                      <PriorityBadge priority={r.priority} />
                      <TargetBadge createdAt={toDate(r.createdAt)} priority={r.priority} status={r.status} />
                    </span>
                    <span className="mt-2.5 block"><TechnicianLabel name={r.assignedTo} /></span>
                  </button>
                </li>
              );
            })}
          </ul>

          {/* From medium width a table. Status and technician are labels here; they are changed inside the report. */}
          <Card className="hidden overflow-hidden md:block">
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-line bg-surface-2/70 text-left text-xs font-semibold uppercase tracking-wide text-muted">
                    <th className="px-4 py-3">Report</th>
                    <th className="px-4 py-3">Location</th>
                    <th className="px-4 py-3">Priority</th>
                    <th className="px-4 py-3">Status</th>
                    <th className="px-4 py-3">Technician</th>
                    <th className="px-4 py-3"><span className="sr-only">Open</span></th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-line">
                  {reports.map((r) => {
                    const { marks, small } = describe(r);
                    return (
                      <tr key={r.id} className={cx("transition hover:bg-surface-2/50", marks.standsOut && "bg-surface-2/40")}>
                        <td className="max-w-[300px] px-4 py-3">
                          {titleOf(r, marks.standsOut)}
                          <p className="truncate text-xs text-muted">{small}</p>
                        </td>
                        <td className="px-4 py-3 text-ink-2">{locationText(r)}</td>
                        <td className="px-4 py-3">
                          <div className="flex flex-col items-start gap-1.5">
                            <PriorityBadge priority={r.priority} />
                            <TargetBadge createdAt={toDate(r.createdAt)} priority={r.priority} status={r.status} />
                          </div>
                        </td>
                        <td className="px-4 py-3"><StatusBadge status={r.status} /></td>
                        <td className="px-4 py-3"><TechnicianLabel name={r.assignedTo} /></td>
                        <td className="px-4 py-3 text-right">
                          <button className={btn.secondary} onClick={() => open(r)} aria-label={`Open ${r.title}`}>Open</button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </Card>

          <div className="mt-3 flex flex-wrap items-center justify-between gap-3 text-xs text-muted">
            <span>Showing {reports.length} {reports.length === 1 ? "report" : "reports"}, newest first</span>
            {list.nextCursor && <button type="button" className={btn.secondary} disabled={list.loadingMore} onClick={list.loadMore}>Show older reports</button>}
          </div>
        </>
      )}

      {/* One report: details, and every change, each with a confirmation. */}
      {selected && (
        <div className="fixed inset-0 z-30 flex items-end justify-center bg-black/50 sm:items-center sm:p-4" role="presentation" onClick={close}>
          <section
            role="dialog"
            aria-modal="true"
            aria-labelledby="admin-report-title"
            className="max-h-[92vh] w-full max-w-3xl overflow-y-auto rounded-t-2xl border border-line bg-surface shadow-pop sm:rounded-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="sticky top-0 z-10 flex items-start justify-between gap-4 border-b border-line bg-surface px-5 py-4 sm:px-6">
              <div className="min-w-0">
                <p className="text-xs font-semibold uppercase tracking-wide text-muted">Report details</p>
                <h2 id="admin-report-title" className="mt-1 truncate text-lg font-bold text-ink">{selected.title}</h2>
              </div>
              <button type="button" onClick={close} className={btn.ghost} aria-label="Close report details"><Icon.X /></button>
            </div>

            <div className="grid gap-8 px-5 py-5 sm:px-6 md:grid-cols-[1.2fr_1fr]">
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <StatusBadge status={selected.status} />
                  <PriorityBadge priority={selected.priority} />
                  <TargetBadge createdAt={toDate(selected.createdAt)} priority={selected.priority} status={selected.status} />
                  <Tag>{categoryLabel(selected.category)}</Tag>
                </div>

                <dl className="mt-5 grid gap-4 sm:grid-cols-2">
                  <Detail label="Reported by">{selected.studentName || "—"}</Detail>
                  <Detail label="Location">{locationText(selected)}{isSharedArea(selected) && ` · reporter's room ${selected.roomNumber || "—"}`}</Detail>
                  {(selected.rating || selected.notFixedCount > 0) && (
                    <Detail label="Resident's answer">
                      {selected.rating ? `Rated ${selected.rating} of 5` : "No rating"}
                      {selected.notFixedCount > 0 && ` · sent back as not fixed ${selected.notFixedCount} time${selected.notFixedCount === 1 ? "" : "s"}`}
                    </Detail>
                  )}
                  <Detail label="Submitted">{formatDateTime(selected.createdAt)}{waitingText(selected) && ` · ${waitingText(selected)}`}</Detail>
                  <Detail label="Classification">{URGENCIES.find((u) => u.value === selected.urgency)?.label ?? "—"}</Detail>
                  <Detail label="Technician">{selected.assignedTo || "Not assigned"}</Detail>
                  <Detail label="Report ID"><span className="break-all font-mono text-xs text-ink-2">{selected.id}</span></Detail>
                </dl>

                <EntryAuthorise key={selected.id} report={selected} busy={busy} run={run} />

                <div className="mt-5">
                  <p className="text-xs font-medium uppercase tracking-wide text-muted">Description</p>
                  <p className="mt-2 whitespace-pre-wrap text-sm leading-6 text-ink">{selected.description}</p>
                </div>

                {selected.resolutionNote && (
                  <div className="mt-5">
                    <p className="text-xs font-medium uppercase tracking-wide text-muted">Resolution note</p>
                    <p className="mt-2 whitespace-pre-wrap rounded-lg border border-line-strong bg-surface-2 px-3.5 py-3 text-sm text-ink">{selected.resolutionNote}</p>
                  </div>
                )}

                {selected.photoFileId && (
                  <div className="mt-5">
                    <p className="text-xs font-medium uppercase tracking-wide text-muted">Photo</p>
                    <a href={photoUrl(selected.photoFileId)} target="_blank" rel="noreferrer" className="mt-2 block">
                      <img src={photoUrl(selected.photoFileId)} alt={`Photo of ${selected.title}`} className="max-h-64 w-full rounded-lg border border-line bg-surface-2 object-contain" />
                    </a>
                  </div>
                )}
              </div>

              <div className="min-w-0 space-y-6">
                {actionError && <Alert tone="error">{actionError}</Alert>}

                <div className="rounded-xl border border-line p-4">
                  <p className="text-xs font-semibold uppercase tracking-wide text-muted">Status</p>
                  <p className="mt-2 text-sm text-ink-2">Now: <span className="font-medium text-ink">{statusLabel(selected.status)}</span></p>
                  {statusChoices.length === 0 ? (
                    <p className="mt-2 text-sm text-muted">No status change is available from here.</p>
                  ) : (
                    <div className="mt-3 flex flex-wrap gap-2">
                      <select aria-label="New status" value={nextStatus} onChange={(e) => setNextStatus(e.target.value)} className={cx(selectCls, "min-w-0 flex-1")}>
                        <option value="">Choose a new status</option>
                        {statusChoices.map((s) => <option key={s} value={s}>{statusLabel(s)}</option>)}
                      </select>
                      <button
                        type="button"
                        className={btn.secondary}
                        disabled={busy || !nextStatus}
                        onClick={() => {
                          const id = selected.id, to = nextStatus as Status;
                          setPending({ where: "status", text: `Change the status from "${statusLabel(selected.status)}" to "${statusLabel(to)}"?`, apply: () => changeStatus(id, to) });
                        }}
                      >
                        Change
                      </button>
                    </div>
                  )}
                  {confirmation("status")}
                  {selected.status === "assigned" && <p className="mt-2 text-xs text-muted">Work starts through the technician&apos;s visit, not from here.</p>}
                </div>

                <div className="rounded-xl border border-line p-4">
                  <p className="text-xs font-semibold uppercase tracking-wide text-muted">Technician</p>
                  <p className="mt-2 text-sm text-ink-2">Now: <span className="font-medium text-ink">{selected.assignedTo || "nobody"}</span></p>
                  {selected.status === "closed" ? (
                    <p className="mt-2 text-sm text-muted">A closed report cannot be assigned. Reopen it first.</p>
                  ) : (
                    <div className="mt-3 flex flex-wrap gap-2">
                      <select aria-label="Technician" value={nextTechnician} onChange={(e) => setNextTechnician(e.target.value)} className={cx(selectCls, "min-w-0 flex-1")}>
                        <option value="">Nobody</option>
                        {technicians.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
                      </select>
                      <button
                        type="button"
                        className={btn.secondary}
                        disabled={busy || nextTechnician === (selected.assignedToId ?? "")}
                        onClick={() => {
                          const id = selected.id, to = nextTechnician;
                          // Only the technician's ID is sent; the server looks up the name itself.
                          setPending({
                            where: "technician",
                            text: to ? `Give this report to ${technicianName(to)}?` : `Take this report away from ${selected.assignedTo || "its technician"}?`,
                            apply: () => assignTechnician(id, to || null),
                          });
                        }}
                      >
                        Change
                      </button>
                    </div>
                  )}
                  {confirmation("technician")}
                </div>

                <div className="rounded-xl border border-line p-4">
                  <p className="text-xs font-semibold uppercase tracking-wide text-muted">Priority</p>
                  <p className="mt-2 text-sm text-ink-2">
                    {selected.priorityOverridden
                      ? <>Set by an administrator. Reason: <span className="text-ink">{selected.priorityReason || "—"}</span></>
                      : <>Calculated from the resident&apos;s classification ({priorityForClassification(selected.urgency ?? "normal")}). Change it if the report was classified too high or too low.</>}
                  </p>
                  <div className="mt-3 space-y-3">
                    <select aria-label="New priority" value={triagePriority} onChange={(e) => setTriagePriority(e.target.value as Priority)} className={selectCls}>
                      {PRIORITIES.map((p) => <option key={p.value} value={p.value}>{p.label}</option>)}
                    </select>
                    <input aria-label="Reason for the priority change" value={triageReason} onChange={(e) => setTriageReason(e.target.value)} maxLength={300} placeholder="Reason for the change" className={inputCls} />
                    <button
                      type="button"
                      disabled={busy || triagePriority === selected.priority || triageReason.trim().length < 5}
                      className={cx(btn.secondary, "w-full")}
                      onClick={() => {
                        const id = selected.id, to = triagePriority, reason = triageReason;
                        setPending({
                          where: "priority",
                          text: `Change the priority from ${selected.priority} to ${to}?`,
                          apply: async () => {
                            const updated = await overridePriority(id, to, reason);
                            setTriageReason("");
                            return updated;
                          },
                        });
                      }}
                    >
                      Change priority
                    </button>
                    {confirmation("priority")}
                  </div>
                </div>

                <div>
                  <p className="mb-3 text-xs font-semibold uppercase tracking-wide text-muted">History</p>
                  <Timeline reportId={selected.id} refreshKey={historyVersion} reader="admin" />
                </div>
              </div>
            </div>
          </section>
        </div>
      )}
    </AppShell>
  );
}
