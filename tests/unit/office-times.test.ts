import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import type { Actor } from "../../lib/access";
import { en, placeholdersOf, type MessageKey } from "../../lib/messages/en";
import { lt } from "../../lib/messages/lt";
import {
  OFFICE_NOTE_MAX, OFFICE_TIMES_CHANGES_PER_HOUR, WEEK_DAYS, canReadOfficeTimes, canSetOfficeTimes, decodeWeek, encodeWeek, officeTimesDetail, officeTimesInputSchema,
  officeTimesLimitProblem, officeToday, weekDayIndex, weekProblem, type DayTimes,
} from "../../lib/office-times";
import { ROLES } from "../../lib/roles";
import { OWNER_VISIBLE_TYPES, SECURITY_EVENT_LABEL, SECURITY_EVENT_TYPES } from "../../lib/security-events";

/**
 * Office times (Group C of the owner's order of 2026-12-07, item 7;
 * docs/office-times.md): the rules, the server part, the two addresses and
 * the pages. Requirements FR-NOT-07 and FR-NOT-08.
 */
const read = (path: string): string => readFileSync(path, "utf8").replace(/\r\n/g, "\n");
const between = (text: string, from: string, to: string) => text.slice(text.indexOf(from), text.indexOf(to, text.indexOf(from)));
const server = read("lib/server/office-times.ts");
const routes = { list: read("app/api/office-times/route.ts"), one: read("app/api/office-times/[id]/route.ts") };
const parts = read("components/OfficeTimes.tsx");
const setup = read("scripts/appwrite-setup.mjs");
const fn = (name: string) => between(server, `export async function ${name}(`, "\n}\n");
const actor = (role: Actor["role"]): Actor => ({ id: `u-${role}`, name: "Somebody", role });

const OPEN: DayTimes = { from: "09:00", to: "17:00" };
const WEEK: DayTimes[] = [OPEN, OPEN, OPEN, OPEN, { from: "09:00", to: "15:00" }, null, null];

