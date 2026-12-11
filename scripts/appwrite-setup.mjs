// Creates the Appwrite backend structure for DFRMMS: database, tables,
// columns, indexes and the private photo bucket.
//
// Repeatable: it only creates what is missing and never deletes or changes
// existing data, so it is safe to run again after a partial run.
//
// Usage:  npm run appwrite:setup          (reads .env.local)
//         npm run appwrite:setup -- --check   (report only, change nothing)
//
// Required in .env.local (never committed):
//   NEXT_PUBLIC_APPWRITE_ENDPOINT=https://fra.cloud.appwrite.io/v1
//   NEXT_PUBLIC_APPWRITE_PROJECT_ID=<project id>
//   APPWRITE_API_KEY=<server API key>
import { Client, Storage, TablesDB, TablesDBIndexType } from "node-appwrite";

const endpoint = process.env.NEXT_PUBLIC_APPWRITE_ENDPOINT;
const projectId = process.env.NEXT_PUBLIC_APPWRITE_PROJECT_ID;
const apiKey = process.env.APPWRITE_API_KEY;
const checkOnly = process.argv.includes("--check");

const missing = Object.entries({
  NEXT_PUBLIC_APPWRITE_ENDPOINT: endpoint,
  NEXT_PUBLIC_APPWRITE_PROJECT_ID: projectId,
  APPWRITE_API_KEY: apiKey,
}).filter(([, v]) => !v).map(([k]) => k);
if (missing.length) {
  console.error(`Missing in .env.local: ${missing.join(", ")}`);
  process.exit(1);
}

const client = new Client().setEndpoint(endpoint).setProject(projectId).setKey(apiKey);
const tablesDB = new TablesDB(client);
const storage = new Storage(client);

/* ------------------------------------------------------------------ */
/* Schema (keep IDs in step with lib/appwrite/config.ts)               */
/* ------------------------------------------------------------------ */

export const DATABASE_ID = "dfrmms";
export const BUCKET_ID = "dormitory-fault-photos";
export const FREE_BUCKET_ID = "free-item-photos";

const ROLES = ["student", "technician", "admin", "warden", "cleaner"];
// Who can write a message about a report. A cleaner cannot, so this list stays as it was.
const MESSAGE_ROLES = ["student", "technician", "admin", "warden"];
const CLEANING_OUTCOMES = ["done", "could-not"];
// "cleaning" and "pests" were added in Phase 4 of the upgrade (the same list as SETTINGS.faultCategories).
const CATEGORIES = ["electrical", "plumbing", "hvac", "structural", "internet", "furniture", "cleaning", "pests", "other"];
const CLASSIFICATIONS = ["normal", "urgent", "emergency"];
const PRIORITIES = ["critical", "high", "medium", "low"];
const STATUSES = ["open", "assigned", "in-progress", "resolved", "closed"];
const NOTICE_CATEGORIES = ["noise", "shared-space", "cleanliness", "other"];
// "bed" was added in Phase 4 of the upgrade: a fault at the resident's own bed (lib/fault-location.ts).
const LOCATION_TYPES = ["room", "shared", "bed"];
const NOTICE_AREAS = ["corridor", "kitchen", "bathroom", "laundry", "common-room", "stairwell", "outdoor", "other"];
const NOTICE_STATUSES = ["submitted", "under-review", "resolved", "closed"];
const MODERATION_ACTIONS = ["status", "publish", "unpublish", "remove", "response", "identity-viewed"];
const ITEM_CATEGORIES = ["books", "electronics", "furniture", "kitchenware", "clothing", "household", "other"];
const ITEM_CONDITIONS = ["new", "good", "used"];
const ITEM_STATUSES = ["available", "reserved", "collected", "removed"];
const RESERVATION_STATUSES = ["active", "cancelled", "expired", "collected"];
const ALLOCATION_STATUSES = ["active", "ended", "cancelled"];
const ROOM_STATUSES = ["available", "under-repair", "closed"];
const LANGUAGES = ["en", "lt"];
const VISIT_NOTIFY = ["app", "phone"];
// The kinds of notice the dormitory office publishes (the same list as NOTICE_TYPES in lib/office-notices.ts).
const OFFICE_NOTICE_TYPES = ["planned-work", "urgent", "announcement"];
// "confirmed" and "not-fixed" were added for module B2 (the resident's answer after a repair).
// "visit-planned" was added in Phase 4 of the upgrade (Step B): a visit time was set, moved or removed.
// "rejected" was added in Step D: an administrator rejected a report as not a fault.
// "reviewed" was added in Phase 5, Step A: the warden checked a new report.
// "parts-needed", "parts-arrived" and "entry-permission" were added in Phase 5, Step B (second part): the technician
// waits for a part, the part arrived, and the student changed whether the technician may enter without them.
// "merged" was added in Group E of the order of 2026-12-07 (item 14): a report was merged into an earlier one as a duplicate.
const LOG_TYPES = ["created", "edited", "status", "assignment", "priority", "note", "confirmed", "not-fixed", "visit-verified", "entered-in-absence", "emergency-entry", "entry-authorised", "no-access", "visit-planned", "rejected", "reviewed", "parts-needed", "parts-arrived", "entry-permission", "asked-again", "merged"];
// How a report ended (Phase 4, Step D, lib/closing.ts): confirmed by the student, closed by itself, closed or rejected by an administrator.
// "duplicate" was added in Group E (item 14): the report was merged into an earlier report of the same fault.
const CLOSE_KINDS = ["student", "system", "admin", "rejected", "duplicate"];
// Who wrote the last message about a report: the student, or the dormitory office (lib/report-messages.ts).
const MESSAGE_SIDES = ["student", "office"];

const text = (key, size, required = false) => ({ kind: "varchar", key, size, required });
const choice = (key, elements, required = false) => ({ kind: "enum", key, elements, required });
const date = (key, required = false) => ({ kind: "datetime", key, required });
const flag = (key, required = false) => ({ kind: "boolean", key, required });
const whole = (key, required = false) => ({ kind: "integer", key, required });
const decimal = (key, required = false) => ({ kind: "float", key, required });
// A long text that is not kept inside the row (Appwrite "text" column, up to 16,383 characters). The server limits its
// length with its own schema. Used for texts an administrator writes, such as the rules of a dormitory (Group G).
const longText = (key, required = false) => ({ kind: "text", key, required });

