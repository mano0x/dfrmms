/**
 * Fast mode, section 5: notices of the dormitory office, tested against the
 * running application (Appwrite backend). Run with:
 *   npm run test:api -- tests/api/office-notices.test.ts
 *
 * Every notice the tests publish carries a word made for this run in its
 * title and is removed from the database afterwards (the application itself
 * never deletes a notice; this uses the server key and exists only for the
 * tests). While the tests run, test students see test banners; real
 * students of "Dormitory A" would see them too, for those minutes.
 * Requirements FR-NOT-01 to FR-NOT-05 (docs/office-notices.md), and since
 * Group E of the order of 2026-12-07 FR-NOT-09 (a draft), FR-NOT-10 (an
 * edit) and FR-NOT-11 (sent as a notification). **The sending itself is
 * not run here:** it would notify the real students of the live project.
 * A draft and a notice that starts in two hours are shown to no student.
 */
import { Query } from "node-appwrite";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { NOTICES_PER_HOUR } from "../../lib/office-notices";
import { clockParts } from "../../lib/visit-time";
import { RUN_STARTED, call, persistently, removeTestEvents, signIn, tablesDB } from "./helpers";

const DB = "dfrmms";
const WORD = `Notice${Date.now().toString(36)}`;
let student1 = "", student2 = "", tech1 = "", admin = "", warden = "";
let dormA = "", dormB = "";

type Listed = { id: string; title: string; message: string; type: string; dormitoryId: string | null; dormitoryName: string | null; startsAt: string; endsAt: string | null; createdAt: string; authorName: string | null; state: string };
type Banner = Record<string, unknown> & { id: string; title: string; type: string };
const publish = (cookie: string | undefined, body: Record<string, unknown>, origin?: string) => call("/api/office-notices", { method: "POST", cookie, body, origin });
const remove = (cookie: string | undefined, id: string, body: Record<string, unknown>, origin?: string) => call(`/api/office-notices/${id}`, { method: "PATCH", cookie, body: { action: "remove", ...body }, origin });
const edit = (cookie: string | undefined, id: string, body: Record<string, unknown>, origin?: string) => call(`/api/office-notices/${id}`, { method: "PATCH", cookie, body: { action: "edit", ...body }, origin });
const changes = async (id: string) =>
  (await tablesDB.listRows({ databaseId: DB, tableId: "security_events", queries: [Query.equal("type", "office-notice-changed"), Query.equal("targetId", id), Query.greaterThan("createdAt", RUN_STARTED), Query.orderAsc("createdAt"), Query.limit(50)] })).rows;
const sentNotices = async () =>
  (await tablesDB.listRows({ databaseId: DB, tableId: "notifications", queries: [Query.equal("type", "office-notice"), Query.greaterThan("createdAt", RUN_STARTED), Query.limit(1)] })).total;
const listed = async () => ((await call("/api/office-notices", { cookie: admin })).data.notices as Listed[]).filter((n) => n.title.includes(WORD));
const banners = async (cookie: string) => ((await call("/api/office-notices", { cookie })).data.banners as Banner[]).filter((n) => n.title.includes(WORD));
const row = (id: string) => tablesDB.getRow({ databaseId: DB, tableId: "office_notices", rowId: id });
const mine = async () => (await tablesDB.listRows({ databaseId: DB, tableId: "office_notices", queries: [Query.contains("title", WORD), Query.limit(200)] })).rows;
/** A day and time on the dormitory's clock, this many minutes from now, as the form sends it. */
const typed = (minutes: number) => { const { date, time } = clockParts(new Date(Date.now() + minutes * 60_000)); return `${date}T${time}`; };
const good = (over: Record<string, unknown> = {}) => ({ title: `${WORD} hot water off`, message: "The boiler is being serviced. There is no need to report it.", type: "planned-work", ...over });
const sweep = async () => {
  for (let round = 0; round < 10; round++) {
    const { rows } = await tablesDB.listRows({ databaseId: DB, tableId: "office_notices", queries: [Query.startsWith("title", "Notice"), Query.equal("createdById", "test-admin"), Query.limit(100)] });
    if (!rows.length) break;
    for (const n of rows) await tablesDB.deleteRow({ databaseId: DB, tableId: "office_notices", rowId: n.$id }).catch(() => {});
  }
};

