/**
 * The user guides of the five roles (docs/user-guide; Group B of the
 * owner's order of 2026-12-07, item 4).
 *
 * A guide repeats the steps of the manual inside the system and adds a test
 * checklist. These tests keep the two the same, so a guide cannot describe
 * a button or a step that the system does not have, and they check that
 * every row of a checklist can be traced to a requirement with a test.
 */
import { existsSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { MANUAL_ROLES, manualIn } from "../../lib/manual";
import { homeOf, mayOpen, ownerOf, type Role } from "../../lib/roles";
import { FILES_OF_PREFIX, REQUIREMENTS_FILE, parseRequirements, readTests, trace } from "../../scripts/requirements-tests.mjs";

const FOLDER = "docs/user-guide";
/** The file of each role. The administrator's guide carries the whole word. */
const FILE: Record<Role, string> = { student: "student", technician: "technician", warden: "warden", cleaner: "cleaner", admin: "administrator" };
const SECTIONS = [
  /^## 1\. What an? \w+ can do$/,
  /^## 2\. What an? \w+ cannot do$/,
  /^## 3\. Before you start \(the same for every role\)$/,
  /^## 4\. Your tasks, step by step$/,
  /^## 5\. Test checklist$/,
  /^## 6\. Known limits$/,
];
const COLUMNS = "| No. | Do this | You should see | Requirement | Stores | OK? |";
const STORES = ["nothing", "log", "test", "stays"];

const read = (path: string): string => readFileSync(path, "utf8").replace(/\r\n/g, "\n");
const guide = (role: Role): string => read(`${FOLDER}/${FILE[role]}.md`);
/** The lines of one numbered section, without its heading. */
const section = (text: string, number: number): string[] => {
  const lines = text.split("\n");
  const start = lines.findIndex((line) => line.startsWith(`## ${number}. `));
  const end = lines.findIndex((line, i) => i > start && line.startsWith("## "));
  return start < 0 ? [] : lines.slice(start + 1, end < 0 ? lines.length : end);
};
/** The tasks of a section: every "### title" with the numbered steps under it. */
const tasksOf = (lines: string[]): { title: string; steps: string[] }[] => {
  const tasks: { title: string; steps: string[] }[] = [];
  for (const line of lines) {
    if (line.startsWith("### ")) tasks.push({ title: line.slice(4), steps: [] });
    const step = /^\d+\. (.+)$/.exec(line);
    if (step && tasks.length) tasks[tasks.length - 1].steps.push(step[1]);
  }
  return tasks;
};
type Row = { number: number; doThis: string; see: string; ids: string[]; stores: string; line: string };
/** The rows of the checklist of a guide. */
const rowsOf = (text: string): Row[] =>
  section(text, 5)
    .filter((line) => /^\| \d+ \| /.test(line))
    .map((line) => {
      const cells = line.split(" | ").map((cell) => cell.replace(/^\| ?| ?\|$/g, "").trim());
      return { number: Number(cells[0]), doThis: cells[1], see: cells[2], ids: cells[3].split(", "), stores: cells[4], line };
    });
/** Every page address a text names in code marks, such as `/admin`. */
const pagesIn = (text: string): string[] => [...text.matchAll(/`(\/[a-z/-]*)`/g)].map((match) => match[1]);

const manual = manualIn();
const requirements = parseRequirements(read(REQUIREMENTS_FILE));
const { links } = trace(requirements, readTests("."));
const known = new Set([...requirements.numbered, ...requirements.prefixes].map((row: { id: string }) => row.id));
const hasTest = (id: string): boolean => links.has(id) || id in FILES_OF_PREFIX;

describe("the user guides of the five roles", () => {
  it("FR-UX-37: every role of the manual has a guide with the same six sections, and the list of guides names each one", () => {
    const list = read(`${FOLDER}/README.md`);
    for (const role of MANUAL_ROLES) {
      expect(existsSync(`${FOLDER}/${FILE[role]}.md`), role).toBe(true);
      const headings = guide(role).split("\n").filter((line) => line.startsWith("## "));
      expect(headings.length, role).toBe(SECTIONS.length);
      headings.forEach((heading, i) => expect(heading, role).toMatch(SECTIONS[i]));
      // The list of guides links the file and names the first page of the role.
      expect(list, role).toContain(`(${FILE[role]}.md)`);
      expect(list, role).toContain(`(\`${homeOf(role)}\`)`);
    }
  });

  it("FR-UX-37: the steps of a guide are the steps of the manual, word for word and in the same order", () => {
    const partOf = (id: string) => manual.find((part) => part.id === id)!.tasks.map((task) => ({ title: task.title, steps: task.steps }));
    for (const role of MANUAL_ROLES) {
      const text = guide(role);
      // Section 3 is the part for everybody; section 4 is the part of the role. Nothing is left out and nothing is added.
      expect(tasksOf(section(text, 3)), role).toEqual(partOf("start"));
      expect(tasksOf(section(text, 4)), role).toEqual(partOf(role));
    }
  });

  it("FR-UX-37: every guide has a test checklist with the same columns, numbered rows and a known word for what a row stores", () => {
    for (const role of MANUAL_ROLES) {
      const text = guide(role);
      expect(section(text, 5), role).toContain(COLUMNS);
      // The checklist says who tested, and that nobody has run it yet: a box that was never ticked must not look ticked.
      expect(text, role).toContain("Tested by: ____________");
      expect(text, role).toContain("Nobody has run this checklist by hand yet.");
      const rows = rowsOf(text);
      expect(rows.length, role).toBeGreaterThanOrEqual(10);
      rows.forEach((row, i) => {
        expect(row.number, `${role} row ${i + 1}`).toBe(i + 1);
        expect(row.doThis.length, `${role} row ${row.number}`).toBeGreaterThan(10);
        expect(row.see.length, `${role} row ${row.number}`).toBeGreaterThan(10);
        expect(STORES, `${role} row ${row.number}`).toContain(row.stores);
        // The last column is empty: the tester fills it in.
        expect(row.line.endsWith("| |"), `${role} row ${row.number}`).toBe(true);
      });
    }
  });

  it("FR-UX-37: every row of a checklist names requirements of the requirements file, and at least one of them has an automated test", () => {
    for (const role of MANUAL_ROLES) {
      for (const row of rowsOf(guide(role))) {
        for (const id of row.ids) expect(known.has(id), `${role} row ${row.number}: ${id}`).toBe(true);
        expect(row.ids.some(hasTest), `${role} row ${row.number}: ${row.ids.join(", ")}`).toBe(true);
      }
    }
  });

  it("FR-RO-04: a page that a checklist says is refused is refused by the rule of the server, and every other page it names is the role's own", () => {
    for (const role of MANUAL_ROLES) {
      const rows = rowsOf(guide(role));
      const refused = new Set<string>();
      for (const row of rows) {
        for (const page of pagesIn(row.doThis)) {
          // A made-up address would prove nothing: every address is a page of the system.
          expect(ownerOf(page), `${role}: ${page}`).not.toBeNull();
          if (mayOpen(role, page)) {
            // The role's own first page is named only for the check after signing out.
            expect(page, `${role} row ${row.number}`).toBe(homeOf(role));
            expect(mayOpen(null, page), `${role} row ${row.number}`).toBe(false);
            expect(row.doThis, `${role} row ${row.number}`).toContain("Sign out");
          } else {
            refused.add(page);
            expect(row.see, `${role} row ${row.number}`).toContain("you are back on");
          }
        }
      }
      // Every checklist tries at least two pages of other roles.
      expect(refused.size, role).toBeGreaterThanOrEqual(2);
    }
  });

  it("SEC-15: no guide holds a password or a real person's address: the test accounts are named, their password is only pointed to", () => {
    const files = ["README", ...MANUAL_ROLES.map((role) => FILE[role])].map((name) => read(`${FOLDER}/${name}.md`));
    for (const text of files) {
      // Every e-mail address is a made-up one of the reserved example domain.
      for (const address of text.match(/[\w.+-]+@[\w-]+\.[\w.-]+/g) ?? []) expect(address.endsWith("@example.com"), address).toBe(true);
      // The setting that holds the test password is named at most; a value never follows it.
      expect(text).not.toMatch(/TEST_USER_PASSWORD\s*[=:]/);
      expect(text).not.toMatch(/password (is|was):? ["'`]/i);
    }
    // The list of guides says where the password is kept and that it is in no document.
    expect(files[0]).toContain("The password is not in this document, and in no other document.");
  });
});