// Row IDs: users use the account ID; reports and history keep their
// Firestore document IDs so existing relationships stay valid.
// Access is given per row (rowSecurity) by the server when a row is written;
// the tables themselves grant nothing, so the browser can never write to them.
const TABLES = [
  {
    id: "users",
    name: "User profiles",
    columns: [
      text("name", 80, true),
      text("email", 320, true),
      choice("role", ROLES, true),
      text("dormitory", 60),
      text("roomNumber", 20),
      text("specialization", 80),
      // The one dormitory a warden runs (Phase 1 of the upgrade). Empty for every other role.
      text("wardenDormitoryId", 36),
      // Fast mode, section 4 (Staff): since when a warden or a technician is on leave. Empty when they are not, and for every other role.
      date("onLeaveAt"),
      // Group E of the order of 2026-12-07, item 15: the kinds of fault a technician repairs, as the names of the
      // categories with commas between them (lib/trades.ts). Empty: every kind. Empty for every other role.
      text("trades", 120),
      // Phase 3 of the upgrade: what is kept about a student. Empty for every other role.
      text("studentNumber", 20),
      text("university", 80),
      choice("preferredLanguage", LANGUAGES),
      // The telephone and the emergency contact are stored encrypted (lib/server/crypto.ts); the text here is not readable.
      text("phoneEnc", 400),
      text("emergencyEnc", 1200),
      flag("entryWhenOut"),
      text("bestVisitTime", 80),
      choice("visitNotify", VISIT_NOTIFY),
      date("suspendedAt"),
      text("suspendedById", 36),
      text("suspendedReason", 200),
      // Group F, item 25 (lib/retention.ts): since when the profile of a student who left is anonymised, and who did
      // it: the account ID of an administrator, or "retention-job" for the daily job.
      date("anonymisedAt"),
      text("anonymisedById", 36),
      // Group G, item 33 (welcome cards): when a student pressed "Skip" or "Done" on the welcome cards. Empty: the
      // cards are shown at the next sign-in.
      date("welcomeDoneAt"),
      // The "partly" rows of 11 December 2026 (docs/partly-plan.md), items 4 and 7. A student's home address and their
      // second and third emergency contact, stored encrypted like the first contact; and when the student is usually
      // in the room: codes of a day (1 to 7) and a part of the day (m, a, e) with commas, for example "1m,1e,3a".
      text("homeAddressEnc", 1400),
      text("emergencyMoreEnc", 1200),
      text("visitSlots", 80),
      date("createdAt"),
    ],
    indexes: [
      { key: "email_unique", type: TablesDBIndexType.Unique, columns: ["email"] },
      { key: "role", type: TablesDBIndexType.Key, columns: ["role"] },
      // Two students cannot have the same student ID. Rows without one do not collide.
      { key: "student_number_unique", type: TablesDBIndexType.Unique, columns: ["studentNumber"] },
    ],
  },
  {
    id: "fault_reports",
    name: "Fault reports",
    columns: [
      text("title", 120, true),
      choice("category", CATEGORIES, true),
      choice("urgency", CLASSIFICATIONS, true),
      choice("priority", PRIORITIES, true),
      flag("priorityOverridden"),
      text("priorityReason", 300),
      text("description", 2000, true),
      text("photoFileId", 36),
      choice("status", STATUSES, true),
      text("studentId", 36, true),
      text("studentName", 320),
      text("dormitory", 60),
      text("roomNumber", 20),
      // Reference data (A2). The two text columns above stay: they record
      // where the fault was, as it was written at the time.
      text("dormitoryId", 36),
      text("roomId", 36),
      // Module B2: the resident's answer after a repair.
      date("resolvedAt"),
      date("confirmedAt"),
      whole("rating"),
      whole("notFixedCount"),
      // Module B3: the technician's visit. Whether the resident allowed entry
      // in their absence; an administrator's emergency authorisation while it
      // holds; when work really started and through which door.
      flag("entryAllowed"),
      date("entryAuthorisedAt"),
      date("workStartedAt"),
      text("entryMode", 20),
      // Module B5: where the fault is. Reports from before B5 have neither
      // value and are about the resident's room.
      choice("locationType", LOCATION_TYPES),
      choice("area", NOTICE_AREAS),
      // Phase 4 of the upgrade: the letter of the resident's bed, for a fault "at my bed". Empty for every other report.
      text("bedLetter", 4),
      // Phase 4, Step B: the planned time of the technician's visit (UTC). Empty when none is planned.
      date("visitAt"),
      // Phase 4, Step B: when the last message about this report was written, and by which side. The text is in report_messages.
      date("lastMessageAt"),
      choice("lastMessageFrom", MESSAGE_SIDES),
      // Phase 4, Step D: how the report ended, the reason an administrator gave, and when. Empty while it is not closed,
      // and on reports that were closed before this was stored.
      choice("closeKind", CLOSE_KINDS),
      text("closeReason", 300),
      date("closedAt"),
      // Phase 5, Step A: when the warden of the dormitory marked the report as a real fault, and which warden. Empty until then.
      date("reviewedAt"),
      text("reviewedById", 36),
      // Phase 5, Step B (second part): when the technician pressed "Need parts" and what is missing, while the report
      // waits for the parts. Both are emptied when the parts arrive or the report stops waiting for the visit.
      date("partsNeededAt"),
      text("partsNote", 300),
      // Group C of the order of 2026-12-07, item 8 ("Ask again"): when the student last pressed it, and whether the
      // report still waits for the office to answer. The mark is taken away when the office answers; the time stays.
      date("askedAgainAt"),
      flag("askAgainWaiting"),
      // Group E, item 14: the earlier report this one was merged into as a duplicate. Empty for every other report.
      text("duplicateOfId", 36),
      // Group E, item 20: the photo of the finished repair, uploaded by the technician of the job. Empty when there is none.
      text("completionPhotoId", 36),
      text("assignedTo", 80),
      text("assignedToId", 36),
      text("resolutionNote", 1000),
      // docs/partly-plan.md, item 2: when the retention job removed the photos of this report. Empty: not removed.
      date("photosRemovedAt"),
      date("createdAt", true),
      date("updatedAt", true),
    ],
    indexes: [
      { key: "studentId", type: TablesDBIndexType.Key, columns: ["studentId"] },
      { key: "createdAt", type: TablesDBIndexType.Key, columns: ["createdAt"] },
      { key: "status", type: TablesDBIndexType.Key, columns: ["status"] },
      { key: "assignedToId", type: TablesDBIndexType.Key, columns: ["assignedToId"] },
      { key: "photoFileId", type: TablesDBIndexType.Key, columns: ["photoFileId"] },
      // Group E: to find the duplicates of a report, and the report a photo of a finished repair belongs to.
      { key: "duplicateOfId", type: TablesDBIndexType.Key, columns: ["duplicateOfId"] },
      { key: "completionPhotoId", type: TablesDBIndexType.Key, columns: ["completionPhotoId"] },
      // For the reports that come first in the queue: the ones a student asked again about.
      { key: "askAgainWaiting", type: TablesDBIndexType.Key, columns: ["askAgainWaiting"] },
      { key: "dormitoryId", type: TablesDBIndexType.Key, columns: ["dormitoryId"] },
    ],
  },
  {
    id: "status_log",
    name: "Report history",
    columns: [
      text("reportId", 36, true),
      text("reportOwnerId", 36),
      choice("type", LOG_TYPES, true),
      text("from", 80),
      text("to", 80),
      text("note", 1000),
      text("actorId", 36),
      text("actorName", 320),
      choice("actorRole", ROLES),
      date("timestamp", true),
    ],
    indexes: [
      { key: "reportId", type: TablesDBIndexType.Key, columns: ["reportId"] },
    ],
  },
  {
    // Messages about one report between the student who sent it and the
    // dormitory office (Phase 4, Step B). Added, never changed or removed:
    // the application has no route that updates or deletes a row.
    id: "report_messages",
    name: "Report messages",
    columns: [
      text("reportId", 36, true),
      text("reportOwnerId", 36, true),
      text("authorId", 36, true),
      choice("authorRole", MESSAGE_ROLES, true),
      text("text", 1000, true),
      date("createdAt", true),
    ],
    indexes: [
      { key: "reportId", type: TablesDBIndexType.Key, columns: ["reportId"] },
      // For the hourly limit: how many messages did this person write in the last hour?
      { key: "authorId", type: TablesDBIndexType.Key, columns: ["authorId"] },
    ],
  },
  {
    // "Me too" (Phase 4, Step C): which student joined which report about a
    // shared area, and when. One row per student and report; the unique index
    // refuses a second. Only the number of rows of a report is ever shown.
    id: "report_followers",
    name: "Report followers",
    columns: [
      text("reportId", 36, true),
      text("followerId", 36, true),
      text("dormitoryId", 36),
      date("createdAt", true),
    ],
    indexes: [
      { key: "reportId", type: TablesDBIndexType.Key, columns: ["reportId"] },
      // For the hourly limit and for "the reports I joined".
      { key: "followerId", type: TablesDBIndexType.Key, columns: ["followerId"] },
      { key: "follower_unique", type: TablesDBIndexType.Unique, columns: ["reportId", "followerId"] },
    ],
  },
  {
    // Failed sign-in counters for brute-force protection. The row ID is a
    // hash of the email address, so no address is stored here.
    id: "auth_attempts",
    name: "Sign-in attempts",
    columns: [
      whole("failedCount", true),
      date("windowStart", true),
      date("lockedUntil"),
    ],
    indexes: [],
  },
  {
    // Confidential notices between residents. senderId is never sent to
    // other residents; an administrator sees it only through a logged action.
    id: "neighbour_notices",
    name: "Neighbour notices",
    columns: [
      text("senderId", 36, true),
      choice("category", NOTICE_CATEGORIES, true),
      text("subject", 120, true),
      text("description", 1500, true),
      text("dormitory", 60, true),
      text("dormitoryId", 36),
      choice("area", NOTICE_AREAS),
      choice("status", NOTICE_STATUSES, true),
      flag("published"),
      flag("removed"),
      text("removedReason", 300),
      text("adminResponse", 500),
      date("createdAt", true),
      date("updatedAt", true),
    ],
    indexes: [
      { key: "senderId", type: TablesDBIndexType.Key, columns: ["senderId"] },
      { key: "status", type: TablesDBIndexType.Key, columns: ["status"] },
      { key: "dormitory", type: TablesDBIndexType.Key, columns: ["dormitory"] },
      { key: "createdAt", type: TablesDBIndexType.Key, columns: ["createdAt"] },
      { key: "dormitoryId", type: TablesDBIndexType.Key, columns: ["dormitoryId"] },
    ],
  },
  {
    // What administrators did with a notice. Rows are only ever added.
    id: "neighbour_moderation_actions",
    name: "Neighbour notice moderation log",
    columns: [
      text("noticeId", 36, true),
      choice("action", MODERATION_ACTIONS, true),
      text("from", 80),
      text("to", 80),
      text("reason", 500),
      text("adminId", 36, true),
      text("adminName", 320),
      date("timestamp", true),
    ],
    indexes: [
      { key: "noticeId", type: TablesDBIndexType.Key, columns: ["noticeId"] },
    ],
  },
  {
    // In-app notifications, one row per recipient.
    id: "notifications",
    name: "Notifications",
    columns: [
      text("userId", 36, true),
      text("type", 40, true),
      text("title", 120, true),
      text("body", 300),
      text("link", 200),
      flag("read"),
      date("createdAt", true),
    ],
    indexes: [
      { key: "userId", type: TablesDBIndexType.Key, columns: ["userId"] },
      { key: "createdAt", type: TablesDBIndexType.Key, columns: ["createdAt"] },
    ],
  },
  {
    // Free items offered by residents. reservedById is set only while an
    // item is reserved; the lock table below decides who gets it.
    id: "free_listings",
    name: "Free item listings",
    columns: [
      text("ownerId", 36, true),
      text("title", 100, true),
      text("description", 1000, true),
      choice("category", ITEM_CATEGORIES, true),
      choice("condition", ITEM_CONDITIONS, true),
      text("location", 120, true),
      text("collectionTime", 120),
      text("dormitory", 60, true),
      text("dormitoryId", 36),
      text("photoIds", 120),
      choice("status", ITEM_STATUSES, true),
      text("removedBy", 10),
      text("removedReason", 300),
      date("expiresAt"),
      text("reservedById", 36),
      text("reservationId", 36),
      date("reservationExpiresAt"),
      flag("expiryWarned"),
      date("collectedAt"),
      date("createdAt", true),
      date("updatedAt", true),
    ],
    indexes: [
      { key: "ownerId", type: TablesDBIndexType.Key, columns: ["ownerId"] },
      { key: "dormitory", type: TablesDBIndexType.Key, columns: ["dormitory"] },
      { key: "status", type: TablesDBIndexType.Key, columns: ["status"] },
      { key: "reservedById", type: TablesDBIndexType.Key, columns: ["reservedById"] },
      { key: "createdAt", type: TablesDBIndexType.Key, columns: ["createdAt"] },
      { key: "dormitoryId", type: TablesDBIndexType.Key, columns: ["dormitoryId"] },
    ],
  },
  {
    // One row per reservation ever made, kept as the record of what happened.
    id: "free_reservations",
    name: "Free item reservations",
    columns: [
      text("listingId", 36, true),
      text("reserverId", 36, true),
      text("ownerId", 36, true),
      choice("status", RESERVATION_STATUSES, true),
      date("createdAt", true),
      date("expiresAt", true),
      date("endedAt"),
      text("endedBy", 10),
    ],
    indexes: [
      { key: "listingId", type: TablesDBIndexType.Key, columns: ["listingId"] },
      { key: "reserverId", type: TablesDBIndexType.Key, columns: ["reserverId"] },
      { key: "status", type: TablesDBIndexType.Key, columns: ["status"] },
    ],
  },
  {
    // The row ID is the listing ID. The database refuses a second row with
    // the same ID, so only one of several simultaneous reservations can win.
    id: "free_reservation_locks",
    name: "Free item reservation locks",
    columns: [
      text("reserverId", 36, true),
      date("createdAt", true),
    ],
    indexes: [],
  },
  {
    // Residents' reports of listings that break the rules.
    id: "free_listing_reports",
    name: "Reported free item listings",
    columns: [
      text("listingId", 36, true),
      text("reporterId", 36, true),
      text("reason", 300, true),
      flag("resolved"),
      date("createdAt", true),
    ],
    indexes: [
      { key: "listingId", type: TablesDBIndexType.Key, columns: ["listingId"] },
      { key: "reporterId", type: TablesDBIndexType.Key, columns: ["reporterId"] },
    ],
  },
  /* ---- Reference data (A2) ---- */
  {
    id: "dormitories",
    name: "Dormitories",
    columns: [
      text("name", 80, true),
      text("address", 200),
      decimal("latitude"),
      decimal("longitude"),
      flag("active"),
      date("createdAt", true),
      date("updatedAt", true),
      // Group C of the order of 2026-12-07, item 7 (office times): on which days and at what times somebody is in the
      // office of this dormitory, as a short text the server writes and reads (lib/office-times.ts); a note such as
      // "Closed on 24 December"; and which administrator set them, and when. Empty until somebody sets them.
      text("officeTimes", 120),
      text("officeNote", 300),
      date("officeTimesSetAt"),
      text("officeTimesSetById", 36),
      // Group E, item 21 (the emergency page): the duty telephone number of this dormitory, shown without signing in,
      // and which administrator set it, and when. Empty until somebody sets it. A number of the office, not of a person.
      text("dutyPhone", 30),
      date("dutyPhoneSetAt"),
      text("dutyPhoneSetById", 36),
    ],
    indexes: [
      { key: "name_unique", type: TablesDBIndexType.Unique, columns: ["name"] },
    ],
  },
  {
    // Room types are data an administrator manages, not a list in the code.
    id: "room_types",
    name: "Room types",
    columns: [
      text("name", 40, true),
      flag("active"),
      date("createdAt", true),
      // The monthly rent of this room type in whole cents, set by an administrator on the Payments page
      // (2026-12-05, FR-PAY-07). Empty until somebody sets it: then the default amount of the settings file is used.
      whole("rentCents"),
      date("rentSetAt"),
      text("rentSetById", 36),
    ],
    indexes: [
      { key: "name_unique", type: TablesDBIndexType.Unique, columns: ["name"] },
    ],
  },
  {
    id: "rooms",
    name: "Rooms",
    columns: [
      text("dormitoryId", 36, true),
      text("number", 20, true),
      // The number in lower case without surrounding spaces: "12A" and "12a" are one room.
      text("numberKey", 20, true),
      whole("floor"),
      text("roomTypeId", 36, true),
      whole("capacity", true),
      // Set by the data migration: type and capacity are placeholders to check.
      flag("needsReview"),
      flag("active"),
      // Phase 2 of the upgrade. A room saved before it has none of these; it then counts as available.
      choice("status", ROOM_STATUSES),
      flag("ownBathroom"),
      flag("ownKitchen"),
      text("note", 300),
      date("createdAt", true),
      date("updatedAt", true),
    ],
    indexes: [
      { key: "dormitoryId", type: TablesDBIndexType.Key, columns: ["dormitoryId"] },
      { key: "room_unique", type: TablesDBIndexType.Unique, columns: ["dormitoryId", "numberKey"] },
    ],
  },
  {
    // Who lives where, and when. A person's dormitory and room are worked
    // out from these rows and today's date; nothing is copied to the profile.
    id: "allocations",
    name: "Room allocations",
    columns: [
      text("residentId", 36, true),
      text("roomId", 36, true),
      text("dormitoryId", 36, true),
      // Calendar days, YYYY-MM-DD. No end date means open-ended.
      text("startDate", 10, true),
      text("endDate", 10),
      choice("status", ALLOCATION_STATUSES, true),
      // Monthly rent in whole cents when it differs from the room type's
      // rent. Empty until the charges module uses it.
      whole("rentOverrideCents"),
      // The bed chosen for this stay (Phase 2). Empty: no bed chosen yet.
      text("bedId", 36),
      text("createdById", 36),
      text("endedById", 36),
      date("createdAt", true),
      date("updatedAt", true),
    ],
    indexes: [
      { key: "residentId", type: TablesDBIndexType.Key, columns: ["residentId"] },
      { key: "roomId", type: TablesDBIndexType.Key, columns: ["roomId"] },
      { key: "dormitoryId", type: TablesDBIndexType.Key, columns: ["dormitoryId"] },
      { key: "status", type: TablesDBIndexType.Key, columns: ["status"] },
    ],
  },
  {
    // Notes staff keep about a student (Phase 3). Added, never changed or
    // removed: the application has no route that updates or deletes a row.
    // Only administrators read them; the student does not.
    id: "staff_notes",
    name: "Staff notes",
    columns: [
      text("studentId", 36, true),
      text("authorId", 36, true),
      text("text", 1000, true),
      date("createdAt", true),
    ],
    indexes: [
      { key: "studentId", type: TablesDBIndexType.Key, columns: ["studentId"] },
    ],
  },
  {
    // Notices of the dormitory office to students (fast mode, section 5; lib/office-notices.ts). A notice is published
    // and can be removed, which sets the three "remove" columns; the application has no route that deletes a row or
    // changes a notice in any other way. They name no student.
    id: "office_notices",
    name: "Notices of the dormitory office",
    columns: [
      text("title", 120, true),
      text("message", 1000, true),
      choice("type", OFFICE_NOTICE_TYPES, true),
      // The one dormitory whose students see it. Empty: all dormitories.
      text("dormitoryId", 36),
      date("startsAt", true),
      date("endsAt"),
      text("createdById", 36, true),
      date("createdAt", true),
      date("removedAt"),
      text("removedById", 36),
      text("removeReason", 200),
      // Group E, item 16: a notice that is saved and not yet published; when a notice was last edited and by whom;
      // and when it was also sent to the students as a notification. All empty on a notice from before Group E.
      flag("draft"),
      date("editedAt"),
      text("editedById", 36),
      date("notifiedAt"),
    ],
    indexes: [
      { key: "createdAt", type: TablesDBIndexType.Key, columns: ["createdAt"] },
    ],
  },
  {
    // Cleaning of the shared areas (fast mode, section 7): one row for each area that is cleaned, with its weekly
    // schedule. An area is never deleted: removing sets the three "removed" values.
    id: "cleaning_areas",
    name: "Cleaning areas",
    columns: [
      text("dormitoryId", 36, true),
      // The kind of area: the same list as the shared areas of a fault report.
      choice("kind", NOTICE_AREAS, true),
      // What tells it apart from other areas of the same kind, for example "floor 2". May be empty.
      text("label", 60),
      // The days of the week it is cleaned: the digits 1 (Monday) to 7 (Sunday), for example "135".
      text("days", 7, true),
      // The planned time on the dormitory's clock, "HH:MM".
      text("plannedTime", 5, true),
      // The account of the cleaner. Empty: nobody yet.
      text("cleanerId", 36),
      date("createdAt", true),
      text("createdById", 36, true),
      date("updatedAt"),
      date("removedAt"),
      text("removedById", 36),
      text("removeReason", 200),
    ],
    indexes: [
      { key: "dormitoryId", type: TablesDBIndexType.Key, columns: ["dormitoryId"] },
      { key: "cleanerId", type: TablesDBIndexType.Key, columns: ["cleanerId"] },
    ],
  },
  {
    // The marks of the cleaning rounds: one row when a cleaner marks an area on a day. The ID of the row is the
    // area and the day, so a round has at most one mark. A mark is never changed or removed by the application.
    id: "cleaning_rounds",
    name: "Cleaning rounds",
    columns: [
      text("areaId", 36, true),
      // The calendar day on the dormitory's clock, "YYYY-MM-DD".
      text("day", 10, true),
      choice("outcome", CLEANING_OUTCOMES, true),
      // Why the area could not be cleaned, as the cleaner wrote it. Empty for "done".
      text("note", 300),
      // The fault report that "could not clean" created. Empty for "done".
      text("reportId", 36),
      text("cleanerId", 36, true),
      date("markedAt", true),
    ],
    indexes: [
      { key: "day", type: TablesDBIndexType.Key, columns: ["day"] },
      { key: "cleanerId_markedAt", type: TablesDBIndexType.Key, columns: ["cleanerId", "markedAt"] },
    ],
  },
  {
    // Payments (fast mode, section 8): one row for each student for each month, the rent charge. The ID of the row
    // is made from the student and the month, so there is at most one. Tracking only: no money moves through the
    // system. A charge is never deleted; marking it as paid, or as not paid after all, changes only the mark.
    id: "rent_charges",
    name: "Rent charges",
    columns: [
      text("residentId", 36, true),
      // The month, "YYYY-MM".
      text("month", 7, true),
      // Whole cents.
      whole("amountCents", true),
      // The day it is due, "YYYY-MM-DD".
      text("dueDate", 10, true),
      // Where the student lived and which room type the amount came from, as it was when the charge was created.
      text("roomId", 36),
      text("roomLabel", 80),
      text("roomTypeId", 36),
      text("roomTypeName", 40),
      // Set while the charge is marked as paid, with the administrator who marked it.
      date("paidAt"),
      text("paidById", 36),
      // The last time a "paid" mark was taken back, by whom and why.
      date("unpaidAt"),
      text("unpaidById", 36),
      text("unpaidReason", 200),
      date("createdAt", true),
      text("createdById", 36, true),
      // A corrected amount (2026-12-05, FR-PAY-08): what it was before, who changed it, when and why.
      // `amountCents` above holds the amount that counts.
      whole("amountBeforeCents"),
      date("amountChangedAt"),
      text("amountChangedById", 36),
      text("amountReason", 200),
      // A charge that should not exist is cancelled, never deleted (FR-PAY-09): when, by whom and why.
      date("cancelledAt"),
      text("cancelledById", 36),
      text("cancelReason", 200),
      // Group C of the order of 2026-12-07, item 10 ("I have paid"): when the student last said that the charge is
      // paid; and, when the office answered that the money has not arrived, when, who and why. Only an
      // administrator marks a charge as paid.
      date("claimedAt"),
      date("claimRefusedAt"),
      text("claimRefusedById", 36),
      text("claimRefusedReason", 200),
    ],
    indexes: [
      { key: "month", type: TablesDBIndexType.Key, columns: ["month"] },
      { key: "residentId_month", type: TablesDBIndexType.Key, columns: ["residentId", "month"] },
    ],
  },
  {
    // Requests to the dormitory office (2026-12-05, FR-REQ): a student writes to the office, an administrator
    // answers once. A request is never deleted and its text is never changed; the answer is written once.
    id: "office_requests",
    name: "Requests to the office",
    columns: [
      // The student who wrote it. Always the caller's own account, set by the server.
      text("senderId", 36, true),
      // Where the student lived when they wrote, for the office: the dormitory and a label of the room.
      text("dormitoryId", 36),
      text("place", 120),
      // What it is about: one of a fixed list that the server checks.
      text("topic", 24, true),
      text("subject", 120, true),
      text("body", 2000, true),
      // "open" until an administrator answers, then "answered".
      text("status", 12, true),
      text("answer", 2000),
      date("answeredAt"),
      text("answeredById", 36),
      date("createdAt", true),
    ],
    indexes: [
      { key: "senderId_createdAt", type: TablesDBIndexType.Key, columns: ["senderId", "createdAt"] },
      { key: "status_createdAt", type: TablesDBIndexType.Key, columns: ["status", "createdAt"] },
    ],
  },
  {
    // Group C of the order of 2026-12-07, item 9 (moving out): a student says on which day they move out; an
    // administrator confirms it or refuses it with a reason. A request is never deleted and its day is never
    // changed; the decision is written once.
    id: "move_out_requests",
    name: "Moving-out requests",
    columns: [
      // The student who sent it. Always the caller's own account, set by the server.
      text("studentId", 36, true),
      // The stay the request is about and where it is, as the server's records had them when it was sent.
      text("allocationId", 36, true),
      text("dormitoryId", 36),
      text("place", 120),
      // The last day in the room, "YYYY-MM-DD".
      text("moveOutDate", 10, true),
      // "waiting" until an administrator decides, then "confirmed" or "refused".
      text("status", 12, true),
      date("decidedAt"),
      text("decidedById", 36),
      // Why it was refused. The student reads it.
      text("reason", 200),
      date("createdAt", true),
    ],
    indexes: [
      { key: "studentId_createdAt", type: TablesDBIndexType.Key, columns: ["studentId", "createdAt"] },
      { key: "status_createdAt", type: TablesDBIndexType.Key, columns: ["status", "createdAt"] },
    ],
  },
  {
    // Group D of the order of 2026-12-07, item 11 (guests): a student registers a guest before the visit. For an
    // overnight stay the roommates agree first; then the warden of the dormitory approves or refuses, and checks
    // the guest in and out. A visit is never deleted: "cancelled" and "refused" are states.
    id: "guest_visits",
    name: "Guest visits",
    columns: [
      // The student who registered the guest. Always the caller's own account, set by the server.
      text("hostId", 36, true),
      // Where the host lives, as the server's records had it when the visit was registered.
      text("dormitoryId", 36, true),
      text("roomId", 36, true),
      text("place", 120),
      // The guest's name as the student wrote it. No other fact about the guest is stored.
      text("guestName", 80, true),
      // The day "YYYY-MM-DD" and the times "HH:MM" on the dormitory's clock. For an overnight stay "until" is on the next day.
      text("visitDate", 10, true),
      text("fromTime", 5, true),
      text("untilTime", 5, true),
      flag("overnight", true),
      // "waiting-roommate", "waiting-warden", "approved", "refused" or "cancelled".
      text("status", 20, true),
      // The other residents of the room when the visit was registered, and those of them who agreed: account IDs with commas.
      text("roommateIds", 400),
      text("agreedIds", 400),
      // Who refused: "roommate" or "warden". The warden's reason is read by the host.
      text("refusedBy", 10),
      date("decidedAt"),
      text("decidedById", 36),
      text("reason", 200),
      // The warden's marks at the door.
      date("checkedInAt"),
      text("checkedInById", 36),
      date("checkedOutAt"),
      text("checkedOutById", 36),
      date("createdAt", true),
    ],
    indexes: [
      { key: "hostId_createdAt", type: TablesDBIndexType.Key, columns: ["hostId", "createdAt"] },
      { key: "dormitoryId_visitDate", type: TablesDBIndexType.Key, columns: ["dormitoryId", "visitDate"] },
      { key: "roomId_status", type: TablesDBIndexType.Key, columns: ["roomId", "status"] },
    ],
  },
  {
    // Group D, item 12 (keys): what happened to the key of a bed. One row for each handing over, taking back and
    // replacement; rows are only added, never changed. Where a key is today is worked out from the newest row of
    // its bed and is not stored.
    id: "key_events",
    name: "Key events",
    columns: [
      text("bedId", 36, true),
      text("roomId", 36, true),
      text("dormitoryId", 36, true),
      // "handed-over", "taken-back" or "replaced" (the key was lost and the student got a new one).
      text("type", 20, true),
      // The student who got the key, gave it back or lost it.
      text("studentId", 36, true),
      // Which copy of the key: 1 at first, one more after each replacement.
      whole("copy", true),
      // The warden who did it.
      text("byId", 36, true),
      date("createdAt", true),
    ],
    indexes: [
      { key: "dormitoryId_createdAt", type: TablesDBIndexType.Key, columns: ["dormitoryId", "createdAt"] },
      { key: "bedId_createdAt", type: TablesDBIndexType.Key, columns: ["bedId", "createdAt"] },
    ],
  },
  {
    // Group D, item 12: the fee for a replaced key. The student reads it on the Payments page; only an
    // administrator marks it as paid or cancels it with a reason. In whole cents.
    id: "key_fees",
    name: "Key replacement fees",
    columns: [
      text("studentId", 36, true),
      text("dormitoryId", 36),
      // The room and the bed in words, as they were on that day.
      text("place", 120),
      // The row of key_events that caused the fee.
      text("keyEventId", 36),
      whole("amountCents", true),
      text("createdById", 36),
      date("createdAt", true),
      date("paidAt"),
      text("paidById", 36),
      date("cancelledAt"),
      text("cancelledById", 36),
      text("cancelReason", 200),
    ],
    indexes: [
      { key: "studentId_createdAt", type: TablesDBIndexType.Key, columns: ["studentId", "createdAt"] },
      { key: "createdAt", type: TablesDBIndexType.Key, columns: ["createdAt"] },
    ],
  },
  {
    // Group D, item 13 (incidents): the warden of a dormitory records what happened, in which room, which
    // students it concerns and what was done. A row is never changed and never deleted. Only the wardens of
    // that dormitory and the students it names read it.
    id: "incidents",
    name: "Incidents",
    columns: [
      text("dormitoryId", 36, true),
      text("roomId", 36, true),
      text("place", 120),
      // The students concerned: account IDs with commas, taken by the server from the stays of that room.
      text("studentIds", 400, true),
      // The day it happened, "YYYY-MM-DD".
      text("happenedOn", 10, true),
      text("what", 1000, true),
      text("action", 500, true),
      text("createdById", 36, true),
      date("createdAt", true),
    ],
    indexes: [
      { key: "dormitoryId_createdAt", type: TablesDBIndexType.Key, columns: ["dormitoryId", "createdAt"] },
      { key: "createdAt", type: TablesDBIndexType.Key, columns: ["createdAt"] },
    ],
  },
  {
    // Group D, item 13: what a student concerned wrote back about an incident. Only added, never changed.
    id: "incident_replies",
    name: "Replies to incidents",
    columns: [
      text("incidentId", 36, true),
      // The student who wrote it. Always the caller's own account, set by the server.
      text("studentId", 36, true),
      text("text", 500, true),
      date("createdAt", true),
    ],
    indexes: [
      { key: "incidentId_createdAt", type: TablesDBIndexType.Key, columns: ["incidentId", "createdAt"] },
      { key: "studentId_createdAt", type: TablesDBIndexType.Key, columns: ["studentId", "createdAt"] },
    ],
  },
  {
    // Item 34 of the order of 2026-12-07, first part (2026-12-09, FR-APP): a person without an account applies for a
    // room with a public form; an administrator accepts or rejects the application, once. An application is never
    // deleted by a user action and its text is never changed. The row ID is a one-way hash of the code that the
    // applicant was shown; the code itself is not stored (lib/server/applications.ts).
    id: "room_applications",
    name: "Applications for a room",
    columns: [
      // What the applicant typed. The telephone number is encrypted like the one of a student.
      text("fullName", 120, true),
      text("email", 320, true),
      text("phoneEnc", 400),
      // The dormitory the applicant asks for, one that the server knows, or empty for any dormitory.
      text("dormitoryId", 36),
      // The day the applicant wants to move in, as "2027-02-01".
      text("moveInDate", 10, true),
      text("message", 1000),
      // The language of the form when it was sent ("en" or "lt"), so the office knows how to answer.
      text("language", 2),
      // "waiting" until an administrator decides, then "accepted" or "rejected".
      text("status", 12, true),
      // The reason of a rejection (always given) or a note with an acceptance (may be empty).
      text("decisionText", 500),
      date("decidedAt"),
      text("decidedById", 36),
      // A keyed hash of the address the form was sent from, for the limit per address. Never the address itself.
      text("addressHash", 32),
      // docs/partly-plan.md, item 5: the student account an accepted application became; when the applicant withdrew
      // it with their code; and when and by whom it was put on the waiting list.
      text("studentId", 36),
      date("withdrawnAt"),
      date("listedAt"),
      text("listedById", 36),
      date("createdAt", true),
    ],
    indexes: [
      { key: "status_createdAt", type: TablesDBIndexType.Key, columns: ["status", "createdAt"] },
      { key: "addressHash_createdAt", type: TablesDBIndexType.Key, columns: ["addressHash", "createdAt"] },
      { key: "createdAt", type: TablesDBIndexType.Key, columns: ["createdAt"] },
    ],
  },
  /* ---- Group G of the order of 2026-12-07 (docs/group-g-plan.md) ---- */
  {
    // Item 28 (events for students): a student proposes an event in their own dormitory; the warden of that dormitory
    // or an administrator publishes it or refuses it with a reason; staff can also make one that is published at
    // once. An event is never deleted: "refused" and "cancelled" are states.
    id: "dorm_events",
    name: "Events for students",
    columns: [
      text("dormitoryId", 36, true),
      text("title", 80, true),
      text("description", 1000, true),
      // Where in the building, as it was written, for example "Common room, floor 1".
      text("place", 80, true),
      date("startsAt", true),
      date("endsAt", true),
      // How many places there are. Empty: no limit.
      whole("capacity"),
      // "proposed", "published", "refused" or "cancelled".
      text("status", 12, true),
      text("proposedById", 36, true),
      // The role of the person who made it: "student", "warden" or "admin".
      text("proposedByRole", 12, true),
      date("decidedAt"),
      text("decidedById", 36),
      // Why it was refused or cancelled. The person who proposed it reads it.
      text("reason", 200),
      // When the daily job sent the reminder of the day before. Empty: not sent.
      date("remindedAt"),
      date("createdAt", true),
    ],
    indexes: [
      { key: "dormitoryId_startsAt", type: TablesDBIndexType.Key, columns: ["dormitoryId", "startsAt"] },
      { key: "status_startsAt", type: TablesDBIndexType.Key, columns: ["status", "startsAt"] },
      { key: "proposedById_createdAt", type: TablesDBIndexType.Key, columns: ["proposedById", "createdAt"] },
    ],
  },
  {
    // Item 28: a place at an event. One row for each student and event (the row ID is made from both); giving the
    // place back sets `givenBackAt`, taking it again clears it. Places are counted under a lock (allocation_locks).
    id: "event_places",
    name: "Places at events",
    columns: [
      text("eventId", 36, true),
      text("studentId", 36, true),
      date("takenAt", true),
      date("givenBackAt"),
    ],
    indexes: [
      { key: "eventId", type: TablesDBIndexType.Key, columns: ["eventId"] },
      { key: "studentId_takenAt", type: TablesDBIndexType.Key, columns: ["studentId", "takenAt"] },
    ],
  },
  {
    // Items 29, 33 and 34: texts an administrator writes for one dormitory and publishes as versions: the rules, the
    // agreement, the text of a residence confirmation, the welcome text of "New here?" and the first-week checklist.
    // A version is never changed or deleted; a change is a new row with the next number.
    id: "dorm_documents",
    name: "Dormitory texts",
    columns: [
      text("dormitoryId", 36, true),
      // "rules", "agreement", "confirmation", "welcome" or "checklist".
      text("kind", 12, true),
      whole("version", true),
      text("title", 120, true),
      longText("body", true),
      // What changed since the version before, in one line. Empty for version 1.
      text("changeNote", 200),
      // SHA-256 of the title and the text, so an acceptance can show which words were accepted.
      text("sha256", 64, true),
      date("publishedAt", true),
      text("publishedById", 36, true),
    ],
    indexes: [
      { key: "version_unique", type: TablesDBIndexType.Unique, columns: ["dormitoryId", "kind", "version"] },
      { key: "kind_publishedAt", type: TablesDBIndexType.Key, columns: ["kind", "publishedAt"] },
    ],
  },
  {
    // Items 29 and 34: a student confirmed that they have read a version of the rules, or accepted a version of the
    // agreement by typing their full name. One row for each student and version (the row ID is made from both); only
    // added, never changed.
    id: "document_acceptances",
    name: "Read and accepted",
    columns: [
      text("documentId", 36, true),
      text("kind", 12, true),
      text("dormitoryId", 36, true),
      text("studentId", 36, true),
      // For the agreement only: the name the student typed, and the facts of their stay as the server had them then.
      text("typedName", 120),
      text("facts", 400),
      // SHA-256 of what the student saw: the text of the version and, for the agreement, the facts.
      text("sha256", 64, true),
      date("acceptedAt", true),
    ],
    indexes: [
      { key: "documentId", type: TablesDBIndexType.Key, columns: ["documentId"] },
      { key: "studentId_acceptedAt", type: TablesDBIndexType.Key, columns: ["studentId", "acceptedAt"] },
    ],
  },
  {
    // Item 33: a student's tick on the first-week checklist of their dormitory. The row ID is made from the student
    // and the item; only that student reads it. `done` false: the tick was taken back.
    id: "checklist_ticks",
    name: "First-week checklist ticks",
    columns: [
      text("studentId", 36, true),
      text("dormitoryId", 36, true),
      // A short hash of the words of the item, so a tick stays when a new version keeps the same item.
      text("itemKey", 16, true),
      flag("done", true),
      date("updatedAt", true),
    ],
    indexes: [
      { key: "studentId", type: TablesDBIndexType.Key, columns: ["studentId"] },
    ],
  },
  {
    // Item 34: a student asks the office for a confirmation that they live in the dormitory; an administrator issues
    // it with the signer's name and position, or refuses it with a reason, once. The words and the facts are fixed
    // when it is issued. Never deleted.
    id: "residence_confirmations",
    name: "Residence confirmations",
    columns: [
      text("studentId", 36, true),
      text("allocationId", 36, true),
      text("dormitoryId", 36, true),
      // What the student needs it for, as they wrote it. May be empty.
      text("purpose", 120),
      // "waiting", "issued" or "refused".
      text("status", 12, true),
      // The dormitory's confirmation text with the facts filled in, as it was issued, and the version it came from.
      text("issuedText", 3000),
      text("documentId", 36),
      text("signerName", 80),
      text("signerPosition", 80),
      date("decidedAt"),
      text("decidedById", 36),
      text("reason", 200),
      date("createdAt", true),
    ],
    indexes: [
      { key: "studentId_createdAt", type: TablesDBIndexType.Key, columns: ["studentId", "createdAt"] },
      { key: "status_createdAt", type: TablesDBIndexType.Key, columns: ["status", "createdAt"] },
    ],
  },
  {
    // Item 31: a student's complaint about the cleaning of an area of their dormitory, or a cleaner's request for
    // supplies. An administrator answers once. Never deleted; the text is never changed.
    id: "cleaning_requests",
    name: "Cleaning complaints and supplies",
    columns: [
      // "complaint" (from a student) or "supplies" (from a cleaner).
      text("kind", 12, true),
      text("dormitoryId", 36, true),
      // The cleaning area a complaint is about. Empty for supplies.
      text("areaId", 36),
      text("authorId", 36, true),
      text("text", 500, true),
      // "open", then "done" or "refused".
      text("status", 12, true),
      text("answer", 300),
      date("answeredAt"),
      text("answeredById", 36),
      date("createdAt", true),
    ],
    indexes: [
      { key: "kind_status_createdAt", type: TablesDBIndexType.Key, columns: ["kind", "status", "createdAt"] },
      { key: "authorId_createdAt", type: TablesDBIndexType.Key, columns: ["authorId", "createdAt"] },
    ],
  },
  {
    // Item 35: a fine for breaking a dormitory rule, never for damage (damage charges are on the DO NOT BUILD list).
    // Given by an administrator, read by the student on the Payments page; whole cents. The student may appeal once
    // within 14 days; an administrator keeps the fine, lowers it or cancels it, with a reason. Never deleted.
    id: "fines",
    name: "Fines",
    columns: [
      text("studentId", 36, true),
      text("dormitoryId", 36),
      whole("amountCents", true),
      // The rule that was broken, in words, for example "Rules, version 2, quiet hours".
      text("rule", 200, true),
      text("reason", 500, true),
      // The incident the fine is about, if there is one.
      text("incidentId", 36),
      text("createdById", 36, true),
      date("createdAt", true),
      date("paidAt"),
      text("paidById", 36),
      date("cancelledAt"),
      text("cancelledById", 36),
      text("cancelReason", 200),
      // The appeal: the student's words and when; then the decision ("kept", "lowered" or "cancelled"), the amount
      // before a lowering, who decided, when and why. `amountCents` above always holds the amount that counts.
      text("appealText", 1000),
      date("appealedAt"),
      text("appealDecision", 12),
      whole("amountBeforeCents"),
      date("appealDecidedAt"),
      text("appealDecidedById", 36),
      text("appealReason", 300),
    ],
    indexes: [
      { key: "studentId_createdAt", type: TablesDBIndexType.Key, columns: ["studentId", "createdAt"] },
      { key: "createdAt", type: TablesDBIndexType.Key, columns: ["createdAt"] },
    ],
  },
  {
    // docs/partly-plan.md, item 3 (community roles): a student asks for a role; an administrator approves it or
    // refuses it with a reason, and can end it. Rows are only added and decided once more when a role ends; never deleted.
    id: "community_roles",
    name: "Community roles",
    columns: [
      text("studentId", 36, true),
      // "event-organiser", "floor-representative" or "council-member".
      text("role", 24, true),
      // "waiting", "approved", "refused" or "ended".
      text("status", 12, true),
      text("reason", 200),
      date("decidedAt"),
      text("decidedById", 36),
      date("endedAt"),
      text("endedById", 36),
      date("createdAt", true),
    ],
    indexes: [
      { key: "studentId_createdAt", type: TablesDBIndexType.Key, columns: ["studentId", "createdAt"] },
      { key: "status_createdAt", type: TablesDBIndexType.Key, columns: ["status", "createdAt"] },
    ],
  },
  {
    // The beds of a room: one row per bed, lettered A, B, C and so on, made by
    // the server from the room's number of places (lib/bed-plan.ts). A bed is
    // never deleted: when a room gets fewer places the bed is marked as not
    // active. Who sleeps in a bed is on the allocation (bedId), not here.
    id: "beds",
    name: "Beds",
    columns: [
      text("roomId", 36, true),
      text("dormitoryId", 36, true),
      text("letter", 2, true),
      flag("blocked"),
      text("blockedReason", 200),
      flag("active"),
      date("createdAt", true),
      date("updatedAt", true),
    ],
    indexes: [
      { key: "roomId", type: TablesDBIndexType.Key, columns: ["roomId"] },
      { key: "bed_unique", type: TablesDBIndexType.Unique, columns: ["roomId", "letter"] },
    ],
  },
  {
    // Short-lived locks taken while an allocation is checked and written, so
    // two requests cannot fill the last place in a room at the same time.
    // The row ID names what is locked: one row per room, one per resident.
    id: "allocation_locks",
    name: "Allocation locks",
    columns: [
      text("heldBy", 36, true),
      date("createdAt", true),
    ],
    indexes: [],
  },
  {
    // Append-only log of events that matter for security. Written by one
    // server function; the application has no route that changes or deletes
    // a row. The type is text, not an enum, so a later module can add an
    // event type without altering a column; the server accepts only the
    // types listed in lib/security-events.ts.
    id: "security_events",
    name: "Security events",
    columns: [
      text("type", 40, true),
      text("outcome", 10, true),
      text("actorId", 36),
      text("actorRole", 20),
      text("subjectId", 36),
      text("targetType", 40),
      text("targetId", 36),
      text("detail", 300),
      // A keyed hash of the network address, never the address itself.
      text("addressHash", 64),
      date("createdAt", true),
    ],
    indexes: [
      { key: "type", type: TablesDBIndexType.Key, columns: ["type"] },
      { key: "outcome", type: TablesDBIndexType.Key, columns: ["outcome"] },
      { key: "actorId", type: TablesDBIndexType.Key, columns: ["actorId"] },
      { key: "subjectId", type: TablesDBIndexType.Key, columns: ["subjectId"] },
      { key: "createdAt", type: TablesDBIndexType.Key, columns: ["createdAt"] },
    ],
  },
  {
    // One row per use of a limit ("at most 3 notices a day"). The row ID is
    // made from the rule, the person, the time window and a place number, so
    // the database itself refuses a use beyond the limit, also when requests
    // arrive at the same moment. Rows are of no use after `expiresAt`; the
    // retention job removes them.
    id: "rate_limit_places",
    name: "Rate limit places",
    columns: [
      text("scope", 40, true),
      date("expiresAt", true),
      date("createdAt", true),
    ],
    indexes: [{ key: "expiresAt", type: TablesDBIndexType.Key, columns: ["expiresAt"] }],
  },
  {
    // Module B3. At most one row per report: the row ID is the report's ID,
    // so a new code replaces the old one. The code itself is never stored,
    // only its keyed hash (HMAC-SHA-256 with a server secret, bound to the
    // report and the technician). `issuedAt` holds the times of the last
    // codes (at most three, separated by commas) for the hourly limit.
    // Rows are of no use a day after `expiresAt`; the retention job removes
    // them.
    id: "visit_codes",
    name: "Visit codes",
    columns: [
      text("ownerId", 36, true),
      text("technicianId", 36, true),
      text("codeHash", 64, true),
      date("expiresAt", true),
      whole("attempts"),
      date("usedAt"),
      date("voidedAt"),
      text("issuedAt", 100),
      date("createdAt", true),
      date("updatedAt", true),
    ],
    indexes: [{ key: "expiresAt", type: TablesDBIndexType.Key, columns: ["expiresAt"] }],
  },
];

