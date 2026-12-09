import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, describe, expect, it } from "vitest";
import { sha256 } from "../../scripts/backup-export.mjs";
import {
  CHECK_PASSED, SYSTEM_FIELDS, compareAccounts, compareRows, dataOf, describeRestore, emptinessProblems, hashOfRows, manifestProblems,
  missingTables, normalAccount, normalRow, photoExtension, refusalForRestore, restoreProject,
} from "../../scripts/backup-restore.mjs";
import { describeEmptying, emptyProject, refusalForNaming } from "../../scripts/test-project-empty.mjs";

/**
 * Writing a backup back into an empty project, and emptying the test
 * project before that (NFR-08; item 24 of the order of 2026-12-07;
 * scripts/backup-restore.mjs, scripts/test-project-empty.mjs,
 * docs/restore.md).
 *
 * Only the rules are tested here. No project is contacted: where a whole
 * restore is run, the "project" is a small stand-in that lives in this file.
 * The restore was not run against any real project by these tests. Every
 * person, address and project ID below is made up.
 */
const read = (path: string): string => readFileSync(path, "utf8").replace(/\r\n/g, "\n");
/** A script without its comment lines, so that a word in an explanation is not taken for a call. */
const codeOf = (path: string): string => read(path).split("\n").filter((line) => !line.trim().startsWith("//") && !line.trim().startsWith("*") && !line.trim().startsWith("/**")).join("\n");

const LIVE = "liveproject0001";
const TEST = "testproject0002";

/* ------------------------------------------------------------------ */
/* A stand-in for a project                                            */
/* ------------------------------------------------------------------ */

type Item = { $id: string } & Record<string, unknown>;
type Stored = { $id: string; name: string; bytes: Uint8Array };
type Upload = { filename: string; size(): Promise<number>; slice(start: number, end: number): Promise<Uint8Array> };

/** One page of a list, as the service gives it: sorted by ID, after a cursor, at most `limit` items. */
function page<T extends { $id: string }>(all: T[], queries: string[] = []): T[] {
  let limit = 25;
  let after: string | null = null;
  for (const query of queries) {
    const { method, values } = JSON.parse(query) as { method: string; values: unknown[] };
    if (method === "limit") limit = Number(values[0]);
    if (method === "cursorAfter") after = String(values[0]);
  }
  const sorted = [...all].sort((a, b) => (a.$id < b.$id ? -1 : 1));
  const from = after ? sorted.findIndex((item) => item.$id === after) + 1 : 0;
  return sorted.slice(from, from + limit);
}

const refused = (code: number, type: string) => Object.assign(new Error(type), { code, type });

function fakeProject(tableIds: string[], bucketIds: string[] = []) {
  const tables = new Map<string, Map<string, Item>>(tableIds.map((id) => [id, new Map<string, Item>()]));
  const people = new Map<string, Item>();
  const buckets = new Map<string, Map<string, Stored>>(bucketIds.map((id) => [id, new Map<string, Stored>()]));
  const calls: string[] = [];
  const passwords: unknown[] = [];
  let sequence = 0;
  const db = {
    listTables: async ({ queries }: { queries?: string[] }) => {
      calls.push("listTables");
      const all = [...tables.keys()].map(($id) => ({ $id }));
      return { total: all.length, tables: page(all, queries) };
    },
    listRows: async ({ tableId, queries }: { tableId: string; queries?: string[] }) => {
      calls.push("listRows");
      const all = [...tables.get(tableId)!.values()];
      return { total: all.length, rows: page(all, queries) };
    },
    createRow: async ({ tableId, rowId, data, permissions }: { tableId: string; rowId: string; data: Record<string, unknown>; permissions: string[] }) => {
      calls.push("createRow");
      const table = tables.get(tableId)!;
      if (table.has(rowId)) throw refused(409, "row_already_exists");
      // The service adds its own fields; the stamps are those of the moment of writing.
      table.set(rowId, { ...data, $id: rowId, $sequence: ++sequence, $createdAt: "2027-01-05T08:00:00.000+00:00", $updatedAt: "2027-01-05T08:00:00.000+00:00", $permissions: permissions, $databaseId: "dfrmms", $tableId: tableId });
      return table.get(rowId);
    },
    deleteRow: async ({ tableId, rowId }: { tableId: string; rowId: string }) => {
      calls.push("deleteRow");
      tables.get(tableId)!.delete(rowId);
      return {};
    },
  };
  const accounts = {
    list: async ({ queries }: { queries?: string[] } = {}) => {
      calls.push("list");
      const all = [...people.values()];
      return { total: all.length, users: page(all, queries) };
    },
    create: async (params: { userId: string; email?: string; name?: string; password?: string }) => {
      calls.push("create");
      if ("password" in params) passwords.push(params.password);
      if (people.has(params.userId)) throw refused(409, "user_already_exists");
      people.set(params.userId, { $id: params.userId, email: params.email ?? "", name: params.name ?? "", labels: [], status: true, registration: "2027-01-05T08:00:00.000+00:00" });
      return people.get(params.userId);
    },
    updateLabels: async ({ userId, labels }: { userId: string; labels: string[] }) => {
      calls.push("updateLabels");
      people.get(userId)!.labels = labels;
    },
    updateStatus: async ({ userId, status }: { userId: string; status: boolean }) => {
      calls.push("updateStatus");
      people.get(userId)!.status = status;
    },
    delete: async ({ userId }: { userId: string }) => {
      calls.push("delete");
      people.delete(userId);
      return {};
    },
  };
  const storage = {
    listBuckets: async () => {
      calls.push("listBuckets");
      return { total: buckets.size, buckets: [...buckets.keys()].map(($id) => ({ $id })) };
    },
    listFiles: async ({ bucketId, queries }: { bucketId: string; queries?: string[] }) => {
      calls.push("listFiles");
      const all = [...buckets.get(bucketId)!.values()];
      return { total: all.length, files: page(all, queries) };
    },
    createFile: async ({ bucketId, fileId, file }: { bucketId: string; fileId: string; file: Upload }) => {
      calls.push("createFile");
      const bytes = new Uint8Array(await file.slice(0, await file.size()));
      buckets.get(bucketId)!.set(fileId, { $id: fileId, name: file.filename, bytes });
    },
    getFileDownload: async ({ bucketId, fileId }: { bucketId: string; fileId: string }) => {
      calls.push("getFileDownload");
      const { bytes } = buckets.get(bucketId)!.get(fileId)!;
      return bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength);
    },
    deleteFile: async ({ bucketId, fileId }: { bucketId: string; fileId: string }) => {
      calls.push("deleteFile");
      buckets.get(bucketId)!.delete(fileId);
      return {};
    },
  };
  /** The calls that create, change or remove something. */
  const writes = () => calls.filter((name) => !name.startsWith("list") && name !== "getFileDownload");
  return { services: { db, accounts, storage }, tables, people, buckets, calls, passwords, writes };
}

