/**
 * Office times on the server (lib/office-times.ts): the list a page gets,
 * and saving the times of one dormitory. Server only.
 *
 * Who the caller is, and for a student which dormitory they live in, come
 * from the server's own records. A student gets the times of their own
 * dormitory, or of every dormitory in use when they have no room, and never
 * the name of the administrator who set them.
 *
 * Saving writes the times and the entry in the security event log in one
 * transaction. Nothing is deleted: an office that is never open has seven
 * closed days.
 */
import { Query } from "node-appwrite";
import { adminServices } from "../appwrite/server";
import { DATABASE_ID, TABLES } from "../appwrite/config";
import type { Actor } from "../access";
import { firstError } from "../maintenance";
import {
  OFFICE_TIMES_CHANGES_PER_HOUR, OFFICE_TIMES_WINDOW_MS, canReadOfficeTimes, canSetOfficeTimes, decodeWeek, encodeWeek, officeTimesDetail, officeTimesInputSchema,
  officeTimesLimitProblem, type OfficeTimes, type OfficeTimesForAdmin, type OfficeTimesList,
} from "../office-times";
import { currentDormitoryId } from "./accommodation";
import { recordEvent } from "./events";
import { HttpError } from "./http";
import { oneAtATime } from "./limiter";
import { currentNames } from "./names";
import { inTransaction } from "./transaction";

const table = { databaseId: DATABASE_ID, tableId: TABLES.dormitories };
const eventTable = { databaseId: DATABASE_ID, tableId: TABLES.securityEvents };
const NOT_FOUND = "Dormitory not found.";
const NO_PERMISSION = "You do not have permission to do this.";
const isId = (value: string) => /^[A-Za-z0-9._-]{1,36}$/.test(value);

type Stored = OfficeTimes & { setById: string | null };

// eslint-disable-next-line @typescript-eslint/no-explicit-any
const toStored = (row: any): Stored => ({
  dormitoryId: row.$id, dormitoryName: String(row.name ?? ""), days: decodeWeek(row.officeTimes), note: row.officeNote ? String(row.officeNote) : null,
  setAt: row.officeTimesSetAt ?? null, setById: row.officeTimesSetById ?? null,
});

/** The dormitories in use, by name. A dormitory office has a handful of them. */
async function dormitoriesInUse(): Promise<Stored[]> {
  const { rows } = await adminServices().tablesDB.listRows({ ...table, queries: [Query.limit(100)] });
  return rows.filter((row) => row.active !== false).map(toStored).sort((a, b) => a.dormitoryName.localeCompare(b.dormitoryName));
}

/** What a student is sent about one dormitory: the times and the note, and nothing about anybody's account. */
const forStudent = (office: Stored): OfficeTimes => ({ dormitoryId: office.dormitoryId, dormitoryName: office.dormitoryName, days: office.days, note: office.note, setAt: office.setAt });

/**
 * The office times the caller may see. An administrator gets every
 * dormitory in use, with who set the times. A student gets the dormitory
 * they live in today, or every dormitory in use when they have no room.
 */
export async function listOfficeTimes(actor: Actor): Promise<OfficeTimesList<OfficeTimes | OfficeTimesForAdmin>> {
  if (!canReadOfficeTimes(actor)) throw new HttpError(403, NO_PERMISSION);
  if (actor.role === "admin") {
    const [offices, names] = await Promise.all([dormitoriesInUse(), currentNames()]);
    return { offices: offices.map((office) => ({ ...forStudent(office), setByName: office.setById ? names.get(office.setById) ?? null : null })), own: false };
  }
  // Where the student lives comes from their allocation, never from the request.
  const [offices, home] = await Promise.all([dormitoriesInUse(), currentDormitoryId(actor.id)]);
  const mine = home ? offices.filter((office) => office.dormitoryId === home) : [];
  return mine.length ? { offices: mine.map(forStudent), own: true } : { offices: offices.map(forStudent), own: false };
}

/** Save the office times of one dormitory. Administrators only. Body: { days: seven of null or { from, to }, note? }. */
export async function setOfficeTimes(actor: Actor, dormitoryId: string, body: unknown, request?: Request): Promise<OfficeTimesForAdmin> {
  if (!canSetOfficeTimes(actor)) throw new HttpError(403, NO_PERMISSION);
  if (!isId(dormitoryId)) throw new HttpError(404, NOT_FOUND);
  const parsed = officeTimesInputSchema.safeParse(body);
  if (!parsed.success) throw new HttpError(400, firstError(parsed));
  const input = parsed.data;

  // Counting and writing happen one after the other for one administrator, so two requests sent together cannot both pass the limit.
  return oneAtATime("office-times", actor.id, async () => {
    const row = await adminServices().tablesDB.getRow({ ...table, rowId: dormitoryId }).catch(() => null);
    // A dormitory that is not in use has no office to visit: it is answered like one that does not exist.
    if (!row || row.active === false) throw new HttpError(404, NOT_FOUND);

    const since = new Date(Date.now() - OFFICE_TIMES_WINDOW_MS).toISOString();
    const { total } = await adminServices().tablesDB.listRows({
      ...eventTable, queries: [Query.equal("type", "office-times-set"), Query.equal("actorId", actor.id), Query.greaterThan("createdAt", since), Query.limit(1)],
    });
    const over = officeTimesLimitProblem(total);
    if (over) {
      await recordEvent({ type: "rate-limited", outcome: "refused", actorId: actor.id, actorRole: actor.role, targetType: "office-times", detail: `Hourly limit of ${OFFICE_TIMES_CHANGES_PER_HOUR} changes reached.` }, request);
      throw new HttpError(429, over);
    }

    const at = new Date().toISOString();
    const name = String(row.name ?? "");
    // The times and their entry in the log are written together.
    await inTransaction(async (transactionId) => {
      await adminServices().tablesDB.updateRow({
        ...table, rowId: dormitoryId, transactionId, data: { officeTimes: encodeWeek(input.days), officeNote: input.note || null, officeTimesSetAt: at, officeTimesSetById: actor.id },
      });
      await recordEvent({
        type: "office-times-set", outcome: "ok", actorId: actor.id, actorRole: actor.role, targetType: "dormitory", targetId: dormitoryId, detail: officeTimesDetail(name, input.days, input.note),
      }, request, transactionId);
    });
    return { dormitoryId, dormitoryName: name, days: input.days, note: input.note || null, setAt: at, setByName: actor.name };
  });
}
