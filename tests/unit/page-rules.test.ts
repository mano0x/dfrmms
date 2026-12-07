import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

/**
 * Two rules for every page (docs/dfrmms-upgrade.md, Part 2) that can be
 * checked from the shared styles: text contrast of at least 4.5:1, and
 * controls at least 44 px tall. These tests check the shared colours and
 * the shared control styles; they do not look at every page.
 */
const css = readFileSync("app/globals.css", "utf8");
const colour = (name: string): string => {
  const found = css.match(new RegExp(`--${name}:\\s*(#[0-9a-fA-F]{6});`));
  if (!found) throw new Error(`colour --${name} not found`);
  return found[1];
};

/** Relative luminance and contrast ratio as defined by WCAG 2.2. */
const luminance = (hex: string): number => {
  const [r, g, b] = [1, 3, 5].map((at) => parseInt(hex.slice(at, at + 2), 16) / 255).map((c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
const contrast = (a: string, b: string): number => {
  const [light, dark] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (light + 0.05) / (dark + 0.05);
};

describe("text contrast", () => {
  it("NFR-03: the contrast formula gives the known values for black on white and for equal colours", () => {
    expect(contrast("#000000", "#ffffff")).toBeCloseTo(21, 5);
    expect(contrast("#777777", "#777777")).toBeCloseTo(1, 5);
  });
  it("NFR-03: every text colour has a contrast of at least 4.5 to 1 on every background it is used on", () => {
    for (const text of ["ink", "ink-2", "muted", "brand-ink"]) {
      for (const background of ["bg", "surface", "surface-2", "brand-soft"]) {
        expect(contrast(colour(text), colour(background)), `${text} on ${background}`).toBeGreaterThanOrEqual(4.5);
      }
    }
  });
  it("NFR-03: text on a filled button or label has a contrast of at least 4.5 to 1", () => {
    expect(contrast(colour("on-brand"), colour("brand"))).toBeGreaterThanOrEqual(4.5);
    expect(contrast(colour("on-brand"), colour("brand-hover"))).toBeGreaterThanOrEqual(4.5);
    expect(contrast(colour("on-brand"), colour("ink"))).toBeGreaterThanOrEqual(4.5);
  });
  it("NFR-03: the hint text inside a field is not made paler than the grey text colour", () => {
    expect(readFileSync("components/ui.tsx", "utf8")).not.toMatch(/placeholder:text-muted\/\d/);
  });
  it("NFR-03: the page stays black, white and grey: every colour of the design is a grey", () => {
    const hexes = [...css.slice(css.indexOf(":root"), css.indexOf("}", css.indexOf(":root"))).matchAll(/#([0-9a-fA-F]{6})\b/g)].map((m) => m[1].toLowerCase());
    expect(hexes.length).toBeGreaterThan(8);
    for (const hex of hexes) expect(hex.slice(0, 2) === hex.slice(2, 4) && hex.slice(2, 4) === hex.slice(4, 6), `#${hex}`).toBe(true);
  });
});

describe("the size of controls", () => {
  const ui = readFileSync("components/ui.tsx", "utf8");

  it("NFR-04: every shared button style is at least 44 px tall", () => {
    const styles = ui.slice(ui.indexOf("export const btn = {"), ui.indexOf("};", ui.indexOf("export const btn = {")));
    const lines = styles.split(/\r?\n/).filter((line) => line.trim().startsWith("\"inline-flex"));
    // Changed on purpose on 2026-12-07 (FR-UX-39): a fourth shared style, "open", for a title that opens its details.
    expect(lines).toHaveLength(4);
    for (const line of lines) expect(line).toContain("min-h-11");
  });
  it("NFR-04: text fields and lists are at least 44 px tall", () => {
    expect(ui.slice(ui.indexOf("export const inputCls"), ui.indexOf("export const selectCls"))).toContain("min-h-11");
  });
  it("NFR-04: the tabs inside a page are at least 44 px tall", () => {
    const tabs = ui.slice(ui.indexOf("export function Tabs"), ui.indexOf("export function Field"));
    expect(tabs).toContain("inline-flex min-h-11 shrink-0");
  });
  it("NFR-04: the tabs and the language buttons are at least 44 px tall", () => {
    expect(readFileSync("components/SectionNav.tsx", "utf8")).toContain("inline-flex min-h-11");
    expect(readFileSync("components/LanguageSwitch.tsx", "utf8")).toContain("min-h-11 min-w-11");
  });
});
