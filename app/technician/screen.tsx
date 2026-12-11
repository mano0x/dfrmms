"use client";
import { useEffect, useState } from "react";
import { PhotosRemovedNote } from "@/components/PhotosRemovedNote";
import { useRouter } from "next/navigation";
import { useAuth } from "@/lib/AuthContext";
import { useWords } from "@/lib/LanguageContext";
import { shownStatus } from "@/lib/closing";
import { JOB_VIEWS, jobCounts, jobIsOverdue, jobViewFilter, nextStep, type JobView } from "@/lib/jobs";
import { dateLocaleOf } from "@/lib/locale";
import type { MessageKey } from "@/lib/messages/en";
import { momentLabel, placeLine, valueWord } from "@/lib/queue-words";
import { isWaitingForParts } from "@/lib/parts";
import { awaitsAnswerFrom } from "@/lib/report-messages";
import { changeStatus, errorMessage, photoUrl, saveResolutionNote, type Report } from "@/lib/reports";
import { completionPhotoOpen } from "@/lib/completion-photo";
import { RepairPhoto, RepairPhotoView } from "@/components/RepairPhoto";
import { useReportList } from "@/lib/useReportList";
import { slotsLabel } from "@/lib/visit-slots";
import { planObstacle, visitState } from "@/lib/visit-time";
import { ReportMessages } from "@/components/ReportMessages";
import { CallStudent } from "@/components/CallStudent";
import { JobParts } from "@/components/JobParts";
import { Timeline } from "@/components/Timeline";
import { VisitPlan } from "@/components/VisitPlan";
import { VisitStart } from "@/components/VisitStart";
import { Alert, AppShell, Card, Icon, LoadingScreen, PageHeader, Spinner, btn, cx, inputCls, selectCls } from "@/components/ui";

/** A change that waits for the technician's "yes": what it is, in words, and what it does. */
type Pending = { text: string; note: string; apply: () => Promise<Report> };

/** The shortest resolution note the server takes (lib/maintenance.ts). */
const NOTE_MIN = 3;
const NOTE_MAX = 1000;

/**
 * The technician's page "My jobs" (Phase 5 of the upgrade, Step B;
 * docs/technician-jobs.md), made for a phone. It shows only the reports
 * assigned to this technician: the server reads who is signed in and sends
 * no other report (lib/access.ts, lib/server/reports.ts).
 *
 * On top the counts, then one card for each job. An opened job shows the
 * place, the urgency, the description, the photo, whether the technician
 * may enter when the student is out, the student's best time and the
 * planned visit. Work starts with the student's 6-digit code, as before
 * (owner's decision D52): there is no plain "start" button for a room.
 *
 * "Mark as done", "Take back", the visit time and a message first ask
 * "yes". The server checks the person and the rule again for every change.
 *
 * Second part of Step B (docs/technician-parts.md): "Need parts" and "Parts
 * arrived" (components/JobParts.tsx), and "Call student" when the student
 * asked to be called (components/CallStudent.tsx).
 */
