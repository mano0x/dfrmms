"use client";
import { useState } from "react";
import Link from "next/link";
import { today } from "@/lib/accommodation";
import {
  APPLICATION_EMAIL_MAX, APPLICATION_MAX_DAYS_AHEAD, APPLICATION_MESSAGE_MAX, APPLICATION_NAME_MAX, APPLICATION_NAME_MIN, normaliseCode, type DormitoryChoice,
} from "@/lib/applications";
import { readApplicationAnswer, sendRoomApplication, type ApplicationAnswer } from "@/lib/applications-client";
import { useWords } from "@/lib/LanguageContext";
import { dateLocaleOf } from "@/lib/locale";
import { errorMessage } from "@/lib/reports";
import { dayLabel } from "@/lib/students";
import { PublicPage } from "@/components/PublicPage";
import { ApplicantMore } from "@/components/ApplicationMore";
import { Alert, Spinner, btn, cx, inputCls } from "@/components/ui";

const labelCls = "mb-1.5 block text-sm font-medium text-ink";
const hintCls = "mt-1 text-xs text-ink-2";
const linkCls = "inline-flex min-h-11 items-center text-sm font-medium text-ink underline underline-offset-4 focus:outline-none focus-visible:ring-4 focus-visible:ring-ring";

const lastDay = (): string => {
  const date = new Date(`${today()}T00:00:00.000Z`);
  date.setUTCDate(date.getUTCDate() + APPLICATION_MAX_DAYS_AHEAD);
  return date.toISOString().slice(0, 10);
};

/**
 * "Apply for a room", as anybody sees it without signing in: the form, and
 * under it the place to read the answer of the office with the code.
 *
 * Sending first asks, because an application cannot be changed afterwards.
 * The server checks every field again, takes nothing but the fields of the
 * form, and limits how many forms it takes (lib/server/applications.ts).
 * No account is made here. The code is shown once and is kept nowhere in
 * the browser: not in the address of the page and not in its storage.
 */
