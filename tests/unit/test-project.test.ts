import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { PROJECT_TAG_LENGTH, projectTag, sameProjectVerdict } from "../../lib/project-tag";
import {
  SECRET_MAKERS, TEST_BASE_URL, TEST_DIST_DIR, TEST_ENV_NAMES, TEST_ENV_REQUIRED, buildTestEnv, isTestAddress, portOf,
  refusalForAccounts, refusalForTestProject, refusalForTestServer, updateTestEnv, valueIn,
} from "../../scripts/test-project.mjs";

/**
 * A separate Appwrite project for tests (item 23 of the order of
 * 2026-12-07; NFR-11). Only the rules are tested here: no project is
 * contacted. The made-up project IDs below belong to nobody.
 */
const read = (path: string): string => readFileSync(path, "utf8").replace(/\r\n/g, "\n");
const LIVE = "liveproject0001";
const TEST = "testproject0002";

describe("the mark of the project a server works on", () => {
  it("NFR-11: the same project gives the same mark, another project another one, and the mark is not the ID", () => {
    expect(projectTag(LIVE)).toBe(projectTag(` ${LIVE} `));
    expect(projectTag(LIVE)).not.toBe(projectTag(TEST));
    expect(projectTag(LIVE)).toMatch(new RegExp(`^[0-9a-f]{${PROJECT_TAG_LENGTH}}$`));
    expect(projectTag(LIVE)).not.toContain(LIVE);
    expect(projectTag("")).toBeNull();
    expect(projectTag(undefined)).toBeNull();
  });
  it("NFR-11: a test run starts only when the server works on the project of the run's own settings", () => {
    const base = "http://localhost:3100";
    expect(sameProjectVerdict(TEST, { projectTag: projectTag(TEST) }, base)).toEqual({ ok: true });
    const other = sameProjectVerdict(TEST, { projectTag: projectTag(LIVE) }, base);
    expect(other.ok).toBe(false);
    expect(other.ok === false && other.message).toContain("DIFFERENT Appwrite project");
    expect(other.ok === false && other.message).toContain("Nothing was run");
  });
  it("NFR-11: a run does not start when the server does not answer, gives no mark, or the settings name no project", () => {
    const base = "http://localhost:3100";
    for (const answer of [null, undefined, "text", {}, { projectTag: null }, { projectTag: "" }, { projectTag: 12 }]) {
      expect(sameProjectVerdict(TEST, answer, base).ok, JSON.stringify(answer)).toBe(false);
    }
    expect(sameProjectVerdict("", { projectTag: projectTag(TEST) }, base).ok).toBe(false);
    expect(sameProjectVerdict(undefined, { projectTag: projectTag(TEST) }, base).ok).toBe(false);
  });
  it("NFR-11: the address of the mark reads nothing but the project ID and needs no key", () => {
    const route = read("app/api/health/project/route.ts");
    const code = route.split("\n").filter((line) => !line.trim().startsWith("*") && !line.trim().startsWith("/**")).join("\n");
    expect(code).toContain("ok({ projectTag: projectTag(APPWRITE_PROJECT_ID) })");
    expect(code).not.toMatch(/process\.env|adminServices|tablesDB|cookies/);
  });
  it("NFR-11: the test runner asks for the mark before the first test and starts neither the tests nor the clean-up when it is wrong", () => {
    const runner = read("scripts/run-api-tests.mjs");
    const check = runner.indexOf("sameProjectVerdict(process.env.NEXT_PUBLIC_APPWRITE_PROJECT_ID");
    const exit = runner.indexOf("process.exit(2)");
    expect(check).toBeGreaterThan(0);
    expect(exit).toBeGreaterThan(check);
    expect(runner.indexOf("spawnSync(")).toBeGreaterThan(exit);
    expect(runner.indexOf("cleanUpAfterTests()")).toBeGreaterThan(exit);
    // A test file that is started directly is checked as well.
    const helpers = read("tests/api/helpers.ts");
    expect(helpers).toContain("if (!verdict.ok) throw new Error(verdict.message);");
  });
});

