import { describe, expect, it } from "vitest";
import type { Actor } from "../../lib/access";
import {
  APPLICATIONS_PER_ADDRESS_PER_DAY, APPLICATIONS_PER_HOUR_ALL, APPLICATION_ANSWER_MAX, APPLICATION_CODE_ALPHABET, APPLICATION_CODE_LENGTH, APPLICATION_DECISIONS_PER_HOUR,
  APPLICATION_MAX_DAYS_AHEAD, APPLICATION_MESSAGE_MAX, APPLICATION_NAME_MAX, APPLICATION_STATUSES, addressLimitProblem, allLimitProblem, applicationDecisionSchema,
  applicationInputSchema, canDecideApplications, codeFromBytes, decidedDetail, decisionLimitProblem, decisionProblem, formatCode, moveInProblem, normaliseCode, sentDetail,
  sortForOffice,
} from "../../lib/applications";
import { ROLES } from "../../lib/roles";

/**
 * Applications for a room: the rules (lib/applications.ts, 2026-12-09,
 * docs/applications.md). The server part, the addresses, the pages and the
 * words are tested in tests/unit/applications-pages.test.ts. Requirements
 * FR-APP-01 to FR-APP-06. Every name and address here is made up.
 */
const actor = (role: Actor["role"]): Actor => ({ id: `test-${role}`, role }) as Actor;
const good = { fullName: "Made-up Applicant", email: "Applicant@Example.com", phone: "+370 600 00000", dormitoryId: "dorm-a", moveInDate: "2027-02-01", message: "A made-up message.", language: "lt", privacyRead: true };
const first = (result: { success: boolean; error?: { issues: { message: string }[] } }) => (result.success ? null : result.error!.issues[0].message);

describe("the form", () => {
  it("FR-APP-01: a full form is taken; the e-mail address is stored in small letters, empty optional fields as nothing", () => {
    const parsed = applicationInputSchema.parse(good);
    expect(parsed).toEqual({ ...good, email: "applicant@example.com" });
    const least = applicationInputSchema.parse({ fullName: "  Made-up Applicant  ", email: "a@example.com", phone: "", dormitoryId: "", moveInDate: "2027-02-01", message: "   ", privacyRead: true });
    expect(least).toEqual({ fullName: "Made-up Applicant", email: "a@example.com", phone: null, dormitoryId: null, moveInDate: "2027-02-01", message: null, language: "en", privacyRead: true });
  });
  it("FR-APP-01: a name, a full e-mail address, a real day and the tick are needed; too long texts are refused", () => {
    expect(first(applicationInputSchema.safeParse({ ...good, fullName: "ab" }))).toMatch(/at least 3/);
    expect(first(applicationInputSchema.safeParse({ ...good, fullName: "x".repeat(APPLICATION_NAME_MAX + 1) }))).toMatch(/at most 120/);
    for (const email of ["", "name", "name@", "name@example", "na me@example.com", "@example.com"]) expect(applicationInputSchema.safeParse({ ...good, email }).success, email).toBe(false);
    expect(applicationInputSchema.safeParse({ ...good, email: `${"a".repeat(250)}@example.com` }).success).toBe(false);
    for (const moveInDate of ["", "01.02.2027", "2027-02-30", "2027-2-1"]) expect(first(applicationInputSchema.safeParse({ ...good, moveInDate })), moveInDate).toBe("Choose the day you want to move in.");
    expect(first(applicationInputSchema.safeParse({ ...good, phone: "call me" }))).toMatch(/telephone/i);
    expect(first(applicationInputSchema.safeParse({ ...good, message: "x".repeat(APPLICATION_MESSAGE_MAX + 1) }))).toMatch(/at most 1000/);
    expect(first(applicationInputSchema.safeParse({ ...good, dormitoryId: "not an id!" }))).toBe("Choose a dormitory from the list.");
    for (const privacyRead of [false, undefined, "yes"]) expect(first(applicationInputSchema.safeParse({ ...good, privacyRead })), String(privacyRead)).toMatch(/privacy notice/);
    expect(applicationInputSchema.safeParse({ ...good, language: "de" }).success).toBe(false);
  });
  it("FR-APP-01: a field that is not in the form is refused, so nobody can send a state, a decision or a time", () => {
    for (const extra of [{ status: "accepted" }, { decisionText: "ok" }, { decidedById: "x" }, { createdAt: "2020-01-01T00:00:00.000Z" }, { addressHash: "x" }, { id: "x" }]) {
      expect(first(applicationInputSchema.safeParse({ ...good, ...extra })), Object.keys(extra)[0]).toBe("The form has a field the system does not know.");
    }
    for (const body of [null, undefined, "text", 5, []]) expect(applicationInputSchema.safeParse(body).success).toBe(false);
  });
  it("FR-APP-01: the day of moving in is today or later, and at most 366 days ahead", () => {
    expect(moveInProblem("2026-12-09", "2026-12-09")).toBeNull();
    expect(moveInProblem("2026-12-08", "2026-12-09")).toMatch(/already passed/);
    expect(moveInProblem("2027-12-10", "2026-12-09")).toBeNull();
    expect(moveInProblem("2027-12-11", "2026-12-09")).toBe(`Choose a day within the next ${APPLICATION_MAX_DAYS_AHEAD} days.`);
  });
});

