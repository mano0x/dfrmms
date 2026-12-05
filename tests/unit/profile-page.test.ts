import { existsSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { en, type MessageKey } from "../../lib/messages/en";
import { lt } from "../../lib/messages/lt";
import { PROFILE_PAGE, ROLES, SHARED_PAGES, STUDENT_PROFILE_PAGE, mayOpen, moreFor, ownerOf, profilePageOf, tabsFor } from "../../lib/roles";

/**
 * "My profile" for everybody who is signed in (FR-UX-38, 2026-12-05,
 * docs/profile.md). Until then only the student had such a page.
 */
const read = (path: string): string => readFileSync(path, "utf8").replace(/\r\n/g, "\n");
const screen = read("app/profile/screen.tsx");
const guard = read("app/profile/page.tsx");
const linksOf = (role: (typeof ROLES)[number]) => [...tabsFor(role).flatMap((group) => group.tabs), ...moreFor(role)];

describe("my profile, for every role", () => {
  it("FR-UX-38: the page belongs to everybody who is signed in, and to nobody who is not", () => {
    expect(PROFILE_PAGE).toBe("/profile");
    expect(SHARED_PAGES).toContain(PROFILE_PAGE);
    expect(ownerOf(PROFILE_PAGE)).toBe("shared");
    expect(mayOpen(null, PROFILE_PAGE)).toBe(false);
    for (const role of ROLES) expect(mayOpen(role, PROFILE_PAGE), role).toBe(true);
    // The server checks the visitor before anything is produced.
    expect(existsSync("app/profile/page.tsx")).toBe(true);
    expect(guard).toContain("if ((await requirePage(\"/profile\")).unavailable) return <SessionTrouble />;");
    // A look-alike address belongs to nobody.
    for (const path of ["/profiles", "/profile/admin", "/profile/../admin"]) expect(ownerOf(path), path).toBeNull();
  });
  it("FR-UX-38: every role finds \"My profile\" among its tabs or in its menu, exactly once", () => {
    for (const role of ROLES) {
      const links = linksOf(role).filter((link) => link.label === "nav.myProfile");
      expect(links, role).toHaveLength(1);
      expect(links[0].href, role).toBe(profilePageOf(role));
      expect(mayOpen(role, links[0].href), role).toBe(true);
    }
    // The student keeps the fuller page of their own; nobody else may open it.
    expect(profilePageOf("student")).toBe(STUDENT_PROFILE_PAGE);
    for (const role of ROLES) expect(mayOpen(role, STUDENT_PROFILE_PAGE), role).toBe(role === "student");
    for (const role of ROLES.filter((r) => r !== "student")) expect(profilePageOf(role), role).toBe("/profile");
    // The administrator's row of tabs stays as the owner's prototype has it (D64): the link is in "More".
    expect(tabsFor("admin").flatMap((group) => group.tabs).some((tab) => tab.label === "nav.myProfile")).toBe(false);
    expect(moreFor("admin").map((link) => link.href)).toContain("/profile");
    expect(en["nav.myProfile"]).toBe("My profile");
  });
  it("SEC-17: the page shows the caller their own account and nothing else: it asks the server for nothing of its own and sends nothing", () => {
    // Who is signed in comes from the server's own records (useAuth reads /api/auth/me). The page reads no other address.
    expect(screen).toContain("const { user, role, loading, signOut } = useAuth();");
    expect(screen).not.toMatch(/\bapi\(|\bapi<|fetch\(|localStorage|document\.cookie|useState|<form|<input|<select|<textarea/);
    expect(screen).not.toMatch(/https?:\/\//);
    // Only the caller's own name, e-mail address, role and dormitory. No account ID is shown.
    for (const field of ["user.name", "user.email", "user.wardenDormitory"]) expect(screen).toContain(field);
    expect(screen).not.toMatch(/user\.uid|user\.roomNumber/);
    expect(screen).toContain("t(`role.badge.${role}`)");
  });
  it("FR-UX-38: a student is sent to their own fuller profile; somebody who is not signed in is sent to the sign-in box", () => {
    expect(screen).toContain("if (!user || !role) router.push(\"/\");");
    expect(screen).toContain("else if (role === \"student\") router.replace(STUDENT_PROFILE_PAGE);");
    expect(screen).toContain("if (loading || !user || !role || role === \"student\") return <LoadingScreen");
    expect(existsSync("app/student/profile/page.tsx")).toBe(true);
  });
  it("FR-UX-38: it leads to a new password, the language, the Help page, the user manual and the privacy notice", () => {
    for (const href of ["/change-password", "/help", "/manual", "/privacy"]) {
      expect(screen, href).toContain(`<Link href="${href}" className={`);
      expect(mayOpen("cleaner", href), href).toBe(true);
    }
    expect(screen).toContain("<LanguageSwitch />");
    // NFR-04: every link is a button of at least 44 px.
    const links = [...screen.matchAll(/<Link\b[^>]*>/g)].map((m) => m[0]);
    expect(links).toHaveLength(4);
    for (const link of links) expect(link).toMatch(/btn\.secondary/);
    // NFR-03: black, white and grey.
    expect(screen).not.toMatch(/(text|bg|border|ring)-(red|blue|green|yellow|amber|indigo|sky|emerald|rose|orange|purple|pink|teal|cyan)-|#[0-9a-fA-F]{3,8}\b|dark:/);
  });
  it("FR-UX-04: every text of the page exists in both languages, and the Lithuanian draft has words of its own", () => {
    const keys = [...screen.matchAll(/\bt\("([a-zA-Z0-9.-]+)"/g)].map((m) => m[1]);
    expect(keys.length).toBeGreaterThan(12);
    for (const key of keys) expect(key in en && key in lt, key).toBe(true);
    for (const role of ROLES) expect(`role.badge.${role}` in en && `role.badge.${role}` in lt, role).toBe(true);
    const own = (Object.keys(en) as MessageKey[]).filter((key) => key.startsWith("account."));
    expect(own).toHaveLength(7);
    for (const key of own) {
      expect(key in lt, key).toBe(true);
      expect(lt[key], key).not.toBe(en[key]);
      // Every text that was written for the page is shown on it.
      expect(screen, key).toContain(`t("${key}")`);
      // Nothing about the dormitory that nobody has decided.
      for (const messages of [en, lt]) expect(messages[key], key).not.toMatch(/SAMPLE|\d|€|@|www\./);
    }
  });
});
