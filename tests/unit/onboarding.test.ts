/**
 * Onboarding (Group G of the order of 2026-12-07, item 33; docs/onboarding.md):
 * "New here?", the welcome cards, the first-week checklist and "See how it
 * works". The rules of lib/onboarding.ts, and checks of the server code, the
 * routes and the pages.
 */
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import type { Actor } from "../../lib/access";
import { en, placeholdersOf, type MessageKey } from "../../lib/messages/en";
import { lt } from "../../lib/messages/lt";
import { CHECKLIST_DAYS, WALKTHROUGH_STEPS, WELCOME_CARDS, checklistShown, hasOnboarding, mapLink, tickSchema } from "../../lib/onboarding";
import { PUBLIC_PAGES, ROLES, mayOpen } from "../../lib/roles";
import { itemKeyOf, tickRowId } from "../../lib/server/onboarding";

const read = (path: string) => readFileSync(path, "utf8").replace(/\r\n/g, "\n");
const actor = (role: Actor["role"]): Actor => ({ id: "u1", name: "Somebody", role });
const server = read("lib/server/onboarding.ts");

describe("onboarding: New here?", () => {
  it("FR-UX-05: \"New here?\" is public, reads only facts of the dormitories on the server, and links to apply, the walk-through, emergency help and sign-in", () => {
    expect(PUBLIC_PAGES).toContain("/new-here");
    for (const role of [...ROLES, null]) expect(mayOpen(role, "/new-here"), String(role)).toBe(true);
    const page = read("app/new-here/page.tsx");
    expect(page).toContain("dormitories = await newHereFacts();");
    expect(page).not.toContain("requirePage");
    const facts = server.slice(server.indexOf("export async function newHereFacts"), server.indexOf("export async function myOnboarding"));
    expect(facts).toContain("rows.filter((row) => row.active !== false)");
    expect(facts).not.toMatch(/users|allocations|dutyPhone|email/);
    const screen = read("app/new-here/screen.tsx");
    for (const href of ["/apply", "/how-it-works", "/emergency", "\"/\""]) expect(screen).toContain(`href=${href.startsWith("\"") ? href : `"${href}"`}`);
    expect(read("components/Landing.tsx")).toContain("<Link href=\"/new-here\"");
  });
  it("FR-UX-05: the map is a link to a public map made from the coordinates; no map is drawn inside the site", () => {
    expect(mapLink(54.89872, 23.90360)).toBe("https://www.openstreetmap.org/?mlat=54.89872&mlon=23.90360#map=17/54.89872/23.90360");
    for (const [lat, lon] of [[null, 23.9], [54.9, undefined], [91, 0], [0, 181], [Number.NaN, 1]]) expect(mapLink(lat as number, lon as number), `${lat},${lon}`).toBeNull();
    expect(read("app/new-here/screen.tsx")).toContain("target=\"_blank\" rel=\"noopener noreferrer\"");
    expect(read("next.config.ts")).not.toMatch(/openstreetmap|tile/);
  });
});