describe("the rules of the office times", () => {
  it("FR-NOT-07: only an administrator sets office times; an administrator and a student read them, and no other role", () => {
    for (const role of ROLES) {
      expect(canSetOfficeTimes(actor(role)), role).toBe(role === "admin");
      expect(canReadOfficeTimes(actor(role)), role).toBe(role === "admin" || role === "student");
    }
  });
  it("FR-NOT-07: seven days are taken, each closed or with two times, and an open day must close after it opens", () => {
    expect(officeTimesInputSchema.safeParse({ days: WEEK, note: "  Closed on 24 December.  " })).toMatchObject({ success: true, data: { days: WEEK, note: "Closed on 24 December." } });
    // The note may be left out: it is then empty.
    expect(officeTimesInputSchema.safeParse({ days: WEEK })).toMatchObject({ success: true, data: { note: "" } });
    expect(officeTimesInputSchema.safeParse({ days: Array(7).fill(null) }).success).toBe(true);
    const bad: unknown[] = [
      {}, { days: WEEK.slice(0, 6) }, { days: [...WEEK, null] }, { days: "always" },
      { days: [{ from: "9:00", to: "17:00" }, ...WEEK.slice(1)] }, { days: [{ from: "09:00", to: "24:00" }, ...WEEK.slice(1)] }, { days: [{ from: "09:00" }, ...WEEK.slice(1)] },
      { days: [{ from: "17:00", to: "09:00" }, ...WEEK.slice(1)] }, { days: [{ from: "09:00", to: "09:00" }, ...WEEK.slice(1)] },
      { days: WEEK, note: "x".repeat(OFFICE_NOTE_MAX + 1) }, { days: WEEK, note: 7 },
    ];
    for (const input of bad) expect(officeTimesInputSchema.safeParse(input).success, JSON.stringify(input).slice(0, 60)).toBe(false);
    expect(weekProblem(WEEK)).toBeNull();
    expect(weekProblem([{ from: "17:00", to: "09:00" }, ...WEEK.slice(1)])).toBe("The closing time must be after the opening time.");
    expect(weekProblem(WEEK.slice(0, 5))).toBe("Give all seven days of the week.");
  });
  it("FR-NOT-07: the week is stored as one short text and read back as the same seven days; a text that is not a week reads as \"not entered\"", () => {
    const stored = encodeWeek(WEEK);
    expect(stored).toBe("09:00-17:00;09:00-17:00;09:00-17:00;09:00-17:00;09:00-15:00;-;-");
    expect(decodeWeek(stored)).toEqual(WEEK);
    // The longest week still fits the column of 120 characters.
    expect(encodeWeek(Array(7).fill(OPEN)).length).toBeLessThanOrEqual(120);
    expect(setup).toContain("text(\"officeTimes\", 120),");
    for (const none of [null, undefined, "", "09:00-17:00", "09:00-17:00;".repeat(7), "x;-;-;-;-;-;-", "17:00-09:00;-;-;-;-;-;-", "09:00-17:00-18:00;-;-;-;-;-;-", "9-17;-;-;-;-;-;-"]) expect(decodeWeek(none), String(none)).toBeNull();
  });
  it("FR-NOT-08: \"today\" and \"open now\" follow the dormitory's clock (Vilnius), not the clock of the server", () => {
    expect(WEEK_DAYS).toEqual(["mon", "tue", "wed", "thu", "fri", "sat", "sun"]);
    // 2026-12-07 is a Monday. 21:30 UTC on a Sunday is already Monday in Vilnius only after 22:00 UTC (winter time is UTC+2).
    expect(weekDayIndex(new Date("2026-12-07T10:00:00.000Z"))).toBe(0);
    expect(weekDayIndex(new Date("2026-12-06T21:30:00.000Z"))).toBe(6);
    expect(weekDayIndex(new Date("2026-12-06T22:30:00.000Z"))).toBe(0);
    // 07:30 UTC is 09:30 in Vilnius in December: open. 15:00 UTC is 17:00: the office has just closed.
    expect(officeToday(WEEK, new Date("2026-12-07T07:30:00.000Z"))).toEqual({ day: 0, times: OPEN, openNow: true });
    expect(officeToday(WEEK, new Date("2026-12-07T06:59:00.000Z")).openNow).toBe(false);
    expect(officeToday(WEEK, new Date("2026-12-07T15:00:00.000Z")).openNow).toBe(false);
    // Friday closes at 15:00; Saturday is closed all day.
    expect(officeToday(WEEK, new Date("2026-12-11T13:30:00.000Z"))).toMatchObject({ day: 4, openNow: false });
    expect(officeToday(WEEK, new Date("2026-12-12T10:00:00.000Z"))).toEqual({ day: 5, times: null, openNow: false });
    // In summer the dormitory's clock is three hours ahead of UTC.
    expect(officeToday(WEEK, new Date("2026-07-06T06:15:00.000Z")).openNow).toBe(true);
  });
  it("FR-NOT-07: at most 30 saves an hour, and the log says how many days are open and whether there is a note, never the note", () => {
    expect(OFFICE_TIMES_CHANGES_PER_HOUR).toBe(30);
    expect(officeTimesLimitProblem(29)).toBeNull();
    expect(officeTimesLimitProblem(30)).toBe("Office times can be saved at most 30 times in an hour. Please try again later.");
    expect(officeTimesDetail("Dormitory A", WEEK, "Closed on 24 December.")).toBe("Office times of \"Dormitory A\" set: open on 5 of 7 days, with a note.");
    expect(officeTimesDetail("Dormitory A", Array(7).fill(null), "")).toBe("Office times of \"Dormitory A\" set: open on 0 of 7 days, no note.");
    expect(officeTimesDetail("Dormitory A", WEEK, "Closed on 24 December.")).not.toContain("24 December");
  });
});

