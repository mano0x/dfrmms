/**
 * Onboarding on the server (lib/onboarding.ts). Server only.
 *
 * "New here?" reads, without any session, the dormitories in use with their
 * address, office times, coordinates and newest welcome text: nothing about
 * any person. The student's welcome cards and first-week checklist come
 * from the student's own record, stay and ticks.
 */
import { createHash } from "node:crypto";
import { Query } from "node-appwrite";
import { adminServices } from "../appwrite/server";
import { DATABASE_ID, TABLES } from "../appwrite/config";
import type { Actor } from "../access";
import { today } from "../accommodation";
import { checklistItems } from "../dorm-documents";
import { firstError } from "../maintenance";
import { decodeWeek } from "../office-times";
import { checklistShown, hasOnboarding, mapLink, tickSchema, type MyOnboarding, type NewHereDormitory } from "../onboarding";
import { newestOf } from "./dorm-documents";
import { HttpError } from "./http";
import { oneAtATime } from "./limiter";
import { residenceFor } from "./accommodation";

const db = (tableId: string) => ({ databaseId: DATABASE_ID, tableId });
const NO_PERMISSION = "You do not have permission to do this.";
/** The key of an item: a short hash of its words, so a tick stays when a new version keeps the same item. */
export const itemKeyOf = (text: string): string => createHash("sha256").update(text.trim()).digest("hex").slice(0, 16);
export const tickRowId = (studentId: string, itemKey: string): string => createHash("sha256").update(`checklist-tick:${studentId}:${itemKey}`).digest("hex").slice(0, 32);

const PUBLIC_CACHE_MS = 60 * 1000;
let kept: { at: number; dormitories: NewHereDormitory[] } | null = null;

/** The public "New here?": every dormitory in use. The answer of the last reading is used again for a minute. */
export async function newHereFacts(now: Date = new Date()): Promise<NewHereDormitory[]> {
  if (kept && now.getTime() - kept.at < PUBLIC_CACHE_MS) return kept.dormitories;
  const { rows } = await adminServices().tablesDB.listRows({ ...db(TABLES.dormitories), queries: [Query.limit(100)] });
  const used = rows.filter((row) => row.active !== false).sort((a, b) => String(a.name).localeCompare(String(b.name)));
  const dormitories = await Promise.all(used.map(async (row): Promise<NewHereDormitory> => {
    const welcome = await newestOf(row.$id, "welcome");
    return {
      name: String(row.name), address: row.address ? String(row.address) : null, officeDays: decodeWeek(row.officeTimes), officeNote: row.officeNote ? String(row.officeNote) : null,
      map: mapLink(row.latitude, row.longitude), welcome: welcome ? { title: welcome.title, body: welcome.body, version: welcome.version } : null,
    };
  }));
  kept = { at: now.getTime(), dormitories };
  return dormitories;
}

/** The student's welcome cards and, in the first 30 days of the stay, the checklist of their dormitory with their ticks. Students only. */
export async function myOnboarding(actor: Actor): Promise<MyOnboarding> {
  if (!hasOnboarding(actor)) throw new HttpError(403, NO_PERMISSION);
  const { tablesDB } = adminServices();
  const [profile, residence] = await Promise.all([tablesDB.getRow({ ...db(TABLES.users), rowId: actor.id }).catch(() => null), residenceFor(actor.id)]);
  const welcomeDone = !!profile?.welcomeDoneAt;
  if (!residence) return { welcomeDone, checklist: null, map: null };
  // Item 36 (FR-LO-01): a link to a public map at the coordinates of the student's dormitory, when they are entered.
  const [stay, dormitory] = await Promise.all([
    tablesDB.getRow({ ...db(TABLES.allocations), rowId: residence.allocationId }).catch(() => null),
    tablesDB.getRow({ ...db(TABLES.dormitories), rowId: residence.dormitoryId }).catch(() => null),
  ]);
  const link = mapLink(dormitory?.latitude, dormitory?.longitude);
  const map = link ? { dormitory: residence.dormitoryName, link } : null;
  if (!stay || !checklistShown(String(stay.startDate), today())) return { welcomeDone, checklist: null, map };
  const doc = await newestOf(residence.dormitoryId, "checklist");
  if (!doc) return { welcomeDone, checklist: null, map };
  const { rows } = await tablesDB.listRows({ ...db(TABLES.checklistTicks), queries: [Query.equal("studentId", actor.id), Query.limit(200)] });
  // The filter is applied again here: a student never gets the ticks of somebody else.
  const done = new Set(rows.filter((r) => r.studentId === actor.id && r.done === true).map((r) => r.itemKey as string));
  const items = checklistItems(doc.body).map((text) => ({ key: itemKeyOf(text), text, done: done.has(itemKeyOf(text)) }));
  return { welcomeDone, checklist: { dormitory: residence.dormitoryName, version: doc.version, items }, map };
}

/** "Skip" or "Done" on the welcome cards: they are not shown again at sign-in. Students only. */
export async function finishWelcome(actor: Actor): Promise<{ welcomeDone: true }> {
  if (!hasOnboarding(actor)) throw new HttpError(403, NO_PERMISSION);
  await adminServices().tablesDB.updateRow({ ...db(TABLES.users), rowId: actor.id, data: { welcomeDoneAt: new Date().toISOString() } });
  return { welcomeDone: true };
}

/**
 * Tick an item of the checklist, or take the tick back. Students only.
 * Body: { itemKey, done }. The item must be one of the newest checklist of
 * the student's own dormitory, shown now; one row per student and item.
 */
export async function tickItem(actor: Actor, body: unknown): Promise<{ itemKey: string; done: boolean }> {
  if (!hasOnboarding(actor)) throw new HttpError(403, NO_PERMISSION);
  const parsed = tickSchema.safeParse(body);
  if (!parsed.success) throw new HttpError(400, firstError(parsed));
  const { itemKey, done } = parsed.data;
  return oneAtATime("checklist-tick", actor.id, async () => {
    const mine = await myOnboarding(actor);
    if (!mine.checklist || !mine.checklist.items.some((item) => item.key === itemKey)) throw new HttpError(404, "Item not found.");
    const residence = await residenceFor(actor.id);
    const { tablesDB } = adminServices();
    const rowId = tickRowId(actor.id, itemKey);
    const data = { studentId: actor.id, dormitoryId: residence!.dormitoryId, itemKey, done, updatedAt: new Date().toISOString() };
    const existing = await tablesDB.getRow({ ...db(TABLES.checklistTicks), rowId }).catch(() => null);
    if (existing) await tablesDB.updateRow({ ...db(TABLES.checklistTicks), rowId, data });
    else await tablesDB.createRow({ ...db(TABLES.checklistTicks), rowId, permissions: [], data });
    return { itemKey, done };
  });
}