describe("the code", () => {
  it("FR-APP-02: a code has twelve signs from an alphabet of 32 without look-alikes, and every byte picks one sign evenly", () => {
    expect(APPLICATION_CODE_LENGTH).toBe(12);
    expect(APPLICATION_CODE_ALPHABET).toHaveLength(32);
    expect(new Set(APPLICATION_CODE_ALPHABET).size).toBe(32);
    expect(APPLICATION_CODE_ALPHABET).not.toMatch(/[IO01a-z]/);
    // 256 is 8 times 32: the 256 values of a byte fall on each sign exactly 8 times.
    const counts = new Map<string, number>();
    for (let value = 0; value < 256; value++) {
      const sign = codeFromBytes(new Uint8Array(12).fill(value))[0];
      counts.set(sign, (counts.get(sign) ?? 0) + 1);
    }
    expect([...counts.values()]).toEqual(new Array(32).fill(8));
    const code = codeFromBytes(Uint8Array.from([0, 1, 2, 3, 4, 5, 6, 7, 31, 32, 255, 100]));
    expect(code).toBe("ABCDEFGH9A9E");
    expect(() => codeFromBytes(new Uint8Array(11))).toThrow();
  });
  it("FR-APP-02: a code is read however it is typed, and anything else is not a code", () => {
    expect(formatCode("ABCDEFGH2345")).toBe("ABCD-EFGH-2345");
    for (const typed of ["ABCDEFGH2345", "abcd-efgh-2345", " ABCD EFGH 2345 ", "abcdefgh-2345"]) expect(normaliseCode(typed), typed).toBe("ABCDEFGH2345");
    for (const typed of ["", "ABCDEFGH234", "ABCDEFGH23456", "ABCDEFGH234O", "ABCDEFGH2341", "ABCD_EFGH_2345", "x".repeat(41), null, undefined, 5, {}, ["ABCDEFGH2345"]]) expect(normaliseCode(typed), String(typed)).toBeNull();
  });
});

describe("the limits", () => {
  it("FR-APP-03: three applications from one address in 24 hours, thirty from everybody in an hour", () => {
    expect(APPLICATIONS_PER_ADDRESS_PER_DAY).toBe(3);
    expect(APPLICATIONS_PER_HOUR_ALL).toBe(30);
    expect(addressLimitProblem(2)).toBeNull();
    expect(addressLimitProblem(3)).toMatch(/At most 3 applications/);
    expect(allLimitProblem(29)).toBeNull();
    expect(allLimitProblem(30)).toMatch(/Too many applications/);
    expect(APPLICATION_DECISIONS_PER_HOUR).toBe(60);
    expect(decisionLimitProblem(59)).toBeNull();
    expect(decisionLimitProblem(60)).toMatch(/At most 60 applications/);
  });
});