const BUCKET = {
  bucketId: BUCKET_ID,
  name: "Dormitory fault photos",
  // Private bucket with no permissions at all: the server uploads and serves
  // every file itself (app/api/photos). Until module B4 this bucket still let
  // accounts with the "student" label create files directly, a leftover from
  // before the server-only design; see removeLeftoverBucketPermissions below.
  permissions: [],
  fileSecurity: true,
  enabled: true,
  maximumFileSize: 5 * 1024 * 1024,
  allowedFileExtensions: ["jpg", "jpeg", "png", "webp"],
  encryption: true,
};

// Photos of free items. No permissions at all: the server uploads and serves
// every file itself (see app/api/free/photos).
const FREE_BUCKET = {
  bucketId: FREE_BUCKET_ID,
  name: "Free item photos",
  permissions: [],
  fileSecurity: true,
  enabled: true,
  maximumFileSize: 5 * 1024 * 1024,
  allowedFileExtensions: ["jpg", "jpeg", "png", "webp"],
  encryption: true,
};

/* ------------------------------------------------------------------ */
/* Helpers                                                             */
/* ------------------------------------------------------------------ */

const report = { created: [], existing: [], wouldCreate: [], errors: [] };

/**
 * The one change this script may make to an existing bucket (decision O13,
 * approved by the owner on 2026-11-28): take away bucket-level permissions
 * that the definition above does not list. Every other setting is sent back
 * exactly as it was read, and no file is touched. In check mode it only
 * reports what it would remove.
 */