/* ------------------------------------------------------------------ */
/* A made-up backup on disk, in the form of scripts/backup-export.mjs   */
/* ------------------------------------------------------------------ */

const PNG = new Uint8Array(Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==", "base64"));
const JPEG = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46]);
const WEBP = new Uint8Array([...Buffer.from("RIFF"), 0x1a, 0, 0, 0, ...Buffer.from("WEBPVP8 ")]);

const stamps = { $createdAt: "2026-12-01T10:00:00.000+00:00", $updatedAt: "2026-12-02T11:00:00.000+00:00", $permissions: [], $databaseId: "dfrmms" };
const USERS: Item[] = [
  { $id: "test-admin", $sequence: 1, $tableId: "users", ...stamps, name: "Test Administrator", email: "dfrmms.test.admin@example.com", role: "admin", dormitory: null, phoneEnc: null, createdAt: "2026-12-01T10:00:00.000+00:00" },
  { $id: "test-student1", $sequence: 2, $tableId: "users", ...stamps, name: "Vardenis Pavardenis", email: "dfrmms.test.student1@example.com", role: "student", dormitory: "Dormitory A", phoneEnc: "t1:made-up-cipher-text", createdAt: "2026-12-01T10:05:00.000+00:00" },
];
const REPORTS: Item[] = [
  { $id: "report-0001", $sequence: 7, $tableId: "fault_reports", ...stamps, title: "The tap in room 204 drips", studentId: "test-student1", status: "open", photoIds: ["photo-0001"], rating: null },
];
const ACCOUNTS: Item[] = [
  { $id: "test-admin", email: "dfrmms.test.admin@example.com", name: "Test Administrator", labels: ["admin"], status: true, registration: "2026-12-01T10:00:00.000+00:00", mfa: false },
  { $id: "test-student1", email: "dfrmms.test.student1@example.com", name: "Vardenis Pavardenis", labels: ["student"], status: true, registration: "2026-12-01T10:05:00.000+00:00", mfa: false },
  { $id: "test-lockout", email: "dfrmms.test.lockout@example.com", name: "Test Lockout", labels: ["student"], status: false, registration: "2026-12-01T10:06:00.000+00:00", mfa: false },
];
const BUCKET = "dormitory-fault-photos";

const temporary: string[] = [];
afterAll(() => {
  for (const folder of temporary) rmSync(folder, { recursive: true, force: true });
});

function makeBackup({ tables = { users: USERS, fault_reports: REPORTS } as Record<string, Item[]>, accounts = ACCOUNTS, photos = null as Record<string, Uint8Array> | null } = {}): string {
  const folder = mkdtempSync(join(tmpdir(), "dfrmms-restore-test-"));
  temporary.push(folder);
  const save = (name: string, value: unknown): string => {
    const text = JSON.stringify(value, null, 1);
    writeFileSync(join(folder, name), text);
    return sha256(text);
  };
  const manifest: Record<string, unknown> = { project: TEST, database: "dfrmms", takenAt: "2026-12-09T20:00:00.000Z", tables: {}, accounts: null, files: null };
  for (const [id, rows] of Object.entries(tables)) (manifest.tables as Record<string, unknown>)[id] = { rows: rows.length, sha256: save(`table-${id}.json`, rows) };
  manifest.accounts = { count: accounts.length, sha256: save("accounts.json", accounts), leftOut: ["password", "hash", "hashOptions"] };
  if (photos) {
    mkdirSync(join(folder, `bucket-${BUCKET}`), { recursive: true });
    const hashes: Record<string, string> = {};
    for (const [fileId, bytes] of Object.entries(photos)) {
      writeFileSync(join(folder, `bucket-${BUCKET}`, fileId), bytes);
      hashes[fileId] = sha256(Buffer.from(bytes));
    }
    manifest.files = { [BUCKET]: { count: Object.keys(photos).length, sha256: hashes } };
  }
  save("manifest.json", manifest);
  return folder;
}

