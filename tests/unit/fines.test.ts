/**
 * Fines and appeals (Group G of the order of 2026-12-07, item 35;
 * docs/fines.md). The rules of lib/fines.ts, and checks of the server code,
 * the routes and the pages.
 */
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import type { Actor } from "../../lib/access";
import {
  APPEAL_DAYS, FINE_CHANGES_PER_HOUR, FINE_MAX_CENTS, afterDecision, appealProblem, appealUntil, appealWaits, appealedDetail, canAppeal, canGiveFines, decidedAppealDetail, decisionProblem,
  fineActionSchema, fineInputSchema, fineLimitProblem, givenDetail, markProblem, markedDetail, mayUseFineAction, stateOf,
} from "../../lib/fines";
import { en, placeholdersOf, type MessageKey } from "../../lib/messages/en";
import { lt } from "../../lib/messages/lt";
import { ROLES } from "../../lib/roles";
import { SECURITY_EVENT_TYPES } from "../../lib/security-events";

const read = (path: string) => readFileSync(path, "utf8").replace(/\r\n/g, "\n");
const actor = (role: Actor["role"]): Actor => ({ id: "u1", name: "Somebody", role });
const server = read("lib/server/fines.ts");
const NOW = new Date("2026-12-10T10:00:00.000Z");
const input = { studentId: "s1", amountCents: 2000, rule: "Rules, version 2, quiet hours", reason: "Loud music after midnight, twice this week." };
const fine = (extra: Partial<{ amountCents: number; createdAt: string; paidAt: string | null; cancelledAt: string | null; appealedAt: string | null; appealDecision: "kept" | "lowered" | "cancelled" | null }> = {}) => ({
  amountCents: 2000, createdAt: "2026-12-05T10:00:00.000Z", paidAt: null, cancelledAt: null, appealedAt: null, appealDecision: null, ...extra,
});

describe("fines: an administrator gives a fine", () => {
  it("FR-C-01: only an administrator gives a fine; the form gives the student, the amount, the rule, the reason and an incident, nothing else", () => {
    for (const role of ROLES) expect(canGiveFines(actor(role)), role).toBe(role === "admin");
    expect(fineInputSchema.safeParse(input).success).toBe(true);
    expect(fineInputSchema.safeParse({ ...input, incidentId: "i1" }).success).toBe(true);
    for (const bad of [{ amountCents: 0 }, { amountCents: FINE_MAX_CENTS + 1 }, { amountCents: 20.5 }, { amountCents: "20" }, { rule: "x" }, { reason: "Too short" }, { studentId: "" }, { createdById: "a2" }, { paidAt: "now" }]) {
      expect(fineInputSchema.safeParse({ ...input, ...bad }).success, JSON.stringify(bad)).toBe(false);
    }
    const list = read("app/api/fines/route.ts");
    expect(list.match(/requireCaller\(request, \["admin"\]\)/g)).toHaveLength(2);
  });
  it("FR-C-01: the student must be a student the server knows, an incident must name them, and the student is told; at most 30 changes an hour", () => {
    expect(server).toContain("if (!profile || profile.role !== \"student\") throw new HttpError(400, \"Choose a student.\");");
    expect(server).toContain("if (!incident || !named.includes(input.studentId)) throw new HttpError(400, \"That incident does not name this student.\");");
    expect(server).toContain("await notify(transactionId, input.studentId, { type: \"fine-given\"");
    expect(fineLimitProblem(FINE_CHANGES_PER_HOUR - 1)).toBeNull();
    expect(fineLimitProblem(FINE_CHANGES_PER_HOUR)).toBe("At most 30 fines, marks and decisions can be made in an hour. Please try again later.");
    // A fine is for breaking a rule, never for damage (the owner's list of things not to build).
    expect(en["fines.office.lead"]).toContain("never for damage");
  });
  it("FR-C-01: the log says the amount, never the rule, the reason or an appeal", () => {
    expect(givenDetail(2050)).toBe("Fine of 20.50 EUR given.");
    expect(appealedDetail).toBe("Appeal against a fine sent.");
    expect(decidedAppealDetail("lowered")).toBe("Appeal against a fine decided: fine lowered, with a reason.");
    for (const type of ["fine-given", "fine-changed", "fine-appealed", "fine-appeal-decided"] as const) expect(SECURITY_EVENT_TYPES).toContain(type);
  });
});

