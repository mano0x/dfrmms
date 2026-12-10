import { existsSync, readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { canAssign, canCreateReport, canEditReport, canOverridePriority, canSetStatus, canViewReport, canWriteNote, type Actor } from "../../lib/access";
import { STATUS_VALUES, allowedNextStatuses, newUserSchema } from "../../lib/maintenance";
import { en, message } from "../../lib/messages/en";
import { lt } from "../../lib/messages/lt";
import { helpFor, roleWord, statusWord } from "../../lib/plain-words";
import {
  ONLY_WARDEN_HAS_DORMITORY, PUBLIC_PAGES, ROLES, SHARED_PAGES, WARDEN_NEEDS_DORMITORY,
  PLANNED_SECTIONS, hasBell, homeOf, isRole, mayOpen, moreFor, ownerOf, plannedSection, sendAwayTo, tabsFor, wardenDormitoryProblem, type Role,
} from "../../lib/roles";
import { SETTINGS } from "../../lib/settings";

/** Every page of the application, as the path a browser asks for. */
function pagePaths(): string[] {
  const found: string[] = [];
  const walk = (dir: string) => {
    for (const name of readdirSync(dir)) {
      const path = join(dir, name);
      if (statSync(path).isDirectory()) {
        if (name !== "api") walk(path);
      } else if (name === "page.tsx") {
        found.push(`/${dir.replace(/\\/g, "/").replace(/^app\/?/, "")}`.replace(/\/$/, "") || "/");
      }
    }
  };
  walk("app");
  return found.sort();
}
const fileOf = (path: string) => (path === "/" ? "app/page.tsx" : `app${path}/page.tsx`);

describe("the roles", () => {
  it("FR-RO-01: there are five roles; the warden and the cleaner are among them", () => {
    // Changed on purpose in fast mode, section 7 (D84): there were four. The cleaner marks the cleaning rounds.
    expect([...ROLES]).toEqual(["student", "technician", "admin", "warden", "cleaner"]);
    expect(isRole("warden")).toBe(true);
    expect(isRole("cleaner")).toBe(true);
  });
  it("FR-RO-01: anything else is not a role", () => {
    for (const value of ["janitor", "owner", "Admin", "Cleaner", "", null, undefined, 1, {}, ["admin"]]) expect(isRole(value), String(value)).toBe(false);
  });
  it("FR-RO-01: an administrator can give the warden role or the cleaner role to a new user, and no role that does not exist", () => {
    const user = { name: "Vardenis Pavardenis", email: "v@example.com", password: "a-long-password" };
    expect(newUserSchema.safeParse({ ...user, role: "warden" }).success).toBe(true);
    // Changed on purpose in fast mode, section 7: "cleaner" was refused while the role did not exist.
    expect(newUserSchema.safeParse({ ...user, role: "cleaner" }).success).toBe(true);
    expect(newUserSchema.safeParse({ ...user, role: "janitor" }).success).toBe(false);
  });
  it("FR-RO-01: every role has a word in both languages, for residents and for staff", () => {
    for (const role of ROLES) {
      for (const messages of [en, lt]) {
        expect(roleWord(role, "student", messages).length).toBeGreaterThan(3);
        expect(roleWord(role, "admin", messages).length).toBeGreaterThan(3);
        expect(messages[`role.badge.${role}`].length).toBeGreaterThan(3);
      }
    }
  });
});

describe("the first page of each role", () => {
  it("FR-RO-03: each role lands on its own first page", () => {
    expect(ROLES.map(homeOf)).toEqual(["/student", "/technician", "/admin", "/warden", "/cleaner"]);
  });
  it("FR-RO-03: the first page of a role is a page that exists and that the role may open", () => {
    for (const role of ROLES) {
      expect(existsSync(fileOf(homeOf(role))), role).toBe(true);
      expect(mayOpen(role, homeOf(role)), role).toBe(true);
    }
  });
});

describe("who may open which page", () => {
  it("FR-RO-04: a page under a role's first page belongs to that role alone", () => {
    for (const owner of ROLES) {
      for (const page of [homeOf(owner), `${homeOf(owner)}/anything`, `${homeOf(owner)}/a/b`]) {
        expect(ownerOf(page)).toBe(owner);
        for (const visitor of ROLES) expect(mayOpen(visitor, page), `${visitor} ${page}`).toBe(visitor === owner);
      }
    }
  });
  it("FR-RO-04: a student page refuses everybody who is not a student", () => {
    for (const visitor of ["technician", "admin", "warden"] as const) {
      for (const page of ["/student", "/student/neighbour", "/student/free"]) expect(mayOpen(visitor, page)).toBe(false);
    }
  });
  it("FR-RO-04: somebody who is not signed in opens only the public pages", () => {
    for (const page of PUBLIC_PAGES) expect(mayOpen(null, page), page).toBe(true);
    for (const page of [...SHARED_PAGES, ...ROLES.map(homeOf), "/admin/users"]) expect(mayOpen(null, page), page).toBe(false);
  });
  it("FR-RO-04: every signed-in role opens the shared pages and the public ones", () => {
    for (const role of ROLES) for (const page of [...SHARED_PAGES, ...PUBLIC_PAGES]) expect(mayOpen(role, page), `${role} ${page}`).toBe(true);
  });
  it("FR-RO-04: a query, a fragment or a slash at the end does not change the answer", () => {
    expect(mayOpen("student", "/admin?as=admin")).toBe(false);
    expect(mayOpen("student", "/admin/#top")).toBe(false);
    expect(mayOpen("admin", "/admin/users/?q=1")).toBe(true);
    expect(mayOpen("warden", "/warden/")).toBe(true);
  });
  it("FR-RO-04: a look-alike or a crooked path belongs to nobody and is refused for everybody", () => {
    for (const path of ["/administrator", "/adminx", "/students", "/wardens", "/unknown", "admin", "", "//admin", "/student/../admin", "/admin/..", "https://example.com/admin"]) {
      expect(ownerOf(path), path).toBeNull();
      for (const role of [...ROLES, null]) expect(mayOpen(role, path), `${role} ${path}`).toBe(false);
    }
  });
  it("FR-RO-04: a refused visitor is sent to their own first page, or to the sign-in box", () => {
    expect(sendAwayTo(null)).toBe("/");
    for (const role of ROLES) expect(sendAwayTo(role)).toBe(homeOf(role));
  });
  it("FR-RO-04: every page of the application has an owner in these rules", () => {
    const pages = pagePaths();
    expect(pages.length).toBeGreaterThanOrEqual(17);
    for (const page of pages) expect(ownerOf(page), page).not.toBeNull();
  });
  it("FR-RO-04: every page that is not public checks the visitor on the server, with its own path", () => {
    for (const page of pagePaths()) {
      if (ownerOf(page) === "public") continue;
      const text = readFileSync(fileOf(page), "utf8");
      expect(text, page).toContain(`await requirePage("${page}")`);
      expect(text.startsWith("\"use client\""), page).toBe(false);
    }
  });
});

describe("the tabs", () => {
  const tabsOf = (role: Role) => tabsFor(role).flatMap((group) => group.tabs);

  it("FR-RO-05: every tab of a role leads to a page that role may open", () => {
    for (const role of ROLES) for (const tab of tabsOf(role)) expect(mayOpen(role, tab.href), `${role} ${tab.href}`).toBe(true);
  });
  it("FR-RO-05: a tab exists only for a page that exists", () => {
    for (const role of ROLES) for (const tab of tabsOf(role)) expect(existsSync(fileOf(tab.href)), tab.href).toBe(true);
  });
  it("FR-RO-05: no role has the same tab twice, and the first tab is the role's first page", () => {
    for (const role of ROLES) {
      const hrefs = tabsOf(role).map((tab) => tab.href);
      expect(new Set(hrefs).size).toBe(hrefs.length);
      expect(hrefs[0]).toBe(homeOf(role));
    }
  });
  it("FR-RO-05: every tab and every group has a name in both languages", () => {
    for (const role of ROLES) {
      for (const group of tabsFor(role)) {
        for (const key of [group.name, ...group.tabs.map((tab) => tab.label)]) {
          if (!key) continue;
          expect(en[key].length, key).toBeGreaterThan(2);
          expect(lt[key].length, key).toBeGreaterThan(2);
        }
      }
    }
  });
  it("FR-RO-05: the warden has the dormitory, its fault reports and the notifications, and no tab of another role", () => {
    // Changed on purpose in Phase 5, Step A: the warden's fault reports are built, so their tab is listed.
    // Changed on purpose on 2026-12-05 (FR-UX-38): every role has "My profile", a page that shows each person their own account.
    // Changed on purpose on 2026-12-08 (Group D of the order of 2026-12-07, FR-WAR-09 to FR-WAR-17): the warden has guests, keys and incidents.
    // Changed on purpose on 2026-12-10 (Group G of the order of 2026-12-07, item 28, FR-EV-01): the warden has the events of the dormitory.
    expect(tabsOf("warden").map((tab) => tab.href)).toEqual(["/warden", "/warden/reports", "/warden/guests", "/warden/keys", "/warden/incidents", "/warden/events", "/notifications", "/profile"]);
  });
  it("FR-RO-05: the tabs of the three older roles are what they were", () => {
    // Changed on purpose in Phase 3: the student has "My profile", the administrator has "Students".
    // Changed on purpose in fast mode, section 8: the student has a page for their own rent charges.
    // Changed on purpose on 2026-12-06 (FR-REQ-01): the student has the form to the office, "Requests".
    // Changed on purpose on 2026-12-08 (FR-WAR-09): the student registers guests on a page of their own, "Guests".
    // Changed on purpose on 2026-12-10 (Group G, item 28, FR-EV-01): the student has "Events" with the other things of the community.
    // Changed on purpose on 2026-12-10 (Group G, items 29 and 34, FR-R-02): the student has "Rules and documents".
    expect(tabsOf("student").map((tab) => tab.href)).toEqual(["/student", "/student/neighbour", "/student/free", "/student/events", "/student/cleaning", "/notifications", "/student/payments", "/student/requests", "/student/guests", "/student/documents", "/student/profile"]);
    // Changed on purpose on 2026-12-05 (FR-UX-38): the technician has "My profile" too.
    expect(tabsOf("technician").map((tab) => tab.href)).toEqual(["/technician", "/notifications", "/profile"]);
    // Changed on purpose on 2026-11-29 (decision D64): the administrator's row is the prototype's row. Users, the two
    // community pages and the security events moved into the "More" menu, and the notifications into a bell.
    expect(tabsOf("admin").map((tab) => tab.href)).toEqual(["/admin", "/admin/students", "/admin/staff", "/admin/accommodation", "/admin/cleaning", "/admin/notices", "/admin/payments", "/admin/statistics"]);
  });
});

describe("the warden's dormitory", () => {
  it("FR-RO-02: a warden without a dormitory is refused", () => {
    for (const none of [null, undefined, ""]) expect(wardenDormitoryProblem("warden", none)).toBe(WARDEN_NEEDS_DORMITORY);
  });
  it("FR-RO-02: a warden with a dormitory is accepted", () => {
    expect(wardenDormitoryProblem("warden", "dorm-a")).toBeNull();
  });
  it("FR-RO-02: no other role is given a dormitory to run", () => {
    for (const role of ["student", "technician", "admin"] as const) {
      expect(wardenDormitoryProblem(role, "dorm-a")).toBe(ONLY_WARDEN_HAS_DORMITORY);
      expect(wardenDormitoryProblem(role, null)).toBeNull();
    }
  });
});

// Until Phase 5 this was "what a warden can do with fault reports: nothing". Since Phase 5, Step A a warden sees and checks
// the reports of the ONE dormitory they run (tests/unit/warden-reports.test.ts). What is below still holds for a warden
// whose dormitory is not known, and for everything a warden may never do.
describe("a warden whose dormitory is not known can do nothing with fault reports", () => {
  const warden: Actor = { id: "w1", name: "Warden", role: "warden" };
  const reports = STATUS_VALUES.flatMap((status) => [
    { studentId: "s1", status, assignedToId: null },
    { studentId: "s1", status, assignedToId: "t1" },
    // Also when a report should name the warden's own account in a field: the role decides, not the field.
    { studentId: "w1", status, assignedToId: "w1", assignedTo: "Warden" },
  ]);

  it("FR-RO-06: a warden cannot see, create or edit a report", () => {
    expect(canCreateReport(warden)).toBe(false);
    for (const report of reports) {
      expect(canViewReport(warden, report)).toBe(false);
      expect(canEditReport(warden, report)).toBe(false);
    }
  });
  it("FR-RO-06: a warden cannot change a status, assign, set a priority or write a note", () => {
    expect(canOverridePriority(warden)).toBe(false);
    for (const report of reports) {
      expect(canAssign(warden, report)).toBe(false);
      expect(canWriteNote(warden, report)).toBe(false);
      for (const to of STATUS_VALUES) expect(canSetStatus(warden, report, to)).toBe(false);
      expect(allowedNextStatuses("warden", report.status, !!report.assignedToId)).toEqual([]);
    }
  });
  it("FR-RO-06: the only server routes that let the warden in are the two for every signed-in person and, since Phase 5, the ones for the reports of their dormitory", () => {
    const routes: string[] = [];
    const walk = (dir: string) => {
      for (const name of readdirSync(dir)) {
        const path = join(dir, name);
        if (statSync(path).isDirectory()) walk(path);
        else if (name === "route.ts") routes.push(path.replace(/\\/g, "/"));
      }
    };
    walk("app/api");
    const open: string[] = [];
    let guarded = 0;
    for (const route of routes) {
      const text = readFileSync(route, "utf8");
      for (const match of text.matchAll(/requireCaller\(request, ([^)]*)\)/g)) {
        guarded++;
        const allowed = match[1].trim();
        // An allow-list is either written out, or it is one of the two names for "everybody", or (since 2026-12-09)
        // the name of the staff roles that can have a second step at sign-in, which the warden is one of.
        if (allowed.startsWith("[")) {
          if (allowed.includes("warden")) open.push(route);
        } else {
          expect(["ROLES", "EVERYONE", "SECOND_STEP_ROLES"], `${route}: ${allowed}`).toContain(allowed);
          open.push(route);
        }
      }
    }
    expect(guarded).toBeGreaterThan(30);
    // Changed on purpose in Phase 5, Step A: reading the reports of the warden's dormitory, their history, photo and
    // messages, and the warden's own check. Every other route still refuses a warden.
    // Changed on purpose on 2026-12-08 (Group D of the order of 2026-12-07, FR-WAR-17): the warden's own work has routes
    // of its own: the guests, keys and incidents of the warden's dormitory.
    // Changed on purpose on 2026-12-10 (Group G, item 28, FR-EV-02): the warden answers, makes and cancels the events of their
    // own dormitory. The server checks the dormitory of each event (runsDormitory in lib/dorm-events.ts).
    // Changed on purpose on 2026-12-09 (Group F of the order of 2026-12-07, item 26; FR-06): every member of staff, so
    // also the warden, reads and changes the second step of their OWN sign-in. The route works on the caller's account only.
    expect([...new Set(open)].sort()).toEqual([
      "app/api/auth/second-factor/route.ts",
      "app/api/dorm-events/[id]/route.ts",
      "app/api/dorm-events/route.ts",
      "app/api/guests/[id]/route.ts",
      "app/api/guests/route.ts",
      "app/api/incidents/route.ts",
      "app/api/keys/route.ts",
      "app/api/notifications/route.ts",
      "app/api/photos/[id]/route.ts",
      "app/api/reports/[id]/history/route.ts",
      "app/api/reports/[id]/messages/route.ts",
      "app/api/reports/[id]/review/route.ts",
      "app/api/reports/[id]/route.ts",
      "app/api/reports/route.ts",
      "app/api/security-events/mine/route.ts",
    ]);
    // In the two files that also change reports, the warden is let in for reading only: sending a report and changing
    // one (status, technician, urgency, note, visit, closing) stay closed to the role.
    for (const file of ["app/api/reports/route.ts", "app/api/reports/[id]/route.ts"]) {
      const text = readFileSync(file, "utf8");
      expect(text.match(/requireCaller\(request, \[[^\]]*"warden"[^\]]*\]\)/g), file).toHaveLength(1);
      expect(text.slice(text.indexOf("export async function GET"), text.indexOf("export async function P")), file).toContain("\"warden\"");
    }
  });
  it("FR-RO-06: a warden reads the short status words of staff, and has help of their own", () => {
    for (const messages of [en, lt]) {
      expect(statusWord("in-progress", "warden", messages)).toBe(statusWord("in-progress", "admin", messages));
      expect(helpFor("warden", messages)).toHaveLength(5);
      // Changed on purpose on 2026-12-05 (D87): the answers are no longer marked SAMPLE.
      for (const item of helpFor("warden", messages)) expect(item.answer).not.toMatch(/SAMPLE|[{}]/);
    }
  });
});

