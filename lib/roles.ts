/**
 * Who is who: the roles, the first page of each, the pages each may open
 * and the tabs each sees. Pure (no Appwrite, no React), so every rule has a
 * unit test and the server and the pages decide from the same lines.
 *
 * A role is stored on the sign-in account as a label that only the server
 * can set (lib/server/session.ts). Nothing here trusts what a browser sends.
 *
 * Phase 1 of the upgrade (docs/dfrmms-upgrade.md) adds the warden: the
 * person who runs ONE dormitory on site. Until Phase 5 a warden can sign in
 * and see their own first page, and nothing else.
 */
import type { MessageKey } from "./messages/en";
import { SETTINGS } from "./settings";
import { CHANGE_PASSWORD_PAGE } from "./students";

export const ROLES = ["student", "technician", "admin", "warden", "cleaner"] as const;
export type Role = (typeof ROLES)[number];

export const isRole = (value: unknown): value is Role => typeof value === "string" && (ROLES as readonly string[]).includes(value);

/* ------------------------------------------------------------------ */
/* Pages                                                               */
/* ------------------------------------------------------------------ */

/** The first page of each role. Everything under it belongs to that role alone. */
const HOME: Record<Role, string> = { student: "/student", technician: "/technician", admin: "/admin", warden: "/warden", cleaner: "/cleaner" };

export const homeOf = (role: Role): string => HOME[role];

/**
 * Pages anybody may open without signing in. The user manual and the
 * privacy notice (2026-12-05) show text only: they read no account and
 * call no address under /api. "Emergency help" and the poster (Group E of
 * the order of 2026-12-07) also show the duty numbers of the dormitories,
 * which the server part of the page reads; they too read no account and
 * call no address under /api. "Apply for a room" (2026-12-09) is the one
 * public page that sends something: its form and its code go to the two
 * addresses under /api/applications that need no session
 * (lib/server/applications.ts).
 */
export const PUBLIC_PAGES: readonly string[] = ["/", "/login", "/forgot-password", "/reset-password", "/manual", "/privacy", "/emergency", "/poster", "/apply", "/new-here", "/how-it-works"];

/** Pages every signed-in person may open, whatever their role. "/profile" (2026-12-05) shows the caller their own account. */
export const SHARED_PAGES: readonly string[] = ["/notifications", "/help", "/change-password", "/profile"];

/** "My profile" of everybody but the student: the account as the system holds it (FR-UX-38). */
export const PROFILE_PAGE = "/profile";
/** The student's own, fuller profile: the room, and what the student may change (Phase 3). */
export const STUDENT_PROFILE_PAGE = "/student/profile";
/** Where "My profile" is for a role. */
export const profilePageOf = (role: Role): string => (role === "student" ? STUDENT_PROFILE_PAGE : PROFILE_PAGE);

export type PageOwner = "public" | "shared" | Role;

