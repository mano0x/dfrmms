/**
 * Group E of the order of 2026-12-07, items 21 and 22: the public page
 * "Emergency help", the duty numbers of the dormitories, the poster and the
 * monthly summary, tested against the running application (Appwrite
 * backend). Run with:
 *   npm run test:api -- tests/api/emergency.test.ts
 *
 * This file writes nothing. It reads pages and asks the two addresses of
 * the duty numbers for refusals. **Saving a duty number is not run here:**
 * it would change the row of a real dormitory and show a made-up number on
 * a page everybody can open.
 * Requirements FR-UX-03, FR-UX-19 and FR-UX-15 (docs/emergency.md, docs/poster.md).
 */
import { Query } from "node-appwrite";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { BASE, RUN_STARTED, call, persistently, removeTestEvents, signIn, tablesDB } from "./helpers";

const DB = "dfrmms";
let student4 = "", tech1 = "", admin = "", warden = "", cleaner = "";
let before: { id: string; dutyPhone: string | null; dutyPhoneSetAt: string | null }[] = [];

type DutyLine = { dormitoryId: string; dormitoryName: string; phone: string | null; setAt: string | null; setByName: string | null };
const page = (path: string, cookie?: string) => fetch(BASE + path, { headers: cookie ? { Cookie: cookie } : {}, redirect: "manual" });
const set = (cookie: string | undefined, id: string, body: unknown, origin?: string) => call(`/api/emergency/${id}`, { method: "PATCH", cookie, body, origin });
const dormitories = async () =>
  (await tablesDB.listRows({ databaseId: DB, tableId: "dormitories", queries: [Query.limit(100)] })).rows.map((row) => ({ id: row.$id, dutyPhone: (row.dutyPhone as string | null) ?? null, dutyPhoneSetAt: (row.dutyPhoneSetAt as string | null) ?? null }));

beforeAll(async () => {
  [student4, tech1, admin, warden, cleaner] = await Promise.all([signIn("student4"), signIn("tech1"), signIn("admin"), signIn("warden"), signIn("cleaner")]);
  before = await dormitories();
});
afterAll(async () => {
  await persistently(() => removeTestEvents(RUN_STARTED));
});

describe("emergency help", () => {
  it("FR-UX-03: the page opens without signing in, and for every role, and says to call 112", async () => {
    for (const [name, cookie] of [["nobody", undefined], ["student", student4], ["technician", tech1], ["warden", warden], ["cleaner", cleaner], ["administrator", admin]] as const) {
      const res = await page("/emergency", cookie);
      expect(res.status, name).toBe(200);
      const html = await res.text();
      expect(html.includes("href=\"tel:112\""), name).toBe(true);
      expect(html.includes("Emergency? Call 112"), name).toBe(true);
      // The page holds no account: no e-mail address of anybody.
      expect(/[A-Za-z0-9._-]+@[A-Za-z0-9-]+\.[a-z]{2,}/.test(html), name).toBe(false);
    }
  });
  it("FR-UX-03: no address under /api answers without a session, and only an administrator reads the list", async () => {
    expect((await call("/api/emergency")).status).toBe(401);
    for (const [name, cookie] of [["student", student4], ["technician", tech1], ["warden", warden], ["cleaner", cleaner]] as const) expect((await call("/api/emergency", { cookie })).status, name).toBe(403);
    const res = await call("/api/emergency", { cookie: admin });
    expect(res.status).toBe(200);
    const list = res.data.dormitories as DutyLine[];
    expect(list.length).toBeGreaterThan(0);
    for (const line of list) expect(Object.keys(line).sort()).toEqual(["dormitoryId", "dormitoryName", "phone", "setAt", "setByName"]);
    expect(list.map((line) => line.dormitoryName)).toEqual(expect.arrayContaining(["Dormitory A", "Dormitory B"]));
    // The list is what is stored.
    for (const line of list) expect(line.phone, line.dormitoryName).toBe(before.find((row) => row.id === line.dormitoryId)!.dutyPhone);
    // The address only reads.
    for (const method of ["POST", "PATCH", "DELETE"]) expect((await call("/api/emergency", { method, cookie: admin, body: {} })).status, method).toBe(405);
  });
  it("FR-UX-03: only an administrator sets a number, from this site, for a dormitory the server knows, and only a telephone number", async () => {
    const id = before[0].id;
    expect((await set(undefined, id, { phone: "+370 600 00077" })).status).toBe(401);
    for (const [name, cookie] of [["student", student4], ["technician", tech1], ["warden", warden], ["cleaner", cleaner]] as const) expect((await set(cookie, id, { phone: "+370 600 00077" })).status, name).toBe(403);
    expect((await set(admin, id, { phone: "+370 600 00077" }, "https://evil.example")).status).toBe(403);
    for (const bad of [{}, { phone: 112 }, { phone: "12" }, { phone: "call the warden" }, { phone: "+370 600 00077 ext. 5" }, { phone: "1".repeat(16) }, { phone: "<b>112</b>" }])
      expect((await set(admin, id, bad)).status, JSON.stringify(bad)).toBe(400);
    for (const unknown of ["no-such-dormitory", "test-student4", "bad%20id"]) expect((await set(admin, unknown, { phone: "+370 600 00077" })).status, unknown).toBe(404);
    // Nothing of all this was written.
    expect(await dormitories()).toEqual(before);
    const { total } = await tablesDB.listRows({ databaseId: DB, tableId: "security_events", queries: [Query.equal("type", "duty-phone-set"), Query.greaterThan("createdAt", RUN_STARTED), Query.limit(1)] });
    expect(total).toBe(0);
  });
});

describe("the poster", () => {
  it("FR-UX-19: the poster opens without signing in, with the address the visitor typed, both languages and 112", async () => {
    const res = await page("/poster");
    expect(res.status).toBe(200);
    const html = await res.text();
    expect(html.includes(new URL(BASE).host)).toBe(true);
    expect(html.includes("Something broken? Report it online.")).toBe(true);
    expect(html.includes("lang=\"lt\"")).toBe(true);
    expect(html.includes("112")).toBe(true);
    expect(/[A-Za-z0-9._-]+@[A-Za-z0-9-]+\.[a-z]{2,}/.test(html)).toBe(false);
  });
});

describe("the monthly summary", () => {
  it("FR-UX-15: only an administrator opens the summary; everybody else is sent away by the server", async () => {
    expect((await page("/admin/statistics/summary", admin)).status).toBe(200);
    for (const [name, cookie] of [["nobody", undefined], ["student", student4], ["technician", tech1], ["warden", warden], ["cleaner", cleaner]] as const) {
      const res = await page("/admin/statistics/summary", cookie);
      expect([302, 303, 307, 308], name).toContain(res.status);
    }
  });
});
