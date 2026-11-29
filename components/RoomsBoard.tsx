"use client";
import { useEffect, useMemo, useState } from "react";
import { MAX_ROOM_CAPACITY, ROOM_STATUS_VALUES, type RoomStatus } from "@/lib/accommodation";
import { bedLetters } from "@/lib/bed-plan";
import { occupancyByType, occupancyOf, roomMatches, roomNumbersInRange, type Occupancy, type RoomBeds } from "@/lib/beds";
import { areaLabel } from "@/lib/fault-location";
import { useWords } from "@/lib/LanguageContext";
import { errorMessage } from "@/lib/reports";
import { addRoomRange, blockBed, chooseBed, saveRoom, type Accommodation } from "@/lib/rooms";
import { Alert, Card, EmptyState, Field, Icon, Spinner, Tag, btn, categoryLabel, cx, inputCls, selectCls } from "./ui";

type Room = Accommodation["rooms"][number];
type Note = { tone: "success" | "error"; text: string } | null;

const th = "px-3 py-3 font-medium first:pl-5 last:pr-5";
const td = "px-3 py-3 align-top text-ink-2 first:pl-5 last:pr-5";
const headCls = "border-b border-line text-left text-xs uppercase tracking-wide text-muted";
const checkCls = "h-5 w-5 accent-black";

/** What the numbers need of a room: taken from what the server sent, nothing typed in. */
const bedsOf = (room: Room): RoomBeds => ({
  status: room.status,
  places: room.beds.length,
  blocked: room.beds.filter((bed) => bed.state === "blocked").length,
  filled: room.occupiedToday,
});
const residentsOf = (room: Room): string[] => [...room.beds.map((bed) => bed.residentName).filter((name): name is string => !!name), ...room.withoutBed.map((r) => r.residentName)];

/**
 * The Rooms board (Phase 2 of the upgrade): how full the dormitories are,
 * every room with one slot per bed, and the forms to give a resident a bed,
 * block a bed, change a room and add rooms.
 *
 * Every number is worked out from the rooms the server sent, with the pure
 * functions of lib/beds.ts. The page decides nothing about what is allowed:
 * each button calls a server route, and the server applies the rules.
 */
