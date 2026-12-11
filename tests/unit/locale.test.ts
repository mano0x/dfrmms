import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { DEFAULT_LOCALE, DRAFT_LOCALES, LANGUAGE_KEY, LOCALES, dateLocaleOf, isLocale, localeFrom, messagesFor } from "../../lib/locale";
import { en, message, type MessageKey } from "../../lib/messages/en";
import { lt } from "../../lib/messages/lt";
import { firstPageFor } from "../../lib/roles";
import { SETTINGS } from "../../lib/settings";

describe("the two languages", () => {
  // Changed on purpose on 2026-12-10 (Group G of the order of 2026-12-07, item 36): a third language, chosen by the owner;
  // on 2026-12-11 the owner asked for Russian in place of Ukrainian.
  it("FR-UX-04: the application has English, Lithuanian and Russian, and starts in English", () => {
    expect([...LOCALES]).toEqual(["en", "lt", "ru"]);
    expect(DEFAULT_LOCALE).toBe("en");
  });
  it("FR-UX-04: a stored choice that is not one of the two languages falls back to English", () => {
    for (const stored of [null, undefined, "", "de", "EN", "lt-LT", 1, {}, "<script>"]) {
      expect(isLocale(stored)).toBe(false);
      expect(localeFrom(stored)).toBe("en");
    }
    expect(localeFrom("lt")).toBe("lt");
    expect(localeFrom("en")).toBe("en");
  });
  it("FR-UX-04: each language gives its own words", () => {
    expect(messagesFor("en")).toBe(en);
    expect(messagesFor("lt")).toBe(lt);
    expect(message("signin.button", {}, messagesFor("lt"))).not.toBe(message("signin.button", {}, messagesFor("en")));
  });
  it("FR-UX-04: a text that a language does not have is said in English, or shown as its key, and the page does not fall over", () => {
    // A browser can hold an older copy of the texts than of the page (a page left open while the site changed).
    const older = { ...lt } as Record<string, string>;
    delete older["queue.visit"];
    expect(() => message("queue.visit", {}, older as typeof lt)).not.toThrow();
    expect(message("queue.visit", {}, older as typeof lt)).toBe(en["queue.visit"]);
    // The placeholders are still filled in.
    delete older["queue.visit.now"];
    expect(message("queue.visit.now", { date: "2 Dec, 10:30" }, older as typeof lt)).toBe("Now: 2 Dec, 10:30");
    // A key that nobody knows is shown as it is, never as an error.
    expect(message("no.such.text" as MessageKey, {}, older as typeof lt)).toBe("no.such.text");
    expect(message("no.such.text" as MessageKey)).toBe("no.such.text");
    // With the files as they are nothing is missing: every key of one language is a key of the other.
    expect(Object.keys(lt).sort()).toEqual(Object.keys(en).sort());
    for (const key of Object.keys(en) as MessageKey[]) expect(typeof lt[key], key).toBe("string");
  });
  it("FR-UX-04: each language is named in its own language, whatever the page shows now", () => {
    for (const messages of [en, lt]) {
      expect(messages["lang.en"]).toBe("English");
      expect(messages["lang.lt"]).toBe("Lietuvių");
    }
  });
  it("FR-UX-04: what the browser remembers is the language only", () => {
    expect(LANGUAGE_KEY).toBe("dfrmms_language");
    // The language part of the page stores the choice and nothing else.
    const source = readFileSync("lib/LanguageContext.tsx", "utf8");
    expect(source.match(/setItem\(/g)).toHaveLength(1);
    expect(source).toContain("window.localStorage.setItem(LANGUAGE_KEY, locale)");
    expect(source).not.toMatch(/document\.cookie/);
  });
  it("FR-UX-04: dates are written the way of the chosen language", () => {
    expect(dateLocaleOf("en")).toBe("en-GB");
    expect(dateLocaleOf("lt")).toBe("lt-LT");
  });
  it("NFR-09: the Lithuanian text is marked as an unchecked draft, and the page can say so in Lithuanian", () => {
    expect(DRAFT_LOCALES).toContain("lt");
    expect(DRAFT_LOCALES).not.toContain("en");
    expect(lt["lang.draft"]).toMatch(/juodraštis/i);
    expect(readFileSync("lib/messages/lt.ts", "utf8")).toContain("UNCHECKED DRAFT");
  });
  it("NFR-09: no Lithuanian text of Phase 1 was left in English by mistake", () => {
    // Words that are the same in both languages on purpose.
    // Each language is named in its own language in every file, so these are the same everywhere ("lang.ru" since 2026-12-11).
    const same = new Set<MessageKey>(["lang.en", "lang.lt", "lang.ru"]);
    const phaseOne = (Object.keys(en) as MessageKey[]).filter((key) => /^(lang|shell|nav|signin|warden|users)\./.test(key) || /^role\.badge\./.test(key) || /^help\.warden\./.test(key));
    expect(phaseOne.length).toBeGreaterThan(60);
    for (const key of phaseOne) if (!same.has(key)) expect(lt[key], key).not.toBe(en[key]);
  });
});

describe("the first screen", () => {
  it("FR-UX-02: the first screen speaks to the student first, in both languages", () => {
    expect(en["signin.headline"]).toBe("Something broken? Report it in one minute.");
    expect(lt["signin.headline"].length).toBeGreaterThan(10);
    expect(en["signin.staff"]).toMatch(/staff/i);
  });
  it("FR-UX-01: the first screen is one sign-in box: it sends an address and a password, and no role", () => {
    const page = readFileSync("app/page.tsx", "utf8");
    expect(page).toContain("body: { email, password }");
    expect(page).not.toMatch(/role=|\?role|selectedRole|Who are you signing in as/);
    // The old address of the sign-in page only forwards to the first screen.
    expect(readFileSync("app/login/page.tsx", "utf8")).toContain("redirect(\"/\")");
  });
  it("FR-UX-01: after sign-in the page opens the first page of the role the server answered", () => {
    // A role the page does not know opens nothing.
    // Changed on purpose in Phase 3: somebody with a starting password goes to the page where it is replaced.
    expect(readFileSync("app/page.tsx", "utf8")).toContain("router.push(signedIn.mustChangePassword ? \"/change-password\" : isRole(signedIn.role) ? homeOf(signedIn.role) : \"/\")");
  });
  it("FR-UX-01: somebody already signed in is sent on by the role the server answers now, not by a role the page remembers", () => {
    expect(firstPageFor({ role: "student" })).toBe("/student");
    expect(firstPageFor({ role: "admin", mustChangePassword: false })).toBe("/admin");
    expect(firstPageFor({ role: "technician", mustChangePassword: true })).toBe("/change-password");
    // Nobody signed in, or a role this application does not know: the first screen stays.
    for (const nobody of [null, undefined, { role: "owner" }, { role: null }, { role: "" }]) expect(firstPageFor(nobody)).toBeNull();
    // Found on 2026-12-02: a tab that remembered an administrator, with a student's session, went from the first
    // screen to the administrator's page, to the student's page and back to the first screen, without end.
    const page = readFileSync("app/page.tsx", "utf8").replace(/\r\n/g, "\n");
    const effect = page.slice(page.indexOf("// Already signed in"), page.indexOf("const signIn = async"));
    expect(effect).toMatch(/recheck\(\)\.then\(\(current\) => \{[\s\S]*firstPageFor\([\s\S]*router\.push\(next\)/);
    expect(effect.match(/router\.push\(/g)).toHaveLength(1);
    expect(effect).not.toContain("homeOf(role)");
    // The effect does not start again each time the same account is read again.
    expect(effect).toContain("}, [uid, role, mustChange, loading, router, recheck]);");
  });
  it("FR-UX-01: a tab that is shown again asks who is signed in, and a server that cannot be asked signs nobody out", () => {
    const auth = readFileSync("lib/AuthContext.tsx", "utf8").replace(/\r\n/g, "\n");
    expect(auth).toMatch(/document\.addEventListener\("visibilitychange", onShown\)/);
    expect(auth).toMatch(/document\.removeEventListener\("visibilitychange", onShown\)/);
    expect(auth).toContain("if (document.visibilityState === \"visible\") void recheck();");
    const recheck = auth.slice(auth.indexOf("const recheck = useCallback"), auth.indexOf("const signOut = useCallback"));
    // The same account again changes nothing on the page; a failed question keeps what the page knows.
    expect(recheck).toContain("setUser((before) => (sameUser(before, current) ? before : current));");
    expect(recheck).toContain("return undefined;");
    expect(recheck).not.toContain("setUser(null)");
  });
  it("FR-UX-01: a wrong address and a wrong password get the same words, in both languages", () => {
    // One key for both cases: the page cannot tell them apart, and neither can the reader.
    expect(en["signin.error.wrong"]).toBe("Invalid email or password.");
    expect(lt["signin.error.wrong"].length).toBeGreaterThan(10);
  });
  it("FR-UX-02: the emergency line on the first screen takes its number from the settings, and that number is 112", () => {
    expect(message("signin.emergency", { number: SETTINGS.emergencyNumber })).toBe("In an emergency, call 112.");
    expect(message("signin.emergency", { number: SETTINGS.emergencyNumber }, lt)).toContain("112");
    expect(readFileSync("app/page.tsx", "utf8")).toContain("t(\"signin.emergency\", { number: SETTINGS.emergencyNumber })");
  });
});