describe("the decision", () => {
  it("FR-APP-04: only an administrator reads the applications and decides them", () => {
    for (const role of ROLES) expect(canDecideApplications(actor(role)), role).toBe(role === "admin");
  });
  it("FR-APP-05: a rejection always has a reason; an acceptance may have a note; nothing else is taken", () => {
    expect(applicationDecisionSchema.parse({ action: "accept" })).toEqual({ action: "accept", text: null });
    expect(applicationDecisionSchema.parse({ action: "accept", text: "  " })).toEqual({ action: "accept", text: null });
    expect(applicationDecisionSchema.parse({ action: "accept", text: " Welcome. " })).toEqual({ action: "accept", text: "Welcome." });
    expect(applicationDecisionSchema.parse({ action: "reject", text: " No free place. " })).toEqual({ action: "reject", text: "No free place." });
    expect(first(applicationDecisionSchema.safeParse({ action: "reject" }))).toBe("Write the reason.");
    expect(first(applicationDecisionSchema.safeParse({ action: "reject", text: "  " }))).toMatch(/at least 3/);
    expect(first(applicationDecisionSchema.safeParse({ action: "reject", text: "x".repeat(APPLICATION_ANSWER_MAX + 1) }))).toMatch(/at most 500/);
    expect(first(applicationDecisionSchema.safeParse({ action: "accept", text: "x".repeat(APPLICATION_ANSWER_MAX + 1) }))).toMatch(/at most 500/);
    expect(applicationDecisionSchema.safeParse({ action: "delete" }).success).toBe(false);
    expect(applicationDecisionSchema.safeParse({ action: "accept", status: "rejected" }).success).toBe(false);
    expect(applicationDecisionSchema.safeParse({ action: "reject", text: "No free place.", decidedById: "x" }).success).toBe(false);
  });
  it("FR-APP-05: an application is decided once", () => {
    // Changed on purpose on 2026-12-11 (docs/partly-plan.md, item 5): an applicant can withdraw, and the office has a waiting list.
    expect(APPLICATION_STATUSES).toEqual(["waiting", "accepted", "rejected", "withdrawn"]);
    expect(decisionProblem({ status: "waiting" })).toBeNull();
    for (const status of ["accepted", "rejected", "", "something"]) expect(decisionProblem({ status }), status).toBe("This application is already decided.");
    expect(decisionProblem({ status: "withdrawn" })).toBe("The applicant has withdrawn this application.");
  });
  it("FR-APP-04: the office's list shows what waits first, the longest wait on top, then the newest decision", () => {
    const list = [
      { id: "old-decision", status: "rejected", createdAt: "2026-12-01T10:00:00.000Z", decidedAt: "2026-12-02T10:00:00.000Z" },
      { id: "new-wait", status: "waiting", createdAt: "2026-12-08T10:00:00.000Z", decidedAt: null },
      { id: "new-decision", status: "accepted", createdAt: "2026-12-03T10:00:00.000Z", decidedAt: "2026-12-09T10:00:00.000Z" },
      { id: "old-wait", status: "waiting", createdAt: "2026-12-05T10:00:00.000Z", decidedAt: null },
    ];
    expect(sortForOffice(list).map((a) => a.id)).toEqual(["old-wait", "new-wait", "new-decision", "old-decision"]);
    expect(list[0].id).toBe("old-decision");
  });
  it("FR-APP-06: what the security event log says has no name, no address and no text of the person", () => {
    expect(sentDetail("Dormitory A")).toBe("Application for a room sent (for Dormitory A).");
    expect(sentDetail(null)).toBe("Application for a room sent (any dormitory).");
    expect(decidedDetail("accept")).toBe("Application for a room accepted.");
    expect(decidedDetail("reject")).toBe("Application for a room rejected.");
  });
});
