import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import type { Actor } from "../../lib/access";
import { allocationState } from "../../lib/accommodation";
import { en, placeholdersOf, type MessageKey } from "../../lib/messages/en";
import { lt } from "../../lib/messages/lt";
import {
  MOVE_OUT_DECISIONS_PER_HOUR, MOVE_OUT_MAX_DAYS_AHEAD, MOVE_OUT_REASON_MAX, MOVE_OUT_REQUESTS_PER_DAY, MOVE_OUT_STATUSES, askLimitProblem, askProblem, askedDetail, canAskToMoveOut,
  canConfirmOn, canDecideMoveOut, decidedDetail, decisionLimitProblem, decisionProblem, lastDayAfter, moveOutDateProblem, moveOutDayLabel, moveOutDecisionSchema, moveOutInputSchema,
  sortForOffice, suspensionReason,
} from "../../lib/move-out";
import { ROLES } from "../../lib/roles";
import { SECURITY_EVENT_LABEL, SECURITY_EVENT_TYPES } from "../../lib/security-events";

const read = (path: string) => readFileSync(path, "utf8").replace(/\r\n/g, "\n");
const actor = (role: Actor["role"]): Actor => ({ id: "u1", name: "Somebody", role });
const ON = "2026-12-10";
const stay = { startDate: "2026-09-01", endDate: null as string | null };

describe("moving out: the student's request", () => {
  it("FR-STU-18: only a student asks to move out", () => {
    for (const role of ROLES) expect(canAskToMoveOut(actor(role)), role).toBe(role === "student");
  });
  it("FR-STU-18: the form gives the day and nothing else", () => {
    expect(moveOutInputSchema.safeParse({ date: "2026-12-20" }).success).toBe(true);
    for (const date of ["", "20.12.2026", "2026-13-01", "2026-02-30", null, 20261220]) {
      expect(moveOutInputSchema.safeParse({ date }).success, String(date)).toBe(false);
    }
    // Whatever else a request carries is dropped: who asks and which stay it is are the server's to know.
    expect(moveOutInputSchema.parse({ date: "2026-12-20", studentId: "s2", allocationId: "a9", status: "confirmed" })).toEqual({ date: "2026-12-20" });
  });
  it("FR-STU-18: the day is today or later, inside the stay, and at most a year ahead", () => {
    expect(moveOutDateProblem("2026-12-10", stay, ON)).toBeNull();
    expect(moveOutDateProblem("2026-12-31", stay, ON)).toBeNull();
    expect(moveOutDateProblem("2026-12-09", stay, ON)).toBe("The day of moving out cannot be in the past.");
    expect(moveOutDateProblem("2026-12-15", { startDate: "2026-12-20", endDate: null }, ON)).toBe("The day of moving out cannot be before the first day of your stay.");
    expect(moveOutDateProblem("2027-02-01", { ...stay, endDate: "2027-01-31" }, ON)).toBe("Your stay already ends on 2027-01-31. Choose that day or an earlier one.");
    expect(moveOutDateProblem("2027-01-31", { ...stay, endDate: "2027-01-31" }, ON)).toBeNull();
    expect(MOVE_OUT_MAX_DAYS_AHEAD).toBe(365);
    expect(moveOutDateProblem("2027-12-10", stay, ON)).toBeNull();
    expect(moveOutDateProblem("2027-12-11", stay, ON)).toBe("The day of moving out can be at most 365 days ahead.");
  });
  it("FR-STU-18: a student needs a room, and only one request waits at a time", () => {
    expect(askProblem({ hasStay: true, waiting: false })).toBeNull();
    expect(askProblem({ hasStay: false, waiting: false })).toBe("You have no room at the moment, so there is nothing to move out of.");
    expect(askProblem({ hasStay: true, waiting: true })).toBe("You already have a request that waits for an answer.");
  });
  it("FR-STU-18: at most three requests in 24 hours, counted on the server under a lock", () => {
    expect(MOVE_OUT_REQUESTS_PER_DAY).toBe(3);
    expect(askLimitProblem(2)).toBeNull();
    expect(askLimitProblem(3)).toBe("At most 3 requests to move out can be sent in 24 hours. Please try again later.");
    const server = read("lib/server/move-out.ts");
    const fn = server.slice(server.indexOf("export async function askToMoveOut("), server.indexOf("export async function myMoveOut("));
    expect(fn).toContain("return oneAtATime(\"move-out\", actor.id, async () => {");
    expect(fn).toContain("type: \"rate-limited\", outcome: \"refused\"");
    expect(fn.indexOf("askLimitProblem(")).toBeLessThan(fn.indexOf("createRow("));
  });
  it("FR-STU-18: the stay of the request comes from the server's records, never from the form", () => {
    const server = read("lib/server/move-out.ts");
    const fn = server.slice(server.indexOf("export async function askToMoveOut("), server.indexOf("export async function myMoveOut("));
    expect(fn).toContain("currentStayOf(actor.id)");
    expect(fn).toContain("data: { studentId: actor.id, allocationId: stay.allocationId, dormitoryId: stay.dormitoryId, place: stay.place, moveOutDate: date, status: \"waiting\", createdAt: at },");
    // The request, its entry in the event log and the notice to the office are saved together.
    expect(fn).toContain("await inTransaction(async (transactionId) => {");
    expect(fn).toContain("type: \"move-out-requested\"");
    expect(fn).toContain("permissions: []");
    // The notice names the place and the day, never the student.
    expect(fn).toContain("body: `${stay.place}: on ${date}.`");
  });
  it("FR-STU-18: the student gets only their own request, without the ID of any account", () => {
    const server = read("lib/server/move-out.ts");
    expect(server).toContain("const forStudent = (r: Stored): MyMoveOut => ({\n  id: r.id, moveOutDate: r.moveOutDate, place: r.place, status: r.status, createdAt: r.createdAt, decidedAt: r.decidedAt, reason: r.reason,\n});");
    expect(server).toContain("rows.map(toStored).filter((r) => r.studentId === actor.id).map(forStudent)[0] ?? null");
    // The office's list carries names, never the ID of an account.
    const board = server.slice(server.indexOf("export async function moveOutBoard("), server.indexOf("export async function decideMoveOut("));
    expect(board).toContain("...forStudent(r), studentName: names.get(r.studentId) ?? null");
    expect(board).not.toMatch(/studentId: r\.studentId|decidedById: r\.decidedById/);
  });
  it("FR-STU-18: the button is on My profile, and sending first asks", () => {
    expect(read("app/student/profile/screen.tsx")).toContain("<MoveOutCard />");
    const parts = read("components/MoveOut.tsx");
    const card = parts.slice(parts.indexOf("export function MoveOutCard("), parts.indexOf("export function MoveOutBoard("));
    expect(card).toContain("if (!state.hasStay && !waits) return null;");
    expect(card).toContain("<div role=\"alertdialog\" aria-labelledby=\"move-out-confirm\"");
    expect(card.indexOf("role=\"alertdialog\"")).toBeLessThan(card.indexOf("onClick={send}"));
    expect(card.match(/askToMoveOut\(date\)/g)).toHaveLength(1);
    expect(card).toContain("<label htmlFor=\"move-out-date\"");
    expect(en["moveout.button"]).toBe("I am moving out");
  });
});

