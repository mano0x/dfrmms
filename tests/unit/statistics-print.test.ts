/**
 * The Statistics page as a report on paper or as a PDF (Group G of the order
 * of 2026-12-07, item 32; FR-STA-11). The graphs of the page were built on
 * 2026-12-05 (FR-STA-08); this checks that the page prints them with the
 * numbers and the tables, without the controls.
 */
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { en } from "../../lib/messages/en";
import { lt } from "../../lib/messages/lt";

const page = readFileSync("app/admin/statistics/screen.tsx", "utf8").replace(/\r\n/g, "\n");
const chart = readFileSync("components/BarChart.tsx", "utf8");

describe("statistics: the printed report", () => {
  it("FR-STA-11: a button prints the page, or saves it as a PDF with the browser's print window; no new dependency", () => {
    expect(page).toContain("onClick={() => window.print()} disabled={!stats || stale}>{t(\"stats.print\")}</button>");
    expect(en["stats.print"]).toBe("Print or save as PDF");
    expect(lt["stats.print"].length).toBeGreaterThan(5);
    const pkg = JSON.parse(readFileSync("package.json", "utf8"));
    expect(Object.keys({ ...pkg.dependencies, ...pkg.devDependencies }).filter((name) => /pdf|jspdf|puppeteer|chart/i.test(name))).toEqual([]);
  });
  it("FR-STA-11: on paper the controls are left out, a line says what the report is and when it was printed, and the graphs keep their bars", () => {
    expect(page).toContain("<div className=\"flex flex-wrap items-end gap-3 print:hidden\">");
    expect(page).toContain("<p className=\"mb-4 hidden text-sm text-ink print:block\">{t(\"stats.print.line\"");
    expect(en["stats.print.line"]).toContain("{date}");
    // The bars are drawn as SVG shapes, which print without the browser's option for background colours.
    expect(chart).toContain("<rect x=\"0\" y=\"0\" width={widths[index]} height=\"4\" className=\"fill-ink\" />");
  });
});
