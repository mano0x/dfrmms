// Writes a backup back into an EMPTY project and then proves that it
// arrived (NFR-08; item 24 of the order of 2026-12-07; docs/restore.md).
//
//   npm run tp:restore -- <folder> --write-to <project ID> [--files]
//   (node --env-file=.env.test.local scripts/backup-restore.mjs <folder> --write-to <project ID> [--files])
//
// <folder> is a folder that `scripts/backup-export.mjs` made: one JSON file
// per table, `accounts.json`, `manifest.json`, and with `--files` the photos.
//
// BEFORE ANYTHING IS WRITTEN the script refuses when:
//   - the folder or its manifest is missing, or a file is not the one the
//     manifest describes (the backup is damaged);
//   - `--write-to` is missing, or does not name the project of the settings;
//   - the project is the one of the live site (`.env.local`);
//   - a table of the backup does not exist there (run `npm run tp:setup`);
//   - the project is NOT EMPTY: a row in any table, a sign-in account, and
//     with `--files` a photo in a bucket.
//
// WHAT IT WRITES: every row with the same ID; every sign-in account with the
// same ID, e-mail address, name, labels and blocked state, WITHOUT a
// password (a backup holds none); with `--files` every photo with the same
// file ID.
//
// It only creates. It has no call that removes anything, and none that
// changes a row or a file. The two calls that set the labels and the blocked
// state act on accounts that this run has just created: the project held no
// account before.
//
// LAST STEP, ALWAYS: everything is read back and compared with the backup.
// The script prints numbers and names of tables only, never a row.
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { Client, Query, Storage, TablesDB, Users } from "node-appwrite";
import { InputFile } from "node-appwrite/file";
import { everyItem, sha256 } from "./backup-export.mjs";
import { liveProjectId, refusalForTestProject } from "./test-project.mjs";

const DB = "dfrmms";
export const CHECK_PASSED = "RESTORE CHECK: every table and account is equal to the backup";

/* ------------------------------------------------------------------ */
/* The rules (no call to the service)                                  */
/* ------------------------------------------------------------------ */

/**
 * The fields the service adds to a row by itself. They are not written, and
 * they are left out when a restored row is compared with the backup: a
 * restored row is new for the service, so its stamps are new. `$id` is kept.
 */
export const SYSTEM_FIELDS = ["$createdAt", "$updatedAt", "$sequence", "$permissions", "$databaseId", "$tableId"];

/** What is written for a row: every field whose name does not start with "$". */
export const dataOf = (row) => Object.fromEntries(Object.entries(row).filter(([name]) => !name.startsWith("$")));

const byName = ([a], [b]) => (a < b ? -1 : a > b ? 1 : 0);
const byId = (a, b) => (a.$id < b.$id ? -1 : a.$id > b.$id ? 1 : 0);

/**
 * A row in its normal form: the ID and its own fields, sorted by name. An
 * empty field (null) and a field that is not there are the same.
 */
export function normalRow(row) {
  const kept = Object.entries(row).filter(([name, value]) => (name === "$id" || !name.startsWith("$")) && value !== null && value !== undefined);
  return Object.fromEntries(kept.sort(byName));
}
export const normalRows = (rows) => rows.map(normalRow).sort(byId);
export const hashOfRows = (rows) => sha256(JSON.stringify(normalRows(rows)));

/** What is compared of a sign-in account: ID, e-mail address, name, labels and whether it is blocked. */
export const normalAccount = (account) => ({
  $id: account.$id,
  email: account.email || "",
  labels: [...(account.labels ?? [])].sort(),
  name: account.name || "",
  status: account.status !== false,
});
export const normalAccounts = (list) => list.map(normalAccount).sort(byId);

/**
 * @typedef {{ backup: number, restored: number, missing: number, changed: number, extra: number, backupHash: string, restoredHash: string, equal: boolean }} Comparison
 * @typedef {{ ok: boolean, refusal?: string, details?: string[], project?: string, written?: { tables: number, rows: number, accounts: number, files: number | null }, stopped?: { at: string, kind: string }, check?: { tables: Record<string, Comparison>, accounts: Comparison, files: Record<string, Comparison> | null } }} RestoreResult
 */