describe("fines: the student and the marks", () => {
  it("FR-C-02: a student reads only their own fines, with no account ID and not which administrator did what", () => {
    for (const role of ROLES) expect(canAppeal(actor(role)), role).toBe(role === "student");
    expect(server).toContain("const fines = rows.map(toStored).filter((f) => f.studentId === actor.id).map((f) => forStudent(f));");
    const shown = server.slice(server.indexOf("const forStudent"), server.indexOf("/** Refuse a change"));
    for (const field of ["studentId:", "createdById", "paidById", "appealDecidedById", "dormitoryId:"]) expect(shown, field).not.toContain(field);
    expect(read("app/api/fines/mine/route.ts")).toContain("requireCaller(request, [\"student\"])");
    expect(read("app/student/payments/screen.tsx")).toContain("<MyFines />");
    expect(read("app/admin/payments/screen.tsx")).toContain("<OfficeFines />");
  });
  it("FR-C-02: only an administrator marks a fine paid, takes the mark back or cancels it with a reason; nothing is deleted", () => {
    expect(stateOf(fine())).toBe("open");
    expect(stateOf(fine({ paidAt: "x" }))).toBe("paid");
    expect(stateOf(fine({ paidAt: "x", cancelledAt: "y" }))).toBe("cancelled");
    expect(markProblem(fine(), "paid")).toBeNull();
    expect(markProblem(fine({ paidAt: "x" }), "paid")).toBe("This fine is already marked as paid.");
    expect(markProblem(fine({ appealedAt: "x" }), "paid")).toBe("An appeal waits for a decision. Decide it first.");
    expect(markProblem(fine({ paidAt: "x" }), "unpaid")).toBeNull();
    expect(markProblem(fine(), "unpaid")).toBe("This fine is not marked as paid.");
    expect(markProblem(fine({ cancelledAt: "x" }), "cancel")).toBe("This fine is cancelled.");
    expect(markedDetail("cancel")).toBe("Fine cancelled, with a reason.");
    expect(fineActionSchema.safeParse({ action: "cancel" }).success).toBe(false);
    expect(server).not.toMatch(/deleteRow/);
    for (const action of ["keep", "lower", "cancel-appeal", "paid", "unpaid", "cancel"] as const) {
      expect(mayUseFineAction(actor("admin"), action), action).toBe(true);
      expect(mayUseFineAction(actor("student"), action), action).toBe(false);
    }
  });
});

describe("fines: the appeal", () => {
  it("FR-C-03: a student appeals once, within 14 days, against an open fine, with a reason; a fine of somebody else is \"not found\"", () => {
    expect(appealUntil(fine())).toBe("2026-12-19T10:00:00.000Z");
    expect(appealProblem(fine(), NOW)).toBeNull();
    expect(appealProblem(fine({ createdAt: "2026-11-20T10:00:00.000Z" }), NOW)).toBe(`An appeal must be sent within ${APPEAL_DAYS} days of the fine.`);
    expect(appealProblem(fine({ appealedAt: "2026-12-06T10:00:00.000Z" }), NOW)).toBe("You have already appealed against this fine.");
    expect(appealProblem(fine({ paidAt: "x" }), NOW)).toBe("Only an open fine can be appealed against.");
    expect(fineActionSchema.safeParse({ action: "appeal", text: "Too short" }).success).toBe(false);
    expect(fineActionSchema.safeParse({ action: "appeal", text: "The music was from the room next door." }).success).toBe(true);
    expect(mayUseFineAction(actor("student"), "appeal")).toBe(true);
    expect(mayUseFineAction(actor("admin"), "appeal")).toBe(false);
    expect(server).toContain("if (fine.studentId !== actor.id) throw new HttpError(404, NOT_FOUND);");
    expect(read("app/api/fines/[id]/route.ts")).toContain("requireCaller(request, [\"student\", \"admin\"])");
  });
  it("FR-C-04: an administrator decides a waiting appeal once: keep, lower to a smaller amount or cancel, always with a reason", () => {
    const waiting = fine({ appealedAt: "2026-12-06T10:00:00.000Z" });
    expect(appealWaits(waiting)).toBe(true);
    expect(decisionProblem(waiting, "keep")).toBeNull();
    expect(decisionProblem(waiting, "lower", 1500)).toBeNull();
    expect(decisionProblem(waiting, "lower", 2000)).toBe("The new amount must be lower than the fine.");
    expect(decisionProblem(fine(), "keep")).toBe("No appeal waits for a decision on this fine.");
    expect(decisionProblem({ ...waiting, appealDecision: "kept" }, "cancel-appeal")).toBe("No appeal waits for a decision on this fine.");
    expect(afterDecision("cancel-appeal")).toBe("cancelled");
    for (const action of ["keep", "cancel-appeal"]) expect(fineActionSchema.safeParse({ action }).success, action).toBe(false);
    expect(fineActionSchema.safeParse({ action: "lower", amountCents: 1500 }).success).toBe(false);
    // Lowering keeps the amount before; cancelling through the appeal also cancels the fine.
    expect(server).toContain("if (act.action === \"lower\") Object.assign(data, { amountBeforeCents: fine.amountCents, amountCents: act.amountCents });");
    expect(server).toContain("if (act.action === \"cancel-appeal\") Object.assign(data, { cancelledAt: at, cancelledById: actor.id, cancelReason: act.reason.slice(0, 200) });");
  });
  it("FR-C-04: every change of a fine waits for a question on the page, and every text is in both languages", () => {
    const page = read("components/Fines.tsx");
    expect(page.match(/<ConfirmAsk/g)?.length).toBeGreaterThanOrEqual(3);
    const keys = Object.keys(en).filter((key) => key.startsWith("fines.")) as MessageKey[];
    expect(keys.length).toBeGreaterThan(70);
    for (const key of keys) {
      expect(lt[key], key).toBeTruthy();
      expect(placeholdersOf(lt[key]), key).toEqual(placeholdersOf(en[key]));
    }
  });
});
