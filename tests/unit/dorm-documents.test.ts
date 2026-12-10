/**
 * Dormitory texts with versions, the agreement and residence confirmations
 * (Group G of the order of 2026-12-07, items 29 and 34;
 * docs/dorm-documents.md). The rules of lib/dorm-documents.ts, and checks of
 * the server code, the routes and the pages.
 */
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import type { Actor } from "../../lib/access";
import {
  CHECKLIST_MAX_ITEMS, CONFIRMATIONS_PER_MONTH, CONFIRMATION_PLACEHOLDERS, CONFIRMATION_TEXT_MAX, DOC_BODY_MAX, DOC_PUBLISH_PER_HOUR, DOCUMENT_KINDS, acceptInputSchema, acceptProblem, acceptedDetail,
  agreementFactsLine, answerProblem, answeredConfirmationDetail, bodyProblem, canAcceptDocuments, canWriteDocuments, changeNoteProblem, checklistItems, cleanBody, confirmationAnswerSchema,
  confirmationRequestSchema, documentInputSchema, fillConfirmation, nameKey, paragraphsOf, placeholdersIn, publishLimitProblem, publishedDetail, requestProblem,
} from "../../lib/dorm-documents";
import { en, placeholdersOf, type MessageKey } from "../../lib/messages/en";
import { lt } from "../../lib/messages/lt";
import { ROLES, mayOpen, moreFor, tabsFor } from "../../lib/roles";
import { SECURITY_EVENT_TYPES } from "../../lib/security-events";
import { acceptanceRowId } from "../../lib/server/dorm-documents";

const read = (path: string) => readFileSync(path, "utf8").replace(/\r\n/g, "\n");
const actor = (role: Actor["role"]): Actor => ({ id: "u1", name: "Somebody", role });
const server = read("lib/server/dorm-documents.ts");
const input = { dormitoryId: "dorm-a", kind: "rules", title: "House rules", body: "Quiet hours are from 22:00 to 7:00.\n\nGuests leave by 22:00." };
const rules = { kind: "rules", dormitoryId: "dorm-a", isNewest: true };
const agreement = { kind: "agreement", dormitoryId: "dorm-a", isNewest: true };

