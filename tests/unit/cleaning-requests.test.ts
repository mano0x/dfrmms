/**
 * Cleaning for students and supplies for cleaners (Group G of the order of
 * 2026-12-07, item 31; docs/cleaning-requests.md). The rules of
 * lib/cleaning-requests.ts, and checks of the server code, the routes and
 * the pages.
 */
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import type { Actor } from "../../lib/access";
import {
  COMPLAINTS_PER_DAY, SUPPLIES_PER_DAY, answerLimitProblem, answeredDetail, canAnswerCleaning, cleaningAnswerProblem, cleaningAnswerSchema, complaintSchema, kindFor, sendLimitProblem, sentDetail, suppliesSchema,
} from "../../lib/cleaning-requests";
import { en, placeholdersOf, type MessageKey } from "../../lib/messages/en";
import { lt } from "../../lib/messages/lt";
import { ROLES, mayOpen, tabsFor } from "../../lib/roles";
import { SECURITY_EVENT_TYPES } from "../../lib/security-events";

const read = (path: string) => readFileSync(path, "utf8").replace(/\r\n/g, "\n");
const actor = (role: Actor["role"]): Actor => ({ id: "u1", name: "Somebody", role });
const server = read("lib/server/cleaning-requests.ts");

describe("cleaning: the students", () => {
  it("FR-CLN-08: a student sees the schedule of their own dormitory, without the cleaner, on a page of their own", () => {
    const mine = server.slice(server.indexOf("export async function myCleaning"), server.indexOf("export async function sendCleaningRequest"));
    expect(mine).toContain("const residence = await residenceFor(actor.id);");
    expect(mine).toContain(".filter((a) => a.dormitoryId === residence.dormitoryId)");
    expect(mine).toContain(".map((a) => ({ areaId: a.id, kind: a.kind, label: a.label, days: a.days, plannedTime: a.plannedTime }))");
    expect(mine).not.toMatch(/cleanerId: a\.cleanerId|names\.get\(a\.cleanerId/);
    expect(tabsFor("student").flatMap((g) => g.tabs).map((t) => t.href)).toContain("/student/cleaning");
    for (const role of ROLES) expect(mayOpen(role, "/student/cleaning"), role).toBe(role === "student");
    expect(read("app/student/cleaning/page.tsx")).toContain("requirePage(\"/student/cleaning\")");
  });
  it("FR-CLN-09: a student complains about one area in use of their own dormitory, with 5 to 500 characters, at most 3 in 24 hours", () => {
    expect(kindFor(actor("student"))).toBe("complaint");
    expect(complaintSchema.safeParse({ areaId: "a1", text: "The kitchen floor was not mopped." }).success).toBe(true);
    for (const bad of [{ areaId: "a1", text: "Bad" }, { areaId: "", text: "The kitchen floor was not mopped." }, { areaId: "a1", text: "x".repeat(501) }, { areaId: "a1", text: "The kitchen floor was not mopped.", dormitoryId: "d9" }]) {
      expect(complaintSchema.safeParse(bad).success, JSON.stringify(bad).slice(0, 60)).toBe(false);
    }
    expect(server).toContain("if (!area || area.removedAt || area.dormitoryId !== residence.dormitoryId) throw new HttpError(404, NOT_FOUND);");
    expect(sendLimitProblem("complaint", COMPLAINTS_PER_DAY - 1)).toBeNull();
    expect(sendLimitProblem("complaint", COMPLAINTS_PER_DAY)).toBe("At most 3 complaints can be sent in 24 hours. Please try again later.");
  });
});

describe("cleaning: supplies and answers", () => {
  it("FR-CLN-10: a cleaner asks for supplies for a dormitory where they clean, at most 10 in 24 hours; nobody else sends", () => {
    expect(kindFor(actor("cleaner"))).toBe("supplies");
    for (const role of ["admin", "warden", "technician"] as const) expect(kindFor(actor(role)), role).toBeNull();
    expect(suppliesSchema.safeParse({ dormitoryId: "d1", text: "Rubbish bags" }).success).toBe(true);
    expect(suppliesSchema.safeParse({ dormitoryId: "d1", text: "x" }).success).toBe(false);
    expect(server).toContain("if (!where.some((a) => a.cleanerId === actor.id && a.dormitoryId === wanted)) throw new HttpError(400, \"Choose a dormitory where you clean.\");");
    expect(sendLimitProblem("supplies", SUPPLIES_PER_DAY)).toBe("At most 10 requests for supplies can be sent in 24 hours. Please try again later.");
    const route = read("app/api/cleaning/requests/route.ts");
    expect(route.slice(route.indexOf("export async function POST"))).toContain("requireCaller(request, [\"student\", \"cleaner\"])");
    expect(read("app/api/cleaning/requests/mine/route.ts")).toContain("requireCaller(request, [\"student\", \"cleaner\"])");
    expect(read("app/cleaner/screen.tsx")).toContain("<SuppliesForm />");
  });
  it("FR-CLN-10: an administrator answers once, done with an answer or refused with a reason; the author is told", () => {
    for (const role of ROLES) expect(canAnswerCleaning(actor(role)), role).toBe(role === "admin");
    expect(cleaningAnswerSchema.safeParse({ status: "done", answer: "Mopped again at 15:00." }).success).toBe(true);
    for (const bad of [{ status: "done" }, { status: "open", answer: "Mopped again." }, { status: "refused", answer: "No" }]) expect(cleaningAnswerSchema.safeParse(bad).success, JSON.stringify(bad)).toBe(false);
    expect(cleaningAnswerProblem("open")).toBeNull();
    expect(cleaningAnswerProblem("done")).toBe("This has already been answered.");
    expect(answerLimitProblem(60)).toBe("At most 60 answers can be given in an hour. Please try again later.");
    expect(server).toContain("await notify(transactionId, asked.authorId, {");
    const route = read("app/api/cleaning/requests/route.ts");
    expect(route.slice(route.indexOf("export async function GET"), route.indexOf("export async function POST"))).toContain("requireCaller(request, [\"admin\"])");
    expect(read("app/api/cleaning/requests/[id]/route.ts")).toContain("requireCaller(request, [\"admin\"])");
    expect(read("app/admin/cleaning/screen.tsx")).toContain("<OfficeCleaningRequests />");
  });
  it("FR-CLN-10: the log never holds the text or the answer, nothing is deleted, and every text is in both languages", () => {
    expect(sentDetail("complaint")).toBe("Complaint about the cleaning of an area sent.");
    expect(answeredDetail("supplies", "refused")).toBe("Request for supplies answered: refused.");
    for (const type of ["cleaning-request-sent", "cleaning-request-answered"] as const) expect(SECURITY_EVENT_TYPES).toContain(type);
    expect(server).not.toMatch(/deleteRow/);
    const keys = Object.keys(en).filter((key) => key.startsWith("cleaningReq.")) as MessageKey[];
    expect(keys.length).toBeGreaterThan(45);
    for (const key of keys) {
      expect(lt[key], key).toBeTruthy();
      expect(placeholdersOf(lt[key]), key).toEqual(placeholdersOf(en[key]));
    }
  });
});
