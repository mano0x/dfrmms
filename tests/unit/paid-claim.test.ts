import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import type { Actor } from "../../lib/access";
import { en, placeholdersOf, type MessageKey } from "../../lib/messages/en";
import { lt } from "../../lib/messages/lt";
import {
  CLAIMS_PER_DAY, canClaimPayment, canManagePayments, chargeState, claimDetail, claimInputSchema, claimLimitProblem, claimProblem, claimRefused, claimWaits, markInputSchema, markProblem,
  notReceivedDetail, totalsOf, waitingFirst, type ChargeFacts,
} from "../../lib/payments";
import { ROLES } from "../../lib/roles";
import { SECURITY_EVENT_LABEL, SECURITY_EVENT_TYPES } from "../../lib/security-events";

/**
 * Group C of the owner's order of 2026-12-07, item 10: "I have paid"
 * (docs/payments.md). Requirements FR-PAY-10 and FR-PAY-11.
 */
const read = (path: string) => readFileSync(path, "utf8").replace(/\r\n/g, "\n");
const between = (text: string, from: string, to: string) => text.slice(text.indexOf(from), text.indexOf(to, text.indexOf(from)));
const actor = (role: Actor["role"]): Actor => ({ id: "u1", name: "Somebody", role });
const charge = (over: Partial<ChargeFacts> = {}): ChargeFacts => ({ month: "2026-12", amountCents: 14000, dueDate: "2026-12-10", paidAt: null, cancelledAt: null, claimedAt: null, claimRefusedAt: null, ...over });
const CLAIMED = "2026-12-08T09:00:00.000Z";
const LATER = "2026-12-09T09:00:00.000Z";
const server = read("lib/server/payments.ts");