const TABLES = ["allocations", "fault_reports", "users"];
const restore = (folder: string, project: ReturnType<typeof fakeProject>, extra: Record<string, unknown> = {}) =>
  restoreProject({ folder, writeTo: TEST, settingsProjectId: TEST, liveId: LIVE, wait: async () => {}, ...extra }, project.services);

/* ------------------------------------------------------------------ */

describe("comparing restored rows with a backup", () => {
  it("NFR-08: the normal form of a row keeps its ID and its own fields, and leaves out what the service adds by itself", () => {
    expect([...SYSTEM_FIELDS]).toEqual(["$createdAt", "$updatedAt", "$sequence", "$permissions", "$databaseId", "$tableId"]);
    expect(normalRow(USERS[1])).toEqual({ $id: "test-student1", createdAt: "2026-12-01T10:05:00.000+00:00", dormitory: "Dormitory A", email: "dfrmms.test.student1@example.com", name: "Vardenis Pavardenis", phoneEnc: "t1:made-up-cipher-text", role: "student" });
    // The names are sorted, so two rows with the same content give the same text.
    expect(Object.keys(normalRow({ $id: "a", zebra: 1, apple: 2 }))).toEqual(["$id", "apple", "zebra"]);
    // An empty field and a field that is not there are the same.
    expect(normalRow({ $id: "a", note: null, title: "x" })).toEqual(normalRow({ $id: "a", title: "x" }));
    // What is written for a row is everything but the fields of the service, the ID included (it is given beside the data).
    expect(dataOf(REPORTS[0])).toEqual({ title: "The tap in room 204 drips", studentId: "test-student1", status: "open", photoIds: ["photo-0001"], rating: null });
  });
  it("NFR-08: rows that differ only in the service's own stamps, or in their order, are equal", () => {
    const restored = [...USERS].reverse().map((row) => ({ ...row, $createdAt: "2027-01-05T08:00:00.000+00:00", $updatedAt: "2027-01-05T08:00:00.000+00:00", $sequence: 99 }));
    const result = compareRows(USERS, restored);
    expect(result).toMatchObject({ backup: 2, restored: 2, missing: 0, changed: 0, extra: 0, equal: true });
    expect(result.backupHash).toBe(result.restoredHash);
    expect(hashOfRows(USERS)).toBe(hashOfRows(restored));
    expect(hashOfRows(USERS)).toMatch(/^[0-9a-f]{64}$/);
  });
  it("NFR-08: a changed value, a missing row and a row too many are each found and counted", () => {
    const changed = compareRows(USERS, [USERS[0], { ...USERS[1], dormitory: "Dormitory B" }]);
    expect(changed).toMatchObject({ missing: 0, changed: 1, extra: 0, equal: false });
    const missing = compareRows(USERS, [USERS[0]]);
    expect(missing).toMatchObject({ backup: 2, restored: 1, missing: 1, changed: 0, extra: 0, equal: false });
    const extra = compareRows(USERS, [...USERS, { $id: "test-student9", name: "Somebody Else" }]);
    expect(extra).toMatchObject({ backup: 2, restored: 3, missing: 0, changed: 0, extra: 1, equal: false });
    // A value that was there and is now empty is a change too.
    expect(compareRows(USERS, [USERS[0], { ...USERS[1], phoneEnc: null }]).equal).toBe(false);
    expect(compareRows([], []).equal).toBe(true);
  });
  it("NFR-08: of a sign-in account the ID, the address, the name, the labels and the blocked state are compared", () => {
    expect(normalAccount({ $id: "u1", email: "a@example.com", name: "A", labels: ["student", "admin"], status: true, registration: "x", passwordUpdate: "y", mfa: true })).toEqual({ $id: "u1", email: "a@example.com", labels: ["admin", "student"], name: "A", status: true });
    const restored = ACCOUNTS.map((account) => ({ ...account, registration: "2027-01-05T08:00:00.000+00:00" }));
    expect(compareAccounts(ACCOUNTS, restored).equal).toBe(true);
    // A blocked account that came back open is a difference, and so is a lost label.
    expect(compareAccounts(ACCOUNTS, restored.map((account) => ({ ...account, status: true })))).toMatchObject({ changed: 1, equal: false });
    expect(compareAccounts(ACCOUNTS, restored.map((account) => (account.$id === "test-admin" ? { ...account, labels: [] } : account)))).toMatchObject({ changed: 1, equal: false });
  });
});

