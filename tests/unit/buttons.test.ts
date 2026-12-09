/**
 * FR-UX-39 (Group A of 2026-12-07): on every page, anything that does an
 * action looks like a button and is at least 44 px tall. Only a link to
 * another page looks like a link.
 *
 * The test reads every page and component with the TypeScript parser and
 * looks at each control: every <button>, every link, and every other element
 * that reacts to a click. It checks the class names, so it shows what the
 * source says, not what a browser draws; the pages were also measured in a
 * browser (docs/buttons.md).
 */
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";
import * as ts from "typescript";
import { describe, expect, it } from "vitest";

type Control = { where: string; tag: string; cls: string; full: string; href: string; role: string; onClick: boolean };

const files: string[] = [];
const walk = (dir: string) => {
  for (const name of readdirSync(dir)) {
    const full = join(dir, name);
    if (statSync(full).isDirectory()) walk(full);
    else if (full.endsWith(".tsx")) files.push(full.replace(/\\/g, "/"));
  }
};
walk("app");
walk("components");

/** Every control of the pages, with the constants of its file written out, so that `className={tabCls(on)}` can be read. */
const controls: Control[] = [];
for (const file of files) {
  const source = ts.createSourceFile(file, readFileSync(file, "utf8"), ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
  const constants = new Map<string, string>();
  const collect = (node: ts.Node) => {
    if (ts.isVariableDeclaration(node) && ts.isIdentifier(node.name) && node.initializer) constants.set(node.name.text, node.initializer.getText(source));
    ts.forEachChild(node, collect);
  };
  collect(source);
  const written = (expression: string, depth = 0): string => {
    let out = expression;
    for (const [name, value] of constants) {
      if (depth < 3 && value.length < 2000 && new RegExp(`\\b${name}\\b`).test(expression)) out += ` ${written(value, depth + 1)}`;
    }
    return out;
  };
  const visit = (node: ts.Node) => {
    if (ts.isJsxOpeningElement(node) || ts.isJsxSelfClosingElement(node)) {
      const tag = node.tagName.getText(source);
      const attributes = new Map<string, string>();
      for (const a of node.attributes.properties) if (ts.isJsxAttribute(a)) attributes.set(a.name.getText(source), a.initializer ? a.initializer.getText(source) : "true");
      if (tag === "button" || tag === "a" || tag === "Link" || tag === "summary" || attributes.has("onClick")) {
        const cls = attributes.get("className") ?? "";
        controls.push({
          where: `${file}:${source.getLineAndCharacterOfPosition(node.getStart(source)).line + 1}`,
          tag,
          cls,
          full: written(cls),
          href: attributes.get("href") ?? "",
          role: attributes.get("role") ?? "",
          onClick: attributes.has("onClick"),
        });
      }
    }
    ts.forEachChild(node, visit);
  };
  visit(source);
}

const SHARED = /\bbtn\.(primary|secondary|ghost|open)\b/;
const TALL = /\bmin-h-(11|12|14|16)\b/;
const buttons = controls.filter((c) => c.tag === "button");
const links = controls.filter((c) => c.tag === "a" || c.tag === "Link");

describe("buttons and links on every page", () => {
  it("FR-UX-39: the test finds the controls of every page", () => {
    expect(files.length).toBeGreaterThan(90);
    expect(buttons.length).toBeGreaterThan(220);
    expect(links.length).toBeGreaterThan(40);
  });

  it("FR-UX-39: every button is at least 44 px tall: it uses a shared button style or says so itself", () => {
    for (const b of buttons) expect(SHARED.test(b.full) || TALL.test(b.full), `${b.where} ${b.cls.slice(0, 80)}`).toBe(true);
  });

  it("FR-UX-39: every button looks like a button: a border or a filled background, and never underlined words", () => {
    for (const b of buttons) {
      expect(b.full, b.where).not.toMatch(/\bunderline\b/);
      // A line under a tab and a border that cannot be seen do not count as the border of a button.
      const look = b.full.replace(/\bborder-(transparent|b-\d)\b/g, "");
      expect(SHARED.test(look) || /\bborder(-\w+)*\b|\bbg-/.test(look), `${b.where} ${b.cls.slice(0, 80)}`).toBe(true);
    }
  });

  it("FR-UX-39: the four shared button styles are at least 44 px tall and have a border or a filled background", () => {
    const ui = readFileSync("components/ui.tsx", "utf8");
    const styles = ui.slice(ui.indexOf("export const btn = {"), ui.indexOf("};", ui.indexOf("export const btn = {")));
    const lines = styles.split(/\r?\n/).filter((line) => line.trim().startsWith("\"inline-flex"));
    expect(lines).toHaveLength(4);
    for (const line of lines) {
      expect(line).toContain("min-h-11");
      expect(line).toMatch(/ border | bg-brand /);
      expect(line).not.toContain("underline");
    }
    // Added on 2026-12-09 (the owner asked for outline buttons that can be seen better): the two outline styles have
    // a dark grey border, black words and a white fill; the light grey of a dividing line is not the border of a button.
    const outline = lines.filter((line) => !line.includes(" bg-brand ") && !line.includes("text-left"));
    expect(outline).toHaveLength(2);
    for (const line of outline) {
      expect(line).toContain(" border border-muted bg-surface ");
      expect(line).toContain(" text-ink ");
      expect(line).toContain(" hover:border-ink ");
      expect(line).not.toMatch(/ border-line | text-ink-2 /);
    }
  });

  it("FR-UX-39: nothing but a button, a link or a field reacts to a click, except the grey area behind a box, which closes it", () => {
    const others = controls.filter((c) => c.onClick && c.tag !== "button" && c.tag !== "a" && c.tag !== "Link");
    for (const c of others) expect(["\"presentation\"", "\"dialog\""], `${c.where} <${c.tag}>`).toContain(c.role);
  });

  it("FR-UX-39: a link always leads to an address, and never only runs an action", () => {
    for (const l of links) {
      expect(l.href, l.where).not.toBe("");
      expect(l.href, l.where).not.toBe("\"#\"");
    }
    // An action is never dressed as a link: no <summary>, and no button with the words of a link.
    expect(controls.filter((c) => c.tag === "summary")).toHaveLength(0);
  });

  it("FR-UX-39: a link in words is at least 44 px tall; a link around a picture is as tall as the picture", () => {
    for (const l of links) {
      const aroundPicture = /photoUrl\(|itemPhotoUrl\(/.test(l.href);
      expect(aroundPicture || SHARED.test(l.full) || TALL.test(l.full), `${l.where} ${l.cls.slice(0, 80)}`).toBe(true);
    }
  });

  it("FR-UX-39: the button of a file field is at least 44 px tall", () => {
    const free = readFileSync("app/student/free/screen.tsx", "utf8");
    expect(free).toContain("file:min-h-11");
    // The other file field of the application is a whole box of its own (components/ui.tsx, FilePicker).
    const ui = readFileSync("components/ui.tsx", "utf8");
    expect(ui.slice(ui.indexOf("export function FilePicker"))).toContain("px-4 py-4");
  });
});
