import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  APPLICATION_ANSWER_MAX, APPLICATION_STATUSES, acceptedAddedDetail, applicationAddSchema, applicationListSchema, decisionProblem, isOnList, listProblem, listedDetail, sortForOffice,
  withdrawProblem, withdrawnDetail,
} from "../../lib/applications";
import { en, placeholdersOf, type MessageKey } from "../../lib/messages/en";
import { lt } from "../../lib/messages/lt";
import { ru } from "../../lib/messages/ru";
import { SECURITY_EVENT_TYPES } from "../../lib/security-events";

/**
 * The "partly" rows of 11 December 2026 (docs/partly-plan.md), item 5: more
 * for the applications for a room (docs/applications.md). Requirements
 * FR-A-01 (waiting list), FR-A-02 (withdrawal with the code) and FR-A-03
 * ("Accept and add the student"). Decision D131.
 */
const read = (path: string): string => readFileSync(path, "utf8").replace(/\r\n/g, "\n");
const between = (text: string, from: string, to: string) => text.slice(text.indexOf(from), text.indexOf(to, text.indexOf(from)));
const server = read("lib/server/applications.ts");
const routes = { list: read("app/api/applications/[id]/list/route.ts"), student: read("app/api/applications/[id]/student/route.ts"), withdraw: read("app/api/applications/withdraw/route.ts") };
const component = read("components/ApplicationMore.tsx");
const officePage = read("app/admin/applications/screen.tsx");
const applyPage = read("app/apply/screen.tsx");
const setup = read("scripts/appwrite-setup.mjs");

describe("the waiting list", () => {
  it("FR-A-01: only an application that waits and is not yet on the list can be put on it; it still waits afterwards", () => {
    expect(listProblem({ status: "waiting", listedAt: null })).toBeNull();
    expect(listProblem({ status: "waiting" })).toBeNull();
    expect(listProblem({ status: "waiting", listedAt: "2026-12-11T09:00:00.000Z" })).toBe("This application is already on the waiting list.");
    for (const status of ["accepted", "rejected"]) expect(listProblem({ status, listedAt: null }), status).toBe("This application is already decided.");
    expect(listProblem({ status: "withdrawn", listedAt: null })).toBe("The applicant has withdrawn this application.");
    expect(isOnList({ status: "waiting", listedAt: "2026-12-11T09:00:00.000Z" })).toBe(true);
    expect(isOnList({ status: "waiting", listedAt: null })).toBe(false);
    expect(isOnList({ status: "accepted", listedAt: "2026-12-11T09:00:00.000Z" })).toBe(false);
    // The state does not change: an application on the list is accepted or rejected later.
    expect(decisionProblem({ status: "waiting" })).toBeNull();
    const list = between(server, "export async function listApplication", "\n}\n");
    expect(list).toContain("data: { listedAt, listedById: actor.id, decisionText: parsed.data.text }");
    expect(list.slice(list.indexOf("await inTransaction("))).not.toContain("status:");
  });
  it("FR-A-01: a note to the applicant may go with it; nothing else is taken from the request", () => {
    expect(applicationListSchema.parse({})).toEqual({ text: null });
    expect(applicationListSchema.parse({ text: "  We expect free places in February.  " })).toEqual({ text: "We expect free places in February." });
    for (const bad of [{ text: "x".repeat(APPLICATION_ANSWER_MAX + 1) }, { status: "accepted" }, { text: "ok", listedById: "x" }, { listedAt: "2020-01-01T00:00:00.000Z" }]) {
      expect(applicationListSchema.safeParse(bad).success, JSON.stringify(bad).slice(0, 40)).toBe(false);
    }
  });
  it("FR-A-01: administrators only, under the lock of a decision, with its line in the log in the same transaction", () => {
    expect(routes.list).toContain("const guard = await requireCaller(request, [\"admin\"]);");
    const list = between(server, "export async function listApplication", "\n}\n");
    expect(list).toContain("if (!canDecideApplications(actor)) throw new HttpError(403, NO_PERMISSION);");
    expect(list).toContain("return oneAtATime(\"room-application-decision\", applicationId, async () => {");
    expect(list).toContain("await checkDecisionLimit(actor, request);");
    const transaction = list.slice(list.indexOf("await inTransaction("));
    for (const part of ["tablesDB.updateRow(", "type: \"room-application-listed\"", "detail: listedDetail()"]) expect(transaction, part).toContain(part);
    expect(listedDetail()).toBe("Application for a room put on the waiting list.");
    expect(SECURITY_EVENT_TYPES).toContain("room-application-listed");
    // Putting on the list and deciding share one hourly limit.
    expect(between(server, "async function checkDecisionLimit", "\n}\n")).toContain("Query.equal(\"type\", [\"room-application-decided\", \"room-application-listed\"])");
  });
  it("FR-A-01: the office's list shows the new ones first, then the waiting list in the order it was filled, then what is over", () => {
    const list = [
      { id: "withdrawn", status: "withdrawn", createdAt: "2026-12-01T10:00:00.000Z", decidedAt: null, listedAt: null, withdrawnAt: "2026-12-10T10:00:00.000Z" },
      { id: "listed-second", status: "waiting", createdAt: "2026-12-02T10:00:00.000Z", decidedAt: null, listedAt: "2026-12-09T10:00:00.000Z", withdrawnAt: null },
      { id: "new", status: "waiting", createdAt: "2026-12-08T10:00:00.000Z", decidedAt: null, listedAt: null, withdrawnAt: null },
      { id: "rejected", status: "rejected", createdAt: "2026-12-03T10:00:00.000Z", decidedAt: "2026-12-04T10:00:00.000Z", listedAt: null, withdrawnAt: null },
      { id: "listed-first", status: "waiting", createdAt: "2026-12-05T10:00:00.000Z", decidedAt: null, listedAt: "2026-12-06T10:00:00.000Z", withdrawnAt: null },
    ];
    expect(sortForOffice(list).map((a) => a.id)).toEqual(["new", "listed-first", "listed-second", "withdrawn", "rejected"]);
  });
  it("FR-A-01: the applicant reads \"on the waiting list\" with the code, and the office sees it on the card", () => {
    expect(between(server, "export async function applicationAnswer", "\n}\n")).toContain("listedAt: stored.listedAt, withdrawnAt: stored.withdrawnAt };");
    expect(component).toContain("{isOnList(answer) && answer.listedAt && <p");
    expect(officePage).toContain("a.status === \"waiting\" && a.listedAt ? \"appMore.status.listed\" : `applications.status.${a.status}`");
    expect(officePage).toContain("{!mine && <ApplicationMore application={a} onChanged={load} />}");
  });
});

