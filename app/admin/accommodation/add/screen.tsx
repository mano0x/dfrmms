"use client";
import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useAuth } from "@/lib/AuthContext";
import { MAX_ROOM_CAPACITY } from "@/lib/accommodation";
import { bedLetters } from "@/lib/bed-plan";
import { byUsualPlaces, roomNumbersInRange, usualPlaces } from "@/lib/beds";
import { useWords } from "@/lib/LanguageContext";
import { errorMessage } from "@/lib/reports";
import { addRoomRange, fetchAccommodation, saveRoom, type Accommodation } from "@/lib/rooms";
import { Alert, AppShell, Card, Field, Icon, LoadingScreen, Spinner, btn, cx, inputCls, selectCls } from "@/components/ui";

type Done =
  | { kind: "one"; number: string; dormitory: string; type: string; places: number }
  | { kind: "many"; dormitory: string; created: string[]; skipped: string[] };

const checkCls = "h-5 w-5 accent-black";
const choice = (on: boolean) =>
  cx("flex min-h-11 cursor-pointer flex-col justify-center rounded-lg border px-3.5 py-2.5 text-sm transition focus-within:ring-4 focus-within:ring-ring", on ? "border-2 border-ink bg-surface-2 text-ink" : "border-line text-ink-2 hover:border-line-strong");

/**
 * Add one room, or several rooms on one floor (Phase 2 of the upgrade),
 * laid out as in the owner's prototype (docs/prototype/admin,
 * "phase2-add-room"). The page shows the beds that will be created before
 * anything is sent. The server checks everything again and creates each room
 * together with its beds (lib/server/accommodation.ts).
 *
 * The room types are the ones the administrator manages; the number of beds
 * is filled in from the type and can be changed for a room that differs.
 */