beforeAll(async () => {
  await sweep(); // an earlier run may have stopped before its own clean-up
  [student1, student2, tech1, admin, warden] = await Promise.all([signIn("student1", "student"), signIn("student2", "student"), signIn("tech1", "technician"), signIn("admin", "admin"), signIn("warden", "warden")]);
  // student1 lives in Dormitory A and student2 in Dormitory B (the test accounts' rooms).
  const { rows } = await tablesDB.listRows({ databaseId: DB, tableId: "dormitories", queries: [Query.limit(50)] });
  dormA = rows.find((d) => d.name === "Dormitory A")!.$id;
  dormB = rows.find((d) => d.name === "Dormitory B")!.$id;
});
afterAll(async () => {
  await persistently(sweep);
  await persistently(() => removeTestEvents(RUN_STARTED));
});

describe("publishing a notice", () => {
  it("FR-NOT-01: only an administrator publishes, from this site", async () => {
    for (const [name, cookie] of [["student", student1], ["technician", tech1], ["warden", warden]] as const) expect((await publish(cookie, good())).status, name).toBe(403);
    expect((await publish(undefined, good())).status).toBe(401);
    expect((await publish(admin, good(), "https://evil.example")).status).toBe(403);
    expect(await mine()).toHaveLength(0);
  });
  it("FR-NOT-01: a notice without a title, a message or a type, or for a dormitory that does not exist, is refused", async () => {
    for (const bad of [
      { title: "ab" }, { title: undefined }, { title: "x".repeat(121) }, { message: "abcd" }, { message: undefined }, { message: "x".repeat(1001) }, { type: "party" }, { type: undefined },
      { dormitoryId: "no-such-dormitory" }, { dormitoryId: "bad id!" }, { startsAt: "tomorrow" }, { endsAt: "2026-02-31T09:00" },
      { startsAt: typed(120), endsAt: typed(60) }, { endsAt: typed(-60) }, { startsAt: typed(200 * 24 * 60) },
    ]) expect((await publish(admin, good(bad))).status, JSON.stringify(bad).slice(0, 60)).toBe(400);
    expect(await mine()).toHaveLength(0);
  });
  it("FR-NOT-01: a published notice is stored with who wrote it, locked, and listed as active", async () => {
    const res = await publish(admin, good({ title: `  ${WORD} hot water off  `, dormitoryId: "", createdById: "test-student1", removedAt: "2000-01-01T00:00:00.000Z", authorName: "Somebody Else" }));
    expect(res.status).toBe(201);
    const stored = await row(res.data.id);
    expect(stored).toMatchObject({ title: `${WORD} hot water off`, type: "planned-work", createdById: "test-admin" });
    expect(stored.dormitoryId ?? null).toBeNull();
    expect(stored.removedAt ?? null).toBeNull();
    expect(stored.endsAt ?? null).toBeNull();
    expect(stored.$permissions).toEqual([]);
    expect(Math.abs(Date.now() - new Date(stored.startsAt).getTime())).toBeLessThan(5 * 60_000);
    const [line] = await listed();
    expect(line).toMatchObject({ id: res.data.id, state: "active", dormitoryId: null, dormitoryName: null, authorName: "Test Administrator" });
  });
});