/**
 * Two lists of items in normal form: how many are missing, changed or too many. Equal only when their hashes are equal.
 * @returns {Comparison}
 */
function compareNormal(want, have) {
  const wanted = new Map(want.map((item) => [item.$id, JSON.stringify(item)]));
  const found = new Map(have.map((item) => [item.$id, JSON.stringify(item)]));
  let missing = 0;
  let changed = 0;
  let extra = 0;
  for (const [id, text] of wanted) {
    if (!found.has(id)) missing++;
    else if (found.get(id) !== text) changed++;
  }
  for (const id of found.keys()) if (!wanted.has(id)) extra++;
  const backupHash = sha256(JSON.stringify(want));
  const restoredHash = sha256(JSON.stringify(have));
  return { backup: want.length, restored: have.length, missing, changed, extra, backupHash, restoredHash, equal: backupHash === restoredHash };
}
export const compareRows = (backup, restored) => compareNormal(normalRows(backup), normalRows(restored));
export const compareAccounts = (backup, restored) => compareNormal(normalAccounts(backup), normalAccounts(restored));

/**
 * What is wrong with the files of a backup, by name. `hashOf(name)` gives
 * the SHA-256 of a file of the folder, or null when the file is not there.
 * An empty list: every file is the one the manifest describes.
 */
export function manifestProblems(manifest, hashOf, { files = false } = {}) {
  if (!manifest || typeof manifest !== "object" || !manifest.tables || typeof manifest.tables !== "object" || !manifest.accounts) {
    return ["manifest.json is not the manifest of a backup"];
  }
  const problems = [];
  const check = (name, expected) => {
    const found = hashOf(name);
    if (found === null) problems.push(`${name}: missing`);
    else if (found !== expected) problems.push(`${name}: not the file the manifest describes`);
  };
  for (const [id, entry] of Object.entries(manifest.tables)) check(`table-${id}.json`, entry?.sha256);
  check("accounts.json", manifest.accounts.sha256);
  if (files) {
    if (!manifest.files) problems.push("the backup was made without photos, so `--files` cannot be used with it");
    else for (const [bucket, entry] of Object.entries(manifest.files)) for (const [fileId, hash] of Object.entries(entry?.sha256 ?? {})) check(`bucket-${bucket}/${fileId}`, hash);
  }
  return problems;
}

/** Why nothing may be written, or null. `writeTo` is what the command named; `settingsProjectId` is the project of the settings; `liveId` the one of `.env.local`. */
export function refusalForRestore({ writeTo, settingsProjectId, liveId }) {
  const target = (settingsProjectId ?? "").trim();
  if (!target) return "The settings name no project (NEXT_PUBLIC_APPWRITE_PROJECT_ID).";
  if (!writeTo || !String(writeTo).trim()) return "Name the project to write into: --write-to <project ID>.";
  if (String(writeTo).trim() !== target) return "`--write-to` names another project than the settings do.";
  return refusalForTestProject(target, liveId);
}

/** The tables of the backup that the project does not have. */
export const missingTables = (backupTables, projectTables) => backupTables.filter((id) => !projectTables.includes(id)).sort();

/**
 * What the project already holds, as lines of names and numbers. An empty list: the project is empty.
 * @param {{ tables?: Record<string, number>, accounts?: number, files?: Record<string, number> | null }} held
 */
export function emptinessProblems({ tables = {}, accounts = 0, files = null }) {
  const problems = Object.entries(tables).filter(([, rows]) => rows > 0).sort(byName).map(([id, rows]) => `table ${id}: ${rows} row${rows === 1 ? "" : "s"}`);
  if (accounts > 0) problems.push(`${accounts} sign-in account${accounts === 1 ? "" : "s"}`);
  for (const [bucket, count] of Object.entries(files ?? {}).sort(byName)) if (count > 0) problems.push(`bucket ${bucket}: ${count} file${count === 1 ? "" : "s"}`);
  return problems;
}

/**
 * The kind of picture, from its first bytes: "jpg", "png", "webp", or null.
 * A backup keeps a photo under its ID, without its name, and the buckets
 * accept only names that end in a picture's extension. So a restored photo
 * is named `<file ID>.<kind>`.
 */
