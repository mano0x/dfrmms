/**
 * Rules for who is told what when something happens to a fault report.
 * Pure (no Appwrite, no Next.js, no React) so every rule can be unit tested.
 * The server writes the messages in the same transaction as the change, so
 * a change and its messages are saved together or not at all.
 *
 * Principles:
 *   - nobody is told about their own action;
 *   - a person gets at most one message for one change;
 *   - a message names the report by its title and, for staff, its place. It
 *     never contains an account ID, an e-mail address, the text of a note or
 *     the reason typed for a priority change: those are read on the report
 *     itself, where access is checked again.
 *   - a message about a report (lib/report-messages.ts) is announced, and
 *     its text is never put into the announcement.
 */
import { COMPLETION_PHOTO_MARK } from "./completion-photo";
import { placeLabel } from "./fault-location";
import { inVilnius } from "./plain-words";

export type ReportChange = {
  type: "created" | "edited" | "status" | "assignment" | "priority" | "note" | "confirmed" | "not-fixed" | "visit-verified" | "entered-in-absence" | "emergency-entry" | "entry-authorised" | "no-access" | "visit-planned" | "rejected" | "reviewed" | "parts-needed" | "parts-arrived" | "entry-permission" | "asked-again" | "merged";
  from?: string | null;
  to?: string | null;
};

/** The parts of a report these rules need. */
export type ReportParties = {
  title: string;
  studentId: string;
  dormitory: string;
  roomNumber: string;
  /** "room" or "shared"; missing on reports from before module B5, which are about a room. */
  locationType?: string | null;
  area?: string | null;
  assignedToId: string | null;
  /** The status, when the caller knows it. Needed only to tell the students who joined a report ("Me too") that it changed. */
  status?: string | null;
  /** Whether the student allows the technician to enter without them. Needed only for what the student is told after "nobody was there". */
  entryAllowed?: boolean | null;
  /** The planned time of the visit (UTC), when the caller knows it. Needed only for what the student is told when the parts arrived. */
  visitAt?: string | null;
};

export type ReportMessage = { type: string; title: string; body: string; link: string };
export type Outgoing = { userId: string; message: ReportMessage };

const PAGE = { resident: "/student", technician: "/technician", admin: "/admin", warden: "/warden/reports" } as const;

/** What the resident is told when their visit code was made void by wrong guesses. The code is not in it. */
export const codeVoidMessage = (report: Pick<ReportParties, "title" | "studentId">): Outgoing => ({
  userId: report.studentId,
  message: { type: "fault-code-void", title: "Your visit code was blocked after 5 wrong attempts", body: `For ${quoted(report.title)}. If a technician is at your door, open the report and ask for a new code.`, link: PAGE.resident },
});

/** The actor ID used when the system itself changes a report (the daily job). */
export const SYSTEM_ACTOR_ID = "system";

const quoted = (title: string): string => `"${title.length > 80 ? `${title.slice(0, 77)}...` : title}"`;
/** "Dormitory A, room 204", or "Dormitory A, kitchen (shared area)" for a fault in a shared area. */
const place = (report: ReportParties): string => placeLabel(report);

const STATUS_NAME: Record<string, string> = { open: "open", assigned: "assigned", "in-progress": "in progress", resolved: "resolved", closed: "closed" };
const statusName = (status: string | null | undefined): string => STATUS_NAME[status ?? ""] ?? String(status ?? "unknown");

/** What the resident is told when the status of their report changes. */
function statusTitleForResident(from: string | null | undefined, to: string | null | undefined): string {
  if (to === "in-progress") return from === "resolved" ? "Work on your report has started again" : "Work on your report has started";
  if (to === "assigned") return from === "resolved" ? "The technician will visit again for your report" : "Your report is waiting for the technician's visit";
  if (to === "resolved") return "Your report was marked as resolved";
  if (to === "closed") return "Your report was closed";
  if (to === "open") return from === "closed" ? "Your report was reopened" : "Your report is waiting for a technician again";
  return "The status of your report changed";
}

/** How the new status is said to a student who joined a report. They cannot confirm a repair, so "repaired" is said plainly. */
const FOLLOWER_STATUS: Record<string, string> = { open: "waiting for a technician", assigned: "with a technician", "in-progress": "being repaired", resolved: "repaired", closed: "closed" };

/**
 * The messages for the changes made to one report in one request.
 * `before` and `after` are the report before and after the request.
 * `administratorIds` is needed only for a new report. `followerIds` are
 * the students who pressed "Me too" on the report: they are told when its
 * status changes, and nothing else.
 */
