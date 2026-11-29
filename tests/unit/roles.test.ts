import { existsSync, readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { canAssign, canCreateReport, canEditReport, canOverridePriority, canSetStatus, canViewReport, canWriteNote, type Actor } from "../../lib/access";
import { STATUS_VALUES, allowedNextStatuses, newUserSchema } from "../../lib/maintenance";
import { en } from "../../lib/messages/en";
import { lt } from "../../lib/messages/lt";
import { helpFor, roleWord, statusWord } from "../../lib/plain-words";
import {
  ONLY_WARDEN_HAS_DORMITORY, PUBLIC_PAGES, ROLES, SHARED_PAGES, WARDEN_NEEDS_DORMITORY,
  homeOf, isRole, mayOpen, ownerOf, sendAwayTo, tabsFor, wardenDormitoryProblem, type Role,
} from "../../lib/roles";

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
  it("FR-RO-01: there are four roles, and the warden is one of them", () => {
    expect([...ROLES]).toEqual(["student", "technician", "admin", "warden"]);
    expect(isRole("warden")).toBe(true);
  });
  it("FR-RO-01: anything else is not a role", () => {
    for (const value of ["cleaner", "owner", "Admin", "", null, undefined, 1, {}, ["admin"]]) expect(isRole(value), String(value)).toBe(false);
  });
  it("FR-RO-01: an administrator can give the warden role to a new user, and no role that does not exist", () => {
    const user = { name: "Vardenis Pavardenis", email: "v@example.com", password: "a-long-password" };
    expect(newUserSchema.safeParse({ ...user, role: "warden" }).success).toBe(true);
    expect(newUserSchema.safeParse({ ...user, role: "cleaner" }).success).toBe(false);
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
    expect(ROLES.map(homeOf)).toEqual(["/student", "/technician", "/admin", "/warden"]);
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
  it("FR-RO-05: the warden has two tabs, the dormitory and the notifications, and none of another role", () => {
    expect(tabsOf("warden").map((tab) => tab.href)).toEqual(["/warden", "/notifications"]);
  });
  it("FR-RO-05: the tabs of the three older roles are what they were", () => {
    // Changed on purpose in Phase 3: the student has "My profile", the administrator has "Students".
    expect(tabsOf("student").map((tab) => tab.href)).toEqual(["/student", "/student/neighbour", "/student/free", "/notifications", "/student/profile"]);
    expect(tabsOf("technician").map((tab) => tab.href)).toEqual(["/technician", "/notifications"]);
    // Changed on purpose on 2026-11-29: the order follows the owner's prototype (rooms before the community pages).
    expect(tabsOf("admin").map((tab) => tab.href)).toEqual(["/admin", "/admin/students", "/admin/accommodation", "/admin/users", "/admin/neighbour", "/admin/free", "/admin/events", "/notifications"]);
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

describe("what a warden can do with fault reports before Phase 5: nothing", () => {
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
  it("FR-RO-06: no server route lets the warden in, except the two that give every signed-in person their own notifications and access log", () => {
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
        // An allow-list is either written out, or it is one of the two names for "everybody".
        if (allowed.startsWith("[")) {
          if (allowed.includes("warden")) open.push(route);
        } else {
          expect(["ROLES", "EVERYONE"], `${route}: ${allowed}`).toContain(allowed);
          open.push(route);
        }
      }
    }
    expect(guarded).toBeGreaterThan(30);
    expect([...new Set(open)].sort()).toEqual(["app/api/notifications/route.ts", "app/api/security-events/mine/route.ts"]);
  });
  it("FR-RO-06: a warden reads the short status words of staff, and has help of their own", () => {
    for (const messages of [en, lt]) {
      expect(statusWord("in-progress", "warden", messages)).toBe(statusWord("in-progress", "admin", messages));
      expect(helpFor("warden", messages)).toHaveLength(5);
      for (const item of helpFor("warden", messages)) expect(item.answer.startsWith("SAMPLE")).toBe(true);
    }
  });
});