async function removeLeftoverBucketPermissions(definition) {
  const bucket = await storage.getBucket({ bucketId: definition.bucketId }).catch(() => null);
  if (!bucket) return;
  const leftover = (bucket.$permissions ?? []).filter((p) => !definition.permissions.includes(p));
  if (!leftover.length) return;
  const label = `removal of the bucket permission ${leftover.map((p) => `'${p}'`).join(", ")} from ${definition.bucketId} (no file is touched; all other settings are kept)`;
  if (checkOnly) {
    report.wouldCreate.push(label);
    return;
  }
  await storage.updateBucket({
    bucketId: bucket.$id,
    name: bucket.name,
    permissions: definition.permissions,
    fileSecurity: bucket.fileSecurity,
    enabled: bucket.enabled,
    maximumFileSize: bucket.maximumFileSize,
    allowedFileExtensions: bucket.allowedFileExtensions,
    compression: bucket.compression,
    encryption: bucket.encryption,
    antivirus: bucket.antivirus,
  });
  report.created.push(label);
}

/**
 * The one change this script may make to an existing column (decision D33):
 * add values to a list column. It never removes or renames a value, also not
 * one that is stored but no longer listed here; existing rows are not touched.
 */
async function addMissingListValues(tableId, c) {
  const existing = await tablesDB.getColumn({ databaseId: DATABASE_ID, tableId, key: c.key });
  const have = existing.elements ?? [];
  const missing = c.elements.filter((value) => !have.includes(value));
  if (!missing.length) return;
  const label = `value${missing.length > 1 ? "s" : ""} ${missing.map((v) => `"${v}"`).join(", ")} in the list column ${tableId}.${c.key} (existing values are kept: ${have.join(", ")})`;
  if (checkOnly) {
    report.wouldCreate.push(label);
    return;
  }
  await tablesDB.updateEnumColumn({ databaseId: DATABASE_ID, tableId, key: c.key, elements: [...have, ...missing], required: existing.required, xdefault: existing.required ? null : existing.default ?? null });
  report.created.push(label);
}
const isNotFound = (err) => err?.code === 404;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function ensure(label, exists, create) {
  try {
    await exists();
    report.existing.push(label);
    return true;
  } catch (err) {
    if (!isNotFound(err)) throw err;
  }
  if (checkOnly) {
    report.wouldCreate.push(label);
    return false;
  }
  await create();
  report.created.push(label);
  return true;
}

