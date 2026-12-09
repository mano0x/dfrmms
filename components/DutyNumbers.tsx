"use client";
import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { DUTY_PHONE_MAX, dutyPhoneSchema } from "@/lib/emergency";
import { fetchDutyPhones, saveDutyPhone, type DutyPhoneForAdmin } from "@/lib/emergency-client";
import { useWords } from "@/lib/LanguageContext";
import { dateLocaleOf } from "@/lib/locale";
import { momentLabel } from "@/lib/queue-words";
import { errorMessage } from "@/lib/reports";
import { ConfirmAsk } from "@/components/ConfirmAsk";
import { Alert, Card, Spinner, btn, inputCls } from "@/components/ui";

const linkCls = "inline-flex min-h-11 items-center font-medium text-ink underline underline-offset-4";

/**
 * The duty telephone number of each dormitory, as the administrator sets it
 * (Group E of the order of 2026-12-07, item 21). The number is shown on the
 * page "Emergency help" and on the poster, which anybody can open without
 * signing in, so saving first asks; the server checks the role and the
 * number again and writes the change to the security event log
 * (lib/server/emergency.ts). An empty field takes the number off the page.
 */
export function DutyNumbersEditor() {
  const { t, locale } = useWords();
  const dates = dateLocaleOf(locale);
  const [rows, setRows] = useState<DutyPhoneForAdmin[] | null>(null);
  const [typed, setTyped] = useState<Record<string, string>>({});
  const [loadError, setLoadError] = useState(false);
  const [asking, setAsking] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<{ tone: "success" | "error"; text: string } | null>(null);

  const load = useCallback(() => fetchDutyPhones().then((list) => { setRows(list); setLoadError(false); }).catch(() => setLoadError(true)), []);
  useEffect(() => {
    load();
  }, [load]);

  const valueOf = (row: DutyPhoneForAdmin) => typed[row.dormitoryId] ?? row.phone ?? "";
  const save = async (row: DutyPhoneForAdmin) => {
    setBusy(true);
    setNote(null);
    try {
      const saved = await saveDutyPhone(row.dormitoryId, valueOf(row).trim());
      setRows((list) => (list ?? []).map((r) => (r.dormitoryId === saved.dormitoryId ? saved : r)));
      setTyped((all) => { const rest = { ...all }; delete rest[row.dormitoryId]; return rest; });
      setNote({ tone: "success", text: t("duty.done") });
    } catch (err) {
      setNote({ tone: "error", text: errorMessage(err) });
    } finally {
      setBusy(false);
      setAsking(null);
    }
  };

  return (
    <section aria-labelledby="duty-numbers" className="mt-10">
      <h2 id="duty-numbers" className="text-base font-semibold text-ink">{t("duty.title")}</h2>
      <p className="mt-1 max-w-3xl text-sm text-ink-2">{t("duty.lead")}</p>
      <p className="mt-1 flex flex-wrap gap-x-6 text-sm">
        <Link href="/emergency" className={linkCls}>{t("duty.open")}</Link>
        <Link href="/poster" className={linkCls}>{t("duty.poster")}</Link>
      </p>
      {note && <div className="mt-3" role="status"><Alert tone={note.tone}>{note.text}</Alert></div>}
      {loadError && <div className="mt-3"><Alert tone="error">{t("duty.loadError")}</Alert></div>}
      {!rows ? (
        !loadError && <p className="mt-3 flex items-center gap-2 text-sm text-ink-2"><Spinner /> {t("duty.loading")}</p>
      ) : (
        <ul className="mt-4 grid gap-4 lg:grid-cols-2">
          {rows.map((row) => {
            const value = valueOf(row);
            const checked = dutyPhoneSchema.safeParse({ phone: value });
            const changed = value.trim() !== (row.phone ?? "");
            const problem = !checked.success && value.trim() ? checked.error.issues[0]?.message ?? null : null;
            return (
              <li key={row.dormitoryId}>
                <Card className="p-4 sm:p-5">
                  <label htmlFor={`duty-${row.dormitoryId}`} className="mb-1.5 block text-sm font-medium text-ink">{t("duty.field", { dormitory: row.dormitoryName })}</label>
                  <input
                    id={`duty-${row.dormitoryId}`} type="tel" inputMode="tel" autoComplete="off" value={value} maxLength={DUTY_PHONE_MAX} className={inputCls}
                    aria-describedby={`duty-hint-${row.dormitoryId}`}
                    onChange={(e) => { setTyped((all) => ({ ...all, [row.dormitoryId]: e.target.value })); setAsking(null); }}
                  />
                  <p id={`duty-hint-${row.dormitoryId}`} className="mt-1 text-xs text-ink-2">{t("duty.field.hint")}</p>
                  {problem && <p role="alert" className="mt-1 text-sm font-medium text-ink">{problem}</p>}
                  <p className="mt-2 text-xs text-muted">{row.setAt ? t("duty.set", { date: momentLabel(row.setAt, dates), name: row.setByName ?? "—" }) : t("duty.none")}</p>
                  {asking !== row.dormitoryId ? (
                    <button type="button" className={`${btn.secondary} mt-3`} disabled={busy || !changed || !checked.success} onClick={() => { setNote(null); setAsking(row.dormitoryId); }}>{t("duty.save")}</button>
                  ) : (
                    <ConfirmAsk
                      id={`duty-confirm-${row.dormitoryId}`}
                      question={value.trim() ? t("duty.confirm.set", { phone: value.trim(), dormitory: row.dormitoryName }) : t("duty.confirm.remove", { dormitory: row.dormitoryName })}
                      note={t("duty.confirm.note")}
                      yes={t("duty.yes")}
                      busy={busy}
                      onYes={() => save(row)}
                      onNo={() => setAsking(null)}
                    />
                  )}
                </Card>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
