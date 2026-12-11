/**
 * THE SETTINGS FILE. Every value the dormitory may want to change is here,
 * in one place, with a line that says what it does. Pure: no secrets, no
 * Appwrite, no React. (Secrets and addresses of services are not settings
 * of this kind; they stay in `.env.local`, see `.env.example`.)
 *
 * How to change a value: change it here, run `npm test`, and deploy. The
 * rules, the pages and the server all read from this file.
 *
 * Three kinds of value:
 *   1. DECIDED: chosen by the owner, with the decision number of
 *      docs/build-plan.md.
 *   2. NOT CONFIRMED: chosen by the developer, not confirmed by a dormitory.
 *      Each is named in `UNCONFIRMED_SETTINGS` below (checked by a test)
 *      and in the table of docs/limitations.md.
 *   3. PARKED: belongs to a phase that is not being built. No value is
 *      invented for it; see the note at the end of this file.
 *
 * Not here on purpose: the names of the dormitories. They are rows the
 * administrator manages on the page "Rooms and residents".
 */

export const SETTINGS = {
  /* ---------------- Fault reports ---------------- */

  /**
   * The kinds of fault a resident can choose. The database only accepts the
   * values in this list, so adding one also needs a step in
   * scripts/appwrite-setup.mjs (shown by `npm run appwrite:check`).
   */
  faultCategories: ["electrical", "plumbing", "hvac", "structural", "internet", "furniture", "cleaning", "pests", "other"],

  /** The shared areas a fault or a neighbour notice can be in. The same note about the database applies. */
  sharedAreas: ["corridor", "kitchen", "bathroom", "laundry", "common-room", "stairwell", "outdoor", "other"],

  /** Hours within which a fault of each priority should be repaired. A report older than this and not repaired is "overdue". */
  targetHours: { critical: 4, high: 24, medium: 72, low: 168 },

  /**
   * NOT CONFIRMED. Hours within which the dormitory office first reacts to a report
   * of each urgency. Shown to residents on the report form. Chosen by the developer.
   */
  responseHours: { emergency: 1, urgent: 8, normal: 48 },

  /** The number a resident is told to call in an emergency. Only 112 is given; no other number is invented. */
  emergencyNumber: "112",
  /** How often one administrator can set the duty numbers of the dormitories in any 60 minutes (Group E). */
  dutyPhoneChangesPerHour: 30,
  /** For how many seconds the public page "Emergency help" uses the duty numbers it read last. */
  dutyNumbersCacheSeconds: 60,

  /** Days a resident has to answer "Is it fixed?". After that the report counts as closed (decision of module B2). */
  autoCloseDays: 7,

  /** How often a resident may send one report back as "not fixed" before the office decides (module B2). */
  notFixedLimit: 3,

  /** A report counts as "new" on the administrator's main page for this many hours (D47). */
  newReportHours: 24,

  /** A room has a "repeat fault" when the same kind of fault is reported there more than once within this many days (upgrade document, Phase 2). */
  repeatFaultDays: 60,

  /* ---------------- Limits against misuse (D39) ---------------- */

  /** Fault reports one resident can submit in any 24 hours. */
  reportsPerDay: 10,
  /** An emergency is still accepted beyond that, up to this many reports in all. */
  emergencyReportsPerDay: 20,
  /** Photo uploads one resident can make in any 24 hours, per kind of photo. */
  photoUploadsPerDay: 20,

  /* ---------------- Messages and the visit time (Phase 4, D69) ---------------- */

  /** The longest message about a report, in characters. The database column holds 1000, so a larger value also needs a step in scripts/appwrite-setup.mjs. */
  messageMaxLength: 1000,
  /** Messages one student can send in any 60 minutes, over all their reports. */
  messagesPerHour: 10,
  /** Messages one administrator can send in any 60 minutes. */
  staffMessagesPerHour: 60,
  /** A visit can be planned at most this many days ahead. */
  visitPlanMaxDays: 60,
  /** How often one student can press "Me too" in any 60 minutes (Phase 4, Step C, D70). */
  meTooPerHour: 20,

  /* ---------------- Proof of a repair visit (D35, D37) ---------------- */

  /** Minutes a visit code is valid. */
  visitCodeMinutes: 10,
  /** Wrong guesses after which a visit code is void. */
  visitCodeWrongGuesses: 5,
  /** New visit codes per report in any 60 minutes. */
  visitCodesPerHour: 3,
  /** How often "nobody was there" can be recorded for one report in any 24 hours. */
  noAccessPerDay: 3,

  /* ---------------- The technician's job (Phase 5, Step B, D75) ---------------- */

  /** How often "Need parts" can be recorded for one report in any 24 hours. */
  partsRequestsPerDay: 3,
  /** How often a student can change "The technician may enter without me" on one report in any 24 hours. Each change tells the technician. */
  entryChoicesPerDay: 6,
  /** How often one technician can look at students' telephone numbers ("Call student") in any 60 minutes. Every look is logged. */
  phoneLooksPerHour: 10,

  /* ---------------- The reports queue (Phase 5, Step C, D77) ---------------- */

  /** "Average time to fix" on the reports queue looks at the repairs of this many days (the owner's order, docs/fast-mode.md). */
  averageFixDays: 30,
  /** The most reports one export of the queue holds. */
  exportMaxRows: 2000,
  /** How often one administrator can export the queue in any 60 minutes. Every export is logged. */
  exportsPerHour: 20,
  /**
   * The sign between two columns of an exported file. Excel with Lithuanian
   * regional settings expects ";"; Excel with English ones expects ",".
   */
  exportSeparator: ";",

  /* ---------------- Staff (fast mode, section 4, D80) ---------------- */

  /** How often one administrator can mark staff as on leave or available in any 60 minutes. Each change tells the person and is logged. */
  staffLeaveChangesPerHour: 30,
  /** How often one administrator can edit, close or open a staff account, or give all work of a person to somebody else, in any 60 minutes (Group E). */
  staffAccountChangesPerHour: 30,

  /* ---------------- Notices of the office (fast mode, section 5, D81) ---------------- */

  /** A notice of the dormitory office can start or end at most this many days from today. */
  officeNoticeMaxDays: 90,
  /** How many notices one administrator can publish in any 60 minutes. */
  officeNoticesPerHour: 20,
  /** How often one administrator can change notices (edit one, publish a draft, send one as a notification) in any 60 minutes (Group E). */
  officeNoticeChangesPerHour: 30,

  /* ---------------- Statistics (fast mode, section 6, D83) ---------------- */

  /** How many repeat faults the Statistics page lists: the places with the most reports. The number of days is `repeatFaultDays` above, the same as on the Rooms page. */
  repeatFaultsShown: 10,
  /** The longest period the administrator can type on the Statistics page, in days (Group E). */
  statisticsRangeMaxDays: 366,
  /** How many reports the list behind a number of the Statistics page shows: the newest ones (Group E). */
  statisticsReportsShown: 200,

  /* ---------------- Cleaning (fast mode, section 7, D84) ---------------- */

  /** A cleaning round is "late" when it is not marked this many minutes after its planned time (the owner's prototype says one hour). */
  cleaningLateMinutes: 60,
  /** How often one administrator can add, change or remove cleaning areas in any 60 minutes. Each change is logged. */
  cleaningAreaChangesPerHour: 60,
  /** How many rounds one cleaner can mark in any 60 minutes. Far above a working day; it stops a runaway script. */
  cleaningMarksPerHour: 60,

  /* ---------------- Payments (fast mode, section 8, D85) ---------------- */

  /**
   * NOT CONFIRMED. The monthly rent of each room type in whole cents, by the ID of
   * the room type. The amounts were chosen by the developer; they are not
   * the prices of a dormitory. A room type that is not listed has no
   * rent, and no charge is created for its students.
   */
  rentCentsByRoomType: { "rt-single": 22000, "rt-double": 14000, "rt-triple": 11000 },
  /** NOT CONFIRMED. The day of the month on which rent is due. From the first to the twenty-eighth, so that every month has it. */
  rentDueDay: 10,
  /** How many months the Payments page offers: the present month and the ones before it. */
  rentMonthsShown: 12,
  /** How often one administrator can create the charges of a month in any 60 minutes. Creating them twice makes no second charge. */
  rentChargeRunsPerHour: 10,
  /** How many charges one administrator can mark as paid or as not paid in any 60 minutes. */
  rentMarksPerHour: 200,

  /* ---------------- Keys (Group D of the owner's order, D100) ---------------- */

  /**
   * NOT CONFIRMED. What a student pays for a replaced key, in whole cents. Chosen
   * by the developer; it is not the price of a dormitory.
   */
  keyReplacementFeeCents: 1000,
  /** How many keys one warden can hand over, take back or replace in any 60 minutes. Each change is logged. */
  keyChangesPerHour: 120,

  /* ---------------- How long data is kept (Group F of the owner's order, item 25) ---------------- */

  /**
   * NOT CONFIRMED. After how many months data is removed, or a student who
   * left is anonymised. Proposed by the developer and chosen by the owner of
   * the system on 9 December 2026 ("Use your proposal", D118); no dormitory has
   * confirmed a period. The rules that use these numbers are in lib/retention.ts.
   * Nothing is removed while the setting RETENTION_MODE is not "on"
   * (.env.example): until then the daily job only counts.
   */
  retentionMonths: {
    // Lines of the security event log, from the moment a line was written.
    securityEvents: 12,
    // Notifications, from the moment one was sent.
    notifications: 6,
    // An application for a room, from its decision.
    applicationsDecided: 6,
    // An application for a room that was never decided, from the day it was sent.
    applicationsUndecided: 12,
    // A visit registered by a student, from the day of the visit.
    registeredVisits: 12,
    // A student who left is anonymised this long after the last day of the last stay.
    formerStudents: 12,
    // Chosen by the owner of the system on 11 December 2026 ("Photos 12, reports 36 months"; D132). No dormitory has confirmed them.
    // The photos of a fault report, from the moment the report was closed.
    reportPhotos: 12,
    // A closed fault report with its history, messages and followers, from the moment it was closed.
    closedReports: 36,
  },

  /* ---------------- Students and profiles (Phase 3, D63) ---------------- */

  /** Students all administrators together can add in any 60 minutes. Far above normal use; it stops a runaway script or a stolen session. */
  studentsAddedPerHour: 300,
  /** Accounts one administrator can create on the page "Users" in any 60 minutes. Students added on the page "Students" are counted by the limit above, not by this one. */
  accountsPerHour: 30,
  /** Staff notes one administrator can add in any 60 minutes. */
  staffNotesPerHour: 120,
  /** How often one administrator can look at students' telephone and emergency contact in any 60 minutes. Every look is logged; this stops reading them all in one go. */
  contactLooksPerHour: 30,

  /* ---------------- The administrator's tabs (D64) ---------------- */

  /**
   * Whether the administrator sees a tab for a section that is planned and
   * not built (Staff, Cleaning, Notices, Payments, Statistics). Such a tab
   * opens a page that says "Not built yet". Set this to false to hide those
   * tabs, for example for a demonstration.
   */
  showPlannedSections: true,
} as const;

