/**
 * The table that links every requirement to its tests
 * (docs/requirements-tests.md, written by scripts/requirements-tests.mjs;
 * Group B of the owner's order of 2026-12-07).
 *
 * The table is made from the titles of the tests. These tests check the
 * rules of the script, and they fail while the table on disk is out of
 * date, so it cannot fall behind the tests or the requirements.
 */
import { existsSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  FILES_OF_PREFIX,
  REQUIREMENTS_FILE,
  TABLE_FILE,
  buildDocument,
  idsOf,
  listFor,
  parseRequirements,
  readTests,
  shortText,
  stateOf,
  titlesOf,
  trace,
} from "../../scripts/requirements-tests.mjs";

const read = (path: string): string => readFileSync(path, "utf8").replace(/\r\n/g, "\n");
const requirements = parseRequirements(read(REQUIREMENTS_FILE));
const files = readTests(".");

describe("the table of requirements and their tests", () => {
  it("NFR-06: the table on disk is the one the script writes now (run \"npm run trace\" after a change)", () => {
    expect(read(TABLE_FILE)).toBe(buildDocument(requirements, files));
  });

  it("NFR-06: every identifier at the start of a test title is a requirement of the requirements file", () => {
    const { unknown, totals } = trace(requirements, files);
    expect([...unknown.keys()]).toEqual([]);
    // Every title is plain text, so the script can read it without running the test.
    expect(totals.notPlain).toBe(0);
  });

  it("NFR-06: no requirement number is used twice, and every requirement has a state the table can show", () => {
    const ids = requirements.numbered.map((row: { id: string }) => row.id);
    expect(ids.filter((id: string, i: number) => ids.indexOf(id) !== i)).toEqual([]);
    expect(ids.length).toBeGreaterThan(250);
    // Changed on purpose on 2026-12-09: until then one row, FR-UX-11, was worded in its own way ("Covered in a simple
    // form …") and this test allowed exactly that row. The row was read against the code and now begins with "Built",
    // so every state is one of the five words and no row may be "Other".
    const other = requirements.numbered.filter((row: { state: string }) => row.state === "Other").map((row: { id: string }) => row.id);
    expect(other).toEqual([]);
  });

  it("NFR-06: every test is counted once: with an identifier, or in the list of tests without one", () => {
    const { totals, without } = trace(requirements, files);
    const all = totals.unit.tests + totals.server.tests;
    const withoutId = without.reduce((sum: number, file: { tests: number }) => sum + file.tests, 0);
    expect(totals.unit.withId + totals.server.withId + withoutId).toBe(all);
    expect(all).toBe(files.reduce((sum: number, file: { titles: unknown[] }) => sum + file.titles.length, 0));
    expect(totals.unit.files).toBeGreaterThan(50);
    expect(totals.server.files).toBeGreaterThan(30);
    // A requirement that is still to build has no test.
    const { links } = trace(requirements, files);
    for (const row of requirements.numbered) if (row.state === "To build") expect(links.has(row.id), row.id).toBe(false);
  });

  it("NFR-06: identifiers are read from the start of a title: one, two, a group prefix, or none", () => {
    expect(idsOf("FR-REP-25: the page names who reads the messages")).toEqual(["FR-REP-25"]);
    expect(idsOf("FR-PAY-08, FR-PAY-09: a correction needs a reason")).toEqual(["FR-PAY-08", "FR-PAY-09"]);
    expect(idsOf("FR-24.3: a room number is unique in its dormitory")).toEqual(["FR-24.3"]);
    expect(idsOf("FR-V: nobody can declare that work has started")).toEqual(["FR-V"]);
    expect(idsOf("SEC-04: without signing in, nothing is shown")).toEqual(["SEC-04"]);
    // No identifier: plain words, an identifier later in the title, or something that only looks like one.
    expect(idsOf("lets a resident view only their own reports")).toEqual([]);
    expect(idsOf("the rule of FR-12: ten reports a day")).toEqual([]);
    expect(idsOf("FR-12 and more: ten reports a day")).toEqual([]);
    expect(idsOf("HTTP-404: not found")).toEqual([]);
    expect(idsOf(null)).toEqual([]);
  });

  it("NFR-06: the titles of a test file are read from its source, in groups or not, and a title that is not plain text is seen", () => {
    const source = [
      "describe(\"first group\", () => {",
      "  it(\"FR-01: signs in\", () => {});",
      "  describe(\"inside\", () => { it.skip(`FR-02: resets`, () => {}); });",
      "});",
      "test(\"plain words\", () => {});",
      "it(`made of ${parts}`, () => {});",
      "const it2 = submit(\"FR-03: not a test\");",
    ].join("\n");
    const { titles, groups } = titlesOf(source);
    expect(titles).toEqual(["FR-01: signs in", "FR-02: resets", "plain words", null]);
    expect(groups).toEqual(["first group"]);
  });

  it("NFR-06: a requirement is read with its text and its state from every kind of table of the requirements file", () => {
    const sample = [
      "| ID | Requirement | State | Module | Note |",
      "|----|----|----|----|----|",
      "| FR-01 | Sign in with **e-mail** and `password` | Built | | |",
      "| FR-06 | Second factor | To build | F2 | |",
      "",
      "| ID | Module (proposed) | Requirement | Status |",
      "|----|----|----|----|",
      "| FR-UX-22 | C1 | Notes beside every personal field | Partly. One note exists |",
      "| FR-UX-28 | U8 | Four cards | Replaced on 2026-11-30 by six cards |",
      "",
      "| ID | Requirement | Status |",
      "|---|---|---|",
      "| NFR-01 | A page is answered within 1 second | **Not verified** |",
      "| FR-UX-11 | Announcements | Covered in a simple form since 2026-12-02 |",
      "",
      "| Prefix | Module | Idea | Subject | State |",
      "|---|---|---|---|---|",
      "| FR-V | B3 | 2 | Visit verification | Built, API-tested |",
      "| Not a row | x | y | z | Built |",
    ].join("\n");
    const parsed = parseRequirements(sample);
    expect(parsed.numbered.map((row: { id: string; state: string }) => [row.id, row.state])).toEqual([
      ["FR-01", "Built"],
      ["FR-06", "To build"],
      ["FR-UX-22", "Partly"],
      ["FR-UX-28", "Replaced"],
      ["NFR-01", "Not verified"],
      ["FR-UX-11", "Other"],
    ]);
    expect(parsed.numbered[0].text).toBe("Sign in with e-mail and password");
    expect(parsed.numbered[2].text).toBe("Notes beside every personal field");
    expect(parsed.prefixes).toEqual([{ id: "FR-V", text: "Visit verification", state: "Built", label: "Built" }]);
    expect(stateOf("Built for the routes that exist").state).toBe("Built");
    expect(stateOf("Covered in a simple form since 2026-12-02 by the notices").label).toBe("Other: \"Covered in a simple form …\"");
    // A long requirement is cut at a word, and never in the middle of one.
    const long = shortText("word ".repeat(60));
    expect(long.length).toBeLessThanOrEqual(112);
    expect(long.endsWith(" …")).toBe(true);
  });

  it("NFR-06: the table names every requirement once, and the tests of one requirement can be listed", () => {
    const table = read(TABLE_FILE);
    for (const row of requirements.numbered) expect(table.split(`\n| ${row.id} | `).length - 1, row.id).toBe(1);
    for (const row of requirements.prefixes) expect(table.split(`\n| ${row.id} | `).length - 1, row.id).toBe(1);
    // Writing it twice gives the same text: it holds nothing that changes without a change of a requirement or a test.
    expect(buildDocument(requirements, files)).toBe(buildDocument(parseRequirements(read(REQUIREMENTS_FILE)), readTests(".")));
    const list = listFor("FR-REP-25", requirements, files);
    expect(list).toContain("FR-REP-25 (Built)");
    expect(list).toContain("unit   report-tracking: FR-REP-25: the page names who reads the messages, and the list is the server's rule");
    // Changed on purpose on 2026-12-09: the example was FR-06 (a second factor), which was built that day and has tests now.
    expect(listFor("FR-27", requirements, files)).toContain("No test carries this identifier.");
    expect(listFor("FR-999", requirements, files)).toContain("not in docs/requirements.md");
    // The two groups whose tests carry no identifier are linked by their files, and these files exist.
    for (const names of Object.values(FILES_OF_PREFIX) as string[][]) for (const name of names) expect(existsSync(`tests/unit/${name}.test.ts`), name).toBe(true);
  });
});
