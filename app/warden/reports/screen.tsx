"use client";
import { useEffect, useState } from "react";
import { PhotosRemovedNote } from "@/components/PhotosRemovedNote";
import { useRouter } from "next/navigation";
import { useAuth } from "@/lib/AuthContext";
import { useWords } from "@/lib/LanguageContext";
import { CLOSE_REASON_MAX, CLOSE_REASON_MIN, shownStatus } from "@/lib/closing";
import { dateLocaleOf } from "@/lib/locale";
import type { MessageKey } from "@/lib/messages/en";
import { momentLabel, placeLine, valueWord } from "@/lib/queue-words";
import { awaitsAnswerFrom } from "@/lib/report-messages";
import { comesFirst } from "@/lib/ask-again";
import { errorMessage, markChecked, markNotAFault, photoUrl, type Report } from "@/lib/reports";
import { WARDEN_VIEWS, awaitsCheck, isChecked, isNewReport, wardenViewFilter, type WardenView } from "@/lib/review";
import { useReportList } from "@/lib/useReportList";
import { ReportMessages } from "@/components/ReportMessages";
import { Timeline } from "@/components/Timeline";
import { RepairPhotoView } from "@/components/RepairPhoto";
import { Alert, AppShell, Card, Icon, LoadingScreen, PageHeader, Spinner, btn, cx, inputCls, selectCls } from "@/components/ui";

/** A change that waits for the warden's "yes": what it is, in words, and what it does. */
type Pending = { text: string; note: string; apply: () => Promise<Report> };

/**
 * The warden's fault reports (Phase 5 of the upgrade, Step A;
 * docs/warden-reports.md). The reports of the ONE dormitory the warden
 * runs: the server reads which dormitory that is from the warden's own
 * record and sends no report of another one.
 *
 * For a new report the warden says "Checked: a real fault" or "Not a
 * fault" with a reason. The warden assigns nobody (owner's decision D72).
 * Nothing changes with one click: each button first asks. The server
 * checks the role, the dormitory and the rule again (lib/review.ts).
 */
