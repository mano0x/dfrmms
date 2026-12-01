import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { en, placeholdersOf, type MessageKey } from "../../lib/messages/en";
import { lt } from "../../lib/messages/lt";
import {
  MESSAGE_NOTE_PREFIX, STUDENT_MESSAGE_MAX, STUDENT_MESSAGE_MIN, correctionNotice, messageNoteText, noteInputSchema, officeMessageNotice, studentMessageSchema,
} from "../../lib/students";

/**
 * Fast mode, section 2: what was still open in Students
 * (docs/students-and-profiles.md, section 13). "Message student" of the
 * owner's prototype, and telling a student that the office corrected their
 * details. Requirements FR-STU-16 and FR-STU-17. Decision D78.
 */
/** A file of the project as text, with the line endings of every computer read as one. */
const read = (path: string): string => readFileSync(path, "utf8").replace(/\r\n/g, "\n");
const between = (text: string, from: string, to: string) => text.slice(text.indexOf(from), text.indexOf(to, text.indexOf(from)));
const server = read("lib/server/students.ts");
const route = read("app/api/students/[id]/message/route.ts");
const page = read("app/admin/students/[id]/screen.tsx");
const client = read("lib/students-client.ts");

describe("\"Message student\"", () => {
  it("FR-STU-16: a message is 5 to 280 characters, so that it fits into one notification", () => {
    expect([STUDENT_MESSAGE_MIN, STUDENT_MESSAGE_MAX]).toEqual([5, 280]);
    expect(studentMessageSchema.parse({ text: "  Please come to the office.  " }).text).toBe("Please come to the office.");
    expect(studentMessageSchema.safeParse({ text: "x".repeat(280) }).success).toBe(true);
    for (const bad of [{}, { text: "" }, { text: "abcd" }, { text: "   ab   " }, { text: "x".repeat(281) }, { text: 5 }, { text: null }]) expect(studentMessageSchema.safeParse(bad).success, JSON.stringify(bad).slice(0, 30)).toBe(false);
    // The notification's body holds 300 characters and its title 120 (lib/server/notifications.ts): nothing of a message is cut off.
    const longest = officeMessageNotice("x".repeat(STUDENT_MESSAGE_MAX));
    expect(longest.body.length).toBeLessThanOrEqual(300);
    expect(longest.title.length).toBeLessThanOrEqual(120);
    expect(read("lib/server/notifications.ts")).toContain("body: message.body?.slice(0, 300) ?? null,");
  });
  it("FR-STU-16: the student gets the text itself, from \"the dormitory office\", with nothing to open and no name of an administrator", () => {
    const notice = officeMessageNotice("Please come to the office on Monday.");
    expect(notice).toEqual({ type: "office-message", title: "Message from the dormitory office", body: "Please come to the office on Monday." });
    expect("link" in notice).toBe(false);
  });
  it("FR-STU-16: the office keeps what was written as an internal note, which holds the longest message", () => {
    expect(messageNoteText("Please come to the office.")).toBe("Message sent to the student: Please come to the office.");
    expect(MESSAGE_NOTE_PREFIX).toBe("Message sent to the student: ");
    expect(noteInputSchema.safeParse({ text: messageNoteText("x".repeat(STUDENT_MESSAGE_MAX)) }).success).toBe(true);
  });
  it("FR-STU-16: only an administrator sends one, to a student, within the hourly limit for notes; the note and the notification are saved together", () => {
    const send = between(server, "export async function messageStudent", "\n}\n");
    // Who, then what, then to whom, then how often: nothing is written before all four are settled.
    const order = ["requireAdmin(actor);", "parse<{ text: string }>(studentMessageSchema, body)", "await studentRow(studentId)", "await checkLimit(\"notes\", actor)", "await inTransaction("];
    for (let i = 1; i < order.length; i++) expect(send.indexOf(order[i - 1]), order[i]).toBeLessThan(send.indexOf(order[i]));
    for (const step of order) expect(send, step).toContain(step);
    const saved = between(send, "await inTransaction(async (transactionId) => {", "\n  });");
    expect(saved).toContain("tablesDB.createRow({ ...notes, rowId: noteId, transactionId, permissions: [],");
    expect(saved).toContain("await notify(transactionId, row.$id, officeMessageNotice(text), at);");
    // The receiver is the student of the address, read from the server's records; nothing in the body names one.
    expect(send).not.toMatch(/body\)?\.(studentId|userId|to)\b/);
    expect(route).toContain("const guard = await requireCaller(request, [\"admin\"]);");
    expect(route).toContain("export async function POST(");
    expect(route).not.toMatch(/export async function (GET|PUT|PATCH|DELETE)/);
  });
  it("FR-STU-16: the page has the button of the prototype first, says what happens before anything is sent, and sends only from \"Send message\"", () => {
    const buttons = between(page, "<div className=\"flex flex-wrap gap-2\">\n          <button type=\"button\" className={btn.primary} aria-expanded={panel === \"message\"}", "</Card>");
    expect(buttons.indexOf("student.action.message")).toBeGreaterThan(-1);
    expect(buttons.indexOf("student.action.message")).toBeLessThan(buttons.indexOf("student.action.edit"));
    expect(en["student.action.message"]).toBe("Message student");
    const box = between(page, "{panel === \"message\" && (", "\n      )}\n");
    expect(box).toContain("{t(\"student.message.note\")}");
    expect(en["student.message.note"]).toContain("They cannot answer there.");
    expect(en["student.message.note"]).toContain("kept on this page as an internal note");
    expect(en["student.message.note"]).toContain("cannot be changed or taken back");
    // One place calls the server: the form's own button, and only with a text of the shortest length or more.
    expect(page.match(/messageStudent\(/g)).toHaveLength(1);
    expect(box).toContain("if (busy || message.trim().length < STUDENT_MESSAGE_MIN) return;");
    expect(box).toContain("<button type=\"submit\" className={btn.primary} disabled={busy || message.trim().length < STUDENT_MESSAGE_MIN}>");
    expect(box).toContain("<Field label={t(\"student.message.field\")} required htmlFor=\"student-message\"");
    expect(box).toContain("maxLength={STUDENT_MESSAGE_MAX}");
    expect(client).toContain("api<{ note: NoteView }>(at(id, \"/message\"), { method: \"POST\", body: { text } })");
  });
});

