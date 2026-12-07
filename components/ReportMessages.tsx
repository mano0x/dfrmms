"use client";
import { useCallback, useEffect, useState } from "react";
import { useWords } from "@/lib/LanguageContext";
import { dateLocaleOf } from "@/lib/locale";
import { momentLabel } from "@/lib/queue-words";
import { MESSAGE_MAX_LENGTH, MESSAGE_READERS, type MessageSide } from "@/lib/report-messages";
import { errorMessage, fetchMessages, sendMessage, type MessageThread, type ReportMessage } from "@/lib/reports";
import { Alert, Spinner, btn, cx, inputCls } from "@/components/ui";

/**
 * The messages about one report, and the box to write one. Used on the
 * student's own report and in the administrator's panel of the reports
 * queue; `reader` says which of the two this is and only chooses the words.
 * Who may read and write is decided by the server (lib/report-messages.ts).
 *
 * A message cannot be changed or removed, so the box says so before it is
 * sent. With `confirm` (the administrator's panel, where nothing changes
 * with one click) sending first asks "Yes, send it".
 *
 * Every message says who wrote it by role. Under the box the page says who
 * reads the messages; the list is MESSAGE_READERS, which a unit test checks
 * against the server's rule.
 *
 * There is no live connection: new messages appear when the box is opened
 * and with "Check for new messages". Give the component the report's ID as
 * its `key`, so that another report starts empty.
 */