export default function WardenReports() {
  const { user, role, loading, signOut } = useAuth();
  const router = useRouter();
  const { t, locale, messages } = useWords();
  const dates = dateLocaleOf(locale);
  const [view, setView] = useState<WardenView>("to-check");
  const [selected, setSelected] = useState<Report | null>(null);
  const [pending, setPending] = useState<Pending | null>(null);
  const [rejecting, setRejecting] = useState(false);
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);
  const [actionError, setActionError] = useState("");
  const [historyVersion, setHistoryVersion] = useState(0);

  useEffect(() => {
    if (!loading && (!user || role !== "warden")) router.push("/");
  }, [user, role, loading, router]);

  // The server limits the list to the warden's own dormitory and applies the view there.
  const list = useReportList(!!user && role === "warden", wardenViewFilter(view));

  const open = (report: Report | null) => {
    setSelected(report);
    setPending(null);
    setRejecting(false);
    setReason("");
    setActionError("");
  };

  // Close the report with Escape
  useEffect(() => {
    if (!selected) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && open(null);
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [selected]);

  if (loading || !user || role !== "warden") return <LoadingScreen label={t("shell.checkingSession")} />;

  const word = (group: Parameters<typeof valueWord>[1], value: string | null | undefined) => valueWord(messages, group, value);

  // Run one change; show a message if it fails. The list is read again afterwards, because the report may leave the view.
  const run = async (action: () => Promise<Report>) => {
    setBusy(true);
    setActionError("");
    try {
      const updated = await action();
      setSelected(updated);
      setRejecting(false);
      setReason("");
      setHistoryVersion((v) => v + 1);
      list.reload();
    } catch (err) {
      setActionError(errorMessage(err, t("warden.check.failed")));
    } finally {
      setBusy(false);
      setPending(null);
    }
  };

  const fact = "flex flex-wrap justify-between gap-x-3 gap-y-0.5 py-1.5 text-sm";
  const emptyKey = view === "to-check" ? "warden.reports.empty.to-check" : "warden.reports.empty";

  return (
    <AppShell role="warden" name={user.name || user.email} detail={user.wardenDormitory ?? undefined} onSignOut={() => signOut().then(() => router.push("/"))}>
      <PageHeader title={t("warden.reports.title")} subtitle={user.wardenDormitory ? t("warden.reports.intro", { dormitory: user.wardenDormitory }) : undefined} />

      {!user.wardenDormitory ? (
        <Alert tone="error">{t("warden.noDormitory")}</Alert>
      ) : (
        <>
          <div className="mb-4 max-w-xs">
            <label htmlFor="warden-view" className="mb-1.5 block text-sm font-medium text-ink">{t("warden.reports.view")}</label>
            <select id="warden-view" value={view} onChange={(e) => setView(e.target.value as WardenView)} className={selectCls}>
              {WARDEN_VIEWS.map((value) => <option key={value} value={value}>{t(`warden.reports.view.${value}` as MessageKey)}</option>)}
            </select>
          </div>

          {list.error && <div className="mb-4"><Alert tone="error">{list.error}</Alert></div>}

          {list.loading ? (
            <p className="flex items-center gap-2 text-sm text-ink-2"><Spinner /> {t("warden.reports.loading")}</p>
          ) : list.reports.length === 0 ? (
            <Card className="px-6 py-12 text-center">
              <p className="font-semibold text-ink">{t(`${emptyKey}.title` as MessageKey)}</p>
              <p className="mt-1 text-sm text-ink-2">{t(`${emptyKey}.body` as MessageKey)}</p>
            </Card>
          ) : (
            <div aria-busy={list.refreshing} className={cx("transition-opacity", list.refreshing && "opacity-50")}>
              <p className="mb-2 text-xs text-ink-2">{t(list.reports.length === 1 ? "warden.reports.count.one" : "warden.reports.count.many", { count: list.reports.length })}</p>
              <ul className="space-y-3">
                {list.reports.map((r) => (
                  <li key={r.id}>
                    <button
                      type="button"
                      onClick={() => open(r)}
                      aria-label={t("queue.open", { title: r.title })}
                      className={cx(
                        "min-h-11 w-full rounded-xl border bg-surface p-4 text-left transition hover:border-line-strong focus:outline-none focus-visible:ring-4 focus-visible:ring-ring",
                        awaitsCheck(r) ? "border-2 border-ink" : "border-line",
                      )}
                    >
                      <span className="block break-words font-semibold text-ink">{r.title}</span>
                      <span className="mt-1 block text-sm text-ink-2">{placeLine(messages, r)}</span>
                      <span className="mt-2 block text-sm text-ink">{word("category", r.category)} · {word("status.staff", shownStatus(r))}</span>
                      <span className="mt-0.5 block text-xs text-ink-2">{t("queue.studentChose", { choice: word("classification", r.urgency) })} · {momentLabel(r.createdAt, dates)}</span>
                      {comesFirst(r) && (
                        <span className="mr-1.5 mt-1.5 inline-flex items-center gap-1 rounded-md border-2 border-ink px-1.5 py-0.5 text-xs font-bold text-ink"><Icon.Clock width={12} height={12} aria-hidden /> {t("ask.mark")}</span>
                      )}
                      {awaitsAnswerFrom(r, "office") && (
                        <span className="mt-1.5 inline-flex items-center gap-1 rounded-md border border-ink px-1.5 py-0.5 text-xs font-semibold text-ink"><Icon.Mail width={12} height={12} aria-hidden /> {t("queue.unanswered")}</span>
                      )}
                    </button>
                  </li>
                ))}
              </ul>
              {list.nextCursor && (
                <div className="mt-4 text-center">
                  <button type="button" className={btn.secondary} disabled={list.loadingMore} onClick={list.loadMore}>{t("queue.more")}</button>
                </div>
              )}
            </div>
          )}
        </>
      )}

      {/* One report */}
      {selected && (
        <div className="fixed inset-0 z-30 flex items-end justify-center bg-black/50 backdrop-blur-sm sm:items-center sm:p-4" role="presentation" onClick={() => open(null)}>
          <section
            role="dialog"
            aria-modal="true"
            aria-labelledby="warden-report-title"
            className="ui-fade-up max-h-[92vh] w-full max-w-2xl overflow-y-auto rounded-t-2xl border border-line bg-surface shadow-pop sm:rounded-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="sticky top-0 z-10 flex items-start justify-between gap-4 border-b border-line bg-surface px-5 py-4 sm:px-6">
              <div className="min-w-0">
                <p className="text-xs font-semibold uppercase tracking-wide text-muted">{t("queue.selected")}</p>
                <h2 id="warden-report-title" className="mt-1 break-words text-lg font-bold text-ink">{selected.title}</h2>
              </div>
              <button type="button" onClick={() => open(null)} className={btn.ghost} aria-label={t("queue.close")}><Icon.X /></button>
            </div>

            <div className="px-5 py-5 sm:px-6">
              <PhotosRemovedNote at={selected.photosRemovedAt} />
              {selected.photoFileId && (
                <a href={photoUrl(selected.photoFileId)} target="_blank" rel="noreferrer" className="mb-4 block rounded-lg focus:outline-none focus-visible:ring-4 focus-visible:ring-ring">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={photoUrl(selected.photoFileId)} alt={t("queue.photo.alt", { title: selected.title })} className="max-h-56 w-full rounded-lg border border-line bg-surface-2 object-contain" />
                </a>
              )}
              {/* The technician's photo of the finished repair, when there is one (lib/completion-photo.ts). */}
              <RepairPhotoView report={selected} className="mb-4" />

              <dl className="divide-y divide-line border-y border-line">
                <div className={fact}><dt className="text-ink-2">{t("warden.report.place")}</dt><dd className="text-right font-medium text-ink">{placeLine(messages, selected)}</dd></div>
                <div className={fact}><dt className="text-ink-2">{t("queue.reportedBy")}</dt><dd className="break-words text-right font-medium text-ink">{selected.studentName || "—"}</dd></div>
                <div className={fact}><dt className="text-ink-2">{t("queue.col.category")}</dt><dd className="font-medium text-ink">{word("category", selected.category)}</dd></div>
                <div className={fact}><dt className="text-ink-2">{t("warden.report.urgency")}</dt><dd className="font-medium text-ink">{word("classification", selected.urgency)}</dd></div>
                <div className={fact}><dt className="text-ink-2">{t("warden.report.status")}</dt><dd className="font-medium text-ink">{word("status.staff", shownStatus(selected))}</dd></div>
                <div className={fact}><dt className="text-ink-2">{t("queue.mayEnter")}</dt><dd className="font-medium text-ink">{selected.entryAllowed ? t("queue.yes") : t("queue.no")}</dd></div>
                <div className={fact}><dt className="text-ink-2">{t("queue.submitted")}</dt><dd className="font-medium text-ink">{momentLabel(selected.createdAt, dates)}</dd></div>
              </dl>

              <div className="mt-4">
                <p className="text-xs font-semibold uppercase tracking-wide text-muted">{t("queue.description")}</p>
                <p className="mt-1.5 whitespace-pre-wrap break-words text-sm leading-6 text-ink">{selected.description}</p>
              </div>

              {/* The warden's check. Only a new report can be checked or rejected by a warden; the server decides again. */}
              <section aria-labelledby="warden-check-title" className="mt-5 rounded-xl border-2 border-ink p-4">
                <h3 id="warden-check-title" className="text-sm font-semibold text-ink">{t("warden.check.title")}</h3>
                {actionError && <div className="mt-3"><Alert tone="error">{actionError}</Alert></div>}

                {!isNewReport(selected.status) ? (
                  <p className="mt-1 text-sm text-ink-2">{t("warden.check.notNew")}</p>
                ) : (
                  <>
                    <p className="mt-1 text-sm text-ink-2">{isChecked(selected) ? t("warden.check.done", { date: momentLabel(selected.reviewedAt, dates) }) : t("warden.check.intro")}</p>
                    <div className="mt-3 flex flex-wrap gap-2">
                      {awaitsCheck(selected) && (
                        <button
                          type="button"
                          className={btn.primary}
                          disabled={busy}
                          onClick={() => {
                            const id = selected.id;
                            setRejecting(false);
                            setPending({ text: t("warden.check.confirm.real"), note: t("warden.check.confirm.real.note"), apply: () => markChecked(id) });
                          }}
                        >
                          <Icon.Check width={16} height={16} aria-hidden /> {t("warden.check.real")}
                        </button>
                      )}
                      <button
                        type="button"
                        className={btn.secondary}
                        disabled={busy}
                        aria-expanded={rejecting}
                        onClick={() => {
                          setPending(null);
                          setRejecting((on) => !on);
                        }}
                      >
                        {t("warden.check.notFault")}
                      </button>
                    </div>

                    {rejecting && (
                      <div className="mt-3">
                        <label htmlFor="warden-reject-reason" className="mb-1.5 block text-sm font-medium text-ink">{t("warden.check.reason")}</label>
                        <textarea id="warden-reject-reason" value={reason} onChange={(e) => setReason(e.target.value)} rows={2} maxLength={CLOSE_REASON_MAX} className={cx(inputCls, "resize-y")} aria-describedby="warden-reject-hint" />
                        <p id="warden-reject-hint" className="mt-1 text-xs text-ink-2">{t("warden.check.reason.hint", { min: CLOSE_REASON_MIN })}</p>
                        <button
                          type="button"
                          className={cx(btn.secondary, "mt-3 w-full")}
                          disabled={busy || reason.trim().length < CLOSE_REASON_MIN}
                          onClick={() => {
                            const id = selected.id, why = reason;
                            setPending({ text: t("warden.check.confirm.notFault"), note: t("warden.check.confirm.notFault.note"), apply: () => markNotAFault(id, why) });
                          }}
                        >
                          {t("warden.check.reject")}
                        </button>
                      </div>
                    )}

                    {/* The change waits for "yes". Nothing is sent before it. */}
                    {pending && (
                      <div role="alertdialog" aria-labelledby="warden-check-confirm" className="mt-3 rounded-lg border-2 border-ink p-3">
                        <p id="warden-check-confirm" className="text-sm font-semibold text-ink">{pending.text}</p>
                        <p className="mt-1 text-xs text-ink-2">{pending.note}</p>
                        <div className="mt-3 flex flex-wrap gap-2">
                          <button type="button" autoFocus className={btn.primary} disabled={busy} onClick={() => run(pending.apply)}>{busy ? <Spinner /> : t("warden.check.yes")}</button>
                          <button type="button" className={btn.ghost} disabled={busy} onClick={() => setPending(null)}>{t("queue.confirm.cancel")}</button>
                        </div>
                      </div>
                    )}
                  </>
                )}
              </section>

              {/* Messages with the student about this report. Sending asks "yes" first. */}
              <div className="mt-5 rounded-xl border border-line p-4">
                <ReportMessages
                  key={selected.id}
                  reportId={selected.id}
                  reader="office"
                  closed={selected.status === "closed"}
                  confirm
                  idPrefix="warden-report"
                  onSent={(at) => {
                    setSelected({ ...selected, lastMessageAt: at, lastMessageFrom: "office" });
                    list.reload();
                  }}
                />
              </div>

              <div className="mt-6">
                <p className="mb-3 text-xs font-semibold uppercase tracking-wide text-muted">{t("queue.history")}</p>
                <Timeline reportId={selected.id} refreshKey={historyVersion} reader="warden" />
              </div>
            </div>
          </section>
        </div>
      )}
    </AppShell>
  );
}