export type SettingName = keyof typeof SETTINGS;

/**
 * The settings no dormitory has confirmed: the developer chose each value
 * (docs/limitations.md). A dormitory that confirms one removes its line here.
 */
export const UNCONFIRMED_SETTINGS: { name: SettingName; needs: string }[] = [
  { name: "responseHours", needs: "How fast the dormitory office promises to react to a report of each urgency." },
  { name: "rentCentsByRoomType", needs: "The real monthly rent of each room type. The amounts in the file were chosen by the developer." },
  { name: "rentDueDay", needs: "The day of the month on which rent is due." },
  { name: "keyReplacementFeeCents", needs: "What the dormitory charges for a replaced key." },
  { name: "retentionMonths", needs: "How long the dormitory keeps log lines, notifications, applications for a room and registered visits, and how long after the last stay a student who left is anonymised." },
];

/*
 * PARKED, no value yet (Part 7 of docs/dfrmms-upgrade.md, phases 9 and 10):
 * the deposit for each room type, the bank details shown to students,
 * guest visiting hours, the most overnight stays in a month, the warden's
 * desk hours and telephone. They are added here, as NOT CONFIRMED values, when
 * their phase is built. (The rent of a room type and the day it is due
 * were added, as NOT CONFIRMED values, with fast mode, section 8.)
 */
