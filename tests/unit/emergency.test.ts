import { existsSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import type { Actor } from "../../lib/access";
import {
  DUTY_CACHE_MS, DUTY_PHONE_CHANGES_PER_HOUR, DUTY_PHONE_MAX, EMERGENCY_NUMBER, canSetDutyPhone, dutyPhoneDetail, dutyPhoneLimitProblem, dutyPhoneSchema, publicNumbers, telHref,
} from "../../lib/emergency";
import { en, placeholdersOf, type MessageKey } from "../../lib/messages/en";
import { lt } from "../../lib/messages/lt";
import { PUBLIC_PAGES, ROLES, mayOpen, ownerOf } from "../../lib/roles";
import { SECURITY_EVENT_LABEL, SECURITY_EVENT_TYPES } from "../../lib/security-events";
import { SETTINGS } from "../../lib/settings";

/**
 * Group E of the order of 2026-12-07, item 21: emergency help without
 * signing in (docs/emergency.md). Requirement FR-UX-03. Decision D109.
 * Every name and number below is made up.
 */
const read = (path: string): string => readFileSync(path, "utf8").replace(/\r\n/g, "\n");
const between = (text: string, from: string, to: string) => text.slice(text.indexOf(from), text.indexOf(to, text.indexOf(from)));
const server = read("lib/server/emergency.ts");
const page = read("app/emergency/page.tsx");
const screen = read("app/emergency/screen.tsx");
const editor = read("components/DutyNumbers.tsx");
const routes = { list: read("app/api/emergency/route.ts"), one: read("app/api/emergency/[id]/route.ts") };
const setup = read("scripts/appwrite-setup.mjs");
/** A file without its comments: what runs. */
const code = (text: string) => text.replace(/\/\*[\s\S]*?\*\//g, "").replace(/^\s*\/\/.*$/gm, "");

const admin: Actor = { id: "a1", name: "Ona Admin", role: "admin" };
const others: Actor[] = [{ id: "s1", name: "Asta Student", role: "student" }, { id: "t1", name: "Tomas Technician", role: "technician" }, { id: "w1", name: "Vida Warden", role: "warden", dormitoryId: "d1" }, { id: "c1", name: "Kostas Cleaner", role: "cleaner" }];

describe("the numbers", () => {
  it("FR-UX-03: the only number the system itself knows is 112", () => {
    expect(EMERGENCY_NUMBER).toBe("112");
    expect(EMERGENCY_NUMBER).toBe(SETTINGS.emergencyNumber);
    expect(telHref("112")).toBe("tel:112");
    expect(telHref("+370 (600) 00-000")).toBe("tel:+37060000000");
    expect(telHref(" 8 600 00000 ")).toBe("tel:860000000");
  });
  it("FR-UX-03: only an administrator sets a duty number: a telephone number of three to fifteen digits, or nothing", () => {
    expect(canSetDutyPhone(admin)).toBe(true);
    for (const other of others) expect(canSetDutyPhone(other), other.role).toBe(false);
    for (const good of ["+370 600 00000", "8 (37) 000-000", "112", "  +37060000000  ", ""]) expect(dutyPhoneSchema.safeParse({ phone: good }).success, good).toBe(true);
    expect(dutyPhoneSchema.parse({ phone: "  +370 600 00000  " }).phone).toBe("+370 600 00000");
    // Nothing typed takes the number off the page.
    expect(dutyPhoneSchema.parse({ phone: "   " }).phone).toBe("");
    for (const bad of [{}, { phone: 5 }, { phone: null }, { phone: "call the warden" }, { phone: "12" }, { phone: "1234567890123456" }, { phone: "+370 600 00000 ext. 5" }, { phone: "1".repeat(DUTY_PHONE_MAX + 1) }, { phone: "<b>112</b>" }])
      expect(dutyPhoneSchema.safeParse(bad).success, JSON.stringify(bad)).toBe(false);
    expect(DUTY_PHONE_MAX).toBe(30);
  });
  it("FR-UX-03: the public page gets the name and the number of each dormitory in use that has one, and nothing else", () => {
    const rows = [
      { $id: "d2", name: "Dormitory B", active: true, dutyPhone: "+370 600 00002", dutyPhoneSetById: "a1", dutyPhoneSetAt: "2026-12-08T09:00:00.000Z", address: "Made-up street 2" },
      { $id: "d1", name: " Dormitory A ", active: true, dutyPhone: " +370 600 00001 " },
      { $id: "d3", name: "Dormitory C", active: true, dutyPhone: null },
      { $id: "d4", name: "Dormitory D", active: true, dutyPhone: "   " },
      { $id: "d5", name: "Closed house", active: false, dutyPhone: "+370 600 00005" },
      { $id: "d6", name: "", active: true, dutyPhone: "+370 600 00006" },
    ];
    const numbers = publicNumbers(rows);
    expect(numbers).toEqual([{ dormitory: "Dormitory A", phone: "+370 600 00001" }, { dormitory: "Dormitory B", phone: "+370 600 00002" }]);
    for (const line of numbers) expect(Object.keys(line).sort()).toEqual(["dormitory", "phone"]);
    expect(JSON.stringify(numbers)).not.toMatch(/a1|d1|d2|street|2026/);
    expect(publicNumbers([])).toEqual([]);
  });
  it("FR-UX-03: thirty changes an hour for one administrator; the log says which dormitory and never the number", () => {
    expect([DUTY_PHONE_CHANGES_PER_HOUR, SETTINGS.dutyPhoneChangesPerHour]).toEqual([30, 30]);
    expect(dutyPhoneLimitProblem(29)).toBeNull();
    expect(dutyPhoneLimitProblem(30)).toBe("Duty numbers can be set at most 30 times in an hour. Please try again later.");
    expect(dutyPhoneDetail("Dormitory A", "+370 600 00001")).toBe("Duty telephone number of \"Dormitory A\" set.");
    expect(dutyPhoneDetail("Dormitory A", "")).toBe("Duty telephone number of \"Dormitory A\" removed.");
    expect(SECURITY_EVENT_TYPES).toContain("duty-phone-set");
    expect(SECURITY_EVENT_LABEL["duty-phone-set"]).toBeTruthy();
  });
});

describe("the server", () => {
  it("FR-UX-03: the public page reads only the name, whether the dormitory is in use and its duty number, and keeps the answer for a minute", () => {
    const numbers = between(server, "export async function dutyNumbers(", "\n}\n");
    expect(numbers).toContain("if (kept && now.getTime() - kept.at < DUTY_CACHE_MS) return kept.numbers;");
    expect(numbers).toContain("publicNumbers(rows.map((row) => ({ name: row.name, active: row.active, dutyPhone: row.dutyPhone })))");
    // No account, no session and no name of a person is read for it.
    expect(numbers).not.toMatch(/currentNames|SetById|SetAt|getCaller|cookies|users/);
    expect([DUTY_CACHE_MS, SETTINGS.dutyNumbersCacheSeconds]).toEqual([60000, 60]);
  });
  it("FR-UX-03: no address under /api answers without a session: both routes of the duty numbers are for administrators", () => {
    for (const [name, route] of Object.entries(routes)) expect(route, name).toContain("const guard = await requireCaller(request, [\"admin\"]);");
    expect(routes.list).toMatch(/export async function GET\(/);
    expect(routes.list).not.toMatch(/export async function (POST|PATCH|PUT|DELETE)\(/);
    expect(routes.one).toMatch(/export async function PATCH\(/);
    expect(routes.one).not.toMatch(/export async function (GET|POST|PUT|DELETE)\(/);
    expect(between(server, "export async function listDutyPhones(", "\n}\n").indexOf("if (!canSetDutyPhone(actor)) throw new HttpError(403, NO_PERMISSION);")).toBeLessThan(between(server, "export async function listDutyPhones(", "\n}\n").indexOf("tablesDB.listRows("));
  });
  it("FR-UX-03: setting a number checks the person, the dormitory, the number and the limit, and writes the number with its log entry", () => {
    const set = between(server, "export async function setDutyPhone(", "\n}\n");
    const order = [
      "if (!canSetDutyPhone(actor)) throw new HttpError(403, NO_PERMISSION);", "if (!isId(dormitoryId)) throw new HttpError(404, NOT_FOUND);", "dutyPhoneSchema.safeParse(body)",
      "return oneAtATime(\"duty-phone\", actor.id, async () => {", "if (!row || row.active === false) throw new HttpError(404, NOT_FOUND);", "const over = dutyPhoneLimitProblem(total);",
      "await inTransaction(async (transactionId) => {", "data: { dutyPhone: phone || null, dutyPhoneSetAt: at, dutyPhoneSetById: actor.id } });",
      "type: \"duty-phone-set\", outcome: \"ok\", actorId: actor.id, actorRole: actor.role, targetType: \"dormitory\", targetId: dormitoryId, detail: dutyPhoneDetail(name, phone)",
      "kept = null;",
    ];
    for (const step of order) expect(set, step).toContain(step);
    for (let i = 1; i < order.length; i++) expect(set.indexOf(order[i - 1]), order[i]).toBeLessThan(set.indexOf(order[i]));
    // The limit is counted from the log entries of this administrator; a refusal is logged.
    expect(set).toContain("Query.equal(\"type\", \"duty-phone-set\"), Query.equal(\"actorId\", actor.id), Query.greaterThan(\"createdAt\", since)");
    expect(set).toContain("throw new HttpError(429, over);");
    // Only the three fields of the duty number are written, and nothing is deleted.
    expect(server.match(/updateRow\(/g)).toHaveLength(1);
    expect(server).not.toMatch(/deleteRow\(|createRow\(/);
    for (const column of ["text(\"dutyPhone\", 30),", "date(\"dutyPhoneSetAt\"),", "text(\"dutyPhoneSetById\", 36),"]) expect(setup, column).toContain(column);
  });
});

describe("the pages", () => {
  it("FR-UX-03: \"Emergency help\" opens without signing in, and for every role", () => {
    expect(PUBLIC_PAGES).toContain("/emergency");
    expect(ownerOf("/emergency")).toBe("public");
    expect(mayOpen(null, "/emergency")).toBe(true);
    for (const role of ROLES) expect(mayOpen(role, "/emergency"), role).toBe(true);
    expect(existsSync("app/emergency/page.tsx")).toBe(true);
    for (const path of ["/emergency/admin", "/emergencies"]) expect(ownerOf(path), path).toBeNull();
  });
  it("FR-UX-03: the page is made for each request on the server and still says \"Call 112\" when the numbers cannot be read", () => {
    expect(page.indexOf("await connection();")).toBeGreaterThan(0);
    expect(page.indexOf("await connection();")).toBeLessThan(page.indexOf("numbers = await dutyNumbers();"));
    expect(page).toContain("} catch {\n    failed = true;\n  }");
    expect(page).toContain("return <Screen numbers={numbers} failed={failed} />;");
    // It checks no visitor and reads no account; the part in the browser asks the server for nothing.
    expect(code(page)).not.toMatch(/requirePage|requireCaller|getCaller|cookies\(/);
    expect(code(screen)).not.toMatch(/useAuth|requireCaller|getCaller|\bapi\(|\bapi<|fetch\(|localStorage|document\.cookie|https?:\/\//);
    expect(screen).toContain("{t(\"emergency.call\", { number: EMERGENCY_NUMBER })}");
    expect(screen).toContain("<a href={telHref(EMERGENCY_NUMBER)} className={cx(btn.primary, \"mt-4 text-lg\")}>{EMERGENCY_NUMBER}</a>");
    expect(screen.indexOf("emergency.call")).toBeLessThan(screen.indexOf("emergency.duty.title"));
    expect(screen).toContain("{t(\"emergency.duty.failed\", { number: EMERGENCY_NUMBER })}");
    expect(screen).toContain("{t(\"emergency.duty.none\", { number: EMERGENCY_NUMBER })}");
    expect(en["emergency.call"]).toBe("Emergency? Call {number}");
  });
  it("FR-UX-03: each duty number is the name of the dormitory and a telephone link; the page is black, white and grey", () => {
    expect(screen).toContain("<a href={telHref(line.phone)} className={cx(btn.secondary, \"text-base font-semibold text-ink\")} aria-label={t(\"emergency.duty.call\", { dormitory: line.dormitory, phone: line.phone })}>{line.phone}</a>");
    expect(screen).toContain("{line.dormitory}");
    for (const text of [screen, editor]) {
      expect(text).not.toMatch(/(text|bg|border|ring|from|to)-(red|blue|green|yellow|amber|indigo|sky|emerald|rose|orange|purple|pink|teal|cyan|lime|violet|fuchsia)-/);
      expect(text).not.toMatch(/#[0-9a-fA-F]{3,8}\b|rgb\(|dark:/);
    }
  });
  it("FR-UX-03: the way to the page is in the foot of the first page, the manual and the privacy notice, and in Help", () => {
    expect(read("components/PublicPage.tsx")).toContain("<Link href=\"/emergency\" className={linkCls}>{t(\"emergency.title\")}</Link>");
    expect(read("components/Landing.tsx")).toContain("<PublicFooter />");
    expect(read("app/help/screen.tsx")).toContain("<Link href=\"/emergency\" className=\"mt-1 inline-flex min-h-11 items-center text-sm font-medium text-ink underline underline-offset-4\">{t(\"emergency.title\")}</Link>");
  });
  it("FR-UX-03: the administrator sets the number on the Notices page, and is asked before it is shown to everybody", () => {
    expect(read("app/admin/notices/screen.tsx")).toContain("<DutyNumbersEditor />");
    expect(editor).toContain("<label htmlFor={`duty-${row.dormitoryId}`} className=\"mb-1.5 block text-sm font-medium text-ink\">{t(\"duty.field\", { dormitory: row.dormitoryName })}</label>");
    // "Save the number" only opens the question; the request goes out from "yes".
    expect(editor).toContain("disabled={busy || !changed || !checked.success} onClick={() => { setNote(null); setAsking(row.dormitoryId); }}>{t(\"duty.save\")}</button>");
    expect(editor).toContain("question={value.trim() ? t(\"duty.confirm.set\", { phone: value.trim(), dormitory: row.dormitoryName }) : t(\"duty.confirm.remove\", { dormitory: row.dormitoryName })}");
    expect(editor).toContain("onYes={() => save(row)}");
    expect(editor.match(/saveDutyPhone\(/g)).toHaveLength(1);
    expect(editor.indexOf("<ConfirmAsk")).toBeGreaterThan(editor.indexOf("const save = async"));
    // The same rule as the server checks the number before the button is offered.
    expect(editor).toContain("const checked = dutyPhoneSchema.safeParse({ phone: value });");
    expect(en["duty.confirm.note"]).toContain("without signing in");
  });
  it("FR-UX-03: every word is in English and in the Lithuanian draft, with the same blanks, and is used", () => {
    const own = (Object.keys(en) as MessageKey[]).filter((key) => key.startsWith("emergency.") || key.startsWith("duty."));
    expect(own.length).toBe(25);
    const used = screen + editor + read("components/PublicPage.tsx");
    for (const key of own) {
      expect(lt[key], key).toBeTruthy();
      expect(lt[key], key).not.toBe(en[key]);
      expect(placeholdersOf(lt[key]), key).toEqual(placeholdersOf(en[key]));
      expect(used.includes(`"${key}"`), key).toBe(true);
    }
    for (const text of [screen, editor]) expect(text).not.toMatch(/>\s*[A-Z][a-z]+ [a-z]+[^<{]*</);
  });
});