describe("the checks before a restore writes anything", () => {
  it("NFR-08: a backup whose files are the ones its manifest describes is accepted", () => {
    const folder = makeBackup({ photos: { "photo-0001": PNG } });
    const manifest = JSON.parse(read(join(folder, "manifest.json")));
    const hashOf = (name: string) => sha256(readFileSync(join(folder, name)));
    expect(manifestProblems(manifest, hashOf)).toEqual([]);
    expect(manifestProblems(manifest, hashOf, { files: true })).toEqual([]);
  });
  it("NFR-08: a changed file, a missing file and a changed photo of a backup are named", () => {
    const folder = makeBackup({ photos: { "photo-0001": PNG } });
    const manifest = JSON.parse(read(join(folder, "manifest.json")));
    const hashes: Record<string, string | null> = { "table-users.json": "0".repeat(64), "table-fault_reports.json": null, "accounts.json": manifest.accounts.sha256, [`bucket-${BUCKET}/photo-0001`]: "f".repeat(64) };
    expect(manifestProblems(manifest, (name: string) => hashes[name] ?? null, { files: true })).toEqual([
      "table-users.json: not the file the manifest describes",
      "table-fault_reports.json: missing",
      `bucket-${BUCKET}/photo-0001: not the file the manifest describes`,
    ]);
    // Without `--files` the photos are not looked at.
    expect(manifestProblems(manifest, (name: string) => hashes[name] ?? null)).toHaveLength(2);
  });
  it("NFR-08: something that is not a manifest is refused, and photos cannot be asked for from a backup without photos", () => {
    for (const bad of [null, "text", {}, { tables: {} }, { accounts: {} }]) expect(manifestProblems(bad, () => "x")).toEqual(["manifest.json is not the manifest of a backup"]);
    const folder = makeBackup();
    const manifest = JSON.parse(read(join(folder, "manifest.json")));
    expect(manifestProblems(manifest, (name: string) => sha256(readFileSync(join(folder, name))), { files: true })).toEqual(["the backup was made without photos, so `--files` cannot be used with it"]);
  });
  it("NFR-08: nothing is written unless the command names the project of the settings, and never into the project of the live site", () => {
    expect(refusalForRestore({ writeTo: TEST, settingsProjectId: TEST, liveId: LIVE })).toBeNull();
    expect(refusalForRestore({ writeTo: TEST, settingsProjectId: TEST, liveId: "" })).toBeNull(); // a computer without .env.local
    expect(refusalForRestore({ writeTo: undefined, settingsProjectId: TEST, liveId: LIVE })).toBe("Name the project to write into: --write-to <project ID>.");
    expect(refusalForRestore({ writeTo: "  ", settingsProjectId: TEST, liveId: LIVE })).toContain("--write-to <project ID>");
    expect(refusalForRestore({ writeTo: "anotherproject3", settingsProjectId: TEST, liveId: LIVE })).toBe("`--write-to` names another project than the settings do.");
    expect(refusalForRestore({ writeTo: TEST, settingsProjectId: "", liveId: LIVE })).toContain("The settings name no project");
    expect(refusalForRestore({ writeTo: TEST, settingsProjectId: undefined, liveId: LIVE })).toContain("The settings name no project");
    // The settings name the live project, and the command names it too: still refused.
    expect(refusalForRestore({ writeTo: LIVE, settingsProjectId: LIVE, liveId: LIVE })).toContain("LIVE site");
  });
  it("NFR-08: a table the project lacks is named, and so is everything a project that is not empty holds", () => {
    expect(missingTables(["users", "room_applications", "fault_reports"], ["fault_reports", "users", "allocations"])).toEqual(["room_applications"]);
    expect(missingTables(["users"], ["users", "allocations"])).toEqual([]);
    expect(emptinessProblems({ tables: { users: 0, fault_reports: 0 }, accounts: 0, files: { [BUCKET]: 0 } })).toEqual([]);
    expect(emptinessProblems({ tables: { users: 14, fault_reports: 0, allocations: 1 }, accounts: 14, files: { [BUCKET]: 3 } })).toEqual([
      "table allocations: 1 row", "table users: 14 rows", "14 sign-in accounts", `bucket ${BUCKET}: 3 files`,
    ]);
    expect(emptinessProblems({ tables: {}, accounts: 1, files: null })).toEqual(["1 sign-in account"]);
  });
  it("NFR-08: the kind of a photo is read from its first bytes, and a file that is no picture has none", () => {
    expect(photoExtension(JPEG)).toBe("jpg");
    expect(photoExtension(PNG)).toBe("png");
    expect(photoExtension(WEBP)).toBe("webp");
    expect(photoExtension(new Uint8Array(Buffer.from("%PDF-1.7 not a picture")))).toBeNull();
    expect(photoExtension(new Uint8Array([]))).toBeNull();
  });
});