export function notificationsForChanges(
  changes: readonly ReportChange[],
  before: ReportParties,
  after: ReportParties,
  actorId: string,
  administratorIds: readonly string[] = [],
  followerIds: readonly string[] = [],
): Outgoing[] {
  const out: Outgoing[] = [];
  const resident = after.studentId;
  const technician = after.assignedToId;
  const newlyAssigned = changes.some((c) => c.type === "assignment") && !!technician && technician !== before.assignedToId;
  // "Need parts" moves the report back to waiting for the visit. Whoever joined it reads the reason for the wait, not "with a technician".
  const waitsForParts = changes.some((c) => c.type === "parts-needed");
  const tell = (userId: string | null | undefined, message: ReportMessage) => {
    // Never the person who made the change, and never twice for one request.
    if (!userId || userId === actorId || out.some((o) => o.userId === userId)) return;
    out.push({ userId, message });
  };

  for (const change of changes) {
    if (change.type === "created") {
      for (const adminId of administratorIds) {
        tell(adminId, { type: "fault-new", title: "New fault report", body: `${place(after)}: ${quoted(after.title)}`, link: PAGE.admin });
      }
    }

    if (change.type === "assignment") {
      if (newlyAssigned) {
        tell(technician, { type: "fault-assigned", title: "A report was assigned to you", body: `${quoted(after.title)} in ${place(after)}.`, link: PAGE.technician });
        tell(resident, { type: "fault-assigned", title: "A technician was assigned to your report", body: `${quoted(after.title)} will be looked at by a technician.`, link: PAGE.resident });
      }
      if (before.assignedToId && before.assignedToId !== technician) {
        tell(before.assignedToId, { type: "fault-unassigned", title: "A report is no longer assigned to you", body: `${quoted(after.title)} in ${place(after)}.`, link: PAGE.technician });
      }
    }

    if (change.type === "status") {
      // When a technician was just assigned, the resident already has one message about that.
      tell(resident, { type: "fault-status", title: statusTitleForResident(change.from, change.to), body: `${quoted(after.title)} is now ${statusName(change.to)}.`, link: PAGE.resident });
      tell(technician, {
        type: "fault-status", title: "The status of a report assigned to you changed",
        body: `${quoted(after.title)}: ${statusName(change.from)} to ${statusName(change.to)}.`, link: PAGE.technician,
      });
    }

    if (change.type === "priority") {
      const body = `${quoted(after.title)} now has ${change.to ?? "another"} priority.`;
      tell(resident, { type: "fault-priority", title: "The priority of your report was changed", body, link: PAGE.resident });
      tell(technician, { type: "fault-priority", title: "The priority of a report assigned to you was changed", body, link: PAGE.technician });
    }

    // A "note" entry with the mark of a photo is the photo of the finished repair (lib/completion-photo.ts): only the student is told.
    if (change.type === "note" && change.to === COMPLETION_PHOTO_MARK) {
      tell(resident, { type: "fault-repair-photo", title: "A photo of the finished repair was added", body: `Open ${quoted(after.title)} to see it.`, link: PAGE.resident });
    } else if (change.type === "note") {
      tell(resident, { type: "fault-note", title: "A note was added to your report", body: `Open ${quoted(after.title)} to read it.`, link: PAGE.resident });
      tell(technician, { type: "fault-note", title: "A note was added to a report assigned to you", body: `Open ${quoted(after.title)} to read it.`, link: PAGE.technician });
    }
    if (change.type === "confirmed") {
      if (actorId === SYSTEM_ACTOR_ID) {
        // Closed by the system because no answer came: both are told, in those words.
        tell(resident, { type: "fault-status", title: "Your report was closed", body: `${quoted(after.title)} was closed because no answer came within 7 days.`, link: PAGE.resident });
        tell(technician, { type: "fault-status", title: "A report assigned to you was closed", body: `${quoted(after.title)} was closed automatically after 7 days without an answer.`, link: PAGE.technician });
      } else {
        tell(technician, { type: "fault-confirmed", title: "The resident confirmed the repair", body: `${quoted(after.title)} is closed.`, link: PAGE.technician });
      }
    }

    if (change.type === "not-fixed") {
      const message = { type: "fault-not-fixed", title: "The resident says the fault is not fixed", body: `Open ${quoted(after.title)} in ${place(after)} to read why.` };
      if (technician) tell(technician, { ...message, link: PAGE.technician });
      // Without a technician somebody must still hear about it.
      else for (const adminId of administratorIds) tell(adminId, { ...message, link: PAGE.admin });
    }
    // The visit. No message ever contains a visit code, a reason or a note: those are read on the report.
    if (change.type === "visit-verified") {
      tell(resident, { type: "fault-visit", title: "The technician's visit was verified", body: `Work on ${quoted(after.title)} has started.`, link: PAGE.resident });
    }
    if (change.type === "entered-in-absence") {
      tell(resident, { type: "fault-entry", title: "A technician entered your room in your absence", body: `For ${quoted(after.title)}. You allowed this on the report.`, link: PAGE.resident });
    }
    if (change.type === "emergency-entry") {
      tell(resident, { type: "fault-entry", title: "A technician entered your room on an emergency authorisation", body: `For ${quoted(after.title)}. Open the report to read the reason.`, link: PAGE.resident });
    }
    if (change.type === "entry-authorised") {
      tell(resident, { type: "fault-entry", title: "The dormitory office authorised emergency entry to your room", body: `For ${quoted(after.title)}. Open the report to read the reason.`, link: PAGE.resident });
      tell(technician, { type: "fault-entry", title: "Emergency entry was authorised for a report assigned to you", body: `${quoted(after.title)} in ${place(after)}. Open the report to read the reason.`, link: PAGE.technician });
    }
    if (change.type === "no-access") {
      // The student who has not allowed entry without them is told that they can, on the report (decision D72).
      const choice = after.entryAllowed === false ? " You can also open the report and allow the technician to enter without you." : "";
      tell(resident, { type: "fault-no-access", title: "The technician could not enter your room", body: `For ${quoted(after.title)}. When you are in, open the report and ask for a visit code.${choice}`, link: PAGE.resident });
    }
    // The student changed whether the technician may enter without them. Only the technician needs to hear it.
    if (change.type === "entry-permission") {
      if (change.to === "allowed") {
        tell(technician, { type: "fault-entry", title: "The student now allows entry without them", body: `${quoted(after.title)} in ${place(after)}. If nobody is in, you can enter; it is recorded and the student is told.`, link: PAGE.technician });
      } else {
        tell(technician, { type: "fault-entry", title: "The student no longer allows entry without them", body: `${quoted(after.title)} in ${place(after)}. The work starts with the student's visit code.`, link: PAGE.technician });
      }
    }
    // A part is missing: the report waits for the next visit. The reason is read on the report, never in the message.
    if (change.type === "parts-needed") {
      const planned = changes.find((c) => c.type === "visit-planned")?.to;
      const at = planned ? new Date(planned) : null;
      const next = at && !Number.isNaN(at.getTime()) ? ` The next visit is planned for ${inVilnius(at)}.` : "";
      tell(resident, { type: "fault-parts", title: "The repair of your report waits for parts", body: `${quoted(after.title)}: the technician needs a part.${next} Open the report to read what is missing.`, link: PAGE.resident });
    }
    if (change.type === "parts-arrived") {
      const at = after.visitAt ? new Date(after.visitAt) : null;
      const next = at && !Number.isNaN(at.getTime()) ? ` The visit is planned for ${inVilnius(at)}.` : " The technician will set a visit time.";
      tell(resident, { type: "fault-parts", title: "The parts for your repair arrived", body: `For ${quoted(after.title)}.${next}`, link: PAGE.resident });
    }
    // The warden checked a new report: the student sees that somebody has looked at it.
    if (change.type === "reviewed") {
      tell(resident, { type: "fault-reviewed", title: "Your report was checked", body: `${quoted(after.title)} was checked by the warden. The dormitory office will choose a technician.`, link: PAGE.resident });
    }
    // Rejected as not a fault. The reason is read on the report, never in the message.
    if (change.type === "rejected") {
      tell(resident, { type: "fault-rejected", title: "Your report was rejected", body: `${quoted(after.title)} was not accepted as a fault. Open the report to read the reason.`, link: PAGE.resident });
      tell(technician, { type: "fault-rejected", title: "A report assigned to you was rejected", body: `${quoted(after.title)} in ${place(after)} was not accepted as a fault and is closed.`, link: PAGE.technician });
    }
    // Merged into an earlier report about the same fault (lib/duplicates.ts). Nothing about the other report is in the message.
    if (change.type === "merged" && change.to !== "kept") {
      tell(resident, { type: "fault-merged", title: "Your report was merged into an earlier one", body: `${quoted(after.title)} is about the same fault as an earlier report. You are told when that report is repaired.`, link: PAGE.resident });
      tell(technician, { type: "fault-merged", title: "A report assigned to you was merged into another", body: `${quoted(after.title)} in ${place(after)} is closed as a duplicate.`, link: PAGE.technician });
    }
    // The planned time of the visit: set, moved (both have a time in `to`) or removed.
    if (change.type === "visit-planned") {
      const at = change.to ? new Date(change.to) : null;
      if (at && !Number.isNaN(at.getTime())) {
        const when = inVilnius(at);
        tell(resident, { type: "fault-visit-time", title: change.from ? "The visit for your report was moved" : "A visit time was set for your report", body: `${quoted(after.title)}: ${when}.`, link: PAGE.resident });
        tell(technician, { type: "fault-visit-time", title: change.from ? "The visit for a report assigned to you was moved" : "A visit time was set for a report assigned to you", body: `${quoted(after.title)} in ${place(after)}: ${when}.`, link: PAGE.technician });
      } else {
        tell(resident, { type: "fault-visit-time", title: "The planned visit for your report was cancelled", body: `For ${quoted(after.title)}. No new time is set yet.`, link: PAGE.resident });
        tell(technician, { type: "fault-visit-time", title: "The planned visit for a report assigned to you was cancelled", body: `${quoted(after.title)} in ${place(after)}. No new time is set yet.`, link: PAGE.technician });
      }
    }
    // "edited": a resident can edit only while nobody is assigned and nothing was triaged, so there is nobody to tell.
  }
  // "Me too": whoever joined the report hears that its status changed, whatever kind of change caused it. The
  // message names the report and its place, never the person who sent it or anybody else who joined.
  if (followerIds.length && before.status && after.status && before.status !== after.status) {
    for (const followerId of followerIds) {
      const now = waitsForParts ? "waiting for parts" : FOLLOWER_STATUS[after.status] ?? statusName(after.status);
      tell(followerId, { type: "fault-joined", title: "A report you joined has changed", body: `${quoted(after.title)} in ${place(after)} is now ${now}.`, link: PAGE.resident });
    }
  }
  return out;
}

