import { existsSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { newUserSchema } from "../../lib/maintenance";
import { en, placeholdersOf, type MessageKey } from "../../lib/messages/en";
import { lt } from "../../lib/messages/lt";
import { roleWord } from "../../lib/plain-words";
import { PLANNED_SECTIONS, ROLES, homeOf, mayOpen, tabsFor } from "../../lib/roles";
import { SECURITY_EVENT_LABEL, SECURITY_EVENT_TYPES } from "../../lib/security-events";

/**
 * Fast mode, section 7: the cleaner's role, the server part, the addresses
 * and the two pages of Cleaning (docs/cleaning.md). Requirements FR-CLN-01
 * to FR-CLN-07. Decision D84. These tests read the files of the project;
 * the rules themselves are in tests/unit/cleaning.test.ts.
 */
/** A file of the project as text, with the line endings of every computer read as one. */
const read = (path: string): string => readFileSync(path, "utf8").replace(/\r\n/g, "\n");
const between = (text: string, from: string, to: string) => text.slice(text.indexOf(from), text.indexOf(to, text.indexOf(from)));
const server = read("lib/server/cleaning.ts");
const reports = read("lib/server/reports.ts");
const board = read("app/admin/cleaning/screen.tsx");
const mine = read("app/cleaner/screen.tsx");
const setup = read("scripts/appwrite-setup.mjs");
const routes = {
  areas: read("app/api/cleaning/route.ts"), area: read("app/api/cleaning/[id]/route.ts"),
  rounds: read("app/api/cleaning/rounds/route.ts"), round: read("app/api/cleaning/rounds/[areaId]/route.ts"),
};

describe("the cleaner's role", () => {
  it("FR-CLN-01: the cleaner is a role of its own, with its own first page and nothing else", () => {
    expect(ROLES).toContain("cleaner");
    expect(homeOf("cleaner")).toBe("/cleaner");
    expect(existsSync("app/cleaner/page.tsx")).toBe(true);
    expect(read("app/cleaner/page.tsx")).toContain("await requirePage(\"/cleaner\")");
    expect(mayOpen("cleaner", "/cleaner")).toBe(true);
    for (const page of ["/admin", "/admin/cleaning", "/admin/users", "/student", "/technician", "/warden", "/warden/reports"]) expect(mayOpen("cleaner", page), page).toBe(false);
    // The pages every signed-in person has.
    for (const page of ["/notifications", "/help", "/change-password"]) expect(mayOpen("cleaner", page), page).toBe(true);
    for (const role of ["student", "technician", "warden", "admin"] as const) expect(mayOpen(role, "/cleaner"), role).toBe(false);
    // Changed on purpose on 2026-12-05 (FR-UX-38): every role has "My profile".
    expect(tabsFor("cleaner").flatMap((group) => group.tabs).map((tab) => tab.href)).toEqual(["/cleaner", "/notifications", "/profile"]);
  });
  it("FR-CLN-01: an administrator makes a cleaner's account on the Users page, and the role has a word in both languages", () => {
    const user = { name: "Rasa Valytoja", email: "rasa@example.com", password: "a-long-password" };
    expect(newUserSchema.safeParse({ ...user, role: "cleaner" }).success).toBe(true);
    expect(read("app/admin/users/screen.tsx")).toContain("{ value: \"cleaner\", label: t(\"users.role.cleaner\") }");
    expect([en["role.badge.cleaner"], en["users.role.cleaner"], en["nav.myRounds"]]).toEqual(["Cleaner", "Cleaner", "My rounds"]);
    for (const key of ["role.badge.cleaner", "users.role.cleaner", "nav.myRounds", "role.forStaff.cleaner", "role.forResident.cleaner"] as MessageKey[]) {
      expect(lt[key], key).toBeTruthy();
      expect(lt[key], key).not.toBe(en[key]);
    }
    // The history of a report names the role of who wrote a line: a cleaner's line says "Cleaner", not a key.
    expect(roleWord("cleaner", "admin", en)).toBe("Cleaner");
    expect(roleWord("cleaner", "student", lt)).toBe(lt["role.forResident.cleaner"]);
  });
  it("FR-CLN-01: a cleaner gets nothing from the addresses of the other roles: every address names the roles it lets in", () => {
    // The two addresses of the cleaner, and the two of the administrator.
    for (const name of ["rounds", "round"] as const) expect(routes[name], name).toContain("await requireCaller(request, [\"cleaner\"])");
    for (const name of ["areas", "area"] as const) {
      expect(routes[name].match(/await requireCaller\(request, \["admin"\]\)/g)!.length, name).toBe(name === "areas" ? 2 : 1);
      expect(routes[name], name).not.toContain("\"cleaner\"");
    }
    // The addresses of the fault reports list their roles; the cleaner is in none of them.
    for (const path of ["app/api/reports/route.ts", "app/api/reports/[id]/route.ts", "app/api/reports/[id]/history/route.ts", "app/api/reports/[id]/messages/route.ts"]) expect(read(path), path).not.toContain("cleaner");
  });
});

describe("the server part of Cleaning", () => {
  it("FR-CLN-02: the server checks the role first, then that the dormitory and the cleaner are ones it knows", () => {
    for (const fn of ["export async function cleaningBoard(", "export async function addArea(", "export async function changeArea(", "export async function removeArea("]) {
      const body = server.slice(server.indexOf(fn), server.indexOf("\n}\n", server.indexOf(fn)));
      expect(body.indexOf("requireAdmin(actor);"), fn).toBeGreaterThan(0);
      expect(body.indexOf("requireAdmin(actor);"), fn).toBeLessThan(body.indexOf("await "));
    }
    const add = between(server, "export async function addArea(", "/** Change the name");
    expect(add).toContain("if (!(await dormitoryNames()).has(input.dormitoryId)) throw new HttpError(400, \"Choose a dormitory from the list.\");");
    expect(add).toContain("const cleanerId = await checkedCleaner(input.cleanerId);");
    // A cleaner is an account whose profile says so; the list for the form is read the same way.
    expect(server).toContain("if (profile?.role !== \"cleaner\") throw new HttpError(400, \"Choose a cleaner from the list.\");");
    expect(server).toContain("Query.equal(\"role\", \"cleaner\")");
    // Who created an area comes from the session.
    expect(add).toContain("createdAt: now, createdById: actor.id");
  });
  it("FR-CLN-02: every change of an area is written to the security event log in the same transaction, one request at a time, within a limit", () => {
    const changing = between(server, "async function changingAreas<T>(", "/** Add an area");
    expect(changing).toContain("return oneAtATime(\"cleaning-area\", actor.id, async () => {");
    expect(changing).toContain("Query.equal(\"type\", \"cleaning-area-changed\"), Query.equal(\"actorId\", actor.id), Query.greaterThan(\"createdAt\", since)");
    expect(changing).toContain("type: \"rate-limited\", outcome: \"refused\"");
    expect(changing).toContain("type: \"cleaning-area-changed\", outcome: \"ok\", actorId: actor.id, actorRole: actor.role, targetType: \"cleaning-area\", targetId: areaId, detail }, request, transactionId)");
    for (const fn of ["export async function addArea(", "export async function changeArea(", "export async function removeArea("]) {
      const body = server.slice(server.indexOf(fn), server.indexOf("\n}\n", server.indexOf(fn)));
      expect(body, fn).toContain("return changingAreas(actor, request, async (log) => {");
      expect(body, fn).toContain("await inTransaction(async (transactionId) => {");
      expect(body, fn).toContain("await log(transactionId, areaEventDetail(");
    }
    expect(SECURITY_EVENT_TYPES).toContain("cleaning-area-changed");
    expect(SECURITY_EVENT_LABEL["cleaning-area-changed"]).toBe("Cleaning area added, changed or removed");
  });
  it("FR-CLN-02: an area is never deleted, and a mark is never changed: the server has no line that does either", () => {
    expect(server).not.toContain("deleteRow");
    const remove = between(server, "export async function removeArea(", "/**\n * The cleaner marks");
    expect(remove).toContain("data: { removedAt, removedById: actor.id, removeReason: parsed.data.reason }");
    expect(remove).toContain("if (area.removedAt) throw new HttpError(409, \"This area is already removed.\");");
    // The only rows that are updated are areas.
    expect(server.match(/updateRow\(\{\s*\.\.\.areaTable/g)).toHaveLength(2);
    expect(server.match(/updateRow\(/g)).toHaveLength(2);
    // The dormitory and the kind of an area are not among what can be changed.
    const change = between(server, "export async function changeArea(", "/** Remove an area");
    expect(change).toContain("data: { label: input.label, days: daysToText(input.days), plannedTime: input.plannedTime, cleanerId, updatedAt:");
    expect(change).not.toMatch(/dormitoryId:|kind: input/);
  });
  it("FR-CLN-05: a cleaner gets only their own rounds, and an area that is not theirs is \"not found\"", () => {
    const rounds = between(server, "export async function myRounds(", "/** One change of the areas");
    expect(rounds.indexOf("requireCleaner(actor);")).toBeLessThan(rounds.indexOf("await "));
    expect(rounds).toContain("keptAreas([Query.equal(\"cleanerId\", actor.id)])");
    expect(rounds).toContain("const mine = areas.filter((area) => area.cleanerId === actor.id);");
    // A round of the cleaner's own page carries no account ID.
    expect(rounds).not.toMatch(/cleanerId: |cleanerName/);

    const mark = server.slice(server.indexOf("export async function markRound("));
    expect(mark.indexOf("requireCleaner(actor);")).toBeLessThan(mark.indexOf("await "));
    expect(mark).toContain("if (!area || area.removedAt || area.cleanerId !== actor.id) throw new HttpError(404, ROUND_NOT_FOUND);");
    // Whose round it is and which day it is are never taken from the request.
    expect(mark).toContain("const day = todayOf(now);");
    expect(mark).toContain("const mark = { areaId: area.id, day, cleanerId: actor.id, markedAt: now.toISOString() };");
  });
  it("FR-CLN-05: a round is marked once: the row is named by the area and the day, and the check and the write happen one at a time", () => {
    const mark = server.slice(server.indexOf("export async function markRound("));
    expect(mark).toContain("return oneAtATime(\"cleaning-mark\", actor.id, async () => {");
    expect(mark).toContain("const rowId = roundRowId(area.id, day);");
    expect(mark).toContain("const problem = markProblem(actor, area, !!existing, day);");
    expect(mark).toContain("if (problem) throw new HttpError(409, problem);");
    expect(mark.match(/createRow\(\{ \.\.\.roundTable, rowId,/g)).toHaveLength(2);
    expect(mark).toContain("const over = markLimitProblem(total);");
  });
  it("FR-CLN-06: \"could not clean\" writes the fault report and the mark in one transaction; the place comes from the stored area", () => {
    const mark = server.slice(server.indexOf("export async function markRound("));
    expect(mark).toContain("{ title: couldNotTitle(area, en), description: input.reason, category: input.category, dormitoryId: area.dormitoryId, dormitoryName, area: area.kind }");
    expect(mark).toContain("async (transactionId, reportId) => {");
    expect(mark).toContain("data: { ...mark, outcome: \"could-not\", note: input.reason, reportId }");

    const create = between(reports, "export async function createAreaReport(", "export async function editReport(");
    // The sender is the member of staff who is signed in; the report is about a shared area and nobody's room.
    expect(create).toContain("studentId: sender.id,");
    expect(create).toContain("locationType: \"shared\",");
    expect(create).toContain("area: input.area,");
    expect(create).toContain("entryAllowed: false,");
    expect(create).toContain("status: \"open\",");
    const transaction = create.slice(create.indexOf("await inTransaction("));
    expect(transaction).toContain("createRow({ ...reportTable, rowId: id, transactionId, permissions: [], data });");
    expect(transaction).toContain("await logRow(transactionId, { id, studentId: sender.id }, sender, { type: \"created\", to: \"open\" }, now);");
    expect(transaction).toContain("for (const m of messages) await notify(transactionId, m.userId, m.message, now);");
    expect(transaction).toContain("if (also) await also(transactionId, id, now);");
  });
  it("FR-CLN-06: the database gets two tables and one new role value; the messages about a report keep their four roles", () => {
    expect(setup).toContain("const ROLES = [\"student\", \"technician\", \"admin\", \"warden\", \"cleaner\"];");
    expect(setup).toContain("const MESSAGE_ROLES = [\"student\", \"technician\", \"admin\", \"warden\"];");
    expect(setup).toContain("choice(\"authorRole\", MESSAGE_ROLES, true),");
    const areas = between(setup, "id: \"cleaning_areas\",", "id: \"cleaning_rounds\",");
    for (const column of ["text(\"dormitoryId\", 36, true)", "choice(\"kind\", NOTICE_AREAS, true)", "text(\"label\", 60)", "text(\"days\", 7, true)", "text(\"plannedTime\", 5, true)", "text(\"cleanerId\", 36)", "date(\"createdAt\", true)", "text(\"createdById\", 36, true)", "date(\"removedAt\")", "text(\"removedById\", 36)", "text(\"removeReason\", 200)"]) expect(areas, column).toContain(column);
    const rounds = setup.slice(setup.indexOf("id: \"cleaning_rounds\","), setup.indexOf("\n  },\n", setup.indexOf("id: \"cleaning_rounds\",")));
    for (const column of ["text(\"areaId\", 36, true)", "text(\"day\", 10, true)", "choice(\"outcome\", CLEANING_OUTCOMES, true)", "text(\"note\", 300)", "text(\"reportId\", 36)", "text(\"cleanerId\", 36, true)", "date(\"markedAt\", true)"]) expect(rounds, column).toContain(column);
    expect(read("lib/appwrite/config.ts")).toContain("cleaningAreas: \"cleaning_areas\",\n  cleaningRounds: \"cleaning_rounds\",");
    // The test cleaner is a made-up account like the other test accounts.
    expect(read("scripts/appwrite-test-users.mjs")).toContain("{ id: \"test-cleaner\", email: \"dfrmms.test.cleaner@example.com\", name: \"Test Cleaner\", role: \"cleaner\" }");
  });
});

describe("the two pages", () => {
  it("FR-CLN-07: Cleaning is a built section: the tab opens the real page, guarded on the server, for the administrator alone", () => {
    const page = read("app/admin/cleaning/page.tsx");
    expect(page).toContain("await requirePage(\"/admin/cleaning\")");
    expect(page).not.toContain("NotBuiltScreen");
    expect(PLANNED_SECTIONS.some((section) => section.href === "/admin/cleaning")).toBe(false);
    expect(tabsFor("admin").flatMap((group) => group.tabs).map((tab) => tab.href)).toContain("/admin/cleaning");
    expect(board).toContain("if (!loading && (!user || role !== \"admin\")) router.push(\"/\");");
    expect(mine).toContain("if (!loading && (!user || role !== \"cleaner\")) router.push(\"/\");");
  });
  it("FR-CLN-04: the administrator's page follows the prototype: four numbers, today's rounds, the weekly schedule and \"+ Add area\"", () => {
    expect([en["cleaning.card.cleaned"], en["cleaning.card.due"], en["cleaning.card.late"], en["cleaning.card.couldNot"]]).toEqual(["Cleaned today", "Still due", "Late", "Could not clean"]);
    expect([en["cleaning.rounds.title"], en["cleaning.schedule.title"], en["cleaning.add"]]).toEqual(["Today's rounds", "Weekly schedule", "Add area"]);
    expect(en["cleaning.rounds.note"]).toBe("A round turns \"Late\" when it is not marked {minutes} minutes after the planned time. \"Could not clean\" creates a fault report automatically.");
    expect(board).toContain("<table aria-labelledby=\"cleaning-rounds\"");
    expect(board.match(/<th scope="col"/g)).toHaveLength(4);
    expect(board).toContain("<th scope=\"row\"");
    // "Late" and "Could not clean" stand out by a thick black border, not by a colour.
    expect(board).toContain("tile.strong ? \"border-2 border-ink\" : \"border border-line\"");
    const code = board.replace(/\/\*[\s\S]*?\*\//g, "").replace(/^\s*\/\/.*$/gm, "");
    expect(code).not.toMatch(/(text|bg|border|ring)-(red|amber|orange|rose|blue|green|yellow|brown)\b|#[0-9a-f]{3,6}\b|rgb\(/i);
  });
  it("FR-CLN-07: adding, changing and removing an area each ask first; every field has a visible label", () => {
    expect(board.match(/role="alertdialog"/g)).toHaveLength(2);
    expect(board).toContain("if (ready && !busy) setAsking(true);");
    expect(board).toContain("disabled={busy || reason.trim().length < REMOVE_REASON_MIN}");
    for (const id of ["area-dormitory", "area-kind", "area-label", "area-time", "area-cleaner"]) {
      expect(board, id).toContain(`htmlFor="${id}"`);
      expect(board, id).toContain(`id="${id}"`);
    }
    // The days are seven ticks under one heading.
    expect(board).toContain("<fieldset>");
    expect(board).toContain("<legend className=\"mb-1.5 block text-sm font-medium text-ink\">{t(\"cleaning.field.days\")}");
    expect(board).toContain("inline-flex min-h-11 cursor-pointer");
    // The dormitory and the kind are chosen once.
    expect(board.match(/disabled=\{editing !== "new"\}/g)).toHaveLength(2);
  });
  it("FR-CLN-07: the cleaner's page has two buttons for a round that is open, and each asks first", () => {
    expect([en["cleaning.my.title"], en["cleaning.my.done"], en["cleaning.my.couldNot"]]).toEqual(["My rounds", "Mark done", "Could not clean"]);
    expect(mine.match(/role="alertdialog"/g)).toHaveLength(2);
    expect(mine).toContain("onClick={() => ask(round.areaId, \"done\")}");
    expect(mine).toContain("onClick={() => ask(round.areaId, \"could-not\")}");
    // "Could not clean" asks what is wrong and why, each with a visible label, and cannot be sent without a reason.
    expect(mine).toContain("<label htmlFor={`not-category-${round.areaId}`}");
    expect(mine).toContain("<label htmlFor={`not-reason-${round.areaId}`}");
    expect(mine).toContain("disabled={busy || reason.trim().length < CLEANING_REASON_MIN}");
    // A marked round has no button.
    expect(mine).toContain("const open = round.state === \"due\" || round.state === \"late\";");
    expect(mine.match(/\{open && /g)).toHaveLength(3);
    // Only the outcome is sent.
    expect(mine).toContain("asking.what === \"done\" ? { outcome: \"done\" } : { outcome: \"could-not\", category, reason: reason.trim() }");
  });
  it("FR-CLN-07: every word of the two pages is in English and in the Lithuanian draft, with the same blanks, and is used", () => {
    const keys = (Object.keys(en) as MessageKey[]).filter((key) => key.startsWith("cleaning."));
    expect(keys).toHaveLength(82);
    const used = board + mine + read("lib/cleaning.ts");
    for (const key of keys) {
      expect(lt[key], key).toBeTruthy();
      expect(lt[key], key).not.toBe(en[key]);
      expect(placeholdersOf(lt[key]), key).toEqual(placeholdersOf(en[key]));
      const name = /^cleaning\.day\.\d$/.test(key) ? "`cleaning.day.${day}`" : `"${key}"`;
      expect(used.includes(name), key).toBe(true);
    }
    // The text that said what the section would be is gone with the "Not built yet" page.
    expect(Object.keys(en)).not.toContain("planned.cleaning.what");
    expect(read("lib/messages/lt.ts")).toContain("// Greitas režimas, 7 skyrius: valymas. Juodraštis, nepatikrintas.");
  });
});