describe("the applicant withdraws", () => {
  it("FR-A-02: only an application that still waits can be withdrawn, on the waiting list or not", () => {
    expect(APPLICATION_STATUSES).toContain("withdrawn");
    expect(withdrawProblem({ status: "waiting" })).toBeNull();
    expect(withdrawProblem({ status: "withdrawn" })).toBe("This application is already withdrawn.");
    for (const status of ["accepted", "rejected", "", "something"]) expect(withdrawProblem({ status }), status).toBe("This application is already decided. It cannot be withdrawn.");
    // A withdrawn application is over for the office too.
    expect(decisionProblem({ status: "withdrawn" })).toBe("The applicant has withdrawn this application.");
  });
  it("FR-A-02: the code is the key: no session is read, a wrong code is \"not found\", and the request must come from this site", () => {
    expect(routes.withdraw).not.toContain("requireCaller");
    expect(routes.withdraw).toContain("if (!isSameOrigin(request)) return fail(403, \"Request blocked: it did not come from this site.\");");
    const withdraw = between(server, "export async function withdrawApplication", "\n}\n");
    expect(withdraw).toContain("const code = normaliseCode((body as { code?: unknown } | null)?.code);\n  if (!code) throw new HttpError(404, NO_CODE);");
    expect(withdraw).toContain("if (!row) throw new HttpError(404, NO_CODE);");
    // The row is found by the hash of the code, so nothing but the code leads to it.
    expect(withdraw).toContain("const applicationId = rowIdOfCode(code);");
    expect(withdraw).not.toMatch(/fullName|email|phoneOf/);
  });
  it("FR-A-02: nothing is deleted: the state, its line in the log and the notice to the office are one transaction, under the lock of a decision", () => {
    const withdraw = between(server, "export async function withdrawApplication", "\n}\n");
    expect(withdraw).toContain("return oneAtATime(\"room-application-decision\", applicationId, async () => {");
    expect(withdraw).toContain("if (problem) throw new HttpError(409, problem);");
    const transaction = withdraw.slice(withdraw.indexOf("await inTransaction("));
    for (const part of ["data: { status: \"withdrawn\", withdrawnAt }", "type: \"room-application-withdrawn\"", "title: \"An application for a room was withdrawn\""]) expect(transaction, part).toContain(part);
    expect(server).not.toMatch(/deleteRow|deleteRows/);
    // The log and the notice name no person.
    expect(withdrawnDetail()).toBe("Application for a room withdrawn by the applicant with the code.");
    expect(withdraw).toContain("body: `${dormitoryName ?? \"Any dormitory\"}, from ${stored.moveInDate}`");
    expect(SECURITY_EVENT_TYPES).toContain("room-application-withdrawn");
    expect(setup).toContain("date(\"withdrawnAt\"),");
  });
  it("FR-A-02: the page asks first, and withdraws with the code the shown answer was read with", () => {
    expect(component).toContain("question={t(\"appMore.withdraw.confirm\")} note={t(\"appMore.withdraw.note\")}");
    expect(component).toContain("{!withdrawProblem(answer) && (asking ? (");
    expect(applyPage).toContain("setAnswer(await readApplicationAnswer(code));\n      setReadCode(code);");
    expect(applyPage).toContain("<ApplicantMore answer={answer} code={readCode} onChanged={setAnswer} />");
    expect(en["appMore.withdraw.note"]).toContain("This cannot be undone");
  });
});

