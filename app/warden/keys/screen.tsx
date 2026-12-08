"use client";
import { useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { ConfirmAsk } from "@/components/ConfirmAsk";
import { useAuth } from "@/lib/AuthContext";
import { useWords } from "@/lib/LanguageContext";
import type { KeyAction, KeyBedView, KeyEventType } from "@/lib/keys";
import { changeKey, fetchKeyBoard, type KeyBoard } from "@/lib/keys-client";
import { dateLocaleOf } from "@/lib/locale";
import type { MessageKey } from "@/lib/messages/en";
import { moneyLabel } from "@/lib/payments";
import { momentLabel } from "@/lib/queue-words";
import { errorMessage } from "@/lib/reports";
import { Alert, AppShell, Card, LoadingScreen, PageHeader, Spinner, btn, cx, selectCls } from "@/components/ui";

type Note = { tone: "success" | "error"; text: string } | null;
type Act = KeyAction["action"];
type Asking = { bedId: string; action: Act } | null;

const DONE: Record<Act, MessageKey> = { "hand-over": "keys.done.handed", "take-back": "keys.done.taken", replace: "keys.done.replaced" };
const EVENT_WORDS: Record<KeyEventType, MessageKey> = { "handed-over": "keys.event.handed", "taken-back": "keys.event.taken", replaced: "keys.event.replaced" };

/**
 * The warden's page "Keys" (Group D, item 12): every room and bed of the
 * warden's own dormitory with where its key is. A key at the office is
 * handed over to the student of that bed; a key with a student is taken
 * back, or replaced when it was lost. A replacement makes a fee for the
 * student, which the office handles on the Payments page.
 *
 * Every change first asks. The page sends the bed and the ID of a stay;
 * the server finds the student and checks everything again
 * (lib/server/keys.ts).
 */
export default function WardenKeysScreen() {
  const { user, role, loading, signOut } = useAuth();
  const router = useRouter();
  const { t, locale } = useWords();
  const dates = dateLocaleOf(locale);
  const [board, setBoard] = useState<KeyBoard | null>(null);
  const [loadError, setLoadError] = useState(false);
  const [chosen, setChosen] = useState<Record<string, string>>({});
  const [asking, setAsking] = useState<Asking>(null);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<Note>(null);

  useEffect(() => {
    if (!loading && (!user || role !== "warden")) router.push("/");
  }, [user, role, loading, router]);

  const signedIn = !!user && role === "warden";
  const load = useCallback(() => fetchKeyBoard().then((answer) => { setBoard(answer); setLoadError(false); }).catch(() => setLoadError(true)), []);
  useEffect(() => {
    if (signedIn) load();
  }, [signedIn, load]);

  if (loading || !user || role !== "warden") return <LoadingScreen label={t("keys.loading")} />;

  const fee = board ? moneyLabel(board.feeCents, dates) : "";
  /** The stay the key of this bed would go to: the one chosen, or the only one there is. */
  const receiverOf = (bed: KeyBedView) => bed.receivers.find((r) => r.allocationId === chosen[bed.bedId]) ?? (bed.receivers.length === 1 ? bed.receivers[0] : null);

  const act = async (bed: KeyBedView) => {
    if (!asking) return;
    setBusy(true);
    setNote(null);
    try {
      const receiver = receiverOf(bed);
      const body: KeyAction | null = asking.action === "hand-over" ? (receiver ? { action: "hand-over", bedId: bed.bedId, allocationId: receiver.allocationId } : null) : { action: asking.action, bedId: bed.bedId };
      if (body) {
        await changeKey(body);
        await load();
        setNote({ tone: "success", text: t(DONE[asking.action], { fee }) });
      }
    } catch (err) {
      setNote({ tone: "error", text: errorMessage(err) });
      await load();
    } finally {
      setBusy(false);
      setAsking(null);
    }
  };

  const bedRow = (roomNumber: string, bed: KeyBedView) => {
    const place = t("keys.place", { room: roomNumber, bed: bed.letter });
    const receiver = receiverOf(bed);
    const name = bed.holderName ?? t("keys.unknownStudent");
    const isAsking = asking?.bedId === bed.bedId;
    return (
      <li key={bed.bedId} className="border-t border-line py-3 first:border-t-0 first:pt-0 last:pb-0">
        <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
          <p className="text-sm font-semibold text-ink">{t("keys.bed", { bed: bed.letter })}</p>
          <p className={cx("text-sm", bed.withStudent ? "font-bold text-ink" : "text-ink-2")}>
            {bed.withStudent ? t("keys.state.student", { name, date: bed.since ? momentLabel(bed.since, dates) : "" }) : t("keys.state.office")}
            {bed.copy > 1 && <span className="font-normal text-ink-2"> · {t("keys.copy", { copy: bed.copy })}</span>}
          </p>
        </div>

        {isAsking && asking ? (
          <ConfirmAsk
            id={`key-ask-${bed.bedId}`} busy={busy} onYes={() => act(bed)} onNo={() => setAsking(null)}
            question={asking.action === "hand-over" ? t("keys.hand.confirm", { place, name: receiver?.name ?? t("keys.unknownStudent") }) : asking.action === "take-back" ? t("keys.take.confirm", { place, name }) : t("keys.replace.confirm", { place, name })}
            note={asking.action === "replace" ? t("keys.replace.note", { fee }) : undefined}
            yes={t(asking.action === "hand-over" ? "keys.hand.yes" : asking.action === "take-back" ? "keys.take.yes" : "keys.replace.yes")}
          />
        ) : bed.withStudent ? (
          <div className="mt-2 flex flex-wrap gap-2">
            <button type="button" className={btn.secondary} disabled={busy} onClick={() => { setNote(null); setAsking({ bedId: bed.bedId, action: "take-back" }); }}>{t("keys.take")}</button>
            <button type="button" className={btn.ghost} disabled={busy} onClick={() => { setNote(null); setAsking({ bedId: bed.bedId, action: "replace" }); }}>{t("keys.replace")}</button>
          </div>
        ) : bed.receivers.length === 0 ? (
          <p className="mt-1 text-xs text-ink-2">{t("keys.nobody")}</p>
        ) : (
          <div className="mt-2 flex flex-wrap items-center gap-2">
            {bed.receivers.length > 1 ? (
              <>
                <label htmlFor={`key-to-${bed.bedId}`} className="sr-only">{t("keys.hand.to", { place })}</label>
                <select id={`key-to-${bed.bedId}`} value={chosen[bed.bedId] ?? ""} onChange={(e) => setChosen((current) => ({ ...current, [bed.bedId]: e.target.value }))} className={cx(selectCls, "max-w-xs")}>
                  <option value="">{t("keys.hand.choose")}</option>
                  {bed.receivers.map((r) => <option key={r.allocationId} value={r.allocationId}>{r.name ?? t("keys.unknownStudent")}</option>)}
                </select>
              </>
            ) : (
              <p className="text-sm text-ink-2">{t("keys.hand.for", { name: bed.receivers[0].name ?? t("keys.unknownStudent") })}</p>
            )}
            <button type="button" className={btn.primary} disabled={busy || !receiver} onClick={() => { setNote(null); setAsking({ bedId: bed.bedId, action: "hand-over" }); }}>{t("keys.hand")}</button>
          </div>
        )}
      </li>
    );
  };

  return (
    <AppShell role="warden" name={user.name || user.email} onSignOut={() => signOut().then(() => router.push("/"))}>
      <PageHeader title={t("keys.title")} subtitle={board ? t("keys.lead", { dormitory: board.dormitory, fee }) : undefined} />

      {note && <div className="mb-5"><Alert tone={note.tone}>{note.text}</Alert></div>}
      {loadError && <div className="mb-5"><Alert tone="error">{t("keys.loadError")}</Alert></div>}

      {!board ? (
        !loadError && <p className="flex items-center gap-2 text-sm text-ink-2"><Spinner /> {t("keys.loading")}</p>
      ) : (
        <>
          <p className="mb-5 text-sm text-ink">{t("keys.summary", { students: board.withStudents, office: board.atOffice })}</p>
          {board.rooms.length === 0 ? (
            <Card className="px-6 py-12 text-center"><p className="font-semibold text-ink">{t("keys.empty")}</p></Card>
          ) : (
            <ul className="grid gap-4 lg:grid-cols-2">
              {board.rooms.map((room) => (
                <li key={room.roomId}>
                  <Card className="p-4 sm:p-5">
                    <h2 className="mb-3 text-base font-semibold text-ink">{t("keys.room", { room: room.number })}</h2>
                    <ul>{room.beds.map((bed) => bedRow(room.number, bed))}</ul>
                  </Card>
                </li>
              ))}
            </ul>
          )}

          <section aria-labelledby="keys-history" className="mt-8">
            <h2 id="keys-history" className="mb-3 text-base font-semibold text-ink">{t("keys.history")}</h2>
            {board.recent.length === 0 ? (
              <p className="text-sm text-ink-2">{t("keys.history.none")}</p>
            ) : (
              <Card className="p-4 sm:p-5">
                <ul className="space-y-2">
                  {board.recent.map((event) => (
                    <li key={event.id} className="text-sm text-ink">
                      <span className="text-ink-2">{momentLabel(event.at, dates)}</span>{" "}
                      {t(EVENT_WORDS[event.type], { place: event.place, name: event.studentName ?? t("keys.unknownStudent"), copy: event.copy })}
                    </li>
                  ))}
                </ul>
              </Card>
            )}
          </section>
        </>
      )}
    </AppShell>
  );
}