describe("a whole restore into a stand-in for an empty project", () => {
  it("NFR-08: every row comes back with its ID and its values, and the check at the end says so", async () => {
    const project = fakeProject(TABLES);
    const result = await restore(makeBackup(), project);
    expect(result.ok).toBe(true);
    expect(result.written).toEqual({ tables: 2, rows: 3, accounts: 3, files: null });
    expect(project.tables.get("users")!.size).toBe(2);
    expect(project.tables.get("users")!.get("test-student1")).toMatchObject({ $id: "test-student1", name: "Vardenis Pavardenis", dormitory: "Dormitory A", phoneEnc: "t1:made-up-cipher-text", $permissions: [] });
    expect(project.tables.get("fault_reports")!.get("report-0001")).toMatchObject({ title: "The tap in room 204 drips", photoIds: ["photo-0001"] });
    // The stamps of the service are those of the restore, and the check does not mind.
    expect(project.tables.get("users")!.get("test-admin")!.$createdAt).toBe("2027-01-05T08:00:00.000+00:00");
    expect(result.check!.tables.users).toMatchObject({ backup: 2, restored: 2, equal: true });
    expect(result.check!.tables.fault_reports).toMatchObject({ backup: 1, restored: 1, equal: true });
    expect(result.check!.accounts).toMatchObject({ backup: 3, restored: 3, equal: true });
    expect(describeRestore(result)).toContain(`${CHECK_PASSED}.`);
  });
  it("NFR-08: sign-in accounts come back with their ID, address, name, labels and blocked state, and without a password", async () => {
    const project = fakeProject(TABLES);
    await restore(makeBackup(), project);
    expect(project.people.get("test-admin")).toMatchObject({ email: "dfrmms.test.admin@example.com", name: "Test Administrator", labels: ["admin"], status: true });
    expect(project.people.get("test-lockout")).toMatchObject({ labels: ["student"], status: false });
    expect(project.people.get("test-student1")!.status).toBe(true);
    // No password was given for any account: a backup holds none.
    expect(project.passwords).toEqual([]);
    expect(describeRestore({ ok: true, project: TEST, written: { tables: 0, rows: 0, accounts: 0, files: null }, check: { tables: {}, accounts: compareAccounts([], []), files: null } })).toContain("every account needs a new one");
  });
  it("NFR-08: only creating calls are made, and the two calls on accounts act on accounts of this run", async () => {
    const project = fakeProject(TABLES);
    await restore(makeBackup(), project);
    expect([...new Set(project.writes())].sort()).toEqual(["create", "createRow", "updateLabels", "updateStatus"]);
    // Labels and the blocked state are set after the account was created, never before.
    expect(project.calls.indexOf("create")).toBeLessThan(project.calls.indexOf("updateLabels"));
    expect(project.calls.filter((name) => name === "updateStatus")).toHaveLength(1); // only the one blocked account
  });
  it("NFR-08: a project that holds a row is refused, and nothing is written", async () => {
    const project = fakeProject(TABLES);
    project.tables.get("allocations")!.set("alloc-1", { $id: "alloc-1", residentId: "somebody" });
    const result = await restore(makeBackup(), project);
    expect(result.ok).toBe(false);
    expect(result.refusal).toContain("NOT EMPTY");
    expect(result.details).toEqual(["table allocations: 1 row"]);
    expect(project.writes()).toEqual([]);
    expect(describeRestore(result)).toMatch(/^NOTHING WAS WRITTEN\./);
  });
  it("NFR-08: a project that holds a sign-in account is refused, and nothing is written", async () => {
    const project = fakeProject(TABLES);
    project.people.set("somebody", { $id: "somebody", email: "dfrmms.test.other@example.com", name: "", labels: [], status: true });
    const result = await restore(makeBackup(), project);
    expect(result.refusal).toContain("NOT EMPTY");
    expect(result.details).toEqual(["1 sign-in account"]);
    expect(project.writes()).toEqual([]);
  });
  it("NFR-08: a project that lacks a table of the backup is refused with the way to add it, and nothing is written", async () => {
    const project = fakeProject(["users"]);
    const result = await restore(makeBackup(), project);
    expect(result.ok).toBe(false);
    expect(result.refusal).toContain("npm run tp:setup");
    expect(result.details).toEqual(["table fault_reports"]);
    expect(project.writes()).toEqual([]);
  });
  it("NFR-08: a damaged backup is refused before the project is even asked", async () => {
    const folder = makeBackup();
    writeFileSync(join(folder, "table-users.json"), JSON.stringify([{ ...USERS[0], role: "student" }], null, 1));
    const project = fakeProject(TABLES);
    const result = await restore(folder, project);
    expect(result.ok).toBe(false);
    expect(result.refusal).toBe("The backup is damaged or incomplete.");
    expect(result.details).toEqual(["table-users.json: not the file the manifest describes"]);
    expect(project.calls).toEqual([]);
    // A folder that is not there, and a folder without a manifest.
    expect((await restore(join(folder, "no-such-folder"), project)).refusal).toBe("The backup folder was not found.");
    const empty = mkdtempSync(join(tmpdir(), "dfrmms-restore-test-"));
    temporary.push(empty);
    expect((await restore(empty, project)).refusal).toContain("no manifest.json");
    expect(project.calls).toEqual([]);
  });
  it("NFR-08: the wrong project, or the project of the live site, is refused before the backup is read or the project asked", async () => {
    const project = fakeProject(TABLES);
    const folder = makeBackup();
    expect((await restore(folder, project, { writeTo: undefined })).refusal).toContain("--write-to <project ID>");
    expect((await restore(folder, project, { writeTo: "anotherproject3" })).refusal).toContain("another project");
    expect((await restore(folder, project, { writeTo: LIVE, settingsProjectId: LIVE })).refusal).toContain("LIVE site");
    expect(project.calls).toEqual([]);
  });
  it("NFR-08: with photos, each photo comes back with its file ID and a name the buckets accept, and its content is compared", async () => {
    const project = fakeProject(TABLES, [BUCKET, "free-item-photos"]);
    const result = await restore(makeBackup({ photos: { "photo-0001": PNG, "photo-0002": JPEG } }), project, { files: true });
    expect(result.ok).toBe(true);
    expect(result.written!.files).toBe(2);
    expect(project.buckets.get(BUCKET)!.get("photo-0001")!.name).toBe("photo-0001.png");
    expect(project.buckets.get(BUCKET)!.get("photo-0002")!.name).toBe("photo-0002.jpg");
    expect([...project.buckets.get(BUCKET)!.get("photo-0001")!.bytes]).toEqual([...PNG]);
    expect(result.check!.files![BUCKET]).toMatchObject({ backup: 2, restored: 2, equal: true });
    expect(describeRestore(result)).toContain(`${CHECK_PASSED}, and so is every photo.`);
  });
  it("NFR-08: with photos, a bucket that holds a file is refused, and so is a backup with a file that is no picture", async () => {
    const held = fakeProject(TABLES, [BUCKET]);
    held.buckets.get(BUCKET)!.set("old-photo", { $id: "old-photo", name: "old-photo.png", bytes: PNG });
    const first = await restore(makeBackup({ photos: { "photo-0001": PNG } }), held, { files: true });
    expect(first.refusal).toContain("NOT EMPTY");
    expect(first.details).toEqual([`bucket ${BUCKET}: 1 file`]);
    expect(held.writes()).toEqual([]);

    const project = fakeProject(TABLES, [BUCKET]);
    const second = await restore(makeBackup({ photos: { "photo-0001": PNG, "letter-0002": new Uint8Array(Buffer.from("%PDF-1.7 made-up")) } }), project, { files: true });
    expect(second.refusal).toBe("The backup holds files that the buckets would refuse.");
    expect(second.details).toEqual([`bucket-${BUCKET}/letter-0002: not a JPEG, PNG or WebP picture`]);
    expect(project.writes()).toEqual([]);

    // A project without the bucket of the backup.
    const noBucket = await restore(makeBackup({ photos: { "photo-0001": PNG } }), fakeProject(TABLES, ["free-item-photos"]), { files: true });
    expect(noBucket.refusal).toContain("lacks buckets");
  });
  it("NFR-08: when what was read back differs from the backup, the check fails and names the table and the counts, never the content", async () => {
    const project = fakeProject(TABLES);
    // A service that loses one value while writing.
    const createRow = project.services.db.createRow;
    project.services.db.createRow = async (params) => createRow(params.rowId === "test-student1" ? { ...params, data: { ...params.data, dormitory: "Dormitory B" } } : params);
    const result = await restore(makeBackup(), project);
    expect(result.ok).toBe(false);
    expect(result.check!.tables.users).toMatchObject({ missing: 0, changed: 1, extra: 0, equal: false });
    expect(result.check!.tables.fault_reports.equal).toBe(true);
    const text = describeRestore(result);
    expect(text).toContain("RESTORE CHECK FAILED");
    expect(text).toContain("table users: 0 missing, 1 changed, 0 too many");
    expect(text).not.toContain(CHECK_PASSED);
    expect(text).not.toMatch(/Vardenis|Dormitory|example\.com|cipher/);
  });
  it("NFR-08: a write that the service refuses stops the restore, which then says where and that the project is partly filled", async () => {
    const project = fakeProject(TABLES);
    const createRow = project.services.db.createRow;
    project.services.db.createRow = async (params) => {
      if (params.tableId === "users" && params.rowId === "test-student1") throw refused(400, "row_invalid_structure");
      return createRow(params);
    };
    const result = await restore(makeBackup(), project);
    expect(result.ok).toBe(false);
    expect(result.stopped).toEqual({ at: "table users", kind: "row_invalid_structure" });
    expect(result.check).toBeUndefined();
    const text = describeRestore(result);
    expect(text).toContain("THE RESTORE STOPPED at table users (row_invalid_structure)");
    expect(text).toContain("npm run tp:empty");
    expect(text).not.toContain(CHECK_PASSED);
  });
  it("NFR-08: a write whose answer was lost is tried again, and \"already there\" on the second try counts as done", async () => {
    const project = fakeProject(TABLES);
    const createRow = project.services.db.createRow;
    let lost = 0;
    project.services.db.createRow = async (params) => {
      const row = await createRow(params);
      // The row arrived, but the connection broke before the answer: an error without a code of the service.
      if (params.rowId === "test-admin" && lost++ === 0) throw Object.assign(new Error("fetch failed"), { name: "TypeError" });
      return row;
    };
    const result = await restore(makeBackup(), project);
    expect(lost).toBe(1);
    expect(result.ok).toBe(true);
    expect(result.written!.rows).toBe(3);
    expect(project.tables.get("users")!.size).toBe(2);
  });
  it("NFR-08: what a restore prints is numbers and names of tables, never a row, an address or a name of a person", async () => {
    const project = fakeProject(TABLES, [BUCKET]);
    const text = describeRestore(await restore(makeBackup({ photos: { "photo-0001": PNG } }), project, { files: true }));
    expect(text).toContain(`Project ${TEST}: written 3 rows in 2 tables and 3 sign-in accounts (no passwords), 1 photos.`);
    expect(text).toMatch(/users\s+2\s+2\s+yes/);
    expect(text).toMatch(/\(sign-in accounts\)\s+3\s+3\s+yes/);
    expect(text).not.toMatch(/Vardenis|Test Administrator|example\.com|cipher|drips|test-student1/);
  });
});