describe("who sees a notice", () => {
  let forA = "", forB = "", later = "", short = "", draft = "";
  // The draft of Group E starts in two hours and ends an hour later: published or not, no student sees it during the run.
  const draftStart = typed(120), draftEnd = typed(180);

  it("FR-NOT-04: a student sees the notices for all dormitories and for their own, and not those of another dormitory", async () => {
    forA = (await publish(admin, good({ title: `${WORD} only A`, type: "urgent", dormitoryId: dormA }))).data.id;
    forB = (await publish(admin, good({ title: `${WORD} only B`, type: "announcement", dormitoryId: dormB }))).data.id;
    const a = await banners(student1);
    const b = await banners(student2);
    // Urgent first; then the planned work for everybody.
    expect(a.map((n) => n.title)).toEqual([`${WORD} only A`, `${WORD} hot water off`]);
    expect(b.map((n) => n.title).sort()).toEqual([`${WORD} hot water off`, `${WORD} only B`].sort());
    expect(a.map((n) => n.id)).not.toContain(forB);
    expect(b.map((n) => n.id)).not.toContain(forA);
    // A banner is the notice itself: not who wrote it, not which dormitory it is for.
    for (const n of [...a, ...b]) expect(Object.keys(n).sort()).toEqual(["endsAt", "id", "message", "startsAt", "title", "type"]);
    expect(JSON.stringify(a)).not.toMatch(/test-admin|Test Administrator|createdById|dormitory/i);
  });
  it("FR-NOT-04: staff other than the administrator get neither the list nor banners; nobody gets them without signing in", async () => {
    for (const [name, cookie] of [["technician", tech1], ["warden", warden]] as const) expect((await call("/api/office-notices", { cookie })).status, name).toBe(403);
    expect((await call("/api/office-notices", {})).status).toBe(401);
    // A student never gets the administrator's list, whatever they ask for.
    const asStudent = await call("/api/office-notices?role=admin&all=1", { cookie: student1 });
    expect(asStudent.status).toBe(200);
    expect(asStudent.data.notices).toBeUndefined();
    expect(Array.isArray(asStudent.data.banners)).toBe(true);
  });
  it("FR-NOT-03: a notice that starts later is \"scheduled\" and no banner yet; one whose end has passed is \"ended\" and no banner any more", async () => {
    later = (await publish(admin, good({ title: `${WORD} starts later`, startsAt: typed(120), endsAt: typed(180) }))).data.id;
    short = (await publish(admin, good({ title: `${WORD} short one`, endsAt: typed(30) }))).data.id;
    const states = new Map((await listed()).map((n) => [n.id, n.state]));
    expect(states.get(later)).toBe("scheduled");
    expect(states.get(short)).toBe("active");
    expect((await banners(student1)).map((n) => n.id)).not.toContain(later);
    // As if its end had passed a minute ago: put in place directly, because the application cannot change a notice.
    await tablesDB.updateRow({ databaseId: DB, tableId: "office_notices", rowId: short, data: { startsAt: new Date(Date.now() - 2 * 3600_000).toISOString(), endsAt: new Date(Date.now() - 60_000).toISOString() } });
    expect(new Map((await listed()).map((n) => [n.id, n.state])).get(short)).toBe("ended");
    expect((await banners(student1)).map((n) => n.id)).not.toContain(short);
    // The administrator's list: active first, then scheduled, then ended.
    const order = (await listed()).map((n) => n.state);
    expect(order.lastIndexOf("active")).toBeLessThan(order.indexOf("scheduled"));
    expect(order.lastIndexOf("scheduled")).toBeLessThan(order.indexOf("ended"));
  });
  it("FR-NOT-05: only an administrator removes a notice, with a reason; it disappears for students and stays in the database", async () => {
    for (const [name, cookie] of [["student", student1], ["technician", tech1], ["warden", warden]] as const) expect((await remove(cookie, forA, { reason: "Not needed." })).status, name).toBe(403);
    expect((await remove(undefined, forA, { reason: "Not needed." })).status).toBe(401);
    expect((await remove(admin, forA, { reason: "Not needed." }, "https://evil.example")).status).toBe(403);
    for (const bad of [{}, { reason: "" }, { reason: "ab" }, { reason: "x".repeat(201) }]) expect((await remove(admin, forA, bad)).status, JSON.stringify(bad).slice(0, 30)).toBe(400);
    for (const id of ["no-such-notice", "bad%20id"]) expect((await remove(admin, id, { reason: "Not needed." })).status, id).toBe(404);
    // Changed on purpose on 2026-12-08 (Group E of the order of 2026-12-07, item 16; FR-NOT-10): "edit" is an action now, so this line asks for one that does
    // not exist. Before, it sent { action: "edit", title: "Changed" } as the action that did not exist.
    expect((await call(`/api/office-notices/${forA}`, { method: "PATCH", cookie: admin, body: { action: "rename", title: "Changed" } })).status).toBe(400);
    expect((await call(`/api/office-notices/${forA}`, { method: "DELETE", cookie: admin })).status).toBe(405);
    expect((await banners(student1)).map((n) => n.id)).toContain(forA);

    const res = await remove(admin, forA, { reason: "  The pipe is repaired.  ", title: "Changed", removedById: "test-student1" });
    expect(res.status).toBe(200);
    const stored = await row(forA);
    expect(stored).toMatchObject({ title: `${WORD} only A`, removedById: "test-admin", removeReason: "The pipe is repaired." });
    expect(stored.removedAt).toBeTruthy();
    expect((await banners(student1)).map((n) => n.id)).not.toContain(forA);
    expect((await listed()).map((n) => n.id)).not.toContain(forA);
    // A removed notice cannot be removed again.
    expect((await remove(admin, forA, { reason: "Once more." })).status).toBe(409);
  });
  it("FR-NOT-09: a draft is stored with its mark, listed as a draft after what is shown and coming, and shown to no student", async () => {
    const res = await publish(admin, good({ title: `${WORD} a draft`, dormitoryId: dormA, startsAt: draftStart, endsAt: draftEnd, draft: true }));
    expect(res.status).toBe(201);
    expect(res.data.told).toBeNull();
    draft = res.data.id;
    const stored = await row(draft);
    expect(stored).toMatchObject({ draft: true, createdById: "test-admin", dormitoryId: dormA });
    expect(stored.notifiedAt ?? null).toBeNull();
    const all = await listed();
    expect(all.find((n) => n.id === draft)!.state).toBe("draft");
    const order = all.map((n) => n.state);
    expect(Math.max(order.lastIndexOf("active"), order.lastIndexOf("scheduled"))).toBeLessThan(order.indexOf("draft"));
    // student1 lives in Dormitory A: the draft is not among the banners.
    expect((await banners(student1)).map((n) => n.id)).not.toContain(draft);
  });
  it("FR-NOT-11: a draft is never sent as a notification, neither when it is saved nor when it is edited", async () => {
    const saved = await publish(admin, good({ title: `${WORD} draft and send`, draft: true, notify: true }));
    expect(saved.status).toBe(400);
    expect(saved.data.error).toBe("A draft cannot be sent as a notification. Publish it first.");
    expect((await mine()).some((n) => String(n.title).includes("draft and send"))).toBe(false);
    const edited = await edit(admin, draft, good({ title: `${WORD} a draft`, dormitoryId: dormA, startsAt: draftStart, endsAt: draftEnd, draft: true, notify: true }));
    expect(edited.status).toBe(409);
    expect(edited.data.error).toBe("A draft cannot be sent as a notification. Publish it first.");
    expect((await row(draft)).notifiedAt ?? null).toBeNull();
    // Nothing was sent to anybody by this file.
    expect(await sentNotices()).toBe(0);
  });
  it("FR-NOT-10: only an administrator edits; the edit is stored with who and when; the log names the parts, never the text", async () => {
    const body = good({ title: `${WORD} a draft, edited`, message: "PRIVATE-TEXT: the water is off on Friday morning.", dormitoryId: dormA, startsAt: draftStart, endsAt: draftEnd, draft: true });
    for (const [name, cookie] of [["student", student1], ["technician", tech1], ["warden", warden]] as const) expect((await edit(cookie, draft, body)).status, name).toBe(403);
    expect((await edit(undefined, draft, body)).status).toBe(401);
    expect((await edit(admin, draft, body, "https://evil.example")).status).toBe(403);
    for (const id of ["no-such-notice", "bad%20id"]) expect((await edit(admin, id, body)).status, id).toBe(404);
    for (const bad of [{ title: "ab" }, { message: "" }, { type: "party" }, { endsAt: "2026-13-40T99:99" }]) expect((await edit(admin, draft, { ...body, ...bad })).status, JSON.stringify(bad)).toBe(400);
    expect((await edit(admin, draft, { ...body, dormitoryId: "no-such-dormitory" })).status).toBe(400);
    expect(await changes(draft)).toHaveLength(0);

    const res = await edit(admin, draft, { ...body, createdById: "test-student1", removedAt: "2020-01-01T00:00:00.000Z" });
    expect(res.status).toBe(200);
    expect(res.data).toEqual({ changed: ["title", "message"], published: false, told: null });
    const stored = await row(draft);
    expect(stored).toMatchObject({ title: `${WORD} a draft, edited`, message: "PRIVATE-TEXT: the water is off on Friday morning.", draft: true, createdById: "test-admin", editedById: "test-admin" });
    expect(stored.editedAt).toBeTruthy();
    expect(stored.removedAt ?? null).toBeNull();
    const logged = await changes(draft);
    expect(logged).toHaveLength(1);
    expect(logged[0]).toMatchObject({ actorId: "test-admin", outcome: "ok", detail: "Edited: title, message." });
    // The same again changes nothing and is not logged.
    expect((await edit(admin, draft, body)).data).toEqual({ changed: [], published: false, told: null });
    expect(await changes(draft)).toHaveLength(1);
    expect((await listed()).find((n) => n.id === draft)).toMatchObject({ state: "draft", title: `${WORD} a draft, edited` });
  });
  it("FR-NOT-10: an edit publishes a draft; a published notice does not become a draft again; a removed notice is not edited", async () => {
    const body = good({ title: `${WORD} a draft, edited`, message: "PRIVATE-TEXT: the water is off on Friday morning.", dormitoryId: dormA, startsAt: draftStart, endsAt: draftEnd });
    const res = await edit(admin, draft, body);
    expect(res.status).toBe(200);
    expect(res.data).toEqual({ changed: [], published: true, told: null });
    expect((await row(draft)).draft).toBe(false);
    // It starts in two hours: listed as scheduled, and no banner yet.
    expect((await listed()).find((n) => n.id === draft)!.state).toBe("scheduled");
    expect((await banners(student1)).map((n) => n.id)).not.toContain(draft);
    expect((await changes(draft)).map((e) => e.detail)).toEqual(["Edited: title, message.", "Draft published."]);
    const back = await edit(admin, draft, { ...body, draft: true });
    expect(back.status).toBe(409);
    expect(back.data.error).toBe("A published notice cannot become a draft again. Remove it instead.");
    expect((await row(draft)).draft).toBe(false);
    // forA was removed by the test before this one.
    const gone = await edit(admin, forA, good({ title: `${WORD} only A, changed`, dormitoryId: dormA }));
    expect(gone.status).toBe(409);
    expect(gone.data.error).toBe("A removed notice cannot be changed.");
    expect((await row(forA)).title).toBe(`${WORD} only A`);
    expect(await sentNotices()).toBe(0);
  });
  it("FR-NOT-01: a notice beyond the hourly limit is refused and logged", async () => {
    const done = (await tablesDB.listRows({ databaseId: DB, tableId: "office_notices", queries: [Query.equal("createdById", "test-admin"), Query.greaterThan("createdAt", new Date(Date.now() - 3600_000).toISOString()), Query.limit(1)] })).total;
    for (let n = done + 1; n <= NOTICES_PER_HOUR; n++) expect((await publish(admin, good({ title: `${WORD} filler ${n}`, startsAt: typed(600), endsAt: typed(660) }))).status, `notice ${n}`).toBe(201);
    const over = await publish(admin, good({ title: `${WORD} one too many` }));
    expect(over.status).toBe(429);
    expect(over.data.error).toMatch(/At most 20 notices can be published in an hour/);
    expect((await mine()).some((n) => String(n.title).includes("one too many"))).toBe(false);
    const refused = (await tablesDB.listRows({ databaseId: DB, tableId: "security_events", queries: [Query.equal("type", "rate-limited"), Query.equal("targetType", "office-notice"), Query.greaterThan("createdAt", RUN_STARTED), Query.limit(10)] })).rows;
    expect(refused).toHaveLength(1);
    expect(refused[0]).toMatchObject({ actorId: "test-admin", outcome: "refused" });
  });
});
