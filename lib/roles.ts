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

export const ROLES = ["student", "technician", "admin", "warden"] as const;
export type Role = (typeof ROLES)[number];

export const isRole = (value: unknown): value is Role => typeof value === "string" && (ROLES as readonly string[]).includes(value);

/* ------------------------------------------------------------------ */
/* Pages                                                               */
/* ------------------------------------------------------------------ */

/** The first page of each role. Everything under it belongs to that role alone. */
const HOME: Record<Role, string> = { student: "/student", technician: "/technician", admin: "/admin", warden: "/warden" };

export const homeOf = (role: Role): string => HOME[role];

/** Pages anybody may open without signing in. */
export const PUBLIC_PAGES: readonly string[] = ["/", "/login", "/forgot-password", "/reset-password"];

/** Pages every signed-in person may open, whatever their role. */
export const SHARED_PAGES: readonly string[] = ["/notifications", "/help", "/change-password"];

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

/* ------------------------------------------------------------------ */
/* Tabs                                                                */
/* ------------------------------------------------------------------ */

export type Tab = { href: string; label: MessageKey };
/** Tabs that belong together. A group without a name is shown without a heading. */
export type TabGroup = { name?: MessageKey; tabs: Tab[] };

const NOTIFICATIONS: TabGroup = { tabs: [{ href: "/notifications", label: "nav.notifications" }] };

/**
 * The tabs of each role, in groups. A tab is listed only when its page
 * exists: a later phase adds its own tab here. The list decides what is
 * shown and nothing more; every page and every action checks the role again
 * on the server.
 */
const TABS: Record<Role, TabGroup[]> = {
  student: [
    { name: "nav.group.maintenance", tabs: [{ href: "/student", label: "nav.faultReports" }] },
    { name: "nav.group.community", tabs: [{ href: "/student/neighbour", label: "nav.neighbourNotices" }, { href: "/student/free", label: "nav.freeStuff" }] },
    NOTIFICATIONS,
    { tabs: [{ href: "/student/profile", label: "nav.myProfile" }] },
  ],
  technician: [
    { name: "nav.group.maintenance", tabs: [{ href: "/technician", label: "nav.workQueue" }] },
    NOTIFICATIONS,
  ],
  admin: [
    { name: "nav.group.maintenance", tabs: [{ href: "/admin", label: "nav.faultReports" }] },
    // The order of the owner's prototype: reports, then students (Phase 3), then rooms. Pages the prototype does not show come after.
    { name: "nav.group.residents", tabs: [{ href: "/admin/students", label: "nav.students" }, { href: "/admin/accommodation", label: "nav.roomsAndResidents" }, { href: "/admin/users", label: "nav.users" }] },
    { name: "nav.group.community", tabs: [{ href: "/admin/neighbour", label: "nav.neighbourNotices" }, { href: "/admin/free", label: "nav.freeStuff" }] },
    { name: "nav.group.system", tabs: [{ href: "/admin/events", label: "nav.securityEvents" }] },
    NOTIFICATIONS,
  ],
  warden: [
    { name: "nav.group.dormitory", tabs: [{ href: "/warden", label: "nav.myDormitory" }] },
    NOTIFICATIONS,
  ],
};

export const tabsFor = (role: Role): TabGroup[] => TABS[role];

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
