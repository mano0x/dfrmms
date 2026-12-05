import { existsSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { TABLES } from "../../lib/appwrite/config";
import { MANUAL } from "../../lib/manual";
import { en, placeholdersOf, type MessageKey } from "../../lib/messages/en";
import { lt } from "../../lib/messages/lt";
import { REQUEST_STATUSES, REQUEST_TOPICS } from "../../lib/requests";
import { ROLES, mayOpen, moreFor, tabsFor } from "../../lib/roles";
import { OWNER_VISIBLE_TYPES, SECURITY_EVENT_LABEL, SECURITY_EVENT_TYPES } from "../../lib/security-events";

/**
 * Requests to the office: the server part, the addresses, the two pages and
 * the words (docs/requests.md, 2026-12-06). The rules are tested in
 * tests/unit/requests.test.ts. Requirements FR-REQ-01 to FR-REQ-06.
 */
const read = (path: string): string => readFileSync(path, "utf8").replace(/\r\n/g, "\n");
const between = (text: string, from: string, to: string) => text.slice(text.indexOf(from), text.indexOf(to, text.indexOf(from)));
const server = read("lib/server/requests.ts");
const routes = { list: read("app/api/requests/route.ts"), mine: read("app/api/requests/mine/route.ts"), one: read("app/api/requests/[id]/route.ts") };
const client = read("lib/requests-client.ts");
const studentPage = read("app/student/requests/screen.tsx");
const adminPage = read("app/admin/requests/screen.tsx");
const setup = read("scripts/appwrite-setup.mjs");
const keysIn = (text: string): string[] => [...text.matchAll(/\bt\("([a-zA-Z0-9.-]+)"/g)].map((m) => m[1]);
const fn = (name: string) => between(server, `export async function ${name}(`, "\n}\n");

describe("sending a request on the server", () => {
  it("FR-REQ-01: only a student sends; the form is checked; who sends it and where they live come from the server's records", () => {
    const send = fn("sendRequest");
    const order = ["if (!canSendRequest(actor)) throw new HttpError(403, NO_PERMISSION);", "requestInputSchema.safeParse(body)", "return oneAtATime(\"office-request\", actor.id", "sendLimitProblem(", "residenceFor(actor.id)", "inTransaction(", "tablesDB.createRow("];
    for (const step of order) expect(send, step).toContain(step);
    for (let i = 1; i < order.length; i++) expect(send.indexOf(order[i - 1]), order[i]).toBeLessThan(send.indexOf(order[i]));
    expect(send).toContain("senderId: actor.id, dormitoryId: residence?.dormitoryId ?? null, place: placeLabel(residence?.dormitoryName, residence?.roomNumber),");
    expect(send).toContain("topic: input.topic, subject: input.subject, body: input.body, status: \"open\", createdAt: at,");
    expect(send).toContain("rowId: id, transactionId, permissions: [],");
    // Nothing about the sender, the place or the state is read from the request.
    expect(send).not.toMatch(/input\.(senderId|place|dormitoryId|status|answer|createdAt)/);
    // The limit is counted from the student's own requests of the last 24 hours, and a refusal is logged.
    expect(server).toContain("Query.equal(\"senderId\", senderId), Query.greaterThan(\"createdAt\", since), Query.limit(1)");
    expect(send).toContain("type: \"rate-limited\", outcome: \"refused\"");
    expect(send).toContain("throw new HttpError(429, over);");
    expect(routes.list).toContain("export async function POST(request: Request) {\n  return handle(async () => {\n    const guard = await requireCaller(request, [\"student\"]);");
    expect(routes.list).toContain("return ok(await sendRequest(guard.caller, await readJson(request), request), 201);");
  });
  it("FR-REQ-05: the request, its line in the log and the message to each administrator are written together; the log and the message do not carry the text of the request", () => {
    const send = fn("sendRequest");
    const inside = send.slice(send.indexOf("await inTransaction("));
    for (const part of ["tablesDB.createRow(", "await recordEvent({ type: \"office-request-sent\"", "await notify(transactionId, adminId,"]) expect(inside, part).toContain(part);
    expect(inside).toContain("detail: sentDetail(input.topic) }, request, transactionId);");
    expect(inside).toContain("{ type: \"request-new\", title: \"New request to the office\", body: input.subject, link: ADMIN_PAGE }");
    expect(inside).not.toMatch(/detail: [^}]*input\.(body|subject)/);
    expect(inside).not.toMatch(/notify\([^)]*input\.body/);
    expect(server).toContain("const ADMIN_PAGE = \"/admin/requests\";");
    expect(server).toContain("const STUDENT_PAGE = \"/student/requests\";");
    expect(SECURITY_EVENT_TYPES).toEqual(expect.arrayContaining(["office-request-sent", "office-request-answered"]));
    expect(SECURITY_EVENT_LABEL["office-request-sent"]).toBe("Request to the office sent");
    expect(SECURITY_EVENT_LABEL["office-request-answered"]).toBe("Request to the office answered");
    for (const type of ["office-request-sent", "office-request-answered"] as const) expect(OWNER_VISIBLE_TYPES).not.toContain(type);
  });
});

describe("reading requests on the server", () => {
  it("FR-REQ-02: a student gets their own requests and nobody else's, with no ID of an account and not who answered", () => {
    const mine = fn("myRequests");
    expect(mine).toContain("if (!canSendRequest(actor)) throw new HttpError(403, NO_PERMISSION);");
    expect(mine).toContain("Query.equal(\"senderId\", actor.id), Query.orderDesc(\"createdAt\"), Query.limit(MY_REQUESTS_SHOWN)");
    // The filter is applied a second time in code, and only the sender's view of a request leaves the server.
    expect(mine).toContain("requests: rows.map(toStored).filter((r) => r.senderId === actor.id).map(forSender),");
    const view = between(server, "const forSender = (r: Stored): MyRequest => ({", "});");
    expect(view).toContain("id: r.id, topic: r.topic, subject: r.subject, body: r.body, createdAt: r.createdAt, status: r.status, answer: r.answer, answeredAt: r.answeredAt,");
    expect(view).not.toMatch(/senderId|answeredById|place|Name/);
    // The address takes nobody's ID.
    expect(routes.mine).toContain("const guard = await requireCaller(request, [\"student\"]);");
    expect(routes.mine).toContain("return ok(await myRequests(guard.caller));");
    expect(routes.mine).not.toMatch(/searchParams|params/);
  });
  it("FR-REQ-03: only an administrator gets all requests, with names and never an account ID or an e-mail address", () => {
    const board = fn("requestsBoard");
    expect(board).toContain("if (!canAnswerRequests(actor)) throw new HttpError(403, NO_PERMISSION);");
    expect(board.indexOf("canAnswerRequests(actor)")).toBeLessThan(board.indexOf("await "));
    expect(board).toContain("const stored = sortForOffice(rows.map(toStored));");
    expect(board).toContain("requests: stored.map((r) => ({ ...forSender(r), senderName: names.get(r.senderId) ?? null, place: r.place, answeredByName: r.answeredById ? names.get(r.answeredById) ?? null : null })),");
    expect(board).not.toMatch(/email|senderId: r|answeredById: r/);
    expect(routes.list).toContain("export async function GET(request: Request) {\n  return handle(async () => {\n    const guard = await requireCaller(request, [\"admin\"]);");
  });
});

describe("answering on the server", () => {
  it("FR-REQ-04: only an administrator answers, once; a request that does not exist is \"not found\"; who answered and when come from the server", () => {
    const answer = fn("answerRequest");
    const order = ["if (!canAnswerRequests(actor)) throw new HttpError(403, NO_PERMISSION);", "if (!isId(requestId)) throw new HttpError(404, NOT_FOUND);", "answerInputSchema.safeParse(body)", "return oneAtATime(\"office-request-answer\", requestId",
      "if (!row) throw new HttpError(404, NOT_FOUND);", "const problem = answerProblem(stored);", "if (problem) throw new HttpError(409, problem);", "answerLimitProblem(total)", "await inTransaction("];
    for (const step of order) expect(answer, step).toContain(step);
    for (let i = 1; i < order.length; i++) expect(answer.indexOf(order[i - 1]), order[i]).toBeLessThan(answer.indexOf(order[i]));
    expect(answer).toContain("data: { status: \"answered\", answer: parsed.data.answer, answeredAt, answeredById: actor.id } });");
    expect(answer).not.toMatch(/parsed\.data\.(answeredById|answeredAt|status)/);
    expect(routes.one).toContain("const guard = await requireCaller(request, [\"admin\"]);");
    expect(routes.one).toContain("return ok(await answerRequest(guard.caller, (await params).id, await readJson(request), request));");
  });
  it("FR-REQ-04, FR-REQ-05: the answer, its line in the log and the message to the sender are written together", () => {
    const answer = fn("answerRequest");
    const inside = answer.slice(answer.indexOf("await inTransaction("));
    for (const part of ["tablesDB.updateRow(", "type: \"office-request-answered\", outcome: \"ok\", actorId: actor.id, actorRole: actor.role, subjectId: stored.senderId, targetType: \"office-request\", targetId: stored.id, detail: answeredDetail(stored.topic),",
      "await notify(transactionId, stored.senderId, { type: \"request-answered\", title: \"The office answered your request\", body: stored.subject, link: STUDENT_PAGE }, answeredAt);"]) expect(inside, part).toContain(part);
    // The text of the answer is in the request and nowhere else.
    expect(inside).not.toMatch(/detail: [^}]*parsed\.data\.answer/);
    expect(inside).not.toMatch(/notify\([^)]*parsed\.data\.answer/);
  });
  it("FR-REQ-04: nothing is deleted and nothing is edited: the server has one way to change a request, and no address deletes one", () => {
    expect(server).not.toMatch(/deleteRow|deleteRows/);
    expect(server.match(/tablesDB\.updateRow\(/g)).toHaveLength(1);
    expect(server.match(/tablesDB\.createRow\(/g)).toHaveLength(1);
    for (const route of Object.values(routes)) expect(route).not.toMatch(/export async function (DELETE|PUT)/);
    expect(routes.one).not.toMatch(/export async function (GET|POST)/);
    expect(routes.mine).not.toMatch(/export async function (POST|PATCH)/);
  });
});

describe("the table", () => {
  it("FR-REQ-01: the table of requests is made by the setup script, and the application knows it by one name", () => {
    expect(TABLES.officeRequests).toBe("office_requests");
    const table = between(setup, "id: \"office_requests\",", "\n  },");
    for (const column of ["text(\"senderId\", 36, true)", "text(\"dormitoryId\", 36)", "text(\"place\", 120)", "text(\"topic\", 24, true)", "text(\"subject\", 120, true)", "text(\"body\", 2000, true)", "text(\"status\", 12, true)",
      "text(\"answer\", 2000)", "date(\"answeredAt\")", "text(\"answeredById\", 36)", "date(\"createdAt\", true)"]) expect(table, column).toContain(column);
    expect(table).toContain("senderId_createdAt");
    expect(table).toContain("status_createdAt");
  });
});

describe("the pages", () => {
  it("FR-REQ-01, FR-REQ-03: each page is checked on the server and belongs to one role; the student has a tab, the administrator a link in \"More\"", () => {
    for (const [path, owner] of [["/student/requests", "student"], ["/admin/requests", "admin"]] as const) {
      expect(existsSync(`app${path}/page.tsx`), path).toBe(true);
      expect(read(`app${path}/page.tsx`), path).toContain(`if ((await requirePage("${path}")).unavailable) return <SessionTrouble />;`);
      for (const role of ROLES) expect(mayOpen(role, path), `${role} ${path}`).toBe(role === owner);
      expect(mayOpen(null, path), path).toBe(false);
    }
    expect(tabsFor("student").flatMap((group) => group.tabs).filter((tab) => tab.label === "nav.requests").map((tab) => tab.href)).toEqual(["/student/requests"]);
    expect(moreFor("admin").filter((link) => link.label === "nav.requests").map((link) => link.href)).toEqual(["/admin/requests"]);
    // The administrator's row of tabs stays the prototype's (D64).
    expect(tabsFor("admin").flatMap((group) => group.tabs).some((tab) => tab.label === "nav.requests")).toBe(false);
    for (const role of ["technician", "warden", "cleaner"] as const) expect([...tabsFor(role).flatMap((group) => group.tabs), ...moreFor(role)].some((tab) => tab.label === "nav.requests"), role).toBe(false);
    // The user manual names the new tab for both roles.
    const named = (part: string) => MANUAL.find((p) => p.id === part)!.tasks.flatMap((task) => task.steps).flatMap((step) => Object.values(step.words ?? {}));
    expect(named("student")).toContain("nav.requests");
    expect(named("admin")).toContain("nav.requests");
  });
  it("FR-REQ-01: the student's form sends the three fields and nothing else, after a question; the browser calls only this application", () => {
    expect(client).toContain("api<{ id: string }>(\"/api/requests\", { method: \"POST\", body: input })");
    expect(client).toContain("api<MyRequests>(\"/api/requests/mine\")");
    expect(studentPage).toContain("const EMPTY = { topic: \"room\" as RequestTopic, subject: \"\", body: \"\" };");
    expect(studentPage).toContain("await sendOfficeRequest(form);");
    // "Send request" only opens the question; the request goes out with "Yes, send it".
    expect(studentPage).toContain("if (ready && !busy) setAsking(true);");
    expect(studentPage).toContain("<div role=\"alertdialog\" aria-labelledby=\"request-confirm\"");
    expect(studentPage).toContain("onClick={send}>{busy ? <Spinner /> : t(\"requests.send.yes\")}");
    // The topics are the list of the rules, and a fault is sent elsewhere.
    expect(studentPage).toContain("{REQUEST_TOPICS.map((topic) => <option key={topic} value={topic}>{t(`requests.topic.${topic}`)}</option>)}");
    expect(studentPage).toContain("t(\"requests.notFault\", { faults: t(\"nav.faultReports\") })");
    expect(studentPage).toContain("{t(\"requests.privacy\")}");
    for (const page of [studentPage, adminPage, client]) expect(page).not.toMatch(/https?:\/\/|localStorage|document\.cookie|appwrite/i);
    // The student's page has no way to answer, and shows no name of an administrator.
    expect(studentPage).not.toMatch(/answerOfficeRequest|answeredByName|senderName/);
  });
  it("FR-REQ-04: the administrator types the answer and is asked before it is sent; an answered request has no button", () => {
    expect(client).toContain("api<{ answeredAt: string }>(`/api/requests/${encodeURIComponent(id)}`, { method: \"PATCH\", body: { answer } })");
    expect(adminPage).toContain("{r.status === \"open\" && answering !== r.id && (");
    expect(adminPage).toContain("{r.status === \"open\" && answering === r.id && (");
    expect(adminPage).toContain("<div role=\"alertdialog\" aria-labelledby={`answer-confirm-${r.id}`}");
    expect(adminPage).toContain("onClick={() => answer(r)}>{busy ? <Spinner /> : t(\"requests.answer.yes\")}");
    expect(adminPage).toContain("await answerOfficeRequest(r.id, text);");
    expect(adminPage).toContain("const ready = text.trim().length >= REQUEST_ANSWER_MIN;");
    // The page has no way to delete or to edit: it can load the list and send an answer, and the browser part has no other call.
    expect(adminPage).toContain("import { answerOfficeRequest, fetchRequests, type RequestsBoard } from \"@/lib/requests-client\";");
    expect(client).not.toMatch(/method: "(DELETE|PUT)"/);
    expect(client.match(/method: "/g)).toHaveLength(2);
  });
  it("FR-REQ-06: every field has a visible label, buttons are the shared 44 px buttons, and the pages are black, white and grey", () => {
    for (const id of ["request-topic", "request-subject", "request-body"]) {
      expect(studentPage, id).toContain(`htmlFor="${id}"`);
      expect(studentPage, id).toContain(`id="${id}"`);
    }
    expect(adminPage).toContain("<label htmlFor={`answer-${r.id}`}");
    expect(adminPage).toContain("id={`answer-${r.id}`}");
    for (const page of [studentPage, adminPage]) {
      const buttons = [...page.matchAll(/<button\b[^>]*>/g)].map((m) => m[0]);
      expect(buttons.length).toBeGreaterThanOrEqual(3);
      for (const button of buttons) expect(button, button).toMatch(/className=\{(btn\.|cx\(btn\.)/);
      expect(page).not.toMatch(/(text|bg|border|ring)-(red|blue|green|yellow|amber|indigo|sky|emerald|rose|orange|purple|pink|teal|cyan)-|#[0-9a-fA-F]{3,8}\b|dark:/);
      expect(page).not.toMatch(/style=\{/);
    }
  });
  it("FR-REQ-06: every text of the two pages exists in both languages, with the same gaps, and the Lithuanian draft has words of its own", () => {
    const used = new Set([...keysIn(studentPage), ...keysIn(adminPage)]);
    for (const key of used) expect(key in en && key in lt, key).toBe(true);
    for (const topic of REQUEST_TOPICS) expect(`requests.topic.${topic}` in en && `requests.topic.${topic}` in lt, topic).toBe(true);
    for (const status of REQUEST_STATUSES) expect(`requests.status.${status}` in en && `requests.status.${status}` in lt, status).toBe(true);
    const own = (Object.keys(en) as MessageKey[]).filter((key) => key.startsWith("requests."));
    expect(own).toHaveLength(50);
    const dynamic = new Set<string>([...REQUEST_TOPICS.map((topic) => `requests.topic.${topic}`), ...REQUEST_STATUSES.map((status) => `requests.status.${status}`)]);
    for (const key of own) {
      expect(key in lt, key).toBe(true);
      expect(lt[key], key).not.toBe(en[key]);
      expect(placeholdersOf(lt[key]), key).toEqual(placeholdersOf(en[key]));
      // Every text that was written is shown on a page.
      expect(used.has(key) || dynamic.has(key), key).toBe(true);
      // Nothing about the dormitory that nobody has decided: no opening hours, telephone numbers, prices or addresses.
      for (const messages of [en, lt]) expect(messages[key], key).not.toMatch(/SAMPLE|€|@|www\.|\+370/);
    }
    expect(en["nav.requests"]).toBe("Requests");
    expect(lt["nav.requests"]).not.toBe(en["nav.requests"]);
  });
});
