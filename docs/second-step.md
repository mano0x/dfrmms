# A second step at staff sign-in (FR-06, SEC-18)

Written on 2026-12-09. Group F of the owner's order of 2026-12-07, item 26
("A second factor for staff sign-in."). Decision D116.

**State: built and unit-tested (23 unit tests). The server tests ran for
the first time on 12 December 2026 against the real identity service,
with made-up staff accounts (12 of 12 in the last run). The pages were
not opened in a browser. Published on 12 December 2026. Section 7 lists what
the runs showed and what is still not known.**

## 1. What it is

A member of staff (administrator, technician, warden, cleaner) can add a
second step to their sign-in: after the password, a six-digit code from an
app on their phone. A stolen password alone then opens nothing.

- It is **optional**. Nobody is forced to switch it on. (Forcing it for
  every administrator is in `docs/later.md`.)
- Students cannot have it.
- The code is the usual "time-based one-time password" (TOTP). Any
  authenticator app works. No SMS and no e-mail code.
- The work is done by **the identity service itself** (Appwrite's
  multi-factor sign-in). This system stores no key and no code: no new
  table, no new column, no new dependency.

## 2. Switching it on (My profile)

The box "Sign-in code" on the page `/profile`. Three steps:

1. "Set up": the server asks the identity service for a key and shows it,
   in groups of four characters, with a link that an app on the same
   device can open. There is no QR picture (`docs/later.md`).
2. The person types a code from the app. This proves that the app has the
   key. The server then makes the **recovery codes** and shows them once.
3. The person ticks "I have saved the recovery codes" and presses
   "Switch on". Only now is the second step on.

Until step 3 the sign-in is unchanged, so a person who stops half-way is
not locked out.

## 3. Signing in

1. Address and password, as before.
2. For an account with a second step the server does **not** set the
   session cookie. It answers `{ secondStep: true }` and nothing about the
   account. The session waits in its own cookie (`dfrmms_second_step`:
   httpOnly, same-site strict, 10 minutes, sent only to
   `/api/auth/second-step`).
3. The same box asks for the code. `POST /api/auth/second-step` checks it
   with the identity service. Only after a right code is the session
   cookie set.
4. A recovery code works in place of a code from the app, once.
5. "Back to the password" ends the waiting sign-in.

A wrong code counts as a failed sign-in of that account: after 5 failures
in 15 minutes the account is blocked for 15 minutes, as for wrong
passwords. Who the account is comes from the identity service, never from
the request.

## 4. Switching it off

- **Oneself:** on My profile, with a code and a confirm question.
- **A lost phone:** an administrator opens the person on the page Staff
  and presses "Switch off the sign-in code". A reason of at least five
  characters and a confirm question are required. The log keeps who did
  it, for whom and why. An administrator **cannot** do this for their own
  account.
- The page Staff shows for each person only "On" or "Off".

## 5. Rules on the server

| Rule | Where |
|---|---|
| Only staff roles; a student is refused | `requireCaller(request, SECOND_STEP_ROLES)` |
| Every action works on the caller's own account; no ID from a request | `lib/server/second-step.ts` |
| The administrator's address is for administrators; a student's ID is "not found" | `app/api/staff/[id]/second-step/route.ts` |
| Bodies are checked by Zod schemas: a code of a limited form, a reason of 5 to 200 characters | `lib/second-step.ts` |
| Ten wrong codes in an hour stop a signed-in person | `underCodeLimit` |
| The identity service's own limit on codes is answered "429, too many attempts"; it is not a wrong code and is not counted | `isServiceLimit` in `lib/second-step.ts`, used at the four places that ask the service about a code |
| A request from another site is refused | same-origin check |
| No code, key or recovery code is logged or stored | unit test "no code and no key is written to the log" |

Security event log: `second-step-on`, `second-step-off`,
`second-step-reset` (with the reason), `second-step-failed`.

## 6. Personal data

Nothing new is stored by this system. The identity service stores the key
of the app and the recovery codes with the account. The log lines hold the
account ID, the role and, for a reset, the administrator's reason
(`docs/personal-data.md`).

## 7. Checked on 12 December 2026, and not checked

The server tests ran for the first time on 12 December 2026, on the local
server against the live project (there is no test project yet), with
made-up staff accounts that the tests remove again. Result of the last
run: 12 of 12.

What the runs showed:

- A wrong code is refused with "401" and counted; the fifth blocks the
  sign-in of that account, and then the right password is refused too.
- **The identity service has a limit of its own.** After about ten code
  checks for one account within an hour it answers "too many requests".
  The server used to turn that answer into "500, something went wrong".
  Since 12 December it answers "429, Too many attempts. Try again later."
  and counts nothing. The exact number and period of the service were
  seen in the test only; they were not looked up in the service's
  documentation.
- For a staff member this means: about ten sign-ins with a code in an
  hour, then a wait. Not changeable from this system.
- The last test (five wrong codes) has a made-up account of its own,
  because the tests before it use up most of the first account's hour.

Still not checked:

- Whether the session that switched the second step on stays usable
  without a code right after.
- The pages in a browser: switching on would write to the live project,
  so it was not done there.
- The Lithuanian words are a draft, like all Lithuanian text.

## 8. Left out

A QR picture; forcing the second step for a role; a list of trusted
devices; codes by SMS or e-mail; a word in the in-app manual; asking for
the password again before switching on (an open, unattended session could
add somebody else's app; an administrator can switch it off again). All
in `docs/later.md`, section 18.

## 9. Files and tests

`lib/second-step.ts`, `lib/server/second-step.ts`,
`lib/server/signed-in.ts`, `lib/second-step-client.ts`,
`app/api/auth/second-step/route.ts`, `app/api/auth/second-factor/route.ts`,
`app/api/staff/[id]/second-step/route.ts`, `app/api/auth/login/route.ts`,
`components/SecondStepCard.tsx`, `components/StaffSecondStep.tsx`,
`app/page.tsx`, `app/profile/screen.tsx`, `app/admin/staff/screen.tsx`.

Unit tests: `tests/unit/second-step.test.ts` (23 tests). Server tests:
`tests/api/second-step.test.ts` (12 tests; first run on 12 December 2026,
12 of 12 in the last run).