describe("the source of the restore script", () => {
  const code = codeOf("scripts/backup-restore.mjs");

  it("NFR-08: the script has no call that removes anything, and none that changes a row or a file", () => {
    expect(code).not.toMatch(/\.(delete|upsert|increment|decrement)[A-Z]\w*\(/);
    expect(code).not.toMatch(/\.delete\(/);
    expect(code).not.toMatch(/\.update(Row|Rows|File|Table|Column|Bucket|Email|Name|Password|Phone|Prefs)\w*\(/);
    // What it calls on the service, all of it. The two "update" calls set the labels and the blocked state of an account it has just created.
    const calls = [...code.matchAll(/\b(?:db|accounts|storage)\.(\w+)\(/g)].map((m) => m[1]).sort();
    expect([...new Set(calls)]).toEqual(["create", "createFile", "createRow", "getFileDownload", "list", "listBuckets", "listFiles", "listRows", "listTables", "updateLabels", "updateStatus"]);
    // An account is created without a password.
    expect(code).not.toMatch(/password\s*:/);
  });
  it("NFR-08: every refusal comes before the first write, and the comparison is not left out by any ending but a stop", () => {
    const firstWrite = code.indexOf("db.createRow(");
    expect(firstWrite).toBeGreaterThan(0);
    for (const check of ["refusalForRestore({ writeTo, settingsProjectId, liveId })", "readBackup(folder, files)", "missingTables(tableIds, projectTables)", "emptinessProblems(held)"]) {
      expect(code.indexOf(check), check).toBeGreaterThan(0);
      expect(code.indexOf(check), check).toBeLessThan(firstWrite);
    }
    // The emptiness is looked at in every table of the project, not only in those of the backup.
    expect(code).toContain("for (const id of projectTables) held.tables[id] =");
    // After the writing nothing returns before the comparison, except the stop of a failed write.
    const after = code.slice(code.indexOf("written.files++"), code.indexOf("return { ok, project: settingsProjectId, written, check };"));
    expect(after.match(/\breturn\b/g)).toHaveLength(1);
    expect(after).toContain("stopped: { at, kind: kindOf(err) }");
    // The exit code is 1 whenever the result is not all equal.
    expect(code).toContain("process.exit(result.ok ? 0 : 1);");
  });
  it("NFR-08: the script prints only its own description of the result and the kind of an error", () => {
    const prints = [...code.matchAll(/console\.(?:log|error)\(([^\n]*)/g)].map((m) => m[1]);
    expect(prints).toHaveLength(2);
    expect(prints[0]).toBe("describeRestore(result));");
    expect(prints[1]).toContain("kindOf(err)");
    expect(code).not.toMatch(/console\.\w+\([^\n]*(APPWRITE_API_KEY|row\b|account\.email|JSON\.stringify)/);
    // The key is only ever handed to the client of the service.
    expect(code.match(/APPWRITE_API_KEY/g)).toHaveLength(1);
    expect(code).toContain(".setKey(process.env.APPWRITE_API_KEY)");
  });
});

describe("emptying the test project", () => {
  const filled = () => {
    const project = fakeProject(TABLES, [BUCKET]);
    for (const row of USERS) project.tables.get("users")!.set(row.$id, row);
    project.tables.get("fault_reports")!.set(REPORTS[0].$id, REPORTS[0]);
    for (const account of ACCOUNTS) project.people.set(account.$id, { ...account });
    project.buckets.get(BUCKET)!.set("photo-0001", { $id: "photo-0001", name: "test-student1__1.png", bytes: PNG });
    return project;
  };
  const empty = (project: ReturnType<typeof fakeProject>, extra: Record<string, unknown> = {}) =>
    emptyProject({ emptyArg: TEST, settingsProjectId: TEST, liveId: LIVE, ...extra }, project.services);

  it("NFR-08: the command must name the project of the settings", () => {
    expect(refusalForNaming(TEST, TEST)).toBeNull();
    expect(refusalForNaming(` ${TEST} `, TEST)).toBeNull();
    expect(refusalForNaming(undefined, TEST)).toBe("Name the project to empty: --empty <project ID>.");
    expect(refusalForNaming("", TEST)).toContain("--empty <project ID>");
    expect(refusalForNaming("anotherproject3", TEST)).toBe("`--empty` names another project than the settings do.");
    expect(refusalForNaming(TEST, "")).toContain("The settings name no project");
    expect(refusalForNaming(TEST, undefined)).toContain("The settings name no project");
  });
  it("NFR-08: a test project is emptied of rows, photos and sign-in accounts, and its tables and buckets stay", async () => {
    const project = filled();
    const result = await empty(project);
    expect(result).toEqual({ ok: true, project: TEST, removed: { tables: 3, rows: 3, files: 1, accounts: 3 } });
    for (const id of TABLES) expect(project.tables.get(id)!.size, id).toBe(0);
    expect(project.buckets.get(BUCKET)!.size).toBe(0);
    expect(project.people.size).toBe(0);
    expect([...project.tables.keys()]).toEqual(TABLES);
    expect([...project.buckets.keys()]).toEqual([BUCKET]);
    expect(describeEmptying(result)).toBe(`Test project ${TEST}: removed 3 rows from 3 tables, 1 photos and 3 sign-in accounts.\nThe tables, their columns and the buckets are still there.`);
  });
  it("NFR-08: a project with one sign-in account of a person is never emptied", async () => {
    const project = filled();
    project.people.set("a-person", { $id: "a-person", email: "somebody@university.example", name: "Somebody", labels: ["student"], status: true });
    const result = await empty(project);
    expect(result.ok).toBe(false);
    expect(result.refusal).toContain("1 sign-in account that is not a test account");
    expect(project.writes()).toEqual([]);
    expect(project.tables.get("users")!.size).toBe(2);
    expect(project.people.size).toBe(4);
    expect(describeEmptying(result)).toMatch(/^NOTHING WAS REMOVED\./);
    // An account without an address is not a test account either.
    const other = filled();
    other.people.set("no-address", { $id: "no-address", email: "", name: "", labels: [], status: true });
    expect((await empty(other)).ok).toBe(false);
    expect(other.writes()).toEqual([]);
  });
  it("NFR-08: the project of the live site is never emptied, and neither is a project the command did not name", async () => {
    const project = filled();
    expect((await empty(project, { emptyArg: LIVE, settingsProjectId: LIVE })).refusal).toContain("LIVE site");
    expect((await empty(project, { emptyArg: undefined })).refusal).toContain("--empty <project ID>");
    expect((await empty(project, { emptyArg: "anotherproject3" })).refusal).toContain("another project");
    expect((await empty(project, { settingsProjectId: "" })).refusal).toContain("The settings name no project");
    // Refused before the project was asked anything.
    expect(project.calls).toEqual([]);
    expect(project.people.size).toBe(3);
  });
  it("NFR-08: the three guards are checked before the first removal", () => {
    const code = codeOf("scripts/test-project-empty.mjs");
    const body = code.slice(code.indexOf("export async function emptyProject("));
    const removals = ["db.deleteRow(", "storage.deleteFile(", "accounts.delete("].map((call) => body.indexOf(call));
    for (const at of removals) expect(at).toBeGreaterThan(0);
    const firstRemoval = Math.min(...removals);
    const guards = ["refusalForNaming(emptyArg, settingsProjectId)", "refusalForTestProject(settingsProjectId, liveId)", "refusalForAccounts(everyAccount.map((account) => account.email))"];
    let last = 0;
    for (const guard of guards) {
      const at = body.indexOf(guard);
      expect(at, guard).toBeGreaterThan(last); // in this order
      expect(at, guard).toBeLessThan(firstRemoval);
      last = at;
    }
    // Each guard ends the run with a refusal.
    expect(body.slice(0, firstRemoval).match(/return \{ ok: false, refusal: \w+ \};/g)).toHaveLength(3);
    // The third guard looks at every account of the project, not at the first page only.
    expect(body).toContain("const everyAccount = await everyItem(async (cursor) => (await accounts.list({ queries: paged(cursor) })).users);");
    // These are the only removing calls of the script, and it creates and changes nothing.
    expect([...new Set([...code.matchAll(/\b(?:db|accounts|storage)\.(\w+)\(/g)].map((m) => m[1]))].sort()).toEqual(["delete", "deleteFile", "deleteRow", "list", "listBuckets", "listFiles", "listRows", "listTables"]);
  });
  it("NFR-08: the emptying prints numbers only, never a row, an address or a key", () => {
    const code = codeOf("scripts/test-project-empty.mjs");
    const prints = [...code.matchAll(/console\.(?:log|error)\(([^\n]*)/g)].map((m) => m[1]);
    expect(prints).toHaveLength(2);
    expect(prints[0]).toBe("describeEmptying(result));");
    expect(prints[1]).not.toMatch(/row|account|email|KEY/);
    expect(code.match(/APPWRITE_API_KEY/g)).toHaveLength(1);
    expect(describeEmptying({ ok: true, project: TEST, removed: { tables: 35, rows: 120, files: 4, accounts: 14 } })).not.toMatch(/example\.com|Vardenis/);
  });
});

describe("the document of the restore", () => {
  const document = read("docs/restore.md");

  it("NFR-08: it names both commands, every refusal and what a restore cannot bring back", () => {
    for (const text of ["npm run tp:restore", "npm run tp:empty", "--write-to", "--empty", "NOT EMPTY", "npm run tp:setup", CHECK_PASSED, "DATA_ENCRYPTION_KEY", "password"]) {
      expect(document, text).toContain(text);
    }
    // The try uses made-up data only.
    expect(document).toMatch(/made-up data/);
  });
});
