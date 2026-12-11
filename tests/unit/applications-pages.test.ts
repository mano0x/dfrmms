import { existsSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { TABLES } from "../../lib/appwrite/config";
import { en, placeholdersOf, type MessageKey } from "../../lib/messages/en";
import { lt } from "../../lib/messages/lt";
import { APPLICATION_STATUSES } from "../../lib/applications";
import { PRIVACY_SECTIONS } from "../../lib/privacy";
import { PUBLIC_PAGES, ROLES, mayOpen, moreFor, ownerOf } from "../../lib/roles";
import { OWNER_VISIBLE_TYPES, SECURITY_EVENT_LABEL, SECURITY_EVENT_TYPES } from "../../lib/security-events";

/**
 * Applications for a room: the server part, the addresses, the two pages
 * and the words (docs/applications.md, 2026-12-09). The rules are tested in
 * tests/unit/applications.test.ts. Requirements FR-APP-01 to FR-APP-06.
 */
const read = (path: string): string => readFileSync(path, "utf8").replace(/\r\n/g, "\n");
const between = (text: string, from: string, to: string) => text.slice(text.indexOf(from), text.indexOf(to, text.indexOf(from)));
const server = read("lib/server/applications.ts");
const routes = { list: read("app/api/applications/route.ts"), status: read("app/api/applications/status/route.ts"), one: read("app/api/applications/[id]/route.ts") };
const client = read("lib/applications-client.ts");
const publicGuard = read("app/apply/page.tsx");
const publicPage = read("app/apply/screen.tsx");
const adminGuard = read("app/admin/applications/page.tsx");
const adminPage = read("app/admin/applications/screen.tsx");
const setup = read("scripts/appwrite-setup.mjs");
const keysIn = (text: string): string[] => [...text.matchAll(/\bt\("([a-zA-Z0-9.-]+)"/g)].map((m) => m[1]);
const fn = (name: string) => between(server, `export async function ${name}(`, "\n}\n");
const inOrder = (text: string, parts: string[]) => {
  let at = -1;
  for (const part of parts) {
    const next = text.indexOf(part, at + 1);
    expect(next, part).toBeGreaterThan(at);
    at = next;
  }
};

describe("sending an application on the server", () => {
  it("FR-APP-01: the form is checked first; the dormitory must be one in use; the state and the time are set by the server", () => {
    const send = fn("sendApplication");
    inOrder(send, ["applicationInputSchema.safeParse(body)", "moveInProblem(input.moveInDate, today(now))", "return oneAtATime(\"room-application\"", "addressLimitProblem(", "allLimitProblem(", "(await openDormitories()).find((one) => one.id === input.dormitoryId)", "inTransaction(", "tablesDB.createRow("]);
    expect(send).toContain("if (input.dormitoryId && !dormitory) throw new HttpError(400, \"Choose a dormitory from the list.\");");
    expect(send).toContain("status: \"waiting\", addressHash, createdAt: at,");
    // No session is read for sending: the function takes no actor.
    expect(send.split("\n")[0]).toBe("export async function sendApplication(body: unknown, request?: Request): Promise<{ code: string }> {");
    expect(send).not.toMatch(/actor|requireCaller/);
    // The telephone number is stored encrypted, bound to this application.
    expect(send).toContain("phoneEnc: input.phone ? encryptField(input.phone, phoneContext(id)) : null,");
    expect(server).toContain("const phoneContext = (applicationId: string) => `room_applications.phone.${applicationId}`;");
  });
  it("FR-APP-02: the code is made from the server's random source, shown once and not stored; the row ID is a one-way hash of it", () => {
    const send = fn("sendApplication");
    expect(send).toContain("const code = codeFromBytes(randomBytes(APPLICATION_CODE_LENGTH));");
    expect(send).toContain("const id = rowIdOfCode(code);");
    expect(send).toContain("return { code: formatCode(code) };");
    expect(server).toContain("import { createHash, randomBytes } from \"node:crypto\";");
    expect(server).toContain("export const rowIdOfCode = (code: string): string => createHash(\"sha256\").update(`dfrmms.room-application.v1:${code}`).digest(\"hex\").slice(0, 32);");
    // The code is in no column, no log entry and no notification.
    const data = between(send, "data: {", "},\n      });");
    expect(data).not.toMatch(/\bcode\b/);
    // Inside the transaction (the row, the log entry, the notifications) the code is used only to make the row ID.
    expect(send.slice(send.indexOf("inTransaction("), send.indexOf("return { code: formatCode(code) };"))).not.toMatch(/code/);
    expect(server).not.toMatch(/console\.(log|error|warn)\([^)]*code/);
  });
  it("FR-APP-02: the answer for a code has the state and the words of the office and nothing about the person; a wrong code is \"not found\"", () => {
    const answer = fn("applicationAnswer");
    inOrder(answer, ["normaliseCode(", "if (!code) throw new HttpError(404, NO_CODE);", "rowId: rowIdOfCode(code)", "if (!row) throw new HttpError(404, NO_CODE);"]);
    // Changed on purpose on 2026-12-11 (docs/partly-plan.md, item 5): an applicant can withdraw, and the office has a waiting list.
    expect(answer).toContain("return { status: stored.status, sentAt: stored.createdAt, moveInDate: stored.moveInDate, dormitoryName, answer: stored.decisionText, decidedAt: stored.decidedAt, listedAt: stored.listedAt, withdrawnAt: stored.withdrawnAt };");
    const returned = answer.slice(answer.lastIndexOf("return {"));
    expect(returned).not.toMatch(/fullName|email|phone|message|decidedById|addressHash|\bid\b/);
    // Only the row that belongs to the code is read: nothing is listed.
    expect(answer).not.toContain("listRows({ ...table");
  });
  it("FR-APP-03: a limit per address and one for everybody are checked before anything is stored, and a refusal is logged without personal data", () => {
    const send = fn("sendApplication");
    expect(send).toContain("const addressHash = addressHashOf(request);");
    expect(send).toContain("return oneAtATime(\"room-application\", addressHash ?? \"no-address\", async () => {");
    expect(send).toContain("addressLimitProblem(await countSince(new Date(now.getTime() - APPLICATION_ADDRESS_WINDOW_MS).toISOString(), addressHash))");
    expect(send).toContain("allLimitProblem(await countSince(new Date(now.getTime() - APPLICATION_ALL_WINDOW_MS).toISOString()))");
    expect(send.indexOf("allLimitProblem(")).toBeLessThan(send.indexOf("tablesDB.createRow("));
    const refuse = between(send, "const refuse = async", "};");
    expect(refuse).toContain("await recordEvent({ type: \"rate-limited\", outcome: \"refused\", targetType: \"room-application\", detail }, request);");
    expect(refuse).toContain("throw new HttpError(429, message);");
    expect(refuse).not.toMatch(/fullName|email|phone/);
  });
});

describe("the two addresses that need no account", () => {
  it("FR-APP-03: they take a request only from this site, read no session, and the code travels in the body", () => {
    const post = routes.list.slice(routes.list.indexOf("export async function POST"));
    expect(post).toContain("if (!isSameOrigin(request)) return fail(403, \"Request blocked: it did not come from this site.\");");
    expect(post).toContain("return ok(await sendApplication(await readJson(request), request), 201);");
    expect(post.indexOf("isSameOrigin(request)")).toBeLessThan(post.indexOf("sendApplication("));
    expect(post).not.toContain("requireCaller");
    expect(routes.status).toContain("if (!isSameOrigin(request)) return fail(403, \"Request blocked: it did not come from this site.\");");
    expect(routes.status).toContain("return ok(await applicationAnswer(await readJson(request)));");
    expect(routes.status).not.toMatch(/requireCaller|export async function GET|searchParams|params/);
    expect(client).toContain("api<ApplicationAnswer>(\"/api/applications/status\", { method: \"POST\", body: { code } })");
  });
});

describe("the office on the server", () => {
  it("FR-APP-04: only an administrator gets the list; of an administrator only the name leaves the server", () => {
    const board = fn("applicationsBoard");
    expect(board).toContain("if (!canDecideApplications(actor)) throw new HttpError(403, NO_PERMISSION);");
    expect(board.indexOf("canDecideApplications(actor)")).toBeLessThan(board.indexOf("await "));
    expect(board).toContain("const stored = sortForOffice(rows.map(toStored));");
    expect(board).toContain("decidedByName: a.decidedById ? names.get(a.decidedById) ?? null : null,");
    expect(board).not.toMatch(/decidedById: a|addressHash|phoneEnc: a/);
    expect(routes.list).toContain("export async function GET(request: Request) {\n  return handle(async () => {\n    const guard = await requireCaller(request, [\"admin\"]);");
  });
  it("FR-APP-05: only an administrator decides, once; an application that does not exist is \"not found\"; who decided and when come from the server", () => {
    const decide = fn("decideApplication");
    inOrder(decide, [
      "if (!canDecideApplications(actor)) throw new HttpError(403, NO_PERMISSION);", "if (!isId(applicationId)) throw new HttpError(404, NOT_FOUND);", "applicationDecisionSchema.safeParse(body)",
      "return oneAtATime(\"room-application-decision\", applicationId", "if (!row) throw new HttpError(404, NOT_FOUND);", "decisionProblem({ status: String(row.status) })", "if (problem) throw new HttpError(409, problem);",
      "decisionLimitProblem(total)", "inTransaction(", "tablesDB.updateRow(",
    ]);
    expect(decide).toContain("data: { status, decisionText: decision.text, decidedAt, decidedById: actor.id }");
    expect(routes.one).toContain("const guard = await requireCaller(request, [\"admin\"]);");
    expect(routes.one).toContain("return ok(await decideApplication(guard.caller, (await params).id, await readJson(request), request));");
    expect(Object.keys(routes).map((name) => [...routes[name as keyof typeof routes].matchAll(/export async function (\w+)/g)].map((m) => m[1]).join()).join(" ")).toBe("GET,POST POST PATCH");
  });
  it("FR-APP-05: nothing deletes an application and accepting makes no account", () => {
    expect(server).not.toMatch(/deleteRow\(\{ \.\.\.table|users\.create|createUser|deleteRows/);
    for (const route of Object.values(routes)) expect(route).not.toMatch(/export async function (DELETE|PUT)/);
  });
  it("FR-APP-06: the application, its log entry and the notifications are written together; the decision and its log entry too", () => {
    const send = fn("sendApplication");
    const sendTx = send.slice(send.indexOf("inTransaction("));
    inOrder(sendTx, ["tablesDB.createRow(", "await recordEvent({ type: \"room-application-sent\", outcome: \"ok\", targetType: \"room-application\", targetId: id, detail: sentDetail(dormitory?.name ?? null) }, request, transactionId);", "await notify(transactionId, adminId,"]);
    // The office is told the dormitory and the day, not who applies.
    expect(sendTx).toContain("body: `${dormitory?.name ?? \"Any dormitory\"}, from ${input.moveInDate}`");
    expect(between(sendTx, "await notify(", ", at);")).not.toMatch(/fullName|email|phone|message/);
    const decide = fn("decideApplication");
    const decideTx = decide.slice(decide.indexOf("inTransaction("));
    inOrder(decideTx, ["tablesDB.updateRow(", "type: \"room-application-decided\", outcome: \"ok\", actorId: actor.id, actorRole: actor.role, targetType: \"room-application\", targetId: applicationId, detail: decidedDetail(decision.action),", "}, request, transactionId);"]);
    expect(SECURITY_EVENT_TYPES).toEqual(expect.arrayContaining(["room-application-sent", "room-application-decided"]));
    expect(SECURITY_EVENT_LABEL["room-application-sent"]).toBe("Application for a room sent");
    expect(SECURITY_EVENT_LABEL["room-application-decided"]).toBe("Application for a room accepted or rejected");
    for (const type of ["room-application-sent", "room-application-decided"] as const) expect(OWNER_VISIBLE_TYPES).not.toContain(type);
  });
  it("FR-APP-06: the table is created by the set-up script, grants nothing to anybody, and has no column for the code", () => {
    expect(TABLES.roomApplications).toBe("room_applications");
    const table = between(setup, "id: \"room_applications\"", "\n  },\n");
    for (const column of ["text(\"fullName\", 120, true)", "text(\"email\", 320, true)", "text(\"phoneEnc\", 400)", "text(\"dormitoryId\", 36)", "text(\"moveInDate\", 10, true)", "text(\"message\", 1000)", "text(\"status\", 12, true)", "text(\"decisionText\", 500)", "date(\"decidedAt\")", "text(\"decidedById\", 36)", "text(\"addressHash\", 32)", "date(\"createdAt\", true)"]) expect(table, column).toContain(column);
    expect(table).not.toMatch(/text\("code|text\("phone",/);
    expect(server.match(/permissions: \[\]/g)).toHaveLength(1);
    expect(APPLICATION_STATUSES.every((status) => status.length <= 12)).toBe(true);
  });
});

describe("the public page", () => {
  it("FR-APP-01: \"Apply for a room\" opens without signing in, for everybody; the names of the dormitories are read on the server", () => {
    expect(PUBLIC_PAGES).toContain("/apply");
    expect(ownerOf("/apply")).toBe("public");
    expect(mayOpen(null, "/apply")).toBe(true);
    for (const role of ROLES) expect(mayOpen(role, "/apply"), role).toBe(true);
    expect(existsSync("app/apply/page.tsx")).toBe(true);
    expect(publicGuard).toContain("dormitories = await dormitoryChoices();");
    expect(publicGuard).not.toMatch(/requirePage|requireCaller/);
    const choices = between(server, "const openDormitories = async", "};");
    expect(choices).toContain(".filter((row) => row.active !== false)");
    expect(choices).toContain(".map((row) => ({ id: row.$id, name: String(row.name ?? \"\") }))");
  });
  it("FR-APP-01: sending asks first, and the form has a label for every field and the tick for the privacy notice", () => {
    for (const id of ["apply-name", "apply-email", "apply-phone", "apply-dormitory", "apply-day", "apply-message", "apply-privacy", "apply-code"]) {
      expect(publicPage, id).toContain(`htmlFor="${id}"`);
      expect(publicPage, id).toContain(`id="${id}"`);
    }
    expect(publicPage).toContain("if (ready && !busy) setAsking(true);");
    expect(publicPage).toContain("<button type=\"button\" autoFocus className={btn.primary} disabled={busy} onClick={send}>");
    expect(publicPage).toContain("role=\"alertdialog\" aria-labelledby=\"apply-confirm\"");
    expect(publicPage).toContain("<Link href=\"/privacy\" className={linkCls}>{t(\"public.privacy\")}</Link>");
    expect(publicPage).toContain("type=\"date\" required min={today()} max={lastDay()}");
  });
  it("FR-APP-02: the code is kept nowhere in the browser, and the page reads no account", () => {
    expect(publicPage).not.toMatch(/localStorage|sessionStorage|document\.cookie|useSearchParams|router\.push|history\.|useAuth/);
    expect(publicPage).not.toMatch(/https?:\/\//);
    expect(client).not.toMatch(/status\?|\$\{code\}|encodeURIComponent\(code\)/);
  });
  it("NFR-03, FR-UX-39: the two pages stay black, white and grey, and every button and link is at least 44 px tall", () => {
    for (const [name, text] of Object.entries({ publicPage, adminPage })) {
      expect(text, name).not.toMatch(/(text|bg|border|ring|from|to)-(red|blue|green|yellow|amber|indigo|sky|emerald|rose|orange|purple|pink|teal|cyan|lime|violet|fuchsia)-/);
      expect(text, name).not.toMatch(/#[0-9a-fA-F]{3,8}\b|rgb\(|dark:/);
      const controls = [...text.matchAll(/<(Link|a|button)\b(?:=>|[^>])*>/g)].map((m) => m[0]);
      expect(controls.length, name).toBeGreaterThan(2);
      for (const control of controls) expect(control, `${name}: ${control.slice(0, 70)}`).toMatch(/min-h-11|btn\.(primary|secondary|ghost)|className=\{linkCls\}/);
    }
    expect(publicPage).toContain("const linkCls = \"inline-flex min-h-11 ");
  });
});

describe("the administrator's page", () => {
  it("FR-APP-04: the page is the administrator's, is in the menu, and its role is checked on the server before anything is produced", () => {
    for (const role of ROLES) expect(mayOpen(role, "/admin/applications"), role).toBe(role === "admin");
    expect(mayOpen(null, "/admin/applications")).toBe(false);
    expect(moreFor("admin").map((tab) => tab.href)).toContain("/admin/applications");
    for (const role of ROLES.filter((r) => r !== "admin")) expect(moreFor(role).map((tab) => tab.href), role).not.toContain("/admin/applications");
    expect(adminGuard).toContain("if ((await requirePage(\"/admin/applications\")).unavailable) return <SessionTrouble />;");
  });
  it("FR-APP-05: \"Accept\" and \"Reject\" ask first; a rejection cannot be sent without a reason; an accepted application points to \"Students\"", () => {
    expect(adminPage).toContain("const ready = deciding?.action === \"accept\" || text.trim().length >= APPLICATION_ANSWER_MIN;");
    expect(adminPage).toContain("if (ready && !busy) setAsking(true);");
    expect(adminPage).toContain("<button type=\"submit\" className={btn.primary} disabled={busy || !ready}>");
    expect(adminPage).toContain("role=\"alertdialog\" aria-labelledby={`decision-confirm-${a.id}`}");
    expect(adminPage).toContain("onClick={() => decide(a, mine.action)}");
    expect(adminPage.indexOf("setAsking(true)")).toBeLessThan(adminPage.indexOf("onClick={() => decide(a, mine.action)}"));
    expect(adminPage).toContain("<Link href=\"/admin/students\"");
    // The page has no way to change or remove a decided application.
    expect(client).not.toMatch(/"DELETE"|"PUT"/);
    expect(adminPage).not.toMatch(/Icon.Trash|onClick={() => (remove|undo|erase)/);
  });
});

describe("the words", () => {
  it("FR-UX-04: every text of the two pages exists in both languages, with the same placeholders, and the Lithuanian draft has words of its own", () => {
    const used = [...new Set([...keysIn(publicPage), ...keysIn(adminPage)])];
    expect(used.length).toBeGreaterThan(55);
    for (const key of used) {
      expect(key in en, key).toBe(true);
      expect(key in lt, key).toBe(true);
    }
    const mine = (Object.keys(en) as MessageKey[]).filter((key) => key.startsWith("apply.") || key.startsWith("applications.") || key === "nav.applications" || key === "public.apply" || key === "landing.links.apply.body");
    // Changed on purpose on 2026-12-11 (docs/partly-plan.md, item 5): an applicant can withdraw, and the office has a waiting list. Three texts more, for the state "withdrawn".
    expect(mine).toHaveLength(81);
    expect("manual.admin.numbers.s10" in en && "manual.admin.numbers.s10" in lt).toBe(true);
    // The privacy notice, which the form asks the applicant to read, says what is stored about an applicant.
    expect(PRIVACY_SECTIONS.find((section) => section.id === "what")!.points).toContain("privacy.what.applications");
    expect(en["privacy.what.applications"]).toMatch(/name.*e-mail address.*telephone number.*answer of the office.*code you get is not stored/);
    for (const key of mine) {
      expect(placeholdersOf(lt[key]), key).toEqual(placeholdersOf(en[key]));
      // Two words are the same in both languages on purpose: none here.
      expect(lt[key], key).not.toBe(en[key]);
    }
    for (const status of APPLICATION_STATUSES) for (const key of [`apply.status.${status}`, `apply.status.${status}.note`, `applications.status.${status}`]) expect(key in en, key).toBe(true);
  });
});
