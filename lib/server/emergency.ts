/**
 * Emergency help on the server (lib/emergency.ts): the duty numbers for the
 * public page, the administrator's list, and setting the number of one
 * dormitory. Server only.
 *
 * The public page is the one place where something from the database is
 * shown without signing in. It is read here, on the server, by the page
 * itself: there is no address under /api that answers without a session.
 * What is read is the name and the duty number of each dormitory in use,
 * and it is kept for a short time so that many visitors do not mean many
 * readings.
 *
 * Setting a number writes the number and the entry in the security event
 * log in one transaction. Nothing is deleted: taking a number off the page
 * stores "no number".
 */
import { Query } from "node-appwrite";
import { adminServices } from "../appwrite/server";
import { DATABASE_ID, TABLES } from "../appwrite/config";
import type { Actor } from "../access";
import {
  DUTY_CACHE_MS, DUTY_PHONE_CHANGES_PER_HOUR, DUTY_PHONE_WINDOW_MS, canSetDutyPhone, dutyPhoneDetail, dutyPhoneLimitProblem, dutyPhoneSchema, publicNumbers,
  type DutyNumber, type DutyPhoneForAdmin,
} from "../emergency";
import { firstError } from "../maintenance";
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

let kept: { at: number; numbers: DutyNumber[] } | null = null;

/**
 * The duty numbers for the public page: the name and the number of each
 * dormitory in use that has one. No session is needed and none is read.
 * The answer of the last reading is used again for a short time.
 */
export async function dutyNumbers(now: Date = new Date()): Promise<DutyNumber[]> {
  if (kept && now.getTime() - kept.at < DUTY_CACHE_MS) return kept.numbers;
  const { rows } = await adminServices().tablesDB.listRows({ ...table, queries: [Query.limit(100)] });
  kept = { at: now.getTime(), numbers: publicNumbers(rows.map((row) => ({ name: row.name, active: row.active, dutyPhone: row.dutyPhone }))) };
  return kept.numbers;
}

/** The administrator's list: every dormitory in use, its duty number if it has one, and who set it. */
export async function listDutyPhones(actor: Actor): Promise<{ dormitories: DutyPhoneForAdmin[] }> {
  if (!canSetDutyPhone(actor)) throw new HttpError(403, NO_PERMISSION);
  const [{ rows }, names] = await Promise.all([adminServices().tablesDB.listRows({ ...table, queries: [Query.limit(100)] }), currentNames()]);
  return {
    dormitories: rows
      .filter((row) => row.active !== false)
      .map((row) => ({
        dormitoryId: row.$id, dormitoryName: String(row.name ?? ""), phone: row.dutyPhone ? String(row.dutyPhone) : null,
        setAt: row.dutyPhoneSetAt ?? null, setByName: row.dutyPhoneSetById ? names.get(row.dutyPhoneSetById) ?? null : null,
      }))
      .sort((a, b) => a.dormitoryName.localeCompare(b.dormitoryName)),
  };
}

/** Set the duty number of one dormitory, or take it off the page with an empty one. Administrators only. Body: { phone }. */
export async function setDutyPhone(actor: Actor, dormitoryId: string, body: unknown, request?: Request): Promise<DutyPhoneForAdmin> {
  if (!canSetDutyPhone(actor)) throw new HttpError(403, NO_PERMISSION);
  if (!isId(dormitoryId)) throw new HttpError(404, NOT_FOUND);
  const parsed = dutyPhoneSchema.safeParse(body);
  if (!parsed.success) throw new HttpError(400, firstError(parsed));
  const phone = parsed.data.phone;

  // Counting and writing happen one after the other for one administrator, so two requests sent together cannot both pass the limit.
  return oneAtATime("duty-phone", actor.id, async () => {
    const row = await adminServices().tablesDB.getRow({ ...table, rowId: dormitoryId }).catch(() => null);
    // A dormitory that is not in use is not on the page: it is answered like one that does not exist.
    if (!row || row.active === false) throw new HttpError(404, NOT_FOUND);

    const since = new Date(Date.now() - DUTY_PHONE_WINDOW_MS).toISOString();
    const { total } = await adminServices().tablesDB.listRows({
      ...eventTable, queries: [Query.equal("type", "duty-phone-set"), Query.equal("actorId", actor.id), Query.greaterThan("createdAt", since), Query.limit(1)],
    });
    const over = dutyPhoneLimitProblem(total);
    if (over) {
      await recordEvent({ type: "rate-limited", outcome: "refused", actorId: actor.id, actorRole: actor.role, targetType: "duty-phone", detail: `Hourly limit of ${DUTY_PHONE_CHANGES_PER_HOUR} changes reached.` }, request);
      throw new HttpError(429, over);
    }

    const at = new Date().toISOString();
    const name = String(row.name ?? "");
    // The number and its entry in the log are written together.
    await inTransaction(async (transactionId) => {
      await adminServices().tablesDB.updateRow({ ...table, rowId: dormitoryId, transactionId, data: { dutyPhone: phone || null, dutyPhoneSetAt: at, dutyPhoneSetById: actor.id } });
      await recordEvent({ type: "duty-phone-set", outcome: "ok", actorId: actor.id, actorRole: actor.role, targetType: "dormitory", targetId: dormitoryId, detail: dutyPhoneDetail(name, phone) }, request, transactionId);
    });
    // The public page reads the numbers anew.
    kept = null;
    return { dormitoryId, dormitoryName: name, phone: phone || null, setAt: at, setByName: actor.name };
  });
}
