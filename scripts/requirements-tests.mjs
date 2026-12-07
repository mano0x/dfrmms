// One table that links every requirement to its tests: docs/requirements-tests.md.
//
// How the link is made: the title of a test begins with the identifier of
// the requirement it checks, for example "FR-REP-25: the page names who
// reads the messages". This script reads every requirement of
// docs/requirements.md and the title of every test in tests/unit and
// tests/api, and writes the table. It runs no test and reads no database.
//
//   npm run trace                 writes docs/requirements-tests.md
//   npm run trace:check           writes nothing; fails when the file is out of date
//   npm run trace -- FR-REP-25    lists the tests of one requirement
//
// A unit test (tests/unit/requirements-tests.test.ts) fails when the file is
// out of date, so the table cannot fall behind the tests.
import fs from "node:fs";
import path from "node:path";
import ts from "typescript";

export const REQUIREMENTS_FILE = "docs/requirements.md";
export const TABLE_FILE = "docs/requirements-tests.md";
export const TEST_FOLDERS = [
  { folder: "tests/unit", kind: "unit" },
  { folder: "tests/api", kind: "server" },
];

/** A numbered requirement: FR-07, FR-24.3, FR-REP-25, SEC-04, NFR-10. */
export const ID = /^(FR|SEC|NFR)(-[A-Z]+)?-[0-9]+(\.[0-9]+)?$/;
/** A group that has a prefix only: FR-V, FR-N. */
export const PREFIX = /^FR-[A-Z]+$/;

/** Groups whose tests carry no identifier: the files that hold them. */
export const FILES_OF_PREFIX = { "FR-N": ["neighbour"], "FR-F": ["sharing"] };

const STATES = [
  [/^Built/, "Built"],
  [/^Partly/, "Partly"],
  [/^To build/, "To build"],
  [/^Not verified/, "Not verified"],
  [/^(Replaced|Superseded)/, "Replaced"],
];
export const STATE_ORDER = ["Built", "Partly", "To build", "Not verified", "Replaced", "Other"];

/** The state word a cell begins with, or "Other" with its first words. */
export function stateOf(cell) {
  const text = cell.replace(/^\*\*/, "").trim();
  for (const [pattern, label] of STATES) if (pattern.test(text)) return { state: label, label };
  return { state: "Other", label: `Other: "${text.split(/\s+/).slice(0, 5).join(" ")} …"` };
}