describe("\"I have paid\": the student's press", () => {
  it("FR-PAY-10: only a student says \"I have paid\"", () => {
    for (const role of ROLES) expect(canClaimPayment(actor(role)), role).toBe(role === "student");
    const route = read("app/api/payments/mine/claim/route.ts");
    expect(route).toContain("await requireCaller(request, [\"student\"])");
    expect(route).not.toMatch(/export async function (GET|PATCH|PUT|DELETE)\(/);
  });
  it("FR-PAY-10: the press sends the month and nothing else", () => {
    expect(claimInputSchema.safeParse({ month: "2026-12" }).success).toBe(true);
    for (const month of ["", "2026-13", "12-2026", "2026-12-01", null, 202612]) expect(claimInputSchema.safeParse({ month }).success, String(month)).toBe(false);
    // Whatever else a request carries is dropped: no ID of a charge, no student, no amount and no "paid".
    expect(claimInputSchema.parse({ month: "2026-12", id: "rc-other", residentId: "s2", amountCents: 1, paidAt: CLAIMED })).toEqual({ month: "2026-12" });
    expect(read("lib/payments-client.ts")).toContain("export const claimPaid = (month: Month) => api<{ claimedAt: string }>(\"/api/payments/mine/claim\", { method: \"POST\", body: { month } });");
  });
  it("FR-PAY-10: the charge is the caller's own: its row is named by the caller and the month", () => {
    const fn = server.slice(server.indexOf("export async function claimPayment("));
    expect(fn).toContain("if (!canClaimPayment(actor)) throw new HttpError(403,");
    expect(fn).toContain("rowId: chargeRowId(actor.id, month) }).catch(() => null);");
    // A charge of somebody else, a cancelled one and one that is not there all answer "not found".
    expect(fn).toContain("if (!charge || charge.residentId !== actor.id || charge.cancelledAt) throw new HttpError(404, CHARGE_NOT_FOUND);");
    expect(fn).not.toMatch(/parsed\.data\.(id|residentId|amount|paid)/);
  });
  it("FR-PAY-10: after the press the charge waits for confirmation, and is still not paid", () => {
    expect(claimWaits(charge())).toBe(false);
    const waiting = charge({ claimedAt: CLAIMED });
    expect(claimWaits(waiting)).toBe(true);
    // Underneath it is what it was: due, then overdue. No money is counted as received.
    expect(chargeState(waiting, "2026-12-09")).toBe("due");
    expect(chargeState(waiting, "2026-12-11")).toBe("overdue");
    expect(totalsOf([waiting], "2026-12-09")).toMatchObject({ receivedCents: 0, openCents: 14000, paid: 0 });
    // The press writes when it happened, and nothing about "paid".
    const fn = server.slice(server.indexOf("export async function claimPayment("));
    expect(fn).toContain("data: { claimedAt } });");
    expect(fn).not.toMatch(/paidAt|paidById/);
  });
  it("FR-PAY-10: a paid or cancelled charge, and one that already waits, cannot be pressed", () => {
    expect(claimProblem(charge())).toBeNull();
    expect(claimProblem(charge({ paidAt: LATER }))).toBe("This charge is already marked as paid.");
    expect(claimProblem(charge({ cancelledAt: LATER }))).toBe("This charge was cancelled. There is nothing to pay.");
    expect(claimProblem(charge({ claimedAt: CLAIMED }))).toBe("You already said that this charge is paid. The office has not answered yet.");
    // After the office answered "money not received", the student can press again.
    expect(claimProblem(charge({ claimedAt: CLAIMED, claimRefusedAt: LATER }))).toBeNull();
  });
  it("FR-PAY-10: at most five presses of one student in 24 hours, counted on the server under a lock", () => {
    expect(CLAIMS_PER_DAY).toBe(5);
    expect(claimLimitProblem(4)).toBeNull();
    expect(claimLimitProblem(5)).toBe("\"I have paid\" can be pressed at most 5 times in 24 hours. Please try again later.");
    const fn = server.slice(server.indexOf("export async function claimPayment("));
    expect(fn).toContain("return oneAtATime(\"rent-claim\", actor.id, async () => {");
    expect(fn).toContain("type: \"rate-limited\", outcome: \"refused\"");
    expect(fn.indexOf("claimLimitProblem(")).toBeLessThan(fn.indexOf("updateRow("));
  });
  it("FR-PAY-10: the press, its log entry and the notice to the office are saved together; the notice does not name the student", () => {
    const fn = server.slice(server.indexOf("export async function claimPayment("));
    const transaction = fn.slice(fn.indexOf("await inTransaction("));
    expect(transaction).toContain("await adminServices().tablesDB.updateRow({ ...chargeTable, rowId: charge.id, transactionId, data: { claimedAt } });");
    expect(transaction).toContain("type: \"rent-payment-claimed\", outcome: \"ok\", actorId: actor.id");
    expect(transaction).toContain("body: `${charge.roomLabel}: rent for ${charge.month}.`, link: ADMIN_PAGE }");
    expect(claimDetail("2026-12", 14000)).toBe("Rent charge for 2026-12 (14000 cents): the student said it is paid. It waits for confirmation.");
    expect(SECURITY_EVENT_TYPES).toContain("rent-payment-claimed");
    expect(SECURITY_EVENT_LABEL["rent-payment-claimed"]).toBe("Student said that a rent charge is paid");
  });
  it("FR-PAY-10: the student sees the button on a charge that is due, and it asks first", () => {
    const mine = read("app/student/payments/screen.tsx");
    expect(mine).toContain("{charge.state !== \"paid\" && !charge.waiting && <PaidClaim month={charge.month} monthName={monthLabel(charge.month, dates)} amount={money(charge.amountCents)} onDone={reload} />}");
    expect(mine).toContain("if (charge.waiting) return t(\"claim.state.waiting\");");
    const part = read("components/PaidClaim.tsx");
    expect(part).toContain("<div role=\"alertdialog\" aria-labelledby={`claim-${month}`}");
    expect(part.indexOf("role=\"alertdialog\"")).toBeLessThan(part.indexOf("onClick={send}"));
    expect(part.match(/claimPaid\(month\)/g)).toHaveLength(1);
    expect(en["claim.button"]).toBe("I have paid");
    expect(en["claim.state.waiting"]).toBe("Waiting for confirmation");
  });
  it("FR-PAY-10: what the student gets about a charge still carries no ID and nobody's name", () => {
    const own = server.slice(server.indexOf("export async function myRent("), server.indexOf("export async function claimPayment("));
    expect(own).toContain("waiting: claimWaits(charge), claimedAt: claimWaits(charge) ? charge.claimedAt : null,");
    expect(own).toContain("refusedAt: claimRefused(charge) ? charge.claimRefusedAt : null, refusedReason: claimRefused(charge) ? charge.claimRefusedReason : null,");
    expect(own).not.toMatch(/claimRefusedById|paidById|residentId: charge/);
  });
});

describe("\"I have paid\": only the administrator marks the charge as paid", () => {
  it("FR-PAY-11: marking as paid stays the administrator's alone", () => {
    for (const role of ROLES) expect(canManagePayments(actor(role)), role).toBe(role === "admin");
    const mark = between(server, "export async function markCharge(", "/** The student's own charges");
    expect(mark.indexOf("requireAdmin(actor);")).toBeLessThan(mark.indexOf("await "));
    // The only place "paid" is written is the administrator's mark.
    expect(server.match(/paidAt: now, paidById: actor\.id/g)).toHaveLength(1);
    expect(read("app/api/payments/[id]/route.ts")).toContain("await requireCaller(request, [\"admin\"])");
  });
  it("FR-PAY-11: \"money not received\" needs a reason and a press of the student that waits", () => {
    expect(markInputSchema.parse({ action: "not-received", reason: "  No transfer with this name arrived.  " })).toEqual({ action: "not-received", reason: "No transfer with this name arrived." });
    expect(markInputSchema.safeParse({ action: "not-received" }).success).toBe(false);
    expect(markInputSchema.safeParse({ action: "not-received", reason: "no" }).success).toBe(false);
    expect(markInputSchema.safeParse({ action: "not-received", reason: "x".repeat(201) }).success).toBe(false);
    const none = "No \"I have paid\" of the student waits for an answer on this charge.";
    expect(markProblem(charge({ claimedAt: CLAIMED }), "not-received")).toBeNull();
    expect(markProblem(charge(), "not-received")).toBe(none);
    expect(markProblem(charge({ claimedAt: CLAIMED, claimRefusedAt: LATER }), "not-received")).toBe(none);
    expect(markProblem(charge({ claimedAt: CLAIMED, paidAt: LATER }), "not-received")).toBe(none);
    expect(markProblem(charge({ claimedAt: CLAIMED, cancelledAt: LATER }), "not-received")).toBe("This charge is cancelled. Restore it first.");
  });
  it("FR-PAY-11: the answer ends the waiting; a later press of the student starts it again", () => {
    const refused = charge({ claimedAt: CLAIMED, claimRefusedAt: LATER });
    expect(claimWaits(refused)).toBe(false);
    expect(claimRefused(refused)).toBe(true);
    const again = charge({ claimedAt: "2026-12-10T09:00:00.000Z", claimRefusedAt: LATER });
    expect(claimWaits(again)).toBe(true);
    expect(claimRefused(again)).toBe(false);
    // A paid charge neither waits nor shows a refusal.
    const paid = charge({ claimedAt: CLAIMED, claimRefusedAt: LATER, paidAt: "2026-12-11T09:00:00.000Z" });
    expect([claimWaits(paid), claimRefused(paid)]).toEqual([false, false]);
    expect(claimRefused(charge())).toBe(false);
  });
  it("FR-PAY-11: the answer, its log entry and the notice to the student are saved together; the reason is not in the notice or the log", () => {
    const mark = between(server, "export async function markCharge(", "/** The student's own charges");
    const branch = between(mark, "if (input.action === \"not-received\") {", "// A student who said");
    expect(branch).toContain("const refusal = { claimRefusedAt: now, claimRefusedById: actor.id, claimRefusedReason: input.reason };");
    expect(branch).toContain("await adminServices().tablesDB.updateRow({ ...chargeTable, rowId: charge.id, transactionId, data: refusal });");
    expect(branch).toContain("detail: notReceivedDetail(charge.month, charge.amountCents),");
    expect(branch).toContain("body: `Rent for ${charge.month}. Open Payments to read why.`, link: STUDENT_PAGE }");
    expect(branch).not.toMatch(/paidAt: now|body: [^,]*input\.reason/);
    expect(notReceivedDetail("2026-12", 14000)).toBe("Rent charge for 2026-12 (14000 cents): the office answered that the money was not received.");
    // It counts towards the administrator's hourly limit of marks, like every mark.
    expect(mark.indexOf("const over = markLimitProblem(total);")).toBeLessThan(mark.indexOf("if (input.action === \"not-received\") {"));
  });
  it("FR-PAY-11: a student who pressed \"I have paid\" is told when the office confirms it", () => {
    const mark = between(server, "export async function markCharge(", "/** The student's own charges");
    expect(mark).toContain("const answersClaim = input.action === \"paid\" && claimWaits(charge);");
    expect(mark).toContain("if (answersClaim) await notify(transactionId, charge.residentId, { type: \"rent-claim-confirmed\", title: \"Your payment was confirmed\"");
  });
  it("FR-PAY-11: the charges that wait come first in the administrator's list, the longest wait on top", () => {
    const line = (id: string, studentName: string, claimedAt: string | null) => ({ id, studentName, waiting: !!claimedAt, claimedAt });
    const list = [line("c1", "Zita", null), line("c2", "Mantas", LATER), line("c3", "Agne", null), line("c4", "Rokas", CLAIMED)];
    expect(waitingFirst(list).map((l) => l.id)).toEqual(["c4", "c2", "c3", "c1"]);
    expect(server).toContain("waiting: charges.filter(claimWaits).length,");
    expect(server).toContain("charges: waitingFirst(charges");
  });
  it("FR-PAY-11: the administrator's page marks such a charge and offers \"Money not received\", which asks first with a reason", () => {
    const board = read("app/admin/payments/screen.tsx");
    expect(board).toContain("{t(\"claim.state.waiting\")}</span>");
    expect(board).toContain("{charge.waiting && <button type=\"button\" className={btn.secondary} disabled={busy} onClick={() => ask({ what: \"not-received\", id: charge.id })}>{t(\"claim.admin.notReceived\")}</button>}");
    expect(board).toContain("<label htmlFor={`not-received-reason-${charge.id}`}");
    expect(board).toContain("disabled={busy || !reasonGiven} onClick={() => notReceived(charge)}");
    expect(board.match(/markNotReceived\(/g)).toHaveLength(1);
    expect(read("lib/payments-client.ts")).toContain("body: { action: \"not-received\", reason } });");
  });
  it("FR-UX-04: every text of \"I have paid\" exists in English and Lithuanian, with the same placeholders, and is used", () => {
    const keys = (Object.keys(en) as MessageKey[]).filter((key) => key.startsWith("claim."));
    expect(keys).toHaveLength(18);
    const used = read("components/PaidClaim.tsx") + read("app/student/payments/screen.tsx") + read("app/admin/payments/screen.tsx");
    for (const key of keys) {
      expect(lt[key], key).toBeTruthy();
      expect(lt[key], key).not.toBe(en[key]);
      expect(placeholdersOf(lt[key]), key).toEqual(placeholdersOf(en[key]));
      expect(used, key).toContain(`"${key}"`);
    }
    // No text of the feature is written inside the component.
    expect(read("components/PaidClaim.tsx")).not.toMatch(/>\s*(I have paid|Cancel|Yes)\s*</);
  });
});
