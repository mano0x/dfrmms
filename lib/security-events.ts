/**
 * Rules for the security event log: which events exist, what may be stored
 * with one, and who may read what. Pure (no Appwrite, no Next.js, no React)
 * so every rule can be unit tested.
 *
 * The log is append-only. The application has one function that writes to
 * it and no route that changes or deletes an entry.
 *
 * An entry never holds a secret or free personal text: no password, session
 * value, e-mail address or request body. The network address is stored only
 * as a keyed hash, which lets an administrator see that two events came from
 * the same place without learning the address.
 */
import { z } from "zod";
import type { Actor } from "./access";

export const SECURITY_EVENT_TYPES = [
  "sign-in", "sign-in-failed", "sign-in-locked", "sign-out",
  "account-created", "account-changed", "account-suspended", "account-reactivated", "password-changed", "password-reset", "staff-leave",
  "access-refused", "origin-refused", "rate-limited",
  "identity-viewed", "contact-viewed", "phone-viewed", "reports-exported", "statistics-exported", "cleaning-area-changed",
  "rent-charges-created", "rent-payment-marked", "rent-price-set", "rent-charge-changed",
  "office-request-sent", "office-request-answered",
  "office-times-set", "move-out-requested", "move-out-decided", "rent-payment-claimed",
  "guest-registered", "guest-answered", "guest-decided", "guest-checked", "key-changed", "key-fee-marked", "incident-recorded", "incident-replied",
  "work-reassigned", "duty-phone-set", "office-notice-changed",
  "room-application-sent", "room-application-decided",
  "second-step-on", "second-step-off", "second-step-reset", "second-step-failed",
  "allocation-created", "allocation-changed", "reference-data-changed",
  "visit-code-void", "room-entered", "emergency-entry-authorised",
  "job-run",
  // Group F, item 25 (lib/retention.ts).
  "retention-run", "account-anonymised",
  // Group G of the order of 2026-12-07 (docs/group-g-plan.md).
  "event-proposed", "event-made", "event-decided",
  "document-published", "document-accepted", "confirmation-requested", "confirmation-decided",
  "fine-given", "fine-changed", "fine-appealed", "fine-appeal-decided",
  "cleaning-request-sent", "cleaning-request-answered", "students-imported", "invitation-sent",
  // The "partly" rows of 11 December 2026 (docs/partly-plan.md).
  "community-role-asked", "community-role-decided", "room-application-listed", "room-application-withdrawn",
] as const;
export type SecurityEventType = (typeof SECURITY_EVENT_TYPES)[number];

export const SECURITY_OUTCOMES = ["ok", "refused", "failed"] as const;
export type SecurityOutcome = (typeof SECURITY_OUTCOMES)[number];

