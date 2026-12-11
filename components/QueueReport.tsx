"use client";
import { useEffect, useState } from "react";
import { PhotosRemovedNote } from "@/components/PhotosRemovedNote";
import Link from "next/link";
import { dueOf, waitingMessage } from "@/lib/admin-today";
import { useWords } from "@/lib/LanguageContext";
import { dateLocaleOf } from "@/lib/locale";
import { PRIORITY_VALUES, allowedNextStatuses, priorityForClassification, type Priority, type Status } from "@/lib/maintenance";
import { momentLabel, placeLine, valueWord } from "@/lib/queue-words";
import { comesFirst } from "@/lib/ask-again";
import { assignTechnician, changeStatus, closeReport, errorMessage, fetchJoinedCount, overridePriority, photoUrl, planVisit, rejectReport, removeVisitPlan, type Report } from "@/lib/reports";
import { CLOSE_REASON_MAX, CLOSE_REASON_MIN, canBeRejected, closingKey, shownStatus, type CloseKind } from "@/lib/closing";
import { isSharedArea } from "@/lib/fault-location";
import { offeredTechnicians } from "@/lib/staff";
import { VISIT_MAX_DAYS, clockParts, clockToUtc, planObstacle, timeFault, visitState } from "@/lib/visit-time";
import type { MessageKey } from "@/lib/messages/en";
import { EntryAuthorise } from "@/components/EntryAuthorise";
import { MergeDuplicate } from "@/components/MergeDuplicate";
import { RepairPhotoView } from "@/components/RepairPhoto";
import { PlaceHistory } from "@/components/PlaceHistory";
import { ReportMessages } from "@/components/ReportMessages";
import { Timeline } from "@/components/Timeline";
import { Alert, Icon, Spinner, btn, cx, inputCls, selectCls } from "@/components/ui";

/** A technician of "Assign to". `onLeave` is true when the office marked them as on leave: they get no new work (lib/staff.ts). */
/** A technician for "Assign to". The trades (lib/staff.ts) and "closed" came with Group E of the order of 2026-12-07. */
export type QueueTechnician = { id: string; name: string; onLeave?: boolean; trades?: string[]; closed?: boolean };

/** A change that waits for the administrator's "yes": what it is, in words, and what it does. */
type Pending = { where: "status" | "technician" | "urgency" | "visit"; text: string; apply: () => Promise<Report> };

const labelCls = "mb-1.5 block text-sm font-medium text-ink";
const blockCls = "rounded-xl border border-line p-4";

/**
 * One report of the reports queue, with everything an administrator can
 * change about it today: the urgency (with a reason), the technician, the
 * planned time of the visit and the status, and the messages with the
 * student. It is shown in the panel beside the list on a wide screen and
 * over the page on a narrow one; the content is the same.
 *
 * Nothing changes with one click. Each change first shows a question
 * ("Yes, change it"); only the answer sends it. The server checks the role
 * and the rule again for every change (lib/server/reports.ts).
 *
 * Give this component the report's ID as its `key`, so that choosing
 * another report starts with empty fields.
 */