export function RoomsBoard({ data, reload }: { data: Accommodation; reload: () => Promise<unknown> }) {
  const { t } = useWords();
  const { dormitories, roomTypes, rooms, sharedAreas } = data;
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<Note>(null);
  const [dormitoryId, setDormitoryId] = useState("");
  const [roomTypeId, setRoomTypeId] = useState("");
  const [freeBed, setFreeBed] = useState(false);
  const [q, setQ] = useState("");
  const [openId, setOpenId] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);

  /** Run one change, read everything again so every number is right, and say what happened. Answers whether it worked. */
  const act = async (work: () => Promise<unknown>, done: string | (() => string), after?: () => void): Promise<boolean> => {
    setBusy(true);
    setNote(null);
    try {
      await work();
      await reload();
      // The words can depend on the server's answer, so they may be worked out only now.
      setNote({ tone: "success", text: typeof done === "function" ? done() : done });
      after?.();
      return true;
    } catch (err) {
      setNote({ tone: "error", text: errorMessage(err) });
      return false;
    } finally {
      setBusy(false);
    }
  };

  const dormitoryName = (id: string) => dormitories.find((d) => d.id === id)?.name ?? "—";
  const all = useMemo(() => occupancyOf(rooms.map(bedsOf)), [rooms]);
  const typeRows = useMemo(() => occupancyByType(rooms.map((room) => ({ ...bedsOf(room), roomTypeId: room.roomTypeId, roomTypeName: room.roomTypeName }))), [rooms]);
  const shown = rooms.filter((room) =>
    roomMatches({ ...bedsOf(room), dormitoryId: room.dormitoryId, roomTypeId: room.roomTypeId, number: room.number, residentNames: residentsOf(room) }, { dormitoryId, roomTypeId, freeBed, q }),
  );
  const openRoom = rooms.find((room) => room.id === openId) ?? null;

  const occupancyText = (o: Occupancy) =>
    o.beds ? t("rooms.occupancy.text", { filled: o.filled, beds: o.beds, free: o.free }) + (o.blocked ? t("rooms.occupancy.blocked", { blocked: o.blocked }) : "") : t("rooms.occupancy.none");

  const counts = [
    { label: t("rooms.count.rooms"), value: all.rooms },
    { label: t("rooms.count.beds"), value: all.beds },
    { label: t("rooms.count.free"), value: all.free },
    { label: t("rooms.count.openFault"), value: rooms.filter((room) => room.openFaults > 0).length },
    { label: t("rooms.count.repeatFault"), value: rooms.filter((room) => room.repeatFaults.length > 0).length },
    { label: t("rooms.count.noBed"), value: rooms.reduce((sum, room) => sum + room.withoutBed.length, 0) },
  ];

  const bar = (o: Occupancy, name: string) => (
    <div key={name}>
      <div className="flex flex-wrap items-baseline justify-between gap-x-3">
        <p className="text-sm font-semibold text-ink">{name}</p>
        <p className="text-sm text-ink-2">{o.beds ? t("rooms.occupancy.percent", { percent: o.percent }) : ""}</p>
      </div>
      <div className="mt-1.5 h-2.5 w-full overflow-hidden rounded-full bg-surface-2 ring-1 ring-inset ring-line-strong" role="img" aria-label={`${name}: ${occupancyText(o)}`}>
        <div className="h-full rounded-full bg-ink" style={{ width: `${o.percent}%` }} />
      </div>
      <p className="mt-1.5 text-sm text-ink-2">{occupancyText(o)}</p>
    </div>
  );

  /** The marks of a room: its status when it is not simply available, its facts, and what needs attention. */
  const marks = (room: Room) => (
    <div className="mt-1.5 flex flex-wrap gap-1.5">
      {room.status !== "available" && <span className="inline-flex rounded-md bg-ink px-2 py-0.5 text-xs font-semibold text-on-brand">{t(`rooms.status.${room.status}`)}</span>}
      {room.needsReview && <Tag>{t("rooms.mark.review")}</Tag>}
      {room.repeatFaults.length > 0 && (
        <span className="inline-flex items-center gap-1 rounded-md border-2 border-ink px-2 py-0.5 text-xs font-semibold text-ink">
          <Icon.Alert width={12} height={12} />
          {t("rooms.mark.repeat", { kinds: room.repeatFaults.map(categoryLabel).join(", ") })}
        </span>
      )}
      {room.openFaults > 0 && <Tag>{t("rooms.mark.open", { count: room.openFaults })}</Tag>}
      {room.ownBathroom && <Tag>{t("rooms.mark.bathroom")}</Tag>}
      {room.ownKitchen && <Tag>{t("rooms.mark.kitchen")}</Tag>}
    </div>
  );

  /** One slot per bed: the resident's name, "Free" or "Blocked". */
  const slots = (room: Room) => (
    <div>
      {room.beds.length === 0 ? (
        <p className="text-sm text-muted">{t("rooms.noBeds")}</p>
      ) : (
        <ul className="flex flex-wrap gap-1.5">
          {room.beds.map((bed) => (
            <li
              key={bed.id}
              className={cx(
                "inline-flex max-w-full items-center gap-1.5 rounded-lg border px-2.5 py-1 text-sm",
                bed.state === "occupied" ? "border-line-strong bg-surface-2 text-ink" : bed.state === "blocked" ? "border-dashed border-ink text-ink-2" : "border-line text-muted",
              )}
            >
              <span className="font-semibold text-ink">{bed.letter}</span>
              <span className="min-w-0 break-words">{bed.state === "occupied" ? bed.residentName : bed.state === "blocked" ? t("rooms.bed.blocked") : t("rooms.bed.free")}</span>
            </li>
          ))}
        </ul>
      )}
      {room.withoutBed.length > 0 && <p className="mt-1.5 text-xs font-medium text-ink">{t("rooms.withoutBed", { names: room.withoutBed.map((r) => r.residentName).join(", ") })}</p>}
    </div>
  );

  const roomHead = (room: Room) => (
    <>
      <p className={cx("text-ink", room.repeatFaults.length || room.status !== "available" ? "font-bold" : "font-semibold")}>{t("rooms.room", { number: room.number })}</p>
      <p className="text-xs text-muted">
        {dormitoryName(room.dormitoryId)}
        {room.floor !== null ? ` · ${t("rooms.floor", { floor: room.floor })}` : ""} · {room.roomTypeName}
      </p>
      {marks(room)}
    </>
  );

  return (
    <div>
      <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-lg font-semibold text-ink">{t("rooms.occupancy.title")}</h2>
        <button type="button" className={adding ? btn.secondary : btn.primary} aria-expanded={adding} onClick={() => { setAdding(!adding); setNote(null); }}>
          {adding ? t("rooms.dialog.close") : t("rooms.add")}
        </button>
      </div>

      {note && !openRoom && <div className="mb-5"><Alert tone={note.tone}>{note.text}</Alert></div>}

      {adding && (
        <AddRooms
          data={data}
          busy={busy}
          onAdd={(work, done) => act(work, done, () => setAdding(false))}
        />
      )}

      {/* The counts, all worked out from the rooms below. */}
      <dl className="mb-6 grid grid-cols-2 gap-3 lg:grid-cols-6">
        {counts.map((c) => (
          <Card key={c.label} className="p-4">
            <dt className="text-xs font-medium text-muted">{c.label}</dt>
            <dd className="mt-1 text-2xl font-bold tabular-nums text-ink">{c.value}</dd>
          </Card>
        ))}
      </dl>

      <div className="mb-6 grid gap-6 lg:grid-cols-2">
        <Card className="space-y-5 p-5">
          {bar(all, t("rooms.occupancy.all"))}
          {dormitories.map((d) => bar(occupancyOf(rooms.filter((room) => room.dormitoryId === d.id).map(bedsOf)), d.name))}
        </Card>
        <Card className="overflow-x-auto">
          <h3 className="px-5 pt-5 text-base font-semibold text-ink">{t("rooms.types.title")}</h3>
          <table className="mt-2 w-full text-sm">
            <thead>
              <tr className={headCls}>
                <th className={th}>{t("rooms.col.type")}</th>
                <th className={th}>{t("rooms.col.rooms")}</th>
                <th className={th}>{t("rooms.col.beds")}</th>
                <th className={th}>{t("rooms.col.filled")}</th>
                <th className={th}>{t("rooms.col.free")}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {typeRows.map((row) => (
                <tr key={row.roomTypeId}>
                  <td className={cx(td, "font-medium text-ink")}>{row.name}</td>
                  <td className={td}>{row.rooms}</td>
                  <td className={td}>{row.beds}</td>
                  <td className={td}>{row.filled}</td>
                  <td className={td}>{row.free}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </Card>
      </div>

      <h2 className="mb-3 text-lg font-semibold text-ink">{t("rooms.list.title")}</h2>
      <Card className="mb-4 grid gap-4 p-4 sm:grid-cols-2 lg:grid-cols-4">
        <Field label={t("rooms.filter.dormitory")} htmlFor="rooms-dormitory">
          <select id="rooms-dormitory" value={dormitoryId} onChange={(e) => setDormitoryId(e.target.value)} className={selectCls}>
            <option value="">{t("rooms.filter.allDormitories")}</option>
            {dormitories.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
          </select>
        </Field>
        <Field label={t("rooms.filter.type")} htmlFor="rooms-type">
          <select id="rooms-type" value={roomTypeId} onChange={(e) => setRoomTypeId(e.target.value)} className={selectCls}>
            <option value="">{t("rooms.filter.allTypes")}</option>
            {roomTypes.map((type) => <option key={type.id} value={type.id}>{type.name}</option>)}
          </select>
        </Field>
        <Field label={t("rooms.filter.search")} htmlFor="rooms-search">
          <input id="rooms-search" type="search" value={q} onChange={(e) => setQ(e.target.value)} maxLength={60} className={inputCls} />
        </Field>
        <label htmlFor="rooms-free" className="flex min-h-11 items-center gap-2.5 self-end text-sm font-medium text-ink-2">
          <input id="rooms-free" type="checkbox" checked={freeBed} onChange={(e) => setFreeBed(e.target.checked)} className={checkCls} />
          {t("rooms.filter.freeBed")}
        </label>
      </Card>
      <p className="mb-3 text-sm text-muted" aria-live="polite">{t("rooms.list.shown", { shown: shown.length, total: rooms.length })}</p>

      {shown.length === 0 ? (
        <EmptyState title={t("rooms.list.empty.title")} body={t("rooms.list.empty.body")} />
      ) : (
        <>
          {/* On a phone each room is a card; from medium width a table. */}
          <ul className="space-y-3 md:hidden">
            {shown.map((room) => (
              <li key={room.id}>
                <Card className={cx("p-4", (room.repeatFaults.length > 0 || room.status !== "available") && "border-ink")}>
                  {roomHead(room)}
                  <div className="mt-3">{slots(room)}</div>
                  <button type="button" className={cx(btn.secondary, "mt-3 w-full")} onClick={() => { setOpenId(room.id); setNote(null); }} aria-label={t("rooms.openRoom", { number: room.number })}>
                    {t("rooms.open")}
                  </button>
                </Card>
              </li>
            ))}
          </ul>
          <Card className="hidden overflow-x-auto md:block">
            <table className="w-full text-sm">
              <thead>
                <tr className={headCls}>
                  <th className={th}>{t("rooms.col.room")}</th>
                  <th className={th}>{t("rooms.col.beds")}</th>
                  <th className={th}><span className="sr-only">{t("rooms.open")}</span></th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {shown.map((room) => (
                  <tr key={room.id}>
                    <td className={td}>{roomHead(room)}</td>
                    <td className={td}>{slots(room)}</td>
                    <td className={cx(td, "text-right")}>
                      <button type="button" className={btn.secondary} onClick={() => { setOpenId(room.id); setNote(null); }} aria-label={t("rooms.openRoom", { number: room.number })}>
                        {t("rooms.open")}
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </Card>
        </>
      )}

      <h2 className="mb-1 mt-8 text-lg font-semibold text-ink">{t("rooms.shared.title")}</h2>
      <p className="mb-3 text-sm text-muted">{t("rooms.shared.body")}</p>
      {sharedAreas.length === 0 ? (
        <p className="text-sm text-ink-2">{t("rooms.shared.empty")}</p>
      ) : (
        <Card className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className={headCls}>
                <th className={th}>{t("rooms.col.dormitory")}</th>
                <th className={th}>{t("rooms.col.area")}</th>
                <th className={th}>{t("rooms.col.open")}</th>
                <th className={th}>{t("rooms.col.repeat")}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {sharedAreas.map((row) => (
                <tr key={`${row.dormitoryId}-${row.area}`}>
                  <td className={td}>{row.dormitoryName || "—"}</td>
                  <td className={cx(td, "font-medium text-ink")}>{areaLabel(row.area)}</td>
                  <td className={td}>{row.open}</td>
                  <td className={cx(td, row.repeat.length > 0 && "font-semibold text-ink")}>{row.repeat.length ? row.repeat.map(categoryLabel).join(", ") : "—"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </Card>
      )}

      {openRoom && (
        <RoomDialog
          key={openRoom.id}
          room={openRoom}
          data={data}
          busy={busy}
          note={note}
          act={act}
          onClose={() => { setOpenId(null); setNote(null); }}
        />
      )}
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* One room: its beds and its details                                  */
/* ------------------------------------------------------------------ */

function RoomDialog({
  room, data, busy, note, act: run, onClose,
}: {
  room: Room;
  data: Accommodation;
  busy: boolean;
  note: Note;
  act: (work: () => Promise<unknown>, done: string) => Promise<boolean>;
  onClose: () => void;
}) {
  const { t } = useWords();
  const [give, setGive] = useState<Record<string, string>>({});
  const [reason, setReason] = useState<Record<string, string>>({});
  /** After a change that worked, the choices made for it are cleared, so nothing stale is sent by the next click. */
  const act = async (work: () => Promise<unknown>, done: string) => {
    if (await run(work, done)) {
      setGive({});
      setReason({});
    }
  };
  const [number, setNumber] = useState(room.number);
  const [floor, setFloor] = useState(room.floor === null ? "" : String(room.floor));
  const [typeId, setTypeId] = useState(room.roomTypeId);
  const [places, setPlaces] = useState(String(room.capacity));
  const [status, setStatus] = useState<RoomStatus>(room.status);
  const [bathroom, setBathroom] = useState(room.ownBathroom);
  const [kitchen, setKitchen] = useState(room.ownKitchen);
  const [roomNote, setRoomNote] = useState(room.note ?? "");

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  /** Who can be given a free bed: residents of this room without a bed first, then those in another bed of it. */
  const candidates = (bedId: string) => [
    ...room.withoutBed.map((r) => ({ allocationId: r.allocationId, label: r.residentName })),
    ...room.beds
      .filter((bed) => bed.id !== bedId && bed.state === "occupied" && bed.allocationId)
      .map((bed) => ({ allocationId: bed.allocationId as string, label: t("rooms.bed.inBed", { name: bed.residentName ?? "", letter: bed.letter }) })),
  ];
  const types = data.roomTypes.filter((type) => type.active || type.id === room.roomTypeId);
  const titleId = `room-${room.id}`;

  return (
    <div className="fixed inset-0 z-30 flex items-end justify-center bg-black/50 sm:items-center sm:p-4" role="presentation" onClick={onClose}>
      <div role="dialog" aria-modal="true" aria-labelledby={titleId} className="max-h-[92vh] w-full max-w-2xl overflow-y-auto rounded-t-2xl bg-surface p-5 shadow-pop sm:rounded-2xl sm:p-6" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <h2 id={titleId} className="text-xl font-bold text-ink">{t("rooms.room", { number: room.number })}</h2>
            <p className="text-sm text-muted">{data.dormitories.find((d) => d.id === room.dormitoryId)?.name ?? "—"} · {room.roomTypeName} · {t(`rooms.status.${room.status}`)}</p>
          </div>
          <button type="button" className={btn.ghost} onClick={onClose} aria-label={t("rooms.dialog.close")} autoFocus>
            <Icon.X width={18} height={18} />
          </button>
        </div>

        {note && <div className="mt-4"><Alert tone={note.tone}>{note.text}</Alert></div>}

        <h3 className="mt-5 text-base font-semibold text-ink">{t("rooms.dialog.beds")}</h3>
        {room.beds.length === 0 && <p className="mt-2 text-sm text-muted">{t("rooms.noBeds")}</p>}
        {room.withoutBed.length > 0 && <p className="mt-2 text-sm font-medium text-ink">{t("rooms.withoutBed", { names: room.withoutBed.map((r) => r.residentName).join(", ") })}</p>}
        <ul className="mt-3 space-y-3">
          {room.beds.map((bed) => {
            const people = candidates(bed.id);
            const giveId = `give-${bed.id}`;
            const reasonId = `reason-${bed.id}`;
            return (
              <li key={bed.id} className={cx("rounded-xl border p-4", bed.state === "blocked" ? "border-dashed border-ink" : "border-line")}>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="font-semibold text-ink">{t("rooms.bed", { letter: bed.letter })}</p>
                  <p className="text-sm text-ink-2">
                    {bed.state === "occupied" ? bed.residentName : bed.state === "blocked" ? t("rooms.bed.blockedBecause", { reason: bed.blockedReason ?? "—" }) : t("rooms.bed.free")}
                  </p>
                </div>

                {bed.state === "occupied" && bed.allocationId && (
                  <button type="button" className={cx(btn.secondary, "mt-3")} disabled={busy} onClick={() => act(() => chooseBed(bed.allocationId as string, null), t("rooms.done.bedCleared"))}>
                    {t("rooms.bed.takeOut")}
                  </button>
                )}

                {bed.state === "blocked" && (
                  <button type="button" className={cx(btn.secondary, "mt-3")} disabled={busy} onClick={() => act(() => blockBed(bed.id, false, null), t("rooms.done.unblocked"))}>
                    {t("rooms.bed.unblock")}
                  </button>
                )}

                {bed.state === "free" && (
                  <div className="mt-3 grid gap-4 sm:grid-cols-2">
                    <div>
                      <Field label={t("rooms.bed.give")} htmlFor={giveId}>
                        {people.length === 0 ? (
                          <p id={giveId} className="text-sm text-muted">{t("rooms.bed.noCandidates")}</p>
                        ) : (
                          <select id={giveId} value={give[bed.id] ?? ""} onChange={(e) => setGive({ ...give, [bed.id]: e.target.value })} className={selectCls}>
                            <option value="">{t("rooms.bed.choose")}</option>
                            {people.map((p) => <option key={p.allocationId} value={p.allocationId}>{p.label}</option>)}
                          </select>
                        )}
                      </Field>
                      {people.length > 0 && (
                        <button type="button" className={cx(btn.primary, "mt-2")} disabled={busy || !give[bed.id]} onClick={() => act(() => chooseBed(give[bed.id], bed.id), t("rooms.done.bedGiven"))}>
                          {t("rooms.bed.giveButton")}
                        </button>
                      )}
                    </div>
                    <div>
                      <Field label={t("rooms.bed.reason")} htmlFor={reasonId}>
                        <input id={reasonId} value={reason[bed.id] ?? ""} onChange={(e) => setReason({ ...reason, [bed.id]: e.target.value })} maxLength={200} className={inputCls} />
                      </Field>
                      <button type="button" className={cx(btn.secondary, "mt-2")} disabled={busy || (reason[bed.id] ?? "").trim().length < 3} onClick={() => act(() => blockBed(bed.id, true, (reason[bed.id] ?? "").trim()), t("rooms.done.blocked"))}>
                        {t("rooms.bed.blockButton")}
                      </button>
                    </div>
                  </div>
                )}
              </li>
            );
          })}
        </ul>

        <h3 className="mt-6 text-base font-semibold text-ink">{t("rooms.details.title")}</h3>
        <form
          className="mt-3 grid gap-4 sm:grid-cols-2"
          onSubmit={(e) => {
            e.preventDefault();
            act(
              () => saveRoom(room.id, {
                dormitoryId: room.dormitoryId, number, floor: floor.trim() === "" ? null : Number(floor), roomTypeId: typeId, capacity: Number(places),
                active: status !== "closed", status, ownBathroom: bathroom, ownKitchen: kitchen, note: roomNote.trim() || null,
              }),
              t("rooms.done.saved"),
            );
          }}
        >
          <Field label={t("rooms.field.number")} required htmlFor="room-number">
            <input id="room-number" value={number} onChange={(e) => setNumber(e.target.value)} maxLength={20} className={inputCls} />
          </Field>
          <Field label={t("rooms.field.floor")} htmlFor="room-floor">
            <input id="room-floor" type="number" value={floor} onChange={(e) => setFloor(e.target.value)} min={-5} max={100} className={inputCls} />
          </Field>
          <Field label={t("rooms.field.type")} required htmlFor="room-type">
            <select id="room-type" value={typeId} onChange={(e) => setTypeId(e.target.value)} className={selectCls}>
              {types.map((type) => <option key={type.id} value={type.id}>{type.name}</option>)}
            </select>
          </Field>
          <Field label={t("rooms.field.places")} required htmlFor="room-places" hint={t("rooms.bedsAfter", { letters: bedLetters(Number(places)).join(", ") || "—" })}>
            <input id="room-places" type="number" value={places} onChange={(e) => setPlaces(e.target.value)} min={1} max={MAX_ROOM_CAPACITY} className={inputCls} />
          </Field>
          <Field label={t("rooms.field.status")} required htmlFor="room-status">
            <select id="room-status" value={status} onChange={(e) => setStatus(e.target.value as RoomStatus)} className={selectCls}>
              {ROOM_STATUS_VALUES.map((value) => <option key={value} value={value}>{t(`rooms.status.${value}`)}</option>)}
            </select>
          </Field>
          <div className="flex flex-col justify-end gap-1">
            <label htmlFor="room-bathroom" className="flex min-h-11 items-center gap-2.5 text-sm font-medium text-ink-2">
              <input id="room-bathroom" type="checkbox" checked={bathroom} onChange={(e) => setBathroom(e.target.checked)} className={checkCls} />
              {t("rooms.mark.bathroom")}
            </label>
            <label htmlFor="room-kitchen" className="flex min-h-11 items-center gap-2.5 text-sm font-medium text-ink-2">
              <input id="room-kitchen" type="checkbox" checked={kitchen} onChange={(e) => setKitchen(e.target.checked)} className={checkCls} />
              {t("rooms.mark.kitchen")}
            </label>
          </div>
          <div className="sm:col-span-2">
            <Field label={t("rooms.field.note")} htmlFor="room-note" hint={t("rooms.field.noteHint")}>
              <textarea id="room-note" value={roomNote} onChange={(e) => setRoomNote(e.target.value)} maxLength={300} rows={2} className={inputCls} />
            </Field>
          </div>
          <div className="sm:col-span-2">
            <button type="submit" disabled={busy} className={btn.primary}>
              {busy ? <><Spinner /> {t("rooms.working")}</> : t("rooms.save")}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Adding one room or a range of rooms                                 */
/* ------------------------------------------------------------------ */

function AddRooms({ data, busy, onAdd }: { data: Accommodation; busy: boolean; onAdd: (work: () => Promise<unknown>, done: string | (() => string)) => void }) {
  const { t } = useWords();
  const dormitories = data.dormitories.filter((d) => d.active);
  const types = data.roomTypes.filter((type) => type.active);
  const [mode, setMode] = useState<"one" | "range">("one");
  const [dormitoryId, setDormitoryId] = useState(dormitories[0]?.id ?? "");
  const [typeId, setTypeId] = useState(types[0]?.id ?? "");
  const [floor, setFloor] = useState("");
  const [number, setNumber] = useState("");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [places, setPlaces] = useState("2");
  const [bathroom, setBathroom] = useState(false);
  const [kitchen, setKitchen] = useState(false);

  const letters = bedLetters(Number(places)).join(", ") || "—";
  const range = mode === "range" && from.trim() && to.trim() ? roomNumbersInRange(from, to) : null;
  const floorValue = floor.trim() === "" ? null : Number(floor);

  const submit = () => {
    if (mode === "one") {
      onAdd(() => saveRoom(null, { dormitoryId, number, floor: floorValue, roomTypeId: typeId, capacity: Number(places), active: true, status: "available", ownBathroom: bathroom, ownKitchen: kitchen, note: null }), t("rooms.done.added"));
      return;
    }
    // The answer names the numbers that were added and those the dormitory had already.
    let outcome = { created: [] as string[], skipped: [] as string[] };
    onAdd(
      async () => {
        outcome = await addRoomRange({ dormitoryId, from, to, floor: floorValue, roomTypeId: typeId, capacity: Number(places), ownBathroom: bathroom, ownKitchen: kitchen });
      },
      () => t("rooms.done.range", { created: outcome.created.length, skipped: outcome.skipped.length ? outcome.skipped.join(", ") : "—" }),
    );
  };

  return (
    <Card className="ui-fade-up mb-6 p-5">
      <h3 className="text-base font-semibold text-ink">{t("rooms.add")}</h3>
      <form className="mt-4 grid gap-4 sm:grid-cols-2 lg:grid-cols-3" onSubmit={(e) => { e.preventDefault(); submit(); }}>
        <fieldset className="sm:col-span-2 lg:col-span-3">
          <legend className="mb-1.5 text-sm font-medium text-ink-2">{t("rooms.add.how")}</legend>
          <div className="grid grid-cols-2 gap-2 sm:max-w-md">
            {(["one", "range"] as const).map((value) => (
              <label key={value} className={cx("flex min-h-11 cursor-pointer items-center justify-center rounded-lg border px-2 py-2.5 text-center text-sm font-semibold transition focus-within:ring-4 focus-within:ring-ring", mode === value ? "border-brand bg-brand-soft text-brand-ink" : "border-line text-ink-2 hover:border-line-strong")}>
                <input type="radio" name="add-mode" value={value} checked={mode === value} onChange={() => setMode(value)} className="sr-only" />
                {t(`rooms.add.${value}`)}
              </label>
            ))}
          </div>
        </fieldset>
        <Field label={t("rooms.field.dormitory")} required htmlFor="add-dormitory">
          <select id="add-dormitory" value={dormitoryId} onChange={(e) => setDormitoryId(e.target.value)} className={selectCls}>
            <option value="">{t("rooms.field.choose")}</option>
            {dormitories.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
          </select>
        </Field>
        <Field label={t("rooms.field.floor")} htmlFor="add-floor">
          <input id="add-floor" type="number" value={floor} onChange={(e) => setFloor(e.target.value)} min={-5} max={100} className={inputCls} />
        </Field>
        {mode === "one" ? (
          <Field label={t("rooms.field.number")} required htmlFor="add-number">
            <input id="add-number" value={number} onChange={(e) => setNumber(e.target.value)} maxLength={20} className={inputCls} />
          </Field>
        ) : (
          <>
            <Field label={t("rooms.add.from")} required htmlFor="add-from">
              <input id="add-from" inputMode="numeric" value={from} onChange={(e) => setFrom(e.target.value)} maxLength={6} className={inputCls} />
            </Field>
            <Field label={t("rooms.add.to")} required htmlFor="add-to">
              <input id="add-to" inputMode="numeric" value={to} onChange={(e) => setTo(e.target.value)} maxLength={6} className={inputCls} />
            </Field>
          </>
        )}
        <Field label={t("rooms.field.type")} required htmlFor="add-type">
          <select id="add-type" value={typeId} onChange={(e) => setTypeId(e.target.value)} className={selectCls}>
            <option value="">{t("rooms.field.choose")}</option>
            {types.map((type) => <option key={type.id} value={type.id}>{type.name}</option>)}
          </select>
        </Field>
        <Field label={t("rooms.field.places")} required htmlFor="add-places">
          <input id="add-places" type="number" value={places} onChange={(e) => setPlaces(e.target.value)} min={1} max={MAX_ROOM_CAPACITY} className={inputCls} />
        </Field>
        <div className="flex flex-wrap items-end gap-x-5">
          <label htmlFor="add-bathroom" className="flex min-h-11 items-center gap-2.5 text-sm font-medium text-ink-2">
            <input id="add-bathroom" type="checkbox" checked={bathroom} onChange={(e) => setBathroom(e.target.checked)} className={checkCls} />
            {t("rooms.mark.bathroom")}
          </label>
          <label htmlFor="add-kitchen" className="flex min-h-11 items-center gap-2.5 text-sm font-medium text-ink-2">
            <input id="add-kitchen" type="checkbox" checked={kitchen} onChange={(e) => setKitchen(e.target.checked)} className={checkCls} />
            {t("rooms.mark.kitchen")}
          </label>
        </div>

        {/* What will be created, before anything is sent. */}
        <div className="rounded-lg border border-line-strong bg-surface-2 px-3.5 py-2.5 text-sm text-ink-2 sm:col-span-2 lg:col-span-3" aria-live="polite">
          {range && "problem" in range && <p className="font-medium text-ink">{range.problem}</p>}
          {range && "numbers" in range && <p>{t("rooms.add.preview", { count: range.numbers.length, first: range.numbers[0], last: range.numbers[range.numbers.length - 1] })}</p>}
          <p>{t("rooms.add.bedsEach", { letters })}</p>
        </div>
        <div className="sm:col-span-2 lg:col-span-3">
          <button type="submit" disabled={busy || !dormitoryId || !typeId || (mode === "one" ? !number.trim() : !range || "problem" in range)} className={btn.primary}>
            {busy ? <><Spinner /> {t("rooms.working")}</> : t("rooms.add.button")}
          </button>
        </div>
      </form>
    </Card>
  );
}
