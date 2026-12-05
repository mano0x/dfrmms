import { describe, expect, it } from "vitest";
import type { Actor } from "../../lib/access";
import {
  ANSWERS_PER_HOUR, REQUESTS_PER_DAY, REQUEST_ANSWER_MAX, REQUEST_BODY_MAX, REQUEST_STATUSES, REQUEST_SUBJECT_MAX, REQUEST_TOPICS, answerInputSchema, answerLimitProblem,
  answerProblem, answeredDetail, canAnswerRequests, canSendRequest, placeLabel, requestInputSchema, sendLimitProblem, sentDetail, sortForOffice,
} from "../../lib/requests";

/**
 * Requests to the office: the rules (docs/requests.md, 2026-12-06).
 * Requirements FR-REQ-01 to FR-REQ-05. The server part and the pages are
 * tested in tests/unit/requests-pages.test.ts. Every person is made up.
 */
const admin: Actor = { id: "a1", name: "Asta Admin", role: "admin" };
const student: Actor = { id: "s1", name: "Simas Student", role: "student" };
const others: Actor[] = [
  { id: "t1", name: "Tomas Technician", role: "technician" }, { id: "w1", name: "Vida Warden", role: "warden", dormitoryId: "d1" }, { id: "c1", name: "Rasa Cleaner", role: "cleaner" },
];
const good = { topic: "document", subject: "Certificate of residence", body: "I need a certificate that I live in the dormitory." };

describe("who does what", () => {
  it("FR-REQ-01, FR-REQ-03: only a student sends a request; only an administrator reads all of them and answers", () => {
    expect(canSendRequest(student)).toBe(true);
    expect(canAnswerRequests(admin)).toBe(true);
    expect(canSendRequest(admin)).toBe(false);
    expect(canAnswerRequests(student)).toBe(false);
    for (const actor of others) {
      expect(canSendRequest(actor), actor.role).toBe(false);
      expect(canAnswerRequests(actor), actor.role).toBe(false);
    }
  });
});

describe("the form", () => {
  it("FR-REQ-01: a request is a topic from the list, a subject and a message; nothing else is taken from the form", () => {
    expect(REQUEST_TOPICS).toEqual(["room", "payment", "document", "rules", "other"]);
    expect(REQUEST_STATUSES).toEqual(["open", "answered"]);
    // Spaces around a text are cut; who sends it, where they live, a status or an answer are not the form's to say.
    expect(requestInputSchema.parse({ ...good, subject: `  ${good.subject}  `, body: `\n${good.body}\n`, senderId: "s2", place: "Dormitory B · 1", status: "answered", answer: "Yes", dormitoryId: "d9" })).toEqual(good);
    for (const topic of REQUEST_TOPICS) expect(requestInputSchema.safeParse({ ...good, topic }).success, topic).toBe(true);
    const bad = [
      {}, { ...good, topic: "fault" }, { ...good, topic: "" }, { ...good, topic: undefined }, { ...good, subject: "ab" }, { ...good, subject: "   " }, { ...good, subject: "x".repeat(REQUEST_SUBJECT_MAX + 1) },
      { ...good, body: "too short" }, { ...good, body: " ".repeat(40) }, { ...good, body: "x".repeat(REQUEST_BODY_MAX + 1) }, { ...good, subject: 5 }, { ...good, body: null }, { ...good, body: ["a long enough text"] },
    ];
    for (const input of bad) expect(requestInputSchema.safeParse(input).success, JSON.stringify(input).slice(0, 60)).toBe(false);
    // The longest allowed texts are taken.
    expect(requestInputSchema.safeParse({ ...good, subject: "x".repeat(REQUEST_SUBJECT_MAX), body: "y".repeat(REQUEST_BODY_MAX) }).success).toBe(true);
    // The first problem is said in words a person can act on.
    const said = requestInputSchema.safeParse({ ...good, body: "short" });
    expect(said.success ? "" : said.error.issues[0]?.message).toBe("The request must be at least 10 characters.");
  });
  it("FR-REQ-01: a student sends at most five requests in 24 hours", () => {
    expect(REQUESTS_PER_DAY).toBe(5);
    for (let sent = 0; sent < REQUESTS_PER_DAY; sent++) expect(sendLimitProblem(sent), String(sent)).toBeNull();
    expect(sendLimitProblem(REQUESTS_PER_DAY)).toBe("At most 5 requests can be sent in 24 hours. Please try again later.");
    expect(sendLimitProblem(REQUESTS_PER_DAY + 3)).not.toBeNull();
  });
  it("FR-REQ-01: where the sender lives is one line made from the server's records, empty for a student without a room", () => {
    expect(placeLabel("Dormitory A", "204")).toBe("Dormitory A · 204");
    expect(placeLabel(" Dormitory A ", " 204 ")).toBe("Dormitory A · 204");
    expect(placeLabel("Dormitory A", "")).toBe("Dormitory A");
    expect(placeLabel(null, undefined)).toBe("");
    expect(placeLabel(undefined, null)).toBe("");
  });
});

