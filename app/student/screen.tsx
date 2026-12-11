"use client";
import { useEffect, useState } from "react";
import { PhotosRemovedNote } from "@/components/PhotosRemovedNote";
import { useRouter } from "next/navigation";
import { useAuth } from "@/lib/AuthContext";
import { useWords } from "@/lib/LanguageContext";
import { dateLocaleOf } from "@/lib/locale";
import { canEditReport as mayEdit } from "@/lib/access";
import { CATEGORY_VALUES, CLASSIFICATION_VALUES, STATUS_VALUES, type Status } from "@/lib/maintenance";
import { useReportList } from "@/lib/useReportList";
import { createReport, editReport, errorMessage, fetchJoinedReports, photoUrl, uploadPhoto, type Report, type SharedReport } from "@/lib/reports";
import { Timeline } from "@/components/Timeline";
import { RepairPhotoView } from "@/components/RepairPhoto";
import { RepairAnswer } from "@/components/RepairAnswer";
import { AskAgain } from "@/components/AskAgain";
import { EntryChoice, VisitCode } from "@/components/VisitCode";
import { LocationChoice } from "@/components/LocationChoice";
import { UrgencyCards } from "@/components/UrgencyCards";
import { ReportSteps, StepsLine } from "@/components/ReportSteps";
import { ReportMessages } from "@/components/ReportMessages";
import { SharedReportLine, SharedReports } from "@/components/SharedReports";
import { OfficeBanners } from "@/components/OfficeBanners";
import { DocumentsBand } from "@/components/DocumentsBand";
import { StudentOnboarding } from "@/components/Onboarding";
import { OfficeTimesCard } from "@/components/OfficeTimes";
import { isSharedArea, type FaultArea } from "@/lib/fault-location";
import { statusWord, whatHappensNext } from "@/lib/plain-words";
import type { MessageKey } from "@/lib/messages/en";
import { momentLabel, placeLine, valueWord } from "@/lib/queue-words";
import { asksAboutEntry, emptyReportForm, reportFormProblem, reportRequest, studentCounts, type ReportFormValues } from "@/lib/report-form";
import { awaitsAnswerFrom } from "@/lib/report-messages";
import { closingKey, isRejected, type CloseKind } from "@/lib/closing";
import { isChecked } from "@/lib/review";
import { isWaitingForParts } from "@/lib/parts";
import { AUTO_CLOSE_DAYS } from "@/lib/confirmation";
import { visitState } from "@/lib/visit-time";
import { CODE_TTL_MINUTES, waitsForCode } from "@/lib/visit";
import { fetchProfile } from "@/lib/students-client";
import {
  Alert, AppShell, Card, Detail, EmptyState, Field, FilePicker, Icon,
  LoadingScreen, PageHeader, PriorityBadge, STATUS_BAR, Spinner,
  StatusBadge, Tabs, Tag, btn, cx, inputCls, selectCls,
} from "@/components/ui";

type Notice = { tone: "success" | "error"; text: string } | null;

/** The fields of the edit form, filled from a report. */
const formOf = (report: Report): ReportFormValues => ({
  title: report.title,
  category: report.category,
  urgency: report.urgency || "normal",
  location: report.locationType === "shared" ? "shared" : report.locationType === "bed" ? "bed" : "room",
  area: report.area ?? "",
  entryAllowed: report.entryAllowed,
  description: report.description,
  photo: null,
});

/**
 * The student's main page (Phase 4 of the upgrade). Every word comes from
 * the language files.
 *
 * "Report a fault" is the form of Step A (docs/report-form.md). "My reports"
 * is Step B (docs/report-tracking.md): the list, and for one report its
 * steps with the present one marked, the technician and the planned visit,
 * the messages with the dormitory office, "Is it fixed?" and the history.
 * Step C (docs/me-too.md): for a shared area the form lists the reports
 * that are already open there, with "Me too"; "My reports" also lists the
 * reports the student joined.
 *
 * The page decides nothing about access: the server returns only this
 * student's own reports and checks every change again.
 */
