"use client";
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { useAuth } from "@/lib/AuthContext";
import { useWords } from "@/lib/LanguageContext";
import { dateLocaleOf } from "@/lib/locale";
import { canEditReport as mayEdit } from "@/lib/access";
import { CATEGORY_VALUES, firstError, priorityForClassification, reportInputSchema, validatePhoto, type Status } from "@/lib/maintenance";
import { useReportList } from "@/lib/useReportList";
import {
  createReport, editReport, errorMessage, formatDate, formatDateTime, photoUrl, toDate, uploadPhoto,
  type Report,
} from "@/lib/reports";
import { TargetBadge, Timeline } from "@/components/Timeline";
import { RepairAnswer } from "@/components/RepairAnswer";
import { EntryChoice, VisitCode } from "@/components/VisitCode";
import { LocationChoice } from "@/components/LocationChoice";
import { UrgencyCards } from "@/components/UrgencyCards";
import { placeLabel, type FaultArea, type LocationType } from "@/lib/fault-location";
import { statusWord, whatHappensNext } from "@/lib/plain-words";
import { message, type MessageKey } from "@/lib/messages/en";
import { momentLabel } from "@/lib/queue-words";
import { asksAboutEntry, emptyReportForm, reportFormProblem, reportRequest, studentCounts, type ReportFormValues } from "@/lib/report-form";
import { fetchProfile } from "@/lib/students-client";
import {
  Alert, AppShell, CATEGORIES, Card, Detail, EmptyState, Field, FilePicker, Icon,
  LoadingScreen, PageHeader, PriorityBadge, STATUSES, STATUS_BAR, Spinner,
  StatusBadge, Tabs, Tag, btn, categoryLabel, cx, inputCls, selectCls,
} from "@/components/ui";

// Priority rule shared with the rest of the system (see lib/maintenance.ts).
const calcPriority = priorityForClassification;

type Notice = { tone: "success" | "error"; text: string } | null;

