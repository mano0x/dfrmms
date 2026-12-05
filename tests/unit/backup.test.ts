import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { ACCOUNT_SECRETS, BACKUP_FOLDER, describeExport, everyItem, folderNameFor, sha256, withoutSecrets } from "../../scripts/backup-export.mjs";

/**
 * The export of the project's data to this computer (NFR-08, open decision
 * O12; scripts/backup-export.mjs). Only the rules are tested here: the
 * script was not run against the project by these tests, and a restore
 * does not exist.
 */
const read = (path: string): string => readFileSync(path, "utf8").replace(/\r\n/g, "\n");
const script = read("scripts/backup-export.mjs");
/** The script without its comments, so that a word in an explanation is not taken for a call. */
const code = script.split("\n").filter((line) => !line.trim().startsWith("//")).join("\n");

describe("the export of the project's data", () => {
  it("NFR-08: the script only reads: it has no call that creates, changes or removes anything in the project", () => {
    expect(code).not.toMatch(/\.(create|update|upsert|delete|increment|decrement|put|patch)[A-Z]\w*\(/);
    // What it calls on the service, all of it.
    const calls = [...code.matchAll(/\b(?:db|storage|accounts)\.(\w+)\(/g)].map((m) => m[1]).sort();
    expect([...new Set(calls)]).toEqual(["getFileDownload", "list", "listBuckets", "listFiles", "listRows", "listTables"]);
    // It writes files on this computer, into its own folder only.
    // The first thing each write is given is the export's folder, or a path that starts with it.
    const targets = [...code.matchAll(/(?:writeFileSync|mkdirSync)\(([^,)]+)/g)].map((m) => m[1]);
    expect(targets.length).toBeGreaterThanOrEqual(4);
    for (const target of targets) expect(target).toMatch(/^(folder|join\(folder)$/);
    expect(code).toContain("const folder = join(BACKUP_FOLDER, folderNameFor(now));");
  });
  it("NFR-08: no password hash is written into a backup", () => {
    expect([...ACCOUNT_SECRETS]).toEqual(["password", "hash", "hashOptions"]);
    const account = { $id: "u1", name: "Vardenis Pavardenis", email: "v@example.com", labels: ["student"], password: "$argon2id$made-up", hash: "argon2", hashOptions: { memoryCost: 2048 } };
    expect(withoutSecrets(account)).toEqual({ $id: "u1", name: "Vardenis Pavardenis", email: "v@example.com", labels: ["student"] });
    expect(JSON.stringify(withoutSecrets(account))).not.toMatch(/argon|memoryCost/);
    // Every account goes through it before anything is saved.
    expect(code).toMatch(/accounts\.list\(\{ queries: paged\(cursor\) \}\)\)\.users\)\)\.map\(withoutSecrets\);/);
  });
  it("NFR-08: a list is read to its end, a hundred items at a time, each page after the last item of the one before", async () => {
    const all = Array.from({ length: 230 }, (_, i) => ({ $id: `row-${String(i).padStart(3, "0")}` }));
    const asked: (string | null)[] = [];
    const items = await everyItem(async (cursor: string | null) => {
      asked.push(cursor);
      const from = cursor ? all.findIndex((row) => row.$id === cursor) + 1 : 0;
      return all.slice(from, from + 100);
    });
    expect(items).toHaveLength(230);
    expect(asked).toEqual([null, "row-099", "row-199"]);
    // A list of exactly one hundred is asked once more, and that page is empty.
    const exact: (string | null)[] = [];
    expect(await everyItem(async (cursor: string | null) => (exact.push(cursor), cursor ? [] : all.slice(0, 100)))).toHaveLength(100);
    expect(exact).toEqual([null, "row-099"]);
  });
  it("NFR-08: each export gets a folder of its own, named by its time, inside a folder that Git ignores", () => {
    expect(BACKUP_FOLDER).toBe("backups");
    expect(folderNameFor(new Date("2026-12-05T10:30:07.123Z"))).toBe("2026-12-05T10-30-07Z");
    expect(read(".gitignore")).toMatch(/^backups\/$/m);
    expect(read("package.json")).toContain("\"backup:export\": \"node --env-file=.env.local scripts/backup-export.mjs\"");
    expect(sha256("abc")).toBe("ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad");
  });
  it("NFR-08: what it prints is numbers and a warning, never a row", () => {
    const manifest = { project: "made-up-project", tables: { users: { rows: 18, sha256: "x" }, fault_reports: { rows: 7, sha256: "y" } }, accounts: { count: 18 }, files: null };
    const text = describeExport({ folder: "backups/2026-12-05T10-30-07Z", manifest });
    expect(text).toContain("exported 2 tables with 25 rows and 18 sign-in accounts (no password hashes); photos were not asked for (--files).");
    expect(text).toContain("It holds personal data of real people.");
    expect(describeExport({ folder: "f", manifest: { ...manifest, files: { a: { count: 2 }, b: { count: 1 } } } })).toContain(", and 3 photos.");
    // The script says itself that a restore is not built.
    expect(script).toMatch(/RESTORE is not built\./);
  });
});
