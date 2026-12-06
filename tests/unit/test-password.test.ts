import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { isTestAccount, newPassword, withNewValue } from "../../scripts/test-users-password.mjs";

/**
 * The script that gives all test accounts a new shared password
 * (scripts/test-users-password.mjs; docs/limitations.md, section 3). Only
 * its rules are tested here: these tests do not call the project, and the
 * script itself is run by the owner alone.
 */
const script = readFileSync("scripts/test-users-password.mjs", "utf8").replace(/\r\n/g, "\n");
/** The script without its comments, so that a word in an explanation is not taken for a call. */
const code = script.split("\n").filter((line) => !line.trim().startsWith("//")).join("\n");

describe("a new shared password for the test accounts", () => {
  it("only a test account is touched: the ID starts with test- and the address is dfrmms.test.<name>@example.com, both", () => {
    expect(isTestAccount({ $id: "test-admin", email: "dfrmms.test.admin@example.com" })).toBe(true);
    expect(isTestAccount({ $id: "test-roomless4", email: "dfrmms.test.roomless4@example.com" })).toBe(true);
    // One of the two is not enough.
    expect(isTestAccount({ $id: "test-admin", email: "somebody@example.org" })).toBe(false);
    expect(isTestAccount({ $id: "6afa1cbf000cec97cead", email: "dfrmms.test.admin@example.com" })).toBe(false);
    // The made-up students of the server tests are removed by the clean-up, not handled here.
    expect(isTestAccount({ $id: "test-x", email: "dfrmms.stutest.a@example.com" })).toBe(false);
    // An address that only starts or ends like one.
    expect(isTestAccount({ $id: "test-admin", email: "dfrmms.test.admin@example.com.evil.org" })).toBe(false);
    expect(isTestAccount({ $id: "test-admin", email: "x.dfrmms.test.admin@example.com" })).toBe(false);
    for (const nothing of [null, undefined, {}, { $id: "test-admin" }, { email: "dfrmms.test.admin@example.com" }]) expect(isTestAccount(nothing)).toBe(false);
  });

  it("the new password is long, random and safe as a value of the settings file", () => {
    const one = newPassword();
    expect(one).toMatch(/^[A-Za-z0-9_-]{32}$/);
    expect(newPassword()).not.toBe(one);
  });

  it("in the settings file only the one line changes; every other character and the line endings stay", () => {
    const before = "# settings\r\nAPPWRITE_API_KEY=abc\r\nTEST_USER_PASSWORD=old-one\r\nDATA_ENCRYPTION_KEY=k1:xyz=\r\n";
    expect(withNewValue(before, "TEST_USER_PASSWORD", "new-one")).toBe("# settings\r\nAPPWRITE_API_KEY=abc\r\nTEST_USER_PASSWORD=new-one\r\nDATA_ENCRYPTION_KEY=k1:xyz=\r\n");
    expect(withNewValue("A=1\nTEST_USER_PASSWORD=old\nB=2", "TEST_USER_PASSWORD", "new")).toBe("A=1\nTEST_USER_PASSWORD=new\nB=2");
    // A value is taken as it is, also when it holds signs that mean something in a replacement.
    expect(withNewValue("TEST_USER_PASSWORD=old", "TEST_USER_PASSWORD", "a$&b$1")).toBe("TEST_USER_PASSWORD=a$&b$1");
    // A name inside another name or inside a comment is not the line.
    expect(withNewValue("# TEST_USER_PASSWORD=x\nOLD_TEST_USER_PASSWORD=y\n", "TEST_USER_PASSWORD", "new")).toBeNull();
  });

  it("when the line is missing or there twice, nothing is written", () => {
    expect(withNewValue("A=1\nB=2\n", "TEST_USER_PASSWORD", "new")).toBeNull();
    expect(withNewValue("TEST_USER_PASSWORD=a\nTEST_USER_PASSWORD=b\n", "TEST_USER_PASSWORD", "new")).toBeNull();
    // The script checks this before it changes any account.
    expect(code.indexOf("withNewValue(envText, NAME, \"x\") === null")).toBeGreaterThan(0);
    expect(code.indexOf("withNewValue(envText, NAME, \"x\") === null")).toBeLessThan(code.indexOf("accounts.updatePassword("));
  });

  it("the script touches accounts only, changes nothing without the word --write, and never prints a password", () => {
    // What it calls on the service, all of it: no table, no file store.
    const calls = [...code.matchAll(/\baccounts\.(\w+)\(/g)].map((m) => m[1]).sort();
    expect([...new Set(calls)]).toEqual(["deleteSessions", "list", "updatePassword"]);
    expect(code).not.toMatch(/TablesDB|Storage|listRows|deleteRow|createRow|updateRow/);
    // Without --write it stops before the first change.
    expect(code).toContain("await main(process.argv.includes(\"--write\"));");
    expect(code.indexOf("if (!write) {")).toBeLessThan(code.indexOf("accounts.updatePassword("));
    // No message holds the password, old or new.
    for (const line of code.split("\n").filter((l) => /console\.(log|error)\(/.test(l))) expect(line, line).not.toMatch(/\$\{(password|oldPassword)\}|[(,]\s*(password|oldPassword)\s*[,)]/);
    // A copy of the settings file is kept before anything changes, and the file is written only after every account was changed.
    expect(code.indexOf("fs.copyFileSync(ENV_FILE, ENV_COPY)")).toBeLessThan(code.indexOf("accounts.updatePassword("));
    expect(code.indexOf("fs.writeFileSync(ENV_FILE")).toBeGreaterThan(code.indexOf("changed.push(userId)"));
  });
});