export default function ApplyScreen({ dormitories }: { dormitories: DormitoryChoice[] }) {
  const { t, locale } = useWords();
  const dates = dateLocaleOf(locale);
  const [fullName, setFullName] = useState("");
  const [email, setEmail] = useState("");
  const [phone, setPhone] = useState("");
  const [dormitoryId, setDormitoryId] = useState("");
  const [moveInDate, setMoveInDate] = useState("");
  const [message, setMessage] = useState("");
  const [privacyRead, setPrivacyRead] = useState(false);
  const [asking, setAsking] = useState(false);
  const [busy, setBusy] = useState(false);
  const [sendError, setSendError] = useState<string | null>(null);
  const [sentCode, setSentCode] = useState<string | null>(null);

  const [code, setCode] = useState("");
  const [checking, setChecking] = useState(false);
  const [checkError, setCheckError] = useState<string | null>(null);
  const [answer, setAnswer] = useState<ApplicationAnswer | null>(null);
  // The code the shown answer was read with: a withdrawal uses this one, whatever is typed into the field afterwards.
  const [readCode, setReadCode] = useState("");

  const ready = fullName.trim().length >= APPLICATION_NAME_MIN && email.trim().length > 0 && moveInDate !== "" && privacyRead;

  const send = async () => {
    setBusy(true);
    setSendError(null);
    try {
      const result = await sendRoomApplication({ fullName, email, phone, dormitoryId, moveInDate, message, language: locale === "lt" ? "lt" : "en", privacyRead });
      setSentCode(result.code);
      setFullName(""); setEmail(""); setPhone(""); setDormitoryId(""); setMoveInDate(""); setMessage(""); setPrivacyRead(false);
    } catch (err) {
      setSendError(errorMessage(err, t("apply.error.send")));
    } finally {
      setBusy(false);
      setAsking(false);
    }
  };

  const check = async () => {
    setCheckError(null);
    setAnswer(null);
    if (!normaliseCode(code)) {
      setCheckError(t("apply.check.badCode"));
      return;
    }
    setChecking(true);
    try {
      setAnswer(await readApplicationAnswer(code));
      setReadCode(code);
    } catch (err) {
      setCheckError(errorMessage(err, t("apply.error.check")));
    } finally {
      setChecking(false);
    }
  };

  return (
    <PublicPage title={t("apply.title")} lead={t("apply.lead")}>
      {sentCode ? (
        <section aria-labelledby="apply-sent" className="mt-6 rounded-xl border-2 border-ink bg-surface p-5 sm:p-6" role="status">
          <h2 id="apply-sent" className="text-lg font-bold tracking-tight text-ink">{t("apply.sent.title")}</h2>
          <p className="mt-2 text-sm leading-6 text-ink-2">{t("apply.sent.codeIs")}</p>
          <p className="mt-2 break-all font-mono text-2xl font-bold tracking-wider text-ink">{sentCode}</p>
          <p className="mt-3 text-sm font-semibold leading-6 text-ink">{t("apply.sent.keep")}</p>
          <p className="mt-1 text-sm leading-6 text-ink-2">{t("apply.sent.next")}</p>
          <div className="mt-4 flex flex-wrap gap-2">
            <button type="button" className={btn.primary} onClick={() => { setCode(sentCode); setSentCode(null); setAnswer(null); setCheckError(null); }}>{t("apply.sent.done")}</button>
          </div>
        </section>
      ) : (
        <section aria-labelledby="apply-form" className="mt-6 rounded-xl border border-line bg-surface p-5 sm:p-6">
          <h2 id="apply-form" className="text-lg font-bold tracking-tight text-ink">{t("apply.form.title")}</h2>
          <p className="mt-1 text-sm leading-6 text-ink-2">{t("apply.form.lead")}</p>
          <form
            className="mt-4 space-y-4"
            onSubmit={(e) => {
              e.preventDefault();
              if (ready && !busy) setAsking(true);
            }}
          >
            <div>
              <label htmlFor="apply-name" className={labelCls}>{t("apply.name")}</label>
              <input id="apply-name" type="text" autoComplete="name" required minLength={APPLICATION_NAME_MIN} maxLength={APPLICATION_NAME_MAX} value={fullName} className={inputCls} onChange={(e) => { setFullName(e.target.value); setAsking(false); }} />
            </div>
            <div>
              <label htmlFor="apply-email" className={labelCls}>{t("apply.email")}</label>
              <input id="apply-email" type="email" autoComplete="email" required maxLength={APPLICATION_EMAIL_MAX} value={email} className={inputCls} aria-describedby="apply-email-hint" onChange={(e) => { setEmail(e.target.value); setAsking(false); }} />
              <p id="apply-email-hint" className={hintCls}>{t("apply.email.hint")}</p>
            </div>
            <div>
              <label htmlFor="apply-phone" className={labelCls}>{t("apply.phone")}</label>
              <input id="apply-phone" type="tel" autoComplete="tel" maxLength={24} value={phone} className={inputCls} onChange={(e) => { setPhone(e.target.value); setAsking(false); }} />
            </div>
            <div>
              <label htmlFor="apply-dormitory" className={labelCls}>{t("apply.dormitory")}</label>
              <select id="apply-dormitory" value={dormitoryId} className={inputCls} onChange={(e) => { setDormitoryId(e.target.value); setAsking(false); }}>
                <option value="">{t("apply.dormitory.any")}</option>
                {dormitories.map((one) => <option key={one.id} value={one.id}>{one.name}</option>)}
              </select>
            </div>
            <div>
              <label htmlFor="apply-day" className={labelCls}>{t("apply.day")}</label>
              <input id="apply-day" type="date" required min={today()} max={lastDay()} value={moveInDate} className={inputCls} onChange={(e) => { setMoveInDate(e.target.value); setAsking(false); }} />
            </div>
            <div>
              <label htmlFor="apply-message" className={labelCls}>{t("apply.message")}</label>
              <textarea id="apply-message" rows={4} maxLength={APPLICATION_MESSAGE_MAX} value={message} className={cx(inputCls, "resize-y")} aria-describedby="apply-message-hint" onChange={(e) => { setMessage(e.target.value); setAsking(false); }} />
              <p id="apply-message-hint" className={hintCls}>{t("apply.message.hint", { count: message.length, max: APPLICATION_MESSAGE_MAX })}</p>
            </div>
            <div>
              <label htmlFor="apply-privacy" className="flex min-h-11 items-start gap-3 text-sm leading-6 text-ink">
                <input id="apply-privacy" type="checkbox" required checked={privacyRead} className="mt-1 h-5 w-5 shrink-0 accent-black" onChange={(e) => { setPrivacyRead(e.target.checked); setAsking(false); }} />
                <span>{t("apply.privacy")}</span>
              </label>
              <Link href="/privacy" className={linkCls}>{t("public.privacy")}</Link>
            </div>

            {sendError && <Alert tone="error">{sendError}</Alert>}

            {!asking ? (
              <button type="submit" className={btn.primary} disabled={busy || !ready}>{t("apply.send")}</button>
            ) : (
              <div role="alertdialog" aria-labelledby="apply-confirm" className="rounded-lg border-2 border-ink p-3">
                <p id="apply-confirm" className="text-sm font-semibold text-ink">{t("apply.confirm")}</p>
                <p className="mt-1 text-xs text-ink-2">{t("apply.confirm.note")}</p>
                <div className="mt-3 flex flex-wrap gap-2">
                  <button type="button" autoFocus className={btn.primary} disabled={busy} onClick={send}>{busy ? <Spinner /> : t("apply.confirm.yes")}</button>
                  <button type="button" className={btn.ghost} disabled={busy} onClick={() => setAsking(false)}>{t("queue.confirm.cancel")}</button>
                </div>
              </div>
            )}
          </form>
        </section>
      )}

      <section aria-labelledby="apply-check" className="mt-8 rounded-xl border border-line bg-surface p-5 sm:p-6">
        <h2 id="apply-check" className="text-lg font-bold tracking-tight text-ink">{t("apply.check.title")}</h2>
        <p className="mt-1 text-sm leading-6 text-ink-2">{t("apply.check.lead")}</p>
        <form
          className="mt-4"
          onSubmit={(e) => {
            e.preventDefault();
            if (!checking) check();
          }}
        >
          <label htmlFor="apply-code" className={labelCls}>{t("apply.check.code")}</label>
          <input id="apply-code" type="text" autoComplete="off" spellCheck={false} maxLength={20} value={code} className={cx(inputCls, "font-mono uppercase tracking-wider")} onChange={(e) => { setCode(e.target.value); setCheckError(null); }} />
          <button type="submit" className={cx(btn.secondary, "mt-3")} disabled={checking || code.trim() === ""}>{checking ? <Spinner /> : t("apply.check.show")}</button>
        </form>

        {checkError && <div className="mt-4"><Alert tone="error">{checkError}</Alert></div>}

        {answer && (
          <div className="mt-4 rounded-lg border-2 border-ink p-4" role="status">
            <p className="text-base font-bold text-ink">{t(`apply.status.${answer.status}`)}</p>
            <dl className="mt-2 space-y-1 text-sm text-ink-2">
              <div className="flex flex-wrap gap-x-2"><dt className="font-medium text-ink">{t("apply.answer.sent")}</dt><dd>{dayLabel(answer.sentAt, dates)}</dd></div>
              <div className="flex flex-wrap gap-x-2"><dt className="font-medium text-ink">{t("apply.dormitory")}</dt><dd>{answer.dormitoryName ?? t("apply.dormitory.any")}</dd></div>
              <div className="flex flex-wrap gap-x-2"><dt className="font-medium text-ink">{t("apply.day")}</dt><dd>{dayLabel(answer.moveInDate, dates)}</dd></div>
              {answer.decidedAt && <div className="flex flex-wrap gap-x-2"><dt className="font-medium text-ink">{t("apply.answer.decided")}</dt><dd>{dayLabel(answer.decidedAt, dates)}</dd></div>}
            </dl>
            {answer.answer && (
              <div className="mt-3 rounded-lg border border-line-strong bg-surface-2 p-3">
                <p className="text-sm font-semibold text-ink">{t("apply.answer.title")}</p>
                <p className="mt-1 whitespace-pre-wrap break-words text-sm text-ink">{answer.answer}</p>
              </div>
            )}
            <p className="mt-3 text-sm leading-6 text-ink-2">{t(`apply.status.${answer.status}.note`)}</p>
            {/* Since 11 December 2026: the waiting list, and "Withdraw my application" while it still waits. */}
            <ApplicantMore answer={answer} code={readCode} onChanged={setAnswer} />
          </div>
        )}
      </section>
    </PublicPage>
  );
}