export function ReportMessages({ reportId, reader, closed, confirm = false, idPrefix, onSent }: {
  reportId: string;
  reader: MessageSide;
  /** Whether the report is closed, as the page knows it. A closed report takes no messages. */
  closed: boolean;
  confirm?: boolean;
  /** Makes the ids of the fields unique on a page. */
  idPrefix: string;
  /** Called after a message was stored, with its time, so that the page can update its own copy of the report. */
  onSent?: (at: string) => void;
}) {
  const { t, locale } = useWords();
  const dates = dateLocaleOf(locale);
  const [thread, setThread] = useState<MessageThread | null>(null);
  const [failed, setFailed] = useState(false);
  const [checking, setChecking] = useState(false);
  const [text, setText] = useState("");
  const [asking, setAsking] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const load = useCallback(async () => {
    setChecking(true);
    try {
      setThread(await fetchMessages(reportId));
      setFailed(false);
    } catch {
      setFailed(true);
    } finally {
      setChecking(false);
    }
  }, [reportId]);

  useEffect(() => {
    let active = true;
    fetchMessages(reportId)
      .then((loaded) => {
        if (!active) return;
        setThread(loaded);
        setFailed(false);
      })
      .catch(() => active && setFailed(true));
    return () => {
      active = false;
    };
  }, [reportId]);

  const send = async () => {
    setBusy(true);
    setError("");
    try {
      const sent = await sendMessage(reportId, text);
      setThread((current) => (current ? { ...current, messages: [...current.messages, sent] } : { messages: [sent], closed: false, more: false }));
      setText("");
      onSent?.(sent.at);
    } catch (err) {
      setError(errorMessage(err, t("messages.sendFailed")));
    } finally {
      setBusy(false);
      setAsking(false);
    }
  };

  /** Who wrote a message, in the reader's words: always the role, and the name when the server gave one. A student never reads the name of the person at the office. */
  const author = (m: ReportMessage): string => {
    if (m.mine) return t("messages.you");
    const role = t(`messages.role.${m.writer}`);
    return m.author ? `${role}: ${m.author}` : role;
  };
  /** Who reads these messages, as one sentence. The reader's own place in the list is "you". */
  const readers = MESSAGE_READERS.map((who) => t(reader === "student" && who === "student" ? "messages.who.you" : `messages.who.${who}`));

  const isClosed = closed || thread?.closed === true;
  const typed = text.trim();
  const fieldId = `${idPrefix}-message`;

  return (
    <section aria-labelledby={`${idPrefix}-messages-title`}>
      <h3 id={`${idPrefix}-messages-title`} className="text-sm font-semibold text-ink">{t("messages.title")}</h3>
      <p className="mt-1 text-xs text-ink-2">{t(reader === "student" ? "messages.intro.student" : "messages.intro.admin")}</p>

      <div className="mt-3" aria-live="polite">
        {failed ? (
          <div className="flex flex-wrap items-center gap-3">
            <p className="text-sm font-medium text-ink">{t("messages.failed")}</p>
            <button type="button" className={btn.secondary} disabled={checking} onClick={load}>{t("messages.retry")}</button>
          </div>
        ) : thread === null ? (
          <p className="flex items-center gap-2 text-sm text-ink-2"><Spinner /> {t("messages.loading")}</p>
        ) : thread.messages.length === 0 ? (
          <p className="text-sm text-ink-2">{t("messages.empty")}</p>
        ) : (
          <>
            {thread.more && <p className="mb-2 text-xs text-ink-2">{t("messages.more", { count: thread.messages.length })}</p>}
            <ol aria-label={t("messages.list")} className="space-y-2">
              {thread.messages.map((m) => (
                <li key={m.id} className={cx("rounded-lg border px-3 py-2", m.mine ? "ml-6 border-ink bg-surface" : "mr-6 border-line bg-surface-2")}>
                  <p className="text-xs text-ink-2"><span className="font-semibold text-ink">{author(m)}</span> · {momentLabel(m.at, dates)}</p>
                  <p className="mt-1 whitespace-pre-wrap break-words text-sm leading-6 text-ink">{m.text}</p>
                </li>
              ))}
            </ol>
          </>
        )}
      </div>

      {thread !== null && !failed && (
        <button type="button" className={cx(btn.ghost, "mt-2")} disabled={checking} onClick={load}>
          {checking ? <Spinner /> : null} {t("messages.check")}
        </button>
      )}

      {isClosed ? (
        <>
          <p className="mt-3 text-sm text-ink-2">{t(reader === "student" ? "messages.closed.student" : "messages.closed.admin")}</p>
          <p className="mt-2 text-sm text-ink-2"><span className="font-semibold text-ink">{t("messages.who.title")}</span> {t("messages.who.list", { a: readers[0], b: readers[1], c: readers[2], d: readers[3] })}</p>
        </>
      ) : (
        <form
          className="mt-3"
          onSubmit={(e) => {
            e.preventDefault();
            if (!typed || busy) return;
            if (confirm) setAsking(true);
            else send();
          }}
        >
          <label htmlFor={fieldId} className="mb-1.5 block text-sm font-medium text-ink">{t(reader === "student" ? "messages.field.student" : "messages.field.admin")}</label>
          <textarea
            id={fieldId}
            value={text}
            onChange={(e) => {
              setText(e.target.value);
              setAsking(false);
            }}
            rows={3}
            maxLength={MESSAGE_MAX_LENGTH}
            placeholder={t(reader === "student" ? "messages.placeholder.student" : "messages.placeholder.admin")}
            aria-describedby={`${fieldId}-rule ${fieldId}-readers`}
            className={cx(inputCls, "resize-y")}
          />
          <p id={`${fieldId}-rule`} className="mt-1 text-xs text-ink-2">{t("messages.rule", { max: MESSAGE_MAX_LENGTH })} <span className="tabular-nums">{text.length} / {MESSAGE_MAX_LENGTH}</span></p>

          {/* Who reads what is written here: the same four as the server's rule (lib/report-messages.ts). */}
          <p id={`${fieldId}-readers`} className="mt-2 rounded-lg border border-line bg-surface-2 px-3 py-2 text-sm text-ink-2">
            <span className="font-semibold text-ink">{t("messages.who.title")}</span> {t("messages.who.list", { a: readers[0], b: readers[1], c: readers[2], d: readers[3] })}
          </p>

          {error && <div className="mt-3"><Alert tone="error">{error}</Alert></div>}

          {asking ? (
            <div role="alertdialog" aria-labelledby={`${fieldId}-confirm`} className="mt-3 rounded-lg border-2 border-ink p-3">
              <p id={`${fieldId}-confirm`} className="text-sm font-semibold text-ink">{t("messages.confirm")}</p>
              <p className="mt-1 text-xs text-ink-2">{t("messages.confirm.note")}</p>
              <div className="mt-3 flex flex-wrap gap-2">
                <button type="button" autoFocus className={btn.primary} disabled={busy} onClick={send}>{busy ? <Spinner /> : t("messages.confirm.yes")}</button>
                <button type="button" className={btn.ghost} disabled={busy} onClick={() => setAsking(false)}>{t("queue.confirm.cancel")}</button>
              </div>
            </div>
          ) : (
            <button type="submit" className={cx(reader === "student" ? btn.primary : btn.secondary, "mt-3 w-full sm:w-auto")} disabled={busy || !typed}>
              {busy ? <><Spinner /> {t("messages.sending")}</> : t("messages.send")}
            </button>
          )}
        </form>
      )}
    </section>
  );
}
