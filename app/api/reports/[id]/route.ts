import { HttpError, handle, ok, readJson } from "@/lib/server/http";
import { requireCaller } from "@/lib/server/session";
import {
  askAgain, assignTechnician, attachCompletionPhoto, confirmRepair, editReport, forDisplay, getReportFor, mergeReport, needParts, overridePriority, partsArrived, planVisit, rejectReport, reportNotFixed, saveNote, setStatus,
} from "@/lib/server/reports";
import { authoriseEntry, recordNoAccess, setEntryChoice, startWithoutCode, verifyVisit } from "@/lib/server/visits";

type Context = { params: Promise<{ id: string }> };

/** One report, if the caller may see it. A warden may see the reports of their own dormitory; they change nothing through this address (see ./review). */
export async function GET(request: Request, { params }: Context) {
  return handle(async () => {
    const guard = await requireCaller(request, ["student", "technician", "admin", "warden"]);
    if (guard.response) return guard.response;
    return ok({ report: await forDisplay(guard.caller, await getReportFor(guard.caller, (await params).id)) });
  });
}

/**
 * Change a report. The body names one action; each action has its own
 * authorisation rule (lib/access.ts), checked again here on the server:
 *   { action: "edit", title, category, urgency, description, photoFileId? }  resident (owner)
 *   { action: "status", status, reason? }                                    assigned technician / administrator; an administrator who closes must give a reason
 *   { action: "reject", reason }                                             administrator, before work has started
 *   { action: "merge", intoId }                                              administrator, before work has started: close as a duplicate of another report
 *   { action: "assign", technicianId | null }                                administrator
 *   { action: "priority", priority, reason }                                 administrator
 *   { action: "note", note }                                                 assigned technician / administrator
 *   { action: "completion-photo", photoFileId }                              assigned technician, while the work is in progress or marked as done
 *   { action: "confirm", rating? }                                           resident (owner), on a resolved report
 *   { action: "not-fixed", reason }                                          resident (owner), on a resolved report
 *   { action: "verify-visit", code }                                         assigned technician, on an assigned report
 *   { action: "start", mode: "absence" | "emergency" | "shared" }            assigned technician, when that way is open
 *   { action: "no-access", note? }                                           assigned technician, on an assigned report
 *   { action: "authorise-entry", reason }                                    administrator, on an assigned report
 *   { action: "visit-time", date, time } or { action: "visit-time", clear }  administrator or the technician of the report, while the repair is not finished
 *   { action: "need-parts", reason, date, time }                             technician of the report, while the work is in progress
 *   { action: "parts-arrived" }                                              technician of the report, while it waits for parts
 *   { action: "entry-permission", allowed }                                  resident (owner), for a fault in their room, while it waits for the visit
 *   { action: "ask-again" }                                                  resident (owner), after the promised time, once in 24 hours
 */
export async function PATCH(request: Request, { params }: Context) {
  return handle(async () => {
    const guard = await requireCaller(request, ["student", "technician", "admin"]);
    if (guard.response) return guard.response;
    const { caller } = guard;
    const { id } = await params;
    const body = (await readJson(request)) as Record<string, unknown> | null;
    if (!body || typeof body !== "object") throw new HttpError(400, "Invalid request.");

    switch (body.action) {
      case "edit":
        return ok({ report: await forDisplay(caller, await editReport(caller, id, body)) });
      case "status":
        return ok({ report: await forDisplay(caller, await setStatus(caller, id, body.status, body.reason)) });
      case "reject":
        return ok({ report: await forDisplay(caller, await rejectReport(caller, id, body)) });
      case "merge":
        return ok({ report: await forDisplay(caller, await mergeReport(caller, id, body)) });
      case "assign":
        return ok({ report: await forDisplay(caller, await assignTechnician(caller, id, body.technicianId ?? null)) });
      case "priority":
        return ok({ report: await forDisplay(caller, await overridePriority(caller, id, body)) });
      case "note":
        return ok({ report: await forDisplay(caller, await saveNote(caller, id, body.note)) });
      case "completion-photo":
        return ok({ report: await forDisplay(caller, await attachCompletionPhoto(caller, id, body)) });
      case "confirm":
        return ok({ report: await forDisplay(caller, await confirmRepair(caller, id, body)) });
      case "not-fixed":
        return ok({ report: await forDisplay(caller, await reportNotFixed(caller, id, body)) });
      case "verify-visit":
        return ok({ report: await forDisplay(caller, await verifyVisit(caller, id, body, request)) });
      case "start":
        return ok({ report: await forDisplay(caller, await startWithoutCode(caller, id, body, request)) });
      case "no-access":
        return ok({ report: await forDisplay(caller, await recordNoAccess(caller, id, body, request)) });
      case "authorise-entry":
        return ok({ report: await forDisplay(caller, await authoriseEntry(caller, id, body, request)) });
      case "visit-time":
        return ok({ report: await forDisplay(caller, await planVisit(caller, id, body)) });
      case "need-parts":
        return ok({ report: await forDisplay(caller, await needParts(caller, id, body, request)) });
      case "parts-arrived":
        return ok({ report: await forDisplay(caller, await partsArrived(caller, id)) });
      case "entry-permission":
        return ok({ report: await forDisplay(caller, await setEntryChoice(caller, id, body, request)) });
      case "ask-again":
        return ok({ report: await forDisplay(caller, await askAgain(caller, id, request)) });
      default:
        throw new HttpError(400, "Unknown action.");
    }
  });
}
