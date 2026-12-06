import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { ROLES } from "../../lib/roles";
import { SEED_ACCOUNTS, SEED_DORMITORY, SEED_PREFIX, SEED_ROOMS, SEED_ROOM_TYPE, WRITE_FLAG, describeSeed, writeRefusal } from "../../lib/seed-plan";

const script = readFileSync("scripts/seed-demo.mjs", "utf8");

describe("the demo seed", () => {
  it("FR-SEED-01: without the flag that names the project, the seed is a dry run", () => {
    expect(writeRefusal([], "project-1")).toBe("dry run");
    expect(writeRefusal(["--yes", "--force", "write"], "project-1")).toBe("dry run");
  });
  it("FR-SEED-01: the seed writes only when the command names exactly the project the settings point at", () => {
    expect(writeRefusal([`${WRITE_FLAG}project-1`], "project-1")).toBeNull();
    for (const named of ["project-2", "", "PROJECT-1", "project-1 ", "*"]) {
      const refusal = writeRefusal([`${WRITE_FLAG}${named}`], "project-1");
      expect(refusal, named).not.toBeNull();
      expect(refusal, named).not.toBe("dry run");
    }
    expect(writeRefusal([`${WRITE_FLAG}project-1`], undefined)).toMatch(/missing/);
  });
  it("FR-SEED-01: the script decides by that rule before it connects to anything", () => {
    expect(script.indexOf("writeRefusal(process.argv.slice(2), projectId)")).toBeGreaterThan(0);
    expect(script.indexOf("writeRefusal(")).toBeLessThan(script.indexOf("new Client()"));
  });
  it("FR-SEED-01: the seed only creates; it never changes or deletes anything", () => {
    expect(script).not.toMatch(/deleteRow|updateRow|upsertRow|users\.delete|deleteTable|deleteColumn|updateEmail|updatePassword/);
  });
  it("FR-SEED-01: every demo person is made up and says so: Demo in the name (not SAMPLE, since 2026-12-06, D90), an address at example.com, an ID that starts with seed-", () => {
    expect(SEED_ACCOUNTS.length).toBeGreaterThanOrEqual(4);
    for (const a of SEED_ACCOUNTS) {
      expect(a.id.startsWith(SEED_PREFIX), a.id).toBe(true);
      expect(a.email, a.id).toMatch(/^dfrmms\.seed\.[a-z0-9]+@example\.com$/);
      expect(a.name, a.id).toMatch(/^Demo (?!.*SAMPLE)/);
      expect(ROLES).toContain(a.role);
    }
    expect(new Set(SEED_ACCOUNTS.map((a) => a.id)).size).toBe(SEED_ACCOUNTS.length);
    expect(new Set(SEED_ACCOUNTS.map((a) => a.email)).size).toBe(SEED_ACCOUNTS.length);
  });
  it("FR-SEED-01: the demo dormitory, its room type and its rooms say Demo and carry the seed prefix", () => {
    for (const thing of [SEED_DORMITORY, SEED_ROOM_TYPE, ...SEED_ROOMS]) expect(thing.id.startsWith(SEED_PREFIX), thing.id).toBe(true);
    expect(SEED_DORMITORY.name).toMatch(/^Demo (?!.*SAMPLE)/);
    expect(SEED_DORMITORY.address).toMatch(/^Demo (?!.*SAMPLE)/);
    expect(SEED_ROOM_TYPE.name).toMatch(/^Demo (?!.*SAMPLE)/);
  });
  it("FR-SEED-01: the seed creates no administrator", () => {
    expect(SEED_ACCOUNTS.some((a) => a.role === "admin")).toBe(false);
  });
  it("FR-SEED-01: every demo resident lives in a demo room that exists, and the demo warden runs the demo dormitory", () => {
    for (const a of SEED_ACCOUNTS.filter((account) => account.role === "student")) expect(SEED_ROOMS.some((room) => room.number === a.roomNumber), a.id).toBe(true);
    const wardens = SEED_ACCOUNTS.filter((a) => a.role === "warden");
    expect(wardens).toHaveLength(1);
    expect(wardens[0].wardenOfDemoDormitory).toBe(true);
  });
  it("FR-SEED-01: the dry run lists everything the seed would create, one line each", () => {
    const lines = describeSeed();
    expect(lines).toHaveLength(2 + SEED_ROOMS.length + SEED_ACCOUNTS.length);
    for (const a of SEED_ACCOUNTS) expect(lines.some((line) => line.includes(a.email)), a.email).toBe(true);
  });
  it("FR-SEED-01: no password is written in the seed; it comes from a setting described without a value", () => {
    expect(script).toContain("SEED_USER_PASSWORD: password } = process.env");
    expect(script).not.toMatch(/password\s*[:=]\s*["'`]/);
    expect(readFileSync(".env.example", "utf8")).toMatch(/^SEED_USER_PASSWORD=\s*$/m);
  });
});