export function photoExtension(bytes) {
  const b = bytes ?? [];
  const text = (from, to) => String.fromCharCode(...Array.from(b.slice(from, to)));
  if (b.length >= 3 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return "jpg";
  if (b.length >= 8 && b[0] === 0x89 && text(1, 4) === "PNG") return "png";
  if (b.length >= 12 && text(0, 4) === "RIFF" && text(8, 12) === "WEBP") return "webp";
  return null;
}

/**
 * What is printed: numbers and names of tables, never a row, an address or a key.
 * @param {RestoreResult} result
 */
export function describeRestore(result) {
  if (result.refusal) {
    return [`NOTHING WAS WRITTEN. ${result.refusal}`, ...(result.details ?? []).map((line) => `  - ${line}`)].join("\n");
  }
  const lines = [];
  if (result.stopped) {
    lines.push(`THE RESTORE STOPPED at ${result.stopped.at} (${result.stopped.kind}). The project is now partly filled.`);
    lines.push("Empty it (npm run tp:empty) before another try.");
    return lines.join("\n");
  }
  const { check } = result;
  lines.push(`Project ${result.project}: written ${result.written.rows} rows in ${result.written.tables} tables and ${result.written.accounts} sign-in accounts (no passwords)${result.written.files === null ? "" : `, ${result.written.files} photos`}.`);
  lines.push("Read back and compared with the backup:");
  lines.push(`  ${"table".padEnd(32)} ${"backup".padStart(7)} ${"restored".padStart(9)}  equal`);
  for (const [id, table] of Object.entries(check.tables)) lines.push(`  ${id.padEnd(32)} ${String(table.backup).padStart(7)} ${String(table.restored).padStart(9)}  ${table.equal ? "yes" : "NO"}`);
  lines.push(`  ${"(sign-in accounts)".padEnd(32)} ${String(check.accounts.backup).padStart(7)} ${String(check.accounts.restored).padStart(9)}  ${check.accounts.equal ? "yes" : "NO"}`);
  if (check.files) for (const [bucket, entry] of Object.entries(check.files)) lines.push(`  ${`(photos in ${bucket})`.padEnd(32)} ${String(entry.backup).padStart(7)} ${String(entry.restored).padStart(9)}  ${entry.equal ? "yes" : "NO"}`);
  if (result.ok) {
    lines.push(`${CHECK_PASSED}${check.files ? ", and so is every photo" : ""}.`);
    lines.push("Passwords are not in a backup: every account needs a new one before anybody can sign in.");
  } else {
    lines.push("RESTORE CHECK FAILED. What differs:");
    const differs = (name, part) => `  - ${name}: ${part.missing} missing, ${part.changed} changed, ${part.extra} too many`;
    for (const [id, table] of Object.entries(check.tables)) if (!table.equal) lines.push(differs(`table ${id}`, table));
    if (!check.accounts.equal) lines.push(differs("sign-in accounts", check.accounts));
    if (check.files) for (const [bucket, entry] of Object.entries(check.files)) if (!entry.equal) lines.push(differs(`photos in ${bucket}`, entry));
  }
  return lines.join("\n");
}

/* ------------------------------------------------------------------ */
/* The work                                                            */
/* ------------------------------------------------------------------ */

const paged = (cursor) => [Query.limit(100), ...(cursor ? [Query.cursorAfter(cursor)] : [])];
const one = [Query.limit(1)];
/** The kind of an error only: never a key or a row. */
const kindOf = (err) => String(err?.type ?? err?.name ?? "error").slice(0, 60);

/** The services of the project that the settings name. */
export function connect() {
  const client = new Client()
    .setEndpoint(process.env.NEXT_PUBLIC_APPWRITE_ENDPOINT)
    .setProject(process.env.NEXT_PUBLIC_APPWRITE_PROJECT_ID)
    .setKey(process.env.APPWRITE_API_KEY);
  return { db: new TablesDB(client), accounts: new Users(client), storage: new Storage(client) };
}

/**
 * One write, tried again when the connection failed. A write that reached
 * the service although its answer was lost comes back as "already there" on
 * the next try; that counts as done. The comparison at the end shows every
 * real difference anyway.
 */
async function write(work, wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms))) {
  for (let attempt = 1; ; attempt++) {
    try {
      return await work();
    } catch (err) {
      const code = typeof err?.code === "number" ? err.code : null;
      if (code === 409 && attempt > 1) return null;
      if (attempt >= 3 || (code !== null && code < 500 && code !== 429)) throw err;
      await wait(1000 * attempt);
    }
  }
}

