// Empties the TEST project, so that a restore can be tried there
// (NFR-08; item 24 of the order of 2026-12-07; docs/restore.md).
//
//   npm run tp:empty -- --empty <project ID>
//   (node --env-file=.env.test.local scripts/test-project-empty.mjs --empty <project ID>)
//
// It removes every row of every table of the database, every photo of the
// buckets and every sign-in account. The tables, their columns and the
// buckets themselves stay, so `npm run tp:setup` is not needed again.
//
// THIS IS THE ONE SCRIPT OF THE PROJECT THAT REMOVES EVERYTHING, so it has
// three guards, and all three are checked before the first removal:
//   1. the command must name the project (`--empty <project ID>`), and it
//      must be the project of the settings it was started with;
//   2. that project is never the one of the live site (`.env.local`);
//   3. EVERY sign-in account of the project has a test address (one that
//      ends in "@example.com", which nobody can own). A project with one
//      account of a real person is never emptied.
// The third guard does not depend on any settings file: it looks at the
// project itself.
//
// It prints numbers only: never a row, an address or a key.
import { Client, Query, Storage, TablesDB, Users } from "node-appwrite";
import { everyItem } from "./backup-export.mjs";
import { liveProjectId, refusalForAccounts, refusalForTestProject } from "./test-project.mjs";

const DB = "dfrmms";

/** Guard 1: why the command does not name the project of the settings, or null when it does. */
export function refusalForNaming(emptyArg, settingsProjectId) {
  const target = (settingsProjectId ?? "").trim();
  if (!target) return "The settings name no project (NEXT_PUBLIC_APPWRITE_PROJECT_ID).";
  if (!emptyArg || !String(emptyArg).trim()) return "Name the project to empty: --empty <project ID>.";
  if (String(emptyArg).trim() !== target) return "`--empty` names another project than the settings do.";
  return null;
}

const paged = (cursor) => [Query.limit(100), ...(cursor ? [Query.cursorAfter(cursor)] : [])];

/** The services of the project that the settings name. */
export function connect() {
  const client = new Client()
    .setEndpoint(process.env.NEXT_PUBLIC_APPWRITE_ENDPOINT)
    .setProject(process.env.NEXT_PUBLIC_APPWRITE_PROJECT_ID)
    .setKey(process.env.APPWRITE_API_KEY);
  return { db: new TablesDB(client), accounts: new Users(client), storage: new Storage(client) };
}

/**
 * Empties the project, or refuses. Returns `{ refusal }` when nothing was
 * removed, otherwise the numbers of what was removed. `services` can be
 * given by a test; by default they are the project of the settings.
 * @returns {Promise<{ ok: boolean, refusal?: string, project?: string, removed?: { tables: number, rows: number, files: number, accounts: number } }>}
 */
export async function emptyProject({ emptyArg, settingsProjectId = process.env.NEXT_PUBLIC_APPWRITE_PROJECT_ID, liveId = liveProjectId() }, services) {
  // Guard 1: the command names the project of the settings.
  const naming = refusalForNaming(emptyArg, settingsProjectId);
  if (naming) return { ok: false, refusal: naming };
  // Guard 2: it is not the project of the live site.
  const live = refusalForTestProject(settingsProjectId, liveId);
  if (live) return { ok: false, refusal: live };

  const { db, accounts, storage } = services ?? connect();
  // Guard 3: the project holds no sign-in account of a person.
  const everyAccount = await everyItem(async (cursor) => (await accounts.list({ queries: paged(cursor) })).users);
  const people = refusalForAccounts(everyAccount.map((account) => account.email));
  if (people) return { ok: false, refusal: people };

  const removed = { tables: 0, rows: 0, files: 0, accounts: 0 };
  const tables = await everyItem(async (cursor) => (await db.listTables({ databaseId: DB, queries: paged(cursor) })).tables);
  for (const table of tables) {
    const rows = await everyItem(async (cursor) => (await db.listRows({ databaseId: DB, tableId: table.$id, queries: paged(cursor) })).rows);
    for (const row of rows) {
      await db.deleteRow({ databaseId: DB, tableId: table.$id, rowId: row.$id });
      removed.rows++;
    }
    removed.tables++;
  }
  const buckets = (await storage.listBuckets({ queries: [Query.limit(100)] })).buckets;
  for (const bucket of buckets) {
    const files = await everyItem(async (cursor) => (await storage.listFiles({ bucketId: bucket.$id, queries: paged(cursor) })).files);
    for (const file of files) {
      await storage.deleteFile({ bucketId: bucket.$id, fileId: file.$id });
      removed.files++;
    }
  }
  for (const account of everyAccount) {
    await accounts.delete({ userId: account.$id });
    removed.accounts++;
  }
  return { ok: true, project: settingsProjectId, removed };
}

/** What is printed: numbers only. */
export function describeEmptying(result) {
  if (result.refusal) return `NOTHING WAS REMOVED. ${result.refusal}`;
  const { removed } = result;
  return [
    `Test project ${result.project}: removed ${removed.rows} rows from ${removed.tables} tables, ${removed.files} photos and ${removed.accounts} sign-in accounts.`,
    "The tables, their columns and the buckets are still there.",
  ].join("\n");
}

// Run directly:  node --env-file=.env.test.local scripts/test-project-empty.mjs --empty <project ID>
if (process.argv[1]?.replace(/\\/g, "/").endsWith("scripts/test-project-empty.mjs")) {
  const args = process.argv.slice(2);
  const named = args.indexOf("--empty");
  try {
    const result = await emptyProject({ emptyArg: named >= 0 ? args[named + 1] : undefined });
    console.log(describeEmptying(result));
    process.exit(result.ok ? 0 : 1);
  } catch (err) {
    // The kind of error only. A run that stopped half-way can simply be started again.
    console.error(`The emptying stopped (${String(err?.type ?? err?.name ?? "error").slice(0, 60)}). Start it again: what is already removed stays removed.`);
    process.exit(1);
  }
}