describe("telling a student about a correction", () => {
  it("FR-STU-17: the student is told which details were corrected, and never the old or the new values", () => {
    expect(correctionNotice(["name", "studentNumber", "university"])).toEqual({
      type: "account-changed", title: "The dormitory office corrected your details",
      body: "Corrected: name, student ID, university. Open \"My profile\" to see them.", link: "/student/profile",
    });
    expect(correctionNotice(["studentNumber"]).body).toBe("Corrected: student ID. Open \"My profile\" to see them.");
    expect(correctionNotice(["university"]).body).toBe("Corrected: university. Open \"My profile\" to see them.");
  });
  it("FR-STU-17: the notice is saved with the correction or not at all, and nothing is said when nothing changed", () => {
    const edit = between(server, "export async function updateStudent", "\n}\n");
    const saved = between(edit, "await inTransaction(async (transactionId) => {", "});\n  } catch");
    expect(saved).toContain("await tablesDB.updateRow({ ...profiles, rowId: row.$id, transactionId,");
    expect(saved).toContain("type: \"account-changed\", outcome: \"ok\"");
    expect(saved).toContain("await notify(transactionId, row.$id, correctionNotice(changed), new Date().toISOString());");
    // Saving what is already there returns before anything is written.
    expect(edit.indexOf("if (changed.length === 0) return { changed };")).toBeLessThan(edit.indexOf("await inTransaction("));
  });
});

describe("the words of section 2", () => {
  const own = (Object.keys(en) as MessageKey[]).filter((key) => key === "student.action.message" || key.startsWith("student.message.") || key === "student.done.message");

  it("FR-STU-16: every word of the new box is in English and in the Lithuanian draft, and is used on the page", () => {
    expect(own.length).toBe(7);
    for (const key of own) {
      expect(lt[key], key).toBeTruthy();
      expect(lt[key], key).not.toBe(en[key]);
      expect(placeholdersOf(lt[key]), key).toEqual(placeholdersOf(en[key]));
      expect(page.includes(`"${key}"`), key).toBe(true);
    }
  });
});