describe("moving out: the office confirms or refuses", () => {
  it("FR-STU-19: only an administrator decides a request", () => {
    for (const role of ROLES) expect(canDecideMoveOut(actor(role)), role).toBe(role === "admin");
    for (const path of ["app/api/move-out/route.ts", "app/api/move-out/[id]/route.ts"]) {
      expect(read(path), path).toContain("requireCaller(request, [\"admin\"])");
    }
    expect(read("app/api/move-out/mine/route.ts")).toContain("requireCaller(request, [\"student\"])");
  });
  it("FR-STU-19: a refusal needs a reason of 3 to 200 characters; a confirmation takes nothing else", () => {
    expect(moveOutDecisionSchema.safeParse({ action: "confirm" }).success).toBe(true);
    expect(moveOutDecisionSchema.parse({ action: "refuse", reason: "  The contract runs until June.  " })).toEqual({ action: "refuse", reason: "The contract runs until June." });
    expect(moveOutDecisionSchema.safeParse({ action: "refuse" }).success).toBe(false);
    expect(moveOutDecisionSchema.safeParse({ action: "refuse", reason: "no" }).success).toBe(false);
    expect(moveOutDecisionSchema.safeParse({ action: "refuse", reason: "x".repeat(MOVE_OUT_REASON_MAX + 1) }).success).toBe(false);
    expect(moveOutDecisionSchema.safeParse({ action: "delete" }).success).toBe(false);
    expect(moveOutDecisionSchema.safeParse({}).success).toBe(false);
  });
  it("FR-STU-19: a request is decided once, and confirmed only from the day of moving out on", () => {
    const waiting = { status: "waiting", moveOutDate: "2026-12-12" };
    expect(decisionProblem(waiting, "confirm", "2026-12-11")).toBe("This can be confirmed from 2026-12-12 on. Confirming ends the stay and suspends the account at once.");
    expect(decisionProblem(waiting, "confirm", "2026-12-12")).toBeNull();
    expect(decisionProblem(waiting, "confirm", "2026-12-20")).toBeNull();
    // A refusal is possible on any day.
    expect(decisionProblem(waiting, "refuse", "2026-12-01")).toBeNull();
    for (const status of ["confirmed", "refused"]) {
      expect(decisionProblem({ ...waiting, status }, "confirm", "2026-12-20")).toBe("This request already has an answer.");
      expect(decisionProblem({ ...waiting, status }, "refuse", "2026-12-20")).toBe("This request already has an answer.");
    }
    expect(canConfirmOn(waiting, "2026-12-11")).toBe(false);
    expect(canConfirmOn(waiting, "2026-12-12")).toBe(true);
    expect([...MOVE_OUT_STATUSES]).toEqual(["waiting", "confirmed", "refused"]);
  });
  it("FR-STU-19: on confirmation the stay ends on the day of moving out and the bed is free at once", () => {
    expect(lastDayAfter("2026-12-12", null)).toBe("2026-12-12");
    expect(lastDayAfter("2026-12-12", "2027-06-30")).toBe("2026-12-12");
    // A stay is never made longer by a confirmation.
    expect(lastDayAfter("2026-12-12", "2026-12-05")).toBe("2026-12-05");
    // Status "ended" is over on the same day, also when the last day is today.
    expect(allocationState({ status: "ended", startDate: "2026-09-01", endDate: "2026-12-12" }, "2026-12-12")).toBe("past");
    expect(allocationState({ status: "active", startDate: "2026-09-01", endDate: "2026-12-12" }, "2026-12-12")).toBe("current");
    const server = read("lib/server/move-out.ts");
    expect(server).toContain("data: { endDate: lastDay, status: \"ended\", endedById: actor.id, updatedAt: at } });");
    // The stay that ends is the one the student lives under today, read from the server's records: also when the office
    // moved the student to another room after the request. It never ends before its own first day.
    expect(server).toContain("const stay = await currentStayOf(stored.studentId);");
    expect(server).toContain("const lastDay = stay ? lastDayAfter(stored.moveOutDate, stay.endDate, stay.startDate) : null;");
    expect(server).toContain("rowId: stay.allocationId, transactionId, data: { endDate: lastDay, status: \"ended\"");
    expect(lastDayAfter("2026-12-12", null, "2026-09-01")).toBe("2026-12-12");
    expect(lastDayAfter("2026-12-12", null, "2026-12-14")).toBe("2026-12-14");
  });
  it("FR-STU-19: the stay, the request and their log entries are saved together; then the account is suspended", () => {
    const server = read("lib/server/move-out.ts");
    const fn = server.slice(server.indexOf("export async function decideMoveOut("));
    expect(fn).toContain("return oneAtATime(\"move-out-decision\", requestId, async () => {");
    const confirm = fn.slice(fn.indexOf("// The stay the student lives under today"));
    const transaction = confirm.slice(confirm.indexOf("await inTransaction("), confirm.indexOf("// The account, the same way"));
    expect(transaction).toContain("type: \"allocation-changed\"");
    expect(transaction).toContain("data: { status: \"confirmed\", decidedAt: at, decidedById: actor.id } });");
    expect(transaction).toContain("await recordEvent(event, request, transactionId);");
    // The suspension is the one of the Students page, with its own entry in the log.
    expect(confirm).toContain("if (!profile.suspendedAt) await setSuspended(actor, stored.studentId, { suspended: true, reason: suspensionReason(stored.moveOutDate) }, request);");
    expect(suspensionReason("2026-12-12")).toBe("Moved out on 2026-12-12 (request confirmed by the office).");
    // When the suspension fails the administrator is told, not left to believe it happened.
    expect(confirm).toContain("suspended = false;");
    expect(en["moveout.admin.done.notSuspended"]).toContain("could not be suspended");
  });
  it("FR-STU-19: a refusal changes only the request, and the student is told without the reason in the notice", () => {
    const server = read("lib/server/move-out.ts");
    const fn = server.slice(server.indexOf("if (decision.action === \"refuse\") {"), server.indexOf("// The stay the student lives under today"));
    expect(fn).toContain("data: { status: \"refused\", decidedAt: at, decidedById: actor.id, reason: decision.reason } });");
    expect(fn).toContain("body: \"Open My profile to read the reason.\"");
    expect(fn).not.toMatch(/allocationTable|setSuspended/);
    expect(fn).toContain("return { status: \"refused\", suspended: false };");
  });
  it("FR-STU-19: the log says what was decided, never the reason a person wrote", () => {
    expect(askedDetail("2026-12-12")).toBe("Request to move out on 2026-12-12 sent.");
    expect(decidedDetail("confirm", "2026-12-12")).toBe("Request to move out on 2026-12-12 confirmed: the stay ended and the account was suspended.");
    expect(decidedDetail("refuse", "2026-12-12")).toBe("Request to move out on 2026-12-12 refused, with a reason.");
    for (const type of ["move-out-requested", "move-out-decided"] as const) {
      expect(SECURITY_EVENT_TYPES).toContain(type);
      expect(SECURITY_EVENT_LABEL[type]).toBeTruthy();
    }
  });
  it("FR-STU-19: at most 60 decisions of one administrator in an hour", () => {
    expect(MOVE_OUT_DECISIONS_PER_HOUR).toBe(60);
    expect(decisionLimitProblem(59)).toBeNull();
    expect(decisionLimitProblem(60)).toBe("At most 60 requests to move out can be decided in an hour. Please try again later.");
  });
  it("FR-STU-19: the office's list shows what waits first, the earliest day of moving out on top", () => {
    const list = [
      { id: "old-decision", status: "refused", moveOutDate: "2026-12-01", createdAt: "2026-11-20T10:00:00.000Z", decidedAt: "2026-11-21T10:00:00.000Z" },
      { id: "later", status: "waiting", moveOutDate: "2026-12-20", createdAt: "2026-12-01T10:00:00.000Z", decidedAt: null },
      { id: "new-decision", status: "confirmed", moveOutDate: "2026-12-05", createdAt: "2026-11-25T10:00:00.000Z", decidedAt: "2026-12-05T09:00:00.000Z" },
      { id: "sooner", status: "waiting", moveOutDate: "2026-12-12", createdAt: "2026-12-03T10:00:00.000Z", decidedAt: null },
    ];
    expect(sortForOffice(list).map((r) => r.id)).toEqual(["sooner", "later", "new-decision", "old-decision"]);
  });
  it("FR-STU-19: the office's block is on the Requests page, and both buttons ask first", () => {
    expect(read("app/admin/requests/screen.tsx")).toContain("<MoveOutBoard />");
    const parts = read("components/MoveOut.tsx");
    const board = parts.slice(parts.indexOf("export function MoveOutBoard("));
    // "Confirm" cannot be pressed before the day of moving out; the server refuses it then as well.
    expect(board).toContain("disabled={busy || !r.canConfirm} onClick={() => start(r.id, \"confirm\")}");
    expect(board).toContain("onClick={() => decide(r, \"confirm\")}>{busy ? <Spinner /> : t(\"moveout.admin.confirm.yes\")}</button>");
    expect(board).toContain("onClick={() => decide(r, \"refuse\")}>{busy ? <Spinner /> : t(\"moveout.admin.refuse.yes\")}</button>");
    expect(board.match(/role="alertdialog"/g)).toHaveLength(2);
    expect(board.match(/confirmMoveOut\(|refuseMoveOut\(/g)).toHaveLength(2);
    expect(board).toContain("<label htmlFor={`move-out-reason-${r.id}`}");
  });
  it("FR-UX-04: every text of moving out exists in English and Lithuanian, with the same placeholders", () => {
    const parts = read("components/MoveOut.tsx");
    const keys = [...new Set([...[...parts.matchAll(/"(moveout\.[A-Za-z.]+)"/g)].map((m) => m[1]), ...MOVE_OUT_STATUSES.map((status) => `moveout.status.${status}`)])];
    expect(keys.length).toBeGreaterThanOrEqual(40);
    for (const key of keys) {
      expect(en[key as MessageKey], key).toBeTruthy();
      expect(lt[key as MessageKey], key).toBeTruthy();
      expect(placeholdersOf(lt[key as MessageKey]), key).toEqual(placeholdersOf(en[key as MessageKey]));
    }
    // A day is said with its year, in the reader's language.
    expect(moveOutDayLabel("2027-01-05")).toBe("5 January 2027");
    expect(moveOutDayLabel("2027-01-05", "lt-LT")).toContain("2027");
    expect(moveOutDayLabel("not a day")).toBe("");
    // No text of the feature is written inside the component.
    expect(parts).not.toMatch(/>\s*(Moving out|Confirm|Refuse|Cancel|I am moving out)\s*</);
  });
});
