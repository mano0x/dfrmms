// A copy of the project's data on this computer (NFR-08, open decision O12).
//
//   npm run backup:export              tables and sign-in accounts
//   npm run backup:export -- --files   also the photos
//
// READ-ONLY: the script lists and reads. It has no call that creates,
// changes or removes anything in the project.
//
// What it writes, into a new folder `backups/<time>/` that Git ignores:
//   - one JSON file per table of the database, with every row;
//   - `accounts.json`: the sign-in accounts, WITHOUT the password hashes
//     (the fields in ACCOUNT_SECRETS are left out), so a backup cannot be
//     used to guess passwords;
//   - with `--files`: every photo of the two private buckets;
//   - `manifest.json`: the project, the time, and for each file the number
//     of rows and a SHA-256 hash, so a copy can be checked later.
//
// THE FOLDER HOLDS PERSONAL DATA of real people: names, e-mail addresses,
// rooms, reports. Keep it on an encrypted disk, give it to nobody, and
// remove old copies. It must never be committed (`.gitignore` has
// `backups/`) and never be put on a shared drive.
//
// What a backup cannot bring back: passwords (every person would need a new
// starting password) and running sessions. Encrypted fields (telephone,
// emergency contact) can be read again only with the same
// DATA_ENCRYPTION_KEY that the live site uses; without that key they are
// lost. The key is not in the backup and must be kept somewhere else.
//
// RESTORE is not built. Writing a backup into an EMPTY second project and
// comparing it with the manifest is the test that is still missing; until
// it was done once, this is an export, not a proven backup.
import { createHash } from "node:crypto";
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { Client, Query, Storage, TablesDB, Users } from "node-appwrite";

const DB = "dfrmms";
export const BACKUP_FOLDER = "backups";
/** Fields of a sign-in account that are never written into a backup. */
export const ACCOUNT_SECRETS = ["password", "hash", "hashOptions"];
export const withoutSecrets = (account) => Object.fromEntries(Object.entries(account).filter(([name]) => !ACCOUNT_SECRETS.includes(name)));
/** A folder name from a time: 2026-12-05T10-30-00Z. Colons are not allowed in a folder name on Windows. */
export const folderNameFor = (now) => `${now.toISOString().slice(0, 19).replace(/:/g, "-")}Z`;
export const sha256 = (data) => createHash("sha256").update(data).digest("hex");

/** Every item of a list that the service gives out a hundred at a time. `page(cursor)` returns one page. */
export async function everyItem(page) {
  const all = [];
  for (let cursor = null; ; ) {
    const items = await page(cursor);
    all.push(...items);
    if (items.length < 100) return all;
    cursor = items[items.length - 1].$id;
  }
}
const paged = (cursor) => [Query.limit(100), ...(cursor ? [Query.cursorAfter(cursor)] : [])];

export async function exportProject({ files = false, now = new Date() } = {}) {
  const client = new Client()
    .setEndpoint(process.env.NEXT_PUBLIC_APPWRITE_ENDPOINT)
    .setProject(process.env.NEXT_PUBLIC_APPWRITE_PROJECT_ID)
    .setKey(process.env.APPWRITE_API_KEY);
  const db = new TablesDB(client);
  const storage = new Storage(client);
  const accounts = new Users(client);

  const folder = join(BACKUP_FOLDER, folderNameFor(now));
  mkdirSync(folder, { recursive: true });
  const manifest = { project: process.env.NEXT_PUBLIC_APPWRITE_PROJECT_ID, database: DB, takenAt: now.toISOString(), tables: {}, accounts: null, files: null };
  const save = (name, value) => {
    const text = JSON.stringify(value, null, 1);
    writeFileSync(join(folder, name), text);
    return sha256(text);
  };

  const tables = await everyItem(async (cursor) => (await db.listTables({ databaseId: DB, queries: paged(cursor) })).tables);
  for (const table of tables.sort((a, b) => a.$id.localeCompare(b.$id))) {
    const rows = await everyItem(async (cursor) => (await db.listRows({ databaseId: DB, tableId: table.$id, queries: paged(cursor) })).rows);
    manifest.tables[table.$id] = { rows: rows.length, sha256: save(`table-${table.$id}.json`, rows) };
  }

  const people = (await everyItem(async (cursor) => (await accounts.list({ queries: paged(cursor) })).users)).map(withoutSecrets);
  manifest.accounts = { count: people.length, sha256: save("accounts.json", people), leftOut: ACCOUNT_SECRETS };

  if (files) {
    manifest.files = {};
    const buckets = (await storage.listBuckets({ queries: [Query.limit(100)] })).buckets;
    for (const bucket of buckets) {
      const list = await everyItem(async (cursor) => (await storage.listFiles({ bucketId: bucket.$id, queries: paged(cursor) })).files);
      mkdirSync(join(folder, `bucket-${bucket.$id}`), { recursive: true });
      const hashes = {};
      for (const file of list) {
        const data = Buffer.from(await storage.getFileDownload({ bucketId: bucket.$id, fileId: file.$id }));
        writeFileSync(join(folder, `bucket-${bucket.$id}`, file.$id), data);
        hashes[file.$id] = sha256(data);
      }
      manifest.files[bucket.$id] = { count: list.length, sha256: hashes };
    }
  }

  save("manifest.json", manifest);
  return { folder, manifest };
}

/** What is printed after an export: numbers only, never a row. */
export function describeExport({ folder, manifest }) {
  const rows = Object.values(manifest.tables).reduce((sum, table) => sum + table.rows, 0);
  const photos = manifest.files ? Object.values(manifest.files).reduce((sum, bucket) => sum + bucket.count, 0) : null;
  return [
    `Project ${manifest.project}: exported ${Object.keys(manifest.tables).length} tables with ${rows} rows and ${manifest.accounts.count} sign-in accounts (no password hashes)${photos === null ? "; photos were not asked for (--files)" : `, and ${photos} photos`}.`,
    `Folder: ${folder}`,
    "It holds personal data of real people. Keep it on this computer only, never commit it, and remove old copies.",
  ].join("\n");
}

// Run directly:  node --env-file=.env.local scripts/backup-export.mjs [--files]
if (process.argv[1]?.replace(/\\/g, "/").endsWith("scripts/backup-export.mjs")) {
  console.log(describeExport(await exportProject({ files: process.argv.includes("--files") })));
}
