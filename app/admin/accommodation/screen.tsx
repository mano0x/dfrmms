"use client";
import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useWords } from "@/lib/LanguageContext";
import { useAuth } from "@/lib/AuthContext";
import type { AllocationView, Dormitory, RoomType } from "@/lib/accommodation";
import {
  allocateRoom, cancelAllocation, endAllocation, fetchAccommodation, saveDormitory, saveRoomType, type Accommodation,
} from "@/lib/rooms";
import { errorMessage } from "@/lib/reports";
import { announceInboxChange } from "@/lib/community";
import { RoomsBoard } from "@/components/RoomsBoard";
import { Alert, AppShell, Card, EmptyState, Field, LoadingScreen, PageHeader, Tag, btn, inputCls, selectCls } from "@/components/ui";

type Tab = "allocations" | "rooms" | "dormitories" | "types";

const th = "px-3 py-3 font-medium first:pl-5 last:pr-5";
const td = "px-3 py-3 text-ink-2 first:pl-5 last:pr-5 [&_button]:whitespace-nowrap [&_span]:whitespace-nowrap";
const tableCls = "w-full text-left text-sm";
const headCls = "border-b border-line text-xs uppercase tracking-wide text-muted";

/** A number typed into a form field, or null when the field is empty. */
const numberOrNull = (text: string): number | null => (text.trim() === "" ? null : Number(text));

