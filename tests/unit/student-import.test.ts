/**
 * Students from a file and the invitation e-mail (Group G of the order of
 * 2026-12-07, item 30; FR-UX-13, FR-UX-16; docs/student-import.md). The
 * rules of lib/student-import.ts, and checks of the server code, the routes
 * and the pages.
 */
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { en, placeholdersOf, type MessageKey } from "../../lib/messages/en";
import { lt } from "../../lib/messages/lt";
import { IMPORT_CHUNK, IMPORT_MAX_CHARS, IMPORT_MAX_ROWS, duplicatesIn, importInputSchema, importedDetail, invitationDetail, parseCsv, rowsFromCsv } from "../../lib/student-import";
import { asksInvitation, invitedStudentSchema, newStudentSchema } from "../../lib/students";

const read = (path: string) => readFileSync(path, "utf8").replace(/\r\n/g, "\n");
const HEADER = "name,email,studentNumber,university,dormitory,room,bed,startDate";
const LINE = "Ona Onaitė,ona.made-up@example.com,S1234567,Made-up University,Dormitory A,412,A,2027-02-01";

describe("students from a file: reading the file", () => {
  it("FR-UX-13: a CSV file with a first line of names; commas or semicolons; quotes keep separators; the line numbers are those of a spreadsheet", () => {
    expect(parseCsv(`${HEADER}\n${LINE}\n`)).toHaveLength(2);
    expect(parseCsv("a;b;c\r\n1;\"2;3\";4")).toEqual([["a", "b", "c"], ["1", "2;3", "4"]]);
    expect(parseCsv("a,b\n\"say \"\"hi\"\"\",x\n\n")).toEqual([["a", "b"], ["say \"hi\"", "x"]]);
    expect(parseCsv("﻿name,email\nA,b")).toEqual([["name", "email"], ["A", "b"]]);
    const read = rowsFromCsv(`${HEADER}\n${LINE}\n${LINE.replace("Ona Onaitė", "Jonas Jonaitis")}`);
    expect("rows" in read && read.rows.map((r) => [r.line, r.name, r.room, r.bed])).toEqual([[2, "Ona Onaitė", "412", "A"], [3, "Jonas Jonaitis", "412", "A"]]);
    // Other names of the columns are understood, in any order.
    const other = rowsFromCsv("Student ID;Full name;E-mail;Dormitory;Room number\nS7654321;Jonas;j@example.com;Dormitory B;117");
    expect("rows" in other && other.rows[0]).toMatchObject({ studentNumber: "S7654321", name: "Jonas", email: "j@example.com", dormitory: "Dormitory B", room: "117", bed: "" });
  });
  it("FR-UX-13: a file without the needed columns, without students or with more than 200 is refused as a whole", () => {
    expect(rowsFromCsv("")).toEqual({ problem: "The file is empty." });
    expect(rowsFromCsv("name,email\nA,b")).toEqual({ problem: "The first line must name the columns. Missing: studentNumber, dormitory, room." });
    expect(rowsFromCsv(HEADER)).toEqual({ problem: "The file has no student after the first line." });
    const many = [HEADER, ...Array.from({ length: IMPORT_MAX_ROWS + 1 }, (_, i) => LINE.replace("S1234567", `S${1000000 + i}`))].join("\n");
    expect(rowsFromCsv(many)).toEqual({ problem: "A file can have at most 200 students. This one has 201." });
    expect(importInputSchema.safeParse({ csv: "x".repeat(IMPORT_MAX_CHARS + 1) }).success).toBe(false);
    expect(importInputSchema.safeParse({ csv: "x", create: [2, 3, 4, 5, 6, 7] }).success).toBe(false);
    expect(importInputSchema.safeParse({ csv: "x", create: [2, 3] }).success).toBe(true);
    expect(importInputSchema.safeParse({ csv: "x", actorId: "a2" }).success).toBe(false);
  });
  it("FR-UX-13: a line with the same e-mail address or student ID as an earlier line is a problem of that line", () => {
    const read = rowsFromCsv(`${HEADER}\n${LINE}\n${LINE.replace("S1234567", "S7654321")}\n${LINE.replace("ona.made-up", "other")}`);
    if (!("rows" in read)) throw new Error("not read");
    expect([...duplicatesIn(read.rows)]).toEqual([[3, "The same e-mail address as line 2."], [4, "The same student ID as line 2."]]);
  });
});

