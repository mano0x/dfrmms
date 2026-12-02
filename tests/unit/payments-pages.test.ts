import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { en, placeholdersOf, type MessageKey } from "../../lib/messages/en";
import { lt } from "../../lib/messages/lt";
import { PLANNED_SECTIONS, mayOpen, tabsFor } from "../../lib/roles";
import { OWNER_VISIBLE_TYPES, SECURITY_EVENT_LABEL, SECURITY_EVENT_TYPES } from "../../lib/security-events";

/**
 * Fast mode, section 8: the server part, the addresses and the two pages
 * of Payments (docs/payments.md). Requirements FR-PAY-01 to FR-PAY-06.
 * Decision D85. These tests read the files of the project; the rules
 * themselves are in tests/unit/payments.test.ts.
 */
/** A file of the project as text, with the line endings of every computer read as one. */
const read = (path: string): string => readFileSync(path, "utf8").replace(/\r\n/g, "\n");
const between = (text: string, from: string, to: string) => text.slice(text.indexOf(from), text.indexOf(to, text.indexOf(from)));
/** A file without its comments: what runs. */
const code = (text: string) => text.replace(/\/\*[\s\S]*?\*\//g, "").replace(/^\s*\/\/.*$/gm, "");
const server = read("lib/server/payments.ts");
const rules = read("lib/payments.ts");
const board = read("app/admin/payments/screen.tsx");
const mine = read("app/student/payments/screen.tsx");
const setup = read("scripts/appwrite-setup.mjs");
const routes = { month: read("app/api/payments/route.ts"), charge: read("app/api/payments/[id]/route.ts"), mine: read("app/api/payments/mine/route.ts") };

describe("the server part of Payments", () => {
  it("FR-PAY-04: the administrator's addresses let in administrators only; FR-PAY-05: the student's address lets in students only", () => {
    expect(routes.month.match(/await requireCaller\(request, \["admin"\]\)/g)).toHaveLength(2);
    expect(routes.charge).toContain("await requireCaller(request, [\"admin\"])");
    expect(routes.mine).toContain("await requireCaller(request, [\"student\"])");
    expect(routes.charge).toMatch(/export async function PATCH\(/);
    expect(routes.charge).not.toMatch(/export async function (GET|POST|PUT|DELETE)\(/);
    expect(routes.mine).not.toMatch(/export async function (POST|PATCH|PUT|DELETE)\(/);
    for (const fn of ["export async function paymentsBoard(", "export async function createCharges(", "export async function markCharge("]) {
      const body = server.slice(server.indexOf(fn), server.indexOf("\n}\n", server.indexOf(fn)));
      expect(body.indexOf("requireAdmin(actor);"), fn).toBeGreaterThan(0);
      expect(body.indexOf("requireAdmin(actor);"), fn).toBeLessThan(body.indexOf("await "));
    }
    expect(server).toContain("if (!canSeeOwnRent(actor)) throw new HttpError(403,");
  });
  it("FR-PAY-02: who is charged and how much is decided by the server from its own records; the request names only the month", () => {
    const create = between(server, "export async function createCharges(", "/** Mark one charge");
    expect(create).toContain("const parsed = monthInputSchema.safeParse(body);");
    expect(create).toContain("const offered = monthProblem(month);");
    expect(create).toContain("for (const stay of chargedStays(reference.stays, month)) {");
    expect(create).toContain("const amountCents = rentFor(room?.roomTypeId, stay.rentOverrideCents);");
    // A room type without a rent: no charge is made up.
    expect(create).toContain("if (amountCents === null) {\n        noRent++;\n        continue;\n      }");
    expect(create).toContain("dueDate: dueDayOf(month)");
    expect(create).toContain("createdAt: now, createdById: actor.id");
    expect(create).not.toMatch(/parsed\.data\.(amount|resident|due)/);
  });
  it("FR-PAY-02: a student has at most one charge for a month: the row is named by both, and a charge that is there is left as it is", () => {
    expect(server).toContain("export const chargeRowId = (residentId: string, month: Month): string => `rc-${createHash(\"sha256\").update(`${residentId}:${month}`).digest(\"hex\").slice(0, 32)}`;");
    // The same rule, worked out here: always the same for one student and one month, different otherwise, and a name the database accepts.
    const id = (residentId: string, month: string) => `rc-${createHash("sha256").update(`${residentId}:${month}`).digest("hex").slice(0, 32)}`;
    expect(id("s1", "2026-12")).toBe(id("s1", "2026-12"));
    expect(new Set([id("s1", "2026-12"), id("s1", "2026-11"), id("s2", "2026-12"), id("s12", "026-12")]).size).toBe(4);
    expect(id("a".repeat(36), "2026-12")).toMatch(/^[A-Za-z0-9._-]{35}$/);
    const create = between(server, "export async function createCharges(", "/** Mark one charge");
    expect(create).toContain("rowId: chargeRowId(stay.residentId, month), permissions: [],");
    expect(create).toContain("if ((err as { code?: number })?.code !== 409) throw err;\n        existing++;");
    expect(create).toContain("return oneAtATime(\"rent-charges\", actor.id, async () => {");
    expect(create).toContain("type: \"rent-charges-created\", outcome: \"ok\"");
  });
  it("FR-PAY-04: a mark and its log entry are written together; a charge is never deleted and its amount never changed", () => {
    const mark = between(server, "export async function markCharge(", "/** The student's own charges");
    expect(mark).toContain("return oneAtATime(\"rent-mark\", actor.id, async () => {");
    expect(mark).toContain("const problem = markProblem(charge, input.action);");
    expect(mark).toContain("if (problem) throw new HttpError(409, problem);");
    expect(mark).toContain("await inTransaction(async (transactionId) => {");
    expect(mark).toContain("await adminServices().tablesDB.updateRow({ ...chargeTable, rowId: charge.id, transactionId, data });");
    expect(mark).toContain("type: \"rent-payment-marked\", outcome: \"ok\", actorId: actor.id, actorRole: actor.role, subjectId: charge.residentId, targetType: \"rent-charge\", targetId: charge.id,");
    // What a mark changes: who marked and when, and for "not paid" the reason. Nothing else.
    expect(mark).toContain("? { paidAt: now, paidById: actor.id }");
    expect(mark).toContain(": { paidAt: null, paidById: null, unpaidAt: now, unpaidById: actor.id, unpaidReason: input.reason };");
    expect(server).not.toContain("deleteRow");
    expect(server.match(/updateRow\(/g)).toHaveLength(1);
    expect(SECURITY_EVENT_TYPES).toEqual(expect.arrayContaining(["rent-charges-created", "rent-payment-marked"]));
    expect(SECURITY_EVENT_LABEL["rent-payment-marked"]).toBe("Rent charge marked as paid or as not paid");
    expect(OWNER_VISIBLE_TYPES).not.toContain("rent-payment-marked");
  });
  it("FR-PAY-05: a student gets their own charges and nobody else's, without any ID", () => {
    const own = server.slice(server.indexOf("export async function myRent("));
    expect(own).toContain("queries: [Query.equal(\"residentId\", actor.id), Query.orderDesc(\"month\"), Query.limit(MY_MONTHS_SHOWN)]");
    expect(own).toContain(".filter((charge) => charge.residentId === actor.id)");
    const type = rules.slice(rules.indexOf("export type MyCharge"), rules.indexOf(";\n", rules.indexOf("export type MyCharge")));
    expect(type).not.toMatch(/\bid\b|Id\b|student|name/i);
    expect(routes.mine).not.toContain("searchParams");
  });
  it("FR-PAY-06: tracking only: nothing in the code takes money, and there are no deposits, deductions, refunds or bank details", () => {
    const files = { server, rules, board, mine, monthAddress: routes.month, chargeAddress: routes.charge, ownAddress: routes.mine, client: read("lib/payments-client.ts") };
    for (const [name, text] of Object.entries(files)) expect(code(text), name).not.toMatch(/deposit|deduct|refund|iban|bank|card number|stripe|paypal/i);
    const table = setup.slice(setup.indexOf("id: \"rent_charges\","), setup.indexOf("\n  },\n", setup.indexOf("id: \"rent_charges\",")));
    for (const column of ["text(\"residentId\", 36, true)", "text(\"month\", 7, true)", "whole(\"amountCents\", true)", "text(\"dueDate\", 10, true)", "text(\"roomLabel\", 80)", "text(\"roomTypeName\", 40)", "date(\"paidAt\")", "text(\"paidById\", 36)", "text(\"unpaidReason\", 200)", "date(\"createdAt\", true)", "text(\"createdById\", 36, true)"]) expect(table, column).toContain(column);
    expect(code(table)).not.toMatch(/deposit|refund|iban|bank/i);
    expect(read("lib/appwrite/config.ts")).toContain("rentCharges: \"rent_charges\",");
  });
});

describe("the two pages", () => {
  it("FR-PAY-06: Payments is a built section for the administrator, and the student has a page of their own; no section is left unbuilt", () => {
    expect(read("app/admin/payments/page.tsx")).toContain("await requirePage(\"/admin/payments\")");
    expect(read("app/admin/payments/page.tsx")).not.toContain("NotBuiltScreen");
    expect(read("app/student/payments/page.tsx")).toContain("await requirePage(\"/student/payments\")");
    expect(PLANNED_SECTIONS).toEqual([]);
    expect(tabsFor("admin").flatMap((group) => group.tabs).map((tab) => tab.href)).toContain("/admin/payments");
    expect(tabsFor("student").flatMap((group) => group.tabs).map((tab) => tab.href)).toContain("/student/payments");
    expect(mayOpen("student", "/student/payments")).toBe(true);
    expect(mayOpen("admin", "/admin/payments")).toBe(true);
    for (const role of ["technician", "warden", "cleaner"] as const) {
      expect(mayOpen(role, "/admin/payments"), role).toBe(false);
      expect(mayOpen(role, "/student/payments"), role).toBe(false);
    }
    expect(mayOpen("student", "/admin/payments")).toBe(false);
    expect(mayOpen("admin", "/student/payments")).toBe(false);
  });
  it("FR-PAY-03: the administrator's page follows the prototype: a month, the sums, \"Rent by student\" and \"Monthly rent per room type\"", () => {
    expect([en["payments.title"], en["payments.rent.title"], en["payments.prices.title"]]).toEqual(["Payments", "Rent by student", "Monthly rent per room type"]);
    expect([en["payments.card.expected"], en["payments.card.received"], en["payments.card.overdue"]]).toEqual(["Expected this month", "Received", "Overdue"]);
    expect(en["payments.lead"]).toBe("Rent for {month}, due {date}");
    expect(board.match(/<table aria-labelledby="payments-(rent|prices)"/g)).toHaveLength(2);
    expect(board.match(/<th scope="col"/g)).toHaveLength(6 + 2);
    expect(board).toContain("<label htmlFor=\"payments-month\"");
    expect(board).toContain("<select id=\"payments-month\"");
    // The amounts are said to be SAMPLE on the page itself.
    expect(en["payments.prices.sample"]).toMatch(/^SAMPLE amounts, not real prices\./);
    expect(board).toContain("{t(\"payments.prices.sample\")}");
    // Overdue stands out by a thick black border, not by a colour.
    expect(board).toContain("tile.strong ? \"border-2 border-ink\" : \"border border-line\"");
    expect(code(board)).not.toMatch(/(text|bg|border|ring)-(red|amber|orange|rose|blue|green|yellow|brown)\b|#[0-9a-f]{3,6}\b|rgb\(/i);
  });
  it("FR-PAY-04: creating the charges, marking as paid and marking as not paid each ask first; the reason has a visible label", () => {
    expect(board.match(/role="alertdialog"/g)).toHaveLength(3);
    expect(board).toContain("onClick={() => ask({ what: \"create\" })}");
    expect(board).toContain("onClick={() => ask({ what: \"paid\", id: charge.id })}");
    expect(board).toContain("onClick={() => ask({ what: \"unpaid\", id: charge.id })}");
    expect(board).toContain("<label htmlFor={`unpaid-reason-${charge.id}`}");
    expect(board).toContain("disabled={busy || reason.trim().length < UNPAID_REASON_MIN}");
    // The page sends the month, or the mark; never an amount.
    const client = read("lib/payments-client.ts");
    expect(client).toContain("body: { month } }");
    expect(client).toContain("body: { action: \"paid\" } }");
    expect(client).toContain("body: { action: \"unpaid\", reason } }");
    expect(client).not.toMatch(/amount/i);
  });
  it("FR-PAY-05: the student's page only shows: it has no button, no field and no form", () => {
    expect([en["payments.my.title"], en["payments.my.open"], en["payments.my.paid"]]).toEqual(["Payments", "To pay", "Paid"]);
    expect(mine).not.toMatch(/<button|<input|<select|<textarea|<form/);
    expect(mine).toContain("fetchMyRent()");
    expect(read("lib/payments-client.ts")).toContain("export const fetchMyRent = () => api<MyRent>(\"/api/payments/mine\");");
    expect(en["payments.my.note"]).toBe("This page only shows what the office has recorded. You do not pay here. A payment is shown as paid after the office has marked it.");
  });
  it("FR-PAY-06: every word of the two pages is in English and in the Lithuanian draft, with the same blanks, and is used", () => {
    const keys = (Object.keys(en) as MessageKey[]).filter((key) => key.startsWith("payments."));
    expect(keys).toHaveLength(60);
    const used = board + mine;
    for (const key of keys) {
      expect(lt[key], key).toBeTruthy();
      expect(lt[key], key).not.toBe(en[key]);
      expect(placeholdersOf(lt[key]), key).toEqual(placeholdersOf(en[key]));
      expect(used.includes(`"${key}"`), key).toBe(true);
    }
    expect(Object.keys(en)).not.toContain("planned.payments.what");
    expect(read("lib/messages/lt.ts")).toContain("// Greitas režimas, 8 skyrius: mokėjimai. Juodraštis, nepatikrintas.");
  });
});
