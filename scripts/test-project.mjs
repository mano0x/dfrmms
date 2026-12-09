// The rules of the separate Appwrite project for tests (item 23 of the order
// of 2026-12-07). No call to the service is made here: these are the checks
// that the commands `npm run tp:env` and `npm run tp:dev` use, kept apart so
// that unit tests can run them (tests/unit/test-project.test.ts).
//
// The idea in three sentences. The live site reads `.env.local`. The tests
// read a second file, `.env.test.local`, which names ANOTHER project with
// its own key and its own secrets. Every command for tests refuses to work
// when that second file names the project of the live site.
import { randomBytes } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";

export const LIVE_ENV_FILE = ".env.local";
export const TEST_ENV_FILE = ".env.test.local";
/** The local server for tests builds into its own folder, so that it can run beside the usual one. */
export const TEST_DIST_DIR = ".next-test";
export const TEST_PORT = 3100;
export const TEST_BASE_URL = `http://localhost:${TEST_PORT}`;
export const DEFAULT_ENDPOINT = "https://fra.cloud.appwrite.io/v1";

/** The value of one name in the text of a settings file ("" when the name is missing or empty). */
export function valueIn(text, name) {
  const line = text.split(/\r?\n/).find((l) => l.startsWith(`${name}=`));
  return line ? line.slice(name.length + 1).trim() : "";
}

/** The project the live site works on, read from `.env.local` ("" when that file is not there). Nothing else of the file is used. */
export function liveProjectId(file = LIVE_ENV_FILE) {
  return existsSync(file) ? valueIn(readFileSync(file, "utf8"), "NEXT_PUBLIC_APPWRITE_PROJECT_ID") : "";
}

/**
 * Why a project ID cannot be the test project, or null when it can.
 * The one rule that matters: it is never the project of the live site.
 */
export function refusalForTestProject(projectId, liveId) {
  const id = (projectId ?? "").trim();
  if (!id) return "No project ID was entered.";
  if (!/^[a-zA-Z0-9][a-zA-Z0-9._-]{0,35}$/.test(id)) return "This does not look like a project ID (letters, digits, dots, dashes and underscores, at most 36 characters).";
  if (liveId && id === liveId.trim()) return "This is the project of the LIVE site (the one in .env.local). The tests need a different project.";
  return null;
}

/** A sign-in account of the tests: an address nobody can own. */
export const isTestAddress = (email) => typeof email === "string" && email.toLowerCase().endsWith("@example.com");

/**
 * Why a project cannot be used for tests although its ID is different:
 * it already holds a sign-in account of a person. Null when it is empty or
 * holds test accounts only.
 */
export function refusalForAccounts(emails) {
  const people = emails.filter((email) => !isTestAddress(email)).length;
  if (!people) return null;
  return `This project already holds ${people} sign-in account${people === 1 ? "" : "s"} that ${people === 1 ? "is" : "are"} not a test account. A project with real people is not a test project.`;
}

/** The secrets of the test project are its own: made here, never copied from the live site, never shown. */
export const SECRET_MAKERS = {
  SECURITY_HASH_KEY: () => randomBytes(32).toString("hex"),
  DATA_ENCRYPTION_KEY: () => `t1:${randomBytes(32).toString("base64")}`,
  CRON_SECRET: () => randomBytes(32).toString("hex"),
  VISIT_CODE_SECRET: () => randomBytes(32).toString("hex"),
  // The password shared by the test accounts of the test project. Letters, digits and a dash.
  TEST_USER_PASSWORD: () => `${randomBytes(18).toString("hex")}-Tp1`,
};

/** Every name the local server for tests must be given, so that none is taken from `.env.local`. */
export const TEST_ENV_NAMES = [
  "NEXT_PUBLIC_APPWRITE_ENDPOINT", "NEXT_PUBLIC_APPWRITE_PROJECT_ID", "APPWRITE_API_KEY",
  "FREE_RESERVATION_HOURS", ...Object.keys(SECRET_MAKERS), "SEED_USER_PASSWORD", "TEST_BASE_URL", "DFRMMS_DIST_DIR",
];
/** The names that must have a value before the server for tests may start. */
export const TEST_ENV_REQUIRED = TEST_ENV_NAMES.filter((name) => !["FREE_RESERVATION_HOURS", "SEED_USER_PASSWORD"].includes(name));

