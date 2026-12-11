"use client";
import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { useAuth } from "@/lib/AuthContext";
import { api } from "@/lib/api";
import { useWords } from "@/lib/LanguageContext";
import { dateLocaleOf } from "@/lib/locale";
import { errorMessage } from "@/lib/reports";
import { ANONYMISE_REASON_MAX, ANONYMISE_REASON_MIN, type AnonymiseState } from "@/lib/retention";
import { fetchAccommodation, type Accommodation } from "@/lib/rooms";
import { STUDENT_MESSAGE_MAX, STUDENT_MESSAGE_MIN, changedFields, dayLabel, studentEditSchema, type EmergencyContact } from "@/lib/students";
import { slotsLabel } from "@/lib/visit-slots";
import { editStudent, fetchStudent, inviteStudent, messageStudent, moveStudent, saveNote, setStartingPassword, showContact, suspendStudent, type StudentDetails } from "@/lib/students-client";
import { ConfirmAsk } from "@/components/ConfirmAsk";
import { Alert, AppShell, Card, Field, LoadingScreen, Spinner, StatusBadge, btn, categoryLabel, cx, inputCls, selectCls } from "@/components/ui";

type Panel = "message" | "edit" | "move" | "password" | "suspend" | null;
type Note = { tone: "success" | "error"; text: string } | null;

const th = "px-3 py-3 font-medium first:pl-0 last:pr-0";
const td = "px-3 py-3 align-top text-ink-2 first:pl-0 last:pr-0";
const headCls = "border-b border-line text-left text-xs uppercase tracking-wide text-muted";

/** One line of a card: a name on the left, its value on the right. */
function Row({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="grid grid-cols-[minmax(0,2fr)_minmax(0,3fr)] gap-3 py-1.5 text-sm">
      <dt className="text-muted">{label}</dt>
      <dd className="min-w-0 break-words font-medium text-ink">{children}</dd>
    </div>
  );
}

/**
 * One student as the administrator sees them (Phase 3 of the upgrade), laid
 * out as in the owner's prototype (docs/prototype/admin,
 * "phase3-student-details").
 *
 * The telephone and the emergency contact are not on the page when it
 * opens. They are shown after "Show" and a reason; the server records the
 * look, and the student can read that it happened (decision D61). They are
 * kept for this visit of the page only.
 *
 * "Message student" of the prototype is a short message from the office
 * (fast mode, section 2): the student reads it under Notifications, and it
 * is kept here as an internal note. "Send password reset" is a new starting
 * password typed here, because no e-mail is sent (decision D54).
 *
 * "Anonymise" (Group F of the order of 2026-12-07, item 25) is for a
 * student who has left: the server says whether it is possible and why
 * not; a reason is required and the page asks first, because it cannot be
 * undone. An anonymised student is shown as "Former resident", with what is
 * kept and without any action (lib/retention.ts).
 */
