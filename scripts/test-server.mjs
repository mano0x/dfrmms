// The local server for tests: the same code, working on the SEPARATE test
// project (item 23 of the order of 2026-12-07).
//
//   npm run tp:dev      (reads .env.test.local; port 3100)
//
// It can run beside the usual `npm run dev` (port 3000): it builds into its
// own folder, `.next-test`. Before it starts it checks the settings and
// refuses when they name the project of the live site, or when a name is
// missing (a missing name would be filled with the value of the live site).
import { spawn } from "node:child_process";
import { TEST_ENV_NAMES, liveProjectId, portOf, refusalForTestServer } from "./test-project.mjs";

const env = Object.fromEntries(TEST_ENV_NAMES.map((name) => [name, process.env[name]]));
const refusal = refusalForTestServer(env, liveProjectId());
if (refusal) {
  console.error(`The server for tests was NOT started.\n${refusal}`);
  process.exit(1);
}

const port = String(portOf(process.env.TEST_BASE_URL));
console.log(`Server for tests: project ${process.env.NEXT_PUBLIC_APPWRITE_PROJECT_ID} (not the live one), port ${port}.`);
const child = spawn(process.execPath, ["node_modules/next/dist/bin/next", "dev", "-p", port], { stdio: "inherit", env: process.env });
child.on("exit", (code) => process.exit(code ?? 0));
for (const signal of ["SIGINT", "SIGTERM"]) process.on(signal, () => child.kill(signal));