describe("students from a file: checking and making", () => {
  it("FR-UX-13: every line is checked on the server against the records before anything is made; the students are made with the code of \"Add student\"", () => {
    const server = read("lib/server/student-import.ts");
    for (const shown of [
      "if (!dormitory) problems.push(", "if (dormitory && !room) problems.push(", "if (room && row.bed && !bed) problems.push(",
      "const valid = invitedStudentSchema.safeParse(input);", "if (emails.has(row.email.trim().toLowerCase())) problems.push(", "if (numbers.has(row.studentNumber.trim().toUpperCase())) problems.push(",
      "await createStudent(actor, one.input, request);",
    ]) expect(server, shown).toContain(shown);
    // Only a line without a problem is made; a line that fails is reported and the others stay.
    expect(server).toContain("if (!one.input) {\n          failed++;\n          continue;\n        }");
    expect(importedDetail(4, 1)).toBe("Students added from a file: 4 made, 1 not made. Each got an invitation e-mail.");
    expect(IMPORT_CHUNK).toBe(5);
    const route = read("app/api/students/import/route.ts");
    expect(route).toContain("requireCaller(request, [\"admin\"])");
    expect(route).toContain("await readJson(request, IMPORT_MAX_CHARS + 2048)");
    // Every other route keeps the limit of 20 KB.
    expect(read("lib/server/http.ts")).toContain("export async function readJson(request: Request, maxBytes: number = MAX_JSON_BYTES)");
  });
  it("FR-UX-13: the page checks first and saves nothing, then makes five at a time after a question", () => {
    const page = read("app/admin/students/import/screen.tsx");
    expect(page).toContain("setCheck(await importStudents(csv));");
    expect(page).toContain("const chunk = ready.slice(i, i + IMPORT_CHUNK);");
    expect(page).toContain("<ConfirmAsk id=\"import-confirm\"");
    expect(read("app/admin/students/import/page.tsx")).toContain("requirePage(\"/admin/students/import\")");
    expect(read("app/admin/students/screen.tsx")).toContain("<Link href=\"/admin/students/import\"");
  });
});

describe("the invitation e-mail", () => {
  it("FR-UX-16: \"Add student\" may send an invitation in place of a typed password; the typed password stays as it was", () => {
    const base = { name: "Ona Onaitė", studentNumber: "S1234567", email: "ona.made-up@example.com" };
    expect(invitedStudentSchema.safeParse({ ...base, invite: true }).success).toBe(true);
    expect(invitedStudentSchema.safeParse({ ...base }).success).toBe(false);
    expect(newStudentSchema.safeParse({ ...base }).success).toBe(false);
    expect(newStudentSchema.safeParse({ ...base, password: "made-up-pass-1" }).success).toBe(true);
    expect(asksInvitation({ invite: true })).toBe(true);
    for (const body of [{ invite: "true" }, {}, null, "invite"]) expect(asksInvitation(body), JSON.stringify(body)).toBe(false);
    const server = read("lib/server/students.ts");
    expect(server).toContain("const input = invited ? { ...parse<InvitedStudentInput>(invitedStudentSchema, body), password: randomBytes(24).toString(\"base64url\") } : parse<NewStudentInput>(newStudentSchema, body);");
    expect(server).toContain("await users.updateLabels({ userId, labels: invited ? [\"student\"] : [\"student\", MUST_CHANGE_LABEL] });");
  });
  it("FR-UX-16: the invitation is Appwrite's own e-mail with the link to set a password; a failure is logged and the account stays; it can be sent again", () => {
    const server = read("lib/server/students.ts");
    expect(server).toContain("await guestServices().account.createRecovery({ email, url: `${request ? siteOrigin(request) : \"http://localhost:3000\"}/reset-password` });");
    expect(server).toContain("type: \"invitation-sent\", outcome: \"failed\"");
    expect(server).toContain("const invitationSent = await sendInvitation(actor, userId, input.email, request);");
    expect(invitationDetail).toBe("Invitation e-mail to set a password sent.");
    expect(invitationDetail).not.toMatch(/@/);
    expect(read("app/api/students/[id]/invite/route.ts")).toContain("requireCaller(request, [\"admin\"])");
    expect(read("app/admin/students/[id]/screen.tsx")).toContain("act(() => inviteStudent(student.id), t(\"student.invite.done\"))");
  });
  it("FR-UX-16: every text of the import and the invitation is in both languages with the same placeholders", () => {
    const keys = Object.keys(en).filter((key) => key.startsWith("import.") || key.startsWith("student.invite.") || key.startsWith("addstudent.invite") || key.startsWith("addstudent.done.")) as MessageKey[];
    expect(keys.length).toBeGreaterThan(25);
    for (const key of keys) {
      expect(lt[key], key).toBeTruthy();
      expect(placeholdersOf(lt[key]), key).toEqual(placeholdersOf(en[key]));
    }
  });
});
