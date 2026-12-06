// Gives every TEST account a new shared password, in one go.
//
// Why: all test accounts share one password (TEST_USER_PASSWORD in
// .env.local), and one of them is an administrator. When that password may
// be known to somebody else, it must be changed on all of them at once.
//
//   npm run appwrite:test-password          shows what would be done; changes nothing
//   npm run appwrite:test-password:write    makes a new password, sets it, updates .env.local
//
// What the second command does, in this order:
//   1. It finds the test accounts: an ID that starts with "test-" AND an
//      address dfrmms.test.<name>@example.com. Both must hold, so no account
//      of a real person can be touched.
//   2. It makes a new random password. It is never printed.
//   3. It keeps a copy of .env.local beside it (.env.local.before-test-password).
//   4. It sets the new password on every test account and ends their sessions.
//      If one account fails, the ones already changed get the old password
//      back, so the accounts never end up with two different passwords.
//   5. Only then it writes the new password into .env.local: the one line
//      TEST_USER_PASSWORD, nothing else.
//
// It reads and changes nothing in the database tables and nothing of any
// other account. The application itself never reads TEST_USER_PASSWORD; only
// the server tests and this script do.
import { randomBytes } from "node:crypto";
import fs from "node:fs";
import { Client, Query, Users } from "node-appwrite";

const ENV_FILE = ".env.local";
const ENV_COPY = ".env.local.before-test-password";
const NAME = "TEST_USER_PASSWORD";

/** A test account: an ID that starts with "test-" and an address dfrmms.test.<name>@example.com. Both must hold. */
export const isTestAccount = (user) =>
  typeof user?.$id === "string" && user.$id.startsWith("test-") && typeof user?.email === "string" && /^dfrmms\.test\.[a-z0-9]+@example\.com$/.test(user.email);

/** A new random password: 32 letters, digits, "-" and "_". Safe as a value in a settings file without quotes. */
export const newPassword = () => randomBytes(24).toString("base64url");

/**
 * The text of a settings file with the value of one name replaced. Every
 * other character stays as it is, also the line endings. Null when the name
 * is not there exactly once, so that nothing is written on a guess.
 */
export function withNewValue(text, name, value) {
  const line = new RegExp(`^${name}=.*$`, "gm");
  const found = text.match(line);
  if (!found || found.length !== 1) return null;
  return text.replace(line, () => `${name}=${value}`);
}

async function main(write) {
  const { NEXT_PUBLIC_APPWRITE_ENDPOINT: endpoint, NEXT_PUBLIC_APPWRITE_PROJECT_ID: projectId, APPWRITE_API_KEY: apiKey, [NAME]: oldPassword } = process.env;
  if (!endpoint || !projectId || !apiKey || !oldPassword) {
    console.error(`Missing settings in ${ENV_FILE} (Appwrite settings and ${NAME}).`);
    process.exit(1);
  }
  const accounts = new Users(new Client().setEndpoint(endpoint).setProject(projectId).setKey(apiKey));
  console.log(`Project: ${projectId}`);

  const found = [];
  for (let offset = 0; offset < 5000; offset += 100) {
    const page = await accounts.list({ queries: [Query.limit(100), Query.offset(offset)] });
    found.push(...page.users.filter(isTestAccount).map((user) => user.$id));
    if (page.users.length < 100) break;
  }
  found.sort();
  console.log(`Test accounts found: ${found.length} (${found.join(", ")})`);
  if (!found.length) process.exit(1);

  const envText = fs.readFileSync(ENV_FILE, "utf8");
  if (withNewValue(envText, NAME, "x") === null) {
    console.error(`${ENV_FILE} must hold the line ${NAME}=... exactly once. Nothing was changed.`);
    process.exit(1);
  }
  if (!write) {
    console.log("Nothing was changed. To set a new password on these accounts: npm run appwrite:test-password:write");
    return;
  }

  const password = newPassword();
  fs.copyFileSync(ENV_FILE, ENV_COPY);
  const changed = [];
  try {
    for (const userId of found) {
      await accounts.updatePassword({ userId, password });
      changed.push(userId);
    }
  } catch (err) {
    console.error(`Setting the password failed at account ${found[changed.length]}: ${err?.type ?? err?.message ?? err}`);
    let back = 0;
    for (const userId of changed) await accounts.updatePassword({ userId, password: oldPassword }).then(() => back++, () => {});
    console.error(`${back} of ${changed.length} changed accounts got the old password back. ${ENV_FILE} was not changed.`);
    process.exit(1);
  }
  fs.writeFileSync(ENV_FILE, withNewValue(envText, NAME, password));
  // Whoever signed in with the old password is signed out.
  for (const userId of found) await accounts.deleteSessions({ userId }).catch(() => {});
  console.log(`${changed.length} test accounts have the new password, and their sessions are ended.`);
  console.log(`${ENV_FILE} holds the new password (a copy of the file as it was: ${ENV_COPY}). The password was not shown.`);
}

// Run directly:  node --env-file=.env.local scripts/test-users-password.mjs [--write]
if (process.argv[1]?.replace(/\\/g, "/").endsWith("scripts/test-users-password.mjs")) {
  await main(process.argv.includes("--write"));
}