describe("the answer", () => {
  it("FR-REQ-04: an answer is a text of 3 to 2000 characters, and a request is answered once", () => {
    expect(answerInputSchema.parse({ answer: "  Come to the office on Monday.  ", answeredById: "s1", status: "open" })).toEqual({ answer: "Come to the office on Monday." });
    for (const bad of [{}, { answer: "" }, { answer: "ok" }, { answer: "   " }, { answer: "x".repeat(REQUEST_ANSWER_MAX + 1) }, { answer: 7 }, { answer: null }]) {
      expect(answerInputSchema.safeParse(bad).success, JSON.stringify(bad).slice(0, 40)).toBe(false);
    }
    expect(answerInputSchema.safeParse({ answer: "x".repeat(REQUEST_ANSWER_MAX) }).success).toBe(true);
    expect(answerProblem({ status: "open" })).toBeNull();
    expect(answerProblem({ status: "answered" })).toBe("This request is already answered.");
    expect(ANSWERS_PER_HOUR).toBe(60);
    expect(answerLimitProblem(ANSWERS_PER_HOUR - 1)).toBeNull();
    expect(answerLimitProblem(ANSWERS_PER_HOUR)).toBe("At most 60 requests can be answered in an hour. Please try again later.");
  });
  it("FR-REQ-05: the security event log says that a request was sent or answered and its topic, never what was written", () => {
    expect(sentDetail("payment")).toBe("Request to the office sent (topic: payment).");
    expect(answeredDetail("payment")).toBe("Request to the office answered (topic: payment).");
    // The functions are given the topic and nothing else, so no text of a person can get into the log through them.
    expect(sentDetail.length).toBe(1);
    expect(answeredDetail.length).toBe(1);
  });
});

describe("the office's list", () => {
  it("FR-REQ-03: what waits for an answer comes first, the one that has waited longest on top; then the answered ones, the newest answer first", () => {
    const r = (id: string, status: string, createdAt: string, answeredAt: string | null = null) => ({ id, status, createdAt, answeredAt });
    const list = [
      r("answered-old", "answered", "2026-12-01T08:00:00.000Z", "2026-12-01T09:00:00.000Z"),
      r("open-new", "open", "2026-12-05T08:00:00.000Z"),
      r("answered-new", "answered", "2026-12-02T08:00:00.000Z", "2026-12-04T09:00:00.000Z"),
      r("open-old", "open", "2026-12-03T08:00:00.000Z"),
    ];
    expect(sortForOffice(list).map((one) => one.id)).toEqual(["open-old", "open-new", "answered-new", "answered-old"]);
    // The list given is not changed, and an empty one stays empty.
    expect(list.map((one) => one.id)).toEqual(["answered-old", "open-new", "answered-new", "open-old"]);
    expect(sortForOffice([])).toEqual([]);
    // An answered request without a time (it cannot happen, the server writes both together) is last and breaks nothing.
    expect(sortForOffice([r("x", "answered", "2026-12-01T08:00:00.000Z"), r("y", "answered", "2026-12-01T08:00:00.000Z", "2026-12-02T08:00:00.000Z")]).map((one) => one.id)).toEqual(["y", "x"]);
  });
});