describe("accept and add the student", () => {
  it("FR-A-03: the office gives the student ID; the name and the e-mail address come from the stored application, never from the request", () => {
    expect(applicationAddSchema.parse({ studentNumber: " S-2026-001 " })).toEqual({ studentNumber: "S-2026-001", text: null });
    for (const bad of [{}, { studentNumber: "" }, { studentNumber: "S-1", name: "Somebody Else" }, { studentNumber: "S-2026-001", email: "other@example.com" }, { studentNumber: "S-2026-001", role: "admin" }, { studentNumber: "S-2026-001", text: "x".repeat(APPLICATION_ANSWER_MAX + 1) }]) {
      expect(applicationAddSchema.safeParse(bad).success, JSON.stringify(bad).slice(0, 50)).toBe(false);
    }
    const add = between(server, "export async function acceptAndAddStudent", "\n}\n");
    expect(add).toContain("name: stored.fullName.slice(0, 80), email: stored.email, studentNumber: input.studentNumber, phone: phoneOf(stored), preferredLanguage: stored.language, invite: true,");
  });
  it("FR-A-03: administrators only; the account is made by the function of \"Add student\", with an invitation in place of a password", () => {
    expect(routes.student).toContain("const guard = await requireCaller(request, [\"admin\"]);");
    const add = between(server, "export async function acceptAndAddStudent", "\n}\n");
    expect(add).toContain("if (!canDecideApplications(actor)) throw new HttpError(403, NO_PERMISSION);");
    expect(add).toContain("const student = await createStudent(actor, {");
    // Only an application that waits, checked under the lock of a decision and before any account is made.
    expect(add).toContain("return oneAtATime(\"room-application-decision\", applicationId, async () => {");
    expect(add.indexOf("decisionProblem({ status: String(row.status) })")).toBeLessThan(add.indexOf("await createStudent("));
    expect(add.indexOf("await checkDecisionLimit(actor, request);")).toBeLessThan(add.indexOf("await createStudent("));
    // "Add student" itself never makes anything but a student.
    const create = between(read("lib/server/students.ts"), "export async function createStudent", "\n}\n");
    expect(create).toContain("requireAdmin(actor);");
    expect(create).toContain("labels: invited ? [\"student\"] : [\"student\", MUST_CHANGE_LABEL]");
  });
  it("FR-A-03: the application remembers the student it became, and the decision is in the log in the same transaction", () => {
    const add = between(server, "export async function acceptAndAddStudent", "\n}\n");
    const transaction = add.slice(add.indexOf("await inTransaction("));
    expect(transaction).toContain("data: { status: \"accepted\", decisionText: input.text, decidedAt, decidedById: actor.id, studentId: student.id }");
    expect(transaction).toContain("type: \"room-application-decided\"");
    expect(transaction).toContain("detail: acceptedAddedDetail(),");
    expect(acceptedAddedDetail()).toBe("Application for a room accepted and the student's account made from it.");
    // If the application cannot be marked, the answer says that the account exists and how to finish.
    expect(add).toContain("The student was added, but the application could not be marked as accepted.");
    expect(setup).toContain("text(\"studentId\", 36),");
  });
  it("FR-A-03: the page asks first and then links to the student's page, where the room is given", () => {
    expect(component).toContain("disabled={doing === \"add\" && studentNumber.trim().length < 3}");
    expect(component).toContain("href={`/admin/students/${encodeURIComponent(studentId)}`}");
    expect(en["appMore.add.note"]).toContain("This cannot be undone here.");
    expect(en["appMore.student.lead"]).toContain("Give the room on the student's page");
    // The old hint "create the account under Students" is shown only when no account was made from the application.
    expect(officePage).toContain("{a.status === \"accepted\" && !a.studentId && (");
  });
  it("FR-LO-01: every new text is there in English, Lithuanian and Russian, with the same placeholders, and is used", () => {
    const keys = (Object.keys(en) as MessageKey[]).filter((key) => key.startsWith("appMore."));
    expect(keys).toHaveLength(23);
    const pages = component + officePage;
    for (const key of [...keys, "apply.status.withdrawn", "apply.status.withdrawn.note", "applications.status.withdrawn"] as MessageKey[]) {
      expect(lt[key], key).toBeTruthy();
      expect(ru[key], key).toBeTruthy();
      expect(placeholdersOf(lt[key]), key).toEqual(placeholdersOf(en[key]));
      expect(placeholdersOf(ru[key]), key).toEqual(placeholdersOf(en[key]));
    }
    for (const key of keys) expect(pages.includes(`"${key}"`), key).toBe(true);
  });
});