export const SECURITY_EVENT_LABEL: Record<SecurityEventType, string> = {
  "sign-in": "Signed in",
  "sign-in-failed": "Sign-in failed",
  "sign-in-locked": "Sign-in blocked after repeated failures",
  "sign-out": "Signed out",
  "second-step-on": "Sign-in code from an app switched on by the person",
  "second-step-off": "Sign-in code from an app switched off by the person",
  "second-step-reset": "Sign-in code of a staff member switched off by an administrator",
  "second-step-failed": "Wrong sign-in code",
  "account-created": "Account created",
  "account-changed": "Name, student ID or university of a student corrected",
  "account-suspended": "Account suspended",
  "account-reactivated": "Account reactivated",
  "password-changed": "Password changed by the person",
  "password-reset": "New starting password set by an administrator",
  "staff-leave": "Staff member marked as on leave or as available",
  "access-refused": "Access refused",
  "origin-refused": "Request from another site refused",
  "rate-limited": "Limit reached",
  "identity-viewed": "Identity of a notice sender viewed",
  "contact-viewed": "Telephone and emergency contact of a student viewed",
  "phone-viewed": "Telephone number of a student viewed by the technician of their report",
  "reports-exported": "Reports queue exported to a file",
  "statistics-exported": "Statistics exported to a file",
  "cleaning-area-changed": "Cleaning area added, changed or removed",
  "rent-charges-created": "Rent charges of a month created",
  "rent-payment-marked": "Rent charge marked as paid or as not paid",
  "rent-price-set": "Monthly rent of a room type set",
  "rent-charge-changed": "Rent charge corrected, cancelled or restored",
  "office-request-sent": "Request to the office sent",
  "office-request-answered": "Request to the office answered",
  "office-times-set": "Office times of a dormitory set",
  "move-out-requested": "Moving-out request sent by a student",
  "move-out-decided": "Moving-out request confirmed or refused",
  "rent-payment-claimed": "Student said that a rent charge is paid",
  "guest-registered": "Guest registered by a student",
  "guest-answered": "Guest visit agreed or not agreed by a roommate, or cancelled by the host",
  "guest-decided": "Guest visit approved or refused by the warden",
  "guest-checked": "Guest checked in or out by the warden",
  "key-changed": "Key handed over, taken back or replaced",
  "work-reassigned": "All work of a staff member given to somebody else",
  "duty-phone-set": "Duty telephone number of a dormitory set",
  "room-application-sent": "Application for a room sent",
  "room-application-decided": "Application for a room accepted or rejected",
  "office-notice-changed": "Notice of the office saved as a draft, edited, published or sent as a notification",
  "key-fee-marked": "Key replacement fee marked as paid or cancelled",
  "incident-recorded": "Incident recorded by the warden",
  "incident-replied": "Incident answered by a student concerned",
  "allocation-created": "Room allocated",
  "allocation-changed": "Room allocation ended or cancelled",
  "reference-data-changed": "Dormitory, room or room type changed",
  "visit-code-void": "Visit code blocked after wrong attempts",
  "room-entered": "Room entered without the resident",
  "emergency-entry-authorised": "Emergency entry authorised",
  "job-run": "Scheduled job run",
  "retention-run": "Retention rules checked or applied by the daily job",
  "account-anonymised": "Student who left anonymised",
  "event-proposed": "Event proposed by a student",
  "event-made": "Event made and published by staff",
  "event-decided": "Event published, refused, cancelled or withdrawn",
  "document-published": "New version of a dormitory text published (rules, agreement, confirmation, welcome text or checklist)",
  "document-accepted": "Rules read or agreement accepted by a student",
  "confirmation-requested": "Residence confirmation asked for by a student",
  "confirmation-decided": "Residence confirmation issued or refused",
  "fine-given": "Fine given to a student",
  "fine-changed": "Fine marked as paid, as not paid, or cancelled",
  "fine-appealed": "Appeal against a fine sent by the student",
  "fine-appeal-decided": "Appeal against a fine decided",
  "cleaning-request-sent": "Cleaning complaint or request for supplies sent",
  "cleaning-request-answered": "Cleaning complaint or request for supplies answered",
  "students-imported": "Students added from a file",
  "invitation-sent": "Invitation e-mail to set a password sent",
  "community-role-asked": "Community role asked for by a student",
  "community-role-decided": "Community role approved, refused or ended",
  "room-application-listed": "Application for a room put on the waiting list",
  "room-application-withdrawn": "Application for a room withdrawn by the applicant",
};

/** What a caller of the writer passes in. The writer adds the time and the address hash. */
export type NewSecurityEvent = {
  type: SecurityEventType;
  outcome: SecurityOutcome;
  /** Who did it, when known. */
  actorId?: string | null;
  actorRole?: string | null;
  /** The person the event is about, when that is someone else than the actor. They can see it. */
  subjectId?: string | null;
  /** What was acted on, for example "notice" and its ID. */
  targetType?: string | null;
  targetId?: string | null;
  /** A short description written by the code, never text typed by a user, except a reason an administrator gave. */
  detail?: string | null;
};

export type StoredSecurityEvent = {
  id: string;
  type: string;
  outcome: string;
  actorId: string | null;
  actorRole: string | null;
  subjectId: string | null;
  targetType: string | null;
  targetId: string | null;
  detail: string | null;
  addressHash: string | null;
  createdAt: string;
};

export const MAX_DETAIL_LENGTH = 300;