export default function StudentScreen() {
  const { user, role, loading, signOut } = useAuth();
  const router = useRouter();
  const { id } = useParams<{ id: string }>();
  const { t, locale, messages } = useWords();
  const dates = dateLocaleOf(locale);
  const [data, setData] = useState<StudentDetails | null>(null);
  const [missing, setMissing] = useState(false);
  const [note, setNote] = useState<Note>(null);
  const [busy, setBusy] = useState(false);
  const [panel, setPanel] = useState<Panel>(null);
  const [contact, setContact] = useState<{ phone: string | null; emergency: EmergencyContact | null; moreContacts: EmergencyContact[]; homeAddress: string | null } | null>(null);
  const [asking, setAsking] = useState(false);
  const [reason, setReason] = useState("");
  const [noteText, setNoteText] = useState("");
  const [password, setPassword] = useState("");
  const [suspendReason, setSuspendReason] = useState("");
  const [message, setMessage] = useState("");
  const [rooms, setRooms] = useState<Accommodation | null>(null);
  const [target, setTarget] = useState(""); // "<room ID>|<bed ID>"
  const [details, setDetails] = useState({ name: "", studentNumber: "", university: "" });
  const [anon, setAnon] = useState<AnonymiseState | null>(null);
  const [anonAsking, setAnonAsking] = useState(false);
  const [anonReason, setAnonReason] = useState("");

  useEffect(() => {
    if (!loading && (!user || role !== "admin")) router.push("/");
  }, [user, role, loading, router]);

  const load = useCallback(() => fetchStudent(id).then(setData).catch(() => setMissing(true)), [id]);
  useEffect(() => {
    if (user && role === "admin") load();
  }, [user, role, load]);

  /** Whether this student can be anonymised, already is, or why not. Without an answer the box is not shown. */
  const loadAnon = useCallback(() => api<AnonymiseState>(`/api/students/${encodeURIComponent(id)}/anonymise`).then(setAnon).catch(() => setAnon(null)), [id]);
  useEffect(() => {
    if (user && role === "admin") loadAnon();
  }, [user, role, loadAnon]);

  /** Anonymise this student, after the question. The server checks the role, the reason and the rules again. */
  const anonymise = async () => {
    setBusy(true);
    setNote(null);
    try {
      await api(`/api/students/${encodeURIComponent(id)}/anonymise`, { method: "POST", body: { reason: anonReason.trim() } });
      setAnonAsking(false);
      setAnonReason("");
      setContact(null);
      setPanel(null);
      await Promise.all([load(), loadAnon()]);
      setNote({ tone: "success", text: t("retention.anonymise.done") });
    } catch (err) {
      setNote({ tone: "error", text: errorMessage(err) });
    } finally {
      setBusy(false);
    }
  };

  /** Run one change, read the student again, and say what happened. */
  const act = async (work: () => Promise<unknown>, done: string, after?: () => void) => {
    setBusy(true);
    setNote(null);
    try {
      await work();
      await load();
      setNote({ tone: "success", text: done });
      setPanel(null);
      after?.();
    } catch (err) {
      setNote({ tone: "error", text: errorMessage(err) });
    } finally {
      setBusy(false);
    }
  };

  const open = (next: Panel) => {
    setPanel(panel === next ? null : next);
    setNote(null);
    if (next === "move" && !rooms) fetchAccommodation().then(setRooms).catch(() => {});
    // The form starts from what is stored now, every time it is opened.
    if (next === "edit" && data) setDetails({ name: data.student.name, studentNumber: data.student.studentNumber ?? "", university: data.student.university ?? "" });
  };

  if (loading || !user || role !== "admin") return <LoadingScreen label={t("student.loading")} />;

  const shell = (children: React.ReactNode) => (
    <AppShell role="admin" name={user.name || user.email} onSignOut={() => signOut().then(() => router.push("/"))}>{children}</AppShell>
  );
  if (missing) return shell(<><Link href="/admin/students" className="inline-flex min-h-11 items-center text-sm font-medium underline underline-offset-4">{t("students.back")}</Link><div className="mt-4"><Alert tone="error">{t("student.notFound")}</Alert></div></>);
  if (!data) return <LoadingScreen label={t("student.loading")} />;

  // An anonymised student: no name, no contact, no sign-in account. The page says what was removed and what is kept, and offers no action.
  if (anon?.state === "done") {
    return shell(
      <>
        <nav aria-label="Breadcrumb" className="text-sm text-ink-2">
          <Link href="/admin/students" className="inline-flex min-h-11 items-center underline underline-offset-4">{t("students.title")}</Link>
          <span className="mx-1.5 text-muted">/</span>
          <span className="font-medium text-ink">{t("retention.former.name")}</span>
        </nav>
        {note && <div className="mt-3"><Alert tone={note.tone}>{note.text}</Alert></div>}
        <Card className="mt-3 p-5">
          <h1 className="text-2xl font-bold tracking-tight text-ink">{t("retention.former.name")}</h1>
          <p className="text-sm text-ink-2">{t("retention.former.kind")}</p>
          <p className="mt-3 text-sm font-medium text-ink">{t("retention.anonymise.doneOn", { date: dayLabel(anon.at, dates) })}</p>
          <p className="mt-1 max-w-3xl text-sm text-ink-2">{t("retention.anonymise.gone")}</p>
          <p className="mt-3 max-w-3xl text-sm text-ink-2">{t("retention.anonymise.kept")}</p>
          <p className="mt-1 max-w-3xl text-sm text-muted">{t("retention.anonymise.limit")}</p>
          <h2 className="mt-4 text-base font-semibold text-ink">{t("student.reports")}</h2>
          <ul className="mt-2 flex flex-wrap gap-1.5 text-sm">
            <li className="rounded-lg border border-line px-2.5 py-1">{t("student.reports.total", { count: data.reportCounts.total })}</li>
            <li className="rounded-lg border border-line px-2.5 py-1">{t("student.reports.inProgress", { count: data.reportCounts.inProgress })}</li>
            <li className="rounded-lg border border-line px-2.5 py-1">{t("student.reports.resolved", { count: data.reportCounts.resolved })}</li>
            <li className="rounded-lg border border-line px-2.5 py-1">{t("student.reports.closed", { count: data.reportCounts.closed })}</li>
          </ul>
          <Link href="/admin/retention" className="mt-2 inline-flex min-h-11 items-center text-sm font-medium underline underline-offset-4">{t("retention.anonymise.rules")}</Link>
        </Card>
        {data.notes.length > 0 && (
          <Card className="mt-5 p-5">
            <h2 className="text-base font-semibold text-ink">{t("student.notes")}</h2>
            <ul className="mt-3 space-y-3">
              {data.notes.map((item) => (
                <li key={item.id} className="rounded-lg bg-surface-2 p-3">
                  <p className="whitespace-pre-wrap break-words text-sm text-ink">{item.text}</p>
                  <p className="mt-1 text-xs text-muted">{item.authorName} · {dayLabel(item.createdAt, dates)}</p>
                </li>
              ))}
            </ul>
          </Card>
        )}
      </>,
    );
  }

  const { student, stay, visit } = data;
  const initials = student.name.split(/\s+/).filter(Boolean).slice(0, 2).map((part) => part[0]!.toUpperCase()).join("");
  const suspended = student.status === "suspended";
  const statusWord = t(`students.status.${student.status}`);
  const none = <span className="font-normal text-muted">{t("student.none")}</span>;
  const hidden = <span className="font-normal text-muted">{t("student.hidden")}</span>;
  // The same rules as the server: "Save changes" is offered only when the form is valid and differs from what is stored.
  const typed = studentEditSchema.safeParse(details);
  const canSaveDetails = typed.success
    && (!student.studentNumber || !!typed.data.studentNumber)
    && changedFields({ name: student.name, studentNumber: student.studentNumber, university: student.university }, typed.data).length > 0;
  /** Free beds of rooms other than the present one, for moving. */
  const targets = (rooms?.rooms ?? [])
    .filter((room) => room.id !== stay?.roomId && room.status === "available" && room.occupiedToday < room.beds.length)
    .flatMap((room) => room.beds.filter((b) => b.state === "free").map((b) => ({
      value: `${room.id}|${b.id}`,
      label: `${rooms?.dormitories.find((d) => d.id === room.dormitoryId)?.name ?? ""} · ${t("addstudent.bed.option", { room: room.number, letter: b.letter })}`,
    })));

  return shell(
    <>
      <nav aria-label="Breadcrumb" className="text-sm text-ink-2">
        <Link href="/admin" className="inline-flex min-h-11 items-center underline underline-offset-4">{t("student.crumb.reports")}</Link>
        <span className="mx-1.5 text-muted">/</span>
        <Link href="/admin/students" className="inline-flex min-h-11 items-center underline underline-offset-4">{t("students.title")}</Link>
        <span className="mx-1.5 text-muted">/</span>
        <span className="font-medium text-ink">{student.name}</span>
      </nav>

      <Card className="mt-3 flex flex-col gap-4 p-5 lg:flex-row lg:items-center lg:justify-between">
        <div className="flex min-w-0 items-center gap-4">
          <span aria-hidden className="grid h-14 w-14 shrink-0 place-items-center rounded-full bg-ink text-lg font-bold text-on-brand">{initials}</span>
          <div className="min-w-0">
            <h1 className="break-words text-2xl font-bold tracking-tight text-ink">{student.name}</h1>
            <p className="text-sm text-ink-2">
              {t("student.kind")}
              {stay ? ` · ${stay.dormitoryName} · ${t("student.room", { room: stay.roomNumber })}` : ` · ${t("students.noRoom")}`}
            </p>
            <p className="text-sm text-muted">{t("student.idLine", { id: student.studentNumber ?? "—", status: statusWord })}</p>
          </div>
        </div>
        <div className="flex flex-wrap gap-2">
          <button type="button" className={btn.primary} aria-expanded={panel === "message"} onClick={() => open("message")}>{t("student.action.message")}</button>
          <button type="button" className={btn.secondary} aria-expanded={panel === "edit"} onClick={() => open("edit")}>{t("student.action.edit")}</button>
          {stay?.current && <button type="button" className={btn.secondary} aria-expanded={panel === "move"} onClick={() => open("move")}>{t("student.action.move")}</button>}
          <button type="button" className={btn.secondary} aria-expanded={panel === "password"} onClick={() => open("password")}>{t("student.action.password")}</button>
          <button type="button" className={cx(btn.secondary, "border-2 border-ink font-semibold text-ink")} aria-expanded={panel === "suspend"} onClick={() => open("suspend")}>
            {suspended ? t("student.action.reactivate") : t("student.action.suspend")}
          </button>
        </div>
      </Card>

      {note && <div className="mt-4"><Alert tone={note.tone}>{note.text}</Alert></div>}

      {/* The five actions open here, each with what it does in words and a button that says it. */}
      {panel === "message" && (
        <Card className="ui-fade-up mt-4 p-5">
          <h2 className="text-base font-semibold text-ink">{t("student.message.title")}</h2>
          <p className="mt-1 max-w-3xl text-sm text-ink-2">{t("student.message.note")}</p>
          <form
            className="mt-4 max-w-xl"
            onSubmit={(e) => {
              e.preventDefault();
              if (busy || message.trim().length < STUDENT_MESSAGE_MIN) return;
              act(() => messageStudent(student.id, message), t("student.done.message"), () => setMessage(""));
            }}
          >
            <Field label={t("student.message.field")} required htmlFor="student-message" hint={t("student.message.hint", { min: STUDENT_MESSAGE_MIN, max: STUDENT_MESSAGE_MAX, count: message.length })}>
              <textarea id="student-message" value={message} onChange={(e) => setMessage(e.target.value)} rows={3} maxLength={STUDENT_MESSAGE_MAX} className={cx(inputCls, "resize-y")} />
            </Field>
            <div className="mt-4 flex flex-wrap gap-2">
              <button type="submit" className={btn.primary} disabled={busy || message.trim().length < STUDENT_MESSAGE_MIN}>{busy ? <Spinner /> : t("student.message.button")}</button>
              <button type="button" className={btn.secondary} onClick={() => setPanel(null)}>{t("student.cancel")}</button>
            </div>
          </form>
        </Card>
      )}
      {panel === "edit" && (
        <Card className="ui-fade-up mt-4 p-5">
          <h2 className="text-base font-semibold text-ink">{t("student.edit.title")}</h2>
          <p className="mt-1 max-w-3xl text-sm text-ink-2">{t("student.edit.note")}</p>
          <form
            className="mt-4"
            onSubmit={(e) => {
              e.preventDefault();
              if (busy || !typed.success || !canSaveDetails) return;
              act(() => editStudent(student.id, typed.data), t("student.done.edited"));
            }}
          >
            <div className="grid max-w-3xl gap-4 md:grid-cols-3">
              <Field label={t("addstudent.name")} required htmlFor="edit-name">
                <input id="edit-name" value={details.name} onChange={(e) => setDetails({ ...details, name: e.target.value })} maxLength={80} autoComplete="off" className={inputCls} />
              </Field>
              <Field label={t("addstudent.studentId")} required={!!student.studentNumber} htmlFor="edit-student-id" hint={t("addstudent.studentId.hint")}>
                <input id="edit-student-id" value={details.studentNumber} onChange={(e) => setDetails({ ...details, studentNumber: e.target.value })} maxLength={20} autoComplete="off" className={inputCls} />
              </Field>
              <Field label={t("addstudent.university")} htmlFor="edit-university">
                <input id="edit-university" value={details.university} onChange={(e) => setDetails({ ...details, university: e.target.value })} maxLength={80} autoComplete="off" className={inputCls} />
              </Field>
            </div>
            <div className="mt-4 flex flex-wrap gap-2">
              <button type="submit" className={btn.primary} disabled={busy || !canSaveDetails}>{busy ? <Spinner /> : t("student.edit.button")}</button>
              <button type="button" className={btn.secondary} onClick={() => setPanel(null)}>{t("student.cancel")}</button>
            </div>
          </form>
        </Card>
      )}
      {panel === "move" && (
        <Card className="ui-fade-up mt-4 p-5">
          <h2 className="text-base font-semibold text-ink">{t("student.move.title")}</h2>
          <p className="mt-1 text-sm text-ink-2">{t("student.move.note")}</p>
          <div className="mt-4 max-w-xl">
            <Field label={t("addstudent.bed")} required htmlFor="move-target">
              <select id="move-target" value={target} onChange={(e) => setTarget(e.target.value)} className={selectCls}>
                <option value="">{t("addstudent.bed.choose")}</option>
                {targets.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}
              </select>
            </Field>
          </div>
          <div className="mt-4 flex flex-wrap gap-2">
            <button type="button" className={btn.primary} disabled={busy || !target} onClick={() => { const [roomId, bedId] = target.split("|"); act(() => moveStudent(student.id, roomId, bedId), t("student.done.moved"), () => setTarget("")); }}>
              {busy ? <Spinner /> : t("student.move.button")}
            </button>
            <button type="button" className={btn.secondary} onClick={() => setPanel(null)}>{t("student.cancel")}</button>
          </div>
        </Card>
      )}
      {panel === "password" && (
        <Card className="ui-fade-up mt-4 p-5">
          <h2 className="text-base font-semibold text-ink">{t("student.password.title")}</h2>
          <p className="mt-1 text-sm text-ink-2">{t("student.password.note")}</p>
          <div className="mt-4 max-w-sm">
            <Field label={t("student.password.field")} required htmlFor="new-password" hint={t("password.next.hint")}>
              <input id="new-password" type="password" autoComplete="new-password" value={password} onChange={(e) => setPassword(e.target.value)} maxLength={128} className={inputCls} />
            </Field>
          </div>
          <div className="mt-4 flex flex-wrap gap-2">
            <button type="button" className={btn.primary} disabled={busy || password.length < 8} onClick={() => act(() => setStartingPassword(student.id, password), t("student.done.password"), () => setPassword(""))}>
              {busy ? <Spinner /> : t("student.password.button")}
            </button>
            <button type="button" className={btn.secondary} onClick={() => setPanel(null)}>{t("student.cancel")}</button>
          </div>
          {/* Group G, item 30 (FR-UX-16): or the student sets a password with the link of an invitation e-mail. */}
          <div className="mt-5 border-t border-line pt-4">
            <p className="text-sm text-ink-2">{t("student.invite.note")}</p>
            <button type="button" className={cx(btn.secondary, "mt-3")} disabled={busy} onClick={() => act(() => inviteStudent(student.id), t("student.invite.done"))}>{t("student.invite.button")}</button>
          </div>
        </Card>
      )}
      {panel === "suspend" && (
        <Card className="ui-fade-up mt-4 p-5">
          <h2 className="text-base font-semibold text-ink">{suspended ? t("student.action.reactivate") : t("student.suspend.title")}</h2>
          <p className="mt-1 text-sm text-ink-2">{suspended ? t("student.reactivate.note") : t("student.suspend.note")}</p>
          {!suspended && (
            <div className="mt-4 max-w-xl">
              <Field label={t("student.suspend.reason")} required htmlFor="suspend-reason">
                <input id="suspend-reason" value={suspendReason} onChange={(e) => setSuspendReason(e.target.value)} maxLength={200} className={inputCls} />
              </Field>
            </div>
          )}
          <div className="mt-4 flex flex-wrap gap-2">
            {suspended ? (
              <button type="button" className={btn.primary} disabled={busy} onClick={() => act(() => suspendStudent(student.id, false, null), t("student.done.reactivated"))}>{busy ? <Spinner /> : t("student.reactivate.button")}</button>
            ) : (
              <button type="button" className={btn.primary} disabled={busy || suspendReason.trim().length < 3} onClick={() => act(() => suspendStudent(student.id, true, suspendReason.trim()), t("student.done.suspended"), () => setSuspendReason(""))}>
                {busy ? <Spinner /> : t("student.suspend.button")}
              </button>
            )}
            <button type="button" className={btn.secondary} onClick={() => setPanel(null)}>{t("student.cancel")}</button>
          </div>
        </Card>
      )}

      <div className="mt-5 grid gap-5 lg:grid-cols-3">
        <div className="space-y-5 lg:col-span-2">
          <div className="grid gap-5 md:grid-cols-2">
            <Card className="p-5">
              <h2 className="text-base font-semibold text-ink">{t("student.personal")}</h2>
              <dl className="mt-3">
                <Row label={t("student.row.name")}>{student.name}</Row>
                <Row label={t("student.row.studentId")}>{student.studentNumber ?? none}</Row>
                <Row label={t("student.row.university")}>{student.university ?? none}</Row>
                <Row label={t("student.row.email")}>{student.email}</Row>
                <Row label={t("student.row.phone")}>{contact ? contact.phone ?? none : data.contact.hasPhone ? hidden : none}</Row>
                <Row label={t("student.row.emergency")}>
                  {contact ? (contact.emergency ? `${contact.emergency.name}, ${contact.emergency.phone}${contact.emergency.relation ? ` (${contact.emergency.relation})` : ""}` : none) : data.contact.hasEmergency ? hidden : none}
                </Row>
                {/* docs/partly-plan.md, item 4: the further contacts and the home address, shown in the same look. */}
                <Row label={t("student.row.moreContacts")}>
                  {contact ? (contact.moreContacts.length ? contact.moreContacts.map((c) => `${c.name}, ${c.phone}${c.relation ? ` (${c.relation})` : ""}`).join("; ") : none) : data.contact.hasMoreContacts ? hidden : none}
                </Row>
                <Row label={t("student.row.homeAddress")}>{contact ? contact.homeAddress ?? none : data.contact.hasHomeAddress ? hidden : none}</Row>
              </dl>
              {contact && <p className="mt-2 text-xs text-muted">{t("student.shown.note")}</p>}
              {!contact && (data.contact.hasPhone || data.contact.hasEmergency || data.contact.hasMoreContacts || data.contact.hasHomeAddress) && (
                <div className="mt-3">
                  {!asking ? (
                    <button type="button" className={btn.secondary} onClick={() => setAsking(true)}>{t("student.show")}</button>
                  ) : (
                    <form
                      className="rounded-lg border-2 border-ink p-3"
                      onSubmit={(e) => {
                        e.preventDefault();
                        setBusy(true);
                        setNote(null);
                        showContact(student.id, reason.trim())
                          .then((value) => { setContact(value); setAsking(false); setReason(""); })
                          .catch((err) => setNote({ tone: "error", text: errorMessage(err) }))
                          .finally(() => setBusy(false));
                      }}
                    >
                      <Field label={t("student.reason.label")} required htmlFor="contact-reason" hint={t("student.reason.hint")}>
                        <input id="contact-reason" autoFocus value={reason} onChange={(e) => setReason(e.target.value)} maxLength={300} className={inputCls} />
                      </Field>
                      <div className="mt-3 flex flex-wrap gap-2">
                        <button type="submit" className={btn.primary} disabled={busy || reason.trim().length < 10}>{busy ? <Spinner /> : t("student.reason.button")}</button>
                        <button type="button" className={btn.secondary} onClick={() => { setAsking(false); setReason(""); }}>{t("student.cancel")}</button>
                      </div>
                    </form>
                  )}
                </div>
              )}
            </Card>

            <Card className="p-5">
              <h2 className="text-base font-semibold text-ink">{t("student.access")}</h2>
              {!stay ? (
                <p className="mt-3 text-sm text-ink-2">{t("student.noStay")}</p>
              ) : (
                <dl className="mt-3">
                  <Row label={t("student.row.dormitory")}>{stay.dormitoryName}</Row>
                  <Row label={t("student.row.room")}>{stay.roomNumber}{stay.roomTypeName ? ` · ${stay.roomTypeName}` : ""}</Row>
                  <Row label={t("student.row.bed")}>{stay.bedLetter ?? <span className="font-normal text-muted">{t("profile.bed.none")}</span>}</Row>
                  <Row label={t("student.row.roommate")}>
                    {stay.roommates.length === 0 ? none : stay.roommates.map((r) => (r.bedLetter ? t("student.roommate.bed", { name: r.name, letter: r.bedLetter }) : r.name)).join(", ")}
                  </Row>
                  <Row label={t("student.row.contract")}>
                    {stay.endDate ? t("student.contract.range", { from: dayLabel(stay.startDate, dates), to: dayLabel(stay.endDate, dates) }) : t("student.contract.open", { from: dayLabel(stay.startDate, dates) })}
                  </Row>
                </dl>
              )}
              <dl className={cx(!stay && "mt-3")}>
                <Row label={t("student.row.enter")}>{visit.entryWhenOut ? t("student.yes") : t("student.no")}</Row>
                <Row label={t("student.row.bestTime")}>{visit.bestVisitTime ?? none}</Row>
                <Row label={t("slots.row")}>{slotsLabel(visit.visitSlots, messages) || none}</Row>
                <Row label={t("student.row.notify")}>{visit.visitNotify ? t(`student.notify.${visit.visitNotify}`) : none}</Row>
              </dl>
            </Card>
          </div>

          <Card className="p-5">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <h2 className="text-base font-semibold text-ink">{t("student.reports")}</h2>
              <ul className="flex flex-wrap gap-1.5 text-sm">
                <li className="rounded-lg border border-line px-2.5 py-1">{t("student.reports.total", { count: data.reportCounts.total })}</li>
                <li className="rounded-lg border border-ink px-2.5 py-1 font-medium text-ink">{t("student.reports.inProgress", { count: data.reportCounts.inProgress })}</li>
                <li className="rounded-lg border border-line px-2.5 py-1">{t("student.reports.resolved", { count: data.reportCounts.resolved })}</li>
                <li className="rounded-lg border border-line px-2.5 py-1">{t("student.reports.closed", { count: data.reportCounts.closed })}</li>
              </ul>
            </div>
            {data.reports.length === 0 ? (
              <p className="mt-3 text-sm text-ink-2">{t("student.reports.empty")}</p>
            ) : (
              <div className="mt-2 overflow-x-auto">
                <table className="w-full text-sm">
                  <thead>
                    <tr className={headCls}>
                      <th className={th}>{t("student.col.report")}</th>
                      <th className={th}>{t("student.col.category")}</th>
                      <th className={th}>{t("student.col.urgency")}</th>
                      <th className={th}>{t("student.col.technician")}</th>
                      <th className={th}>{t("student.col.reported")}</th>
                      <th className={th}>{t("student.col.status")}</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-line">
                    {data.reports.map((report) => (
                      <tr key={report.id}>
                        <td className={cx(td, "font-semibold text-ink")}>{report.title}</td>
                        <td className={td}>{categoryLabel(report.category)}</td>
                        <td className={cx(td, "capitalize")}>{report.urgency}</td>
                        <td className={td}>{report.technician ?? t("student.nobody")}</td>
                        <td className={cx(td, "whitespace-nowrap")}>{dayLabel(report.createdAt, dates)}</td>
                        <td className={td}><StatusBadge status={report.status} reader="admin" /></td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </Card>
        </div>

        <div className="space-y-5">
          <Card className="p-5">
            <h2 className="text-base font-semibold text-ink">{t("student.notes")}</h2>
            <p className="mt-1 text-sm text-muted">{t("student.notes.body")}</p>
            <form className="mt-3" onSubmit={(e) => { e.preventDefault(); if (noteText.trim().length >= 3 && !busy) act(() => saveNote(student.id, noteText.trim()), t("student.done.note"), () => setNoteText("")); }}>
              <Field label={t("student.notes.add")} htmlFor="note-text" hint={t("student.notes.rule")}>
                <textarea id="note-text" value={noteText} onChange={(e) => setNoteText(e.target.value)} maxLength={1000} rows={3} className={inputCls} />
              </Field>
              <button type="submit" className={cx(btn.secondary, "mt-2 w-full")} disabled={busy || noteText.trim().length < 3}>{t("student.notes.save")}</button>
            </form>
            {data.notes.length === 0 ? (
              <p className="mt-4 text-sm text-muted">{t("student.notes.empty")}</p>
            ) : (
              <ul className="mt-4 space-y-3">
                {data.notes.map((item) => (
                  <li key={item.id} className="rounded-lg bg-surface-2 p-3">
                    <p className="whitespace-pre-wrap break-words text-sm text-ink">{item.text}</p>
                    <p className="mt-1 text-xs text-muted">{item.authorName} · {dayLabel(item.createdAt, dates)}</p>
                  </li>
                ))}
              </ul>
            )}
          </Card>

          <Card className="p-5">
            <h2 className="text-base font-semibold text-ink">{t("student.account")}</h2>
            <dl className="mt-3">
              <Row label={t("student.row.role")}>{t("student.kind")}</Row>
              <Row label={t("student.row.status")}>{statusWord}</Row>
              <Row label={t("student.row.registered")}>{dayLabel(student.registeredAt, dates) || "—"}</Row>
              <Row label={t("student.row.lastSignIn")}>{dayLabel(student.lastSignInAt, dates) || t("student.never")}</Row>
            </dl>
            {student.mustChangePassword && <p className="mt-2 text-sm font-medium text-ink">{t("student.mustChange")}</p>}
            {student.suspendedReason && <p className="mt-2 break-words text-sm text-ink-2">{t("student.suspendedBecause", { reason: student.suspendedReason })}</p>}
          </Card>

          {/* A student who has left can be anonymised. The server decides whether it is possible and says why not. */}
          {anon && (
            <Card className="p-5">
              <h2 className="text-base font-semibold text-ink">{t("retention.anonymise.title")}</h2>
              <p className="mt-1 text-sm text-ink-2">{t("retention.anonymise.body")}</p>
              <p className="mt-2 text-sm text-ink-2">{t("retention.anonymise.kept")}</p>
              <p className="mt-2 text-sm text-muted">{t("retention.anonymise.limit")}</p>
              {anon.state === "blocked" ? (
                <p className="mt-3 text-sm font-medium text-ink">{t("retention.anonymise.blocked")} <span className="font-normal text-ink-2">{anon.problem}</span></p>
              ) : !anonAsking ? (
                <button type="button" className={cx(btn.secondary, "mt-3 w-full border-2 border-ink font-semibold text-ink")} disabled={busy} onClick={() => { setAnonAsking(true); setNote(null); }}>{t("retention.anonymise.open")}</button>
              ) : (
                <ConfirmAsk
                  id="anonymise-confirm"
                  question={t("retention.anonymise.confirm", { name: student.name })}
                  note={t("retention.anonymise.confirm.note")}
                  yes={t("retention.anonymise.yes")}
                  busy={busy}
                  disabled={anonReason.trim().length < ANONYMISE_REASON_MIN}
                  onYes={anonymise}
                  onNo={() => { setAnonAsking(false); setAnonReason(""); }}
                >
                  <div className="mt-3">
                    <Field label={t("retention.anonymise.reason")} required htmlFor="anonymise-reason" hint={t("retention.anonymise.reason.hint", { min: ANONYMISE_REASON_MIN })}>
                      <input id="anonymise-reason" autoFocus value={anonReason} onChange={(e) => setAnonReason(e.target.value)} maxLength={ANONYMISE_REASON_MAX} autoComplete="off" className={inputCls} />
                    </Field>
                  </div>
                </ConfirmAsk>
              )}
              <Link href="/admin/retention" className="mt-2 inline-flex min-h-11 items-center text-sm font-medium underline underline-offset-4">{t("retention.anonymise.rules")}</Link>
            </Card>
          )}
        </div>
      </div>
    </>,
  );
}
