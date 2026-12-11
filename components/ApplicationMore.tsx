"use client";
import { useState } from "react";
import Link from "next/link";
import { ConfirmAsk } from "@/components/ConfirmAsk";
import { APPLICATION_ANSWER_MAX, isOnList, withdrawProblem, type ApplicationAnswer, type OfficeApplication } from "@/lib/applications";
import { addStudentFromApplication, listRoomApplication, withdrawRoomApplication } from "@/lib/applications-client";
import { useWords } from "@/lib/LanguageContext";
import { dateLocaleOf } from "@/lib/locale";
import { errorMessage } from "@/lib/reports";
import { dayLabel } from "@/lib/students";
import { Alert, btn, cx, inputCls } from "@/components/ui";

const linkCls = "inline-flex min-h-11 items-center font-medium text-ink underline underline-offset-4 focus:outline-none focus-visible:ring-4 focus-visible:ring-ring";

/**
 * What the office can do with an application besides "Accept" and "Reject"
 * (docs/partly-plan.md, item 5; docs/applications.md): put one that waits
 * on the waiting list, or accept it and make the student's account from it
 * in one step. Each after a question. The server checks the role and the
 * state again (lib/server/applications.ts).
 */
export function ApplicationMore({ application: a, onChanged }: { application: OfficeApplication; onChanged: () => Promise<unknown> }) {
  const { t, locale } = useWords();
  const [doing, setDoing] = useState<"list" | "add" | null>(null);
  const [text, setText] = useState("");
  const [studentNumber, setStudentNumber] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [added, setAdded] = useState<{ studentId: string; invitationSent: boolean } | null>(null);
  const close = () => { setDoing(null); setText(""); setStudentNumber(""); };

  const act = async () => {
    setBusy(true);
    setError(null);
    try {
      if (doing === "list") await listRoomApplication(a.id, text.trim());
      else setAdded(await addStudentFromApplication(a.id, studentNumber.trim(), text.trim()));
      close();
      await onChanged();
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  // After "Accept and add the student": where the room is given. Shown also later, from the stored link to the student.
  const studentId = added?.studentId ?? a.studentId;
  if (a.status === "accepted" && studentId) {
    return (
      <div className="mt-3 text-sm text-ink-2">
        {added && <Alert tone="success">{t(added.invitationSent ? "appMore.add.done" : "appMore.add.done.noMail")}</Alert>}
        <p className="mt-1">{t("appMore.student.lead")} <Link href={`/admin/students/${encodeURIComponent(studentId)}`} className={linkCls}>{t("appMore.student.link")}</Link></p>
      </div>
    );
  }
  if (a.status !== "waiting") return null;

  return (
    <div className="mt-3">
      {isOnList(a) && a.listedAt && <p className="text-sm font-semibold text-ink">{t("appMore.listed.since", { date: dayLabel(a.listedAt, dateLocaleOf(locale)) })}</p>}
      {error && <div className="mt-2"><Alert tone="error">{error}</Alert></div>}
      {doing ? (
        <ConfirmAsk
          id={`app-more-${a.id}`} busy={busy} onYes={act} onNo={close} disabled={doing === "add" && studentNumber.trim().length < 3}
          question={t(doing === "list" ? "appMore.list.confirm" : "appMore.add.confirm", { name: a.fullName })} note={t(doing === "list" ? "appMore.list.note" : "appMore.add.note")}
          yes={t(doing === "list" ? "appMore.list.yes" : "appMore.add.yes")}
        >
          {doing === "add" && (
            <div className="mt-3">
              <label htmlFor={`app-student-id-${a.id}`} className="mb-1.5 block text-sm font-medium text-ink">{t("appMore.add.studentId")}</label>
              <input id={`app-student-id-${a.id}`} autoFocus value={studentNumber} onChange={(e) => setStudentNumber(e.target.value)} maxLength={20} autoComplete="off" className={inputCls} />
            </div>
          )}
          <div className="mt-3">
            <label htmlFor={`app-more-text-${a.id}`} className="mb-1.5 block text-sm font-medium text-ink">{t("appMore.text")}</label>
            <textarea id={`app-more-text-${a.id}`} autoFocus={doing === "list"} value={text} onChange={(e) => setText(e.target.value)} rows={2} maxLength={APPLICATION_ANSWER_MAX} className={cx(inputCls, "resize-y")} />
          </div>
        </ConfirmAsk>
      ) : (
        <div className="mt-2 flex flex-wrap gap-2">
          <button type="button" className={btn.secondary} disabled={busy} onClick={() => { setDoing("add"); setError(null); }}>{t("appMore.add")}</button>
          {!isOnList(a) && <button type="button" className={btn.secondary} disabled={busy} onClick={() => { setDoing("list"); setError(null); }}>{t("appMore.list")}</button>}
        </div>
      )}
    </div>
  );
}

/**
 * For the applicant, under the answer read with the code: that the
 * application is on the waiting list, and "Withdraw my application" while
 * it still waits. The withdrawal is asked first and cannot be undone.
 */
export function ApplicantMore({ answer, code, onChanged }: { answer: ApplicationAnswer; code: string; onChanged: (next: ApplicationAnswer) => void }) {
  const { t, locale } = useWords();
  const dates = dateLocaleOf(locale);
  const [asking, setAsking] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const withdraw = async () => {
    setBusy(true);
    setError(null);
    try {
      const done = await withdrawRoomApplication(code);
      onChanged({ ...answer, status: "withdrawn", withdrawnAt: done.withdrawnAt });
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
      setAsking(false);
    }
  };
  return (
    <>
      {isOnList(answer) && answer.listedAt && <p className="mt-3 text-sm font-semibold text-ink">{t("appMore.applicant.listed", { date: dayLabel(answer.listedAt, dates) })}</p>}
      {answer.withdrawnAt && <p className="mt-3 text-sm text-ink-2">{t("appMore.applicant.withdrawnOn", { date: dayLabel(answer.withdrawnAt, dates) })}</p>}
      {error && <div className="mt-3"><Alert tone="error">{error}</Alert></div>}
      {!withdrawProblem(answer) && (asking ? (
        <ConfirmAsk id="apply-withdraw" busy={busy} onYes={withdraw} onNo={() => setAsking(false)} question={t("appMore.withdraw.confirm")} note={t("appMore.withdraw.note")} yes={t("appMore.withdraw.yes")} />
      ) : (
        <button type="button" className={cx(btn.secondary, "mt-3")} disabled={busy} onClick={() => setAsking(true)}>{t("appMore.withdraw")}</button>
      ))}
    </>
  );
}
