import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { ACCOUNTS_PER_HOUR, ACCOUNT_WINDOW_MS, USERS_PAGE_MARK, accountCreatedDetail, accountLimitProblem } from "../../lib/account-limit";
import { safeDetail } from "../../lib/security-events";
import { SETTINGS } from "../../lib/settings";
import { STUDENT_LIMITS } from "../../lib/students";

/**
 * SEC-13: the limit on new accounts on the page "Users"
 * (lib/account-limit.ts, app/api/users/route.ts). The rule is tested here;
 * the refusal by the running application is in tests/api/roles.test.ts.
 */
const source = (file: string) => readFileSync(file, "utf8").replace(/\r\n/g, "\n");
/** A file without its comment lines, so that a word in an explanation is not taken for code. */
const codeOf = (file: string) => source(file).split("\n").filter((line) => !/^\s*(\/\/|\/?\*)/.test(line)).join("\n");

describe("SEC-13: the limit on new accounts on the page Users", () => {
  it("SEC-13: one administrator can create 30 accounts in an hour; the 31st is refused", () => {
    expect(ACCOUNTS_PER_HOUR).toBe(30);
    expect(ACCOUNTS_PER_HOUR).toBe(SETTINGS.accountsPerHour);
    expect(ACCOUNT_WINDOW_MS).toBe(60 * 60 * 1000);
    for (const created of [0, 1, 29]) expect(accountLimitProblem(created), String(created)).toBeNull();
    for (const created of [30, 31, 500]) expect(accountLimitProblem(created), String(created)).toBe("At most 30 accounts can be created on this page in one hour. Please try again later.");
  });

  it("SEC-13: the limit is far below the one for adding students, which is made for the start of a term", () => {
    expect(ACCOUNTS_PER_HOUR).toBeLessThan(STUDENT_LIMITS.students);
  });

  it("SEC-13: the log line of an account created on the page starts with the mark and names the role, and for a warden the dormitory", () => {
    expect(accountCreatedDetail("technician")).toBe("Added on the page Users. Role: technician.");
    expect(accountCreatedDetail("student", null)).toBe("Added on the page Users. Role: student.");
    expect(accountCreatedDetail("warden", "Dormitory A")).toBe("Added on the page Users. Role: warden. Dormitory: Dormitory A.");
    for (const role of ["student", "technician", "warden", "cleaner", "admin"]) expect(accountCreatedDetail(role, "Dormitory B").startsWith(USERS_PAGE_MARK), role).toBe(true);
  });

  it("SEC-13: the mark is stored as it is: the safety net for log texts does not change it", () => {
    for (const detail of [accountCreatedDetail("technician"), accountCreatedDetail("warden", "Dormitory A")]) expect(safeDetail(detail)).toBe(detail);
    // Also with a dormitory name of the longest kind the line still starts with the mark.
    expect(safeDetail(accountCreatedDetail("warden", "D".repeat(400)))!.startsWith(USERS_PAGE_MARK)).toBe(true);
  });

  it("SEC-13: a student added on the page Students does not use up this limit: that line does not carry the mark", () => {
    const students = codeOf("lib/server/students.ts");
    expect(students).toContain("type: \"account-created\"");
    expect(students).toContain("detail: \"Role: student.\"");
    expect("Role: student.".startsWith(USERS_PAGE_MARK)).toBe(false);
    expect(students).not.toContain("USERS_PAGE_MARK");
    expect(students).not.toContain("accountCreatedDetail");
    expect(students).not.toContain(USERS_PAGE_MARK);
  });

  it("SEC-13: the route counts this administrator's own lines of the last hour before it creates anything, one request at a time", () => {
    const route = codeOf("app/api/users/route.ts");
    // The count: this kind of line, this administrator, this page, the last hour. Nothing of it comes from the request.
    for (const part of ["Query.equal(\"type\", \"account-created\")", "Query.equal(\"actorId\", caller.id)", "Query.startsWith(\"detail\", USERS_PAGE_MARK)", "Query.greaterThan(\"createdAt\", since)"]) expect(route, part).toContain(part);
    expect(route).toContain("const caller = guard.caller;");
    expect(route).toContain("Date.now() - ACCOUNT_WINDOW_MS");
    // Count, decide, then create - inside the lock of this administrator.
    const lock = route.indexOf("oneAtATime(\"account\", caller.id");
    const count = route.indexOf("accountLimitProblem(total)");
    const create = route.indexOf("users.create(");
    expect(lock).toBeGreaterThan(0);
    expect(count).toBeGreaterThan(lock);
    expect(create).toBeGreaterThan(count);
    // The line that is counted is written with the mark, by the same function the count relies on.
    expect(route).toContain("detail: accountCreatedDetail(role, wardenOf?.name)");
    // A refusal is logged and answered with "too many requests".
    expect(route).toContain("type: \"rate-limited\", outcome: \"refused\", actorId: caller.id, actorRole: caller.role, targetType: \"account\"");
    expect(route).toContain("return fail(429, over);");
  });
});