function createColumn(tableId, c) {
  const common = { databaseId: DATABASE_ID, tableId, key: c.key, required: c.required };
  switch (c.kind) {
    case "varchar": return tablesDB.createVarcharColumn({ ...common, size: c.size });
    case "text": return tablesDB.createTextColumn(common);
    case "enum": return tablesDB.createEnumColumn({ ...common, elements: c.elements });
    case "datetime": return tablesDB.createDatetimeColumn(common);
    case "boolean": return tablesDB.createBooleanColumn(common);
    case "integer": return tablesDB.createIntegerColumn(common);
    case "float": return tablesDB.createFloatColumn(common);
    default: throw new Error(`Unknown column kind: ${c.kind}`);
  }
}

// Columns are built in the background; indexes can only be added once the
// columns they use are ready.
async function waitForColumns(tableId) {
  for (let i = 0; i < 60; i++) {
    const { columns } = await tablesDB.listColumns({ databaseId: DATABASE_ID, tableId });
    const failed = columns.filter((c) => c.status === "failed");
    if (failed.length) throw new Error(`Column(s) failed in ${tableId}: ${failed.map((c) => c.key).join(", ")}`);
    if (columns.every((c) => c.status === "available")) return;
    await sleep(1000);
  }
  throw new Error(`Timed out waiting for columns of ${tableId}`);
}