export default function AddRoomScreen() {
  const { user, role, loading, signOut } = useAuth();
  const router = useRouter();
  const { t } = useWords();
  const [data, setData] = useState<Accommodation | null>(null);
  const [loadError, setLoadError] = useState("");
  const [mode, setMode] = useState<"one" | "several">("one");
  const [dormitoryId, setDormitoryId] = useState("");
  const [floor, setFloor] = useState("");
  const [number, setNumber] = useState("");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [typeId, setTypeId] = useState("");
  const [places, setPlaces] = useState("");
  const [bathroom, setBathroom] = useState(false);
  const [kitchen, setKitchen] = useState(false);
  const [underRepair, setUnderRepair] = useState(false);
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [done, setDone] = useState<Done | null>(null);

  useEffect(() => {
    if (!loading && (!user || role !== "admin")) router.push("/");
  }, [user, role, loading, router]);

  useEffect(() => {
    if (!user || role !== "admin") return;
    fetchAccommodation().then(setData).catch(() => setLoadError(t("rooms.loadError")));
  }, [user, role, t]);

  if (loading || !user || role !== "admin") return <LoadingScreen label={t("rooms.loading")} />;

  const dormitories = (data?.dormitories ?? []).filter((d) => d.active);
  /** The number of beds a room of this type usually has: from the rooms that exist, or from the name of the type. */
  const usual = (id: string, name: string) => usualPlaces(name, (data?.rooms ?? []).filter((room) => room.roomTypeId === id && room.status !== "closed").map((room) => room.capacity));
  const types = byUsualPlaces((data?.roomTypes ?? []).filter((type) => type.active), (type) => usual(type.id, type.name));
  const chooseType = (id: string, name: string) => {
    setTypeId(id);
    const suggested = usual(id, name);
    if (suggested) setPlaces(String(suggested));
  };
  const letters = bedLetters(Number(places));
  const range = mode === "several" && from.trim() && to.trim() ? roomNumbersInRange(from, to) : null;
  const floorValue = floor.trim() === "" ? null : Number(floor);
  const ready = !!dormitoryId && !!typeId && letters.length > 0 && (mode === "one" ? !!number.trim() : !!range && "numbers" in range);

  const reset = () => {
    setNumber("");
    setFrom("");
    setTo("");
    setNote("");
    setError("");
    setDone(null);
  };

  const submit = async () => {
    setBusy(true);
    setError("");
    const dormitory = dormitories.find((d) => d.id === dormitoryId)?.name ?? "";
    const type = types.find((x) => x.id === typeId)?.name ?? "";
    const capacity = Number(places);
    try {
      if (mode === "one") {
        await saveRoom(null, {
          dormitoryId, number, floor: floorValue, roomTypeId: typeId, capacity, active: true, status: underRepair ? "under-repair" : "available",
          ownBathroom: bathroom, ownKitchen: kitchen, note: note.trim() || null,
        });
        setDone({ kind: "one", number: number.trim(), dormitory, type, places: capacity });
      } else {
        const answer = await addRoomRange({ dormitoryId, from, to, floor: floorValue, roomTypeId: typeId, capacity, ownBathroom: bathroom, ownKitchen: kitchen, underRepair, note: note.trim() || null });
        setDone({ kind: "many", dormitory, created: answer.created, skipped: answer.skipped });
      }
      // The list is read again so the next room is checked against what exists now.
      fetchAccommodation().then(setData).catch(() => {});
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <AppShell role="admin" name={user.name || user.email} onSignOut={() => signOut().then(() => router.push("/"))}>
      <Link href="/admin/accommodation" className="inline-flex min-h-11 items-center text-sm font-medium text-ink-2 underline underline-offset-4 hover:text-ink">
        {t("rooms.back")}
      </Link>
      <h1 className="mt-2 text-2xl font-bold tracking-tight text-ink">{t("addroom.title")}</h1>
      <p className="mt-1 text-sm text-muted">{t("addroom.subtitle")}</p>

      {loadError && <div className="mt-5"><Alert tone="error">{loadError}</Alert></div>}

      <div className="mt-6 grid gap-5 lg:grid-cols-3">
        <Card className="p-5 sm:p-6 lg:col-span-2">
          {done ? (
            <div role="status">
              <div className="flex items-start gap-3">
                <span className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-ink text-on-brand"><Icon.Check width={18} height={18} /></span>
                <div className="min-w-0">
                  <h2 className="text-lg font-semibold text-ink">
                    {done.kind === "one"
                      ? t("addroom.done.one", { number: done.number, dormitory: done.dormitory })
                      : done.created.length
                        ? t("addroom.done.many", { dormitory: done.dormitory, count: done.created.length })
                        : t("addroom.done.none")}
                  </h2>
                  {done.kind === "one" && (
                    <p className="mt-1 text-sm text-ink-2">
                      {t("addroom.done.beds", { type: done.type, count: done.places, beds: bedLetters(done.places).map((letter) => `${done.number}-${letter}`).join(", ") })}
                    </p>
                  )}
                  {done.kind === "many" && done.created.length > 0 && <p className="mt-1 break-words text-sm text-ink-2">{t("addroom.done.numbers", { numbers: done.created.join(", ") })}</p>}
                  {done.kind === "many" && done.skipped.length > 0 && <p className="mt-1 break-words text-sm text-ink-2">{t("addroom.done.skipped", { numbers: done.skipped.join(", ") })}</p>}
                </div>
              </div>
              {(done.kind === "one" || done.created.length > 0) && (
                <ul className="mt-4 list-disc space-y-1 pl-5 text-sm text-ink-2">
                  <li>{t("addroom.done.list")}</li>
                  <li>{t("addroom.done.reports")}</li>
                </ul>
              )}
              <div className="mt-5 flex flex-wrap gap-2">
                <button type="button" className={btn.primary} onClick={reset} autoFocus>{t("addroom.done.another")}</button>
                <Link href="/admin/accommodation" className={btn.secondary}>{t("rooms.back")}</Link>
              </div>
            </div>
          ) : (
            <form className="space-y-5" onSubmit={(e) => { e.preventDefault(); if (ready && !busy) submit(); }}>
              <fieldset>
                <legend className="mb-1.5 text-sm font-medium text-ink-2">{t("rooms.add.how")}</legend>
                <div className="grid gap-2 sm:grid-cols-2">
                  {(["one", "several"] as const).map((value) => (
                    <label key={value} className={cx(choice(mode === value), "items-center text-center font-semibold")}>
                      <input type="radio" name="how-many" value={value} checked={mode === value} onChange={() => setMode(value)} className="sr-only" />
                      {value === "one" ? t("rooms.add.one") : t("rooms.add.range")}
                    </label>
                  ))}
                </div>
              </fieldset>

              <div className="grid gap-4 sm:grid-cols-2">
                <Field label={t("rooms.field.dormitory")} required htmlFor="add-dormitory">
                  <select id="add-dormitory" value={dormitoryId} onChange={(e) => setDormitoryId(e.target.value)} className={selectCls}>
                    <option value="">{t("addroom.selectDormitory")}</option>
                    {dormitories.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
                  </select>
                </Field>
                <Field label={t("rooms.field.floor")} htmlFor="add-floor">
                  <input id="add-floor" type="number" value={floor} onChange={(e) => setFloor(e.target.value)} min={-5} max={100} className={inputCls} />
                </Field>
              </div>

              {mode === "one" ? (
                <Field label={t("rooms.field.number")} required htmlFor="add-number">
                  <input id="add-number" value={number} onChange={(e) => setNumber(e.target.value)} maxLength={20} className={inputCls} />
                </Field>
              ) : (
                <div>
                  <div className="grid gap-4 sm:grid-cols-2">
                    <Field label={t("rooms.add.from")} required htmlFor="add-from">
                      <input id="add-from" inputMode="numeric" value={from} onChange={(e) => setFrom(e.target.value)} maxLength={6} className={inputCls} />
                    </Field>
                    <Field label={t("rooms.add.to")} required htmlFor="add-to">
                      <input id="add-to" inputMode="numeric" value={to} onChange={(e) => setTo(e.target.value)} maxLength={6} className={inputCls} />
                    </Field>
                  </div>
                  <p className="mt-1.5 text-xs text-muted">{t("addroom.rangeHelp")}</p>
                  <p className="mt-1 text-sm font-medium text-ink" aria-live="polite">
                    {range && "problem" in range && range.problem}
                    {range && "numbers" in range && t("rooms.add.preview", { count: range.numbers.length, first: range.numbers[0], last: range.numbers[range.numbers.length - 1] })}
                  </p>
                </div>
              )}

              <fieldset>
                <legend className="mb-1.5 text-sm font-medium text-ink-2">{t("rooms.field.type")}<span className="ml-0.5 text-muted">*</span></legend>
                <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
                  {types.map((type) => {
                    const suggested = usual(type.id, type.name);
                    return (
                      <label key={type.id} className={choice(typeId === type.id)}>
                        <input type="radio" name="room-type" value={type.id} checked={typeId === type.id} onChange={() => chooseType(type.id, type.name)} className="sr-only" />
                        <span className="font-semibold text-ink">{type.name}</span>
                        <span className="text-xs text-muted">{suggested === null ? t("addroom.bedsUnknown") : suggested === 1 ? t("addroom.bedsOne") : t("addroom.bedsMany", { count: suggested })}</span>
                      </label>
                    );
                  })}
                </div>
              </fieldset>

              <div className="grid gap-4 sm:grid-cols-2">
                <Field label={t("addroom.places")} required htmlFor="add-places" hint={t("addroom.placesHint")}>
                  <input id="add-places" type="number" value={places} onChange={(e) => setPlaces(e.target.value)} min={1} max={MAX_ROOM_CAPACITY} className={inputCls} />
                </Field>
              </div>

              <div className="flex flex-wrap items-center gap-2 rounded-lg bg-surface-2 px-3.5 py-3 text-sm text-ink-2" aria-live="polite">
                <span>{t("addroom.bedsCreated")}</span>
                {letters.length === 0 ? (
                  <span>—</span>
                ) : (
                  letters.map((letter) => (
                    <span key={letter} className="grid h-7 min-w-7 place-items-center rounded-md border border-dashed border-ink bg-surface px-1.5 text-sm font-bold text-ink">{letter}</span>
                  ))
                )}
              </div>

              <div className="space-y-1">
                <label htmlFor="add-bathroom" className="flex min-h-11 items-center gap-3 text-sm text-ink">
                  <input id="add-bathroom" type="checkbox" checked={bathroom} onChange={(e) => setBathroom(e.target.checked)} className={checkCls} />
                  {t("addroom.bathroom")}
                </label>
                <label htmlFor="add-kitchen" className="flex min-h-11 items-center gap-3 text-sm text-ink">
                  <input id="add-kitchen" type="checkbox" checked={kitchen} onChange={(e) => setKitchen(e.target.checked)} className={checkCls} />
                  {t("addroom.kitchen")}
                </label>
                <label htmlFor="add-repair" className="flex min-h-11 items-center gap-3 text-sm text-ink">
                  <input id="add-repair" type="checkbox" checked={underRepair} onChange={(e) => setUnderRepair(e.target.checked)} className={checkCls} />
                  {t("addroom.underRepair")}
                </label>
              </div>

              <Field label={t("addroom.note")} htmlFor="add-note">
                <textarea id="add-note" value={note} onChange={(e) => setNote(e.target.value)} maxLength={300} rows={2} className={inputCls} />
              </Field>

              {error && <Alert tone="error">{error}</Alert>}

              <div className="flex flex-wrap gap-2">
                <button type="submit" disabled={busy || !ready} className={btn.primary}>
                  {busy ? <><Spinner /> {t("rooms.working")}</> : mode === "one" ? t("addroom.submitOne") : t("addroom.submitMany")}
                </button>
                <Link href="/admin/accommodation" className={btn.secondary}>{t("addroom.cancel")}</Link>
              </div>
            </form>
          )}
        </Card>

        <div className="space-y-5">
          <Card className="p-5">
            <h2 className="text-xs font-semibold uppercase tracking-wide text-muted">{t("addroom.checks.title")}</h2>
            <ul className="mt-3 list-disc space-y-1.5 pl-5 text-sm leading-6 text-ink-2">
              <li>{t("addroom.checks.1")}</li>
              <li>{t("addroom.checks.2")}</li>
              <li>{t("addroom.checks.3", { max: MAX_ROOM_CAPACITY })}</li>
            </ul>
          </Card>
          <Card className="p-5">
            <h2 className="text-xs font-semibold uppercase tracking-wide text-muted">{t("addroom.later.title")}</h2>
            <ul className="mt-3 list-disc space-y-1.5 pl-5 text-sm leading-6 text-ink-2">
              <li>{t("addroom.later.1")}</li>
              <li>{t("addroom.later.2")}</li>
              <li>{t("addroom.later.3")}</li>
            </ul>
          </Card>
        </div>
      </div>
    </AppShell>
  );
}
