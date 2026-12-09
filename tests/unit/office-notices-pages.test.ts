import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { en, placeholdersOf, type MessageKey } from "../../lib/messages/en";
import { lt } from "../../lib/messages/lt";
import { NOTICE_TYPES } from "../../lib/office-notices";
import { mayOpen, tabsFor } from "../../lib/roles";

/**
 * Fast mode, section 5: notices of the dormitory office, the server and the
 * pages (docs/office-notices.md). The rules are tested in
 * tests/unit/office-notices.test.ts. Requirements FR-NOT-01 to FR-NOT-06.
 *
 * Changed on purpose on 2026-12-08 (Group E of the order of 2026-12-07,
 * item 16): a notice can now be saved as a draft, edited and sent as a
 * notification. The lines below that said "a notice is never changed" say
 * what is true now; drafts, edits and the notification have tests of their
 * own in tests/unit/office-notices-edit.test.ts.
 */
/** A file of the project as text, with the line endings of every computer read as one. */
const read = (path: string): string => readFileSync(path, "utf8").replace(/\r\n/g, "\n");
const between = (text: string, from: string, to: string) => text.slice(text.indexOf(from), text.indexOf(to, text.indexOf(from)));
const server = read("lib/server/office-notices.ts");
const routes = { list: read("app/api/office-notices/route.ts"), one: read("app/api/office-notices/[id]/route.ts") };
const page = read("app/admin/notices/screen.tsx");
const pageGuard = read("app/admin/notices/page.tsx");
const banners = read("components/OfficeBanners.tsx");
const studentPage = read("app/student/screen.tsx");
const setup = read("scripts/appwrite-setup.mjs");
const keysIn = (text: string): string[] => [...text.matchAll(/\bt\("([a-zA-Z0-9.-]+)"/g)].map((m) => m[1]);

describe("publishing and removing on the server", () => {
  it("FR-NOT-01: only an administrator publishes; every value is checked, and the dormitory must be one the server knows", () => {
    const publish = between(server, "export async function publishNotice", "\n}\n");
    const order = ["requireAdmin(actor);", "noticeInputSchema.safeParse(body)", "noticeTimes(input, now)", "(await dormitoryNames()).has(input.dormitoryId)", "return oneAtATime(\"office-notice\", actor.id"];
    for (const step of order) expect(publish, step).toContain(step);
    for (let i = 1; i < order.length; i++) expect(publish.indexOf(order[i - 1]), order[i]).toBeLessThan(publish.indexOf(order[i]));
    // Who wrote it is the caller, from the session; the row is locked like every row.
    expect(publish).toContain("createdById: actor.id, createdAt: now.toISOString(),");
    expect(publish).toContain("rowId: id, permissions: [],");
    expect(publish).not.toMatch(/input\.(createdById|removedAt|authorName)/);
    // The hourly limit is counted from the notices themselves, before the new one is written.
    expect(publish).toContain("Query.equal(\"createdById\", actor.id), Query.greaterThan(\"createdAt\", since)");
    expect(publish.indexOf("noticeLimitProblem(total)")).toBeLessThan(publish.indexOf("tablesDB.createRow("));
    expect(publish).toContain("throw new HttpError(429, over);");
    expect(routes.list).toContain("export async function POST(request: Request) {\n  return handle(async () => {\n    const guard = await requireCaller(request, [\"admin\"]);");
  });
  it("FR-NOT-05: removing sets a mark, who did it and the reason; nothing is deleted", () => {
    const remove = between(server, "export async function removeNotice", "\n}\n");
    expect(remove.indexOf("requireAdmin(actor);")).toBeLessThan(remove.indexOf("tablesDB.getRow("));
    expect(remove).toContain("const problem = removeProblem(actor, toStored(row));");
    expect(remove).toContain("data: { removedAt, removedById: actor.id, removeReason: parsed.data.reason }");
    // Removing changes a row in one place, and nothing in the server file deletes one.
    // Changed on purpose on 2026-12-08 (Group E, item 16): an edit and the mark "sent as a notification" also change a row, so the file has three such places, not one.
    expect(remove.match(/updateRow\(/g)).toHaveLength(1);
    expect(server.match(/updateRow\(/g)).toHaveLength(3);
    expect(server).not.toMatch(/deleteRow\(/);
    expect(routes.one).toContain("const guard = await requireCaller(request, [\"admin\"]);");
    // Changed on purpose on 2026-12-08 (Group E, item 16): the address knows two actions; every other one is refused.
    expect(routes.one).toContain("if (body.action === \"remove\") return ok(await removeNotice(guard.caller, id, body));");
    expect(routes.one).toContain("if (body.action === \"edit\") return ok(await editNotice(guard.caller, id, body, request));");
    expect(routes.one).toContain("throw new HttpError(400, \"Unknown action.\");");
    expect(routes.one.match(/body\.action === /g)).toHaveLength(2);
    expect(routes.one).not.toMatch(/export async function (GET|POST|PUT|DELETE)/);
    expect(routes.list).not.toMatch(/export async function (PUT|PATCH|DELETE)/);
  });
  it("FR-NOT-04: a student is sent only the banners for their own dormitory, which the server reads from their allocation", () => {
    const forStudent = between(server, "export async function bannersForStudent", "\n}\n");
    expect(forStudent).toContain("if (!canReadNotices(actor)) throw new HttpError(403,");
    expect(forStudent).toContain("const dormitoryId = actor.role === \"student\" ? (await residenceFor(actor.id))?.dormitoryId ?? null : null;");
    expect(forStudent).toContain("const shown = bannersFor(await keptNotices(), dormitoryId, now);");
    // What is sent: the notice itself. Not who wrote it, not which dormitory it is for, not when it was made.
    const sent = between(forStudent, "banners: shown.map((n) => ({", "}))");
    expect(sent).not.toMatch(/createdById|authorName|dormitoryId|createdAt|removed/);
    // Removed notices never leave the database through either list.
    expect(between(server, "async function keptNotices", "\n}\n")).toContain("Query.isNull(\"removedAt\")");
    // The same address answers by role: the role comes from the session, never from the request.
    expect(routes.list).toContain("const guard = await requireCaller(request, [\"admin\", \"student\"]);");
    expect(routes.list).toContain("guard.caller.role === \"admin\" ? await listNotices(guard.caller) : await bannersForStudent(guard.caller)");
    expect(routes.list).not.toMatch(/searchParams|readJson\(request\)\)\.role/);
  });
  it("FR-NOT-03: the administrator's list carries the state of each notice, the dormitory's name and who wrote it", () => {
    const list = between(server, "export async function listNotices", "\n}\n");
    expect(list.indexOf("requireAdmin(actor);")).toBeLessThan(list.indexOf("keptNotices()"));
    expect(list).toContain("sortForOffice(stored, now).map((n) => ({");
    expect(list).toContain("state: noticeState(n, now),");
    expect(list).toContain("authorName: names.get(n.createdById) ?? null,");
  });
});

describe("the pages", () => {
  it("FR-NOT-06: Notices is a built section: the tab opens the real page, guarded on the server, for the administrator alone", () => {
    expect(pageGuard).toContain("await requirePage(\"/admin/notices\")");
    expect(pageGuard).toContain("return <Screen />;");
    expect(pageGuard).not.toContain("NotBuiltScreen");
    expect(mayOpen("admin", "/admin/notices")).toBe(true);
    for (const role of ["student", "technician", "warden"] as const) expect(mayOpen(role, "/admin/notices"), role).toBe(false);
    expect(tabsFor("admin").flatMap((group) => group.tabs).map((tab) => tab.href)).toContain("/admin/notices");
  });
  it("FR-NOT-06: the form has the fields of the prototype, each with a visible label, and publishing first asks", () => {
    for (const [id, key] of [["notice-title", "notices.field.title"], ["notice-type", "notices.field.type"], ["notice-who", "notices.field.who"], ["notice-starts", "notices.field.starts"], ["notice-ends", "notices.field.ends"], ["notice-message", "notices.field.message"]]) {
      expect(page, id).toContain(`<Field label={t("${key}")}`);
      expect(page, id).toContain(`id="${id}"`);
    }
    expect([en["notices.new"], en["notices.field.title"], en["notices.field.type"], en["notices.field.who"], en["notices.field.starts"], en["notices.field.ends"], en["notices.field.message"], en["notices.publish"], en["notices.list"]])
      // Changed on purpose on 2026-12-08 (Group E, item 16): the list also holds the drafts, so its heading says so.
      .toEqual(["New notice", "Title", "Type", "Who sees it", "Starts", "Ends", "Message", "Publish notice", "Notices and drafts"]);
    expect(en["notices.lead"]).toBe("Tell students about planned work before they report it");
    // "Publish notice" only opens the question; the request is sent from "Yes, publish it".
    // Changed on purpose on 2026-12-08 (Group E, item 16): the same form also saves a draft and the changes of a notice,
    // so the question is one of three and the request goes out from one function, "send".
    expect(page).toContain("if (ready && !busy) setAsking(mainKind);");
    expect(page).toContain("publish: { ask: \"notices.publish.confirm\", note: \"notices.publish.confirm.note\", yes: \"notices.publish.yes\" },");
    const question = between(page, "<div role=\"alertdialog\" aria-labelledby=\"notice-confirm\"", "</div>\n              </div>");
    expect(question).toContain("t(QUESTION[asking].ask, { who })");
    expect(question).toContain("onClick={() => send(asking)}");
    expect(page.match(/publishOfficeNotice\(/g)).toHaveLength(1);
    expect(page.match(/\bsend\(/g)).toHaveLength(1);
    // The button is offered only for a notice the server will take: the same rule checks the times.
    expect(page).toContain("const timed = editing ? editedTimes(form, { startsAt: editing.startsAt, draft: editingDraft }) : noticeTimes(form);");
    expect(page).toContain("<button type=\"submit\" className={btn.primary} disabled={busy || !ready}>");
    // Changed on purpose on 2026-12-08: a published notice can be edited, and the question says so.
    expect(en["notices.publish.confirm.note"]).toContain("You can edit it later.");
  });
  it("FR-NOT-03: each published notice shows its type, who sees it, its state, its time and who wrote it", () => {
    expect(page).toContain("{t(`notices.type.${n.type}`)}");
    expect(page).toContain("{n.dormitoryId ? n.dormitoryName ?? \"—\" : t(\"notices.who.all\")}");
    expect(page).toContain("{t(`notices.state.${n.state}` as MessageKey)}");
    for (const type of NOTICE_TYPES) expect(en[`notices.type.${type}` as MessageKey], type).toBeTruthy();
    expect([en["notices.type.planned-work"], en["notices.type.urgent"], en["notices.type.announcement"]]).toEqual(["Planned work", "Urgent", "Announcement"]);
    expect([en["notices.state.scheduled"], en["notices.state.active"], en["notices.state.ended"]]).toEqual(["Scheduled", "Active", "Ended"]);
    expect(page).toContain("t(\"notices.by\", { name: n.authorName })");
  });
  it("FR-NOT-05: \"Remove\" asks for a reason and for \"yes\"; nothing is sent before", () => {
    expect(page).toContain("onClick={() => { setRemoving(n.id); setReason(\"\"); setNote(null); }}>{t(\"notices.remove\")}</button>");
    const question = between(page, "<div role=\"alertdialog\" aria-labelledby={`remove-${n.id}`}", "</div>\n                      </div>");
    expect(question).toContain("<label htmlFor={`remove-reason-${n.id}`}");
    expect(question).toContain("disabled={busy || reason.trim().length < NOTICE_REASON_MIN} onClick={() => remove(n.id)}");
    expect(page.match(/removeOfficeNotice\(/g)).toHaveLength(1);
    expect(en["notices.remove.confirm.note"]).toContain("stays in the database");
  });
  it("FR-NOT-04: the student's fault report page shows the banners above everything else, and works without them", () => {
    expect(studentPage).toContain("<OfficeBanners />");
    expect(studentPage.indexOf("<OfficeBanners />")).toBeLessThan(studentPage.indexOf("aria-label={t(\"report.count.label\")}"));
    // No banner: nothing is shown. A failure to read them is the same as none.
    expect(banners).toContain("if (banners.length === 0) return null;");
    expect(banners).toContain("fetchNoticeBanners().then((list) => active && setBanners(list)).catch(() => {});");
    // An urgent notice stands out by a thick border and an icon, not by colour.
    expect(banners).toContain("n.type === \"urgent\" ? \"border-2 border-ink\" : \"border border-line-strong\"");
    expect(banners).toContain("{n.type === \"urgent\" && <Icon.Alert");
    expect(banners).not.toMatch(/text-(red|orange|amber|yellow|blue|green)|bg-(red|orange|amber|yellow|blue|green)/);
    expect(page).not.toMatch(/text-(red|orange|amber|yellow|blue|green)|bg-(red|orange|amber|yellow|blue|green)/);
  });
});

describe("the words and the database", () => {
  const own = (Object.keys(en) as MessageKey[]).filter((key) => key.startsWith("notices."));

  it("FR-NOT-06: every word of the two pages is in English and in the Lithuanian draft, and is used", () => {
    for (const [name, text] of Object.entries({ page, banners })) {
      expect(text, name).toContain("useWords()");
      expect(text, name).not.toMatch(/>\s*[A-Z][a-z]+ [a-z]+[^<{]*</);
      for (const key of keysIn(text)) {
        expect(en[key as MessageKey], `${name}: ${key}`).toBeTruthy();
        expect(lt[key as MessageKey], `${name}: ${key} (lt)`).toBeTruthy();
      }
    }
    // Changed on purpose on 2026-12-08 (Group E, item 16): 22 texts for drafts, editing and the notification were added.
    expect(own.length).toBe(67);
    const all = `${page}\n${banners}`;
    // The types and the states are put together from the value ("notices.type." + "urgent").
    const viaValue = (key: string) => key.startsWith("notices.type.") || key.startsWith("notices.state.");
    for (const key of own) {
      expect(lt[key], key).toBeTruthy();
      expect(lt[key], key).not.toBe(en[key]);
      expect(placeholdersOf(lt[key]), key).toEqual(placeholdersOf(en[key]));
      expect(all.includes(`"${key}"`) || viaValue(key), key).toBe(true);
    }
  });
  it("FR-NOT-06: the set-up script adds one table, with the types of the rules, and changes nothing that exists", () => {
    const table = between(setup, "id: \"office_notices\",", "indexes:");
    for (const column of ["text(\"title\", 120, true)", "text(\"message\", 1000, true)", "choice(\"type\", OFFICE_NOTICE_TYPES, true)", "text(\"dormitoryId\", 36)", "date(\"startsAt\", true)", "date(\"endsAt\")", "text(\"createdById\", 36, true)", "date(\"createdAt\", true)", "date(\"removedAt\")", "text(\"removedById\", 36)", "text(\"removeReason\", 200)"]) expect(table, column).toContain(column);
    const types = [...between(setup, "const OFFICE_NOTICE_TYPES = [", "];").matchAll(/"([^"]+)"/g)].map((m) => m[1]);
    expect(types).toEqual([...NOTICE_TYPES]);
    expect(read("lib/appwrite/config.ts")).toContain("officeNotices: \"office_notices\",");
  });
});