/** The text of a new `.env.test.local`. `make` gives the secrets; the default makes random ones. */
export function buildTestEnv({ endpoint = DEFAULT_ENDPOINT, projectId, apiKey }, make = SECRET_MAKERS) {
  const values = {
    NEXT_PUBLIC_APPWRITE_ENDPOINT: endpoint,
    NEXT_PUBLIC_APPWRITE_PROJECT_ID: projectId,
    APPWRITE_API_KEY: apiKey,
    FREE_RESERVATION_HOURS: "",
    ...Object.fromEntries(Object.entries(make).map(([name, one]) => [name, one()])),
    SEED_USER_PASSWORD: "",
    TEST_BASE_URL,
    DFRMMS_DIST_DIR: TEST_DIST_DIR,
  };
  return [
    "# Settings of the SEPARATE Appwrite project for tests. Written by: npm run tp:env",
    "# Never commit this file. It must never name the project of the live site.",
    ...TEST_ENV_NAMES.map((name) => `${name}=${values[name]}`),
    "",
  ].join("\n");
}

/** An existing `.env.test.local` with another project and key; every other value stays as it is. */
export function updateTestEnv(text, { projectId, apiKey }) {
  const eol = text.includes("\r\n") ? "\r\n" : "\n";
  let lines = text.split(/\r?\n/);
  const set = (name, value) => {
    const at = lines.findIndex((l) => l.startsWith(`${name}=`));
    if (at >= 0) lines[at] = `${name}=${value}`;
    else lines = [...lines.filter((l, i) => i < lines.length - 1 || l !== ""), `${name}=${value}`, ""];
  };
  set("NEXT_PUBLIC_APPWRITE_PROJECT_ID", projectId);
  set("APPWRITE_API_KEY", apiKey);
  // Values that an older file may lack.
  if (!valueIn(lines.join("\n"), "NEXT_PUBLIC_APPWRITE_ENDPOINT")) set("NEXT_PUBLIC_APPWRITE_ENDPOINT", DEFAULT_ENDPOINT);
  if (!valueIn(lines.join("\n"), "TEST_BASE_URL")) set("TEST_BASE_URL", TEST_BASE_URL);
  if (!valueIn(lines.join("\n"), "DFRMMS_DIST_DIR")) set("DFRMMS_DIST_DIR", TEST_DIST_DIR);
  for (const [name, make] of Object.entries(SECRET_MAKERS)) if (!valueIn(lines.join("\n"), name)) set(name, make());
  for (const name of TEST_ENV_NAMES) if (!lines.some((l) => l.startsWith(`${name}=`))) set(name, "");
  return lines.join(eol);
}

/**
 * Why the local server for tests may not start with these settings, or
 * null when it may. `env` is what the command was given (from
 * `.env.test.local`); `liveId` is the project of `.env.local`.
 */
export function refusalForTestServer(env, liveId) {
  const missing = TEST_ENV_REQUIRED.filter((name) => !(env[name] ?? "").trim());
  if (missing.length) return `Missing in ${TEST_ENV_FILE}: ${missing.join(", ")}. Run "npm run tp:env" first.`;
  const project = refusalForTestProject(env.NEXT_PUBLIC_APPWRITE_PROJECT_ID, liveId);
  if (project) return `${TEST_ENV_FILE}: ${project}`;
  if (env.DFRMMS_DIST_DIR !== TEST_DIST_DIR) return `${TEST_ENV_FILE}: DFRMMS_DIST_DIR must be ${TEST_DIST_DIR}, so that the server for tests does not use the folder of the usual one.`;
  // A name that is absent would be filled from .env.local by the framework: the live value. Every name must be present, even when empty.
  const absent = TEST_ENV_NAMES.filter((name) => env[name] === undefined);
  if (absent.length) return `${TEST_ENV_FILE} lacks the line${absent.length === 1 ? "" : "s"} ${absent.join(", ")} (an empty value is fine). Without the line the value of the live site would be used.`;
  return null;
}

/** The port of the server for tests, from its base address. */
export function portOf(base) {
  try {
    const url = new URL(base);
    return Number(url.port) || (url.protocol === "https:" ? 443 : 80);
  } catch {
    return TEST_PORT;
  }
}
