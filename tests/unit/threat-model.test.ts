/**
 * The threat model (docs/threat-model.md; Group B of the owner's order of
 * 2026-12-07, item 5).
 *
 * The document names, for every threat, a requirement and one automated
 * test. These tests keep those names true: a requirement that is renamed,
 * a test that is removed or a number that no longer fits makes them fail.
 * They do not check that a measure is good enough; a person has to judge
 * that.
 */
import { existsSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { REQUIREMENTS_FILE, parseRequirements, readTests } from "../../scripts/requirements-tests.mjs";

const FILE = "docs/threat-model.md";
const STATES = ["Covered", "Partly", "Open"];
const KINDS = ["S", "T", "R", "I", "D", "E"];

const read = (path: string): string => readFileSync(path, "utf8").replace(/\r\n/g, "\n");
const text = read(FILE);
const lines = text.split("\n");
/** The lines of one numbered section, without its heading. */
const section = (number: number): string[] => {
  const start = lines.findIndex((line) => line.startsWith(`## ${number}. `));
  const end = lines.findIndex((line, i) => i > start && line.startsWith("## "));
  return start < 0 ? [] : lines.slice(start + 1, end < 0 ? lines.length : end);
};
const cellsOf = (line: string): string[] => line.split(" | ").map((cell) => cell.replace(/^\| ?| ?\|$/g, "").trim());

type Threat = { id: string; threat: string; kinds: string[]; measure: string; ids: string[]; test: string; state: string };
const threats: Threat[] = section(5)
  .filter((line) => /^\| T-\d\d \| /.test(line))
  .map((line) => {
    const [id, threat, kind, measure, ids, test, state] = cellsOf(line);
    return { id, threat, kinds: kind.split(", "), measure, ids: ids.split(", "), test, state };
  });

const requirements = parseRequirements(read(REQUIREMENTS_FILE));
const known = new Map<string, string>([...requirements.numbered, ...requirements.prefixes].map((row: { id: string; state: string }) => [row.id, row.state]));
const tests = readTests(".") as { kind: string; name: string; titles: (string | null)[] }[];
/** The titles of one test file, by its path. */
const titlesIn = (path: string): (string | null)[] | null => {
  const match = /^tests\/(unit|api)\/([\w-]+)\.test\.ts$/.exec(path);
  const kind = match?.[1] === "api" ? "server" : "unit";
  return match ? tests.find((file) => file.kind === kind && file.name === match[2])?.titles ?? null : null;
};

describe("the threat model", () => {
  it("NFR-06: the threats are numbered without a gap, and each has a kind, a measure and one of the three states", () => {
    expect(threats.length).toBeGreaterThanOrEqual(40);
    threats.forEach((threat, i) => {
      expect(threat.id).toBe(`T-${String(i + 1).padStart(2, "0")}`);
      expect(threat.threat.length, threat.id).toBeGreaterThan(20);
      expect(threat.measure.length, threat.id).toBeGreaterThan(6);
      for (const kind of threat.kinds) expect(KINDS, `${threat.id}: ${kind}`).toContain(kind);
      expect(STATES, threat.id).toContain(threat.state);
    });
  });

  it("NFR-06: every requirement that the threat model names is a requirement of the requirements file", () => {
    for (const threat of threats) for (const id of threat.ids) expect(known.has(id), `${threat.id}: ${id}`).toBe(true);
    // Also the ones in the table of what is left open.
    for (const id of section(6).join("\n").match(/\b(?:FR|SEC|NFR)(?:-[A-Z]+)?-\d+\b/g) ?? []) expect(known.has(id), id).toBe(true);
  });

  it("NFR-06: every test that the threat model names exists, with that title word for word, and a threat that is \"covered\" names one", () => {
    for (const threat of threats) {
      if (threat.test === "–") {
        // Only a threat that is not fully covered may stand without a test.
        expect(threat.state, threat.id).not.toBe("Covered");
        continue;
      }
      const match = /^`(tests\/[\w/.-]+)`: (.+)$/.exec(threat.test);
      expect(match, `${threat.id}: ${threat.test}`).not.toBeNull();
      const titles = titlesIn(match![1]);
      expect(titles, `${threat.id}: ${match![1]}`).not.toBeNull();
      expect(titles, `${threat.id}: ${match![2]}`).toContain(match![2]);
    }
  });

  it("NFR-06: a threat that is only partly covered says what the gap is, and every file of the code it names exists", () => {
    for (const threat of threats) {
      if (threat.state === "Partly") expect(threat.measure, threat.id).toContain("**Gap:**");
      if (threat.state === "Open") expect(threat.measure, threat.id).toMatch(/^Nothing/);
      for (const [, path] of threat.measure.matchAll(/`((?:lib|app|scripts|\.github)\/[^`]+\.[a-z]+)`/g)) expect(existsSync(path), `${threat.id}: ${path}`).toBe(true);
    }
  });

  it("NFR-06: the numbers of the threat model are counted from its own table", () => {
    // The file with the security headers is named without a folder.
    expect(existsSync("next.config.ts")).toBe(true);
    const count = (state: string): number => threats.filter((threat) => threat.state === state).length;
    expect(text).toContain(`${threats.length} threats: ${count("Covered")} covered, ${count("Partly")} partly, ${count("Open")} open.`);
  });

  it("SEC-04: every security requirement stands beside at least one threat, and each one that is not fully built is in the table of what is left open", () => {
    const named = new Set(threats.flatMap((threat) => threat.ids));
    const open = section(6).join("\n");
    const security = requirements.numbered.filter((row: { id: string }) => row.id.startsWith("SEC-"));
    expect(security.length).toBeGreaterThanOrEqual(19);
    for (const row of security) {
      expect(named.has(row.id), row.id).toBe(true);
      if (row.state !== "Built") expect(open, row.id).toContain(row.id);
    }
    // SEC-16 is built for students only; the document must not pass over that.
    expect(open).toContain("SEC-16");
    // Every threat that is partly covered or open is taken up in the table of what is left open.
    for (const threat of threats) if (threat.state !== "Covered") expect(open, threat.id).toContain(threat.id);
  });

  it("NFR-06: every threat is placed in one of the ten groups of the OWASP list, and no group names a threat that does not exist", () => {
    const groups = section(7).filter((line) => /^\| A\d\d /.test(line));
    expect(groups.length).toBe(10);
    const placed = groups.flatMap((line) => cellsOf(line)[1].split(", "));
    const ids = new Set(threats.map((threat) => threat.id));
    for (const id of placed) expect(ids.has(id), id).toBe(true);
    for (const threat of threats) expect(placed, threat.id).toContain(threat.id);
  });

  it("SEC-15: the threat model holds no secret, no address of a person and no name of a real account", () => {
    expect(text.match(/[\w.+-]+@[\w-]+\.[\w.-]+/g) ?? []).toEqual([]);
    expect(text).not.toMatch(/(API_KEY|SECRET|PASSWORD|ENCRYPTION_KEY|HASH_KEY)\s*[=:]/);
    // It says who made it and that nobody reviewed it.
    expect(text.replace(/\s+/g, " ")).toContain("No independent person has reviewed it, and no penetration test was done.");
  });
});
