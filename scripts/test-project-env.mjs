// Writes `.env.test.local`: the settings of the SEPARATE Appwrite project
// for tests (item 23 of the order of 2026-12-07).
//
// Run it yourself in a terminal:  npm run tp:env
//
// It asks for two things: the ID of the test project (shown while you type,
// it is not a secret) and its API key (NOT shown while you paste). It checks
// that the project is not the one of the live site, that the key works, and
// that the project holds no sign-in account of a real person. Then it writes
// the file. The other secrets of the test project are made here at random;
// none is copied from the live site and none is printed.
//
// Nothing in the live project is read or changed: of `.env.local` only the
// project ID is read, to compare.
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { createInterface } from "node:readline";
import { Client, Query, Storage, TablesDB, Users } from "node-appwrite";
import { DEFAULT_ENDPOINT, TEST_ENV_FILE, buildTestEnv, liveProjectId, refusalForAccounts, refusalForTestProject, updateTestEnv, valueIn } from "./test-project.mjs";

function ask(question) {
  return new Promise((resolve) => {
    const rl = createInterface({ input: process.stdin, output: process.stdout });
    rl.question(question, (answer) => { rl.close(); resolve(answer.trim()); });
  });
}

/** Ask a question without echoing what is typed or pasted. */
function askHidden(question) {
  return new Promise((resolve) => {
    const rl = createInterface({ input: process.stdin, output: process.stdout, terminal: true });
    process.stdout.write(question);
    rl._writeToOutput = () => {}; // do not echo the key
    rl.question("", (answer) => {
      rl.close();
      process.stdout.write("\n");
      // Some terminals wrap pasted text in invisible control codes; keep only the visible characters a key can contain.
      resolve(answer.replace(/\x1b\[[0-9;]*[~A-Za-z]/g, "").replace(/[^\x21-\x7e]/g, ""));
    });
  });
}

const stop = (message) => { console.error(`\n${message}\n${TEST_ENV_FILE} was not changed.`); process.exit(1); };

const liveId = liveProjectId();
const existing = existsSync(TEST_ENV_FILE) ? readFileSync(TEST_ENV_FILE, "utf8") : null;
const endpoint = (existing && valueIn(existing, "NEXT_PUBLIC_APPWRITE_ENDPOINT")) || DEFAULT_ENDPOINT;

console.log("Settings for the separate TEST project.");
console.log(existing ? `${TEST_ENV_FILE} exists: the project ID and the key are replaced, the other values stay.` : `${TEST_ENV_FILE} does not exist yet: it will be written new.`);
console.log(`Region address: ${endpoint}\n`);

const projectId = await ask("Project ID of the TEST project (Appwrite console > the test project > Settings): ");
const refusal = refusalForTestProject(projectId, liveId);
if (refusal) stop(refusal);

const key = await askHidden("Paste the API key of the TEST project and press Enter (it will not be shown): ");
if (!key) stop("Nothing was entered.");
console.log(`Received ${key.length} characters.`);

// The key must work on that project, and the project must hold no real person.
const client = new Client().setEndpoint(endpoint).setProject(projectId).setKey(key);
const checks = [
  ["databases", () => new TablesDB(client).list({ queries: [Query.limit(1)] })],
  ["users", () => new Users(client).list({ queries: [Query.limit(1)] })],
  ["storage", () => new Storage(client).listBuckets({ queries: [Query.limit(1)] })],
];
let failed = 0;
for (const [name, run] of checks) {
  try {
    await run();
    console.log(`  PASS  ${name}`);
  } catch (err) {
    failed++;
    console.log(`  FAIL  ${name}  (${err?.code ?? ""} ${err?.type ?? "error"})`);
  }
}
if (failed) stop("The key does not work on this project, or lacks access. In the Appwrite console give the key these scopes: databases, tables, columns, indexes, rows, buckets, files, users, sessions.");

const emails = [];
for (let cursor = null; ; ) {
  const page = (await new Users(client).list({ queries: [Query.limit(100), ...(cursor ? [Query.cursorAfter(cursor)] : [])] })).users;
  emails.push(...page.map((u) => u.email));
  if (page.length < 100) break;
  cursor = page[page.length - 1].$id;
}
const people = refusalForAccounts(emails);
if (people) stop(people);

writeFileSync(TEST_ENV_FILE, existing ? updateTestEnv(existing, { projectId, apiKey: key }) : buildTestEnv({ endpoint, projectId, apiKey: key }));
console.log(`\nSaved ${TEST_ENV_FILE} for project ${projectId} (${emails.length} test account${emails.length === 1 ? "" : "s"} in it now).`);
console.log("No secret was shown. The file is ignored by git.");
console.log("Next: npm run tp:check   (lists what the test project still lacks; changes nothing)");
