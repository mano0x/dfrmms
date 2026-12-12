import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { en } from "../../lib/messages/en";
import { lt } from "../../lib/messages/lt";
import { SECURITY_EVENT_LABEL, SECURITY_EVENT_TYPES } from "../../lib/security-events";
import {
  APP_CODE, MORE_FACTORS_TYPE, SECOND_STEP_ROLES, SECOND_STEP_WAIT_SECONDS, WRONG_CODES_PER_HOUR, appCodeSchema, canUseSecondStep, codeSchema,
  SERVICE_LIMIT_MESSAGE, isServiceLimit, isWrongCode, keyInGroups, kindOfCode, needsSecondStep, resetProblem, resetSchema, tidyCode, wrongCodeLimitProblem,
} from "../../lib/second-step";

/**
 * A second step at sign-in for staff (item 26 of the order of 2026-12-07;
 * FR-06, SEC-18). The rules and the wiring are tested here. The identity
 * service itself is not contacted: that it refuses a session without a
 * code is shown by the server tests (tests/api/second-step.test.ts), which
 * need the separate test project.
 */
const read = (path: string): string => readFileSync(path, "utf8").replace(/\r\n/g, "\n");
/** A file without its comments, so that a word in an explanation is not taken for code. */
const codeOf = (path: string): string => read(path).replace(/\/\*[\s\S]*?\*\//g, "").split("\n").filter((line) => !line.trim().startsWith("//")).join("\n");

describe("who can have a second step, and what a code looks like", () => {
  it("FR-06: every staff role can have a second step, and a student cannot", () => {
    expect([...SECOND_STEP_ROLES].sort()).toEqual(["admin", "cleaner", "technician", "warden"]);
    for (const role of SECOND_STEP_ROLES) expect(canUseSecondStep(role)).toBe(true);
    expect(canUseSecondStep("student")).toBe(false);
    expect(canUseSecondStep(null)).toBe(false);
    expect(canUseSecondStep(undefined)).toBe(false);
  });
  it("FR-06: a code of the app is six digits, with or without spaces; a recovery code is letters and digits", () => {
    expect(kindOfCode("123456")).toBe("app");
    expect(kindOfCode("123 456")).toBe("app");
    expect(kindOfCode(" 123-456 ")).toBe("app");
    expect(tidyCode("12 34-56")).toBe("123456");
    expect(kindOfCode("a1b2c-3d4e5")).toBe("recovery");
    expect(kindOfCode("A1B2C3D4E5")).toBe("recovery");
    for (const bad of ["", "12345", "1234567", "abc", "12345a", "<script>", "a".repeat(65), "ab cd"]) expect(kindOfCode(bad), bad).toBeNull();
    expect(APP_CODE.test("12345６")).toBe(false); // a digit of another script is not a digit here
  });
  it("SEC-18: the body with a code is checked on the server: only a code, of a limited length", () => {
    expect(codeSchema.safeParse({ code: "123 456" })).toEqual({ success: true, data: { code: "123456" } });
    expect(codeSchema.safeParse({ code: "a1b2c3d4e5" }).success).toBe(true);
    for (const bad of [{}, { code: 123456 }, { code: "" }, { code: "12345" }, { code: "1".repeat(101) }, { code: null }, null, "123456"]) {
      expect(codeSchema.safeParse(bad).success, JSON.stringify(bad)).toBe(false);
    }
    // Setting up the app takes a code of the app only: a recovery code does not exist yet.
    expect(appCodeSchema.safeParse({ code: "123456" }).success).toBe(true);
    expect(appCodeSchema.safeParse({ code: "a1b2c3d4e5" }).success).toBe(false);
  });
  it("SEC-18: only the service's own answer \"more factors required\" means that a code is needed", () => {
    expect(needsSecondStep({ type: MORE_FACTORS_TYPE, code: 401 })).toBe(true);
    for (const other of [{ type: "user_invalid_credentials", code: 401 }, { code: 401 }, { type: "general_unknown", code: 500 }, null, undefined, "error", new Error("x")]) {
      expect(needsSecondStep(other)).toBe(false);
    }
  });
  it("SEC-18: a refused code is a wrong code; a busy or broken service is not", () => {
    expect(isWrongCode({ type: "user_invalid_token", code: 401 })).toBe(true);
    expect(isWrongCode({ code: 400 })).toBe(true);
    expect(isWrongCode({ code: 401 })).toBe(true);
    for (const other of [{ code: 429 }, { code: 500 }, { code: 503 }, { type: "general_rate_limit_exceeded", code: 429 }, null, new Error("network")]) {
      expect(isWrongCode(other)).toBe(false);
    }
  });
  it("SEC-18: ten wrong codes in an hour stop a signed-in person for a while", () => {
    expect(WRONG_CODES_PER_HOUR).toBe(10);
    expect(wrongCodeLimitProblem(0)).toBeNull();
    expect(wrongCodeLimitProblem(9)).toBeNull();
    expect(wrongCodeLimitProblem(10)).toBe("Too many wrong codes. Try again in an hour.");
    expect(wrongCodeLimitProblem(25)).not.toBeNull();
  });
  it("FR-06: the key is shown in groups of four, and nothing of it is lost", () => {
    expect(keyInGroups("ABCDEFGHIJKLMNOP")).toBe("ABCD EFGH IJKL MNOP");
    expect(keyInGroups("ABCDEFGHIJ")).toBe("ABCD EFGH IJ");
    expect(keyInGroups("ABCDEFGHIJ").replace(/ /g, "")).toBe("ABCDEFGHIJ");
    expect(keyInGroups("")).toBe("");
  });
});

describe("an administrator and the second step of somebody else", () => {
  const admin = { id: "a1", role: "admin" as const };
  it("SEC-18: an administrator switches off the second step of a staff member, never their own, and nobody else can", () => {
    expect(resetProblem(admin, { id: "t1", role: "technician" })).toBeNull();
    expect(resetProblem(admin, { id: "w1", role: "warden" })).toBeNull();
    expect(resetProblem(admin, { id: "c1", role: "cleaner" })).toBeNull();
    expect(resetProblem(admin, { id: "a2", role: "admin" })).toBeNull();
    expect(resetProblem(admin, { id: "a1", role: "admin" })).toContain("your own");
    expect(resetProblem(admin, { id: "s1", role: "student" })).toBe("This person is not a member of staff.");
    for (const role of ["technician", "warden", "cleaner", "student"] as const) {
      expect(resetProblem({ id: "x", role }, { id: "t1", role: "technician" }), role).toBe("Only an administrator can do this.");
    }
  });
  it("SEC-18: switching it off for somebody needs a reason", () => {
    expect(resetSchema.safeParse({ reason: "Lost the phone on 5 January" }).success).toBe(true);
    for (const bad of [{}, { reason: "" }, { reason: "abc" }, { reason: "   " }, { reason: "x".repeat(201) }, { reason: 5 }]) expect(resetSchema.safeParse(bad).success, JSON.stringify(bad)).toBe(false);
  });
});

describe("the sign-in with a second step, as it is wired", () => {
  const login = codeOf("app/api/auth/login/route.ts");
  const finish = codeOf("app/api/auth/second-step/route.ts");
  const server = codeOf("lib/server/second-step.ts");

  it("SEC-18: after a right password of such an account the session cookie is NOT set and nothing about the account is answered", () => {
    const branch = login.slice(login.indexOf("if (needsSecondStep(err)) {"), login.indexOf("await endSession();\n    return fail(500"));
    expect(branch).toContain("await setPendingCookie(secret);");
    expect(branch).toContain("return ok({ secondStep: true });");
    expect(branch).not.toMatch(/setSessionCookie|clearAttempts|user\b|email|role/);
    // The session cookie is set in one place of that route only: after the account could be read.
    expect(login.match(/setSessionCookie\(/g)).toHaveLength(1);
    expect(login.indexOf("const user = await session.account.get();")).toBeLessThan(login.indexOf("await setSessionCookie(secret);"));
  });
  it("SEC-18: the waiting session has its own cookie: httpOnly, same-site, short-lived, sent to one address only", () => {
    expect(SECOND_STEP_WAIT_SECONDS).toBe(600);
    expect(server).toContain("export const SECOND_STEP_COOKIE = \"dfrmms_second_step\";");
    expect(server).toContain("const SECOND_STEP_PATH = \"/api/auth/second-step\";");
    expect(server).toContain("httpOnly: true, sameSite: \"strict\" as const, secure: process.env.NODE_ENV === \"production\", path: SECOND_STEP_PATH");
    expect(server).toContain("{ ...pendingOptions, maxAge: SECOND_STEP_WAIT_SECONDS }");
    // It is not the session cookie: no page and no other address reads it.
    expect(read("lib/server/session.ts")).not.toContain("dfrmms_second_step");
  });
  it("SEC-18: the code is checked before the session cookie is set, and a request from another site is refused first", () => {
    expect(finish.indexOf("if (!isSameOrigin(request))")).toBeLessThan(finish.indexOf("finishSecondStep("));
    expect(finish.indexOf("finishSecondStep(")).toBeLessThan(finish.indexOf("await setSessionCookie(secret);"));
    expect(finish.match(/setSessionCookie\(/g)).toHaveLength(1);
    expect(finish).toContain("await clearPendingCookie();");
    expect(finish).toContain("await clearAttempts(user.email);");
  });
  it("SEC-18: who the account is comes from the identity service, and a wrong code counts as a failed sign-in of that account", () => {
    const fn = server.slice(server.indexOf("export async function finishSecondStep"), server.indexOf("function requireStaff"));
    expect(fn).toContain("const user = await adminServices().users.get({ userId: challenge.userId });");
    expect(fn).not.toMatch(/body\.(userId|email)|parsed\.data\.(userId|email)/);
    // Locked out: refused before the code is looked at.
    expect(fn.indexOf("if (isLockedOut(attempts))")).toBeLessThan(fn.indexOf("account.updateMFAChallenge("));
    expect(fn).toContain("const next = await recordFailedAttempt(user.email, attempts);");
    expect(fn).toContain("type: \"second-step-failed\"");
    expect(fn).toContain("if (!isWrongCode(err)) throw err;");
  });
  // Added on 2026-12-12: the server test of five wrong codes, run against the real service for the first time,
  // got "500" where the service itself had answered "too many requests".
  it("SEC-18: the service's own limit on codes is answered as \"too many attempts\"; it is not a wrong code and is not counted", () => {
    expect(isServiceLimit({ code: 429 })).toBe(true);
    expect(isServiceLimit({ type: "general_rate_limit_exceeded", code: 429 })).toBe(true);
    for (const other of [{ code: 400 }, { code: 401 }, { code: 500 }, { code: 503 }, { type: "user_invalid_token", code: 401 }, null, new Error("network")]) {
      expect(isServiceLimit(other)).toBe(false);
      expect(isWrongCode({ code: 429 })).toBe(false);
    }
    expect(SERVICE_LIMIT_MESSAGE).toBe("Too many attempts. Try again later.");
    // Looked at in each of the four places that ask the service about a code: twice at sign-in, once while switching on, once while switching off.
    const check = "if (isServiceLimit(err)) throw new HttpError(429, SERVICE_LIMIT_MESSAGE);";
    expect(server.split(check)).toHaveLength(5);
    const fn = server.slice(server.indexOf("export async function finishSecondStep"), server.indexOf("function requireStaff"));
    expect(fn.split(check)).toHaveLength(3);
    // Before "wrong code" is decided, so that the limit of the service never counts as a failed sign-in.
    expect(fn.lastIndexOf(check)).toBeLessThan(fn.indexOf("if (!isWrongCode(err)) throw err;"));
    expect(fn.lastIndexOf(check)).toBeLessThan(fn.indexOf("recordFailedAttempt("));
  });
  it("SEC-18: no code and no key is written to the log or kept by this system", () => {
    for (const file of ["lib/server/second-step.ts", "app/api/auth/second-step/route.ts", "app/api/auth/second-factor/route.ts", "app/api/staff/[id]/second-step/route.ts"]) {
      const code = codeOf(file);
      expect(code, file).not.toMatch(/console\.(log|error|warn)/);
      // What goes into a log line: fixed words, a choice between fixed words, or the administrator's reason.
      // Never the code, the key or a recovery code: with the quoted words taken out, only these names may be left.
      const details = code.split("\n").filter((line) => line.includes("detail: ")).map((line) => line.slice(line.indexOf("detail: ") + 8, line.lastIndexOf(" }")));
      for (const detail of details) {
        const names = detail.replace(/"[^"]*"/g, "").replace(/`[^`]*`/g, "").match(/[A-Za-z_][\w.]*/g) ?? [];
        for (const name of names) expect(["isLockedOut", "next", "withRecoveryCode", "parsed.data.reason"], `${file}: ${detail}`).toContain(name);
      }
      if (file === "lib/server/second-step.ts") expect(details.length).toBeGreaterThanOrEqual(6);
      // The one line with a number in it names the limit, nothing typed by a person.
      for (const template of code.match(/detail: `[^`]*`/g) ?? []) expect(template, file).toBe("detail: `Hourly limit of ${WRONG_CODES_PER_HOUR} wrong sign-in codes reached.`");
      // Nothing of it is stored in this system's own tables.
      expect(code, file).not.toMatch(/createRow|updateRow|upsertRow/);
    }
  });
  it("FR-06: switching on has three steps, and the second step goes on only after the recovery codes were made", () => {
    expect(server).toContain("export async function startSecondStep(");
    expect(server).toContain("export async function confirmSecondStepApp(");
    expect(server).toContain("export async function switchOnSecondStep(");
    const confirm = server.slice(server.indexOf("export async function confirmSecondStepApp("), server.indexOf("export async function switchOnSecondStep("));
    expect(confirm).toContain("account.updateMFAAuthenticator(");
    expect(confirm).toContain("createMFARecoveryCodes(");
    expect(confirm).not.toContain("updateMFA({");
    const on = server.slice(server.indexOf("export async function switchOnSecondStep("), server.indexOf("export async function switchOffSecondStep("));
    expect(on).toContain("if (!factors.totp) throw new HttpError(409");
    expect(on).toContain("users.updateMFA({ userId: caller.id, mfa: true });");
    expect(on).toContain("type: \"second-step-on\"");
  });
  it("SEC-18: switching one's own second step off needs a code; every action works on the caller's own account only", () => {
    const off = server.slice(server.indexOf("export async function switchOffSecondStep("), server.indexOf("const NOT_FOUND"));
    expect(off.indexOf("account.updateMFAChallenge(")).toBeLessThan(off.indexOf("users.updateMFA({ userId: caller.id, mfa: false });"));
    expect(off).toContain("type: \"second-step-off\"");
    const own = server.slice(server.indexOf("function requireStaff"), server.indexOf("const NOT_FOUND"));
    // The account is always the caller's: no ID from a request reaches these functions.
    expect(own.match(/userId: (\w+(\.\w+)?)/g)!.every((use) => use === "userId: caller.id")).toBe(true);
    const route = codeOf("app/api/auth/second-factor/route.ts");
    expect(route.match(/requireCaller\(request, SECOND_STEP_ROLES\)/g)).toHaveLength(2);
    expect(route).toContain("await underCodeLimit(guard.caller, request);");
  });
  it("SEC-18: the administrator's address is for administrators, answers only on or off, and logs who switched it off and why", () => {
    const route = codeOf("app/api/staff/[id]/second-step/route.ts");
    expect(route.match(/requireCaller\(request, \["admin"\]\)/g)).toHaveLength(2);
    const reset = server.slice(server.indexOf("export async function resetSecondStepOf("));
    expect(reset).toContain("const problem = resetProblem(actor, { id: staffId, role: profile.role });");
    expect(reset).toContain("type: \"second-step-reset\", outcome: \"ok\", actorId: actor.id, actorRole: actor.role, subjectId: staffId");
    expect(reset).toContain("detail: parsed.data.reason");
    const state = server.slice(server.indexOf("export async function secondStepOf("), server.indexOf("export async function resetSecondStepOf("));
    expect(state).toContain("return { on: user.mfa === true };");
    // A student, or an ID that is nobody: "not found".
    expect(server).toContain("if (!profile || !canUseSecondStep(profile.role)) throw new HttpError(404, NOT_FOUND);");
  });
  it("SEC-18: the four kinds of log line exist and have plain words", () => {
    for (const type of ["second-step-on", "second-step-off", "second-step-reset", "second-step-failed"] as const) {
      expect(SECURITY_EVENT_TYPES).toContain(type);
      expect(SECURITY_EVENT_LABEL[type].length).toBeGreaterThan(10);
    }
  });
});

describe("the pages of the second step", () => {
  it("FR-06: the first screen asks for the code in the same box and has a way back to the password", () => {
    const page = read("app/page.tsx");
    expect(page).toContain("if (answer.secondStep) {");
    expect(page).toContain("setPassword(\"\");");
    expect(page).toContain("await open((await finishSignIn(code)).user);");
    expect(page).toContain("autoComplete=\"one-time-code\"");
    expect(page).toContain("void cancelSignIn().catch(() => {});");
    expect(page).toContain("t(\"signin.code.back\")");
  });
  it("FR-06: My profile has the box for staff; switching off asks first, and the recovery codes must be confirmed as saved", () => {
    expect(read("app/profile/screen.tsx")).toContain("<SecondStepCard />");
    const card = read("components/SecondStepCard.tsx");
    expect(card).toContain("<ConfirmAsk");
    expect(card).toContain("question={t(\"secondStep.off.confirm\")}");
    expect(card).toContain("disabled={busy || !saved}");
    // The key and the codes are not put anywhere that outlives the page.
    expect(card).not.toMatch(/localStorage|sessionStorage|document\.cookie|console\./);
    expect(card).not.toMatch(/(text|bg|border|ring)-(red|blue|green|yellow|amber|indigo|sky|emerald|rose|orange|purple|pink|teal|cyan)-|#[0-9a-fA-F]{3,8}\b|dark:/);
  });
  it("SEC-18: the Staff page shows on or off and asks, with a reason, before the administrator switches it off", () => {
    expect(read("app/admin/staff/screen.tsx")).toContain("<StaffSecondStep key={p.id} staffId={p.id} name={p.name} />");
    const line = read("components/StaffSecondStep.tsx");
    expect(line).toContain("<ConfirmAsk");
    expect(line).toContain("disabled={reason.trim().length < 5}");
    expect(line).toContain("{on === true && !asking && (");
    expect(line).not.toMatch(/(text|bg|border|ring)-(red|blue|green|yellow|amber|indigo|sky|emerald|rose|orange|purple|pink|teal|cyan)-|#[0-9a-fA-F]{3,8}\b|dark:/);
  });
  it("NFR-09: every word of the second step exists in English and in Lithuanian", () => {
    const keys = (Object.keys(en) as (keyof typeof en)[]).filter((key) => key.startsWith("secondStep.") || key.startsWith("signin.code.") || key.startsWith("secondStep.staff."));
    expect(keys.length).toBe(45);
    for (const key of keys) {
      expect(lt[key], key).toBeTruthy();
      expect(lt[key], key).not.toBe(en[key]);
      // The same placeholders in both.
      expect((lt[key].match(/\{\w+\}/g) ?? []).sort(), key).toEqual((en[key].match(/\{\w+\}/g) ?? []).sort());
    }
  });
});
