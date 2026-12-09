// Runs the API tests and then, whatever happened, the clean-up of what the
// tests may have left behind (scripts/test-cleanup.mjs). The exit code is
// the tests' own, so a failed run still fails.
//
// Usage:  npm run test:api              all files in tests/api
//         npm run test:api -- <file>    one file
import { spawnSync } from "node:child_process";
import { cleanUpAfterTests, describeCleanUp } from "./test-cleanup.mjs";
import { sameProjectVerdict } from "../lib/project-tag.ts";

// Before anything is run: the server and these settings must work on the SAME
// Appwrite project (item 23 of the order of 2026-12-07). Otherwise the tests
// would write through the server into one project and clean up in the other.
const base = process.env.TEST_BASE_URL || "http://localhost:3000";
const answer = await fetch(`${base}/api/health/project`).then((res) => res.json()).catch(() => null);
const verdict = sameProjectVerdict(process.env.NEXT_PUBLIC_APPWRITE_PROJECT_ID, answer, base);
if (!verdict.ok) {
  // No test was run, so there is nothing to clean up: the clean-up is not started either.
  console.error(verdict.message);
  process.exit(2);
}

const files = process.argv.slice(2);
const run = spawnSync(
  process.execPath,
  ["node_modules/vitest/vitest.mjs", "run", ...(files.length ? files : ["tests/api"]), "--testTimeout=60000", "--no-file-parallelism", "--hookTimeout=120000"],
  { stdio: "inherit" },
);

try {
  console.log(`\n${describeCleanUp(await cleanUpAfterTests())}`);
} catch (err) {
  // The kind of error only: never a key or a row.
  console.error(`\nTest clean-up could not finish (${err?.type ?? err?.name ?? "error"}). Run "npm run test:cleanup" when the connection is back.`);
}
process.exit(run.status ?? 1);