describe("the settings of the test project", () => {
  it("NFR-11: the project of the live site is never accepted as the test project", () => {
    expect(refusalForTestProject(LIVE, LIVE)).toContain("LIVE site");
    expect(refusalForTestProject(` ${LIVE} `, LIVE)).toContain("LIVE site");
    expect(refusalForTestProject(TEST, LIVE)).toBeNull();
    expect(refusalForTestProject("", LIVE)).toBe("No project ID was entered.");
    expect(refusalForTestProject("has spaces in it", LIVE)).toContain("does not look like a project ID");
  });
  it("NFR-11: a project that holds a sign-in account of a person is not a test project", () => {
    expect(isTestAddress("dfrmms.test.admin@example.com")).toBe(true);
    expect(isTestAddress("somebody@university.example")).toBe(false);
    expect(refusalForAccounts([])).toBeNull();
    expect(refusalForAccounts(["dfrmms.test.admin@example.com", "dfrmms.stutest.1@example.com"])).toBeNull();
    expect(refusalForAccounts(["dfrmms.test.admin@example.com", "somebody@university.example"])).toContain("1 sign-in account that is not a test account");
  });
  it("NFR-11: a new settings file holds every name, the test project and its own secrets, made at random", () => {
    const text = buildTestEnv({ projectId: TEST, apiKey: "made-up-key" });
    for (const name of TEST_ENV_NAMES) expect(text, name).toMatch(new RegExp(`^${name}=`, "m"));
    expect(valueIn(text, "NEXT_PUBLIC_APPWRITE_PROJECT_ID")).toBe(TEST);
    expect(valueIn(text, "TEST_BASE_URL")).toBe(TEST_BASE_URL);
    expect(valueIn(text, "DFRMMS_DIST_DIR")).toBe(TEST_DIST_DIR);
    for (const name of Object.keys(SECRET_MAKERS)) expect(valueIn(text, name).length, name).toBeGreaterThanOrEqual(24);
    // Made anew each time: two files never share a secret.
    const again = buildTestEnv({ projectId: TEST, apiKey: "made-up-key" });
    for (const name of Object.keys(SECRET_MAKERS)) expect(valueIn(again, name), name).not.toBe(valueIn(text, name));
    // The password of the test accounts passes the rule for passwords (at least 8 characters).
    expect(valueIn(text, "TEST_USER_PASSWORD").length).toBeGreaterThanOrEqual(8);
  });
  it("NFR-11: an existing settings file gets another project and key, and keeps its secrets", () => {
    const first = buildTestEnv({ projectId: TEST, apiKey: "made-up-key" });
    const next = updateTestEnv(first, { projectId: "testproject0003", apiKey: "another-made-up-key" });
    expect(valueIn(next, "NEXT_PUBLIC_APPWRITE_PROJECT_ID")).toBe("testproject0003");
    expect(valueIn(next, "APPWRITE_API_KEY")).toBe("another-made-up-key");
    for (const name of Object.keys(SECRET_MAKERS)) expect(valueIn(next, name), name).toBe(valueIn(first, name));
    // An older file without some lines is completed.
    const old = updateTestEnv("NEXT_PUBLIC_APPWRITE_PROJECT_ID=x\nAPPWRITE_API_KEY=y\n", { projectId: TEST, apiKey: "made-up-key" });
    for (const name of TEST_ENV_NAMES) expect(old, name).toMatch(new RegExp(`^${name}=`, "m"));
    expect(valueIn(old, "DFRMMS_DIST_DIR")).toBe(TEST_DIST_DIR);
  });
  it("NFR-11: the commands that write the settings never print a secret", () => {
    const script = read("scripts/test-project-env.mjs");
    const prints = [...script.matchAll(/console\.(?:log|error)\(([^\n]*)/g)].map((m) => m[1]);
    expect(prints.length).toBeGreaterThan(5);
    // The key is only ever printed as a number of characters; no secret of the file is printed.
    for (const line of prints) expect(line).not.toMatch(/\$\{key\}|apiKey|SECRET_MAKERS|valueIn\(|TEST_USER_PASSWORD/);
    expect(script).toContain("rl._writeToOutput = () => {}; // do not echo the key");
  });
});

describe("the local server for tests", () => {
  const good = (): Record<string, string | undefined> => Object.fromEntries(TEST_ENV_NAMES.map((name) => [name, valueIn(buildTestEnv({ projectId: TEST, apiKey: "made-up-key" }), name)]));

  it("NFR-11: it starts with complete settings of another project", () => {
    expect(refusalForTestServer(good(), LIVE)).toBeNull();
    expect(refusalForTestServer(good(), "")).toBeNull(); // a computer without .env.local
  });
  it("NFR-11: it does not start when the settings name the project of the live site", () => {
    expect(refusalForTestServer({ ...good(), NEXT_PUBLIC_APPWRITE_PROJECT_ID: LIVE }, LIVE)).toContain("LIVE site");
  });
  it("NFR-11: it does not start when a name is missing, because the value of the live site would be used", () => {
    for (const name of TEST_ENV_REQUIRED) {
      const env = good();
      env[name] = "";
      expect(refusalForTestServer(env, LIVE), name).toContain(name);
    }
    for (const name of TEST_ENV_NAMES.filter((n) => !TEST_ENV_REQUIRED.includes(n))) {
      const env = good();
      delete env[name];
      expect(refusalForTestServer(env, LIVE), name).toContain("the value of the live site would be used");
      // Present but empty is fine.
      expect(refusalForTestServer({ ...good(), [name]: "" }, LIVE), name).toBeNull();
    }
  });
  it("NFR-11: it builds into its own folder, and the site accepts only that one other folder", () => {
    expect(refusalForTestServer({ ...good(), DFRMMS_DIST_DIR: ".next" }, LIVE)).toContain(TEST_DIST_DIR);
    const config = read("next.config.ts");
    // Changed on purpose on 2026-12-11: the usual server no longer names ".next" (that made the development server watch its own
    // log file and reload the page several times a second); only the folder for tests is named.
    expect(config).toContain(`const distDir = process.env.DFRMMS_DIST_DIR === "${TEST_DIST_DIR}" ? "${TEST_DIST_DIR}" : undefined;`);
    expect(config).toContain("...(distDir ? { distDir } : {}),");
    expect(read(".gitignore")).toContain(`/${TEST_DIST_DIR}/`);
    expect(portOf(TEST_BASE_URL)).toBe(3100);
    expect(portOf("not an address")).toBe(3100);
  });
  it("NFR-11: every command for the test project reads the second settings file, never the one of the live site", () => {
    const scripts = JSON.parse(read("package.json")).scripts as Record<string, string>;
    const tp = Object.entries(scripts).filter(([name]) => name.startsWith("tp:"));
    expect(tp.length).toBeGreaterThanOrEqual(9);
    for (const [name, command] of tp) {
      expect(command, name).not.toContain("--env-file=.env.local");
      if (name !== "tp:env") expect(command, name).toContain("--env-file=.env.test.local");
    }
    // The settings file is never committed, and the example names the two new settings without a value.
    expect(read(".gitignore")).toMatch(/^\.env\*$/m);
    const example = read(".env.example");
    expect(example).toMatch(/^# TEST_BASE_URL=\s*$/m);
    expect(example).toMatch(/^# DFRMMS_DIST_DIR=\s*$/m);
  });
});