/**
 * Who is told that a message about a report was written. A student's
 * message goes to every administrator, to the warden of the report's
 * dormitory and to the technician the report is assigned to; a message of
 * staff goes to the student. The writer is never
 * told, and the text of the message is never in the notification: it is
 * read on the report, where access is checked again.
 */
export function messageNotifications(report: ReportParties, author: { id: string; role: string | null }, administratorIds: readonly string[] = [], wardenIds: readonly string[] = []): Outgoing[] {
  const out: Outgoing[] = [];
  const tell = (userId: string | null | undefined, message: ReportMessage) => {
    if (!userId || userId === author.id || out.some((o) => o.userId === userId)) return;
    out.push({ userId, message });
  };
  if (author.role === "student") {
    for (const adminId of administratorIds) {
      tell(adminId, { type: "fault-message", title: "A student wrote about a report", body: `${place(report)}: ${quoted(report.title)}. Open the report to read the message.`, link: PAGE.admin });
    }
    for (const wardenId of wardenIds) {
      tell(wardenId, { type: "fault-message", title: "A student wrote about a report", body: `${place(report)}: ${quoted(report.title)}. Open the report to read the message.`, link: PAGE.warden });
    }
    // The technician of the job reads and answers too (Phase 5, Step B).
    tell(report.assignedToId, { type: "fault-message", title: "A student wrote about a report assigned to you", body: `${place(report)}: ${quoted(report.title)}. Open the job to read the message.`, link: PAGE.technician });
  } else {
    tell(report.studentId, { type: "fault-message", title: author.role === "technician" ? "The technician wrote to you" : "The dormitory office wrote to you", body: `About ${quoted(report.title)}. Open the report to read the message.`, link: PAGE.resident });
  }
  return out;
}

/**
 * Who is told that a student asked again about a report that has waited
 * longer than promised (lib/ask-again.ts): every administrator and the
 * wardens of the report's dormitory. The student is not told about their
 * own press, and the technician of the report is not told: the office
 * decides what to do. The message names the report and its place only.
 */
export function askAgainNotifications(report: ReportParties, administratorIds: readonly string[] = [], wardenIds: readonly string[] = []): Outgoing[] {
  const out: Outgoing[] = [];
  const tell = (userId: string | null | undefined, link: string) => {
    if (!userId || userId === report.studentId || out.some((o) => o.userId === userId)) return;
    out.push({ userId, message: { type: "fault-ask-again", title: "A student asks again about a report", body: `${place(report)}: ${quoted(report.title)}. The promised time has passed.`, link } });
  };
  for (const adminId of administratorIds) tell(adminId, PAGE.admin);
  for (const wardenId of wardenIds) tell(wardenId, PAGE.warden);
  return out;
}
