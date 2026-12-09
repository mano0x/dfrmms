/**
 * The real details of the dormitory that somebody still has to enter
 * (item 27 of the order of 2026-12-07; FR-SET-02).
 *
 * The system was built with amounts and times the developer chose, and
 * with dormitories whose address was never typed in. This file turns the
 * rows of the project into ONE list: what is entered, what is not, and on
 * which page each detail is typed. Pure: no call to a service and no import,
 * so that a script can load it directly. The list is printed by
 * `npm run details:check`, which only reads.
 *
 * The list names dormitories and room types. It holds nothing about a
 * person and never shows a telephone number: only "entered" or not.
 */
export type DetailState = "entered" | "not entered" | "default amount";
export type DetailGroup = "Dormitory" | "Room type" | "Rooms" | "Settings file";
export type DetailLine = { group: DetailGroup; subject: string; what: string; state: DetailState; where: string };

/** A text that was put in the place of an address by the migration and by the test set-up. It is not an address. */
export const ADDRESS_PLACEHOLDERS = ["address not entered yet"];

const filled = (value: unknown): boolean => typeof value === "string" && value.trim() !== "";
export const hasAddress = (value: unknown): boolean => filled(value) && !ADDRESS_PLACEHOLDERS.includes(String(value).trim().toLowerCase());

/** Where each detail is typed. The pages are the administrator's. */
export const WHERE = {
  address: "Page \"Rooms\" (/admin/accommodation) > Dormitories > Change dormitory",
  officeTimes: "Page \"Notices\" (/admin/notices) > Office times",
  dutyPhone: "Page \"Notices\" (/admin/notices) > Duty numbers for emergencies",
  rent: "Page \"Payments\" (/admin/payments) > Monthly rent per room type > Change",
  rooms: "Page \"Rooms\" (/admin/accommodation) > Rooms",
  file: "The settings file (lib/settings.ts): give the value to the developer",
} as const;

type Row = Record<string, unknown>;
const nameOf = (row: Row): string => (filled(row.name) ? String(row.name) : "(no name)");
const inUse = (row: Row): boolean => row.active !== false;

/** A value of the settings file that no dormitory has confirmed: its name, what is needed, and what it is now. */
export type OpenSetting = { name: string; needs: string; now: string };

/** What the settings file holds now for one of its values, as short words. */
export function settingNow(name: string, value: unknown): string {
  if (name === "rentCentsByRoomType") return Object.entries(value as Record<string, number>).map(([id, cents]) => `${id}: ${(cents / 100).toFixed(2)} EUR`).join(", ");
  if (name === "keyReplacementFeeCents") return `${(Number(value) / 100).toFixed(2)} EUR`;
  if (name === "responseHours") return Object.entries(value as Record<string, number>).map(([urgency, hours]) => `${urgency}: ${hours} h`).join(", ");
  if (value && typeof value === "object") return Object.entries(value as Record<string, unknown>).map(([key, part]) => `${key}: ${String(part)}`).join(", ");
  return String(value);
}

/** The unconfirmed values of the settings file, each with what it is now. */
export function openSettings(settings: Record<string, unknown>, unconfirmed: readonly { name: string; needs: string }[]): OpenSetting[] {
  return unconfirmed.map(({ name, needs }) => ({ name, needs, now: settingNow(name, settings[name]) }));
}

/**
 * The whole list, in a fixed order: dormitories by name (address, office
 * times, duty telephone), room types by name (monthly rent), the rooms that
 * still need a look, and the values of the settings file that no dormitory
 * has confirmed. A dormitory or a room type that is switched off is left out.
 */
export function detailLines(project: { dormitories: Row[]; roomTypes: Row[]; rooms: Row[]; settings: readonly OpenSetting[] }): DetailLine[] {
  const lines: DetailLine[] = [];
  const byName = (a: Row, b: Row) => nameOf(a).localeCompare(nameOf(b));

  for (const dormitory of project.dormitories.filter(inUse).sort(byName)) {
    const subject = nameOf(dormitory);
    lines.push({ group: "Dormitory", subject, what: "Address", state: hasAddress(dormitory.address) ? "entered" : "not entered", where: WHERE.address });
    lines.push({ group: "Dormitory", subject, what: "Office times", state: filled(dormitory.officeTimes) ? "entered" : "not entered", where: WHERE.officeTimes });
    lines.push({ group: "Dormitory", subject, what: "Duty telephone", state: filled(dormitory.dutyPhone) ? "entered" : "not entered", where: WHERE.dutyPhone });
  }

  for (const type of project.roomTypes.filter(inUse).sort(byName)) {
    // A rent typed by an administrator is stored with the room type; without one the amount of the settings file is charged.
    lines.push({ group: "Room type", subject: nameOf(type), what: "Monthly rent", state: typeof type.rentCents === "number" ? "entered" : "default amount", where: WHERE.rent });
  }

  const toReview = project.rooms.filter(inUse).filter((room) => room.needsReview === true).length;
  const rooms = project.rooms.filter(inUse).length;
  lines.push({
    group: "Rooms", subject: `${rooms} room${rooms === 1 ? "" : "s"}`,
    what: toReview === 0 ? "Type and number of beds of every room" : `Type and number of beds: ${toReview} room${toReview === 1 ? "" : "s"} still marked "to review"`,
    state: toReview === 0 ? "entered" : "not entered", where: WHERE.rooms,
  });

  for (const { name, needs, now } of project.settings) {
    lines.push({ group: "Settings file", subject: name, what: `${needs} Now: ${now}`, state: "default amount", where: WHERE.file });
  }
  return lines;
}

/** How many details are still open. */
export const openDetails = (lines: readonly DetailLine[]): number => lines.filter((line) => line.state !== "entered").length;

/** The list as text for a terminal: one line per detail, the open ones marked. */
export function describeDetails(lines: readonly DetailLine[]): string {
  const mark = (state: DetailState) => (state === "entered" ? "[x]" : "[ ]");
  const out: string[] = [];
  let group = "";
  for (const line of lines) {
    if (line.group !== group) {
      group = line.group;
      out.push("", group.toUpperCase());
    }
    out.push(`  ${mark(line.state)} ${line.subject} - ${line.what}: ${line.state}`);
    if (line.state !== "entered") out.push(`        where: ${line.where}`);
  }
  const open = openDetails(lines);
  out.push("", open === 0 ? "Every detail is entered." : `${open} of ${lines.length} details are still open.`);
  return out.join("\n").trim();
}
