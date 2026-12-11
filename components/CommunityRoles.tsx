"use client";
import { useCallback, useEffect, useState } from "react";
import { ConfirmAsk } from "@/components/ConfirmAsk";
import { COMMUNITY_ROLES, ROLE_REASON_MAX, ROLE_REASON_MIN, askProblem, type CommunityRole, type MyCommunityRole, type RoleAction } from "@/lib/community-roles";
import { askCommunityRole, decideCommunityRole, fetchMyCommunityRoles, fetchOfficeCommunityRoles, type OfficeCommunityRole } from "@/lib/community-roles-client";
import { useWords } from "@/lib/LanguageContext";
import { dateLocaleOf } from "@/lib/locale";
import { momentLabel } from "@/lib/queue-words";
import { errorMessage } from "@/lib/reports";
import { Alert, Card, Field, btn, cx, inputCls, selectCls } from "@/components/ui";

type Note = { tone: "success" | "error"; text: string } | null;

/** One request or role with its state and, when there is one, the reason. The same for the student and the office. */
function RoleLine({ role, extra }: { role: MyCommunityRole; extra?: string }) {
  const { t, locale } = useWords();
  return (
    <>
      <div className="flex flex-wrap items-start justify-between gap-2">
        <p className="min-w-0 break-words text-sm font-semibold text-ink">{extra ? `${extra} · ` : ""}{t(`roles.role.${role.role}`)}</p>
        <span className="rounded-full border border-ink px-2.5 py-0.5 text-xs font-semibold text-ink">{t(`roles.status.${role.status}`)}</span>
      </div>
      <p className="mt-1 text-xs text-muted">{t("roles.askedOn", { when: momentLabel(role.createdAt, dateLocaleOf(locale)) })}</p>
      {role.reason && <p className="mt-2 whitespace-pre-wrap break-words rounded-lg border-2 border-ink p-3 text-sm text-ink">{t("roles.reason", { reason: role.reason })}</p>}
    </>
  );
}

/**
 * Community roles on the student's "My profile" (docs/community-roles.md):
 * the roles the student holds or asked for, and a form to ask for one. The
 * request is sent after a question. What each role allows is said beside it.
 */
export function MyCommunityRoles() {
  const { t } = useWords();
  const [roles, setRoles] = useState<MyCommunityRole[] | null>(null);
  const [role, setRole] = useState<CommunityRole | "">("");
  const [asking, setAsking] = useState(false);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<Note>(null);
  const load = useCallback(() => fetchMyCommunityRoles().then((a) => setRoles(a.roles)).catch(() => undefined), []);
  useEffect(() => {
    load();
  }, [load]);
  if (!roles) return null;
  // The roles the student can still ask for: not one they hold, and not one that waits for an answer.
  const open = COMMUNITY_ROLES.filter((r) => !askProblem(r, roles));
  const send = async () => {
    if (!role) return;
    setBusy(true);
    setNote(null);
    try {
      await askCommunityRole(role);
      setRole("");
      setNote({ tone: "success", text: t("roles.ask.done") });
      await load();
    } catch (err) {
      setNote({ tone: "error", text: errorMessage(err) });
    } finally {
      setBusy(false);
      setAsking(false);
    }
  };
  return (
    <Card className="p-5">
      <h2 className="text-base font-semibold text-ink">{t("roles.title")}</h2>
      <p className="mt-1 text-sm text-ink-2">{t("roles.lead")}</p>
      {note && <div className="mt-3"><Alert tone={note.tone}>{note.text}</Alert></div>}
      {roles.length === 0 ? <p className="mt-3 text-sm text-muted">{t("roles.none")}</p> : (
        <ul className="mt-3 space-y-3">
          {roles.map((r) => <li key={r.id} className="rounded-lg border border-line-strong p-3"><RoleLine role={r} /></li>)}
        </ul>
      )}
      {open.length > 0 && (
        <form className="mt-4 grid gap-3" onSubmit={(e) => { e.preventDefault(); if (role && !busy) setAsking(true); }}>
          <Field label={t("roles.ask.field")} htmlFor="role-ask" hint={role ? t(`roles.allows.${role}`) : t("roles.ask.hint")}>
            <select id="role-ask" value={role} onChange={(e) => { setRole(e.target.value as CommunityRole | ""); setAsking(false); }} className={selectCls}>
              <option value="">{t("roles.ask.choose")}</option>
              {open.map((r) => <option key={r} value={r}>{t(`roles.role.${r}`)}</option>)}
            </select>
          </Field>
          {asking && role ? (
            <ConfirmAsk id="role-ask-confirm" busy={busy} onYes={send} onNo={() => setAsking(false)} question={t("roles.ask.confirm", { role: t(`roles.role.${role}`) })} note={t("roles.ask.note")} yes={t("roles.ask.yes")} />
          ) : (
            <button type="submit" className={cx(btn.secondary, "justify-self-start")} disabled={busy || !role}>{t("roles.ask.send")}</button>
          )}
        </form>
      )}
    </Card>
  );
}