export default function TechnicianJobs() {
  const { user, role, loading, signOut } = useAuth();
  const router = useRouter();
  const { t, locale, messages } = useWords();
  const dates = dateLocaleOf(locale);
  const [view, setView] = useState<JobView>("active");
  const [selected, setSelected] = useState<Report | null>(null);
  const [pending, setPending] = useState<Pending | null>(null);
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [actionError, setActionError] = useState("");
  const [historyVersion, setHistoryVersion] = useState(0);

  useEffect(() => {
    if (!loading && (!user || role !== "technician")) router.push("/");
  }, [user, role, loading, router]);

  // The server limits the list to this technician's own jobs and applies the view there.
  const list = useReportList(!!user && role === "technician", jobViewFilter(view));

  const open = (job: Report | null) => {
    setSelected(job);
    setPending(null);
    setNote("");
    setActionError("");
  };

  // Close the job with Escape
  useEffect(() => {
    if (!selected) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && open(null);
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [selected]);

  if (loading || !user || role !== "technician") return <LoadingScreen label={t("shell.checkingSession")} />;

  const word = (group: Parameters<typeof valueWord>[1], value: string | null | undefined) => valueWord(messages, group, value);

  // Run one change; show a message if it fails. The list and the counts are read again afterwards.
  const run = async (action: () => Promise<Report>): Promise<boolean> => {
    setBusy(true);
    setActionError("");
    try {
      const updated = await action();
      setSelected(updated);
      setHistoryVersion((v) => v + 1);
      list.reload();
      return true;
    } catch (err) {
      setActionError(errorMessage(err));
      return false;
    } finally {
      setBusy(false);
      setPending(null);
    }
  };

  const counts = jobCounts(list.summary.mine);
  const attention = counts.waiting + counts.inProgress;
  const tiles: { key: MessageKey; value: number; strong?: boolean }[] = [
    { key: "jobs.count.waiting", value: counts.waiting },
    { key: "jobs.count.inProgress", value: counts.inProgress },
    { key: "jobs.count.resolved", value: counts.resolved },
    { key: "jobs.count.overdue", value: counts.overdue, strong: counts.overdue > 0 },
  ];
  const now = new Date();
  const chip = "inline-flex items-center gap-1 rounded-md border border-ink px-1.5 py-0.5 text-xs font-semibold text-ink";
  const fact = "flex flex-wrap justify-between gap-x-3 gap-y-0.5 py-1.5 text-sm";
  const heading = "text-xs font-semibold uppercase tracking-wide text-muted";
  const step = selected ? nextStep(selected) : null;

  return (
    <AppShell role="technician" name={user.name || user.email} detail={user.specialization || undefined} onSignOut={() => signOut().then(() => router.push("/"))}>
      <PageHeader
        title={t("jobs.title")}
        subtitle={attention === 0 ? t("jobs.lead.none") : t(attention === 1 ? "jobs.lead.one" : "jobs.lead.many", { count: attention })}
      />

      {/* The counts, over all of this technician's jobs, whatever view is chosen. The server counts them. */}
      <dl aria-label={t("jobs.count.label")} className="mb-2 grid grid-cols-2 gap-2 sm:grid-cols-4">
        {tiles.map((tile) => (
          <div key={tile.key} className={cx("rounded-xl bg-surface px-3 py-2.5", tile.strong ? "border-2 border-ink" : "border border-line")}>
            <dt className="text-xs text-ink-2">{t(tile.key)}</dt>
            <dd className="mt-0.5 text-2xl font-bold tabular-nums text-ink">{tile.value}</dd>
          </div>
        ))}
      </dl>
      <p className="mb-5 text-xs text-ink-2">{t("jobs.count.total")}: <span className="font-semibold tabular-nums text-ink">{counts.total}</span>. {t("jobs.only")}</p>

      <div className="mb-4 max-w-xs">
        <label htmlFor="jobs-view" className="mb-1.5 block text-sm font-medium text-ink">{t("jobs.view")}</label>
        <select id="jobs-view" value={view} onChange={(e) => setView(e.target.value as JobView)} className={selectCls}>
          {JOB_VIEWS.map((value) => <option key={value} value={value}>{t(`jobs.view.${value}` as MessageKey)}</option>)}
        </select>
      </div>

      {list.error && <div className="mb-4"><Alert tone="error">{list.error}</Alert></div>}

      {list.loading ? (
        <p className="flex items-center gap-2 text-sm text-ink-2"><Spinner /> {t("jobs.loading")}</p>
      ) : list.reports.length === 0 ? (
        <Card className="px-6 py-12 text-center">
          <p className="font-semibold text-ink">{t(`jobs.empty.${view}.title` as MessageKey)}</p>
          <p className="mt-1 text-sm text-ink-2">{t(`jobs.empty.${view}.body` as MessageKey)}</p>
        </Card>
      ) : (
        <div aria-busy={list.refreshing} className={cx("transition-opacity", list.refreshing && "opacity-50")}>
          <ul className="space-y-3">
            {list.reports.map((r) => {
              const visit = visitState(r, now);
              return (
                <li key={r.id}>
                  <button
                    type="button"
                    onClick={() => open(r)}
                    aria-label={t("jobs.card.open", { title: r.title })}
                    className={cx(
                      "min-h-11 w-full rounded-xl border bg-surface p-4 text-left transition hover:border-line-strong focus:outline-none focus-visible:ring-4 focus-visible:ring-ring",
                      nextStep(r) === "visit" || nextStep(r) === "done" ? "border-2 border-ink" : "border-line",
                    )}
                  >
                    <span className="block break-words font-semibold text-ink">{r.title}</span>
                    <span className="mt-1 block text-sm text-ink-2">{placeLine(messages, r)}</span>
                    <span className="mt-2 block text-sm text-ink">{word("category", r.category)} · {word("priority", r.priority)} · {word("status.staff", shownStatus(r))}</span>
                    <span className="mt-2 flex flex-wrap gap-1.5">
                      {jobIsOverdue(r, now) && <span className="inline-flex items-center gap-1 rounded-md bg-ink px-1.5 py-0.5 text-xs font-semibold text-on-brand"><Icon.Alert width={12} height={12} aria-hidden /> {t("queue.overdue")}</span>}
                      {visit === "planned" && <span className={chip}><Icon.Clock width={12} height={12} aria-hidden /> {t("queue.visit")}: {momentLabel(r.visitAt, dates)}</span>}
                      {visit === "passed" && <span className={chip}><Icon.Clock width={12} height={12} aria-hidden /> {t("jobs.card.passed", { date: momentLabel(r.visitAt, dates) })}</span>}
                      {r.entryAllowed && nextStep(r) === "visit" && <span className={chip}>{t("jobs.card.mayEnter")}</span>}
                      {awaitsAnswerFrom(r, "office") && <span className={chip}><Icon.Mail width={12} height={12} aria-hidden /> {t("queue.unanswered")}</span>}
                    </span>
                  </button>
                </li>
              );
            })}
          </ul>
          {list.nextCursor && (
            <div className="mt-4 text-center">
              <button type="button" className={btn.secondary} disabled={list.loadingMore} onClick={list.loadMore}>{t("queue.more")}</button>
            </div>
          )}
        </div>
      )}

      {/* One job */}
      {selected && (
        <div className="fixed inset-0 z-30 flex items-end justify-center bg-black/50 backdrop-blur-sm sm:items-center sm:p-4" role="presentation" onClick={() => open(null)}>
          <section
            role="dialog"
            aria-modal="true"
            aria-labelledby="job-title"
            className="ui-fade-up max-h-[92vh] w-full max-w-2xl overflow-y-auto rounded-t-2xl border border-line bg-surface shadow-pop sm:rounded-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="sticky top-0 z-10 flex items-start justify-between gap-4 border-b border-line bg-surface px-5 py-4 sm:px-6">
              <div className="min-w-0">
                <p className={heading}>{t("job.selected")}</p>
                <h2 id="job-title" className="mt-1 break-words text-lg font-bold text-ink">{selected.title}</h2>
              </div>
              <button type="button" onClick={() => open(null)} className={btn.ghost} aria-label={t("job.close")}><Icon.X /></button>
            </div>

            <div className="px-5 py-5 sm:px-6">
              <PhotosRemovedNote at={selected.photosRemovedAt} />
              {selected.photoFileId && (
                <a href={photoUrl(selected.photoFileId)} target="_blank" rel="noreferrer" className="mb-4 block rounded-lg focus:outline-none focus-visible:ring-4 focus-visible:ring-ring">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={photoUrl(selected.photoFileId)} alt={t("queue.photo.alt", { title: selected.title })} className="max-h-56 w-full rounded-lg border border-line bg-surface-2 object-contain" />
                </a>
              )}

              <dl className="divide-y divide-line border-y border-line">
                <div className={fact}><dt className="text-ink-2">{t("warden.report.place")}</dt><dd className="text-right font-medium text-ink">{placeLine(messages, selected)}</dd></div>
                <div className={fact}><dt className="text-ink-2">{t("job.student")}</dt><dd className="break-words text-right font-medium text-ink">{selected.studentName || "—"}</dd></div>
                <div className={fact}><dt className="text-ink-2">{t("queue.col.category")}</dt><dd className="font-medium text-ink">{word("category", selected.category)}</dd></div>
                <div className={fact}><dt className="text-ink-2">{t("queue.col.urgency")}</dt><dd className="text-right font-medium text-ink">{t("job.urgency.value", { priority: word("priority", selected.priority), choice: word("classification", selected.urgency) })}</dd></div>
                <div className={fact}><dt className="text-ink-2">{t("queue.col.status")}</dt><dd className="font-medium text-ink">{word("status.staff", shownStatus(selected))}</dd></div>
                <div className={fact}><dt className="text-ink-2">{t("queue.mayEnter")}</dt><dd className="font-medium text-ink">{selected.entryAllowed ? t("queue.yes") : t("queue.no")}</dd></div>
                <div className={fact}><dt className="text-ink-2">{t("job.bestTime")}</dt><dd className="break-words text-right font-medium text-ink">{selected.bestVisitTime || t("job.bestTime.none")}</dd></div>
                {selected.visitSlots.length > 0 && <div className={fact}><dt className="text-ink-2">{t("slots.row")}</dt><dd className="break-words text-right font-medium text-ink">{slotsLabel(selected.visitSlots, messages)}</dd></div>}
                <div className={fact}><dt className="text-ink-2">{t("queue.submitted")}</dt><dd className="font-medium text-ink">{momentLabel(selected.createdAt, dates)}</dd></div>
              </dl>

              <div className="mt-4">
                <p className={heading}>{t("queue.description")}</p>
                <p className="mt-1.5 whitespace-pre-wrap break-words text-sm leading-6 text-ink">{selected.description}</p>
              </div>

              {actionError && <div className="mt-4"><Alert tone="error">{actionError}</Alert></div>}

              {/* "Call student": only when the student asked to be called. The number is asked for, and each look is logged. */}
              {selected.canCall && (
                <div className="mt-5 rounded-xl border border-line p-4">
                  <CallStudent key={selected.id} report={selected} />
                </div>
              )}

              {/* Waiting for parts: what is missing, and "Parts arrived". */}
              {isWaitingForParts(selected) && (
                <div className="mt-5 rounded-xl border-2 border-ink p-4">
                  <JobParts key={selected.id} report={selected} busy={busy} run={run} />
                </div>
              )}

              {/* The planned visit: the technician sets and moves the time of their own job. */}
              {planObstacle(selected) === null && (
                <div className="mt-5 rounded-xl border border-line p-4">
                  <VisitPlan key={selected.id} report={selected} busy={busy} run={run} idPrefix="job" />
                </div>
              )}

              {/* Starting the work: the student's code at the door, or a way the report allows. */}
              {step === "visit" && (
                <div className="mt-5 rounded-xl border-2 border-ink p-4">
                  <VisitStart key={selected.id} report={selected} busy={busy} run={run} />
                </div>
              )}

              {/* Finishing: what was done, then "Mark as done". A job marked as done can be taken back for a new visit. */}
              <section aria-labelledby="job-finish-title" className={cx("mt-5 rounded-xl p-4", step === "done" ? "border-2 border-ink" : "border border-line")}>
                <h3 id="job-finish-title" className="text-sm font-semibold text-ink">{t("job.done.title")}</h3>

                {selected.resolutionNote && (
                  <div className="mt-3">
                    <p className={heading}>{t("queue.resolution")}</p>
                    <p className="mt-1.5 whitespace-pre-wrap break-words rounded-lg border border-line-strong bg-surface-2 px-3 py-2 text-sm text-ink">{selected.resolutionNote}</p>
                  </div>
                )}

                {selected.status === "closed" ? (
                  <>
                    <p className="mt-2 text-sm text-ink-2">{t("job.closed")}</p>
                    <RepairPhotoView report={selected} className="mt-3" />
                  </>
                ) : (
                  <>
                    <form
                      className="mt-3"
                      onSubmit={async (e) => {
                        e.preventDefault();
                        const id = selected.id, text = note;
                        if (await run(() => saveResolutionNote(id, text))) setNote("");
                      }}
                    >
                      <label htmlFor="job-note" className="mb-1.5 block text-sm font-medium text-ink">{t("job.done.note")}</label>
                      <textarea id="job-note" value={note} onChange={(e) => setNote(e.target.value)} rows={2} maxLength={NOTE_MAX} placeholder={t("job.done.note.placeholder")} className={cx(inputCls, "resize-y")} aria-describedby="job-note-hint" />
                      <p id="job-note-hint" className="mt-1 text-xs text-ink-2">{t("job.done.note.hint")}</p>
                      <button type="submit" className={cx(btn.secondary, "mt-2")} disabled={busy || note.trim().length < NOTE_MIN}>{t("job.done.note.save")}</button>
                    </form>

                    {/* The photo of the finished repair: not required, and only while the work is in progress or marked as done (lib/completion-photo.ts). */}
                    {(completionPhotoOpen(selected.status) || selected.completionPhotoId) && (
                      <div className="mt-4 border-t border-line pt-4">
                        <RepairPhoto key={selected.id} report={selected} busy={busy} run={run} />
                      </div>
                    )}

                    {step === "visit" && <p className="mt-3 text-sm text-ink-2">{t("job.first")}</p>}
                    {step === "done" && (
                      <button
                        type="button"
                        className={cx(btn.primary, "mt-4 w-full")}
                        disabled={busy}
                        onClick={() => {
                          const id = selected.id;
                          setPending({ text: t("job.done.confirm"), note: t("job.done.confirm.note"), apply: () => changeStatus(id, "resolved") });
                        }}
                      >
                        <Icon.Check width={16} height={16} aria-hidden /> {t("job.done.mark")}
                      </button>
                    )}
                    {step === "take-back" && (
                      <>
                        <p className="mt-3 text-sm text-ink-2">{t("job.waiting")}</p>
                        <button
                          type="button"
                          className={cx(btn.secondary, "mt-3 w-full")}
                          disabled={busy}
                          onClick={() => {
                            const id = selected.id;
                            setPending({ text: t("job.back.confirm"), note: t("job.back.confirm.note"), apply: () => changeStatus(id, "assigned") });
                          }}
                        >
                          {t("job.back.mark")}
                        </button>
                      </>
                    )}

                    {/* While the work is in progress: a part is missing. The job then waits for the next visit. */}
                    {step === "done" && (
                      <div className="mt-5 border-t border-line pt-4">
                        <JobParts key={selected.id} report={selected} busy={busy} run={run} />
                      </div>
                    )}

                    {/* The change waits for "yes". Nothing is sent before it. */}
                    {pending && (
                      <div role="alertdialog" aria-labelledby="job-confirm" className="mt-3 rounded-lg border-2 border-ink p-3">
                        <p id="job-confirm" className="text-sm font-semibold text-ink">{pending.text}</p>
                        <p className="mt-1 text-xs text-ink-2">{pending.note}</p>
                        <div className="mt-3 flex flex-wrap gap-2">
                          <button type="button" autoFocus className={btn.primary} disabled={busy} onClick={() => run(pending.apply)}>{busy ? <Spinner /> : t("queue.confirm.yes")}</button>
                          <button type="button" className={btn.ghost} disabled={busy} onClick={() => setPending(null)}>{t("queue.confirm.cancel")}</button>
                        </div>
                      </div>
                    )}
                  </>
                )}
              </section>

              {/* Messages with the student about this job. Sending asks "yes" first. */}
              <div className="mt-5 rounded-xl border border-line p-4">
                <ReportMessages
                  key={selected.id}
                  reportId={selected.id}
                  reader="office"
                  closed={selected.status === "closed"}
                  confirm
                  idPrefix="job"
                  onSent={(at) => {
                    setSelected({ ...selected, lastMessageAt: at, lastMessageFrom: "office" });
                    list.reload();
                  }}
                />
              </div>

              <div className="mt-6">
                <p className={cx(heading, "mb-3")}>{t("queue.history")}</p>
                <Timeline reportId={selected.id} refreshKey={historyVersion} reader="technician" />
              </div>
            </div>
          </section>
        </div>
      )}
    </AppShell>
  );
}
