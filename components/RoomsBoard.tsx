"use client";
import { useEffect, useMemo, useState } from "react";
import { MAX_ROOM_CAPACITY, ROOM_STATUS_VALUES, type RoomStatus } from "@/lib/accommodation";
import { bedLetters } from "@/lib/bed-plan";
import { byUsualPlaces, freeBedsOf, occupancyByType, occupancyOf, roomMatches, usualPlaces, type Occupancy, type RoomBeds } from "@/lib/beds";
import { useWords } from "@/lib/LanguageContext";
import { valueWord } from "@/lib/queue-words";
import { errorMessage } from "@/lib/reports";
import { blockBed, chooseBed, saveRoom, type Accommodation } from "@/lib/rooms";
import { Alert, Card, EmptyState, Field, Icon, Spinner, btn, cx, inputCls, selectCls } from "./ui";

type Room = Accommodation["rooms"][number];
type Note = { tone: "success" | "error"; text: string } | null;

const th = "px-3 py-3 font-medium first:pl-5 last:pr-5";
const td = "px-3 py-3.5 align-top text-ink-2 first:pl-5 last:pr-5";
const num = "text-right tabular-nums";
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
 * The Rooms page (Phase 2 of the upgrade), laid out as in the owner's
 * prototype (docs/prototype/admin, "phase2-rooms-and-beds"): five counts, how
 * full each dormitory is, a table by room type, every room with one slot per
 * bed, and the common areas.
 *
 * Every number is worked out from the rooms the server sent, with the pure
 * functions of lib/beds.ts. The page decides nothing about what is allowed:
 * each button calls a server route, and the server applies the rules.
 *
 * The prototype marks an overdue or repeated fault in orange. This site is
 * black, white and grey by the owner's earlier decision, so the same rows
 * stand out by a grey band, bold text, a thick border and an icon instead.
 */