export default function StudentDashboard() {
  const { user, role, loading, signOut } = useAuth();
  const router = useRouter();
  const { t, locale, messages } = useWords();
  const dates = dateLocaleOf(locale);
  const [activeTab, setActiveTab] = useState<"submit" | "history">("submit");
  const [submitting, setSubmitting] = useState(false);
  const [notice, setNotice] = useState<Notice>(null);

  // The form. Category and urgency start empty: the student chooses them.
  const [form, setForm] = useState<ReportFormValues>(emptyReportForm);
  const [photo, setPhoto] = useState<File | null>(null);
  // The student's bed, as the server reports it. Null until it is known, and when no bed is set.
  const [bedLetter, setBedLetter] = useState<string | null>(null);
  const [filterStatus, setFilterStatus] = useState("all");
  const [selectedReport, setSelectedReport] = useState<Report | null>(null);
  const [editing, setEditing] = useState(false);
  const [savingEdit, setSavingEdit] = useState(false);
  const [editError, setEditError] = useState("");
  const [editForm, setEditForm] = useState<ReportFormValues>(emptyReportForm);
  const [editPhoto, setEditPhoto] = useState<File | null>(null);
  // The reports of other students that this student joined with "Me too". They are shown in a short form and cannot be opened.
  const [joinedReports, setJoinedReports] = useState<SharedReport[]>([]);
  const [joinedVersion, setJoinedVersion] = useState(0);

  // Name, dormitory and room come from the signed-in user's profile.
  const userProfile = user;

  useEffect(() => {
    if (!loading && (!user || role !== "student")) router.push("/");
  }, [user, role, loading, router]);

  // The server returns only this resident's own reports, newest first, one page at a time, with the status filter applied there.
  const list = useReportList(!!user && role === "student", { status: filterStatus === "all" ? undefined : (filterStatus as Status) });
  const reports = list.reports;
  const dataLoading = list.loading;
  const fetchError = list.error;

  // The bed is read from the student's own profile. If that fails, "my bed area" stays unavailable and everything else works.
  useEffect(() => {
    if (!user || role !== "student") return;
    let active = true;
    fetchProfile().then((profile) => active && setBedLetter(profile.home?.bedLetter ?? null)).catch(() => {});
    return () => {
      active = false;
    };
  }, [user, role]);

  // Read when the page opens and again after each "Me too". If it fails, the section is simply not shown.
  useEffect(() => {
    if (!user || role !== "student") return;
    let active = true;
    fetchJoinedReports().then((list) => active && setJoinedReports(list)).catch(() => {});
    return () => {
      active = false;
    };
  }, [user, role, joinedVersion]);

  const handleSubmit = async () => {
    // The first thing that is missing, in the reader's language. The server checks everything again.
    const problem = reportFormProblem({ ...form, photo }, !!bedLetter);
    if (problem) { setNotice({ tone: "error", text: t(problem) }); return; }

    setSubmitting(true);
    setNotice(null);
    try {
      // The photo is resized and uploaded first; the report then refers to it.
      const photoFileId = photo ? await uploadPhoto(photo) : null;
      await createReport({ ...reportRequest(form), photoFileId });

      setNotice({ tone: "success", text: t("report.sent") });
      setForm(emptyReportForm());
      setPhoto(null);
      list.reload();
      setTimeout(() => setActiveTab("history"), 1500);
    } catch (err) {
      setNotice({ tone: "error", text: errorMessage(err, t("report.failed")) });
    } finally {
      setSubmitting(false);
    }
  };

  /** Leaving "My reports" also clears its status filter, so the form's side panel always knows the newest report. */
  const showTab = (tab: "submit" | "history") => {
    setActiveTab(tab);
    if (tab === "submit") setFilterStatus("all");
  };

  // Shown only as a convenience; the server applies the same rule (lib/access.ts).
  const canEditReport = (report: Report) =>
    !!user && mayEdit({ id: user.uid, name: user.name, role: "student" }, report);

  const openReport = (report: Report) => {
    setSelectedReport(report);
    setEditing(false);
    setEditError("");
    setEditForm(formOf(report));
    setEditPhoto(null);
  };

  /** The page's own copy of a report after the server returned it changed. */
  const showChanged = (updated: Report) => {
    list.replace(updated);
    setSelectedReport(updated);
  };

  const handleEditSave = async () => {
    if (!selectedReport || !user || !canEditReport(selectedReport)) {
      setEditError(t("mine.edit.gone"));
      return;
    }
    // The same checks as on the form for a new report, in the reader's language. The server checks everything again.
    const problem = reportFormProblem({ ...editForm, photo: editPhoto }, !!bedLetter);
    if (problem) { setEditError(t(problem)); return; }

    setSavingEdit(true);
    setEditError("");
    try {
      const newPhotoId = editPhoto ? await uploadPhoto(editPhoto) : null;
      const updatedReport = await editReport(selectedReport.id, { ...reportRequest(editForm), ...(newPhotoId ? { photoFileId: newPhotoId } : {}) });
      showChanged(updatedReport);
      setEditing(false);
      setEditPhoto(null);
    } catch (err) {
      console.error("Report update failed:", err);
      setEditError(errorMessage(err, t("mine.edit.failed")));
    } finally {
      setSavingEdit(false);
    }
  };

  // Counts over all of the resident's reports, from the server, whatever filter is set. The four groups add up to the total.
  const counts = studentCounts(list.summary);
  const countByStatus: Record<string, number> = { all: list.summary.total, open: list.summary.open, assigned: list.summary.assigned, "in-progress": list.summary.inProgress, resolved: list.summary.resolved, closed: list.summary.closed };

  // Close the details dialog with Escape
  useEffect(() => {
    if (!selectedReport) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setSelectedReport(null);
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [selectedReport]);

  if (loading || dataLoading) {
    return <LoadingScreen label={t("report.loading")} />;
  }

  const displayName = userProfile?.name || user?.email || "Student";
  const firstName = (userProfile?.name || "").split(" ")[0];
  // The dormitory, the room and the bed come from the resident's current stay; without one, no report can be submitted.
  const room = userProfile?.roomNumber || "—";
  const location = !userProfile?.dormitory
    ? t("report.noRoom")
    : bedLetter
      ? t("report.place.bed", { dormitory: userProfile.dormitory, room, letter: bedLetter })
      : t("report.place", { dormitory: userProfile.dormitory, room });
  // The newest of the student's reports. The list is newest first; while a filter of "My reports" is still being cleared, nothing is shown.
  const latest = filterStatus === "all" && !list.refreshing ? reports[0] ?? null : null;
  const set = <K extends keyof ReportFormValues>(key: K, value: ReportFormValues[K]) => setForm((current) => ({ ...current, [key]: value }));
  const setEdit = <K extends keyof ReportFormValues>(key: K, value: ReportFormValues[K]) => setEditForm((current) => ({ ...current, [key]: value }));

  const now = new Date();
  const word = (group: Parameters<typeof valueWord>[1], value: string | null | undefined) => valueWord(messages, group, value);
  /** What the student chose on the form, in the words of the form's cards. */
  const choiceWord = (urgency: string) => ((CLASSIFICATION_VALUES as readonly string[]).includes(urgency) ? t(`report.urgency.${urgency}` as MessageKey) : "—");
  /** The status of a report in the student's words; a rejected report reads "Rejected" (lib/closing.ts). */
  const statusFor = (r: Report) => (isRejected(r) ? t("status.resident.rejected") : isWaitingForParts(r) ? t("status.resident.waiting-parts") : statusWord(r.status, "student", messages));
  // The reports for which a technician will come to the room: the student has to make a visit code at the door (lib/visit.ts).
  const codeDue = reports.filter((r) => waitsForCode({ status: r.status, assignedToId: r.assignedToId ?? null, sharedArea: isSharedArea(r) })).slice(0, 3);
  const visit = selectedReport ? visitState(selectedReport, now) : "none";
  const awaitsVisit = !!selectedReport && (selectedReport.status === "assigned" || selectedReport.status === "in-progress");

  return (
    <AppShell
      role="student"
      name={displayName}
      detail={location}
      onSignOut={() => signOut().then(() => router.push("/"))}
    >
      <PageHeader
        title={firstName ? t("report.hello", { name: firstName }) : t("report.tab.submit")}
        subtitle={
          <span className="inline-flex items-center gap-1.5">
            <Icon.Pin width={14} height={14} /> {location}
          </span>
        }
        action={
          activeTab === "history" && (
            <button className={btn.primary} onClick={() => showTab("submit")}>
              <Icon.Plus width={16} height={16} /> {t("report.new")}
            </button>
          )
        }
      />

      {/* What the dormitory office already knows: its active notices for this student's dormitory (fast mode, section 5). */}
      <OfficeBanners />
      <DocumentsBand />
      <StudentOnboarding />

      {/* A technician is assigned and will come to the room: when and where the visit code is made. */}
      {codeDue.length > 0 && (
        <section aria-labelledby="visit-due-title" className="mb-6 rounded-xl border-2 border-ink bg-surface p-4">
          <h2 id="visit-due-title" className="flex items-center gap-2 text-base font-semibold text-ink"><Icon.Wrench width={18} height={18} aria-hidden /> {t("visit.due.title")}</h2>
          <p className="mt-1 text-sm text-ink">{t("visit.due.how", { make: t("visit.make"), minutes: CODE_TTL_MINUTES })}</p>
          <ul className="mt-3 space-y-2">
            {codeDue.map((r) => (
              <li key={r.id} className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-line px-3 py-2">
                <p className="min-w-0 break-words text-sm text-ink">
                  {t("visit.due.line", { name: r.assignedTo || t("visit.aTechnician"), title: r.title })}
                  {visitState(r, now) === "planned" && <span className="font-semibold"> {t("mine.visit.planned", { date: momentLabel(r.visitAt, dates) })}</span>}
                </p>
                <button type="button" className={btn.secondary} onClick={() => openReport(r)}>{t("visit.due.open")}</button>
              </li>
            ))}
          </ul>
        </section>
      )}

      {fetchError && (
        <div className="mb-6">
          <Alert tone="error">{fetchError}</Alert>
        </div>
      )}

      {/* The counts in one small row. The first is the total; the other four add up to it (lib/report-form.ts). */}
      <ul aria-label={t("report.count.label")} className="mb-6 grid grid-cols-2 gap-2 sm:grid-cols-5">
        {(["total", "waiting", "inProgress", "resolved", "closed"] as const).map((key) => (
          <li key={key} className={cx("rounded-lg bg-surface px-3 py-2", key === "total" ? "col-span-2 border-2 border-ink sm:col-span-1" : "border border-line")}>
            <p className="text-xl font-bold tabular-nums text-ink">{counts[key]}</p>
            <p className="text-xs text-ink-2">{t(`report.count.${key}` as MessageKey)}</p>
          </li>
        ))}
      </ul>

      <div className="mb-6">
        <Tabs
          active={activeTab}
          onChange={showTab}
          tabs={[
            { value: "submit", label: t("report.tab.submit"), icon: <Icon.Plus width={16} height={16} /> },
            { value: "history", label: t("report.tab.mine"), icon: <Icon.Clipboard width={16} height={16} />, count: counts.total },
          ]}
        />
      </div>

      {/* Submit */}
      {activeTab === "submit" && (
        <div className="ui-fade-up grid gap-6 lg:grid-cols-[1fr_320px]">
          <Card className="p-5 sm:p-7">
            <h2 className="text-lg font-semibold text-ink">{t("report.form.title")}</h2>
            <p className="mt-1 text-sm text-muted">{t("report.form.intro")}</p>

            <form
              className="mt-6 space-y-5"
              noValidate
              onSubmit={(e) => {
                e.preventDefault();
                handleSubmit();
              }}
            >
              <Field label={t("report.field.title")} required htmlFor="title">
                <input id="title" value={form.title} onChange={(e) => set("title", e.target.value)} maxLength={120} placeholder={t("report.field.title.placeholder")} className={inputCls} />
              </Field>

              <Field label={t("report.field.category")} required htmlFor="category">
                <select id="category" value={form.category} onChange={(e) => set("category", e.target.value)} className={selectCls}>
                  <option value="">{t("report.field.category.choose")}</option>
                  {CATEGORY_VALUES.map((value) => (
                    <option key={value} value={value}>{t(`category.${value}` as MessageKey)}</option>
                  ))}
                </select>
              </Field>

              <UrgencyCards name="urgency" value={form.urgency} onChange={(value) => set("urgency", value)} />

              <LocationChoice name="fault-location" location={form.location} area={form.area as FaultArea | ""} bedLetter={bedLetter} onLocation={(value) => set("location", value)} onArea={(value) => set("area", value)} />

              {/* "Me too": the reports that are already open for the chosen shared area (lib/me-too.ts). */}
              {form.location === "shared" && form.area && <SharedReports key={form.area} area={form.area} onJoined={() => setJoinedVersion((v) => v + 1)} />}

              {asksAboutEntry(form.location) && <EntryChoice name="entry-allowed" value={form.entryAllowed} onChange={(value) => set("entryAllowed", value)} />}

              <Field label={t("report.field.description")} required htmlFor="description">
                <textarea id="description" value={form.description} onChange={(e) => set("description", e.target.value)} rows={4} maxLength={2000} placeholder={t("report.field.description.placeholder")} className={cx(inputCls, "resize-y")} />
              </Field>

              <Field label={t("report.field.photo")}>
                <FilePicker file={photo} onChange={setPhoto} label={t("report.photo.choose")} />
              </Field>

              {notice && <Alert tone={notice.tone}>{notice.text}</Alert>}

              <button type="submit" disabled={submitting} className={cx(btn.primary, "w-full py-3")}>
                {submitting ? (<><Spinner /> {t("report.submitting")}</>) : t("report.submit")}
              </button>
            </form>
          </Card>

          <aside className="space-y-4">
            <Card className="p-5">
              <h2 className="text-xs font-semibold uppercase tracking-wide text-muted">{t("report.next.title")}</h2>
              <ol className="mt-3 space-y-2.5 text-sm text-ink-2">
                {[1, 2, 3, 4].map((step) => (
                  <li key={step} className="flex gap-2.5">
                    <span aria-hidden className="grid h-5 w-5 shrink-0 place-items-center rounded-full border border-ink text-xs font-semibold text-ink">{step}</span>
                    <span>{t(`report.next.${step}` as MessageKey)}</span>
                  </li>
                ))}
              </ol>
            </Card>
            <Card className="p-5">
              <h2 className="text-xs font-semibold uppercase tracking-wide text-muted">{t("report.latest.title")}</h2>
              {latest ? (
                <>
                  <p className="mt-3 break-words font-semibold text-ink">{latest.title}</p>
                  <p className="mt-1 text-sm font-medium text-ink">{statusWord(latest.status, "student", messages)}</p>
                  <p className="mt-1 text-sm text-ink-2">{whatHappensNext(latest, new Date(), messages, dates)}</p>
                  <p className="mt-1 text-xs text-muted">{t("report.latest.sent", { date: momentLabel(latest.createdAt, dates) })}</p>
                  <button type="button" className={cx(btn.secondary, "mt-3 w-full")} onClick={() => showTab("history")}>{t("report.latest.open")}</button>
                </>
              ) : (
                <p className="mt-3 text-sm text-ink-2">{t("report.latest.none")}</p>
              )}
            </Card>
            {/* When somebody is in the office of the student's dormitory (Group C, item 7). */}
            <OfficeTimesCard />
          </aside>
        </div>
      )}

      {/* History */}
      {activeTab === "history" && (
        <div className="ui-fade-up">
          <div className="mb-4 flex flex-wrap gap-2" role="group" aria-label={t("mine.filter.label")}>
            {[{ value: "all", label: t("mine.filter.all") }, ...STATUS_VALUES.map((value) => ({ value: value as string, label: statusWord(value, "student", messages) }))].map((s) => {
              const on = filterStatus === s.value;
              return (
                <button
                  key={s.value}
                  type="button"
                  onClick={() => setFilterStatus(s.value)}
                  aria-pressed={on}
                  className={cx(
                    "inline-flex min-h-11 items-center gap-1.5 rounded-full border px-3.5 text-sm transition focus:outline-none focus-visible:ring-4 focus-visible:ring-ring",
                    on ? "border-2 border-ink bg-surface font-semibold text-ink" : "border-line bg-surface font-medium text-ink-2 hover:border-line-strong hover:text-ink"
                  )}
                >
                  {s.label}
                  <span className="tabular-nums">{countByStatus[s.value] ?? 0}</span>
                </button>
              );
            })}
          </div>

          {reports.length === 0 ? (
            <EmptyState
              title={t(counts.total === 0 ? "empty.reports.mine.title" : "empty.reports.filter.title")}
              body={t(counts.total === 0 ? "empty.reports.mine.body" : "empty.reports.filter.body")}
              action={
                counts.total === 0 && (
                  <button type="button" onClick={() => showTab("submit")} className={btn.primary}>
                    <Icon.Plus width={16} height={16} /> {t("mine.first")}
                  </button>
                )
              }
            />
          ) : (
            <ul className="space-y-3">
              {reports.map((r) => {
                const planned = visitState(r, now) === "planned";
                const fromOffice = awaitsAnswerFrom(r, "student");
                const checked = isChecked(r);
                return (
                  <li key={r.id}>
                    <button
                      type="button"
                      onClick={() => openReport(r)}
                      className={cx(
                        "group relative flex min-h-11 w-full gap-4 overflow-hidden rounded-xl border border-line bg-surface p-4 pl-5 text-left shadow-card transition hover:border-line-strong hover:shadow-pop focus:outline-none focus-visible:ring-4 focus-visible:ring-ring sm:p-5 sm:pl-6",
                        "before:absolute before:inset-y-0 before:left-0 before:w-1",
                        STATUS_BAR[r.status]
                      )}
                      aria-label={t("mine.open", { title: r.title })}
                    >
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <h3 className="break-words font-semibold text-ink">{r.title}</h3>
                          <StatusBadge status={r.status} reader="student" messages={messages} label={isRejected(r) ? t("status.resident.rejected") : isWaitingForParts(r) ? t("status.resident.waiting-parts") : undefined} />
                        </div>
                        <p className="mt-1 line-clamp-2 break-words text-sm text-ink-2">{r.description}</p>
                        <div className="mt-3"><StepsLine report={r} /></div>
                        {(planned || fromOffice || checked) && (
                          <div className="mt-2 flex flex-wrap gap-2 text-xs font-semibold text-ink">
                            {checked && <span className="inline-flex items-center gap-1 rounded-md border border-ink px-2 py-0.5"><Icon.Check width={12} height={12} aria-hidden /> {t("mine.checked.tag")}</span>}
                            {planned && <span className="inline-flex items-center gap-1 rounded-md border border-ink px-2 py-0.5"><Icon.Clock width={12} height={12} aria-hidden /> {t("mine.visit.planned", { date: momentLabel(r.visitAt, dates) })}</span>}
                            {fromOffice && <span className="inline-flex items-center gap-1 rounded-md border border-ink px-2 py-0.5"><Icon.Mail width={12} height={12} aria-hidden /> {t("mine.message.office")}</span>}
                          </div>
                        )}
                        <div className="mt-3 flex flex-wrap items-center gap-2 text-xs text-ink-2">
                          <Tag>{word("category", r.category)}</Tag>
                          <PriorityBadge priority={r.priority} messages={messages} />
                          <span className="ml-auto">{momentLabel(r.createdAt, dates)}</span>
                        </div>
                      </div>
                      {r.photoFileId && (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img src={photoUrl(r.photoFileId)} alt="" className="hidden h-20 w-20 shrink-0 rounded-lg border border-line object-cover sm:block" />
                      )}
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
          {list.nextCursor && (
            <div className="mt-4 text-center">
              <button type="button" className={btn.secondary} disabled={list.loadingMore} onClick={list.loadMore}>{t("mine.older")}</button>
            </div>
          )}

          {/* The reports of other students that this student joined with "Me too": the short form only, nothing to open. */}
          {joinedReports.length > 0 && (
            <section aria-labelledby="joined-reports-title" className="mt-8">
              <h2 id="joined-reports-title" className="text-base font-semibold text-ink">{t("mine.joined.title")}</h2>
              <p className="mt-1 text-sm text-ink-2">{t("mine.joined.intro")}</p>
              <ul className="mt-3 space-y-2">
                {joinedReports.map((r) => (
                  <li key={r.id} className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-line bg-surface px-4 py-3">
                    <SharedReportLine report={r} />
                    <Tag>{word("area", r.area)}</Tag>
                  </li>
                ))}
              </ul>
            </section>
          )}
        </div>
      )}

      {/* One report */}
      {selectedReport && (
        <div
          className="fixed inset-0 z-30 flex items-end justify-center bg-black/50 backdrop-blur-sm sm:items-center sm:p-4"
          role="presentation"
          onClick={() => setSelectedReport(null)}
        >
          <section
            role="dialog"
            aria-modal="true"
            aria-labelledby="report-details-title"
            className="ui-fade-up max-h-[92vh] w-full max-w-2xl overflow-y-auto rounded-t-2xl border border-line bg-surface shadow-pop sm:rounded-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="sticky top-0 z-10 flex items-start justify-between gap-4 border-b border-line bg-surface px-5 py-4 sm:px-6">
              <div className="min-w-0">
                <p className="text-xs font-semibold uppercase tracking-wide text-muted">{editing ? t("mine.edit.title") : t("mine.details")}</p>
                <h2 id="report-details-title" className="mt-1 break-words text-lg font-bold text-ink">{selectedReport.title}</h2>
              </div>
              <div className="flex shrink-0 items-center gap-1">
                {canEditReport(selectedReport) && !editing && (
                  <button type="button" onClick={() => setEditing(true)} className={btn.secondary}>
                    <Icon.Edit width={16} height={16} /> {t("mine.edit")}
                  </button>
                )}
                <button type="button" onClick={() => setSelectedReport(null)} className={btn.ghost} aria-label={t("mine.close")}>
                  <Icon.X />
                </button>
              </div>
            </div>

            <div className="px-5 py-5 sm:px-6">
              {editing ? (
                <form
                  className="space-y-5"
                  noValidate
                  onSubmit={(e) => {
                    e.preventDefault();
                    handleEditSave();
                  }}
                >
                  <Field label={t("report.field.title")} required htmlFor="edit-title">
                    <input id="edit-title" value={editForm.title} onChange={(e) => setEdit("title", e.target.value)} maxLength={120} className={inputCls} />
                  </Field>
                  <Field label={t("report.field.category")} required htmlFor="edit-category">
                    <select id="edit-category" value={editForm.category} onChange={(e) => setEdit("category", e.target.value)} className={selectCls}>
                      {CATEGORY_VALUES.map((value) => (
                        <option key={value} value={value}>{t(`category.${value}` as MessageKey)}</option>
                      ))}
                    </select>
                  </Field>
                  <UrgencyCards name="edit-urgency" value={editForm.urgency} onChange={(value) => setEdit("urgency", value)} />
                  <LocationChoice name="edit-fault-location" location={editForm.location} area={editForm.area as FaultArea | ""} bedLetter={bedLetter} onLocation={(value) => setEdit("location", value)} onArea={(value) => setEdit("area", value)} />
                  {asksAboutEntry(editForm.location) && <EntryChoice name="edit-entry-allowed" value={editForm.entryAllowed} onChange={(value) => setEdit("entryAllowed", value)} />}
                  <Field label={t("report.field.description")} required htmlFor="edit-description">
                    <textarea id="edit-description" value={editForm.description} onChange={(e) => setEdit("description", e.target.value)} rows={5} maxLength={2000} className={cx(inputCls, "resize-y")} />
                  </Field>
                  <Field label={t("mine.edit.photo")}>
                    <FilePicker file={editPhoto} onChange={setEditPhoto} label={t("mine.edit.photo.choose")} />
                  </Field>
                  {editError && <Alert tone="error">{editError}</Alert>}
                  <div className="flex justify-end gap-3 border-t border-line pt-5">
                    <button type="button" onClick={() => { setEditing(false); setEditError(""); }} className={btn.secondary} disabled={savingEdit}>
                      {t("mine.edit.cancel")}
                    </button>
                    <button type="submit" disabled={savingEdit} className={btn.primary}>
                      {savingEdit ? (<><Spinner /> {t("mine.edit.saving")}</>) : t("mine.edit.save")}
                    </button>
                  </div>
                </form>
              ) : (
                <>
                  {/* The steps of the report, with the present one marked (lib/report-steps.ts). */}
                  <ReportSteps report={selectedReport} />

                  <div className="mt-5 rounded-xl border border-line bg-surface-2/60 p-4">
                    <p className="text-xs font-semibold uppercase tracking-wide text-muted">{t("mine.progress")}</p>
                    <p className="mt-2 text-sm font-semibold text-ink">{statusFor(selectedReport)}</p>
                    <p className="mt-1 text-sm text-ink-2">
                      <span className="font-medium text-ink">{t("mine.next")}</span> {whatHappensNext(selectedReport, now, messages, dates)}
                    </p>
                    {/* The warden of the dormitory has looked at the report and found a real fault (lib/review.ts). */}
                    {isChecked(selectedReport) && <p className="mt-1 text-sm text-ink-2">{t("mine.checked")}</p>}
                    {/* The technician needs a part: since when, and what is missing as the technician wrote it (lib/parts.ts). */}
                    {isWaitingForParts(selectedReport) && (
                      <>
                        <p className="mt-2 text-sm text-ink-2">{t("mine.parts.since", { date: momentLabel(selectedReport.partsNeededAt, dates) })}</p>
                        {selectedReport.partsNote && <p className="mt-1 whitespace-pre-wrap break-words text-sm text-ink">{t("mine.parts.reason", { reason: selectedReport.partsNote })}</p>}
                      </>
                    )}
                  </div>

                  {/* The report has waited longer than promised: the student can ask the office again, once in 24 hours (lib/ask-again.ts). */}
                  <AskAgain key={`ask-${selectedReport.id}`} report={selectedReport} onAsked={showChanged} />

                  {/* How the report ended, when somebody other than the student ended it: who, and the reason the office gave (lib/closing.ts). */}
                  {selectedReport.status === "closed" && selectedReport.closeKind && selectedReport.closeKind !== "student" && (
                    <div className="mt-3 rounded-xl border-2 border-ink p-4">
                      <p className="text-sm font-semibold text-ink">{t(closingKey(selectedReport.closeKind as CloseKind, "student"), { days: AUTO_CLOSE_DAYS })}</p>
                      {selectedReport.closeReason && <p className="mt-1 whitespace-pre-wrap break-words text-sm text-ink">{t("history.reason", { reason: selectedReport.closeReason })}</p>}
                      <p className="mt-1 text-sm text-ink-2">{t("closing.student.after")}</p>
                    </div>
                  )}

                  {!canEditReport(selectedReport) && selectedReport.status === "open" && <p className="mt-3 text-xs text-ink-2">{t("mine.edit.rule")}</p>}

                  <dl className="mt-6 grid gap-5 sm:grid-cols-2">
                    <Detail label={t("mine.technician")}>{selectedReport.assignedTo || (selectedReport.status === "closed" ? "—" : t("mine.technician.none"))}</Detail>
                    {awaitsVisit && (
                      <Detail label={t("mine.visit")}>
                        {visit === "planned" && <span className="font-semibold">{momentLabel(selectedReport.visitAt, dates)}</span>}
                        {visit === "passed" && t("mine.visit.passed", { date: momentLabel(selectedReport.visitAt, dates) })}
                        {visit === "none" && t("mine.visit.none")}
                      </Detail>
                    )}
                    <Detail label={t("mine.sent")}>{momentLabel(selectedReport.createdAt, dates)}</Detail>
                    <Detail label={t("mine.place")}>{placeLine(messages, selectedReport)}</Detail>
                    <Detail label={t("mine.category")}>{word("category", selectedReport.category)}</Detail>
                    <Detail label={t("mine.urgency")}>
                      {selectedReport.priorityOverridden
                        ? t("mine.urgency.changed", { priority: word("priority", selectedReport.priority), choice: choiceWord(selectedReport.urgency) })
                        : choiceWord(selectedReport.urgency)}
                    </Detail>
                  </dl>

                  <div className="mt-6">
                    <p className="text-xs font-medium uppercase tracking-wide text-muted">{t("mine.description")}</p>
                    <p className="mt-2 whitespace-pre-wrap break-words text-sm leading-6 text-ink">{selectedReport.description}</p>
                  </div>

                  {selectedReport.resolutionNote && (
                    <div className="mt-6">
                      <p className="flex items-center gap-1.5 text-xs font-medium uppercase tracking-wide text-muted"><Icon.Wrench width={14} height={14} aria-hidden /> {t("mine.note")}</p>
                      <p className="mt-2 whitespace-pre-wrap break-words rounded-lg border border-line-strong bg-surface-2 px-3.5 py-3 text-sm text-ink">{selectedReport.resolutionNote}</p>
                    </div>
                  )}

                  <VisitCode report={selectedReport} onChanged={showChanged} />

                  <RepairAnswer report={selectedReport} onAnswered={showChanged} />

                  {/* Messages with the dormitory office about this report (lib/report-messages.ts). */}
                  <div className="mt-6 rounded-xl border border-line p-4">
                    <ReportMessages
                      key={selectedReport.id}
                      reportId={selectedReport.id}
                      reader="student"
                      closed={selectedReport.status === "closed"}
                      idPrefix="my-report"
                      onSent={(at) => showChanged({ ...selectedReport, lastMessageAt: at, lastMessageFrom: "student" })}
                    />
                  </div>

                  <div className="mt-6">
                    <p className="mb-3 text-xs font-medium uppercase tracking-wide text-muted">{t("mine.history")}</p>
                    <Timeline reportId={selectedReport.id} refreshKey={new Date(selectedReport.updatedAt).getTime()} reader="student" />
                  </div>

                  <PhotosRemovedNote at={selectedReport.photosRemovedAt} />
                  {selectedReport.photoFileId && (
                    <div className="mt-6">
                      <p className="text-xs font-medium uppercase tracking-wide text-muted">{t("mine.photo")}</p>
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img
                        src={photoUrl(selectedReport.photoFileId)}
                        alt={t("mine.photo.alt", { title: selectedReport.title })}
                        className="mt-2 max-h-80 w-full rounded-xl border border-line bg-surface-2 object-contain"
                      />
                    </div>
                  )}

                  {/* The technician's photo of the finished repair, when there is one (lib/completion-photo.ts). */}
                  <RepairPhotoView report={selectedReport} className="mt-6" />

                  <p className="mt-6 text-xs text-muted">{t("mine.reportId")}: <span className="break-all font-mono">{selectedReport.id}</span></p>
                </>
              )}
            </div>
          </section>
        </div>
      )}
    </AppShell>
  );
}
