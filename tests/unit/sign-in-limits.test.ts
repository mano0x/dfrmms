/**
 * Decision D119 (9 December 2026): the two limits that were missing.
 *   SEC-02: failed sign-ins are also counted per network address.
 *   SEC-13: requests for a password-reset e-mail have limits of their own.
 * The rules are pure functions in lib/auth-rules.ts. The last tests read the
 * two routes and check that the limits stand before the identity service is
 * asked anything.
 */
import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import {
  RESET_PER_ADDRESS, RESET_PER_EMAIL, SIGN_IN_PER_ADDRESS, SIGN_IN_PER_EMAIL, afterCounted, afterFailedAttempt,
  isLockedOut, isLoopbackAddress, lockoutMinutesLeft, networkBlockedMessage, resetLimitedMessage, resetRefusal,
  type AttemptState, type CountPolicy,
} from "../../lib/auth-rules";
import { countRowId } from "../../lib/server/throttle";

const start = new Date("2026-12-09T20:00:00Z");
const after = (minutes: number) => new Date(start.getTime() + minutes * 60 * 1000);

/** Count n events under a policy, one every `every` minutes, starting at `start`. */
function count(policy: CountPolicy, n: number, every = 0.1): AttemptState {
  let state: AttemptState | null = null;
  for (let i = 0; i < n; i++) state = afterCounted(state, policy, after(i * every));
  return state!;
}

const source = (file: string) => fs.readFileSync(path.join(process.cwd(), file), "utf8");

describe("failed sign-ins per network address (SEC-02, D119)", () => {
  it("SEC-02: 30 failed sign-ins in 15 minutes from one network address block it for 15 minutes; one e-mail address keeps its 5", () => {
    expect(SIGN_IN_PER_ADDRESS).toEqual({ max: 30, windowMinutes: 15, blockMinutes: 15 });
    expect(SIGN_IN_PER_EMAIL).toEqual({ max: 5, windowMinutes: 15, blockMinutes: 15 });
  });

  it("SEC-02: 29 failures from one network address do not block it, the 30th does", () => {
    const s29 = count(SIGN_IN_PER_ADDRESS, 29);
    expect(s29.failedCount).toBe(29);
    expect(isLockedOut(s29, after(3))).toBe(false);
    const s30 = afterCounted(s29, SIGN_IN_PER_ADDRESS, after(3));
    expect(isLockedOut(s30, after(3))).toBe(true);
    expect(lockoutMinutesLeft(s30, after(3))).toBe(15);
    expect(isLockedOut(s30, after(3 + 15))).toBe(false);
  });

  it("SEC-02: failures spread over more than 15 minutes start a new count and block nothing", () => {
    const slow = count(SIGN_IN_PER_ADDRESS, 60, 16);
    expect(slow.failedCount).toBe(1);
    expect(slow.lockedUntil).toBeNull();
  });

  it("SEC-02: the count per e-mail address works exactly as before", () => {
    let a: AttemptState | null = null;
    let b: AttemptState | null = null;
    for (let i = 0; i < 6; i++) {
      a = afterFailedAttempt(a, after(i));
      b = afterCounted(b, SIGN_IN_PER_EMAIL, after(i));
      expect(a).toEqual(b);
    }
    expect(isLockedOut(count(SIGN_IN_PER_EMAIL, 4), after(1))).toBe(false);
    expect(isLockedOut(count(SIGN_IN_PER_EMAIL, 5), after(1))).toBe(true);
  });

  it("SEC-02: the computer itself is not counted per network address, a public address is", () => {
    for (const a of ["127.0.0.1", "127.1.2.3", "::1", "::ffff:127.0.0.1", "localhost", " ::1 "]) expect(isLoopbackAddress(a)).toBe(true);
    for (const a of ["203.0.113.7", "2001:db8::1", "10.0.0.1", "::ffff:203.0.113.7", "1270.0.0.1"]) expect(isLoopbackAddress(a)).toBe(false);
  });

  it("SEC-02: the answer while a network address is blocked says how long to wait and nothing about any account", () => {
    expect(networkBlockedMessage(15)).toBe("Too many failed sign-ins from this network. Try again in 15 minutes.");
    expect(networkBlockedMessage(1)).toBe("Too many failed sign-ins from this network. Try again in 1 minute.");
    expect(networkBlockedMessage(15)).not.toMatch(/account|password|e-mail|email/i);
  });
});