export function RoomsBoard({ data, reload }: { data: Accommodation; reload: () => Promise<unknown> }) {
  const { t, messages } = useWords();
  const { dormitories, roomTypes, rooms, sharedAreas } = data;
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<Note>(null);
  const [roomTypeId, setRoomTypeId] = useState("");
  const [freeBed, setFreeBed] = useState(false);
  const [q, setQ] = useState("");
  const [openId, setOpenId] = useState<string | null>(null);

  /** Run one change, read everything again so every number is right, and say what happened. Answers whether it worked. */
  const act = async (work: () => Promise<unknown>, done: string): Promise<boolean> => {
    setBusy(true);
    setNote(null);
    try {
      await work();
      await reload();
      setNote({ tone: "success", text: done });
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
  /** The usual number of beds of a room type, from its rooms or its name; used only to order the types as people expect. */
  const usualOf = (typeId: string, name: string) => usualPlaces(name, rooms.filter((room) => room.roomTypeId === typeId && room.status !== "closed").map((room) => room.beds.length || room.capacity));
  const typeRows = byUsualPlaces(occupancyByType(rooms.map((room) => ({ ...bedsOf(room), roomTypeId: room.roomTypeId, roomTypeName: room.roomTypeName }))), (row) => usualOf(row.roomTypeId, row.name));
  const typeChips = byUsualPlaces(roomTypes.filter((type) => type.active || rooms.some((room) => room.roomTypeId === type.id)), (type) => usualOf(type.id, type.name));
  const shown = rooms.filter((room) =>
    roomMatches(
      { ...bedsOf(room), dormitoryId: room.dormitoryId, roomTypeId: room.roomTypeId, number: room.number, residentNames: residentsOf(room), dormitoryName: dormitoryName(room.dormitoryId) },
      { roomTypeId, freeBed, q },
    ),
  );
  const openRoom = rooms.find((room) => room.id === openId) ?? null;
  const withoutBed = rooms.reduce((sum, room) => sum + room.withoutBed.length, 0);
  const withRepeat = rooms.filter((room) => room.repeatFaults.length > 0).length;

  /** "Double (2 beds)" when every room of the type has the same number of beds; otherwise the name alone. */
  const typeLabel = (typeId: string, name: string) => {
    const places = [...new Set(rooms.filter((room) => room.roomTypeId === typeId && room.status !== "closed").map((room) => room.beds.length))];
    if (places.length !== 1 || places[0] === 0) return name;
    return places[0] === 1 ? t("rooms.type.bedsOne", { name }) : t("rooms.type.bedsMany", { name, count: places[0] });
  };

  const counts: { label: string; value: number; strong?: boolean; alert?: boolean }[] = [
    { label: t("rooms.count.rooms"), value: all.rooms },
    { label: t("rooms.count.beds"), value: all.beds },
    { label: t("rooms.count.free"), value: all.free, strong: true },
    { label: t("rooms.count.openFault"), value: rooms.filter((room) => room.openFaults > 0).length },
    { label: t("rooms.count.repeatFault"), value: withRepeat, alert: withRepeat > 0 },
  ];

  /** One dormitory, or all of them: the share that is filled, a bar, and the numbers behind it. */
  const occupancyCard = (o: Occupancy, name: string) => {
    const words = o.beds ? `${t("rooms.occupancy.filledOf", { filled: o.filled, beds: o.beds })} · ${t("rooms.occupancy.free", { free: o.free })}${o.blocked ? t("rooms.occupancy.blocked", { blocked: o.blocked }) : ""}` : t("rooms.occupancy.none");
    return (
      <div key={name} className="rounded-xl border border-line p-4">
        <p className="text-sm font-semibold text-ink">{name}</p>
        <p className="mt-1 text-2xl font-bold tracking-tight text-ink">{o.beds ? t("rooms.occupancy.percent", { percent: o.percent }) : "—"}</p>
        <div className="mt-3 h-1.5 w-full overflow-hidden rounded-full bg-surface-2 ring-1 ring-inset ring-line-strong" role="img" aria-label={`${name}: ${words}`}>
          <div className="h-full rounded-full bg-ink" style={{ width: `${o.percent}%` }} />
        </div>
        <p className="mt-3 text-sm text-ink-2">
          {o.beds ? (
            <>
              {t("rooms.occupancy.filledOf", { filled: o.filled, beds: o.beds })} · <span className="font-semibold text-ink">{t("rooms.occupancy.free", { free: o.free })}</span>
              {o.blocked ? t("rooms.occupancy.blocked", { blocked: o.blocked }) : ""}
            </>
          ) : (
            t("rooms.occupancy.none")
          )}
        </p>
      </div>
    );
  };

  /** One slot per bed: a solid slot with the resident's name, a dashed slot for a free bed. */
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
                bed.state === "occupied" ? "border-ink text-ink" : "border-dashed border-line-strong text-muted",
              )}
            >
              <span className="font-bold text-ink">{bed.letter}</span>
              <span className="min-w-0 break-words">{bed.state === "occupied" ? bed.residentName : bed.state === "blocked" ? t("rooms.bed.blocked") : t("rooms.bed.free")}</span>
            </li>
          ))}
        </ul>
      )}
      {room.withoutBed.length > 0 && <p className="mt-1.5 text-xs font-medium text-ink">{t("rooms.withoutBed", { names: room.withoutBed.map((r) => r.residentName).join(", ") })}</p>}
    </div>
  );

  /** The last column: a repeated fault first, then a room that is not available, then how many beds are free. */
  const noteOf = (room: Room) => {
    if (room.repeatFaults.length > 0) {
      return (
        <span className="inline-flex items-start gap-1.5 font-bold text-ink">
          <Icon.Alert width={14} height={14} className="mt-0.5 shrink-0" />
          {t("rooms.mark.repeat", { kinds: room.repeatFaults.map((kind) => valueWord(messages, "category", kind)).join(", ").toLowerCase() })}
        </span>
      );
    }
    if (room.status !== "available") return <span className="font-semibold text-ink">{t(`rooms.status.${room.status}`)}</span>;
    const free = freeBedsOf(bedsOf(room));
    if (room.beds.length === 0) return "—";
    return free === 0 ? t("rooms.note.full") : free === 1 ? t("rooms.note.freeOne") : t("rooms.note.freeMany", { count: free });
  };

  const roomName = (room: Room) => `${dormitoryName(room.dormitoryId)} · ${room.number}`;
  const open = (room: Room) => {
    setOpenId(room.id);
    setNote(null);
  };
  const chip = (on: boolean) => cx("min-h-11 rounded-lg border px-3.5 text-sm font-medium transition focus:outline-none focus-visible:ring-4 focus-visible:ring-ring", on ? "border-2 border-ink bg-surface-2 text-ink" : "border-line text-ink-2 hover:border-line-strong hover:text-ink");

  return (
    <div>
      {note && !openRoom && <div className="mb-5"><Alert tone={note.tone}>{note.text}</Alert></div>}

      {/* The counts, all worked out from the rooms below. */}
      <dl className="mb-5 grid grid-cols-2 gap-3 lg:grid-cols-5">
        {counts.map((c) => (
          <div key={c.label} className={cx("rounded-xl border bg-surface p-4", c.alert ? "border-2 border-ink" : c.strong ? "border-ink" : "border-line")}>
            <dt className={cx("flex items-center gap-1.5 text-sm", c.strong || c.alert ? "font-semibold text-ink" : "text-muted")}>
              {c.alert && <Icon.Alert width={14} height={14} />}
              {c.label}
            </dt>
            <dd className="mt-0.5 text-2xl font-bold tabular-nums text-ink">{c.value}</dd>
          </div>
        ))}
      </dl>

      {withoutBed > 0 && <div className="mb-5"><Alert tone="info">{t("rooms.noBedAlert", { count: withoutBed })}</Alert></div>}

      <div className="mb-5 grid gap-5 lg:grid-cols-3">
        <Card className="p-5 lg:col-span-2">
          <h2 className="text-base font-semibold text-ink">{t("rooms.occupancy.title")}</h2>
          <div className="mt-4 grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
            {occupancyCard(all, t("rooms.occupancy.all"))}
            {dormitories.map((d) => occupancyCard(occupancyOf(rooms.filter((room) => room.dormitoryId === d.id).map(bedsOf)), d.name))}
          </div>
        </Card>
        <Card className="overflow-x-auto p-5">
          <h2 className="text-base font-semibold text-ink">{t("rooms.types.title")}</h2>
          <table className="mt-3 w-full text-sm">
            <thead>
              <tr className={headCls}>
                <th className="py-2.5 pr-2 font-medium">{t("rooms.col.type")}</th>
                <th className={cx("px-2 py-2.5 font-medium", num)}>{t("rooms.col.rooms")}</th>
                <th className={cx("px-2 py-2.5 font-medium", num)}>{t("rooms.col.beds")}</th>
                <th className={cx("px-2 py-2.5 font-medium", num)}>{t("rooms.col.filled")}</th>
                <th className={cx("py-2.5 pl-2 font-medium", num)}>{t("rooms.col.free")}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {typeRows.map((row) => (
                <tr key={row.roomTypeId}>
                  <td className="py-3 pr-2 font-semibold text-ink">{typeLabel(row.roomTypeId, row.name)}</td>
                  <td className={cx("px-2 py-3 text-ink-2", num)}>{row.rooms}</td>
                  <td className={cx("px-2 py-3 text-ink-2", num)}>{row.beds}</td>
                  <td className={cx("px-2 py-3 text-ink-2", num)}>{row.filled}</td>
                  <td className={cx("py-3 pl-2 text-ink-2", num)}>{row.free}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </Card>
      </div>

      <Card className="p-5">
        <div className="flex flex-col gap-3 lg:flex-row lg:items-end">
          <div className="min-w-0 flex-1">
            <Field label={t("rooms.search")} htmlFor="rooms-search">
              <input id="rooms-search" type="search" value={q} onChange={(e) => setQ(e.target.value)} maxLength={60} className={inputCls} />
            </Field>
          </div>
          <div role="group" aria-label={t("rooms.chips")} className="flex flex-wrap gap-2">
            <button type="button" aria-pressed={!roomTypeId && !freeBed} className={chip(!roomTypeId && !freeBed)} onClick={() => { setRoomTypeId(""); setFreeBed(false); }}>
              {t("rooms.chip.all")}
            </button>
            {typeChips.map((type) => (
              <button key={type.id} type="button" aria-pressed={roomTypeId === type.id} className={chip(roomTypeId === type.id)} onClick={() => setRoomTypeId(roomTypeId === type.id ? "" : type.id)}>
                {type.name}
              </button>
            ))}
            <button type="button" aria-pressed={freeBed} className={chip(freeBed)} onClick={() => setFreeBed(!freeBed)}>
              {t("rooms.chip.free")}
            </button>
          </div>
        </div>
        <p className="mt-3 text-sm text-muted" aria-live="polite">{t("rooms.list.shown", { shown: shown.length, total: rooms.length })}</p>

        {shown.length === 0 ? (
          <div className="mt-4"><EmptyState title={t("rooms.list.empty.title")} body={t("rooms.list.empty.body")} /></div>
        ) : (
          <>
            {/* On a phone each room is a card; from large width a table, as in the prototype. */}
            <ul className="mt-4 space-y-3 lg:hidden">
              {shown.map((room) => (
                <li key={room.id} className={cx("rounded-xl border p-4", room.repeatFaults.length > 0 ? "border-2 border-ink bg-surface-2" : "border-line")}>
                  <div className="flex flex-wrap items-baseline justify-between gap-x-3">
                    <button type="button" className="inline-flex min-h-11 items-center text-left font-bold text-ink underline underline-offset-4" onClick={() => open(room)} aria-label={t("rooms.openRoom", { number: room.number })}>
                      {roomName(room)}
                    </button>
                    <p className="text-sm text-muted">{room.roomTypeName} · {t("rooms.used", { filled: room.occupiedToday, places: room.beds.length })}</p>
                  </div>
                  <div className="mt-2">{slots(room)}</div>
                  <p className="mt-3 text-sm text-ink-2">{noteOf(room)}</p>
                  <p className="mt-1 text-xs text-muted">{t("rooms.col.openFaults")}: {room.openFaults} · {t("rooms.col.reports60")}: {room.reports60}</p>
                </li>
              ))}
            </ul>
            <div className="mt-2 hidden overflow-x-auto lg:block">
              <table className="w-full text-sm">
                <thead>
                  <tr className={headCls}>
                    <th className={th}>{t("rooms.col.room")}</th>
                    <th className={th}>{t("rooms.col.type")}</th>
                    <th className={th}>{t("rooms.col.beds")}</th>
                    <th className={cx(th, num)}>{t("rooms.col.used")}</th>
                    <th className={cx(th, num)}>{t("rooms.col.openFaults")}</th>
                    <th className={cx(th, num)}>{t("rooms.col.reports60")}</th>
                    <th className={th}>{t("rooms.col.note")}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-line">
                  {shown.map((room) => (
                    <tr key={room.id} className={cx(room.repeatFaults.length > 0 && "bg-surface-2")}>
                      <td className={td}>
                        <button type="button" className="text-left font-bold text-ink underline-offset-4 hover:underline focus:outline-none focus-visible:underline" onClick={() => open(room)} aria-label={t("rooms.openRoom", { number: room.number })}>
                          {roomName(room)}
                        </button>
                      </td>
                      <td className={td}>{room.roomTypeName}</td>
                      <td className={td}>{slots(room)}</td>
                      <td className={cx(td, num, "whitespace-nowrap")}>{t("rooms.used", { filled: room.occupiedToday, places: room.beds.length })}</td>
                      <td className={cx(td, num)}>{room.openFaults}</td>
                      <td className={cx(td, num)}>{room.reports60}</td>
                      <td className={td}>{noteOf(room)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </>
        )}
        <p className="mt-4 text-xs text-muted">{t("rooms.footnote")}</p>
      </Card>

      <Card className="mt-5 p-5">
        <h2 className="text-base font-semibold text-ink">{t("rooms.shared.title")}</h2>
        {sharedAreas.length === 0 ? (
          <p className="mt-2 text-sm text-ink-2">{t("rooms.shared.empty")}</p>
        ) : (
          <div className="mt-2 overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className={headCls}>
                  <th className={th}>{t("rooms.col.area")}</th>
                  <th className={cx(th, num)}>{t("rooms.col.openFaults")}</th>
                  <th className={cx(th, num)}>{t("rooms.col.reports60")}</th>
                  <th className={th}>{t("rooms.col.note")}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {sharedAreas.map((row) => (
                  <tr key={`${row.dormitoryId}-${row.area}`} className={cx(row.repeat.length > 0 && "bg-surface-2")}>
                    <td className={cx(td, "font-bold text-ink")}>{row.dormitoryName || "—"} · {valueWord(messages, "area", row.area)}</td>
                    <td className={cx(td, num)}>{row.open}</td>
                    <td className={cx(td, num)}>{row.recent}</td>
                    <td className={td}>
                      {row.repeat.length > 0 ? (
                        <span className="inline-flex items-start gap-1.5 font-bold text-ink">
                          <Icon.Alert width={14} height={14} className="mt-0.5 shrink-0" />
                          {t("rooms.mark.repeat", { kinds: row.repeat.map((kind) => valueWord(messages, "category", kind)).join(", ").toLowerCase() })}
                        </span>
                      ) : (
                        t("rooms.shared.noIssues")
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>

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
            {/* Closing a room does not move the people who live in it. The administrator reads that before saving. */}
            {status === "closed" && room.status !== "closed" && room.occupiedToday > 0 && (
              <p role="alert" className="mt-2 rounded-lg border-2 border-ink p-2.5 text-sm font-medium text-ink">
                {t(room.occupiedToday === 1 ? "rooms.close.warning.one" : "rooms.close.warning.many", { count: room.occupiedToday })}
              </p>
            )}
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