/** The files of a backup folder, checked against its manifest. */
function readBackup(folder, files) {
  if (!folder || !existsSync(folder)) return { refusal: "The backup folder was not found." };
  if (!existsSync(join(folder, "manifest.json"))) return { refusal: "The folder holds no manifest.json: it is not a backup of scripts/backup-export.mjs." };
  let manifest;
  try {
    manifest = JSON.parse(readFileSync(join(folder, "manifest.json"), "utf8"));
  } catch {
    return { refusal: "manifest.json cannot be read." };
  }
  const hashOf = (name) => (existsSync(join(folder, name)) ? sha256(readFileSync(join(folder, name))) : null);
  const problems = manifestProblems(manifest, hashOf, { files });
  if (problems.length) return { refusal: "The backup is damaged or incomplete.", details: problems };
  const tables = Object.fromEntries(Object.keys(manifest.tables).sort().map((id) => [id, JSON.parse(readFileSync(join(folder, `table-${id}.json`), "utf8"))]));
  const accounts = JSON.parse(readFileSync(join(folder, "accounts.json"), "utf8"));
  return { manifest, tables, accounts };
}

/**
 * The whole restore. Returns `{ refusal, details }` when nothing was
 * written, `{ stopped }` when a write failed half-way, and otherwise what
 * was written and the result of the comparison (`ok` says whether all of it
 * is equal). `services` can be given by a test; by default they are the
 * project of the settings.
 * `wait` is the pause before a write is tried again; a test gives one that does not wait.
 * @param {{ folder?: string, writeTo?: string, files?: boolean, settingsProjectId?: string, liveId?: string, wait?: (ms: number) => Promise<void> }} options
 * @param {any} [services]
 * @returns {Promise<RestoreResult>}
 */