/**
 * Community roles for the administrator, on "Student events": the requests
 * that wait first, then the roles that are held, then the newest answered
 * ones. A request is approved, or refused with a reason; a role that is held
 * is ended with a reason. Each after a question.
 */
export function OfficeCommunityRoles() {
  const { t } = useWords();
  const [roles, setRoles] = useState<OfficeCommunityRole[] | null>(null);
  const [asking, setAsking] = useState<{ id: string; action: RoleAction } | null>(null);
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<Note>(null);
  const load = useCallback(() => fetchOfficeCommunityRoles().then((a) => setRoles(a.roles)).catch(() => setNote({ tone: "error", text: t("roles.loadError") })), [t]);
  useEffect(() => {
    load();
  }, [load]);
  const act = async () => {
    if (!asking) return;
    setBusy(true);
    setNote(null);
    try {
      await decideCommunityRole(asking.id, asking.action, reason.trim());
      setNote({ tone: "success", text: t(`roles.done.${asking.action}`) });
    } catch (err) {
      setNote({ tone: "error", text: errorMessage(err) });
    } finally {
      await load();
      setBusy(false);
      setAsking(null);
      setReason("");
    }
  };
  const waiting = (roles ?? []).filter((r) => r.status === "asked");
  return (
    <section aria-labelledby="community-roles" className="mt-10">
      <h2 id="community-roles" className="mb-1 text-lg font-semibold text-ink">{t("roles.office.title", { count: waiting.length })}</h2>
      <p className="mb-4 text-sm text-ink-2">{t("roles.office.lead")}</p>
      {note && <div className="mb-4"><Alert tone={note.tone}>{note.text}</Alert></div>}
      {roles && roles.length === 0 && <p className="text-sm text-ink-2">{t("roles.office.none")}</p>}
      <ul className="space-y-3">
        {(roles ?? []).map((r) => {
          const needsReason = asking?.action !== "approve";
          return (
            <li key={r.id}>
              <Card className={cx("p-4 sm:p-5", r.status === "asked" && "border-2 border-ink")}>
                <RoleLine role={r} extra={r.student ?? t("roles.unknown")} />
                {(r.status === "asked" || r.status === "approved") && (asking?.id === r.id ? (
                  <ConfirmAsk
                    id={`role-ask-${r.id}`} busy={busy} onYes={act} onNo={() => { setAsking(null); setReason(""); }} disabled={needsReason && reason.trim().length < ROLE_REASON_MIN}
                    question={t(`roles.confirm.${asking.action}`, { role: t(`roles.role.${r.role}`) })} note={t(`roles.note.${asking.action}`)} yes={t(`roles.yes.${asking.action}`)}
                  >
                    {needsReason && (
                      <div className="mt-3">
                        <label htmlFor={`role-reason-${r.id}`} className="mb-1.5 block text-sm font-medium text-ink">{t("roles.reason.field")}</label>
                        <textarea id={`role-reason-${r.id}`} autoFocus value={reason} onChange={(e) => setReason(e.target.value)} rows={2} maxLength={ROLE_REASON_MAX} className={cx(inputCls, "resize-y")} />
                      </div>
                    )}
                  </ConfirmAsk>
                ) : (
                  <div className="mt-3 flex flex-wrap gap-2">
                    {r.status === "asked" ? (
                      <>
                        <button type="button" className={btn.primary} disabled={busy} onClick={() => setAsking({ id: r.id, action: "approve" })}>{t("roles.approve")}</button>
                        <button type="button" className={btn.secondary} disabled={busy} onClick={() => setAsking({ id: r.id, action: "refuse" })}>{t("roles.refuse")}</button>
                      </>
                    ) : (
                      <button type="button" className={btn.secondary} disabled={busy} onClick={() => setAsking({ id: r.id, action: "end" })}>{t("roles.end")}</button>
                    )}
                  </div>
                ))}
              </Card>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