export default function AdminAccommodationPage() {
  const { user, role, loading, signOut } = useAuth();
  const router = useRouter();
  const { t } = useWords();
  const [data, setData] = useState<Accommodation | null>(null);
  const [loadError, setLoadError] = useState("");
  const [tab, setTab] = useState<Tab>("rooms");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ tone: "success" | "error"; text: string } | null>(null);

  // Allocation form and filters
  const [residentId, setResidentId] = useState("");
  const [allocDormId, setAllocDormId] = useState("");
  const [allocRoomId, setAllocRoomId] = useState("");
  const [startDate, setStartDate] = useState("");
  const [endDate, setEndDate] = useState("");
  const [showAll, setShowAll] = useState(false);
  const [endingId, setEndingId] = useState<string | null>(null);
  const [lastDay, setLastDay] = useState("");
  // The coming stay whose cancelling waits for "yes".
  const [cancellingId, setCancellingId] = useState<string | null>(null);

  // Dormitory form
  const [dormEditId, setDormEditId] = useState<string | null>(null);
  const [dormName, setDormName] = useState("");
  const [dormAddress, setDormAddress] = useState("");
  const [dormLat, setDormLat] = useState("");
  const [dormLng, setDormLng] = useState("");
  const [dormActive, setDormActive] = useState(true);

  // Room type form
  const [typeEditId, setTypeEditId] = useState<string | null>(null);
  const [typeName, setTypeName] = useState("");
  const [typeActive, setTypeActive] = useState(true);

  useEffect(() => {
    if (!loading && (!user || role !== "admin")) router.push("/");
  }, [user, role, loading, router]);

  const load = useCallback(
    () =>
      fetchAccommodation()
        .then((res) => {
          setData(res);
          setLoadError("");
        })
        .catch(() => setLoadError(t("rooms.loadError"))),
    [t],
  );

  useEffect(() => {
    if (!user || role !== "admin") return;
    load();
  }, [user, role, load]);

  /** Run one change, show its result, and read everything again so every count is right. */
  const run = async (work: () => Promise<unknown>, done: string, after?: () => void) => {
    setBusy(true);
    setMessage(null);
    try {
      await work();
      await load();
      setMessage({ tone: "success", text: done });
      after?.();
      announceInboxChange();
    } catch (err) {
      setMessage({ tone: "error", text: errorMessage(err) });
    } finally {
      setBusy(false);
    }
  };

  const changeTab = (next: Tab) => {
    setTab(next);
    setMessage(null);
  };

  if (loading || !user) return <LoadingScreen label={t("rooms.loading")} />;
  if (!data) {
    return (
      <AppShell role="admin" name={user.name || user.email} onSignOut={() => signOut().then(() => router.push("/"))}>
        <PageHeader title={t("rooms.title")} />
        {loadError ? <Alert tone="error">{loadError}</Alert> : <p className="text-sm text-muted">{t("rooms.loading")}</p>}
      </AppShell>
    );
  }

  const { dormitories, roomTypes, rooms, allocations, residents, today } = data;
  const activeDormitories = dormitories.filter((d) => d.active);
  const activeTypes = roomTypes.filter((type) => type.active);
  const roomsToReview = rooms.filter((r) => r.needsReview).length;

  /* ---- Allocations ---- */
  const roomChoices = rooms.filter((r) => r.active && r.dormitoryId === allocDormId);
  const shownAllocations = allocations.filter((a) => showAll || a.state === "current" || a.state === "upcoming");
  const submitAllocation = () =>
    run(
      () => allocateRoom({ residentId, roomId: allocRoomId, startDate: startDate || today, endDate: endDate || null }),
      t("alloc.done"),
      () => {
        setResidentId("");
        setAllocRoomId("");
        setEndDate("");
      },
    );
  const startEnding = (a: AllocationView) => {
    setEndingId(a.id);
    setLastDay(a.endDate && a.endDate >= today ? a.endDate : today);
    setMessage(null);
  };

  /* ---- Dormitories ---- */
  const resetDorm = () => {
    setDormEditId(null);
    setDormName("");
    setDormAddress("");
    setDormLat("");
    setDormLng("");
    setDormActive(true);
  };
  const editDorm = (d: Dormitory) => {
    setDormEditId(d.id);
    setDormName(d.name);
    setDormAddress(d.address ?? "");
    setDormLat(d.latitude === null ? "" : String(d.latitude));
    setDormLng(d.longitude === null ? "" : String(d.longitude));
    setDormActive(d.active);
    setMessage(null);
  };
  const submitDorm = () =>
    run(
      () => saveDormitory(dormEditId, { name: dormName, address: dormAddress.trim() || null, latitude: numberOrNull(dormLat), longitude: numberOrNull(dormLng), active: dormActive }),
      dormEditId ? t("dorm.done.saved") : t("dorm.done.added"),
      resetDorm,
    );

  /* ---- Room types ---- */
  const resetType = () => {
    setTypeEditId(null);
    setTypeName("");
    setTypeActive(true);
  };
  const editType = (t: RoomType) => {
    setTypeEditId(t.id);
    setTypeName(t.name);
    setTypeActive(t.active);
    setMessage(null);
  };
  const submitType = () => run(() => saveRoomType(typeEditId, { name: typeName, active: typeActive }), typeEditId ? t("roomtype.done.saved") : t("roomtype.done.added"), resetType);

  const activeBox = (id: string, checked: boolean, onChange: (v: boolean) => void, label: string) => (
    <label htmlFor={id} className="flex items-center gap-2 text-sm text-ink-2">
      <input id={id} type="checkbox" checked={checked} onChange={(e) => onChange(e.target.checked)} className="h-4 w-4 accent-black" />
      {label}
    </label>
  );

  return (
    <AppShell role="admin" name={user.name || user.email} onSignOut={() => signOut().then(() => router.push("/"))}>
      {tab === "rooms" ? (
        <PageHeader
          title={t("rooms.title")}
          subtitle={dormitories.filter((d) => d.active).map((d) => d.name).join(", ")}
          action={<Link href="/admin/accommodation/add" className={btn.primary}>+ {t("rooms.addRoom")}</Link>}
        />
      ) : (
        <>
          <button type="button" className="inline-flex min-h-11 items-center text-sm font-medium text-ink-2 underline underline-offset-4 hover:text-ink" onClick={() => changeTab("rooms")}>
            {t("rooms.back")}
          </button>
          <PageHeader title={tab === "allocations" ? t("rooms.more.residents") : tab === "dormitories" ? t("rooms.more.dormitories") : t("rooms.more.types")} />
        </>
      )}

      {loadError && <div className="mb-6"><Alert tone="error">{loadError}</Alert></div>}
      {roomsToReview > 0 && (
        <div className="mb-6">
          <Alert tone="info">
            {t(roomsToReview === 1 ? "rooms.review.one" : "rooms.review.many", { count: roomsToReview })}
          </Alert>
        </div>
      )}

      {message && tab !== "rooms" && <div className="mb-6"><Alert tone={message.tone}>{message.text}</Alert></div>}

      {tab === "allocations" && (
        <div className="grid gap-6 lg:grid-cols-3">
          <Card className="min-w-0 p-5 lg:col-span-1">
            <h2 className="mb-4 text-base font-semibold text-ink">{t("alloc.give")}</h2>
            <form
              className="grid gap-4"
              onSubmit={(e) => {
                e.preventDefault();
                submitAllocation();
              }}
            >
              <Field label={t("alloc.resident")} required htmlFor="alloc-resident">
                <select id="alloc-resident" required value={residentId} onChange={(e) => setResidentId(e.target.value)} className={selectCls}>
                  <option value="">{t("alloc.resident.choose")}</option>
                  {residents.map((r) => (
                    <option key={r.id} value={r.id}>{r.room ? t("alloc.resident.now", { name: r.name, room: r.room }) : t("alloc.resident.noRoom", { name: r.name })}</option>
                  ))}
                </select>
              </Field>
              <Field label={t("alloc.dormitory")} required htmlFor="alloc-dorm">
                <select
                  id="alloc-dorm"
                  required
                  value={allocDormId}
                  onChange={(e) => {
                    setAllocDormId(e.target.value);
                    setAllocRoomId("");
                  }}
                  className={selectCls}
                >
                  <option value="">{t("alloc.dormitory.choose")}</option>
                  {activeDormitories.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
                </select>
              </Field>
              <Field label={t("alloc.room")} required htmlFor="alloc-room" hint={t("alloc.room.hint")}>
                <select id="alloc-room" required value={allocRoomId} onChange={(e) => setAllocRoomId(e.target.value)} className={selectCls} disabled={!allocDormId}>
                  <option value="">{t("alloc.room.choose")}</option>
                  {roomChoices.map((r) => (
                    <option key={r.id} value={r.id}>{t("alloc.room.option", { number: r.number, taken: r.occupiedToday, places: r.capacity })}</option>
                  ))}
                </select>
              </Field>
              <Field label={t("alloc.first")} required htmlFor="alloc-start" hint={t("alloc.first.hint")}>
                <input id="alloc-start" type="date" required min={today} value={startDate || today} onChange={(e) => setStartDate(e.target.value)} className={inputCls} />
              </Field>
              <Field label={t("alloc.last")} htmlFor="alloc-end" hint={t("alloc.last.hint")}>
                <input id="alloc-end" type="date" min={startDate || today} value={endDate} onChange={(e) => setEndDate(e.target.value)} className={inputCls} />
              </Field>
              <button type="submit" className={btn.primary} disabled={busy}>{t("alloc.button")}</button>
            </form>
          </Card>

          <div className="min-w-0 lg:col-span-2">
            <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
              <h2 className="text-base font-semibold text-ink">{t("alloc.list")}</h2>
              <label htmlFor="alloc-all" className="flex items-center gap-2 text-sm text-ink-2">
                <input id="alloc-all" type="checkbox" checked={showAll} onChange={(e) => setShowAll(e.target.checked)} className="h-4 w-4 accent-black" />
                {t("alloc.showAll")}
              </label>
            </div>
            {shownAllocations.length === 0 ? (
              <EmptyState title={t("empty.accommodation.allocations.title")} body={t("empty.accommodation.allocations.body")} />
            ) : (
              <Card className="overflow-x-auto">
                <table className={`${tableCls} min-w-[620px]`}>
                  <thead className={headCls}>
                    <tr>
                      <th className={th}>{t("alloc.resident")}</th>
                      <th className={th}>{t("alloc.room")}</th>
                      <th className={th}>{t("alloc.first")}</th>
                      <th className={th}>{t("alloc.last")}</th>
                      <th className={th}>{t("alloc.col.state")}</th>
                      <th className={th} aria-label={t("alloc.col.actions")} />
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-line">
                    {shownAllocations.map((a) => (
                      <tr key={a.id}>
                        <td className={`${td} font-medium text-ink`}>{a.residentName}</td>
                        <td className={td}>{t("alloc.place", { dormitory: a.dormitoryName, room: a.roomNumber })}</td>
                        <td className={`${td} whitespace-nowrap`}>{a.startDate}</td>
                        <td className={`${td} whitespace-nowrap`}>{a.endDate ?? "—"}</td>
                        <td className={td}><Tag>{t(`alloc.state.${a.state}`)}</Tag></td>
                        <td className={`${td} text-right`}>
                          {a.state === "current" && endingId !== a.id && (
                            <button type="button" className={btn.secondary} disabled={busy} onClick={() => startEnding(a)}>{t("alloc.end")}</button>
                          )}
                          {a.state === "current" && endingId === a.id && (
                            <form
                              className="flex flex-wrap items-center justify-end gap-2"
                              onSubmit={(e) => {
                                e.preventDefault();
                                run(() => endAllocation(a.id, lastDay), t("alloc.end.done"), () => setEndingId(null));
                              }}
                            >
                              <label htmlFor={`end-${a.id}`} className="text-xs text-muted">{t("alloc.last")}</label>
                              <input id={`end-${a.id}`} type="date" required min={today} max={a.endDate ?? undefined} value={lastDay} onChange={(e) => setLastDay(e.target.value)} className={`${inputCls} w-auto`} />
                              <button type="submit" className={btn.primary} disabled={busy}>{t("alloc.end.save")}</button>
                              <button type="button" className={btn.ghost} onClick={() => setEndingId(null)}>{t("alloc.end.back")}</button>
                            </form>
                          )}
                          {a.state === "upcoming" && cancellingId !== a.id && (
                            <button type="button" className={btn.secondary} disabled={busy} onClick={() => { setCancellingId(a.id); setMessage(null); }}>{t("alloc.cancel")}</button>
                          )}
                          {/* The question is asked on the page. Nothing is sent before "yes". */}
                          {a.state === "upcoming" && cancellingId === a.id && (
                            <div role="alertdialog" aria-labelledby={`cancel-${a.id}`} className="ml-auto max-w-xs whitespace-normal rounded-lg border-2 border-ink p-3 text-left">
                              <p id={`cancel-${a.id}`} className="text-sm font-semibold text-ink">{t("alloc.cancel.confirm", { name: a.residentName, date: a.startDate })}</p>
                              <p className="mt-1 text-xs text-ink-2">{t("alloc.cancel.note")}</p>
                              <div className="mt-3 flex flex-wrap gap-2">
                                <button type="button" autoFocus className={btn.primary} disabled={busy} onClick={() => run(() => cancelAllocation(a.id), t("alloc.cancel.done"), () => setCancellingId(null))}>{t("alloc.cancel.yes")}</button>
                                <button type="button" className={btn.ghost} disabled={busy} onClick={() => setCancellingId(null)}>{t("alloc.cancel.no")}</button>
                              </div>
                            </div>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </Card>
            )}
            <p className="mt-3 text-xs text-muted">{t("alloc.rule")}</p>
          </div>
        </div>
      )}

      {/* The Rooms board: beds, how full, faults that come back, adding and changing rooms (components/RoomsBoard.tsx). */}
      {tab === "rooms" && (
        <>
          <RoomsBoard data={data} reload={load} />
          {/* The older sections of this page. The prototype has no place for them, so they stay behind quiet links until Phase 3 moves who lives where to the Students page. */}
          <p className="mt-6 flex flex-wrap items-center gap-x-4 gap-y-1 text-sm text-muted">
            {t("rooms.more")}
            <button type="button" className="inline-flex min-h-11 items-center font-medium text-ink-2 underline underline-offset-4 hover:text-ink" onClick={() => changeTab("allocations")}>
              {t("rooms.more.residents")} ({allocations.filter((a) => a.state === "current").length})
            </button>
            <button type="button" className="inline-flex min-h-11 items-center font-medium text-ink-2 underline underline-offset-4 hover:text-ink" onClick={() => changeTab("dormitories")}>
              {t("rooms.more.dormitories")} ({dormitories.length})
            </button>
            <button type="button" className="inline-flex min-h-11 items-center font-medium text-ink-2 underline underline-offset-4 hover:text-ink" onClick={() => changeTab("types")}>
              {t("rooms.more.types")} ({roomTypes.length})
            </button>
          </p>
        </>
      )}

      {tab === "dormitories" && (
        <div className="grid gap-6 lg:grid-cols-3">
          <Card className="min-w-0 p-5 lg:col-span-1">
            <h2 className="mb-4 text-base font-semibold text-ink">{dormEditId ? t("dorm.change") : t("dorm.add")}</h2>
            <form
              className="grid gap-4"
              onSubmit={(e) => {
                e.preventDefault();
                submitDorm();
              }}
            >
              <Field label={t("dorm.name")} required htmlFor="dorm-name">
                <input id="dorm-name" required minLength={2} maxLength={80} value={dormName} onChange={(e) => setDormName(e.target.value)} className={inputCls} />
              </Field>
              <Field label={t("dorm.address")} htmlFor="dorm-address">
                <input id="dorm-address" maxLength={200} value={dormAddress} onChange={(e) => setDormAddress(e.target.value)} className={inputCls} />
              </Field>
              <div className="grid gap-4 sm:grid-cols-2">
                <Field label={t("dorm.latitude")} htmlFor="dorm-lat" hint={t("dorm.latitude.hint")}>
                  <input id="dorm-lat" type="number" min={-90} max={90} step="any" value={dormLat} onChange={(e) => setDormLat(e.target.value)} className={inputCls} />
                </Field>
                <Field label={t("dorm.longitude")} htmlFor="dorm-lng">
                  <input id="dorm-lng" type="number" min={-180} max={180} step="any" value={dormLng} onChange={(e) => setDormLng(e.target.value)} className={inputCls} />
                </Field>
              </div>
              {activeBox("dorm-active", dormActive, setDormActive, t("dorm.active"))}
              <div className="flex flex-wrap gap-2">
                <button type="submit" className={btn.primary} disabled={busy}>{dormEditId ? t("dorm.save") : t("dorm.addButton")}</button>
                {dormEditId && <button type="button" className={btn.ghost} onClick={resetDorm}>{t("dorm.stop")}</button>}
              </div>
            </form>
          </Card>

          <div className="min-w-0 lg:col-span-2">
            {dormitories.length === 0 ? (
              <EmptyState title={t("empty.accommodation.dormitories.title")} body={t("empty.accommodation.dormitories.body")} />
            ) : (
              <Card className="overflow-x-auto">
                <table className={`${tableCls} min-w-[520px]`}>
                  <thead className={headCls}>
                    <tr>
                      <th className={th}>{t("dorm.col.name")}</th>
                      <th className={th}>{t("dorm.address")}</th>
                      <th className={th}>{t("dorm.col.rooms")}</th>
                      <th className={th} aria-label={t("alloc.col.actions")} />
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-line">
                    {dormitories.map((d) => (
                      <tr key={d.id}>
                        <td className={`${td} font-medium text-ink`}>{d.name} {!d.active && <Tag>{t("dorm.notInUse")}</Tag>}</td>
                        <td className={td}>{d.address || "—"}</td>
                        <td className={`${td} tabular-nums`}>{rooms.filter((r) => r.dormitoryId === d.id).length}</td>
                        <td className={`${td} text-right`}><button type="button" className={btn.secondary} onClick={() => editDorm(d)}>{t("dorm.changeButton")}</button></td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </Card>
            )}
            <p className="mt-3 text-xs text-muted">{t("dorm.rule")}</p>
          </div>
        </div>
      )}

      {tab === "types" && (
        <div className="grid gap-6 lg:grid-cols-3">
          <Card className="min-w-0 p-5 lg:col-span-1">
            <h2 className="mb-4 text-base font-semibold text-ink">{typeEditId ? t("roomtype.change") : t("roomtype.add")}</h2>
            <form
              className="grid gap-4"
              onSubmit={(e) => {
                e.preventDefault();
                submitType();
              }}
            >
              <Field label={t("dorm.name")} required htmlFor="type-name" hint={t("roomtype.name.hint")}>
                <input id="type-name" required minLength={2} maxLength={40} value={typeName} onChange={(e) => setTypeName(e.target.value)} className={inputCls} />
              </Field>
              {activeBox("type-active", typeActive, setTypeActive, t("roomtype.active"))}
              <div className="flex flex-wrap gap-2">
                <button type="submit" className={btn.primary} disabled={busy}>{typeEditId ? t("roomtype.save") : t("roomtype.addButton")}</button>
                {typeEditId && <button type="button" className={btn.ghost} onClick={resetType}>{t("dorm.stop")}</button>}
              </div>
            </form>
          </Card>

          <div className="min-w-0 lg:col-span-2">
            {roomTypes.length === 0 ? (
              <EmptyState title={t("empty.accommodation.roomTypes.title")} body={t("empty.accommodation.roomTypes.body")} />
            ) : (
              <Card className="overflow-x-auto">
                <table className={`${tableCls} min-w-[420px]`}>
                  <thead className={headCls}>
                    <tr>
                      <th className={th}>{t("roomtype.col.name")}</th>
                      <th className={th}>{t("roomtype.col.rooms")}</th>
                      <th className={th} aria-label={t("alloc.col.actions")} />
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-line">
                    {roomTypes.map((type) => (
                      <tr key={type.id}>
                        <td className={`${td} font-medium text-ink`}>{type.name} {!type.active && <Tag>{t("dorm.notInUse")}</Tag>}</td>
                        <td className={`${td} tabular-nums`}>{rooms.filter((r) => r.roomTypeId === type.id).length}</td>
                        <td className={`${td} text-right`}><button type="button" className={btn.secondary} onClick={() => editType(type)}>{t("dorm.changeButton")}</button></td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </Card>
            )}
            {activeTypes.length === 0 && roomTypes.length > 0 && <p className="mt-3 text-xs text-muted">{t("roomtype.noneInUse")}</p>}
          </div>
        </div>
      )}
    </AppShell>
  );
}