describe("requests for a password-reset e-mail (SEC-13, D119)", () => {
  it("SEC-13: at most 3 reset requests an hour for one e-mail address and 10 from one network address", () => {
    expect(RESET_PER_EMAIL).toEqual({ max: 3, windowMinutes: 60, blockMinutes: 60 });
    expect(RESET_PER_ADDRESS).toEqual({ max: 10, windowMinutes: 60, blockMinutes: 60 });
  });

  it("SEC-13: the first three requests for one e-mail address pass and the fourth is refused, with the minutes to wait", () => {
    const passes: boolean[] = [];
    let state: AttemptState | null = null;
    for (let i = 0; i < 4; i++) {
      const now = after(i);
      const refused = resetRefusal(state, null, now);
      passes.push(refused === null);
      if (!refused) state = afterCounted(state, RESET_PER_EMAIL, now);
      else expect(refused).toMatchObject({ by: "email", minutes: 59 });
    }
    expect(passes).toEqual([true, true, true, false]);
    expect(resetRefusal(state, null, after(2 + 60))).toBeNull();
  });

  it("SEC-13: the eleventh request from one network address is refused, whatever addresses were asked for", () => {
    const fromAddress = count(RESET_PER_ADDRESS, 10, 1);
    expect(resetRefusal(null, count(RESET_PER_ADDRESS, 9, 1), after(9))).toBeNull();
    expect(resetRefusal(null, fromAddress, after(10))).toMatchObject({ by: "address", minutes: 59 });
  });

  it("SEC-13: when both limits hold the longer wait is given, and nothing counted means no refusal", () => {
    const email = count(RESET_PER_EMAIL, 3, 1); // blocked until minute 62
    const address = count(RESET_PER_ADDRESS, 10, 1); // blocked until minute 69
    expect(resetRefusal(email, address, after(20))).toMatchObject({ by: "address", minutes: 49 });
    expect(resetRefusal(email, null, after(20))).toMatchObject({ by: "email", minutes: 42 });
    expect(resetRefusal(null, null, after(20))).toBeNull();
  });

  it("SEC-13: the answer and the log line of a refusal hold no e-mail address and are the same for every address", () => {
    const email = resetRefusal(count(RESET_PER_EMAIL, 3, 1), null, after(3))!;
    const address = resetRefusal(null, count(RESET_PER_ADDRESS, 10, 1), after(10))!;
    expect(email.detail).toBe("Request for a reset link refused: at most 3 an hour for one e-mail address.");
    expect(address.detail).toBe("Request for a reset link refused: at most 10 an hour from one network address.");
    expect(resetLimitedMessage(59)).toBe("Too many requests for a reset link. Try again in 59 minutes.");
    for (const text of [email.detail, address.detail, resetLimitedMessage(1)]) expect(text).not.toMatch(/@/);
  });
});

describe("where the counts are kept, and the order in the routes (SEC-02, SEC-13, D119)", () => {
  it("SEC-02: a count row is named from its kind and a keyed hash, holds neither address, and is not kept without one", () => {
    const keyed = "a".repeat(32);
    const id = countRowId("sign-in-address", keyed)!;
    expect(id).toMatch(/^[0-9a-f]{32}$/);
    expect(id).not.toContain(keyed);
    expect(countRowId("reset-address", keyed)).not.toBe(id);
    expect(countRowId("reset-email", keyed)).not.toBe(id);
    expect(countRowId("sign-in-address", "b".repeat(32))).not.toBe(id);
    expect(countRowId("sign-in-address", null)).toBeNull();
  });

  it("SEC-02: the sign-in route checks the network address before the identity service and forgets only the count of the e-mail address", () => {
    const s = source("app/api/auth/login/route.ts");
    const check = s.indexOf("if (isLockedOut(fromAddress))");
    expect(check).toBeGreaterThan(0);
    expect(check).toBeLessThan(s.indexOf("createEmailPasswordSession"));
    expect(s).toContain('countRowId("sign-in-address", networkKey(request))');
    expect(s).toContain("recordCount(addressRow, fromAddress, SIGN_IN_PER_ADDRESS)");
    expect(s).toContain("await clearAttempts(email);");
    expect(s).not.toMatch(/clear[A-Za-z]*\(\s*addressRow/);
  });

  it("SEC-13: the reset route checks and counts both limits before it asks the identity service to send an e-mail", () => {
    const s = source("app/api/auth/recovery/route.ts");
    const send = s.indexOf("createRecovery(");
    for (const part of ["resetRefusal(forEmail, fromAddress)", "recordCount(emailRow, forEmail, RESET_PER_EMAIL)", "recordCount(addressRow, fromAddress, RESET_PER_ADDRESS)", 'type: "rate-limited"']) {
      const at = s.indexOf(part);
      expect(at, part).toBeGreaterThan(0);
      expect(at, part).toBeLessThan(send);
    }
    // The answer after a request that was not refused is still the same for every address.
    expect(s).toContain('ok({ message: "If that address has an account, a reset link has been sent to it." })');
  });
});
