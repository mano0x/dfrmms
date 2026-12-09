import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import type { Actor } from "../../lib/access";
import { en, placeholdersOf, type MessageKey } from "../../lib/messages/en";
import { lt } from "../../lib/messages/lt";
import {
  NOTICE_CHANGES_PER_HOUR, NOTIFY_CHUNK, bannersFor, editProblem, editedTimes, inChunks, isShownTo, noticeChangeDetail, noticeChangeLimitProblem, noticeChangedParts, noticeInputSchema,
  noticeNotification, noticeReceivers, noticeState, notifyProblem, sortForOffice, startStillToCome,
} from "../../lib/office-notices";
import { SECURITY_EVENT_LABEL, SECURITY_EVENT_TYPES } from "../../lib/security-events";
import { SETTINGS } from "../../lib/settings";

/**
 * Group E of the order of 2026-12-07, item 16: a notice of the dormitory
 * office can be saved as a draft (FR-NOT-09), edited (FR-NOT-10) and sent
 * once as a notification to the students it is for (FR-NOT-11)
 * (docs/office-notices.md). Decision D107.
 */
const read = (path: string): string => readFileSync(path, "utf8").replace(/\r\n/g, "\n");
const between = (text: string, from: string, to: string) => text.slice(text.indexOf(from), text.indexOf(to, text.indexOf(from)));
const server = read("lib/server/office-notices.ts");
const page = read("app/admin/notices/screen.tsx");
const setup = read("scripts/appwrite-setup.mjs");

const admin: Actor = { id: "a1", name: "Ona Admin", role: "admin" };
const others: Actor[] = [{ id: "s1", name: "Asta Student", role: "student" }, { id: "t1", name: "Tomas Technician", role: "technician" }, { id: "w1", name: "Vida Warden", role: "warden", dormitoryId: "d1" }, { id: "c1", name: "Kostas Cleaner", role: "cleaner" }];
const now = new Date("2026-12-08T10:00:00.000Z"); // 12:00 in Vilnius
const notice = (over: Record<string, unknown> = {}) => ({ id: "n1", type: "planned-work", dormitoryId: null as string | null, startsAt: "2026-12-08T08:00:00.000Z", endsAt: null as string | null, removedAt: null as string | null, draft: false, ...over });
const good = { title: "Hot water off on Tuesday", message: "The boiler is being serviced.", type: "planned-work" };

describe("a draft", () => {
  it("FR-NOT-09: a notice is a draft only when the form says so, and a draft is shown to no student", () => {
    expect(noticeInputSchema.parse(good)).toMatchObject({ draft: false, notify: false });
    expect(noticeInputSchema.parse({ ...good, draft: true }).draft).toBe(true);
    for (const bad of [{ draft: "yes" }, { draft: 1 }, { notify: "true" }, { notify: 0 }]) expect(noticeInputSchema.safeParse({ ...good, ...bad }).success, JSON.stringify(bad)).toBe(false);
    expect(noticeState(notice({ draft: true }), now)).toBe("draft");
    // Whatever its times say, a draft is a draft; a removed one is removed.
    expect(noticeState(notice({ draft: true, startsAt: "2026-12-10T08:00:00.000Z" }), now)).toBe("draft");
    expect(noticeState(notice({ draft: true, removedAt: "2026-12-08T09:00:00.000Z" }), now)).toBe("removed");
    expect(isShownTo(notice({ draft: true }), "d1", now)).toBe(false);
    expect(isShownTo(notice({ draft: true }), null, now)).toBe(false);
    expect(bannersFor([notice({ id: "draft", draft: true, type: "urgent" }), notice({ id: "shown" })], "d1", now).map((n) => n.id)).toEqual(["shown"]);
  });
  it("FR-NOT-09: the administrator's list has the drafts after what is shown and what is coming", () => {
    const list = [
      notice({ id: "ended", endsAt: "2026-12-08T09:00:00.000Z" }), notice({ id: "draft", draft: true }), notice({ id: "coming", startsAt: "2026-12-10T08:00:00.000Z" }), notice({ id: "active" }),
    ];
    expect(sortForOffice(list, now).map((n) => n.id)).toEqual(["active", "coming", "draft", "ended"]);
  });
  it("FR-NOT-09: the server stores the mark, sends a draft to no student and never as a notification", () => {
    const publish = between(server, "export async function publishNotice", "\n}\n");
    expect(publish).toContain("startsAt: content.startsAt, endsAt: content.endsAt, draft: input.draft,");
    expect(publish.indexOf("const refused = notifyProblem(content, now);")).toBeLessThan(publish.indexOf("tablesDB.createRow("));
    expect(notifyProblem(notice({ draft: true }), now)).toBe("A draft cannot be sent as a notification. Publish it first.");
    // The student's banners come from the rule that leaves drafts out.
    expect(between(server, "export async function bannersForStudent", "\n}\n")).toContain("const shown = bannersFor(await keptNotices(), dormitoryId, now);");
    expect(server).toContain("draft: row.draft === true,");
    expect(setup).toContain("flag(\"draft\"),");
  });
  it("FR-NOT-09: the page offers \"Save as draft\" for a new notice and for a draft, and asks before it saves", () => {
    expect(page).toContain("{mainKind === \"publish\" && <button type=\"button\" className={btn.secondary} disabled={busy || !ready} onClick={() => setAsking(\"draft\")}>{t(\"notices.draft.save\")}</button>}");
    expect(page).toContain("const mainKind: Kind = editing && !editingDraft ? \"save\" : \"publish\";");
    expect(page).toContain("draft: { ask: \"notices.draft.confirm\", note: \"notices.draft.confirm.note\", yes: \"notices.draft.yes\" },");
    // A draft is never sent as a notification, also when the box was ticked before.
    expect(page).toContain("const input = { ...form, dormitoryId: form.dormitoryId || null, draft, notify: !draft && canNotify && form.notify };");
    expect(page).toContain("n.state === \"draft\" ? t(\"notices.when.draft\")");
    expect([en["notices.draft.save"], en["notices.state.draft"], en["notices.draft.confirm.note"]]).toEqual(["Save as draft", "Draft", "No student sees a draft. You can edit it and publish it later."]);
  });
});