/** A requirement in a few words, safe inside a table cell. */
export function shortText(text, max = 110) {
  const plain = text.replace(/\*\*/g, "").replace(/`/g, "").replace(/\s+/g, " ").trim();
  if (plain.length <= max) return plain;
  const cut = plain.slice(0, max);
  return `${cut.slice(0, cut.lastIndexOf(" "))} …`;
}

/** Every row of the requirements file that begins with an identifier or a prefix. */
export function parseRequirements(markdown) {
  const lines = markdown.replace(/\r\n/g, "\n").split("\n");
  const numbered = [];
  const prefixes = [];
  let header = [];
  for (let i = 0; i < lines.length; i += 1) {
    const line = lines[i];
    if (!line.startsWith("|")) continue;
    const cells = line.split("|").slice(1, -1).map((cell) => cell.trim());
    // The row above a line of dashes names the columns of its table.
    if (/^\|[-| :]+\|$/.test(lines[i + 1] ?? "")) {
      header = cells.map((cell) => cell.toLowerCase());
      continue;
    }
    const id = cells[0];
    if (!ID.test(id) && !PREFIX.test(id)) continue;
    const column = (...names) => header.findIndex((name) => names.some((wanted) => name.startsWith(wanted)));
    const textAt = column("requirement", "subject");
    const stateAt = column("state", "status");
    const text = cells[textAt > 0 ? textAt : 1] ?? "";
    const stateCell = stateAt > 0 ? cells[stateAt] ?? "" : cells.slice(1).find((cell) => stateOf(cell).state !== "Other") ?? "";
    const row = { id, text: shortText(text), ...stateOf(stateCell) };
    (ID.test(id) ? numbered : prefixes).push(row);
  }
  return { numbered, prefixes };
}

/** The titles of the tests of one file, read from its source with the TypeScript parser. */
export function titlesOf(sourceText, fileName = "file.test.ts") {
  const source = ts.createSourceFile(fileName, sourceText, ts.ScriptTarget.Latest, true);
  const titles = [];
  const groups = [];
  const visit = (node, depth) => {
    if (ts.isCallExpression(node)) {
      const callee = node.expression.getText(source);
      const first = node.arguments[0];
      const plain = first && (ts.isStringLiteral(first) || ts.isNoSubstitutionTemplateLiteral(first)) ? first.text : null;
      if (/^(it|test)(\.(skip|only|todo))?$/.test(callee)) titles.push(plain);
      else if (/^describe(\.(skip|only))?$/.test(callee) && depth === 0 && plain !== null) groups.push(plain);
      if (/^describe/.test(callee)) {
        ts.forEachChild(node, (child) => visit(child, depth + 1));
        return;
      }
    }
    ts.forEachChild(node, (child) => visit(child, depth));
  };
  visit(source, 0);
  return { titles, groups };
}

/** The identifiers a title begins with: "FR-PAY-08, FR-PAY-09: ..." gives two; a title without one gives none. */
export function idsOf(title) {
  if (typeof title !== "string") return [];
  const colon = title.indexOf(": ");
  if (colon < 0) return [];
  const parts = title.slice(0, colon).split(", ");
  return parts.every((part) => ID.test(part) || PREFIX.test(part)) ? parts : [];
}

/** Reads the tests of the repository: one entry for each test file. */
export function readTests(root = ".") {
  const files = [];
  for (const { folder, kind } of TEST_FOLDERS) {
    const names = fs.readdirSync(path.join(root, folder)).filter((name) => name.endsWith(".test.ts")).sort();
    for (const name of names) {
      const { titles, groups } = titlesOf(fs.readFileSync(path.join(root, folder, name), "utf8"), name);
      files.push({ kind, name: name.replace(/\.test\.ts$/, ""), titles, groups });
    }
  }
  return files;
}

/** Everything the table shows, counted from the requirements and the titles. */
export function trace(requirements, files) {
  const known = new Set([...requirements.numbered, ...requirements.prefixes].map((row) => row.id));
  const links = new Map();
  const unknown = new Map();
  const without = [];
  const totals = { unit: { tests: 0, files: 0, withId: 0 }, server: { tests: 0, files: 0, withId: 0 }, twoIds: 0, notPlain: 0 };
  for (const file of files) {
    totals[file.kind].files += 1;
    let none = 0;
    for (const title of file.titles) {
      totals[file.kind].tests += 1;
      if (title === null) totals.notPlain += 1;
      const ids = idsOf(title);
      if (ids.length === 0) {
        none += 1;
        continue;
      }
      totals[file.kind].withId += 1;
      if (ids.length > 1) totals.twoIds += 1;
      for (const id of ids) {
        if (!known.has(id)) unknown.set(id, (unknown.get(id) ?? 0) + 1);
        const link = links.get(id) ?? { unit: 0, server: 0, files: new Map(), titles: [] };
        link[file.kind] += 1;
        const perFile = link.files.get(file.name) ?? { unit: 0, server: 0 };
        perFile[file.kind] += 1;
        link.files.set(file.name, perFile);
        link.titles.push({ kind: file.kind, file: file.name, title });
        links.set(id, link);
      }
    }
    if (none > 0) without.push({ kind: file.kind, name: file.name, tests: none, all: file.titles.length, groups: file.groups });
  }
  return { links, unknown, without, totals };
}

const filesCell = (link) =>
  !link
    ? "–"
    : [...link.files]
        .map(([name, n]) => `${name} (${[n.unit ? `${n.unit} unit` : "", n.server ? `${n.server} server` : ""].filter(Boolean).join(", ")})`)
        .join("; ");

/** The whole document as text. It holds no date, so it changes only when a requirement or a test changes. */
export function buildDocument(requirements, files) {
  const { links, unknown, without, totals } = trace(requirements, files);
  const rows = requirements.numbered;
  const tested = (row) => links.has(row.id);
  const out = [];
  out.push("# Requirements and their tests");
  out.push("");
  out.push("**This file is written by a script. Do not edit it by hand.** Write it again");
  out.push("with `npm run trace` after a requirement or a test changes; a unit test");
  out.push("fails while it is out of date.");
  out.push("");
  out.push("How a requirement is linked to its tests: the title of a test begins with");
  out.push("the identifier of the requirement it checks, for example `FR-REP-25: the");
  out.push("page names who reads the messages`. The script");
  out.push("`scripts/requirements-tests.mjs` reads every requirement of");
  out.push("`docs/requirements.md` and the title of every test in `tests/unit` (unit");
  out.push("tests) and `tests/api` (server tests). It runs no test: whether the tests");
  out.push("pass, and when they were last run, is written in `docs/limitations.md`,");
  out.push("section 1. To list the tests of one requirement: `npm run trace -- FR-REP-25`.");
  out.push("");
  out.push("## 1. In numbers");
  out.push("");
  out.push(`- Requirements with a number: **${rows.length}**. A test carries the identifier of **${rows.filter(tested).length}** of them; **${rows.length - rows.filter(tested).length}** have no test with their identifier.`);
  out.push(`- Tests: **${totals.unit.tests + totals.server.tests}**. Unit tests: ${totals.unit.tests} in ${totals.unit.files} files, ${totals.unit.withId} with an identifier in the title. Server tests: ${totals.server.tests} in ${totals.server.files} files, ${totals.server.withId} with an identifier.`);
  out.push(`- ${totals.twoIds} tests carry two identifiers and are counted for both requirements.`);
  out.push(`- Identifiers in titles that the requirements file does not hold: ${unknown.size === 0 ? "none" : [...unknown].map(([id, n]) => `${id} (${n})`).join(", ")}.`);
  out.push("");
  out.push("| State | Requirements | With a test of their identifier | Without |");
  out.push("|---|---|---|---|");
  for (const state of STATE_ORDER) {
    const inState = rows.filter((row) => row.state === state);
    if (inState.length === 0) continue;
    out.push(`| ${state} | ${inState.length} | ${inState.filter(tested).length} | ${inState.length - inState.filter(tested).length} |`);
  }
  out.push(`| **All** | **${rows.length}** | **${rows.filter(tested).length}** | **${rows.length - rows.filter(tested).length}** |`);
  out.push("");
  const builtWithout = rows.filter((row) => row.state === "Built" && !tested(row)).map((row) => row.id);
  out.push(`Built requirements without a test of their identifier (${builtWithout.length}): ${builtWithout.join(", ") || "none"}.`);
  out.push("What this means is said in section 5.");
  out.push("");
  out.push("## 2. Every requirement");
  out.push("");
  out.push("In the order of `docs/requirements.md`. The requirement is shortened; its");
  out.push("full text and the note on its state are in that file.");
  out.push("");
  out.push("| ID | Requirement | State | Unit tests | Server tests | Test files |");
  out.push("|---|---|---|---|---|---|");
  for (const row of rows) {
    const link = links.get(row.id);
    out.push(`| ${row.id} | ${row.text} | ${row.label} | ${link?.unit ?? 0} | ${link?.server ?? 0} | ${filesCell(link)} |`);
  }
  out.push("");
  out.push("## 3. Groups that have a prefix only");
  out.push("");
  out.push("These groups are one line in `docs/requirements.md`; their requirements");
  out.push("are numbered in the document of their module, or not written yet.");
  out.push("");
  out.push("| Prefix | Subject | State | Unit tests | Server tests | Test files |");
  out.push("|---|---|---|---|---|---|");
  for (const row of requirements.prefixes) {
    const link = links.get(row.id);
    const named = FILES_OF_PREFIX[row.id];
    const inFiles = named ? files.filter((file) => named.includes(file.name)) : [];
    const count = (kind) => (named ? inFiles.filter((file) => file.kind === kind).reduce((sum, file) => sum + file.titles.length, 0) : link?.[kind] ?? 0);
    const where = named ? `${inFiles.map((file) => `${file.name} (${file.titles.length} ${file.kind})`).join("; ")}; most of these titles carry no identifier` : filesCell(link);
    out.push(`| ${row.id} | ${row.text} | ${row.label} | ${count("unit")} | ${count("server")} | ${where} |`);
  }
  out.push("");
  out.push("## 4. Tests without an identifier in the title");
  out.push("");
  out.push("These tests cannot be linked to one requirement by their title. The last");
  out.push("column gives the headings under which the file groups its tests.");
  out.push("");
  out.push("| File | Kind | Tests without an identifier | Of | Groups of tests in the file |");
  out.push("|---|---|---|---|---|");
  for (const file of without) out.push(`| ${file.name} | ${file.kind} | ${file.tests} | ${file.all} | ${file.groups.map((group) => shortText(group, 60)).join("; ") || "–"} |`);
  out.push(`| **All** | | **${without.reduce((sum, file) => sum + file.tests, 0)}** | | |`);
  out.push("");
  out.push("## 5. What this table shows, and what it does not");
  out.push("");
  out.push("- A test is linked to a requirement by its title only. That the test");
  out.push("  really checks the requirement was decided by whoever wrote the title;");
  out.push("  the script cannot judge it.");
  out.push("- A requirement with 0 and 0 has no test that carries its identifier. It");
  out.push("  can still be checked by a test without an identifier (section 4), or by");
  out.push("  a test that carries the identifier of a later requirement which took");
  out.push("  its place. The table does not show such links.");
  out.push("- The number of tests says nothing about how thorough they are.");
  out.push("- Server tests need the database and are started by hand. The table");
  out.push("  counts them from the code; it does not say when they last ran.");
  out.push("- A requirement that is \"To build\" has no test, as it should.");
  out.push("");
  return out.join("\n");
}

/** The tests of one requirement, for `npm run trace -- <identifier>`. */
export function listFor(id, requirements, files) {
  const link = trace(requirements, files).links.get(id);
  const row = [...requirements.numbered, ...requirements.prefixes].find((r) => r.id === id);
  const lines = [row ? `${row.id} (${row.label}): ${row.text}` : `${id}: not in ${REQUIREMENTS_FILE}`];
  if (!link) lines.push("No test carries this identifier.");
  else for (const t of link.titles) lines.push(`  ${t.kind.padEnd(6)} ${t.file}: ${t.title}`);
  return lines.join("\n");
}

if (process.argv[1]?.replace(/\\/g, "/").endsWith("scripts/requirements-tests.mjs")) {
  const requirements = parseRequirements(fs.readFileSync(REQUIREMENTS_FILE, "utf8"));
  const files = readTests(".");
  const args = process.argv.slice(2);
  const one = args.find((arg) => !arg.startsWith("--"));
  if (one) {
    console.log(listFor(one, requirements, files));
  } else {
    const text = buildDocument(requirements, files);
    const onDisk = fs.existsSync(TABLE_FILE) ? fs.readFileSync(TABLE_FILE, "utf8").replace(/\r\n/g, "\n") : "";
    if (args.includes("--check")) {
      if (onDisk !== text) {
        console.error(`${TABLE_FILE} is out of date. Run: npm run trace`);
        process.exit(1);
      }
      console.log(`${TABLE_FILE} is up to date.`);
    } else {
      if (onDisk !== text) fs.writeFileSync(TABLE_FILE, text);
      console.log(`${TABLE_FILE}: ${onDisk === text ? "already up to date" : "written"} (${requirements.numbered.length} requirements, ${files.reduce((sum, file) => sum + file.titles.length, 0)} tests).`);
    }
  }
}