describe("onboarding: the student's welcome cards and checklist", () => {
  it("FR-UX-21: a student sees three welcome cards at sign-in until \"Skip\" or \"Done\"; Help shows them again", () => {
    for (const role of ROLES) expect(hasOnboarding(actor(role)), role).toBe(role === "student");
    expect(WELCOME_CARDS).toEqual(["report", "follow", "confirm"]);
    expect(server).toContain("data: { welcomeDoneAt: new Date().toISOString() }");
    expect(read("app/student/screen.tsx")).toContain("<StudentOnboarding />");
    expect(read("app/help/screen.tsx")).toContain("{role === \"student\" && <WelcomeAgain />}");
    // Opened again on Help, closing them changes nothing.
    expect(read("components/Onboarding.tsx")).toContain("if (again) return onClose();");
    for (const route of ["app/api/onboarding/route.ts", "app/api/onboarding/welcome/route.ts", "app/api/onboarding/tick/route.ts"]) expect(read(route), route).toContain("requireCaller(request, [\"student\"])");
  });
  it("FR-UX-09: the checklist is shown from the first day of the stay until 30 days after it", () => {
    expect(CHECKLIST_DAYS).toBe(30);
    expect(checklistShown("2026-12-01", "2026-12-01")).toBe(true);
    expect(checklistShown("2026-12-01", "2026-12-31")).toBe(true);
    expect(checklistShown("2026-12-01", "2027-01-01")).toBe(false);
    expect(checklistShown("2026-12-10", "2026-12-09")).toBe(false);
  });
  it("FR-UX-09: a tick names an item of the newest checklist of the student's own dormitory; one row per student and item; only the student reads it", () => {
    expect(tickSchema.safeParse({ itemKey: "0123456789abcdef", done: true }).success).toBe(true);
    for (const bad of [{ itemKey: "x", done: true }, { itemKey: "0123456789abcdef", done: "yes" }, { itemKey: "0123456789abcdef", done: true, studentId: "s2" }]) expect(tickSchema.safeParse(bad).success, JSON.stringify(bad)).toBe(false);
    expect(itemKeyOf("Get your key")).toBe(itemKeyOf("  Get your key "));
    expect(itemKeyOf("Get your key")).toMatch(/^[0-9a-f]{16}$/);
    expect(tickRowId("s1", itemKeyOf("Get your key"))).not.toBe(tickRowId("s2", itemKeyOf("Get your key")));
    expect(server).toContain("if (!mine.checklist || !mine.checklist.items.some((item) => item.key === itemKey)) throw new HttpError(404, \"Item not found.\");");
    expect(server).toContain("const done = new Set(rows.filter((r) => r.studentId === actor.id && r.done === true).map((r) => r.itemKey as string));");
    expect(en["checklist.private"]).toBe("Only you see your ticks.");
  });
});

describe("onboarding: See how it works", () => {
  it("FR-UX-18: a pretend fault in five steps on a public page; nothing is read or saved", () => {
    expect(WALKTHROUGH_STEPS).toEqual(["sent", "checked", "assigned", "visit", "fixed"]);
    expect(PUBLIC_PAGES).toContain("/how-it-works");
    const screen = read("app/how-it-works/screen.tsx");
    expect(screen).not.toMatch(/api\(|fetch\(|\/api\//);
    expect(read("app/how-it-works/page.tsx")).not.toMatch(/lib\/server/);
    expect(en["howItWorks.nothingSaved"]).toBe("This is a pretend report on this page only. Nothing is sent or saved.");
  });
  it("FR-UX-18: every text of onboarding is in both languages with the same placeholders", () => {
    const keys = Object.keys(en).filter((key) => /^(newHere|howItWorks|welcome|checklist)\./.test(key) || ["landing.how.walk", "landing.newHere"].includes(key)) as MessageKey[];
    expect(keys.length).toBeGreaterThan(50);
    for (const key of keys) {
      expect(lt[key], key).toBeTruthy();
      expect(placeholdersOf(lt[key]), key).toEqual(placeholdersOf(en[key]));
    }
  });
});

describe("where the dormitory is", () => {
  it("FR-LO-01: the student's first page shows a link to a public map at the coordinates of their dormitory, when they are entered", () => {
    expect(server).toContain("const link = mapLink(dormitory?.latitude, dormitory?.longitude);");
    const page = readFileSync("components/Onboarding.tsx", "utf8");
    expect(page).toContain("<a href={mine.map.link} target=\"_blank\" rel=\"noopener noreferrer\"");
    // The coordinates are entered on the Rooms page, as since A2.
    expect(readFileSync("app/admin/accommodation/screen.tsx", "utf8")).toContain("latitude: numberOrNull(dormLat), longitude: numberOrNull(dormLng)");
  });
});
