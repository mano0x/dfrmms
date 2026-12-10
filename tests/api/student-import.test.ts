/**
 * Students from a file and the invitation e-mail (Group G of the order of
 * 2026-12-07, item 30), tested against the running application (Appwrite
 * backend). Run with:
 *   npm run test:api -- tests/api/student-import.test.ts
 *
 * Part one checks files and makes nothing: no account, no e-mail. Part two
 * makes one made-up student (an address that starts with dfrmms.stutest.)
 * from a file, which makes Appwrite send an invitation e-mail to that
 * made-up address at example.com, and sends it once more. Decision D45 says
 * that this needs the owner's word, so part two runs only when the setting
 * DFRMMS_SEND_TEST_INVITES is "yes"; otherwise its tests are left out and
 * counted as such. Afterwards the file removes the made-up student (account,
 * profile, stay, notifications) and the log entries of the run.
 * Requirements FR-UX-13 and FR-UX-16 (docs/student-import.md).
 */
import { Query } from "node-appwrite";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { ImportCheck } from "../../lib/student-import";
import { IMPORT_MAX_CHARS } from "../../lib/student-import";
import { RUN_STARTED, call, persistently, removeTestEvents, signIn, tablesDB, users } from "./helpers";

const DB = "dfrmms";
const RUN = Date.now().toString(36);
const EMAIL_PREFIX = "dfrmms.stutest.import.";
const SEND = process.env.DFRMMS_SEND_TEST_INVITES === "yes";
const HEADER = "name,email,studentNumber,university,dormitory,room,bed,startDate";
let admin = "", student1 = "", warden = "";
let freeRoom = "";

const all = async (tableId: string, queries: string[] = []) => (await tablesDB.listRows({ databaseId: DB, tableId, queries: [...queries, Query.limit(500)] })).rows;
const drop = (tableId: string, rowId: string) => tablesDB.deleteRow({ databaseId: DB, tableId, rowId }).catch(() => {});
const send = (cookie: string | undefined, body: Record<string, unknown>, origin?: string) => call("/api/students/import", { method: "POST", cookie, body, origin });
const line = (who: string, over: Partial<Record<"room" | "dormitory" | "email" | "number" | "bed", string>> = {}) =>
  [`Made-up ${who}`, over.email ?? `${EMAIL_PREFIX}${RUN}.${who}@example.com`, over.number ?? `I${RUN}${who}`.slice(0, 20), "", over.dormitory ?? "Dormitory A", over.room ?? freeRoom, over.bed ?? "", ""].join(",");

async function cleanUp() {
  const made = await all("users", [Query.startsWith("email", EMAIL_PREFIX)]);
  const accounts: string[] = [];
  for (let offset = 0; offset < 5000; offset += 100) {
    const page = await users.list({ queries: [Query.limit(100), Query.offset(offset)] });
    accounts.push(...page.users.filter((u) => u.email.startsWith(EMAIL_PREFIX) && u.email.endsWith("@example.com")).map((u) => u.$id));
    if (page.users.length < 100) break;
  }
  for (const id of new Set([...made.map((p) => p.$id as string), ...accounts])) {
    for (const s of await all("allocations", [Query.equal("residentId", id)])) await drop("allocations", s.$id);
    for (const n of await all("notifications", [Query.equal("userId", id)])) await drop("notifications", n.$id);
    await drop("users", id);
    await users.delete({ userId: id }).catch(() => users.delete({ userId: id }).catch(() => {}));
  }
}

beforeAll(async () => {
  [admin, student1, warden] = await Promise.all(["admin", "student1", "warden"].map((name) => signIn(name)));
  await persistently(cleanUp);
  // A room of Dormitory A with a free place today, from the administrator's own page.
  const rooms = (await call("/api/accommodation", { cookie: admin })).data.rooms as { dormitoryId: string; number: string; status: string; capacity: number; occupiedToday: number; upcoming: number }[];
  freeRoom = rooms.find((r) => r.dormitoryId === "dorm-dormitory-a" && r.status === "available" && r.occupiedToday + r.upcoming < r.capacity)?.number ?? "";
}, 120_000);

afterAll(async () => {
  await persistently(cleanUp);
  await persistently(() => removeTestEvents(RUN_STARTED));
});