/**
 * The student's main page. The tab "Report a fault" is the form of Phase 4,
 * Step A (docs/report-form.md): its words come from the language files, the
 * counts are one small row, nothing is chosen for the student in "category"
 * and "how urgent", and the place (dormitory, room, bed) comes from the
 * account. The tab "My reports" and the details of one report are still as
 * before, in English; they are rebuilt in Step B.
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
  const [editTitle, setEditTitle] = useState("");
  const [editCategory, setEditCategory] = useState("electrical");
  const [editUrgency, setEditUrgency] = useState("normal");
  const [editEntryAllowed, setEditEntryAllowed] = useState<boolean | null>(null);
  const [editLocation, setEditLocation] = useState<LocationType>("room");
  const [editArea, setEditArea] = useState<FaultArea | "">("");
  const [editDescription, setEditDescription] = useState("");
  const [editPhoto, setEditPhoto] = useState<File | null>(null);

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
    setEditTitle(report.title);
    setEditCategory(report.category);
    setEditUrgency(report.urgency || "normal");
    setEditEntryAllowed(report.entryAllowed);
    setEditLocation(report.locationType === "shared" ? "shared" : report.locationType === "bed" ? "bed" : "room");
    setEditArea((report.area as FaultArea | null) ?? "");
    setEditDescription(report.description);
    setEditPhoto(null);
  };

  const handleEditSave = async () => {
    if (!selectedReport || !user || !canEditReport(selectedReport)) {
      setEditError("This report can no longer be edited.");
      return;
    }
    const parsed = reportInputSchema.safeParse({
      title: editTitle, category: editCategory, urgency: editUrgency, description: editDescription, entryAllowed: asksAboutEntry(editLocation) && editEntryAllowed === true,
      location: editLocation, area: editLocation === "shared" ? editArea || null : null,
    });
    if (!parsed.success) { setEditError(firstError(parsed)); return; }
    const photoError = validatePhoto(editPhoto);
    if (photoError) { setEditError(photoError); return; }

    setSavingEdit(true);
    setEditError("");
    try {
      const newPhotoId = editPhoto ? await uploadPhoto(editPhoto) : null;
      const updatedReport = await editReport(selectedReport.id, {
        ...parsed.data,
        ...(newPhotoId ? { photoFileId: newPhotoId } : {}),
      });
      list.replace(updatedReport);
      setSelectedReport(updatedReport);
      setEditing(false);
      setEditPhoto(null);
    } catch (err) {
      console.error("Report update failed:", err);
      setEditError(errorMessage(err, "Could not save your changes. Please try again."));
    } finally {
      setSavingEdit(false);
    }
  };

  // The server has already applied the status filter.
  const filtered = reports;

  // Counts over all of the resident's reports, from the server, whatever filter is set. The four groups add up to the total.
  const counts = studentCounts(list.summary);
  const stats = { total: counts.total };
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
            { value: "history", label: t("report.tab.mine"), icon: <Icon.Clipboard width={16} height={16} />, count: stats.total },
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
          </aside>
        </div>
      )}

      {/* History */}
      {activeTab === "history" && (
        <div className="ui-fade-up">
          <div className="mb-4 flex flex-wrap gap-2" role="group" aria-label="Filter by status">
            {[{ value: "all", label: "All" }, ...STATUSES.map((s) => ({ value: s.value, label: statusWord(s.value, "student") }))].map((s) => {
              const on = filterStatus === s.value;
              const n = countByStatus[s.value] ?? 0;
              return (
                <button
                  key={s.value}
                  onClick={() => setFilterStatus(s.value)}
                  aria-pressed={on}
                  className={cx(
                    "inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-sm font-medium transition",
                    on ? "border-brand bg-brand-soft text-brand-ink" : "border-line bg-surface text-muted hover:text-ink"
                  )}
                >
                  {s.label}
                  <span className="tabular-nums opacity-70">{n}</span>
                </button>
              );
            })}
          </div>

          {filtered.length === 0 ? (
            <EmptyState
              title={message(stats.total === 0 ? "empty.reports.mine.title" : "empty.reports.filter.title")}
              body={message(stats.total === 0 ? "empty.reports.mine.body" : "empty.reports.filter.body")}
              action={
                stats.total === 0 && (
                  <button onClick={() => setActiveTab("submit")} className={btn.primary}>
                    <Icon.Plus width={16} height={16} /> Submit your first report
                  </button>
                )
              }
            />
          ) : (
            <ul className="space-y-3">
              {filtered.map((r) => (
                <li key={r.id}>
                  <button
                    type="button"
                    onClick={() => openReport(r)}
                    className={cx(
                      "group relative flex w-full gap-4 overflow-hidden rounded-xl border border-line bg-surface p-4 pl-5 text-left shadow-card transition hover:border-line-strong hover:shadow-pop focus:outline-none focus-visible:ring-4 focus-visible:ring-ring sm:p-5 sm:pl-6",
                      "before:absolute before:inset-y-0 before:left-0 before:w-1",
                      STATUS_BAR[r.status]
                    )}
                    aria-label={`View details for ${r.title}`}
                  >
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <h3 className="font-semibold text-ink group-hover:text-brand">{r.title}</h3>
                        <StatusBadge status={r.status} reader="student" />
                      </div>
                      <p className="mt-1 line-clamp-2 text-sm text-muted">{r.description}</p>
                      <div className="mt-3 flex flex-wrap items-center gap-2 text-xs text-muted">
                        <Tag>{categoryLabel(r.category)}</Tag>
                        <PriorityBadge priority={r.priority} />
                        <span className="ml-auto">{formatDate(r.createdAt)}</span>
                      </div>
                    </div>
                    {r.photoFileId && (
                      <img
                        src={photoUrl(r.photoFileId)}
                        alt=""
                        className="hidden h-20 w-20 shrink-0 rounded-lg border border-line object-cover sm:block"
                      />
                    )}
                  </button>
                </li>
              ))}
            </ul>
          )}
          {list.nextCursor && (
            <div className="mt-4 text-center">
              <button type="button" className={btn.secondary} disabled={list.loadingMore} onClick={list.loadMore}>Show older reports</button>
            </div>
          )}
        </div>
      )}

      {/* Details dialog */}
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
                <p className="text-xs font-semibold uppercase tracking-wide text-muted">
                  {editing ? "Edit report" : "Report details"}
                </p>
                <h2 id="report-details-title" className="mt-1 truncate text-lg font-bold text-ink">
                  {selectedReport.title}
                </h2>
              </div>
              <div className="flex shrink-0 items-center gap-1">
                {canEditReport(selectedReport) && !editing && (
                  <button type="button" onClick={() => setEditing(true)} className={btn.secondary}>
                    <Icon.Edit width={16} height={16} /> Edit
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setSelectedReport(null)}
                  className={btn.ghost}
                  aria-label="Close report details"
                >
                  <Icon.X />
                </button>
              </div>
            </div>

            <div className="px-5 py-5 sm:px-6">
              {editing ? (
                <form
                  className="space-y-5"
                  onSubmit={(e) => {
                    e.preventDefault();
                    handleEditSave();
                  }}
                >
                  <Field label="Title" required htmlFor="edit-title">
                    <input id="edit-title" value={editTitle} onChange={(e) => setEditTitle(e.target.value)} className={inputCls} />
                  </Field>
                  <Field label="Category" htmlFor="edit-category">
                    <select id="edit-category" value={editCategory} onChange={(e) => setEditCategory(e.target.value)} className={selectCls}>
                      {CATEGORIES.map((c) => (
                        <option key={c.value} value={c.value}>{c.label}</option>
                      ))}
                    </select>
                  </Field>
                  <UrgencyCards name="edit-urgency" value={editUrgency} onChange={setEditUrgency} />
                  <LocationChoice name="edit-fault-location" location={editLocation} area={editArea} bedLetter={bedLetter} onLocation={setEditLocation} onArea={setEditArea} />
                  {asksAboutEntry(editLocation) && <EntryChoice name="edit-entry-allowed" value={editEntryAllowed} onChange={setEditEntryAllowed} />}
                  <div className="flex items-center gap-2 text-sm text-muted">
                    New priority: <PriorityBadge priority={calcPriority(editUrgency)} />
                  </div>
                  <Field label="Description" required htmlFor="edit-description">
                    <textarea
                      id="edit-description"
                      value={editDescription}
                      onChange={(e) => setEditDescription(e.target.value)}
                      rows={5}
                      className={cx(inputCls, "resize-y")}
                    />
                  </Field>
                  <Field label="Replace photo">
                    <FilePicker file={editPhoto} onChange={setEditPhoto} label="Choose a new photo" />
                  </Field>
                  {editError && <Alert tone="error">{editError}</Alert>}
                  <div className="flex justify-end gap-3 border-t border-line pt-5">
                    <button
                      type="button"
                      onClick={() => { setEditing(false); setEditError(""); }}
                      className={btn.secondary}
                      disabled={savingEdit}
                    >
                      Cancel
                    </button>
                    <button type="submit" disabled={savingEdit} className={btn.primary}>
                      {savingEdit ? (<><Spinner /> Saving…</>) : "Save changes"}
                    </button>
                  </div>
                </form>
              ) : (
                <>
                  <div className="flex flex-wrap items-center gap-2">
                    <StatusBadge status={selectedReport.status} reader="student" />
                    <PriorityBadge priority={selectedReport.priority} />
                    <TargetBadge createdAt={toDate(selectedReport.createdAt)} priority={selectedReport.priority} status={selectedReport.status} />
                    <Tag>{categoryLabel(selectedReport.category)}</Tag>
                  </div>

                  {!canEditReport(selectedReport) && (
                    <p className="mt-3 text-xs text-muted">
                      Reports can only be edited while they are open and not yet assigned to a technician.
                    </p>
                  )}

                  <dl className="mt-6 grid gap-5 sm:grid-cols-2">
                    <Detail label="Submitted">{formatDateTime(selectedReport.createdAt)}</Detail>
                    <Detail label="Location">
                      {placeLabel(selectedReport)}
                    </Detail>
                    <Detail label="Assigned technician">{selectedReport.assignedTo || "Not assigned yet"}</Detail>
                    <Detail label="Report ID">
                      <span className="break-all font-mono text-xs text-ink-2">{selectedReport.id}</span>
                    </Detail>
                  </dl>

                  <div className="mt-6">
                    <p className="text-xs font-medium uppercase tracking-wide text-muted">Description</p>
                    <p className="mt-2 whitespace-pre-wrap text-sm leading-6 text-ink">{selectedReport.description}</p>
                  </div>

                  <div className="mt-6 rounded-xl border border-line bg-surface-2/60 p-4">
                    <div className="flex items-center gap-2">
                      <Icon.Wrench width={16} height={16} className="text-muted" />
                      <p className="text-xs font-semibold uppercase tracking-wide text-muted">Maintenance progress</p>
                    </div>
                    <p className="mt-2 text-sm text-ink">
                      Current status: <span className="font-medium">{statusWord(selectedReport.status, "student")}</span>
                    </p>
                    <p className="mt-1.5 text-sm text-ink-2">
                      <span className="font-medium text-ink">What happens next:</span> {whatHappensNext(selectedReport)}
                    </p>
                    <p className="mt-1.5 text-sm text-muted">
                      {selectedReport.resolutionNote || "No technician notes have been added yet."}
                    </p>
                  </div>

                  <VisitCode
                    report={selectedReport}
                    onChanged={(updated) => {
                      list.replace(updated);
                      setSelectedReport(updated);
                    }}
                  />

                  <RepairAnswer
                    report={selectedReport}
                    onAnswered={(updated) => {
                      list.replace(updated);
                      setSelectedReport(updated);
                    }}
                  />

                  <div className="mt-6">
                    <p className="mb-3 text-xs font-medium uppercase tracking-wide text-muted">History</p>
                    <Timeline reportId={selectedReport.id} refreshKey={new Date(selectedReport.updatedAt).getTime()} reader="student" />
                  </div>

                  {selectedReport.photoFileId && (
                    <div className="mt-6">
                      <p className="text-xs font-medium uppercase tracking-wide text-muted">Photo</p>
                      <img
                        src={photoUrl(selectedReport.photoFileId)}
                        alt={`Photograph for ${selectedReport.title}`}
                        className="mt-2 max-h-80 w-full rounded-xl border border-line bg-surface-2 object-contain"
                      />
                    </div>
                  )}
                </>
              )}
            </div>
          </section>
        </div>
      )}
    </AppShell>
  );
}
