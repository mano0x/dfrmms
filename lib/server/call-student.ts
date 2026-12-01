/**
 * "Call student" on the server (lib/call-student.ts, decision D73): the
 * technician of a job asks for the student's telephone number. Server only.
 *
 * The number is stored encrypted and is in no report and no list. It leaves
 * the server only here, and only after the look has been written to the
 * security event log: if the entry cannot be saved, the request fails and
 * no number is sent. The student reads the entry under "Access to your
 * data". The number is never written to a log, a notification or a history
 * entry.
 */
import { Query } from "node-appwrite";
import { adminServices } from "../appwrite/server";
import { DATABASE_ID, TABLES } from "../appwrite/config";
import type { Actor } from "../access";
import { PHONE_LOOKS_PER_HOUR, PHONE_LOOK_WINDOW_MS, callProblem, phoneLookLimitProblem } from "../call-student";
import { HttpError } from "./http";
import { recordEvent } from "./events";
import { oneAtATime } from "./limiter";
import { getReportFor } from "./reports";
import { storedPhoneOf } from "./students";
import { inTransaction } from "./transaction";

const profiles = { databaseId: DATABASE_ID, tableId: TABLES.users };
const events = { databaseId: DATABASE_ID, tableId: TABLES.securityEvents };

/** The student's telephone number for the technician of this report, after the look is logged. */
export async function phoneForJob(actor: Actor, reportId: string, request?: Request): Promise<{ phone: string }> {
  // A report the caller may not see is "not found", as everywhere.
  const report = await getReportFor(actor, reportId);
  const row = await adminServices().tablesDB.getRow({ ...profiles, rowId: report.studentId }).catch(() => null);
  const wishes = { visitNotify: (row?.visitNotify as string | null | undefined) ?? null, hasPhone: typeof row?.phoneEnc === "string" && row.phoneEnc.length > 0 };
  const problem = callProblem(actor, report, wishes);
  if (problem || !row) throw new HttpError(403, problem ?? "The student did not ask to be called, or has given no telephone number.");

  // Counting and writing happen one after the other for one technician, so two requests sent together cannot both pass the limit.
  return oneAtATime("phone-look", actor.id, async () => {
    const since = new Date(Date.now() - PHONE_LOOK_WINDOW_MS).toISOString();
    const { total } = await adminServices().tablesDB.listRows({
      ...events,
      queries: [Query.equal("type", "phone-viewed"), Query.equal("actorId", actor.id), Query.greaterThan("createdAt", since), Query.limit(1)],
    });
    const over = phoneLookLimitProblem(total);
    if (over) {
      await recordEvent({ type: "rate-limited", outcome: "refused", actorId: actor.id, actorRole: actor.role, targetType: "phone-look", targetId: reportId, detail: `Hourly limit of ${PHONE_LOOKS_PER_HOUR} looks at telephone numbers reached.` }, request);
      throw new HttpError(429, over);
    }

    // A number that cannot be read is not a look: nothing is logged and nothing is sent.
    const phone = storedPhoneOf(row);
    if (!phone) throw new HttpError(503, "The telephone number could not be read. Please tell the dormitory office.");

    // The entry is written before anything is returned, and in a transaction: a look that is not recorded does not happen.
    await inTransaction(async (transactionId) => {
      await recordEvent({
        type: "phone-viewed", outcome: "ok", actorId: actor.id, actorRole: actor.role, subjectId: report.studentId,
        targetType: "report", targetId: reportId, detail: "To call about the repair visit. You chose to be told by phone.",
      }, request, transactionId);
    });
    return { phone };
  });
}