describe("students from a file: checking", () => {
  it("FR-UX-13: only an administrator sends a file, from this site", async () => {
    const csv = `${HEADER}\n${line("one")}`;
    for (const [name, cookie] of [["student", student1], ["warden", warden]] as const) expect((await send(cookie, { csv })).status, name).toBe(403);
    expect((await send(undefined, { csv })).status).toBe(401);
    expect((await send(admin, { csv }, "https://evil.example")).status).toBe(403);
  });
  it("FR-UX-13: checking shows every line with what is wrong, and makes nothing", async () => {
    expect(freeRoom, "no room of Dormitory A has a free place").not.toBe("");
    const before = (await all("users", [Query.startsWith("email", EMAIL_PREFIX)])).length;
    const csv = [
      HEADER,
      line("good"),
      line("nodorm", { dormitory: "No Such Dormitory" }),
      line("noroom", { room: "no-such-room" }),
      line("again", { email: `${EMAIL_PREFIX}${RUN}.good@example.com` }),
      // No test account has a student ID, and a real student's ID is never used in a test: the rule of "ID already taken"
      // is checked by tests/unit/student-import.test.ts. This line has no ID at all.
      line("noid", { number: "" }),
      line("exists", { email: "dfrmms.test.student1@example.com" }),
      line("nobed", { bed: "Z" }),
    ].join("\n");
    const res = await send(admin, { csv });
    expect(res.status).toBe(200);
    const check = res.data as ImportCheck;
    const by = (n: number) => check.lines.find((l) => l.line === n)!;
    expect(by(2).problems).toEqual([]);
    expect(by(3).problems).toContain("No dormitory in use is called \"No Such Dormitory\".");
    expect(by(4).problems).toContain("Dormitory A has no room \"no-such-room\".");
    expect(by(5).problems).toContain("The same e-mail address as line 2.");
    expect(by(6).problems).toContain("The student ID must be at least 3 characters.");
    expect(by(7).problems).toContain("An account with this e-mail address already exists.");
    expect(by(8).problems).toContain(`Room ${freeRoom} has no bed "Z".`);
    expect(check).toMatchObject({ ready: 1, wrong: 6 });
    expect(JSON.stringify(check)).not.toMatch(/test-student1/);
    expect((await all("users", [Query.startsWith("email", EMAIL_PREFIX)])).length).toBe(before);
  });
  it("FR-UX-13: a file that is too large, without the columns, or more than five lines to make at once is refused", async () => {
    expect((await send(admin, { csv: `${HEADER}\n${"x".repeat(IMPORT_MAX_CHARS + 10)}` })).status).toBe(400);
    expect((await send(admin, { csv: "name,email\nA,b" })).data.error).toBe("The first line must name the columns. Missing: studentNumber, dormitory, room.");
    expect((await send(admin, { csv: `${HEADER}\n${line("one")}`, create: [2, 3, 4, 5, 6, 7] })).status).toBe(400);
  });
});

describe.skipIf(!SEND)("students from a file: making, with an invitation e-mail (only with DFRMMS_SEND_TEST_INVITES=yes)", () => {
  it("FR-UX-16: a line without a problem is made with an invitation; the account has no starting password to change", async () => {
    const csv = `${HEADER}\n${line("made")}`;
    const res = await send(admin, { csv, create: [2] });
    expect(res.status).toBe(200);
    expect((res.data as ImportCheck).lines[0]).toMatchObject({ created: true, problems: [] });
    const profile = (await all("users", [Query.equal("email", `${EMAIL_PREFIX}${RUN}.made@example.com`)]))[0];
    expect(profile?.role).toBe("student");
    const account = await users.get({ userId: profile.$id });
    expect(account.labels).toEqual(["student"]);
    expect((await all("allocations", [Query.equal("residentId", profile.$id)])).length).toBe(1);
    const invited = await all("security_events", [Query.equal("type", "invitation-sent"), Query.equal("subjectId", profile.$id)]);
    expect(invited.length).toBe(1);
    expect(invited[0].detail).not.toMatch(/@/);
    expect((await all("security_events", [Query.equal("type", "students-imported"), Query.greaterThan("createdAt", RUN_STARTED)])).length).toBe(1);
    // The same line again is now a line with a problem: the account exists.
    expect(((await send(admin, { csv })).data as ImportCheck).lines[0].problems).toContain("An account with this e-mail address already exists.");
  });
  it("FR-UX-16: \"Send the invitation again\" sends it once more, for administrators only", async () => {
    const profile = (await all("users", [Query.equal("email", `${EMAIL_PREFIX}${RUN}.made@example.com`)]))[0];
    expect((await call(`/api/students/${profile.$id}/invite`, { method: "POST", cookie: student1, body: {} })).status).toBe(403);
    expect((await call("/api/students/no-such-student/invite", { method: "POST", cookie: admin, body: {} })).status).toBe(404);
    const again = await call(`/api/students/${profile.$id}/invite`, { method: "POST", cookie: admin, body: {} });
    expect(again.status).toBe(200);
    expect(typeof again.data.invitationSent).toBe("boolean");
    expect((await all("security_events", [Query.equal("type", "invitation-sent"), Query.equal("subjectId", profile.$id)])).length).toBe(2);
  });
});