describe("editing a notice", () => {
  it("FR-NOT-10: only an administrator edits; never a removed notice; a published notice does not become a draft again", () => {
    expect(editProblem(admin, notice(), { draft: false })).toBeNull();
    expect(editProblem(admin, notice({ draft: true }), { draft: true })).toBeNull();
    expect(editProblem(admin, notice({ draft: true }), { draft: false })).toBeNull();
    for (const other of others) expect(editProblem(other, notice(), { draft: false }), other.role).toBe("Only an administrator can change a notice.");
    expect(editProblem(admin, notice({ removedAt: "2026-12-08T09:00:00.000Z" }), { draft: false })).toBe("A removed notice cannot be changed.");
    expect(editProblem(admin, notice(), { draft: true })).toBe("A published notice cannot become a draft again. Remove it instead.");
  });
  it("FR-NOT-10: a published notice keeps its start when the form leaves it; a draft is timed like a new notice", () => {
    const old = { startsAt: "2026-06-01T07:00:00.000Z", draft: false }; // more than 90 days ago
    const kept = editedTimes({ startsAt: "", endsAt: "" }, old, now);
    expect(kept).toEqual({ ok: true, times: { startsAt: new Date(old.startsAt), endsAt: null } });
    // The same minute typed again (10:00 in Vilnius in June is 07:00 UTC) also keeps it.
    expect(editedTimes({ startsAt: "2026-06-01T10:00" }, old, now)).toEqual({ ok: true, times: { startsAt: new Date(old.startsAt), endsAt: null } });
    // Another start is checked like a new one.
    const moved = editedTimes({ startsAt: "2026-06-02T10:00" }, old, now);
    expect(moved.ok ? null : moved.problem).toBe("Choose a start within 90 days of today.");
    // The end must still be to come, also for a kept start.
    const over = editedTimes({ startsAt: "", endsAt: "2026-12-08T09:00" }, old, now);
    expect(over.ok ? null : over.problem).toMatch(/The end has already passed/);
    // A draft has no start that already happened: empty means now.
    expect(editedTimes({ startsAt: "" }, { ...old, draft: true }, now)).toEqual({ ok: true, times: { startsAt: now, endsAt: null } });
  });
  it("FR-NOT-10: the log names the parts that changed, never the text", () => {
    const before = { title: "Hot water off", message: "The boiler is being serviced.", type: "planned-work", dormitoryId: null, startsAt: "2026-12-08T08:00:00.000Z", endsAt: null };
    expect(noticeChangedParts(before, before)).toEqual([]);
    // The database gives "+00:00" where the page gives "Z": the same moment is no change.
    expect(noticeChangedParts({ ...before, startsAt: "2026-12-08T08:00:00.000+00:00" }, before)).toEqual([]);
    const after = { title: "Hot water off on Tuesday", message: "The boiler is replaced.", type: "urgent", dormitoryId: "d1", startsAt: "2026-12-09T08:00:00.000Z", endsAt: "2026-12-09T12:00:00.000Z" };
    expect(noticeChangedParts(before, after)).toEqual(["title", "message", "type", "who sees it", "start", "end"]);
    const detail = noticeChangeDetail({ parts: ["title", "message"], published: true, told: null });
    expect(detail).toBe("Draft published. Edited: title, message.");
    expect(detail).not.toContain("boiler");
    expect(noticeChangeDetail({ parts: [], published: false, told: 1 })).toBe("Sent as a notification to 1 student.");
    expect(noticeChangeDetail({ parts: [], published: false, told: 0 })).toBe("Sent as a notification to 0 students.");
    expect(noticeChangeDetail({ parts: [], published: false, told: null })).toBe("Nothing changed.");
    expect(SECURITY_EVENT_TYPES).toContain("office-notice-changed");
    expect(SECURITY_EVENT_LABEL["office-notice-changed"]).toBe("Notice of the office saved as a draft, edited, published or sent as a notification");
  });
  it("FR-NOT-10: thirty changes of notices an hour for one administrator, and the number is in the settings file", () => {
    expect(SETTINGS.officeNoticeChangesPerHour).toBe(30);
    expect(NOTICE_CHANGES_PER_HOUR).toBe(30);
    expect(noticeChangeLimitProblem(29)).toBeNull();
    expect(noticeChangeLimitProblem(30)).toBe("At most 30 changes of notices are allowed in an hour. Please try again later.");
  });
  it("FR-NOT-10: the server checks the person, the body, the notice, the times and the limit; the edit and its log entry are written together", () => {
    const edit = between(server, "export async function editNotice", "\n}\n");
    const order = [
      "requireAdmin(actor);", "if (!isId(noticeId)) throw new HttpError(404, NOT_FOUND);", "noticeInputSchema.safeParse(body)", "tablesDB.getRow({ ...table, rowId: noticeId })",
      "const problem = editProblem(actor, stored, input);", "const timed = editedTimes(input, stored, now);", "(await dormitoryNames()).has(input.dormitoryId)",
      "return oneAtATime(\"office-notice-change\", noticeId", "await underChangeLimit(actor, now, request);", "await inTransaction(async (transactionId) => {",
    ];
    for (const step of order) expect(edit, step).toContain(step);
    for (let i = 1; i < order.length; i++) expect(edit.indexOf(order[i - 1]), order[i]).toBeLessThan(edit.indexOf(order[i]));
    // Who edited and when come from the server; the author and the day of writing are never touched.
    expect(edit).toContain("data: { ...after, draft: input.draft, editedAt: at, editedById: actor.id } });");
    expect(edit).not.toMatch(/createdById|createdAt|removedById|removeReason/);
    expect(edit).toContain("await entry(noticeChangeDetail({ parts, published, told: null }), transactionId);");
    // An edit that changes nothing and sends nothing writes nothing.
    expect(edit).toContain("if (parts.length === 0 && !published && !input.notify) return { changed: [], published: false, told: null };");
    expect(edit.indexOf("return { changed: [], published: false, told: null };")).toBeLessThan(edit.indexOf("return oneAtATime("));
    // The limit is counted from the log entries of this administrator in the last hour, and a refusal is logged.
    const limit = between(server, "async function underChangeLimit", "\n}\n");
    expect(limit).toContain("Query.equal(\"type\", \"office-notice-changed\"), Query.equal(\"actorId\", actor.id), Query.greaterThan(\"createdAt\", since)");
    expect(limit).toContain("throw new HttpError(429, over);");
    for (const column of ["date(\"editedAt\"),", "text(\"editedById\", 36),"]) expect(setup, column).toContain(column);
  });
  it("FR-NOT-10: \"Edit\" fills the form with the notice, and the changes are saved only after \"yes\"", () => {
    expect(page).toContain("onClick={() => startEdit(n)}>{t(\"notices.edit\")}</button>");
    const start = between(page, "const startEdit = (n: OfficeNotice) => {", "\n  };\n");
    expect(start).toContain("setForm({ title: n.title, type: n.type, dormitoryId: n.dormitoryId ?? \"\", startsAt: keepStart ? typed(n.startsAt) : \"\", endsAt: typed(n.endsAt), message: n.message, notify: false });");
    // A draft whose start has passed is offered without a start: it then starts when it is published.
    expect(start).toContain("const keepStart = n.state !== \"draft\" || startStillToCome(n.startsAt);");
    const noon = new Date("2026-12-08T10:00:00.000Z");
    expect(startStillToCome("2026-12-08T10:00:01.000Z", noon)).toBe(true);
    expect(startStillToCome("2026-12-08T10:00:00.000Z", noon)).toBe(false);
    expect(startStillToCome("2026-12-01T08:00:00.000Z", noon)).toBe(false);
    expect(page).toContain("<h2 className=\"text-base font-semibold text-ink\">{t(editing ? \"notices.edit.title\" : \"notices.new\")}</h2>");
    expect(page).toContain("save: { ask: \"notices.save.confirm\", note: \"notices.save.confirm.note\", yes: \"notices.save.yes\" },");
    expect(page.match(/editOfficeNotice\(/g)).toHaveLength(1);
    const send = between(page, "const send = async (kind: Kind) => {", "\n  };\n");
    expect(send).toContain("const result = await editOfficeNotice(editing.id, input);");
    expect(page.indexOf("onClick={() => send(asking)}")).toBeGreaterThan(page.indexOf("<div role=\"alertdialog\" aria-labelledby=\"notice-confirm\""));
    // The list shows when a notice was edited.
    expect(page).toContain("n.editedAt ? t(\"notices.edited\", { date: momentLabel(n.editedAt, dates) }) : null");
    expect(server).toContain("editedAt: n.editedAt, notifiedAt: n.notifiedAt,");
  });
});

describe("sending a notice as a notification", () => {
  it("FR-NOT-11: only a notice that is shown or still to come, and only once", () => {
    expect(notifyProblem(notice(), now)).toBeNull();
    expect(notifyProblem(notice({ startsAt: "2026-12-10T08:00:00.000Z" }), now)).toBeNull();
    expect(notifyProblem(notice({ notifiedAt: "2026-12-08T09:00:00.000Z" }), now)).toBe("This notice was already sent as a notification.");
    expect(notifyProblem(notice({ endsAt: "2026-12-08T09:00:00.000Z" }), now)).toMatch(/This notice is over/);
    expect(notifyProblem(notice({ removedAt: "2026-12-08T09:00:00.000Z" }), now)).toMatch(/This notice is over/);
    expect(notifyProblem(notice({ draft: true }), now)).toMatch(/A draft cannot be sent/);
  });
  it("FR-NOT-11: the students of the dormitory of the notice get it, or of every dormitory; each once; nobody without a room", () => {
    const residents = [
      { userId: "s1", dormitoryId: "d1" }, { userId: "s2", dormitoryId: "d2" }, { userId: "s3", dormitoryId: "d1" }, { userId: "s1", dormitoryId: "d1" },
      { userId: "s4", dormitoryId: null }, { userId: "", dormitoryId: "d1" },
    ];
    expect(noticeReceivers(residents, "d1")).toEqual(["s1", "s3"]);
    expect(noticeReceivers(residents, "d2")).toEqual(["s2"]);
    expect(noticeReceivers(residents, null)).toEqual(["s1", "s2", "s3"]);
    expect(noticeReceivers(residents, "d9")).toEqual([]);
    expect(noticeReceivers([], null)).toEqual([]);
  });
  it("FR-NOT-11: the notification is the title and the beginning of the message, and names nobody", () => {
    const message = noticeNotification({ title: "Hot water off on Tuesday", message: "The boiler is being serviced." });
    expect(message).toEqual({ type: "office-notice", title: "Notice: Hot water off on Tuesday", body: "The boiler is being serviced.", link: "/student" });
    const long = noticeNotification({ title: "x".repeat(120), message: "y".repeat(1000) });
    expect(long.title.length).toBe(120);
    expect(long.body.length).toBe(300);
    expect(long.body.endsWith("…")).toBe(true);
  });
  it("FR-NOT-11: many students are written in pieces of ninety", () => {
    expect(NOTIFY_CHUNK).toBe(90);
    const ids = Array.from({ length: 200 }, (_, i) => `s${i}`);
    expect(inChunks(ids).map((c) => c.length)).toEqual([90, 90, 20]);
    expect(inChunks(ids).flat()).toEqual(ids);
    expect(inChunks([])).toEqual([]);
  });
  it("FR-NOT-11: the server reads the receivers from the allocations, and writes the mark \"sent\" and the log entry with the first notifications", () => {
    const sending = between(server, "async function sendAsNotification", "\n}\n");
    const order = [
      "const residences = await allResidences();", "noticeReceivers([...residences].map(([userId, residence]) => ({ userId, dormitoryId: residence.dormitoryId })), notice.dormitoryId);",
      "data: { notifiedAt: at } });", "await log(transactionId, receivers.length);", "for (const userId of chunk) await notify(transactionId, userId, message, at);",
    ];
    for (const step of order) expect(sending, step).toContain(step);
    for (let i = 1; i < order.length; i++) expect(sending.indexOf(order[i - 1]), order[i]).toBeLessThan(sending.indexOf(order[i]));
    // Who gets it never comes from the request.
    expect(sending).not.toMatch(/\bbody\b|input\./);
    // With nobody to tell, the notice is still marked as sent.
    expect(sending).toContain("if (chunks.length === 0) chunks.push([]);");
    const edit = between(server, "export async function editNotice", "\n}\n");
    expect(edit).toContain("const refused = notifyProblem({ ...after, draft: input.draft, removedAt: null, notifiedAt: stored.notifiedAt }, now);");
    expect(edit.indexOf("if (refused) throw new HttpError(409, refused);")).toBeLessThan(edit.indexOf("return oneAtATime("));
    // One change of one notice at a time: two presses cannot both send.
    expect(edit).toContain("return oneAtATime(\"office-notice-change\", noticeId, async () => {");
    expect(server.match(/sendAsNotification\(/g)).toHaveLength(3); // its own line, and one call each from publishing and editing
    expect(setup).toContain("date(\"notifiedAt\"),");
  });
  it("FR-NOT-11: the page offers the tick box only when the notice can be sent, says so in the question, and shows that it was sent", () => {
    expect(page).toContain("const canNotify = timed.ok && !notifyProblem({ startsAt: timed.times.startsAt.toISOString(), endsAt: timed.times.endsAt?.toISOString() ?? null, removedAt: null, draft: false, notifiedAt: editing?.notifiedAt ?? null });");
    expect(page).toContain("{canNotify && (");
    expect(page).toContain("<input id=\"notice-notify\" type=\"checkbox\" checked={form.notify} onChange={(e) => set(\"notify\", e.target.checked)}");
    expect(page).toContain("<label htmlFor=\"notice-notify\"");
    expect(page).toContain("{asking !== \"draft\" && canNotify && form.notify && <p className=\"mt-1 text-xs font-semibold text-ink\">{t(\"notices.notify.confirm.note\")}</p>}");
    expect(page).toContain("told !== null ? t(\"notices.done.told\", { count: told }) : null");
    expect(page).toContain("n.notifiedAt ? t(\"notices.notified\", { date: momentLabel(n.notifiedAt, dates) }) : null");
    expect(en["notices.notify.confirm.note"]).toContain("cannot be taken back");
    expect(en["notices.notify.hint"]).toContain("A student without a room today does not get it.");
  });
});

describe("the words", () => {
  it("FR-NOT-10: every new word is in English and in the Lithuanian draft", () => {
    const added: MessageKey[] = [
      "notices.edit", "notices.edit.title", "notices.edit.stop", "notices.draft.save", "notices.draft.confirm", "notices.draft.confirm.note", "notices.draft.yes", "notices.save", "notices.save.confirm",
      "notices.save.confirm.note", "notices.save.yes", "notices.notify", "notices.notify.hint", "notices.notify.confirm.note", "notices.done.draft", "notices.done.saved", "notices.done.nothing",
      "notices.done.told", "notices.state.draft", "notices.when.draft", "notices.edited", "notices.notified",
    ];
    expect(added).toHaveLength(22);
    for (const key of added) {
      expect(en[key], key).toBeTruthy();
      expect(lt[key], key).toBeTruthy();
      expect(lt[key], key).not.toBe(en[key]);
      expect(placeholdersOf(lt[key]), key).toEqual(placeholdersOf(en[key]));
    }
  });
});
