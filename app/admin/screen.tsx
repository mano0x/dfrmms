"use client";
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { api } from "@/lib/api";
import { useAuth } from "@/lib/AuthContext";
import { ADMIN_VIEWS, DEFAULT_VIEW, EMPTY_TODAY, VIEW_MESSAGE, dueOf, leadMessage, queueCards, rowMarks, viewFilter, type AdminView } from "@/lib/admin-today";
import { useWords } from "@/lib/LanguageContext";
import { dateLocaleOf } from "@/lib/locale";
import { CATEGORY_VALUES, type Category } from "@/lib/maintenance";
import { momentLabel, placeLine, valueWord } from "@/lib/queue-words";
import { AVERAGE_FIX_DAYS, EMPTY_EXTRAS, fixTimeLabel, type QueueExtras } from "@/lib/queue-extras";
import { SORT_VALUES, type ReportSort } from "@/lib/report-list";
import { errorMessage, exportQueue, fetchQueueExtras, type Report, type ReportListFilter } from "@/lib/reports";
import { fetchAccommodation } from "@/lib/rooms";
import { useReportList } from "@/lib/useReportList";
import { useWide } from "@/lib/useWide";
import { QueueReport, type QueueTechnician } from "@/components/QueueReport";
import { awaitsAnswerFrom } from "@/lib/report-messages";
import { comesFirst } from "@/lib/ask-again";
import { shownStatus } from "@/lib/closing";
import { Alert, AppShell, Card, Icon, LoadingScreen, PageHeader, Spinner, btn, cx, inputCls, selectCls } from "@/components/ui";

/** The order the queue opens in: the most urgent report on top, as in the owner's prototype. */
const START_SORT: ReportSort = "urgent";
const filterLabel = "mb-1.5 block text-xs font-medium text-ink-2";

/**
 * The administrator's reports queue, laid out after the owner's prototype
 * (decision D64; docs/prototype/admin, "phase5-reports-queue"): one row of
 * small counts, the list with its filters, and the chosen report in a
 * panel beside the list on a wide screen. On a narrower screen the report
 * opens over the page, and on a phone each report is a card.
 *
 * The counts and the list come from the server, which searches, filters,
 * sorts and cuts the list into pages (lib/server/reports.ts) and checks the
 * role on every request. Only what works today is shown; what the
 * prototype shows beyond that is listed in docs/reports-queue.md.
 *
 * Phase 5, Step C added: two more numbers ("Resolved this week", "Average
 * time to fix"), the unfinished jobs of each technician in "Assign to",
 * the history of a report's place in the panel, and "Export list".
 */