describe("dormitory texts: the administrator publishes versions", () => {
  it("FR-R-01: only an administrator writes and publishes; the form gives the dormitory, the kind, the title, the text and a note, nothing else", () => {
    for (const role of ROLES) expect(canWriteDocuments(actor(role)), role).toBe(role === "admin");
    expect(documentInputSchema.safeParse(input).success).toBe(true);
    for (const kind of DOCUMENT_KINDS) expect(documentInputSchema.safeParse({ ...input, kind }).success, kind).toBe(true);
    for (const bad of [{ kind: "poem" }, { title: "Hi" }, { body: "Too short." }, { body: "x".repeat(DOC_BODY_MAX + 1) }, { dormitoryId: "" }, { version: 7 }, { publishedById: "u2" }]) {
      expect(documentInputSchema.safeParse({ ...input, ...bad }).success, JSON.stringify(bad).slice(0, 60)).toBe(false);
    }
    // Line endings and spaces at the ends of lines are made the same, so the fingerprint does not depend on the computer.
    expect(documentInputSchema.parse({ ...input, body: "Line one   \r\nLine two\r\n\r\nLine three  " }).body).toBe("Line one\nLine two\n\nLine three");
    for (const route of ["app/api/documents/route.ts"]) expect(read(route).match(/requireCaller\(request, \["admin"\]\)/g), route).toHaveLength(2);
  });
  it("FR-R-01: version 1 needs no note; every later version says in one line what changed; at most 20 versions an hour", () => {
    expect(changeNoteProblem(1, undefined)).toBeNull();
    expect(changeNoteProblem(2, "")).toBe("Say in one line what changed since version 1 (at least 3 characters).");
    expect(changeNoteProblem(2, "Quiet hours start at 22:00")).toBeNull();
    expect(publishLimitProblem(DOC_PUBLISH_PER_HOUR - 1)).toBeNull();
    expect(publishLimitProblem(DOC_PUBLISH_PER_HOUR)).toBe("At most 20 versions can be published in an hour. Please try again later.");
  });
  it("FR-R-01: a version is only added: the number is the next one under a lock, and nothing changes or deletes a version", () => {
    expect(server).toContain("return oneAtATime(\"dorm-document\", `${input.dormitoryId}:${input.kind}`, async () => {");
    expect(server).toContain("const version = (newest?.version ?? 0) + 1;");
    expect(server).not.toMatch(/deleteRow|updateRow\(\{ \.\.\.docTable/);
    expect(read("scripts/appwrite-setup.mjs")).toContain("{ key: \"version_unique\", type: TablesDBIndexType.Unique, columns: [\"dormitoryId\", \"kind\", \"version\"] },");
  });
  it("FR-R-04: texts are plain paragraphs, never HTML; the log names the kind and the version, never the words", () => {
    expect(paragraphsOf("One\nline two\n\n\nTwo")).toEqual(["One\nline two", "Two"]);
    expect(cleanBody("  <b>x</b>  ")).toBe("<b>x</b>");
    for (const page of ["app/admin/texts/screen.tsx", "app/student/documents/screen.tsx", "app/student/documents/print/screen.tsx", "app/admin/confirmations/screen.tsx"]) {
      expect(read(page), page).not.toContain("dangerouslySetInnerHTML");
      expect(read(page), page).toContain("paragraphsOf(");
    }
    expect(publishedDetail("rules", 3)).toBe("Version 3 of the rules text of a dormitory published.");
    expect(acceptedDetail("agreement", 2)).toBe("Agreement, version 2, accepted with the typed name.");
    for (const type of ["document-published", "document-accepted", "confirmation-requested", "confirmation-decided"] as const) expect(SECURITY_EVENT_TYPES).toContain(type);
  });
});

describe("dormitory texts: what each kind may contain", () => {
  it("FR-R-01: a checklist (one of the five texts) has 1 to 15 items, one per line, each 3 to 120 characters", () => {
    expect(checklistItems("- Get your key\n\n* Read the rules\n• Find the laundry  ")).toEqual(["Get your key", "Read the rules", "Find the laundry"]);
    expect(bodyProblem("checklist", "Get your key\nRead the rules")).toBeNull();
    expect(bodyProblem("checklist", "\n\n")).toBe("Write at least one item, one per line.");
    expect(bodyProblem("checklist", Array.from({ length: CHECKLIST_MAX_ITEMS + 1 }, (_, i) => `Item number ${i}`).join("\n"))).toBe("A checklist has at most 15 items.");
    expect(bodyProblem("checklist", "OK\nRead the rules")).toBe("Each item must be 3 to 120 characters long.");
  });
  it("FR-G-04: a confirmation text uses only the known placeholders, contains {name} and fits its column", () => {
    const text = "This confirms that {name} ({studentNumber}) lives in {dormitory}, {address}, room {room}, since {since}. Date: {date}.";
    expect(bodyProblem("confirmation", text)).toBeNull();
    expect(placeholdersIn(text).sort()).toEqual([...CONFIRMATION_PLACEHOLDERS].sort());
    expect(bodyProblem("confirmation", "This confirms that {name} lives in {city}.")).toBe(`The text names a placeholder that does not exist: {city}. Use only ${CONFIRMATION_PLACEHOLDERS.map((p) => `{${p}}`).join(", ")}.`);
    expect(bodyProblem("confirmation", "This confirms that the student lives here.")).toBe("A confirmation must contain the placeholder {name}.");
    expect(bodyProblem("confirmation", `{name} ${"x".repeat(CONFIRMATION_TEXT_MAX)}`)).toBe("A confirmation text must be at most 2500 characters.");
    expect(fillConfirmation(text, { name: "Ona Onaitė", studentNumber: "S1234567", dormitory: "Dormitory A", address: "Made-up street 1", room: "412", since: "2026-09-01", date: "2026-12-10" }))
      .toBe("This confirms that Ona Onaitė (S1234567) lives in Dormitory A, Made-up street 1, room 412, since 2026-09-01. Date: 2026-12-10.");
    expect(bodyProblem("rules", "Any {words} in braces are fine in rules.")).toBeNull();
  });
});

describe("dormitory texts: students confirm the rules and accept the agreement", () => {
  it("FR-R-02: only a student confirms, the newest version of their own dormitory, once; the band and the tab lead there", () => {
    for (const role of ROLES) expect(canAcceptDocuments(actor(role)), role).toBe(role === "student");
    expect(acceptProblem(rules, "dorm-a", false, undefined, "Ona Onaitė")).toBeNull();
    expect(acceptProblem(rules, "dorm-b", false, undefined, "Ona Onaitė")).toBe("This text is not for your dormitory.");
    expect(acceptProblem(rules, null, false, undefined, "Ona Onaitė")).toBe("This text is not for your dormitory.");
    expect(acceptProblem({ ...rules, isNewest: false }, "dorm-a", false, undefined, "Ona Onaitė")).toBe("A newer version of this text was published. Please read the newest one.");
    expect(acceptProblem(rules, "dorm-a", true, undefined, "Ona Onaitė")).toBe("You have already confirmed this version.");
    expect(acceptProblem({ ...rules, kind: "welcome" }, "dorm-a", false, undefined, "Ona Onaitė")).toBe("This text is not one that students confirm.");
    expect(acceptanceRowId("d1", "s1")).toBe(acceptanceRowId("d1", "s1"));
    expect(acceptanceRowId("d1", "s1")).not.toBe(acceptanceRowId("d2", "s1"));
    expect(server).toContain("if (!facts || facts.residence.dormitoryId !== doc.dormitoryId) throw new HttpError(404, NOT_FOUND);");
    expect(read("app/student/screen.tsx")).toContain("<DocumentsBand />");
    expect(tabsFor("student").flatMap((g) => g.tabs).map((t) => t.href)).toContain("/student/documents");
    for (const route of ["app/api/documents/mine/route.ts", "app/api/documents/accept/route.ts"]) expect(read(route), route).toContain("requireCaller(request, [\"student\"])");
  });
  it("FR-R-03: the administrator sees how many of today's students confirmed the newest version, and the names of the others, never an account ID", () => {
    const view = server.slice(server.indexOf("export async function adminDocument"), server.indexOf("async function stayFacts"));
    expect(view).toContain("const residents = people.flatMap((room) => room.residents);");
    expect(view).toContain("notYet: residents.filter((r) => !done.has(r.residentId)).map((r) => r.name ?? \"\").filter(Boolean).sort().slice(0, 200),");
    expect(view).not.toMatch(/residentId[,}]/);
  });
  it("FR-G-02: the agreement is accepted with the full name as it is on the account; spaces and capital letters do not matter", () => {
    expect(acceptProblem(agreement, "dorm-a", false, "  ona   ONAITĖ ", "Ona Onaitė")).toBeNull();
    expect(acceptProblem(agreement, "dorm-a", false, "Ona", "Ona Onaitė")).toBe("Type your full name as it is on your account: Ona Onaitė.");
    expect(acceptProblem(agreement, "dorm-a", false, undefined, "Ona Onaitė")).toBe("Type your full name as it is on your account: Ona Onaitė.");
    expect(acceptProblem(agreement, "dorm-a", true, "Ona Onaitė", "Ona Onaitė")).toBe("You have already accepted this version.");
    expect(nameKey(" Ona  Onaitė ")).toBe(nameKey("ONA ONAITĖ"));
    expect(acceptInputSchema.safeParse({ documentId: "d1", typedName: "Ona Onaitė", studentId: "s2" }).success).toBe(false);
  });
  it("FR-G-02: the facts of the stay come from the records and are kept with the acceptance, with a SHA-256 of the text and the facts", () => {
    expect(agreementFactsLine({ dormitory: "Dormitory A", room: "412", bed: "A", from: "2026-09-01", until: null, rentCents: 15000 })).toBe("Dormitory A, room 412, bed A; from 2026-09-01, no end date; monthly rent 150.00 EUR.");
    expect(agreementFactsLine({ dormitory: "Dormitory A", room: "412", bed: null, from: "2026-09-01", until: "2027-06-30", rentCents: null })).toBe("Dormitory A, room 412; from 2026-09-01 until 2027-06-30; monthly rent not set.");
    expect(server).toContain("sha256: line ? sha256(`${doc.sha256}\\n${line}`) : doc.sha256, acceptedAt: at,");
    expect(server).toContain("const rentCents = rentFor(room.roomTypeId, stay.rentOverrideCents ?? null, typeof type?.rentCents === \"number\" ? type.rentCents : null);");
  });
  it("FR-G-01: no agreement, rules or confirmation text is written by the tool: until the office writes one, the page says so", () => {
    expect(en["documents.notEntered"]).toBe("Not entered yet. The dormitory office has not written this text.");
    expect(read("app/student/documents/screen.tsx")).toContain("!mine.agreement.current ? notYet");
    expect(read("scripts/appwrite-setup.mjs")).not.toMatch(/seed.*dorm_documents/i);
  });
  it("FR-G-03: the print page shows only the student's own accepted agreement or issued confirmation, without menus", () => {
    const print = read("app/student/documents/print/screen.tsx");
    expect(print).toContain("mine?.confirmations.find((c) => c.id === id && c.status === \"issued\")");
    expect(print).toContain("what === \"agreement\" && mine?.agreement.acceptedAt");
    expect(print).not.toContain("<AppShell");
    expect(read("app/student/documents/print/page.tsx")).toContain("requirePage(\"/student/documents/print\")");
  });
});

describe("residence confirmations", () => {
  it("FR-G-04: a student asks with an optional purpose; one may wait at a time and at most 5 in 30 days", () => {
    expect(confirmationRequestSchema.safeParse({}).success).toBe(true);
    expect(confirmationRequestSchema.safeParse({ purpose: "For the migration office" }).success).toBe(true);
    expect(confirmationRequestSchema.safeParse({ purpose: "x".repeat(121) }).success).toBe(false);
    expect(confirmationRequestSchema.safeParse({ dormitoryId: "d9" }).success).toBe(false);
    expect(requestProblem(true, 0, 0)).toBeNull();
    expect(requestProblem(false, 0, 0)).toBe("You need a room in a dormitory to ask for a residence confirmation.");
    expect(requestProblem(true, 1, 1)).toBe("You have a request that waits for an answer. Please wait for it first.");
    expect(requestProblem(true, 0, CONFIRMATIONS_PER_MONTH)).toBe("At most 5 confirmations can be asked for in 30 days.");
  });
  it("FR-G-04: an administrator issues with the signer's name and position, or refuses with a reason, once", () => {
    expect(confirmationAnswerSchema.safeParse({ action: "issue", signerName: "Made-up Signer", signerPosition: "Head of the office" }).success).toBe(true);
    expect(confirmationAnswerSchema.safeParse({ action: "issue", signerName: "AB", signerPosition: "Head" }).success).toBe(false);
    expect(confirmationAnswerSchema.safeParse({ action: "refuse" }).success).toBe(false);
    expect(confirmationAnswerSchema.safeParse({ action: "refuse", reason: "You moved out in November." }).success).toBe(true);
    expect(answerProblem("waiting")).toBeNull();
    expect(answerProblem("issued")).toBe("This request has already been answered.");
    expect(answeredConfirmationDetail("refuse")).toBe("Residence confirmation refused, with a reason.");
    expect(read("app/api/confirmations/[id]/route.ts")).toContain("requireCaller(request, [\"admin\"])");
    const route = read("app/api/confirmations/route.ts");
    expect(route.slice(route.indexOf("export async function GET"), route.indexOf("export async function POST"))).toContain("requireCaller(request, [\"admin\"])");
    expect(route.slice(route.indexOf("export async function POST"))).toContain("requireCaller(request, [\"student\"])");
  });
  it("FR-G-04: issuing needs the dormitory's text; the facts are filled in from the records and fixed at that moment", () => {
    expect(server).toContain("if (!template) throw new HttpError(409, \"The confirmation text of this dormitory is not entered yet. Write it under Dormitory texts first.\");");
    expect(server).toContain("if (!facts || facts.residence.allocationId !== asked.allocationId) throw new HttpError(409,");
    expect(server).toContain("data: { status: \"issued\", issuedText, documentId: template.id, signerName: answer.signerName, signerPosition: answer.signerPosition, decidedAt: at, decidedById: actor.id },");
    expect(server).toContain("return oneAtATime(\"confirmation-answer\", id, async () => {");
  });
  it("FR-G-04: the pages are each role's own, and every text is in both languages with the same placeholders", () => {
    for (const [page, role] of [["/admin/texts", "admin"], ["/admin/confirmations", "admin"], ["/student/documents", "student"], ["/student/documents/print", "student"]] as const) {
      for (const other of ROLES) expect(mayOpen(other, page), `${other} ${page}`).toBe(other === role);
    }
    expect(moreFor("admin").map((t) => t.href)).toEqual(expect.arrayContaining(["/admin/texts", "/admin/confirmations"]));
    const keys = Object.keys(en).filter((key) => /^(texts|confirmations|documents)\./.test(key) || ["nav.documents", "nav.dormTexts", "nav.confirmations"].includes(key)) as MessageKey[];
    expect(keys.length).toBeGreaterThan(110);
    for (const key of keys) {
      expect(lt[key], key).toBeTruthy();
      expect(placeholdersOf(lt[key]), key).toEqual(placeholdersOf(en[key]));
    }
  });
});
