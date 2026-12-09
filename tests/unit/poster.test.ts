import { existsSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { en, placeholdersOf, type MessageKey } from "../../lib/messages/en";
import { lt } from "../../lib/messages/lt";
import { POSTER_STEPS, SUMMARY_MONTHS, monthName, siteAddress, summaryMonths } from "../../lib/poster";
import { PUBLIC_PAGES, ROLES, mayOpen, ownerOf } from "../../lib/roles";
import { rangeBounds } from "../../lib/statistics";

/**
 * Group E of the order of 2026-12-07, item 22: a poster page and a monthly
 * summary to print (docs/poster.md). Requirements FR-UX-19 (the poster) and
 * FR-UX-15 (the monthly summary). Decision D110.
 */
const read = (path: string): string => readFileSync(path, "utf8").replace(/\r\n/g, "\n");
const posterPage = read("app/poster/page.tsx");
const poster = read("app/poster/screen.tsx");
const summaryPage = read("app/admin/statistics/summary/page.tsx");
const summary = read("app/admin/statistics/summary/screen.tsx");
/** A file without its comments: what runs. */
const code = (text: string) => text.replace(/\/\*[\s\S]*?\*\//g, "").replace(/^\s*\/\/.*$/gm, "");

describe("the poster", () => {
  it("FR-UX-19: the poster opens without signing in, and for every role", () => {
    expect(PUBLIC_PAGES).toContain("/poster");
    expect(ownerOf("/poster")).toBe("public");
    expect(mayOpen(null, "/poster")).toBe(true);
    for (const role of ROLES) expect(mayOpen(role, "/poster"), role).toBe(true);
    expect(existsSync("app/poster/page.tsx")).toBe(true);
  });
  it("FR-UX-19: the address in big letters is the plain name of the host, or nothing", () => {
    expect(siteAddress("www.example.test")).toBe("www.example.test");
    expect(siteAddress("  WWW.Example.TEST ")).toBe("www.example.test");
    expect(siteAddress("localhost:3000")).toBe("localhost:3000");
    for (const bad of [null, undefined, "", "example.test/path", "a b", "<script>alert(1)</script>", "user@example.test", "example.test:port", "-example.test", "example.test.", "x".repeat(101), "example.test\nSet-Cookie: a=b"])
      expect(siteAddress(bad), String(bad)).toBe("");
    expect(posterPage).toContain("const address = siteAddress((await headers()).get(\"host\"));");
    expect(poster).toContain("{address && (");
    expect(poster).toContain("<p className=\"mt-2 break-all text-4xl font-bold tracking-tight text-ink sm:text-5xl\">{address}</p>");
  });
  it("FR-UX-19: three steps to report a fault, always in English and in Lithuanian, with the real name of the button", () => {
    expect([...POSTER_STEPS]).toEqual(["poster.step.one", "poster.step.two", "poster.step.three"]);
    expect(poster).toContain("<Steps messages={en} lang=\"en\" />");
    expect(poster).toContain("<Steps messages={lt} lang=\"lt\" />");
    expect(poster).toContain("<li key={step}>{say(step, { button: say(\"report.tab.submit\") })}</li>");
    expect(placeholdersOf(en["poster.step.two"])).toEqual(["button"]);
    expect(en["report.tab.submit"]).toBe("Report a fault");
    expect(en["poster.heading"]).toBe("Something broken? Report it online.");
  });
  it("FR-UX-19: the emergency numbers are on the poster, read by the server part of the page; without them it still has 112", () => {
    expect(posterPage).toContain("numbers = await dutyNumbers();");
    expect(posterPage).toContain("} catch {");
    expect(posterPage).toContain("return <Screen address={address} numbers={numbers} />;");
    expect(poster).toContain("{message(\"emergency.call\", { number: EMERGENCY_NUMBER }, en)}");
    expect(poster).toContain("{message(\"poster.duty\", { dormitory: line.dormitory, phone: line.phone }, en)}");
    // It checks no visitor and reads no account; the part in the browser asks the server for nothing.
    expect(code(posterPage)).not.toMatch(/requirePage|requireCaller|getCaller|cookies\(/);
    expect(code(poster)).not.toMatch(/useAuth|requireCaller|getCaller|\bapi\(|\bapi<|fetch\(|localStorage|document\.cookie|https?:\/\//);
  });
  it("FR-UX-19: it prints on one sheet without the header and the foot, in black and white, and has no QR code", () => {
    expect(poster).toContain("<button type=\"button\" onClick={() => window.print()} className={cx(btn.secondary, \"print:hidden\")}>");
    expect(poster).toContain("print:hidden\">{t(\"poster.lead\")}</p>");
    const frame = read("components/PublicPage.tsx");
    expect(frame).toContain("<header className=\"border-b border-line bg-surface print:hidden\">");
    expect(frame).toContain("<footer className=\"border-t border-line bg-surface-2 print:hidden\">");
    expect(poster).not.toMatch(/(text|bg|border|ring|from|to)-(red|blue|green|yellow|amber|indigo|sky|emerald|rose|orange|purple|pink|teal|cyan|lime|violet|fuchsia)-/);
    expect(poster).not.toMatch(/#[0-9a-fA-F]{3,8}\b|rgb\(|dark:/);
    // No QR code: none is drawn and no library for one is installed (the owner's order: "DO NOT BUILD QR codes").
    expect(code(poster)).not.toMatch(/qr|<svg|<canvas|<img/i);
    const packages = JSON.parse(read("package.json")) as { dependencies?: Record<string, string>; devDependencies?: Record<string, string> };
    expect(Object.keys({ ...packages.dependencies, ...packages.devDependencies }).filter((name) => /qr/i.test(name))).toEqual([]);
  });
  it("FR-UX-19: every word of the poster is in English and in the Lithuanian draft, with the same blanks, and is used", () => {
    const own = (Object.keys(en) as MessageKey[]).filter((key) => key.startsWith("poster."));
    expect(own.length).toBe(8);
    const used = poster + read("lib/poster.ts");
    for (const key of own) {
      expect(lt[key], key).toBeTruthy();
      expect(lt[key], key).not.toBe(en[key]);
      expect(placeholdersOf(lt[key]), key).toEqual(placeholdersOf(en[key]));
      expect(used.includes(`"${key}"`), key).toBe(true);
    }
  });
});

describe("the monthly summary", () => {
  it("FR-UX-15: the summary offers this month and the eleven before it, as months of the dormitory's clock", () => {
    expect(SUMMARY_MONTHS).toBe(12);
    const months = summaryMonths(new Date("2026-12-08T10:00:00.000Z"));
    expect(months).toHaveLength(12);
    expect(months.slice(0, 3)).toEqual([{ value: "2026-12", from: "2026-12-01", to: "2026-12-31" }, { value: "2026-11", from: "2026-11-01", to: "2026-11-30" }, { value: "2026-10", from: "2026-10-01", to: "2026-10-31" }]);
    expect(months.at(-1)).toEqual({ value: "2026-01", from: "2026-01-01", to: "2026-01-31" });
    // Across the turn of the year, and February in a leap year.
    expect(summaryMonths(new Date("2027-01-15T10:00:00.000Z"), 2).map((m) => m.value)).toEqual(["2027-01", "2026-12"]);
    expect(summaryMonths(new Date("2028-03-10T10:00:00.000Z"), 2)[1]).toEqual({ value: "2028-02", from: "2028-02-01", to: "2028-02-29" });
    // At 22:30 UTC on 30 November it is already December in Vilnius.
    expect(summaryMonths(new Date("2026-11-30T22:30:00.000Z"), 1)[0].value).toBe("2026-12");
    // Every month is a period the Statistics accept.
    for (const month of months) expect(rangeBounds(month.from, month.to, new Date("2026-12-08T10:00:00.000Z")).ok, month.value).toBe(true);
    expect(monthName("2026-11", "en-GB")).toBe("November 2026");
    expect(monthName("2026-11", "lt-LT")).not.toBe(monthName("2026-11", "en-GB"));
  });
  it("FR-UX-15: only an administrator opens the summary; the server checks the role before anything is produced", () => {
    expect(summaryPage).toContain("if ((await requirePage(\"/admin/statistics/summary\")).unavailable) return <SessionTrouble />;");
    expect(mayOpen("admin", "/admin/statistics/summary")).toBe(true);
    expect(mayOpen(null, "/admin/statistics/summary")).toBe(false);
    for (const role of ["student", "technician", "warden", "cleaner"] as const) expect(mayOpen(role, "/admin/statistics/summary"), role).toBe(false);
    expect(summary).toContain("if (!loading && (!user || role !== \"admin\")) router.push(\"/\");");
    expect(read("app/admin/statistics/screen.tsx")).toContain("<Link href=\"/admin/statistics/summary\" className={btn.ghost}>{t(\"summary.open\")}</Link>");
  });
  it("FR-UX-15: it is the Statistics of the two days of the month: repair times, reports per category, by dormitory and the repeat faults", () => {
    expect(summary).toContain("return { period: CUSTOM_PERIOD, from: chosen.from, to: chosen.to };");
    expect(summary).toContain("fetchStatistics(ask)");
    expect(summary.match(/<table aria-labelledby="summary-(numbers|category|dormitory|repeat)"/g)).toHaveLength(4);
    for (const shown of ["stats.totals.received", "time(stats.totals.averageFixMinutes)", "stats.byCategory.map(", "stats.byDormitory.map(", "stats.repeats.map(", "t(\"summary.repeat.note\", { days: stats.repeatDays })"]) expect(summary, shown).toContain(shown);
    // The month before this one is offered first: a summary is made when the month is over.
    expect(summary).toContain("useState(() => (months[1] ?? months[0]).value)");
  });
  it("FR-UX-15: no names: the table of the technicians is left out, and the answer of the server names no student", () => {
    expect(code(summary)).not.toMatch(/technician|studentName|assignedTo/i);
    expect(en["summary.lead"]).toContain("names no student and no technician");
  });
  it("FR-UX-15: \"Print this page\" prints the summary without the header, the tabs and the buttons", () => {
    expect(summary).toContain("<button type=\"button\" className={btn.primary} onClick={() => window.print()} disabled={!stats || stale}>{t(\"public.print\")}</button>");
    expect(summary).toContain("<div className=\"print:hidden\">\n        <PageHeader");
    expect(read("components/ui.tsx")).toContain("<header className=\"sticky top-0 z-20 border-b border-line bg-surface/85 backdrop-blur-md print:hidden\">");
    expect(read("components/SectionNav.tsx")).toContain("className=\"border-b border-line bg-surface print:hidden\">");
    expect(summary).not.toMatch(/(text|bg|border|ring|from|to)-(red|blue|green|yellow|amber|indigo|sky|emerald|rose|orange|purple|pink|teal|cyan|lime|violet|fuchsia)-/);
  });
  it("FR-UX-15: every word of the summary is in English and in the Lithuanian draft, with the same blanks, and is used", () => {
    const own = (Object.keys(en) as MessageKey[]).filter((key) => key.startsWith("summary."));
    expect(own.length).toBe(8);
    const used = summary + read("app/admin/statistics/screen.tsx");
    for (const key of own) {
      expect(lt[key], key).toBeTruthy();
      expect(lt[key], key).not.toBe(en[key]);
      expect(placeholdersOf(lt[key]), key).toEqual(placeholdersOf(en[key]));
      expect(used.includes(`"${key}"`), key).toBe(true);
    }
  });
});