export default function ReportsQueueScreen() {
  const { user, role, loading, signOut } = useAuth();
  const router = useRouter();
  const { t, locale, messages } = useWords();
  const wide = useWide();
  const [view, setView] = useState<AdminView>(DEFAULT_VIEW);
  const [search, setSearch] = useState("");
  const [dormitory, setDormitory] = useState("");
  const [category, setCategory] = useState<Category | "">("");
  const [sort, setSort] = useState<ReportSort>(START_SORT);
  const [technicians, setTechnicians] = useState<QueueTechnician[]>([]);
  const [dormitories, setDormitories] = useState<string[]>([]);
  const [loadError, setLoadError] = useState("");
  // The report the administrator chose. On a wide screen the first report of the list is shown until one is chosen.
  const [selected, setSelected] = useState<Report | null>(null);
  // The jobs of each technician and the two extra numbers; read again after every change to a report.
  const [extras, setExtras] = useState<QueueExtras | null>(null);
  const [extrasVersion, setExtrasVersion] = useState(0);
  const [exporting, setExporting] = useState(false);
  const [exportNote, setExportNote] = useState("");

  // Typing waits a moment before it searches.
  const [appliedSearch, setAppliedSearch] = useState("");
  useEffect(() => {
    const timer = setTimeout(() => setAppliedSearch(search.trim().length >= 2 ? search.trim() : ""), 400);
    return () => clearTimeout(timer);
  }, [search]);

  const list = useReportList(!!user && role === "admin", {
    ...viewFilter(view),
    q: appliedSearch || undefined,
    dormitory: dormitory || undefined,
    category: category || undefined,
    sort,
  });
  const reports = list.reports;
  const today = list.summary.today ?? EMPTY_TODAY;

  useEffect(() => {
    if (!loading && (!user || role !== "admin")) router.push("/");
  }, [user, role, loading, router]);

  useEffect(() => {
    if (!user || role !== "admin") return;
    let active = true;
    // The technicians for "Assign to" and the dormitories for the filter, from routes that only answer administrators.
    api<{ users: { id: string; name: string; role: string; onLeaveAt?: string | null; trades?: string[]; closedAt?: string | null }[] }>("/api/users")
      .then(({ users }) => active && setTechnicians(users.filter((u) => u.role === "technician").map((u) => ({ id: u.id, name: u.name, onLeave: !!u.onLeaveAt, trades: u.trades ?? [], closed: !!u.closedAt }))))
      .catch(() => active && setLoadError(t("queue.error.technicians")));
    fetchAccommodation()
      .then((data) => active && setDormitories(data.dormitories.map((d) => d.name).sort((a, b) => a.localeCompare(b))))
      .catch(() => active && setLoadError(t("queue.error.dormitories")));
    return () => {
      active = false;
    };
  }, [user, role, t]);

  // If these numbers cannot be read, the queue works without them.
  useEffect(() => {
    if (!user || role !== "admin") return;
    let active = true;
    fetchQueueExtras().then((read) => active && setExtras(read)).catch(() => {});
    return () => {
      active = false;
    };
  }, [user, role, extrasVersion]);

  // The report shown over the page closes with Escape.
  const overPage = !wide && selected !== null;
  useEffect(() => {
    if (!overPage) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setSelected(null);
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [overPage]);

  if (loading || !user || role !== "admin" || (list.loading && reports.length === 0 && !list.error)) {
    return <LoadingScreen label={t("queue.loading")} />;
  }

  const dateLocale = dateLocaleOf(locale);
  const word = (group: Parameters<typeof valueWord>[1], value: string | null | undefined) => valueWord(messages, group, value);
  const lead = leadMessage(today);
  const filtersActive = !!search || !!dormitory || !!category || view !== DEFAULT_VIEW || sort !== START_SORT;
  const narrowed = !!dormitory || !!category || !!appliedSearch;
  const current = selected ?? (wide ? reports[0] ?? null : null);
  const changed = (updated: Report) => {
    setSelected(updated);
    list.reload();
    setExtrasVersion((v) => v + 1);
  };
  const figures = extras ?? EMPTY_EXTRAS;
  /** The filters as they are set now: what the list shows, and so what "Export list" writes. */
  const listFilter: ReportListFilter = { ...viewFilter(view), q: appliedSearch || undefined, dormitory: dormitory || undefined, category: category || undefined, sort };
  const exportList = async () => {
    setExporting(true);
    setExportNote("");
    try {
      const done = await exportQueue(listFilter, locale);
      setExportNote(`${t(done.count === 1 ? "queue.export.done.one" : "queue.export.done.many", { count: done.count })}${done.cut ? ` ${t("queue.export.cut", { count: done.count })}` : ""}`);
    } catch (err) {
      setExportNote(errorMessage(err, t("queue.export.failed")));
    } finally {
      setExporting(false);
    }
  };

  /** What a row says, the same in the table and on a card. */
  const describe = (r: Report) => {
    const due = dueOf(r);
    return {
      marks: rowMarks(r),
      place: placeLine(messages, r),
      chose: t(r.priorityOverridden ? "queue.studentChose.changed" : "queue.studentChose", { choice: word("classification", r.urgency) }),
      due,
      dueText: due ? momentLabel(due.at, dateLocale) : "—",
    };
  };
  const overdueMark = (
    <span className="inline-flex items-center gap-1 font-bold text-ink">
      <Icon.Alert width={14} height={14} strokeWidth={2.4} className="shrink-0" aria-hidden />
      {t("queue.overdue")}
    </span>
  );

  return (
    <AppShell role="admin" name={user.name || user.email || t("role.badge.admin")} onSignOut={() => signOut().then(() => router.push("/"))}>
      <PageHeader title={t("queue.title")} subtitle={t(lead.key, { count: lead.count })} />

      {/* The six counts. Clicking one shows the reports it counts; clicking it again shows all open ones. */}
      <div role="group" aria-label={t("queue.cards.label")} className="mb-5 grid grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-6">
        {queueCards(today).map((card) => {
          const on = view === card.view;
          return (
            <button
              key={card.view}
              type="button"
              aria-pressed={on}
              onClick={() => setView(on ? DEFAULT_VIEW : card.view)}
              className={cx(
                "min-h-11 rounded-xl bg-surface px-4 py-3 text-left transition focus:outline-none focus-visible:ring-4 focus-visible:ring-ring",
                card.first ? "border-2 border-ink" : "border border-line hover:border-line-strong",
                on && "bg-surface-2 ring-2 ring-ink",
              )}
            >
              <span className={cx("block text-sm", card.first ? "font-semibold text-ink" : "text-ink-2")}>{t(card.label)}</span>
              <span className="mt-0.5 block text-2xl font-bold tabular-nums tracking-tight text-ink">{card.count}</span>
            </button>
          );
        })}
      </div>

      {/* Two more numbers, as in the owner's prototype. They are figures, not filters. */}
      <dl aria-label={t("queue.figures.label")} className="-mt-2 mb-5 grid grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-6">
        <div className="rounded-xl border border-line bg-surface px-4 py-3">
          <dt className="text-sm text-ink-2">{t("queue.card.resolvedWeek")}</dt>
          <dd className="mt-0.5 text-2xl font-bold tabular-nums tracking-tight text-ink">{extras ? figures.resolvedThisWeek : "—"}</dd>
        </div>
        <div className="rounded-xl border border-line bg-surface px-4 py-3">
          <dt className="text-sm text-ink-2">{t("queue.card.averageFix")} <span className="text-xs text-muted">({t("queue.card.averageFix.note", { days: AVERAGE_FIX_DAYS })})</span></dt>
          <dd className={cx("mt-0.5 font-bold tabular-nums tracking-tight text-ink", figures.averageFixMinutes === null ? "text-base" : "text-2xl")}>{extras ? fixTimeLabel(figures.averageFixMinutes, messages) : "—"}</dd>
        </div>
      </dl>

      {(loadError || list.error) && <div className="mb-5"><Alert tone="error">{loadError || list.error}</Alert></div>}

      <div className="xl:grid xl:grid-cols-[minmax(0,1fr)_23.5rem] xl:items-start xl:gap-5">
        <Card className="min-w-0 p-4 sm:p-5">
          {/* One row from 1024 px. Beside the panel (from 1280 px) the list is narrower: the search then has a row of its own, so the four lists stay readable. */}
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-[minmax(0,2fr)_repeat(4,minmax(0,1fr))] xl:grid-cols-4">
            <div className="sm:col-span-2 lg:col-span-1 xl:col-span-4">
              <label htmlFor="queue-search" className={filterLabel}>{t("queue.search")}</label>
              <input id="queue-search" type="search" value={search} onChange={(e) => setSearch(e.target.value)} maxLength={60} className={inputCls} />
            </div>
            <div>
              <label htmlFor="queue-dormitory" className={filterLabel}>{t("queue.dormitory")}</label>
              <select id="queue-dormitory" value={dormitory} onChange={(e) => setDormitory(e.target.value)} className={selectCls}>
                <option value="">{t("queue.dormitory.all")}</option>
                {dormitories.map((name) => <option key={name} value={name}>{name}</option>)}
              </select>
            </div>
            <div>
              <label htmlFor="queue-category" className={filterLabel}>{t("queue.category")}</label>
              <select id="queue-category" value={category} onChange={(e) => setCategory(e.target.value as Category | "")} className={selectCls}>
                <option value="">{t("queue.category.all")}</option>
                {CATEGORY_VALUES.map((value) => <option key={value} value={value}>{word("category", value)}</option>)}
              </select>
            </div>
            <div>
              <label htmlFor="queue-status" className={filterLabel}>{t("queue.status")}</label>
              <select id="queue-status" value={view} onChange={(e) => setView(e.target.value as AdminView)} className={selectCls}>
                {ADMIN_VIEWS.map((v) => <option key={v} value={v}>{t(VIEW_MESSAGE[v])}</option>)}
              </select>
            </div>
            <div>
              <label htmlFor="queue-sort" className={filterLabel}>{t("queue.sort")}</label>
              <select id="queue-sort" value={sort} onChange={(e) => setSort(e.target.value as ReportSort)} className={selectCls}>
                {[START_SORT, ...SORT_VALUES.filter((s) => s !== START_SORT)].map((s) => <option key={s} value={s}>{t(`queue.sort.${s}`)}</option>)}
              </select>
            </div>
          </div>

          <div className="mt-3 flex flex-wrap items-center justify-between gap-x-4 gap-y-1">
            <p className="text-sm text-ink-2" aria-live="polite">
              <span className="font-semibold text-ink">{t(VIEW_MESSAGE[view])}</span>
              {view === DEFAULT_VIEW && <> · {t("queue.closedHidden")}</>}
            </p>
            {filtersActive && (
              <button type="button" className={btn.ghost} onClick={() => { setSearch(""); setDormitory(""); setCategory(""); setView(DEFAULT_VIEW); setSort(START_SORT); }}>
                <Icon.X width={16} height={16} /> {t("queue.clear")}
              </button>
            )}
          </div>
          {narrowed && <p className="mt-1 text-xs text-muted">{t("queue.cards.all")}</p>}

          {/* "Export list": the file holds what the filters show now. The server writes each export to the security event log. */}
          <div className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-1">
            <button type="button" className={btn.secondary} disabled={exporting || reports.length === 0} onClick={exportList} aria-describedby="queue-export-note">
              {exporting ? <Spinner /> : <Icon.Upload width={16} height={16} aria-hidden />} {t("queue.export")}
            </button>
            <p id="queue-export-note" className="min-w-0 flex-1 basis-64 text-xs text-muted">{t("queue.export.note")}</p>
          </div>
          {exportNote && <p role="status" className="mt-2 text-sm font-medium text-ink">{exportNote}</p>}

          {/* While another filter or order is being fetched, the rows of the one before are shown paler and marked as busy. */}
          <div aria-busy={list.refreshing} className={cx("transition-opacity", list.refreshing && "opacity-50")}>
          {reports.length === 0 ? (
            <div className="px-4 py-12 text-center">
              <p className="font-medium text-ink">{t("empty.admin.reports.title")}</p>
              <p className="mt-1 text-sm text-muted">{t("empty.admin.reports.body")}</p>
            </div>
          ) : (
            <>
              {/* On a phone each report is a card. */}
              <ul className="mt-4 space-y-3 md:hidden">
                {reports.map((r) => {
                  const d = describe(r);
                  return (
                    <li key={r.id}>
                      <button
                        type="button"
                        onClick={() => setSelected(r)}
                        aria-label={t("queue.open", { title: r.title })}
                        className={cx(
                          "min-h-11 w-full rounded-xl border bg-surface p-4 text-left transition focus:outline-none focus-visible:ring-4 focus-visible:ring-ring",
                          d.marks.standsOut ? "border-ink" : "border-line",
                        )}
                      >
                        <span className={cx("flex min-w-0 items-start gap-1.5 text-ink", d.marks.standsOut ? "font-bold" : "font-semibold")}>
                          {d.marks.standsOut && <Icon.Alert width={15} height={15} strokeWidth={2.4} className="mt-0.5 shrink-0" aria-hidden />}
                          <span className="min-w-0 break-words">{r.title}</span>
                        </span>
                        <span className="mt-1 block text-sm text-ink-2">{d.place}</span>
                        {comesFirst(r) && (
                          <span className="mr-1.5 mt-1.5 inline-flex items-center gap-1 rounded-md border-2 border-ink px-1.5 py-0.5 text-xs font-bold text-ink"><Icon.Clock width={12} height={12} aria-hidden /> {t("ask.mark")}</span>
                        )}
                        {awaitsAnswerFrom(r, "office") && (
                          <span className="mt-1.5 inline-flex items-center gap-1 rounded-md border border-ink px-1.5 py-0.5 text-xs font-semibold text-ink"><Icon.Mail width={12} height={12} aria-hidden /> {t("queue.unanswered")}</span>
                        )}
                        <span className="mt-2 block text-sm text-ink">{word("category", r.category)} · {word("priority", r.priority)} · {word("status.staff", shownStatus(r))}</span>
                        <span className="mt-0.5 block text-xs text-muted">{d.chose}</span>
                        <span className="mt-2 flex flex-wrap items-center justify-between gap-2 text-sm">
                          <span className={r.assignedTo ? "text-ink" : "text-muted"}>{r.assignedTo || t("queue.nobody")}</span>
                          <span className="text-ink-2">{t("queue.col.due")}: {d.due?.overdue ? overdueMark : <span className="font-medium text-ink">{d.dueText}</span>}</span>
                        </span>
                      </button>
                    </li>
                  );
                })}
              </ul>

              {/* From medium width a table, with the columns of the owner's prototype. */}
              <div className="mt-4 hidden overflow-x-auto md:block">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="border-b border-line text-left text-xs font-semibold uppercase tracking-wide text-muted">
                      <th scope="col" className="px-2.5 py-3">{t("queue.col.report")}</th>
                      <th scope="col" className="px-2.5 py-3">{t("queue.col.category")}</th>
                      <th scope="col" className="px-2.5 py-3">{t("queue.col.urgency")}</th>
                      <th scope="col" className="px-2.5 py-3">{t("queue.col.status")}</th>
                      <th scope="col" className="px-2.5 py-3">{t("queue.col.assigned")}</th>
                      <th scope="col" className="px-2.5 py-3">{t("queue.col.due")}</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-line">
                    {reports.map((r) => {
                      const d = describe(r);
                      const shown = current?.id === r.id;
                      return (
                        <tr key={r.id} className={cx("align-top transition", shown ? "bg-surface-2" : "hover:bg-surface-2/50")}>
                          <td className="max-w-[18rem] px-2.5 py-2">
                            <button
                              type="button"
                              aria-pressed={shown}
                              onClick={() => setSelected(r)}
                              className={cx(
                                btn.open,
                                d.marks.standsOut ? "border-2 border-ink font-bold" : "font-semibold",
                              )}
                            >
                              {d.marks.standsOut && <Icon.Alert width={15} height={15} strokeWidth={2.4} className="shrink-0" aria-hidden />}
                              <span className="break-words">{r.title}</span>
                              {d.marks.standsOut && <span className="sr-only"> ({t("queue.attention")})</span>}
                            </button>
                            <p className="pb-1 text-xs text-ink-2">{d.place}</p>
                            {comesFirst(r) && (
                              <p className="mb-1 mr-1.5 inline-flex items-center gap-1 rounded-md border-2 border-ink px-1.5 py-0.5 text-xs font-bold text-ink"><Icon.Clock width={12} height={12} aria-hidden /> {t("ask.mark")}</p>
                            )}
                            {awaitsAnswerFrom(r, "office") && (
                              <p className="mb-1 inline-flex items-center gap-1 rounded-md border border-ink px-1.5 py-0.5 text-xs font-semibold text-ink"><Icon.Mail width={12} height={12} aria-hidden /> {t("queue.unanswered")}</p>
                            )}
                          </td>
                          <td className="px-2.5 py-3.5 text-ink">{word("category", r.category)}</td>
                          <td className="px-2.5 py-3.5">
                            <span className={cx("block text-ink", d.marks.emergency ? "font-bold" : "font-semibold")}>{word("priority", r.priority)}</span>
                            <span className="block text-xs text-ink-2">{d.chose}</span>
                          </td>
                          <td className="px-2.5 py-3.5 text-ink">{word("status.staff", shownStatus(r))}</td>
                          <td className={cx("px-2.5 py-3.5", r.assignedTo ? "text-ink" : "text-muted")}>{r.assignedTo || t("queue.nobody")}</td>
                          <td className="whitespace-nowrap px-2.5 py-3.5">
                            {d.due?.overdue ? <>{overdueMark}<span className="block text-xs text-ink-2">{d.dueText}</span></> : <span className="font-semibold text-ink">{d.dueText}</span>}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>

              <div className="mt-3 flex flex-wrap items-center justify-between gap-3 text-xs text-muted">
                <span>{t(reports.length === 1 ? "queue.count.one" : "queue.count.many", { count: reports.length })}</span>
                {list.nextCursor && <button type="button" className={btn.secondary} disabled={list.loadingMore} onClick={list.loadMore}>{t("queue.more")}</button>}
              </div>
            </>
          )}
          </div>
        </Card>

        {/* On a wide screen the chosen report stays beside the list. */}
        {wide && (
          <aside className="sticky top-20 max-h-[calc(100vh-6rem)] overflow-y-auto rounded-xl">
            <Card className="p-5">
              {current ? (
                <QueueReport key={current.id} report={current} technicians={technicians} jobs={extras?.jobs} onChanged={changed} titleId="queue-report-title" />
              ) : (
                <>
                  <p className="text-xs font-semibold uppercase tracking-wide text-muted">{t("queue.selected")}</p>
                  <p className="mt-2 text-sm text-ink-2">{t("queue.choose")}</p>
                </>
              )}
            </Card>
          </aside>
        )}
      </div>

      {/* On a narrower screen the chosen report opens over the page. */}
      {overPage && selected && (
        <div className="fixed inset-0 z-30 flex items-end justify-center bg-black/50 sm:items-center sm:p-4" role="presentation" onClick={() => setSelected(null)}>
          <section
            role="dialog"
            aria-modal="true"
            aria-labelledby="queue-report-title"
            className="max-h-[92vh] w-full max-w-xl overflow-y-auto rounded-t-2xl border border-line bg-surface p-5 shadow-pop sm:rounded-2xl sm:p-6"
            onClick={(e) => e.stopPropagation()}
          >
            <QueueReport key={selected.id} report={selected} technicians={technicians} jobs={extras?.jobs} onChanged={changed} onClose={() => setSelected(null)} titleId="queue-report-title" />
          </section>
        </div>
      )}
    </AppShell>
  );
}