export async function restoreProject({ folder, writeTo, files = false, settingsProjectId = process.env.NEXT_PUBLIC_APPWRITE_PROJECT_ID, liveId = liveProjectId(), wait = undefined }, services) {
  const refusal = refusalForRestore({ writeTo, settingsProjectId, liveId });
  if (refusal) return { ok: false, refusal };
  const backup = readBackup(folder, files);
  if (backup.refusal) return { ok: false, refusal: backup.refusal, details: backup.details };

  const { db, accounts, storage } = services ?? connect();
  const tableIds = Object.keys(backup.tables);

  // The project must have every table of the backup, and must hold nothing.
  const projectTables = (await everyItem(async (cursor) => (await db.listTables({ databaseId: DB, queries: paged(cursor) })).tables)).map((table) => table.$id);
  const absent = missingTables(tableIds, projectTables);
  if (absent.length) return { ok: false, refusal: "The project lacks tables of the backup. Run \"npm run tp:setup\" first.", details: absent.map((id) => `table ${id}`) };

  const held = { tables: {}, accounts: 0, files: null };
  for (const id of projectTables) held.tables[id] = (await db.listRows({ databaseId: DB, tableId: id, queries: one })).total;
  held.accounts = (await accounts.list({ queries: one })).total;
  const photos = {};
  if (files) {
    const buckets = (await storage.listBuckets({ queries: [Query.limit(100)] })).buckets.map((bucket) => bucket.$id);
    const noBucket = Object.keys(backup.manifest.files).filter((bucket) => !buckets.includes(bucket)).sort();
    if (noBucket.length) return { ok: false, refusal: "The project lacks buckets of the backup. Run \"npm run tp:setup\" first.", details: noBucket.map((id) => `bucket ${id}`) };
    held.files = {};
    for (const bucket of buckets) held.files[bucket] = (await storage.listFiles({ bucketId: bucket, queries: one })).total;
    // A photo the buckets would refuse is found now, not half-way.
    const unknown = [];
    for (const [bucket, entry] of Object.entries(backup.manifest.files)) {
      photos[bucket] = Object.keys(entry.sha256).sort().map((fileId) => {
        const bytes = readFileSync(join(folder, `bucket-${bucket}`, fileId));
        const extension = photoExtension(bytes);
        if (!extension) unknown.push(`bucket-${bucket}/${fileId}: not a JPEG, PNG or WebP picture`);
        return { fileId, bytes, extension };
      });
    }
    if (unknown.length) return { ok: false, refusal: "The backup holds files that the buckets would refuse.", details: unknown };
  }
  const notEmpty = emptinessProblems(held);
  if (notEmpty.length) return { ok: false, refusal: "The project is NOT EMPTY. A backup is only written into an empty project.", details: notEmpty };

  // Write: rows, then sign-in accounts, then photos. Only creating calls.
  const written = { tables: tableIds.length, rows: 0, accounts: 0, files: files ? 0 : null };
  let at = "";
  try {
    for (const id of tableIds) {
      at = `table ${id}`;
      for (const row of backup.tables[id]) {
        await write(() => db.createRow({ databaseId: DB, tableId: id, rowId: row.$id, data: dataOf(row), permissions: [] }), wait);
        written.rows++;
      }
    }
    at = "the sign-in accounts";
    for (const account of backup.accounts) {
      // No password: a backup holds none. The person gets a new one afterwards.
      await write(() => accounts.create({ userId: account.$id, ...(account.email ? { email: account.email } : {}), ...(account.name ? { name: account.name } : {}) }), wait);
      if (account.labels?.length) await write(() => accounts.updateLabels({ userId: account.$id, labels: account.labels }), wait);
      if (account.status === false) await write(() => accounts.updateStatus({ userId: account.$id, status: false }), wait);
      written.accounts++;
    }
    for (const [bucket, list] of Object.entries(photos)) {
      at = `bucket ${bucket}`;
      for (const photo of list) {
        await write(() => storage.createFile({ bucketId: bucket, fileId: photo.fileId, file: InputFile.fromBuffer(photo.bytes, `${photo.fileId}.${photo.extension}`), permissions: [] }), wait);
        written.files++;
      }
    }
  } catch (err) {
    return { ok: false, project: settingsProjectId, written, stopped: { at, kind: kindOf(err) } };
  }

  // Read everything back and compare it with the backup.
  const check = { tables: {}, accounts: null, files: files ? {} : null };
  for (const id of tableIds) {
    const rows = await everyItem(async (cursor) => (await db.listRows({ databaseId: DB, tableId: id, queries: paged(cursor) })).rows);
    check.tables[id] = compareRows(backup.tables[id], rows);
  }
  check.accounts = compareAccounts(backup.accounts, await everyItem(async (cursor) => (await accounts.list({ queries: paged(cursor) })).users));
  for (const [bucket, entry] of Object.entries(files ? backup.manifest.files : {})) {
    const found = await everyItem(async (cursor) => (await storage.listFiles({ bucketId: bucket, queries: paged(cursor) })).files);
    const have = [];
    for (const file of found) have.push({ $id: file.$id, sha256: sha256(Buffer.from(await storage.getFileDownload({ bucketId: bucket, fileId: file.$id }))) });
    const want = Object.entries(entry.sha256).map(([fileId, hash]) => ({ $id: fileId, sha256: hash }));
    check.files[bucket] = compareNormal(want.sort(byId), have.sort(byId));
  }
  const ok = Object.values(check.tables).every((table) => table.equal) && check.accounts.equal && Object.values(check.files ?? {}).every((entry) => entry.equal);
  return { ok, project: settingsProjectId, written, check };
}

// Run directly:  node --env-file=.env.test.local scripts/backup-restore.mjs <folder> --write-to <project ID> [--files]
if (process.argv[1]?.replace(/\\/g, "/").endsWith("scripts/backup-restore.mjs")) {
  const args = process.argv.slice(2);
  const named = args.indexOf("--write-to");
  const writeTo = named >= 0 ? args[named + 1] : undefined;
  const folder = args.find((arg, i) => !arg.startsWith("--") && (named < 0 || i !== named + 1));
  try {
    const result = await restoreProject({ folder, writeTo, files: args.includes("--files") });
    console.log(describeRestore(result));
    process.exit(result.ok ? 0 : 1);
  } catch (err) {
    // The project could not be read, before or after the writing. The kind of error only.
    console.error(`The restore could not finish (${kindOf(err)}). Look at the project before another try: it may be partly filled.`);
    process.exit(1);
  }
}