describe("the office times on the server", () => {
  it("FR-NOT-07: saving checks the role, the dormitory and the form, counts under a lock, and writes the times and the log entry in one transaction", () => {
    const save = fn("setOfficeTimes");
    const order = [
      "if (!canSetOfficeTimes(actor)) throw new HttpError(403, NO_PERMISSION);", "if (!isId(dormitoryId)) throw new HttpError(404, NOT_FOUND);", "officeTimesInputSchema.safeParse(body)",
      "return oneAtATime(\"office-times\", actor.id", "if (!row || row.active === false) throw new HttpError(404, NOT_FOUND);", "officeTimesLimitProblem(total)", "await inTransaction(",
    ];
    for (const step of order) expect(save, step).toContain(step);
    for (let i = 1; i < order.length; i++) expect(save.indexOf(order[i - 1]), order[i]).toBeLessThan(save.indexOf(order[i]));
    const inside = save.slice(save.indexOf("await inTransaction("));
    expect(inside).toContain("data: { officeTimes: encodeWeek(input.days), officeNote: input.note || null, officeTimesSetAt: at, officeTimesSetById: actor.id },");
    expect(inside).toContain("type: \"office-times-set\", outcome: \"ok\", actorId: actor.id, actorRole: actor.role, targetType: \"dormitory\", targetId: dormitoryId, detail: officeTimesDetail(name, input.days, input.note),");
    expect(inside).toContain("}, request, transactionId);");
    // The refusal over the limit is logged, and the limit is counted from the log of this administrator.
    expect(save).toContain("Query.equal(\"type\", \"office-times-set\"), Query.equal(\"actorId\", actor.id), Query.greaterThan(\"createdAt\", since), Query.limit(1)");
    expect(save).toContain("type: \"rate-limited\", outcome: \"refused\"");
    expect(save).toContain("throw new HttpError(429, over);");
    // Nothing is deleted, and no other column of the dormitory is written.
    expect(server).not.toMatch(/deleteRow|deleteRows/);
    expect(server.match(/updateRow\(/g)).toHaveLength(1);
    expect(SECURITY_EVENT_TYPES).toContain("office-times-set");
    expect(SECURITY_EVENT_LABEL["office-times-set"]).toBe("Office times of a dormitory set");
    expect(OWNER_VISIBLE_TYPES).not.toContain("office-times-set");
    expect(routes.one).toContain("const guard = await requireCaller(request, [\"admin\"]);");
    expect(routes.one).toContain("return ok(await setOfficeTimes(guard.caller, (await params).id, await readJson(request), request));");
    expect(routes.one).not.toMatch(/export async function (GET|POST|PUT|DELETE)/);
  });
  it("FR-NOT-08: a student is sent the dormitory they live in, taken from the server's records, or every dormitory in use when they have no room; never who set the times", () => {
    const list = fn("listOfficeTimes");
    expect(list).toContain("if (!canReadOfficeTimes(actor)) throw new HttpError(403, NO_PERMISSION);");
    expect(list).toContain("currentDormitoryId(actor.id)");
    expect(list).toContain("const mine = home ? offices.filter((office) => office.dormitoryId === home) : [];");
    expect(list).toContain("return mine.length ? { offices: mine.map(forStudent), own: true } : { offices: offices.map(forStudent), own: false };");
    const view = between(server, "const forStudent = (office: Stored): OfficeTimes => ({", "});");
    expect(view).toContain("dormitoryId: office.dormitoryId, dormitoryName: office.dormitoryName, days: office.days, note: office.note, setAt: office.setAt");
    expect(view).not.toMatch(/setById|setByName/);
    // Only the administrator's answer carries a name, and it is a name, not an account.
    expect(list).toContain("setByName: office.setById ? names.get(office.setById) ?? null : null");
    // A dormitory that is not in use is not listed.
    expect(server).toContain("rows.filter((row) => row.active !== false)");
    // The address takes nothing from the request: no dormitory can be asked for.
    expect(routes.list).toContain("const guard = await requireCaller(request, [\"admin\", \"student\"]);");
    expect(routes.list).toContain("return ok(await listOfficeTimes(guard.caller));");
    expect(routes.list).not.toMatch(/searchParams|readJson|export async function (POST|PATCH|PUT|DELETE)/);
  });
  it("FR-NOT-07: the database has the four columns of the office times on the dormitory, and nothing else stores them", () => {
    const table = between(setup, "id: \"dormitories\",", "indexes:");
    for (const column of ["text(\"officeTimes\", 120),", "text(\"officeNote\", 300),", "date(\"officeTimesSetAt\"),", "text(\"officeTimesSetById\", 36),"]) expect(table, column).toContain(column);
    expect(OFFICE_NOTE_MAX).toBe(300);
  });
});

describe("the office times on the pages", () => {
  const keysIn = (text: string): string[] => [...text.matchAll(/\bt\("([a-zA-Z0-9.-]+)"/g)].map((m) => m[1]);
  it("FR-NOT-08: the student's first page and Help show the card; Help shows it to a student only", () => {
    expect(read("app/student/screen.tsx")).toContain("<OfficeTimesCard />");
    const help = read("app/help/screen.tsx");
    expect(help).toContain("{role === \"student\" && <OfficeTimesCard className=\"mt-6 sm:p-6\" />}");
    const card = between(parts, "export function OfficeTimesCard(", "\n}\n");
    expect(card).toContain("fetchOfficeTimes()");
    // Nothing is shown when there is nothing to show; times that are not entered are said in words.
    expect(card).toContain("if (!offices || offices.length === 0) return null;");
    expect(parts).toContain("if (!office.days) return <p className=\"mt-2 text-sm text-ink-2\">{t(\"office.notSet\")}</p>;");
    expect(en["office.notSet"]).toBe("Not entered yet. Ask at the office of your dormitory.");
    expect(read("lib/office-times-client.ts")).toContain("export const fetchOfficeTimes = () => api<OfficeTimesList>(\"/api/office-times\");");
  });
  it("FR-NOT-07: the administrator sets the times on the Notices page, and saving first asks", () => {
    expect(read("app/admin/notices/screen.tsx")).toContain("<OfficeTimesEditor />");
    const editor = between(parts, "export function OfficeTimesEditor(", "\n}\n");
    // The form only opens the question; the button of the question is the one that saves.
    expect(editor).toContain("if (!problem && !busy) setAsking(true);");
    expect(editor).toContain("<div role=\"alertdialog\" aria-labelledby=\"office-confirm\"");
    expect(editor).toContain("onClick={save}>{busy ? <Spinner /> : t(\"office.edit.yes\")}</button>");
    expect(editor.indexOf("role=\"alertdialog\"")).toBeLessThan(editor.indexOf("onClick={save}"));
    expect(editor.match(/saveOfficeTimes\(/g)).toHaveLength(1);
    // Every field has a name a screen reader can say.
    expect(editor).toContain("aria-label={t(\"office.edit.day.from\", { day })}");
    expect(editor).toContain("aria-label={t(\"office.edit.day.to\", { day })}");
    expect(editor).toContain("<label htmlFor=\"office-note\"");
    expect(editor).toContain("<label htmlFor=\"office-dormitory\"");
  });
  it("FR-UX-04: every text of the office times exists in English and Lithuanian, with the same placeholders", () => {
    const keys = [...new Set([...keysIn(parts), ...WEEK_DAYS.map((day) => `office.day.${day}`)])].filter((key) => key.startsWith("office."));
    expect(keys.length).toBeGreaterThanOrEqual(30);
    for (const key of keys) {
      expect(en[key as MessageKey], key).toBeTruthy();
      expect(lt[key as MessageKey], key).toBeTruthy();
      expect(placeholdersOf(lt[key as MessageKey]), key).toEqual(placeholdersOf(en[key as MessageKey]));
    }
    // No text of the feature is written inside the component.
    expect(parts).not.toMatch(/>\s*(Office times|Closed|Open now|Save)\s*</);
  });
});
