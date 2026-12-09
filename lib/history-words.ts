/**
 * How one entry of a report's history is said, in the reader's words and
 * language. Pure (no Appwrite, no Next.js, no React) so every kind of
 * entry can be unit tested.
 *
 * The stored entry is not changed; only how it is said. A resident reads
 * the plain status words. Free text that a person typed (a reason, a note)
 * is shown as it was typed. A time is stored in UTC and said as the
 * dormitory's clock shows it.
 */
import { isCompletionPhotoEntry } from "./completion-photo";
import { message, type MessageKey, type Messages } from "./messages/en";
import { statusWord, type Reader } from "./plain-words";
import { momentLabel, valueWord } from "./queue-words";

/** The parts of a history entry these words need. */
export type HistoryLine = { type: string; from: string | null; to: string | null; note: string | null; actorRole: string | null };

export function describeEntry(e: HistoryLine, reader: Reader, messages: Messages, dateLocale = "en-GB", now: Date = new Date()): { text: string; detail?: string } {
  const say = (key: MessageKey, values: Record<string, string> = {}) => message(key, values, messages);
  const reason = e.note ? say("history.reason", { reason: e.note }) : undefined;
  switch (e.type) {
    case "created":
      return { text: say("history.created") };
    case "edited":
      return { text: say("history.edited") };
    case "status":
      // An administrator who closes a report gives a reason; it is kept in the entry and shown with it.
      return { text: say("history.status", { from: statusWord(e.from, reader, messages), to: statusWord(e.to, reader, messages) }), detail: reason };
    case "rejected":
      return { text: say("history.rejected"), detail: reason };
    case "reviewed":
      return { text: say("history.reviewed") };
    case "assignment":
      return { text: e.to ? say("history.assigned", { name: e.to }) : e.from ? say("history.unassigned.from", { name: e.from }) : say("history.unassigned") };
    case "confirmed":
      // An entry without a role was written by the system: the automatic closing.
      return { text: say(e.actorRole ? "history.confirmed" : "history.autoClosed") };
    case "not-fixed":
      return { text: say("history.notFixed"), detail: reason };
    case "visit-verified":
      return { text: say("history.visitVerified") };
    case "entered-in-absence":
      return { text: say("history.absence") };
    case "emergency-entry":
      return { text: say("history.emergency") };
    case "entry-authorised":
      return { text: say("history.authorised"), detail: reason };
    case "no-access":
      return { text: say("history.noAccess"), detail: e.note ?? undefined };
    case "parts-needed":
      // What is missing, as the technician wrote it. The new visit time has its own entry.
      return { text: say("history.partsNeeded"), detail: e.note ?? undefined };
    case "parts-arrived":
      return { text: say("history.partsArrived") };
    case "entry-permission":
      return { text: say(e.to === "allowed" ? "history.entryAllowed" : "history.entryWithdrawn") };
    case "asked-again":
      return { text: say("history.askedAgain") };
    case "merged":
      // On the report that is kept the entry says that another one was merged into it; on the merged report, that it was merged.
      return { text: say(e.to === "kept" ? "history.merged.kept" : "history.merged") };
    case "priority":
      return { text: say("history.priority", { from: valueWord(messages, "priority", e.from), to: valueWord(messages, "priority", e.to) }), detail: reason };
    case "visit-planned": {
      const to = e.to ? momentLabel(e.to, dateLocale, now) : null;
      const from = e.from ? momentLabel(e.from, dateLocale, now) : null;
      if (!to) return { text: say("history.visit.removed") };
      return { text: from ? say("history.visit.moved", { from, to }) : say("history.visit.set", { date: to }) };
    }
    default:
      // The photo of the finished repair is stored as a "note" entry with a mark (lib/completion-photo.ts).
      if (isCompletionPhotoEntry(e)) return { text: say("history.repairPhoto") };
      // "note" entries, and entries written before the `type` field existed
      return { text: say("history.note"), detail: e.note ?? undefined };
  }
}