/* ------------------------------------------------------------------ */
/* Run                                                                 */
/* ------------------------------------------------------------------ */

try {
  const dbReady = await ensure(
    `database ${DATABASE_ID}`,
    () => tablesDB.get({ databaseId: DATABASE_ID }),
    () => tablesDB.create({ databaseId: DATABASE_ID, name: "DFRMMS" })
  );

  for (const t of TABLES) {
    if (!dbReady) {
      report.wouldCreate.push(`table ${t.id} (${t.columns.length} columns, ${t.indexes.length} indexes)`);
      continue;
    }
    const tableReady = await ensure(
      `table ${t.id}`,
      () => tablesDB.getTable({ databaseId: DATABASE_ID, tableId: t.id }),
      () => tablesDB.createTable({ databaseId: DATABASE_ID, tableId: t.id, name: t.name, permissions: [], rowSecurity: true })
    );
    if (!tableReady) {
      report.wouldCreate.push(`  ${t.columns.length} columns and ${t.indexes.length} indexes of ${t.id}`);
      continue;
    }

    for (const c of t.columns) {
      await ensure(
        `column ${t.id}.${c.key}`,
        () => tablesDB.getColumn({ databaseId: DATABASE_ID, tableId: t.id, key: c.key }),
        () => createColumn(t.id, c)
      );
    }
    for (const c of t.columns.filter((column) => column.kind === "enum")) {
      const exists = await tablesDB.getColumn({ databaseId: DATABASE_ID, tableId: t.id, key: c.key }).then(() => true).catch(() => false);
      if (exists) await addMissingListValues(t.id, c);
    }
    if (!checkOnly) await waitForColumns(t.id);

    for (const ix of t.indexes) {
      await ensure(
        `index ${t.id}.${ix.key}`,
        () => tablesDB.getIndex({ databaseId: DATABASE_ID, tableId: t.id, key: ix.key }),
        () => tablesDB.createIndex({ databaseId: DATABASE_ID, tableId: t.id, key: ix.key, type: ix.type, columns: ix.columns })
      );
    }
  }

  await ensure(
    `bucket ${BUCKET_ID}`,
    () => storage.getBucket({ bucketId: BUCKET_ID }),
    () => storage.createBucket(BUCKET)
  );
  await ensure(
    `bucket ${FREE_BUCKET_ID}`,
    () => storage.getBucket({ bucketId: FREE_BUCKET_ID }),
    () => storage.createBucket(FREE_BUCKET)
  );
  await removeLeftoverBucketPermissions(BUCKET);
} catch (err) {
  report.errors.push(`${err?.type ?? err?.name ?? "error"}: ${err?.message ?? err}`);
}

console.log(`\nAppwrite ${checkOnly ? "check" : "setup"} for project ${projectId} at ${endpoint}`);
console.log(`  already present: ${report.existing.length}`);
if (checkOnly) {
  console.log(`  missing:         ${report.wouldCreate.length}`);
  for (const l of report.wouldCreate) console.log(`    - ${l}`);
} else {
  console.log(`  created:         ${report.created.length}`);
  for (const l of report.created) console.log(`    + ${l}`);
}
if (report.errors.length) {
  console.log(`  ERRORS:          ${report.errors.length}`);
  for (const e of report.errors) console.log(`    ! ${e}`);
  process.exit(1);
}
