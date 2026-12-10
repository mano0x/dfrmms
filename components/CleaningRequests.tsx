"use client";
import { useCallback, useEffect, useState } from "react";
import { ConfirmAsk } from "@/components/ConfirmAsk";
import { ANSWER_MAX, ANSWER_MIN, SUPPLIES_MAX, SUPPLIES_MIN, type MyCleaningRequest } from "@/lib/cleaning-requests";
import { answerCleaningRequest, fetchMyCleaning, fetchOfficeCleaningRequests, sendCleaningRequest, type MyCleaning, type OfficeCleaningRequest } from "@/lib/cleaning-requests-client";
import { areaName } from "@/lib/cleaning";
import { useWords } from "@/lib/LanguageContext";
import { dateLocaleOf } from "@/lib/locale";
import { momentLabel } from "@/lib/queue-words";
import { errorMessage } from "@/lib/reports";
import { Alert, Card, Field, btn, cx, inputCls, selectCls } from "@/components/ui";

type Note = { tone: "success" | "error"; text: string } | null;

/** One request with its state and answer, the same for its author and the office. */
export function RequestLine({ request, extra }: { request: MyCleaningRequest; extra?: string }) {
  const { t, messages, locale } = useWords();
  const dates = dateLocaleOf(locale);
  return (
    <>
      <div className="flex flex-wrap items-start justify-between gap-2">
        <p className="min-w-0 break-words text-sm font-semibold text-ink">
          {extra ? `${extra} · ` : ""}{request.area ? areaName(request.area, messages) : t(request.kind === "supplies" ? "cleaningReq.supplies" : "cleaningReq.complaint")}{request.dormitory ? ` · ${request.dormitory}` : ""}
        </p>
        <span className="rounded-full border border-ink px-2.5 py-0.5 text-xs font-semibold text-ink">{t(`cleaningReq.status.${request.status}`)}</span>
      </div>
      <p className="mt-1 text-xs text-muted">{momentLabel(request.createdAt, dates)}</p>
      <p className="mt-2 whitespace-pre-wrap break-words text-sm text-ink">{request.text}</p>
      {request.answer && <p className="mt-2 whitespace-pre-wrap break-words rounded-lg border-2 border-ink p-3 text-sm text-ink">{t("cleaningReq.answer", { answer: request.answer })}</p>}
    </>
  );
}

/**
 * The cleaner's form for supplies, on "My rounds" (Group G, item 31): the
 * dormitory, one where the cleaner has an area, and what is needed; and the
 * cleaner's own requests with the answers.
 */