const EMAIL = /[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi;
// A long unbroken run of letters and digits is what a token, key or session value looks like.
const TOKEN = /[A-Za-z0-9_\-+/=]{40,}/g;
const CONTROL = /[\u0000-\u001f\u007f]+/g;

/**
 * Make a detail text safe to store: one line, no e-mail address, nothing
 * that looks like a token, at most 300 characters. This is a safety net; the
 * code that writes events should not pass such values in the first place.
 */
export function safeDetail(detail: string | null | undefined): string | null {
  if (!detail) return null;
  const cleaned = detail.replace(CONTROL, " ").replace(EMAIL, "[e-mail]").replace(TOKEN, "[removed]").replace(/\s+/g, " ").trim();
  return cleaned ? cleaned.slice(0, MAX_DETAIL_LENGTH) : null;
}

const idOrNull = (value: string | null | undefined): string | null => (value && /^[A-Za-z0-9._-]{1,36}$/.test(value) ? value : null);

/** The fields stored for an event. `addressHash` is the keyed hash of the network address, or null. */
export function eventFields(event: NewSecurityEvent, at: Date, addressHash: string | null): Omit<StoredSecurityEvent, "id"> {
  return {
    type: event.type,
    outcome: event.outcome,
    actorId: idOrNull(event.actorId),
    actorRole: event.actorRole ? event.actorRole.slice(0, 20) : null,
    subjectId: idOrNull(event.subjectId),
    targetType: event.targetType ? event.targetType.slice(0, 40) : null,
    targetId: idOrNull(event.targetId),
    detail: safeDetail(event.detail),
    addressHash: addressHash ? addressHash.slice(0, 64) : null,
    createdAt: at.toISOString(),
  };
}

/* ------------------------------------------------------------------ */
/* Who may read what                                                   */
/* ------------------------------------------------------------------ */

/** Only administrators read the whole log. */
export const canViewSecurityEvents = (actor: Actor): boolean => actor.role === "admin";

/** An event as shown to an administrator. */
export type SecurityEventView = {
  id: string;
  type: string;
  outcome: string;
  actorName: string | null;
  actorRole: string | null;
  subjectName: string | null;
  target: string | null;
  detail: string | null;
  /** The first characters of the address hash: enough to see "same place", not the address. */
  addressMark: string | null;
  createdAt: string;
};

export function eventForAdmin(event: StoredSecurityEvent, names: ReadonlyMap<string, string>): SecurityEventView {
  const nameOf = (id: string | null) => (id ? names.get(id) ?? "Unknown account" : null);
  return {
    id: event.id,
    type: event.type,
    outcome: event.outcome,
    actorName: nameOf(event.actorId),
    actorRole: event.actorRole,
    subjectName: nameOf(event.subjectId),
    target: event.targetType ? `${event.targetType}${event.targetId ? ` ${event.targetId}` : ""}` : null,
    detail: event.detail,
    addressMark: event.addressHash ? event.addressHash.slice(0, 8) : null,
    createdAt: event.createdAt,
  };
}

/**
 * Events a person may read about themself: when someone with special access
 * looked at their data. They learn that it happened, when, and the reason
 * given, but not which administrator or which technician it was.
 */
export const OWNER_VISIBLE_TYPES: readonly SecurityEventType[] = ["identity-viewed", "contact-viewed", "phone-viewed"];

export const isVisibleToSubject = (event: Pick<StoredSecurityEvent, "type" | "subjectId">, viewerId: string): boolean =>
  event.subjectId === viewerId && (OWNER_VISIBLE_TYPES as readonly string[]).includes(event.type);

export type OwnSecurityEventView = { id: string; type: string; by: string; detail: string | null; createdAt: string };

export function eventForSubject(event: StoredSecurityEvent): OwnSecurityEventView {
  // A look by a technician ("Call student") is said to be one; everything else was done by the office.
  const by = event.type === "phone-viewed" ? "The technician of your report" : "The dormitory office";
  return { id: event.id, type: event.type, by, detail: event.detail, createdAt: event.createdAt };
}

/* ------------------------------------------------------------------ */
/* Filters of the administrator's viewer                               */
/* ------------------------------------------------------------------ */

const day = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Enter a valid date.");

export const securityEventFilterSchema = z
  .object({
    type: z.enum(SECURITY_EVENT_TYPES, { message: "Choose a valid event type." }).optional(),
    outcome: z.enum(SECURITY_OUTCOMES, { message: "Choose a valid outcome." }).optional(),
    from: day.optional(),
    to: day.optional(),
  })
  .refine((f) => !f.from || !f.to || f.from <= f.to, "The first day cannot be after the last day.");
export type SecurityEventFilter = z.infer<typeof securityEventFilterSchema>;

/** How far a time zone is ahead of UTC at a given moment, in milliseconds. */
export function zoneOffsetMs(at: Date, timeZone: string): number {
  const parts = new Intl.DateTimeFormat("en-CA", { timeZone, hourCycle: "h23", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", second: "2-digit" }).formatToParts(at);
  const get = (type: string) => Number(parts.find((p) => p.type === type)?.value);
  return Date.UTC(get("year"), get("month") - 1, get("day"), get("hour"), get("minute"), get("second")) - Math.floor(at.getTime() / 1000) * 1000;
}

/** The moment a calendar day begins in a time zone. */
export function dayStartUtc(day: string, timeZone: string = "Europe/Vilnius"): Date {
  const utcMidnight = new Date(`${day}T00:00:00.000Z`);
  // The offset is looked up twice, because it can differ on the day the clocks change.
  const first = new Date(utcMidnight.getTime() - zoneOffsetMs(utcMidnight, timeZone));
  return new Date(utcMidnight.getTime() - zoneOffsetMs(first, timeZone));
}

/**
 * A filter's first and last day, as shown to people in Europe/Vilnius,
 * turned into the stored UTC times: from the start of the first day up to,
 * but not including, the start of the day after the last.
 */
export function dayRangeUtc(from?: string, to?: string, timeZone: string = "Europe/Vilnius"): { from: string | null; before: string | null } {
  let before: string | null = null;
  if (to) {
    const next = new Date(`${to}T00:00:00.000Z`);
    next.setUTCDate(next.getUTCDate() + 1);
    before = dayStartUtc(next.toISOString().slice(0, 10), timeZone).toISOString();
  }
  return { from: from ? dayStartUtc(from, timeZone).toISOString() : null, before };
}