describe("the administrator's header and tabs, after the owner's prototype (D64)", () => {
  const tabsOf = (role: Role, showPlanned?: boolean) => tabsFor(role, showPlanned).flatMap((group) => group.tabs);
  const nav = readFileSync("components/SectionNav.tsx", "utf8");
  const bell = readFileSync("components/NotificationBell.tsx", "utf8");
  const notBuilt = readFileSync("components/NotBuiltScreen.tsx", "utf8");
  const ui = readFileSync("components/ui.tsx", "utf8");
  const shell = ui.slice(ui.indexOf("export function AppShell"), ui.indexOf("export function Brand"));

  it("FR-ADM-01: the administrator's tabs have the names and the order of the owner's prototype", () => {
    expect(tabsOf("admin").map((tab) => en[tab.label])).toEqual(["Reports queue", "Students", "Staff", "Rooms", "Cleaning", "Notices", "Payments", "Statistics"]);
    expect(tabsOf("admin").map((tab) => lt[tab.label])).toEqual(["Pranešimų eilė", "Studentai", "Darbuotojai", "Kambariai", "Valymas", "Skelbimai", "Mokėjimai", "Statistika"]);
  });
  it("FR-ADM-01: the student, the technician and the warden see their own tabs, no menu and no bell", () => {
    // Changed on purpose on 2026-12-05 (D87): the owner renamed "Free stuff" to "Donations".
    // Changed on purpose on 2026-12-06 (FR-REQ-01): "Requests" is new.
    expect(tabsOf("student").map((tab) => en[tab.label])).toEqual(["Fault reports", "Neighbour notices", "Donations", "Events", "Cleaning", "Notifications", "Payments", "Requests", "Guests", "Rules and documents", "My profile"]); // "Guests" since 2026-12-08 (FR-WAR-09); "Rules and documents" since 2026-12-10 (FR-R-02)
    // Changed on purpose on 2026-12-05 (FR-UX-38): every role has "My profile".
    expect(tabsOf("technician").map((tab) => en[tab.label])).toEqual(["My jobs", "Notifications", "My profile"]); // "Work queue" until Phase 5, Step B
    // Changed on purpose on 2026-12-08 (Group D, FR-WAR-09 to FR-WAR-17): "Guests", "Keys" and "Incidents" are new.
    // Changed on purpose on 2026-12-10 (Group G, item 28): "Events" is new for the student and the warden.
    expect(tabsOf("warden").map((tab) => en[tab.label])).toEqual(["My dormitory", "Fault reports", "Guests", "Keys", "Incidents", "Events", "Notifications", "My profile"]); // "Fault reports" since Phase 5, Step A
    for (const role of ["student", "technician", "warden"] as const) {
      expect(moreFor(role), role).toEqual([]);
      expect(hasBell(role), role).toBe(false);
      // The setting for the administrator's unbuilt sections changes nothing for them.
      expect(tabsOf(role, false)).toEqual(tabsOf(role, true));
    }
  });
  it("FR-ADM-01: on a phone the open tab is moved into sight, in the administrator's long row only", () => {
    expect(nav).toContain("const longRow = hasBell(role);");
    expect(nav).toContain("if (!longRow) return;\n    strip.current?.querySelector(\"[aria-current=page]\")?.scrollIntoView({ block: \"nearest\", inline: \"nearest\" });");
  });
  // Changed on purpose on 2026-12-06 (FR-REQ-03): the requests of students are in the menu too, so that the row of tabs stays the prototype's (D64).
  // Changed on purpose on 2026-12-10 (Group G of the order of 2026-12-07): the pages of Group G for the administrator are in the menu too.
  it("FR-ADM-02: the More menu holds Users, Neighbour notices, Donations, Security events, Requests, Applications, the pages of Group G and My profile", () => {
    // Changed on purpose on 2026-12-05 (D87): "Free stuff" is shown as "Donations", and the administrator's own profile was added (FR-UX-38).
    // Changed on purpose on 2026-12-09: "Applications" was added (the public form "Apply for a room", FR-APP-04).
    expect(moreFor("admin").map((link) => en[link.label])).toEqual(["Users", "Neighbour notices", "Donations", "Security events", "Requests", "Applications", "Events", "Dormitory texts", "Confirmations", "My profile"]);
    expect(moreFor("admin").map((link) => link.href)).toEqual(["/admin/users", "/admin/neighbour", "/admin/free", "/admin/events", "/admin/requests", "/admin/applications", "/admin/student-events", "/admin/texts", "/admin/confirmations", "/profile"]);
    expect(en["nav.more"]).toBe("More");
    expect(lt["nav.more"].length).toBeGreaterThan(2);
  });
  it("FR-ADM-02: every link of the menu is a page that exists, that the administrator may open and that is not also a tab", () => {
    const tabs = tabsOf("admin").map((tab) => tab.href);
    for (const link of moreFor("admin")) {
      expect(existsSync(fileOf(link.href)), link.href).toBe(true);
      expect(mayOpen("admin", link.href), link.href).toBe(true);
      expect(tabs, link.href).not.toContain(link.href);
      // Changed on purpose on 2026-12-05 (FR-UX-38): the menu also holds the administrator's own profile, a page that
      // every signed-in person has and that shows each their own account. Every other link belongs to the administrator alone.
      const shared = SHARED_PAGES.includes(link.href);
      expect(shared, link.href).toBe(link.href === "/profile");
      for (const role of ["student", "technician", "warden"] as const) expect(mayOpen(role, link.href), `${role} ${link.href}`).toBe(shared);
    }
  });
  it("FR-ADM-02: every page the administrator had a tab for is still one click or two away", () => {
    const reachable = [...tabsOf("admin").map((tab) => tab.href), ...moreFor("admin").map((link) => link.href), "/notifications"];
    for (const page of ["/admin", "/admin/students", "/admin/accommodation", "/admin/users", "/admin/neighbour", "/admin/free", "/admin/events", "/notifications"]) expect(reachable, page).toContain(page);
  });
  it("FR-ADM-02: the menu is a button that says whether its list is open; Escape closes it; the list is outside the strip that scrolls", () => {
    expect(nav).toContain("aria-expanded={open} aria-controls={listId}");
    expect(nav).toContain("<ul id={listId} hidden={!open}");
    expect(nav).toContain("if (e.key !== \"Escape\") return;");
    expect(nav).toContain("button.current?.focus();");
    // The strip of tabs scrolls sideways and would cut the list off; the menu comes after it.
    expect(nav.indexOf("overflow-x-auto")).toBeLessThan(nav.indexOf("<MoreMenu links={more}"));
    expect(nav.slice(nav.indexOf("overflow-x-auto"), nav.indexOf("<MoreMenu links={more}"))).toContain("</ul>\n        {more.length > 0 &&");
  });
  it("FR-ADM-03: the administrator opens the notifications with a bell in the header, the other roles with a tab", () => {
    expect(hasBell("admin")).toBe(true);
    expect(tabsOf("admin").map((tab) => tab.href)).not.toContain("/notifications");
    expect(mayOpen("admin", "/notifications")).toBe(true);
    for (const role of ["student", "technician", "warden"] as const) expect(tabsOf(role).map((tab) => tab.href), role).toContain("/notifications");
    expect(shell).toContain("{hasBell(role) && <NotificationBell />}");
    expect(bell).toContain("href=\"/notifications\"");
  });
  it("FR-ADM-03: the bell says the number of unread notifications in words, not only as a dot", () => {
    expect(bell).toContain("unread > 0 ? t(\"shell.bell.unread\", { count: unread }) : t(\"shell.bell\")");
    expect(bell).toContain("aria-label={label}");
    expect(message("shell.bell.unread", { count: 3 })).toBe("Notifications, 3 unread");
    expect(message("shell.bell.unread", { count: 3 }, lt)).toContain("3");
    // The unread number is asked once: the tab row does not ask again for a role that has the bell.
    expect(nav).toContain("const unread = useUnread(!hasBell(role));");
  });
  it("FR-ADM-04: no section is planned and not built any more; every tab of the administrator opens a built page", () => {
    // There were five. Staff, Notices, Statistics, Cleaning and Payments were built in fast mode, sections 4 to 8 (tests/unit/staff.test.ts,
    // tests/unit/office-notices-pages.test.ts, tests/unit/statistics-pages.test.ts, tests/unit/cleaning-pages.test.ts, tests/unit/payments-pages.test.ts).
    expect(PLANNED_SECTIONS).toEqual([]);
    for (const built of ["/admin/staff", "/admin/notices", "/admin/statistics", "/admin/cleaning", "/admin/payments"]) {
      expect(PLANNED_SECTIONS.some((section) => section.href === built), built).toBe(false);
      expect(tabsOf("admin").map((tab) => tab.href), built).toContain(built);
    }
    for (const section of PLANNED_SECTIONS) expect(tabsOf("admin").map((tab) => tab.href), section.slug).toContain(section.href);
  });
  it("FR-ADM-04: each planned section has a page that checks the role on the server and shows \"Not built yet\" for its own section", () => {
    for (const section of PLANNED_SECTIONS) {
      const text = readFileSync(fileOf(section.href), "utf8");
      expect(text, section.slug).toContain(`await requirePage("${section.href}")`);
      expect(text, section.slug).toContain(`<NotBuiltScreen slug="${section.slug}" />`);
      expect(mayOpen("admin", section.href), section.slug).toBe(true);
      for (const role of ["student", "technician", "warden"] as const) expect(mayOpen(role, section.href), `${role} ${section.slug}`).toBe(false);
      expect(plannedSection(section.slug)).toBe(section);
    }
  });
  it("FR-ADM-04: the page says what will be there and in which phase, in both languages", () => {
    for (const section of PLANNED_SECTIONS) {
      for (const words of [en, lt]) {
        expect(words[section.what].length, section.slug).toBeGreaterThan(60);
        expect(words[section.label].length, section.slug).toBeGreaterThan(2);
      }
      expect(lt[section.what], section.slug).not.toBe(en[section.what]);
    }
    expect(message("planned.phase", { phase: 7 })).toBe("Phase 7 of the plan.");
    expect(message("planned.phase.parked", { phase: 6 })).toBe("Phase 6 of the plan. This phase is parked: it is not being built now.");
    expect(message("planned.phase.parked", { phase: 6 }, lt)).toContain("6");
    expect(en["planned.badge"]).toBe("Not built yet");
    expect(notBuilt).toContain("t(section.parked ? \"planned.phase.parked\" : \"planned.phase\", { phase: section.phase })");
  });
  it("FR-ADM-04: the \"Not built yet\" page has no button, no field and no example data, and asks the server for no data", () => {
    expect(notBuilt).not.toMatch(/<button|<input|<select|<textarea|<table|<form/);
    expect(notBuilt).not.toMatch(/fetch\(|\bapi\(|["'`]\/api\//);
    expect(notBuilt).toContain("t(\"planned.badge\")");
    // Nothing made up stands in for data: every text shown comes from the two language files.
    expect(notBuilt).not.toMatch(/Demo data|Sample rows/i);
  });
  it("FR-ADM-04: one setting hides the tabs of the sections that are not built; the built ones stay, and the pages stay guarded", () => {
    expect(SETTINGS.showPlannedSections).toBe(true);
    // Changed on purpose in fast mode, sections 6 to 8: every section is built, so the setting hides nothing now.
    expect(tabsOf("admin", false).map((tab) => tab.href)).toEqual(["/admin", "/admin/students", "/admin/staff", "/admin/accommodation", "/admin/cleaning", "/admin/notices", "/admin/payments", "/admin/statistics"]);
    expect(tabsOf("admin", true)).toHaveLength(8);
  });
  it("FR-ADM-05: only the administrator's header changes: a black badge, no initials, and Sign out in words", () => {
    expect(shell).toContain("const admin = role === \"admin\";");
    expect(shell).toContain("admin ? \"bg-ink text-on-brand\" : \"bg-brand-soft text-brand-ink\"");
    expect(shell).toContain("{!admin && (\n              <span\n                className=\"hidden h-9 w-9 shrink-0 place-items-center rounded-full");
    expect(shell).toContain("<span className={admin ? \"hidden sm:inline\" : \"hidden md:inline\"}>{t(\"shell.signOut\")}</span>");
    expect(shell).toContain("admin ? t(\"shell.allDormitories\") : undefined");
  });
  it("FR-ADM-05: the language switch and Help stay in the header; on a phone Help is in the More menu", () => {
    expect(shell).toContain("<LanguageSwitch />");
    expect(shell).toContain("<span className={admin ? \"hidden sm:inline-flex\" : \"inline-flex\"}>\n              <Link href=\"/help\"");
    expect(nav).toContain("<li className=\"sm:hidden\">\n            <Link href=\"/help\"");
    expect(nav).toContain("withHelp={hasBell(role)}");
  });
  it("NFR-04: the More button, the links of its list and the bell are at least 44 px tall", () => {
    // Changed on purpose on 2026-12-07 (FR-UX-39): "More" opens a list, so it has the look of a button, not of the links beside it.
    expect(nav).toContain("className={moreCls(on)}>\n        {t(\"nav.more\")}");
    expect(nav.slice(nav.indexOf("const moreCls"), nav.indexOf("const menuLinkCls"))).toContain("inline-flex min-h-11 shrink-0 items-center gap-2 rounded-lg border px-3");
    expect(nav.slice(nav.indexOf("const tabCls"), nav.indexOf("export function SectionNav"))).toContain("inline-flex min-h-11");
    expect(nav.slice(nav.indexOf("const menuLinkCls"), nav.indexOf("function MoreMenu"))).toContain("flex min-h-11");
    expect(bell).toContain("inline-flex min-h-11 min-w-11");
  });
});