export function QueueReport({ report, technicians, jobs, onChanged, onClose, titleId }: {
  report: Report;
  technicians: QueueTechnician[];
  /** How many unfinished jobs each technician has now, by account ID (Phase 5, Step C). Without it the names are shown alone. */
  jobs?: Record<string, number>;
  /** Called with the report as the server returned it after a change. */
  onChanged: (updated: Report) => void;
  /** Given when the report is shown over the page: adds a button that closes it. */
  onClose?: () => void;
  titleId: string;
}) {
  const { t, locale, messages } = useWords();
  const [busy, setBusy] = useState(false);
  const [actionError, setActionError] = useState("");
  const [historyVersion, setHistoryVersion] = useState(0);
  const [pending, setPending] = useState<Pending | null>(null);
  const [nextStatus, setNextStatus] = useState("");
  const [nextTechnician, setNextTechnician] = useState(report.assignedToId ?? "");
  const [nextPriority, setNextPriority] = useState<Priority>((PRIORITY_VALUES as readonly string[]).includes(report.priority) ? (report.priority as Priority) : "low");
  const [reason, setReason] = useState("");
  // The reason for closing or rejecting. The student reads it; without it neither can be sent.
  const [closeReason, setCloseReason] = useState("");
  // The planned visit: the day and the time as the dormitory's clock shows them. They start at the present plan, if there is one.
  const planned = report.visitAt ? clockParts(new Date(report.visitAt)) : null;
  const [visitDay, setVisitDay] = useState(planned?.date ?? "");
  const [visitTime, setVisitTime] = useState(planned?.time ?? "");
  // "Me too": how many other students joined a report about a shared area. A number from the server, never names. Null until it is known.
  const shared = isSharedArea(report);
  const [joinedCount, setJoinedCount] = useState<number | null>(null);
  useEffect(() => {
    if (!shared) return;
    let active = true;
    fetchJoinedCount(report.id).then((count) => active && setJoinedCount(count)).catch(() => {});
    return () => {
      active = false;
    };
  }, [report.id, shared]);

  // Run one change; show a message if it fails. The page reads the list and the counts again afterwards.
  const run = async (action: () => Promise<Report>) => {
    setBusy(true);
    setActionError("");
    try {
      const updated = await action();
      setNextStatus("");
      setCloseReason("");
      setNextTechnician(updated.assignedToId ?? "");
      if ((PRIORITY_VALUES as readonly string[]).includes(updated.priority)) setNextPriority(updated.priority as Priority);
      // The fields of the visit follow what the server stored: a change of status or technician removes the plan.
      const plan = updated.visitAt ? clockParts(new Date(updated.visitAt)) : null;
      setVisitDay(plan?.date ?? "");
      setVisitTime(plan?.time ?? "");
      setHistoryVersion((v) => v + 1);
      onChanged(updated);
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

  /** A change that waits for "yes", shown right under the button that was pressed. Nothing is sent before it. */
  const confirmation = (where: Pending["where"]) =>
    pending?.where === where && (
      <div role="alertdialog" aria-labelledby={`${titleId}-confirm`} className="mt-3 rounded-lg border-2 border-ink p-3">
        <p id={`${titleId}-confirm`} className="text-sm font-semibold text-ink">{pending.text}</p>
        <p className="mt-1 text-xs text-muted">{t("queue.confirm.note")}</p>
        <div className="mt-3 flex flex-wrap gap-2">
          <button type="button" autoFocus className={btn.primary} disabled={busy} onClick={() => run(pending.apply)}>{busy ? <Spinner /> : t("queue.confirm.yes")}</button>
          <button type="button" className={btn.ghost} disabled={busy} onClick={() => setPending(null)}>{t("queue.confirm.cancel")}</button>
        </div>
      </div>
    );

  const word = (group: Parameters<typeof valueWord>[1], value: string | null | undefined) => valueWord(messages, group, value);
  const technicianName = (id: string) => technicians.find((tech) => tech.id === id)?.name ?? "";
  // "Assign to" offers only the technicians who repair this kind of fault and whose account is open, and the one the report already has.
  const offered = offeredTechnicians(technicians, report.category, report.assignedToId);
  const notOffered = technicians.length - offered.length;
  const statusChoices = allowedNextStatuses("admin", report.status as Status, !!(report.assignedToId || report.assignedTo));
  // A report can also be rejected as "not a fault", before any work has started. Closing and rejecting need a reason.
  const rejectable = canBeRejected(report.status);
  const ending = nextStatus === "rejected" ? "reject" : nextStatus === "closed" ? "close" : null;
  const due = dueOf(report);
  const waiting = waitingMessage(report);
  const dateLocale = dateLocaleOf(locale);
  const fact = "flex flex-wrap justify-between gap-x-3 gap-y-0.5 py-1.5 text-sm";
  // The planned visit: what stands in its way, what is planned now, and whether the typed day and time can be sent.
  const now = new Date();
  const obstacle = planObstacle(report);
  const visit = visitState(report, now);
  const typedVisit = visitDay && visitTime ? clockToUtc(visitDay, visitTime) : null;
  const visitFault = visitDay && visitTime ? timeFault(typedVisit, now) : null;
  const sameVisit = !!typedVisit && !!report.visitAt && typedVisit.getTime() === new Date(report.visitAt).getTime();

  return (
    <div>
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="text-xs font-semibold uppercase tracking-wide text-muted">{t("queue.selected")}</p>
          <h2 id={titleId} className="mt-1 break-words text-lg font-semibold text-ink">{report.title}</h2>
          <p className="mt-0.5 text-sm text-ink-2">{placeLine(messages, report)} · {word("category", report.category)}</p>
          {/* The student pressed "Ask again" and the office has not answered yet (lib/ask-again.ts). */}
          {comesFirst(report) && <p className="mt-2 rounded-md border-2 border-ink px-2 py-1 text-sm font-semibold text-ink">{t("ask.mark.since", { date: momentLabel(report.askedAgainAt, dateLocale) })}</p>}
        </div>
        {onClose && <button type="button" onClick={onClose} className={btn.ghost} aria-label={t("queue.close")}><Icon.X /></button>}
      </div>

      {report.photosRemovedAt && <div className="mt-4"><PhotosRemovedNote at={report.photosRemovedAt} /></div>}
      {report.photoFileId && (
        <a href={photoUrl(report.photoFileId)} target="_blank" rel="noreferrer" className="mt-4 block rounded-lg focus:outline-none focus-visible:ring-4 focus-visible:ring-ring">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={photoUrl(report.photoFileId)} alt={t("queue.photo.alt", { title: report.title })} className="max-h-48 w-full rounded-lg border border-line bg-surface-2 object-contain" />
        </a>
      )}

      <dl className="mt-4 divide-y divide-line border-y border-line">
        <div className={fact}>
          <dt className="text-ink-2">{t("queue.reportedBy")}</dt>
          <dd className="min-w-0 text-right font-medium text-ink">
            {report.studentId && report.studentName ? (
              <Link href={`/admin/students/${encodeURIComponent(report.studentId)}`} className="inline-flex min-h-11 items-center break-words underline underline-offset-4" aria-label={t("queue.openStudent", { name: report.studentName })}>
                {report.studentName}
              </Link>
            ) : (report.studentName || "—")}
          </dd>
        </div>
        {/* The warden of the dormitory checked the report (Phase 5). The administrator can assign it whether it is checked or not. */}
        {report.reviewedAt && (
          <div className={fact}><dt className="text-ink-2">{t("queue.checked")}</dt><dd className="text-right font-medium text-ink">{momentLabel(report.reviewedAt, dateLocale)}</dd></div>
        )}
        {/* The technician needs a part: the report waits for the next visit (lib/parts.ts). */}
        {report.status === "assigned" && report.partsNeededAt && (
          <div className={fact}><dt className="text-ink-2">{t("queue.parts")}</dt><dd className="min-w-0 break-words text-right font-medium text-ink">{t("queue.parts.value", { date: momentLabel(report.partsNeededAt, dateLocale), reason: report.partsNote || "—" })}</dd></div>
        )}
        {shared && (
          <div className={fact}>
            <dt className="text-ink-2">{t("queue.joined")}</dt>
            <dd className="font-medium text-ink">{joinedCount === null ? "—" : joinedCount === 0 ? t("queue.joined.none") : t(joinedCount === 1 ? "queue.joined.one" : "queue.joined.many", { count: joinedCount })}</dd>
          </div>
        )}
        <div className={fact}><dt className="text-ink-2">{t("queue.mayEnter")}</dt><dd className="font-medium text-ink">{report.entryAllowed ? t("queue.yes") : t("queue.no")}</dd></div>
        <div className={fact}><dt className="text-ink-2">{t("queue.submitted")}</dt><dd className="text-right font-medium text-ink">{momentLabel(report.createdAt, dateLocale)}{waiting && <span className="block text-xs font-normal text-ink-2">{t(waiting.key, { count: waiting.count })}</span>}</dd></div>
        <div className={fact}>
          <dt className="text-ink-2">{t("queue.col.due")}</dt>
          <dd className="font-medium text-ink">
            {!due ? "—" : due.overdue ? <span className="inline-flex items-center gap-1 font-bold"><Icon.Alert width={14} height={14} strokeWidth={2.4} />{t("queue.overdue")} · {momentLabel(due.at, dateLocale)}</span> : momentLabel(due.at, dateLocale)}
          </dd>
        </div>
      </dl>

      <div className="mt-4">
        <p className="text-xs font-semibold uppercase tracking-wide text-muted">{t("queue.description")}</p>
        <p className="mt-1.5 whitespace-pre-wrap break-words text-sm leading-6 text-ink">{report.description}</p>
      </div>

      {actionError && <div className="mt-4"><Alert tone="error">{actionError}</Alert></div>}

      <div className="mt-5 space-y-4">
        {/* Urgency: the staff's priority, beside what the student chose. A change needs a reason. */}
        <div className={blockCls}>
          <label htmlFor={`${titleId}-urgency`} className={labelCls}>
            {t("queue.col.urgency")} <span className="font-normal text-ink-2">({t("queue.studentChose", { choice: word("classification", report.urgency) })})</span>
          </label>
          <p className="mb-3 text-xs text-muted">
            {report.priorityOverridden
              ? t("queue.urgency.byStaff", { reason: report.priorityReason || "—" })
              : t("queue.urgency.fromStudent", { choice: word("priority", priorityForClassification(report.urgency ?? "normal")) })}
          </p>
          <select id={`${titleId}-urgency`} value={nextPriority} onChange={(e) => setNextPriority(e.target.value as Priority)} className={selectCls}>
            {PRIORITY_VALUES.map((p) => <option key={p} value={p}>{word("priority", p)}</option>)}
          </select>
          <label htmlFor={`${titleId}-reason`} className={cx(labelCls, "mt-3")}>{t("queue.urgency.reason")}</label>
          <input id={`${titleId}-reason`} value={reason} onChange={(e) => setReason(e.target.value)} maxLength={300} className={inputCls} aria-describedby={`${titleId}-reason-hint`} />
          <p id={`${titleId}-reason-hint`} className="mt-1 text-xs text-muted">{t("queue.urgency.reason.hint")}</p>
          <button
            type="button"
            disabled={busy || nextPriority === report.priority || reason.trim().length < 5}
            className={cx(btn.secondary, "mt-3 w-full")}
            onClick={() => {
              const id = report.id, to = nextPriority, why = reason;
              setPending({
                where: "urgency",
                text: t("queue.confirm.urgency", { from: word("priority", report.priority), to: word("priority", to) }),
                apply: async () => {
                  const updated = await overridePriority(id, to, why);
                  setReason("");
                  return updated;
                },
              });
            }}
          >
            {t("queue.urgency.change")}
          </button>
          {confirmation("urgency")}
        </div>

        <div className={blockCls}>
          <label htmlFor={`${titleId}-technician`} className={labelCls}>{t("queue.assign")}</label>
          <p className="mb-3 text-xs text-muted">{t("queue.assign.now", { name: report.assignedTo || t("queue.assign.nobodyNow") })}</p>
          {report.status === "closed" ? (
            <p className="text-sm text-muted">{t("queue.assign.closed")}</p>
          ) : (
            <div className="flex flex-wrap gap-2">
              <select id={`${titleId}-technician`} value={nextTechnician} onChange={(e) => setNextTechnician(e.target.value)} className={cx(selectCls, "min-w-0 flex-1")}>
                <option value="">{t("queue.assign.nobody")}</option>
                {offered.map((tech) => {
                  // Beside each name: how many unfinished jobs that technician has now, counted by the server.
                  const count = jobs?.[tech.id] ?? 0;
                  // A technician on leave is shown and cannot be chosen, except the one the report already has. The server refuses it too.
                  if (tech.closed) return <option key={tech.id} value={tech.id} disabled>{t("queue.assign.closedAccount", { name: tech.name })}</option>;
                  if (tech.onLeave) return <option key={tech.id} value={tech.id} disabled={tech.id !== report.assignedToId}>{t("queue.assign.onLeave", { name: tech.name })}</option>;
                  return <option key={tech.id} value={tech.id}>{jobs ? t(count === 0 ? "queue.assign.jobs.none" : count === 1 ? "queue.assign.jobs.one" : "queue.assign.jobs.many", { name: tech.name, count }) : tech.name}</option>;
                })}
              </select>
              <button
                type="button"
                className={btn.secondary}
                disabled={busy || nextTechnician === (report.assignedToId ?? "")}
                onClick={() => {
                  const id = report.id, to = nextTechnician;
                  // Only the technician's ID is sent; the server looks up the name itself.
                  setPending({
                    where: "technician",
                    text: to ? t("queue.confirm.assign", { name: technicianName(to) }) : report.assignedTo ? t("queue.confirm.unassign", { name: report.assignedTo }) : t("queue.confirm.unassign.unknown"),
                    apply: () => assignTechnician(id, to || null),
                  });
                }}
              >
                {t("queue.change")}
              </button>
            </div>
          )}
          {jobs && report.status !== "closed" && <p className="mt-2 text-xs text-muted">{t("queue.assign.jobs.hint")}</p>}
          {notOffered > 0 && report.status !== "closed" && <p className="mt-2 text-xs text-muted">{t("queue.assign.trade.hint", { count: notOffered })}</p>}
          {confirmation("technician")}
        </div>

        {/* The planned time of the visit. Typed as the dormitory's clock shows it; the server stores it in UTC and tells the student and the technician. */}
        <div className={blockCls}>
          <p id={`${titleId}-visit`} className={labelCls}>{t("queue.visit")}</p>
          <p className="mb-3 text-xs text-muted">
            {visit === "none" ? t("queue.visit.now.none") : t(visit === "passed" ? "queue.visit.now.passed" : "queue.visit.now", { date: momentLabel(report.visitAt, dateLocale) })}
          </p>
          {obstacle ? (
            <p className="text-sm text-muted">{t(obstacle === "technician" ? "queue.visit.needsTechnician" : "queue.visit.finished")}</p>
          ) : (
            <div role="group" aria-labelledby={`${titleId}-visit`}>
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label htmlFor={`${titleId}-visit-day`} className="mb-1 block text-xs font-medium text-ink">{t("queue.visit.day")}</label>
                  <input id={`${titleId}-visit-day`} type="date" value={visitDay} min={clockParts(now).date} onChange={(e) => setVisitDay(e.target.value)} className={inputCls} aria-describedby={`${titleId}-visit-hint`} />
                </div>
                <div>
                  <label htmlFor={`${titleId}-visit-time`} className="mb-1 block text-xs font-medium text-ink">{t("queue.visit.time")}</label>
                  <input id={`${titleId}-visit-time`} type="time" value={visitTime} onChange={(e) => setVisitTime(e.target.value)} className={inputCls} aria-describedby={`${titleId}-visit-hint`} />
                </div>
              </div>
              <p id={`${titleId}-visit-hint`} className="mt-1 text-xs text-muted">{t("queue.visit.hint")}</p>
              {visitFault && <p role="alert" className="mt-2 text-sm font-medium text-ink">{t(`queue.visit.wrong.${visitFault}` as MessageKey, { days: VISIT_MAX_DAYS })}</p>}
              <div className="mt-3 flex flex-wrap gap-2">
                <button
                  type="button"
                  className={cx(btn.secondary, "flex-1")}
                  disabled={busy || !typedVisit || !!visitFault || sameVisit}
                  onClick={() => {
                    const id = report.id, day = visitDay, time = visitTime;
                    if (!typedVisit) return;
                    setPending({ where: "visit", text: t("queue.confirm.visit", { date: momentLabel(typedVisit, dateLocale) }), apply: () => planVisit(id, day, time) });
                  }}
                >
                  {t("queue.visit.set")}
                </button>
                {report.visitAt && (
                  <button
                    type="button"
                    className={btn.ghost}
                    disabled={busy}
                    onClick={() => {
                      const id = report.id;
                      setPending({ where: "visit", text: t("queue.confirm.visit.remove", { date: momentLabel(report.visitAt, dateLocale) }), apply: () => removeVisitPlan(id) });
                    }}
                  >
                    {t("queue.visit.remove")}
                  </button>
                )}
              </div>
            </div>
          )}
          {confirmation("visit")}
        </div>

        <div className={blockCls}>
          <label htmlFor={`${titleId}-status`} className={labelCls}>{t("queue.col.status")}</label>
          <p className="mb-3 text-xs text-muted">{t("queue.status.now", { status: word("status.staff", shownStatus(report)) })}</p>
          {/* How a closed report ended: who closed it, and the reason an administrator gave (lib/closing.ts). */}
          {report.status === "closed" && (
            <p className="mb-3 text-sm text-ink">
              {t(closingKey(report.closeKind as CloseKind | null, "staff"))}
              {report.closeReason && <span className="mt-0.5 block whitespace-pre-wrap break-words text-ink-2">{t("history.reason", { reason: report.closeReason })}</span>}
            </p>
          )}
          {statusChoices.length === 0 && !rejectable ? (
            <p className="text-sm text-muted">{t("queue.status.none")}</p>
          ) : (
            <div className="grid gap-3">
              <select id={`${titleId}-status`} value={nextStatus} onChange={(e) => setNextStatus(e.target.value)} className={selectCls}>
                <option value="">{t("queue.status.choose")}</option>
                {statusChoices.map((s) => <option key={s} value={s}>{word("status.staff", s)}</option>)}
                {rejectable && <option value="rejected">{t("queue.status.rejected")}</option>}
              </select>
              {ending && (
                <div>
                  <label htmlFor={`${titleId}-close-reason`} className={labelCls}>{t("queue.status.reason")}</label>
                  <textarea id={`${titleId}-close-reason`} value={closeReason} onChange={(e) => setCloseReason(e.target.value)} rows={2} maxLength={CLOSE_REASON_MAX} className={cx(inputCls, "resize-y")} aria-describedby={`${titleId}-close-reason-hint`} />
                  <p id={`${titleId}-close-reason-hint`} className="mt-1 text-xs text-muted">{t("queue.status.reason.hint", { min: CLOSE_REASON_MIN })}</p>
                </div>
              )}
              <button
                type="button"
                className={cx(btn.secondary, "w-full")}
                disabled={busy || !nextStatus || (!!ending && closeReason.trim().length < CLOSE_REASON_MIN)}
                onClick={() => {
                  const id = report.id, to = nextStatus as Status, why = closeReason, how = ending;
                  setPending({
                    where: "status",
                    text: how === "reject" ? t("queue.confirm.reject") : how === "close" ? t("queue.confirm.close") : t("queue.confirm.status", { from: word("status.staff", report.status), to: word("status.staff", to) }),
                    // Closing and rejecting go with their reason; every other change of status as before.
                    apply: () => (how === "reject" ? rejectReport(id, why) : how === "close" ? closeReport(id, why) : changeStatus(id, to)),
                  });
                }}
              >
                {t("queue.change")}
              </button>
            </div>
          )}
          {confirmation("status")}
          {report.status === "assigned" && <p className="mt-2 text-xs text-muted">{t("queue.status.visit")}</p>}
        </div>

        {/* Duplicates: merge this report into another one, or see what was merged (lib/duplicates.ts). */}
        <MergeDuplicate report={report} titleId={titleId} onMerged={(updated) => { setHistoryVersion((v) => v + 1); onChanged(updated); }} />
      </div>

      {/* Messages with the student about this report. Sending asks "yes" first, like every change in this panel. */}
      <div className={cx(blockCls, "mt-4")}>
        <ReportMessages
          reportId={report.id}
          reader="office"
          closed={report.status === "closed"}
          confirm
          idPrefix={titleId}
          onSent={(at) => onChanged({ ...report, lastMessageAt: at, lastMessageFrom: "office" })}
        />
      </div>

      {/* The earlier reports from the same room or shared area (Phase 5, Step C). The panel itself starts anew for another report, and this box with it. */}
      <PlaceHistory report={report} idPrefix={titleId} />

      {/* An emergency authorisation to enter the room; shown only when the rule allows one (lib/visit.ts). */}
      <EntryAuthorise key={report.id} report={report} busy={busy} run={run} />

      {report.resolutionNote && (
        <div className="mt-5">
          <p className="text-xs font-semibold uppercase tracking-wide text-muted">{t("queue.resolution")}</p>
          <p className="mt-1.5 whitespace-pre-wrap break-words rounded-lg border border-line-strong bg-surface-2 px-3.5 py-3 text-sm text-ink">{report.resolutionNote}</p>
        </div>
      )}

      {/* The technician's photo of the finished repair, when there is one (lib/completion-photo.ts). */}
      <RepairPhotoView report={report} className="mt-5" />

      {(report.rating || report.notFixedCount > 0) && (
        <div className="mt-5">
          <p className="text-xs font-semibold uppercase tracking-wide text-muted">{t("queue.answer")}</p>
          <p className="mt-1.5 text-sm text-ink">
            {report.rating ? t("queue.rated", { rating: report.rating }) : t("queue.notRated")}
            {report.notFixedCount > 0 && ` · ${t("queue.notFixed", { count: report.notFixedCount })}`}
          </p>
        </div>
      )}

      <div className="mt-6">
        <p className="mb-3 text-xs font-semibold uppercase tracking-wide text-muted">{t("queue.history")}</p>
        <Timeline reportId={report.id} refreshKey={historyVersion} reader="admin" />
      </div>

      <p className="mt-5 text-xs text-muted">{t("queue.reportId")}: <span className="break-all font-mono">{report.id}</span></p>
    </div>
  );
}