/** The path without a query, a fragment or a slash at the end. */
const plainPath = (path: string): string => {
  const cut = path.split(/[?#]/)[0] ?? "";
  return cut.length > 1 ? cut.replace(/\/+$/, "") : cut;
};

/** Whom a page belongs to, or null for a path that is not a page of this application. */
export function ownerOf(path: string): PageOwner | null {
  const plain = plainPath(path);
  if (!plain.startsWith("/") || plain.includes("//") || plain.includes("..")) return null;
  if (PUBLIC_PAGES.includes(plain)) return "public";
  if (SHARED_PAGES.includes(plain)) return "shared";
  return ROLES.find((role) => plain === HOME[role] || plain.startsWith(`${HOME[role]}/`)) ?? null;
}

/** May this visitor open this page? `role` is null for somebody who is not signed in. A path nobody owns is refused. */
export function mayOpen(role: Role | null, path: string): boolean {
  const owner = ownerOf(path);
  if (owner === null) return false;
  if (owner === "public") return true;
  if (!role) return false;
  return owner === "shared" || owner === role;
}

/** Where a visitor who may not open a page is sent: to the sign-in box, or to their own first page. */
export const sendAwayTo = (role: Role | null): string => (role ? homeOf(role) : "/");

/**
 * Where the first screen sends somebody who is signed in: to the page for a
 * new password while they still have a starting one, otherwise to the first
 * page of their role. Nowhere (null) for nobody, and for a role this
 * application does not know.
 */
export const firstPageFor = (user: { role: unknown; mustChangePassword?: boolean } | null | undefined): string | null => {
  if (!user || !isRole(user.role)) return null;
  return user.mustChangePassword ? CHANGE_PASSWORD_PAGE : homeOf(user.role);
};

/* ------------------------------------------------------------------ */
/* Tabs                                                                */
/* ------------------------------------------------------------------ */

export type Tab = { href: string; label: MessageKey };
/** Tabs that belong together. A group without a name is shown without a heading. */
export type TabGroup = { name?: MessageKey; tabs: Tab[] };

const NOTIFICATIONS: TabGroup = { tabs: [{ href: "/notifications", label: "nav.notifications" }] };
/** "My profile" for the staff roles that have tabs of their own (FR-UX-38). The administrator finds it in the "More" menu. */
const MY_PROFILE: TabGroup = { tabs: [{ href: "/profile", label: "nav.myProfile" }] };

/**
 * The tabs of the student, the technician and the warden, in groups. For
 * these roles a tab is listed only when its section is built: a later phase
 * adds its own tab here. The administrator's tabs are below. The list
 * decides what is shown and nothing more; every page and every action
 * checks the role again on the server.
 */
const TABS: Record<Exclude<Role, "admin">, TabGroup[]> = {
  student: [
    { name: "nav.group.maintenance", tabs: [{ href: "/student", label: "nav.faultReports" }] },
    // Events for students (Group G, item 28) stand with the other things of the community.
    { name: "nav.group.community", tabs: [{ href: "/student/neighbour", label: "nav.neighbourNotices" }, { href: "/student/free", label: "nav.freeStuff" }, { href: "/student/events", label: "nav.dormEvents" }, { href: "/student/cleaning", label: "nav.cleaning" }] },
    NOTIFICATIONS,
    // The student's own rent charges (fast mode, section 8) and the form to the office (2026-12-06), beside the profile.
    // Guests (Group D of the order of 2026-12-07, item 11) stand beside the payments and the form to the office.
    { tabs: [{ href: "/student/payments", label: "nav.payments" }, { href: "/student/requests", label: "nav.requests" }, { href: "/student/guests", label: "nav.guests" }, { href: "/student/documents", label: "nav.documents" }, { href: "/student/profile", label: "nav.myProfile" }] },
  ],
  technician: [
    { name: "nav.group.maintenance", tabs: [{ href: "/technician", label: "nav.workQueue" }] },
    NOTIFICATIONS,
    MY_PROFILE,
  ],
  warden: [
    { name: "nav.group.dormitory", tabs: [{ href: "/warden", label: "nav.myDormitory" }, { href: "/warden/reports", label: "nav.faultReports" }] },
    // The warden's work of Group D (order of 2026-12-07): guests, keys and incidents of the warden's own dormitory.
    // Events for the students of the dormitory (Group G, item 28) follow them.
    { tabs: [{ href: "/warden/guests", label: "nav.guests" }, { href: "/warden/keys", label: "nav.keys" }, { href: "/warden/incidents", label: "nav.incidents" }, { href: "/warden/events", label: "nav.dormEvents" }] },
    NOTIFICATIONS,
    MY_PROFILE,
  ],
  // The cleaner (fast mode, section 7): today's rounds, and the notifications.
  cleaner: [
    { tabs: [{ href: "/cleaner", label: "nav.myRounds" }] },
    NOTIFICATIONS,
    MY_PROFILE,
  ],
};

/* ------------------------------------------------------------------ */
/* The administrator's part, after the owner's prototype (D64)         */
/* ------------------------------------------------------------------ */

/** No section is planned at the moment: the eight sections of the owner's order of 2026-12-01 are built. The list stays for the next one. */
export type PlannedSlug = string;

/**
 * A section of the administrator's part that is planned and not built. Its
 * tab opens a page that says so, says what will be there and names the
 * phase of the upgrade document that builds it. `parked` is true when the
 * owner has set that phase aside for now. When a phase is built, its line
 * is removed here and the page gets its real content.
 */
export type PlannedSection = { slug: PlannedSlug; href: string; label: MessageKey; what: MessageKey; phase: number; parked: boolean };

export const PLANNED_SECTIONS: readonly PlannedSection[] = [];

export const plannedSection = (slug: PlannedSlug): PlannedSection => PLANNED_SECTIONS.find((section) => section.slug === slug)!;

/**
 * The administrator's tabs, in the order and with the names of the owner's
 * prototype. Unlike the other roles, the administrator also sees the tabs
 * of sections that are not built yet (decision D64, which replaces "a tab
 * only when its phase is built" for this role alone).
 */
const ADMIN_TABS: readonly Tab[] = [
  { href: "/admin", label: "nav.reportsQueue" },
  { href: "/admin/students", label: "nav.students" },
  // Built in fast mode, section 4 (docs/staff.md). Until then it was a planned section.
  { href: "/admin/staff", label: "nav.staff" },
  { href: "/admin/accommodation", label: "nav.roomsAndResidents" },
  // Built in fast mode, section 7 (docs/cleaning.md).
  { href: "/admin/cleaning", label: "nav.cleaning" },
  // Built in fast mode, section 5 (docs/office-notices.md).
  { href: "/admin/notices", label: "nav.notices" },
  // Built in fast mode, section 8 (docs/payments.md).
  { href: "/admin/payments", label: "nav.payments" },
  // Built in fast mode, section 6 (docs/statistics.md).
  { href: "/admin/statistics", label: "nav.statistics" },
];

/**
 * Pages that exist and that the prototype's row does not show. The
 * administrator finds them in one "More" menu at the end of the row.
 */
const ADMIN_MORE: readonly Tab[] = [
  { href: "/admin/users", label: "nav.users" },
  { href: "/admin/neighbour", label: "nav.neighbourNotices" },
  { href: "/admin/free", label: "nav.freeStuff" },
  { href: "/admin/events", label: "nav.securityEvents" },
  // What students wrote to the office, and the answers (2026-12-06, docs/requests.md).
  { href: "/admin/requests", label: "nav.requests" },
  // What people without an account sent with the public form "Apply for a room" (2026-12-09, docs/applications.md).
  { href: "/admin/applications", label: "nav.applications" },
  // Events for students in every dormitory (Group G, item 28, docs/dorm-events.md). "/admin/events" is the security log.
  { href: "/admin/student-events", label: "nav.dormEvents" },
  // The texts of each dormitory with versions, and the residence confirmations (Group G, items 29 and 34, docs/dorm-documents.md).
  { href: "/admin/texts", label: "nav.dormTexts" },
  { href: "/admin/confirmations", label: "nav.confirmations" },
  // The administrator's own account (FR-UX-38, 2026-12-05).
  { href: "/profile", label: "nav.myProfile" },
];

/**
 * The tabs a role sees. With `showPlanned` false the administrator's tabs
 * of sections that are not built are left out (one setting,
 * `showPlannedSections` in lib/settings.ts).
 */
export function tabsFor(role: Role, showPlanned: boolean = SETTINGS.showPlannedSections): TabGroup[] {
  if (role !== "admin") return TABS[role];
  const notBuilt = new Set(PLANNED_SECTIONS.map((section) => section.href));
  return [{ tabs: ADMIN_TABS.filter((tab) => showPlanned || !notBuilt.has(tab.href)) }];
}

/** The links of the "More" menu. Only the administrator has one. */
export const moreFor = (role: Role): Tab[] => (role === "admin" ? [...ADMIN_MORE] : []);

/** The administrator opens the notifications with a bell in the header; the other roles have a tab for them. */
export const hasBell = (role: Role): boolean => role === "admin";

/* ------------------------------------------------------------------ */
/* The warden's dormitory                                              */
/* ------------------------------------------------------------------ */

export const WARDEN_NEEDS_DORMITORY = "Choose the dormitory this warden runs.";
export const ONLY_WARDEN_HAS_DORMITORY = "Only a warden is given a dormitory to run.";

/**
 * A warden runs exactly one dormitory; no other role is given one here.
 * Returns the problem in words, or null. Whether the dormitory exists is
 * checked by the server against its own list.
 */
export function wardenDormitoryProblem(role: Role, dormitoryId: string | null | undefined): string | null {
  if (role === "warden") return dormitoryId ? null : WARDEN_NEEDS_DORMITORY;
  return dormitoryId ? ONLY_WARDEN_HAS_DORMITORY : null;
}