export function SuppliesForm() {
  const { t } = useWords();
  const [mine, setMine] = useState<MyCleaning | null>(null);
  const [form, setForm] = useState({ dormitoryId: "", text: "" });
  const [asking, setAsking] = useState(false);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<Note>(null);
  const load = useCallback(() => fetchMyCleaning().then(setMine).catch(() => undefined), []);
  useEffect(() => {
    load();
  }, [load]);
  if (!mine || mine.dormitories.length === 0) return null;
  const dormitoryId = mine.dormitories.length === 1 ? mine.dormitories[0].id : form.dormitoryId;
  const ready = !!dormitoryId && form.text.trim().length >= SUPPLIES_MIN;
  const send = async () => {
    setBusy(true);
    setNote(null);
    try {
      await sendCleaningRequest({ dormitoryId, text: form.text.trim() });
      setForm({ dormitoryId: "", text: "" });
      setNote({ tone: "success", text: t("cleaningReq.supplies.done") });
      await load();
    } catch (err) {
      setNote({ tone: "error", text: errorMessage(err) });
    } finally {
      setBusy(false);
      setAsking(false);
    }
  };
  return (
    <section aria-labelledby="supplies" className="mt-8">
      <h2 id="supplies" className="mb-3 text-base font-semibold text-ink">{t("cleaningReq.supplies.title")}</h2>
      {note && <div className="mb-3"><Alert tone={note.tone}>{note.text}</Alert></div>}
      <Card className="p-4 sm:p-5">
        <form className="grid gap-4" onSubmit={(e) => { e.preventDefault(); if (ready && !busy) setAsking(true); }}>
          {mine.dormitories.length > 1 && (
            <Field label={t("cleaningReq.dormitory")} required htmlFor="supplies-dormitory">
              <select id="supplies-dormitory" value={form.dormitoryId} onChange={(e) => { setForm((f) => ({ ...f, dormitoryId: e.target.value })); setAsking(false); }} className={selectCls}>
                <option value="">{t("cleaningReq.dormitory.choose")}</option>
                {mine.dormitories.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
              </select>
            </Field>
          )}
          <Field label={t("cleaningReq.supplies.field")} required htmlFor="supplies-text" hint={t("cleaningReq.supplies.hint")}>
            <textarea id="supplies-text" value={form.text} onChange={(e) => { setForm((f) => ({ ...f, text: e.target.value })); setAsking(false); }} rows={2} maxLength={SUPPLIES_MAX} className={cx(inputCls, "resize-y")} />
          </Field>
          {asking ? (
            <ConfirmAsk id="supplies-confirm" busy={busy} onYes={send} onNo={() => setAsking(false)} question={t("cleaningReq.supplies.confirm")} note={t("cleaningReq.supplies.note")} yes={t("cleaningReq.supplies.yes")} />
          ) : (
            <button type="submit" className={btn.primary} disabled={busy || !ready}>{t("cleaningReq.supplies.send")}</button>
          )}
        </form>
      </Card>
      {mine.mine.length > 0 && (
        <ul className="mt-4 space-y-3">
          {mine.mine.map((r) => <li key={r.id}><Card className="p-4"><RequestLine request={r} /></Card></li>)}
        </ul>
      )}
    </section>
  );
}

/**
 * The complaints and requests for supplies on the administrator's Cleaning
 * page (Group G, item 31): the open ones first. Each is answered once, as
 * done with an answer or refused with a reason, after a question.
 */
export function OfficeCleaningRequests() {
  const { t } = useWords();
  const [requests, setRequests] = useState<OfficeCleaningRequest[] | null>(null);
  const [asking, setAsking] = useState<{ id: string; status: "done" | "refused" } | null>(null);
  const [answer, setAnswer] = useState("");
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<Note>(null);
  const load = useCallback(() => fetchOfficeCleaningRequests().then((a) => setRequests(a.requests)).catch(() => setNote({ tone: "error", text: t("cleaningReq.loadError") })), [t]);
  useEffect(() => {
    load();
  }, [load]);
  const act = async () => {
    if (!asking) return;
    setBusy(true);
    setNote(null);
    try {
      await answerCleaningRequest(asking.id, asking.status, answer.trim());
      setNote({ tone: "success", text: t("cleaningReq.answered") });
    } catch (err) {
      setNote({ tone: "error", text: errorMessage(err) });
    } finally {
      await load();
      setBusy(false);
      setAsking(null);
      setAnswer("");
    }
  };
  const open = (requests ?? []).filter((r) => r.status === "open");
  const answered = (requests ?? []).filter((r) => r.status !== "open");
  return (
    <section aria-labelledby="cleaning-requests" className="mt-10">
      <h2 id="cleaning-requests" className="mb-1 text-lg font-semibold text-ink">{t("cleaningReq.office.title", { count: open.length })}</h2>
      <p className="mb-4 text-sm text-ink-2">{t("cleaningReq.office.lead")}</p>
      {note && <div className="mb-4"><Alert tone={note.tone}>{note.text}</Alert></div>}
      {requests && requests.length === 0 && <p className="text-sm text-ink-2">{t("cleaningReq.office.none")}</p>}
      <ul className="space-y-3">
        {[...open, ...answered].map((r) => (
          <li key={r.id}>
            <Card className={cx("p-4 sm:p-5", r.status === "open" && "border-2 border-ink")}>
              <RequestLine request={r} extra={`${t(r.kind === "supplies" ? "cleaningReq.supplies" : "cleaningReq.complaint")}: ${r.author ?? t("cleaningReq.unknown")}`} />
              {r.status === "open" && (asking?.id === r.id ? (
                <ConfirmAsk
                  id={`cleaning-ask-${r.id}`} busy={busy} onYes={act} onNo={() => { setAsking(null); setAnswer(""); }} disabled={answer.trim().length < ANSWER_MIN}
                  question={t(asking.status === "done" ? "cleaningReq.done.confirm" : "cleaningReq.refuse.confirm")} note={t("cleaningReq.answer.note")} yes={t(asking.status === "done" ? "cleaningReq.done.yes" : "cleaningReq.refuse.yes")}
                >
                  <div className="mt-3">
                    <label htmlFor={`cleaning-answer-${r.id}`} className="mb-1.5 block text-sm font-medium text-ink">{t("cleaningReq.answer.field")}</label>
                    <textarea id={`cleaning-answer-${r.id}`} autoFocus value={answer} onChange={(e) => setAnswer(e.target.value)} rows={2} maxLength={ANSWER_MAX} className={cx(inputCls, "resize-y")} />
                  </div>
                </ConfirmAsk>
              ) : (
                <div className="mt-3 flex flex-wrap gap-2">
                  <button type="button" className={btn.primary} disabled={busy} onClick={() => setAsking({ id: r.id, status: "done" })}>{t("cleaningReq.done")}</button>
                  <button type="button" className={btn.secondary} disabled={busy} onClick={() => setAsking({ id: r.id, status: "refused" })}>{t("cleaningReq.refuse")}</button>
                </div>
              ))}
            </Card>
          </li>
        ))}
      </ul>
    </section>
  );
}
