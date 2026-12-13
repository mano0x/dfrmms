# AI use log

The faculty requires a declaration of AI use. This file records, for each
piece of work, what an AI tool produced and what the author must review and
verify personally. One entry per module or planning step, newest last.

The tool used throughout is Claude Code (Anthropic), working in the author's
repository at the author's instruction. The author decides the scope, answers
the design questions, approves each module and is responsible for the result.

Work done with the same tool before this log was started (the move to
Appwrite, neighbour notices, free-item sharing; commits up to `375141b`) is
not itemised here. It is visible in the Git history and must be covered by
the declaration as well.

## 2026-11-20 to 2026-11-21: baseline and build plan

**Module:** planning (section 3, steps 1 to 3 of the build brief).

**What the AI generated or changed**

- Ran the baseline checks and reported them.
- Wrote `docs/build-plan.md`, `docs/requirements.md` and this file.
- Created the local Git tag `appwrite-migration` and the branch
  `feature/dormitory-portal`.
- No application code was changed.

**What the author must review and verify**

- That the decisions in section 3 of the build plan are the ones the author
  actually made, and the open decisions in section 4 are answered by the
  author, not left to the tool.
- That the states in `docs/requirements.md` are true. The "Built" entries
  repeat the brief's own list; the "Partly" notes are the tool's reading of
  the code and should be checked against the files named in them.
- That the scope is agreed with the supervisor before it is presented as the
  thesis system.

## 2026-11-21: A1, clean-up and guard rails

**Module:** A1.

**What the AI generated or changed**

- Ran the checks that had to pass before anything was removed (structure
  check, health check, API tests) and recorded both API test runs, including
  the first one that failed with connection resets.
- Removed the Firebase client, rules, emulator tests and scripts, the
  migration scripts, the account-rename script, the unused backup page and
  the four Firebase packages.
- Applied `npm audit fix` (locked versions only).
- Rewrote `README.md`; wrote `.github/workflows/ci.yml`, `.gitleaks.toml`
  and `vercel.json`; added the `tp:*` commands and two entries in
  `.env.example`.
- Changed one comment in `lib/maintenance.ts` and one in `.gitignore`. No
  application behaviour was changed.

**What the author must review and verify**

- Read the new `README.md` against the code: every statement about the
  architecture should be something the author can point to in a file.
- After the first push, look at the CI run on GitHub. The workflow has not
  run yet; the secret scan in particular is untested and may need its
  settings adjusted.
- After the next deployment, check in the Vercel dashboard that the functions
  run in Frankfurt.
- Confirm that nothing still needed was removed: the tag
  `migration-scripts-final` holds the last state with the removed files.

## 2026-11-24: A2, reference data

**Module:** A2.

**What the AI generated or changed**

- Wrote the pure rules `lib/accommodation.ts` and the migration planner
  `lib/accommodation-migration.ts`, with their unit tests.
- Added five tables and four columns to `scripts/appwrite-setup.mjs`; ran
  the setup and the migration on the live project after the owner approved
  each step, and compared the data before and after.
- Wrote `scripts/reference-migrate.mjs`, `lib/server/accommodation.ts`, the
  routes under `app/api/accommodation`, `lib/rooms.ts` and the page
  `app/admin/accommodation/page.tsx`.
- Changed `lib/neighbour.ts`, `lib/sharing.ts` and their server modules so
  that access is decided by the dormitory ID; changed report creation, the
  sign-in routes and the user route to take the dormitory and room from the
  allocation.
- Changed `scripts/appwrite-test-users.mjs` (rooms for test residents, four
  residents without a room, an option that only adds missing accounts).
- Wrote `tests/api/accommodation.test.ts` (43 tests) and changed one test in
  `tests/api/auth.test.ts` and one in the migration planner's unit tests,
  both because the behaviour changed on purpose.
- Wrote `docs/accommodation.md` and `docs/data-inventory.md`.

**What the author must review and verify**

- The API tests were run on 2026-11-24 after the entry above was written:
  177 of 177 on the second full run. The build plan records every run,
  including the first ones that failed and why. Quote the counts from there.
- Read `allocationProblem` and `peakOccupancy` and work one example by
  hand (capacity 2, three stays), then compare with the unit test.
- Read `withLocks` and `allocate` in `lib/server/accommodation.ts` and
  explain in your own words why two simultaneous requests cannot both get
  the last place, and what the second count after the write is for.
- Check the table in section 8 of `docs/accommodation.md` against a search
  of the code for the old text columns.
- Decide the points listed as limitations: listings of a resident whose stay
  has ended, and whether a new resident must be given a room at creation.
- The six migrated rooms carry a placeholder type and capacity; they must be
  checked and saved on the page before real use.

## 2026-11-25: A3, shared server utilities

**Module:** A3.

**What the AI generated or changed**

- Wrote the pure rules `lib/security-events.ts`, `lib/rate-limit.ts`,
  `lib/paging.ts`, `lib/report-list.ts`, `lib/messages/en.ts` and the
  server modules `lib/server/events.ts`, `lib/server/limiter.ts`,
  `lib/server/crypto.ts`, `lib/server/jobs.ts`, with unit tests.
- Added two tables to `scripts/appwrite-setup.mjs` and ran the setup on the
  live project after the owner approved it (two runs: the first stopped on a
  mistake in the AI's index definitions).
- Added event logging to sign-in, sign-out, role and origin refusals,
  account creation, the sender lookup, allocations, reference data and limits.
- Put counting and writing of notices and free items under a lock, after the
  owner decided to keep "in any 24 hours".
- Changed `/api/reports` to filter, search and page on the server, and the
  three report pages to use it through `lib/useReportList.ts`.
- Wrote the routes `/api/security-events`, `/api/security-events/mine`,
  `/api/jobs/daily`, the page `/admin/events` and a section on the
  notifications page.
- Wrote `scripts/add-secrets.mjs` and ran it, at the owner's request, to put
  three generated secrets into `.env.local` without displaying them.
- Read Vercel's documentation on cron jobs and request headers on the day the
  daily job was written, through a helper that fetched the pages.
- Wrote four API test files (events, limits, report list, jobs) and
  `docs/platform.md`.
- Corrected three weaknesses that test runs exposed: a refusal waited for its
  log entry; the report counts failed the whole list when the connection
  dropped; the test clean-up missed accounts that tests create.

**What the author must review and verify**

- The daily job's API tests have not been run. Quote test counts only from
  the progress log of the build plan.
- Keep a copy of the three secrets outside the project, and set them in
  Vercel before the merge.
- Read `recordEvent` and explain when an entry is written with the change
  and when on its own, and what is lost in each case if the database fails.
- Read `oneAtATime` and explain why two requests cannot both pass a limit.
- Read `listReports` and show where a resident's list is cut down to their
  own reports, and why a filter cannot widen it.
- Work one encryption example by hand: which parts of the stored text are
  the key ID, the IV, the tag and the ciphertext, and what the context does.
- The log holds entries of the author's own accounts from the days of
  testing; they are real and were left in place.

## 2026-11-25: A4, navigation

**Module:** A4.

**What the AI generated or changed**

- Rewrote `components/SectionNav.tsx`: the links are in named groups, and
  technicians have the bar with their work queue and their notifications.

**What the author must review and verify**

- Open the application as each role and check that every link is where you
  expect it; the grouping is a design choice and easy to change.
- The bar only decides what is shown. Check in one route of your choice
  that the role is still checked on the server.

## 2026-11-25: B1, notifications about fault reports

**Module:** B1.

**What the AI generated or changed**

- Wrote `lib/report-notifications.ts` (who is told what) with 12 unit tests.
- Changed `lib/server/reports.ts` so that a new report and every change
  write their messages in the same transaction.
- Wrote `tests/api/report-notifications.test.ts` (10 tests) and extended the
  test clean-up to remove the messages and log entries that tests cause.
- Wrote `docs/fault-notifications.md`.

**What the author must review and verify**

- Read the table in section 2 of the module document against
  `notificationsForChanges`, row by row.
- Decide whether the wording of the messages suits the dormitory; it is the
  assistant's wording.
- During a test run the real administrator inbox briefly receives messages
  about test reports. They are removed afterwards; once a clean-up failed
  and they had to be removed by hand (recorded in the build plan).

## 2026-11-25: B2, the resident's answer after a repair

**Module:** B2.

**What the AI generated or changed**

- Wrote `lib/confirmation.ts` (who may answer, the rating, the limit of
  three, the seven days) with 16 unit tests.
- Extended `scripts/appwrite-setup.mjs` so that it can add values to a list
  column (decision D33) and added four columns to `fault_reports`; the
  owner approved the check output before the setup ran.
- Added `confirmRepair`, `reportNotFixed` and `closeUnanswered` to
  `lib/server/reports.ts`, two actions to the report route and a third task
  to the daily job.
- Wrote `components/RepairAnswer.tsx` and showed the rating in the
  administrator's dialog.
- Wrote `tests/api/confirmation.test.ts` (22 tests) and
  `docs/repair-confirmation.md`.

**What the AI got wrong and how it was found**

- The first design would have closed three real reports that had been
  "resolved" for months. Found by reading the live data before writing the
  job; the rule now needs a stored time of resolving.
- The rating was first written into the history note, which all staff can
  read. Found in the self-review and removed.
- A resident answering after the seven days got a general refusal. Found by
  an API test; the code was corrected, not the test.

**What the author must review and verify**

- Read `effectiveStatus` and `autoCloseAt` and explain in your own words
  why no job is needed for the report to count as closed.
- Decide whether seven days and three times suit the dormitory; both are
  the assistant's proposals (constants in `lib/confirmation.ts`).
- The API tests passed file by file, not in one run, because the connection
  to Appwrite broke several runs. Repeat `npm run test:api` on a stable
  connection before relying on the result.
- Try the answer box yourself once; the assistant's browser check used one
  test report and is described in the build plan.

## 2026-11-28: B3, the technician's visit and the one-time code

**Module:** B3.

**What the AI generated or changed**

- Proposed the workflow with the new status "assigned" (decisions D35 to
  D38 in the build plan; D35 was the owner's choice between two options).
- Wrote `lib/visit.ts` (rules) and `lib/server/visit-code.ts` (making and
  hashing a code) with 35 unit tests, and changed the status rules in
  `lib/maintenance.ts` and `lib/access.ts`.
- Added the table `visit_codes`, four columns and six list values to the
  setup script; the owner approved the check output before the setup ran.
- Wrote `lib/server/visits.ts`, the route `/api/reports/[id]/visit-code`
  and four actions on the report route; changed assignment, "not fixed",
  the counts, the messages and the daily job for the new status.
- Wrote three components and changed the three report pages.
- Wrote `tests/api/visits.test.ts` (44 tests) and changed four older API
  test files and two older unit test files on purpose, because behaviour
  changed (an assigned report is no longer "in progress").
- Wrote `docs/visit-verification.md`.

**What the AI got wrong and how it was found**

- One unit test failed on its first run because of the test's own value;
  the test value was changed, not the code.
- One older API test was missed when the others were changed for the new
  status. Found by the full test run and corrected.
- A cancelled code was first refused with the words "too many wrong
  attempts". Found while writing the API test for reassignment; the wording
  now fits both cases.

**What the author must review and verify**

- Read `judgeAttempt` and `verifyVisit` together and explain why a sixth
  guess fails even with the right code, and why two guesses at the same
  moment cannot both be the fifth.
- Explain in your own words why the code is stored as a keyed hash.
- Decide whether D37 and D38 suit the dormitory: nobody sets "in progress"
  by hand; entry in absence is asked per report and means "no" if left out.
- The limits (10 minutes, 5 guesses, 3 codes an hour, 3 "no access" a day)
  come from the brief or are the assistant's proposals; they are constants.
- The API tests passed in two runs, not in one (build plan, 2026-11-28).
  Repeat `npm run test:api` on a stable connection before relying on it.
- Try all four ways in yourself, with test accounts, before the defence.

## 2026-11-28: B4, abuse limits and photo hardening

**Module:** B4.

**What the AI generated or changed**

- Wrote `lib/abuse-limits.ts` (limits, and when an upload may be removed),
  `lib/server/image.ts` (re-encoding with `sharp`) and
  `lib/server/uploads.ts` (one upload function for both buckets, and the
  clean-up), with 17 unit tests.
- Added the report limit to `createReport` and two tasks to the daily job.
- Gave the setup script one narrow action on an existing bucket (D40).
- Wrote `tests/api/abuse-limits.test.ts` (19 tests) and
  `docs/abuse-limits.md`; changed two older API test files that had used
  the first bytes of a PNG as a picture.

**What the owner decided**

- The numbers of the limits and the rule for emergencies (D39), and the
  removal of the bucket permission (D40). The AI proposed options.

**What the author must review and verify**

- Read `reencode` and explain why no metadata survives it, and why this is
  done on the server although the browser already resizes the photo.
- Read the unit test that builds a photo with a GPS position: it is the
  evidence for SEC-08.
- Read `removeUnattachedUploads` and `mayRemoveUpload`: this is the only
  code that deletes files. Check that a failed lookup keeps the file.
- The API tests passed in two runs, not in one (build plan, 2026-11-28).

## 2026-11-28: correction of the session check

**Module:** none (decision D41, between B4 and B5).

**What the AI generated or changed**

- Wrote `lib/session-rules.ts` with 9 unit tests, and changed
  `lib/server/session.ts`, the routes `/api/auth/me` and
  `/api/auth/logout`, and `lib/AuthContext.tsx`.

**How the problem was found**

- Two full API test runs each had one signed-in test account answered "not
  signed in". The AI read the session check and saw that any failure was
  answered that way and nothing was logged. That this caused the two answers
  is likely, not proven.

**What the author must review and verify**

- Read `classifyLookupError`: which answers count as "not signed in" is a
  security decision. Check that no failure can ever produce a caller.
- The 503 answer was not seen through the running application.

## 2026-11-28: B5, location of a fault

**Module:** B5.

**What the AI generated or changed**

- Wrote `lib/fault-location.ts` with 8 unit tests and added its two fields
  to the report form's schema.
- Changed `lib/server/reports.ts` (what is stored), `lib/server/visits.ts`
  (the shared-area way of B3 now has a real value) and the wording of the
  messages to staff.
- Wrote `components/LocationChoice.tsx` and changed the three report pages
  and the three visit components.
- Wrote `tests/api/fault-location.test.ts` (15 tests) and
  `docs/fault-location.md`.

**What the AI decided without the owner (D42)**

- No field for floor or wing; no shared view of reports for residents; the
  reporter's room stays on the report; unknown values count as a room.
  These were told to the owner before the code was written.

**What the author must review and verify**

- Read `isSharedArea` and `visitOf`: together they decide when a
  technician needs no code. Check that nothing in a request can change it.
- Decide whether duplicates of shared-area reports are acceptable.
- The API tests of this module had not been run when this entry was
  written. Do not rely on them until the build plan records a run.

## 2026-11-28: U0, plain words

**Module:** U0 (FR-UX-20, 23, 24, 25 of the owner's add-ons).

**What the AI generated or changed**

- Wrote `lib/plain-words.ts` with 27 unit tests, about 120 text keys in
  `lib/messages/en.ts`, and the page `/help`.
- Wrote `lib/messages/lt.ts`: a Lithuanian draft of the same keys.
- Replaced "administrator" by "dormitory office" in what residents read:
  pages, history, notifications, refusals.
- Changed the texts of every empty list.
- Wrote `docs/plain-words.md`.

**What the AI decided under D43 (recorded as D46)**

- Which readers get which words; that a passed target is called late; that
  Help text is SAMPLE and not yet editable on a page.

**What the author must review and verify**

- Every word a resident reads is a choice. Read the table in section 2 of
  the module document and change any word you do not like.
- The Help answers and all Lithuanian text were written by the AI. The
  Lithuanian text has not been read by a native speaker and must not be
  described as reviewed.
- The API tests had not been run since this change when this entry was
  written.

## 2026-11-28: U8, the administrator's main page

**Module:** U8 (FR-UX-10 and FR-UX-26 to 35 of the owner's add-ons).

**What the AI generated or changed**

- Wrote `lib/admin-today.ts` with 17 unit tests.
- Added the counts for the page and two filters to the report list on the
  server, with 13 API tests.
- Rewrote `app/admin/page.tsx` and moved users to `app/admin/users/page.tsx`.
- Made the API tests clean up after a failed run (`scripts/test-cleanup.mjs`,
  `scripts/run-api-tests.mjs`), after the owner saw test rows in the list.
- Wrote `docs/admin-main-page.md`.

**What the AI decided under D43 (recorded as D47 and D48)**

- What "New" counts, the order of the modules, the views of the list, and
  what makes a row stand out. The owner was asked the first two and gave no
  preference.

**What the author must review and verify**

- Open the page with real data and check that the first sentence and the
  four numbers say what you expect; each number is defined in section 2 of
  the module document.
- The confirmation step prevents mistakes; it is not what protects the
  data. Be able to say where the real check is (`lib/access.ts`, on the
  server).
- The API tests of this module had not been run when this entry was
  written.

## 2026-11-29: the upgrade document and the new order of work

**Module:** none (planning). No code was changed.

**What happened**

- On 2026-11-28 the owner gave a new document, "DFRMMS upgrade" (five
  roles, eleven phases). Its text was written with the help of another AI
  assistant that did not know this site.
- The AI saved it word for word (`docs/dfrmms-upgrade.md`), read the site
  against it, and reported what exists, what is missing and what does not
  fit decisions already made (visit code, who may close a report,
  passwords, languages).
- On 2026-11-29 the owner answered: earlier decisions win; a shorter
  order (U8, Phases 1 to 5 and 7, then the threat model, the privacy
  notice and the user guides); Phases 6, 8, 9 and 10 parked.

**What the AI generated or changed**

- `docs/dfrmms-upgrade.md` (the owner's two messages, unchanged),
  `docs/dfrmms-progress.md` (the checklist and the plan for Phase 1),
  decisions D49 to D57 and the note at the top of `docs/build-plan.md`.
- The branch `dfrmms-upgrade`, made from `feature/dormitory-portal`.

**What the AI decided under D43 (recorded as D57)**

- Which items of the earlier plan are built inside which new phase, and
  which are parked.
- That the one sign-in box and the language switch belong to Phase 1, and
  that the warden sees no reports before Phase 5.

**What the author must review and verify**

- Read the list "Parked" in `docs/dfrmms-progress.md`: it holds items you
  asked for earlier. Say so if one of them should be built after all.
- The claim "the bug was not found in the real site" rests on reading the
  code, not on a click test.

## 2026-11-29: Phase 1 of the upgrade, foundations

**Module:** Phase 1 (FR-RO-01 to 06, FR-SET-01, FR-SEED-01, FR-UX-01, 02, 04).

**What the AI generated or changed**

- New: `lib/roles.ts`, `lib/settings.ts`, `lib/locale.ts`,
  `lib/LanguageContext.tsx`, `lib/seed-plan.ts`, `lib/server/wardens.ts`,
  `lib/server/page-guard.ts`, `components/LanguageSwitch.tsx`,
  `components/SessionTrouble.tsx`, `app/warden/`, `scripts/seed-demo.mjs`,
  five unit test files, `tests/api/roles.test.ts`, `docs/roles.md`.
- Changed: the first screen (`app/page.tsx`) is now the one sign-in box;
  `app/login/page.tsx` forwards to it; every page of a role was renamed
  to `screen.tsx` and got a small server part `page.tsx`; the frame and
  the tabs (`components/ui.tsx`, `components/SectionNav.tsx`); sign-in,
  "who am I" and user creation on the server; the report list's scope;
  the two text files (about 90 new texts each); the setup and test-user
  scripts (prepared, not run).
- All Lithuanian text was written by the AI and is an unchecked draft.

**What the AI decided under D43 (recorded as D57, and in `docs/roles.md`)**

- The warden's dormitory is one field on the profile row
  (`wardenDormitoryId`), and the browser is given the name only.
- The role check of a page is in the page itself, following the Next.js 16
  documentation, not in a layout or the proxy.
- A role sent at sign-in is ignored instead of refused.
- The grey text colour was darkened (`#737373` to `#6b6b6b`) and the
  shared controls made 44 px tall, for the rules of Part 2.
- The seed creates no administrator and no fault reports.

**What the author must review and verify**

- Read `lib/roles.ts` (120 lines): it is the whole rule of who may open
  what. Be able to explain `mayOpen` and why an unknown path is refused.
- Know which behaviour changed on purpose: a wrong role chosen at sign-in
  is no longer an error, because there is nothing to choose.
- The server tests of this phase had not been run when this entry was
  written. They were run later the same day: 375 of 375 in one run
  (`docs/dfrmms-progress.md`, log).
- The Lithuanian text needs a native reader before real use.


## 2026-11-29: Phase 2 of the upgrade, rooms and beds

**Module:** Phase 2 (FR-BED-01 to FR-BED-12).

**What the AI generated or changed**

- New: `lib/bed-plan.ts`, `lib/beds.ts`, `components/RoomsBoard.tsx`,
  `scripts/beds-create.mjs`, the routes `rooms/range` and `beds/[id]`,
  `tests/unit/beds.test.ts` (57), `tests/api/beds.test.ts` (31, not run),
  `docs/rooms-and-beds.md`.
- Changed: `lib/accommodation.ts` (room status and facts, a bed on a stay,
  the range input), `lib/server/accommodation.ts` (rooms and beds written
  together, giving and blocking a bed, ranges, the marks for faults), the
  Rooms tab of `app/admin/accommodation/screen.tsx`, the setup script
  (prepared, not run), about 95 texts in each language file.
- All Lithuanian text was written by the AI and is an unchecked draft.

**What the owner decided:** beds are chosen by hand (D58).

**What the AI decided under D43 and D49 (recorded as D59 and D60)**

- Beds come from the number of places; the fixed room types of the upgrade
  document are not introduced, because room types as rows were decided
  earlier.
- A bed is never deleted, only retired; its state is worked out, not stored.
- Only the Rooms tab is in both languages in this phase.

**What the author must review and verify**

- Be able to explain why one bed cannot get two residents: the lock of the
  room in `assignBed`, and the server test that sends two requests at once.
- Check the numbers on the page against your own count of rooms and beds
  once the beds exist.
- The server tests of this phase had not been run when this entry was
  written. They were run later the same day: 406 of 406 in one run
  (`docs/dfrmms-progress.md`, log).


## 2026-11-29: the owner's prototype, and the Rooms pages rebuilt after it

**Module:** correction of Phase 2 (layout), decision D62.

**What happened**

- The AI had built the administrator's pages from the words of the upgrade
  document, because no pictures were in the project. When the owner looked
  at them, they were not what was wanted. The owner then sent a prototype:
  one HTML file and one picture for each of 16 pages, with a read-me. It
  was made outside this project.
- The AI read the pictures and the HTML as data, rebuilt the Rooms page and
  added the page "Add room" after them, made the tab bar a plain row in
  the prototype's order, and compared the result with the pictures in a
  browser.

**What the AI generated or changed**

- `components/RoomsBoard.tsx` (the board rewritten, the room dialog kept),
  `app/admin/accommodation/add/` (new), `app/admin/accommodation/screen.tsx`,
  `components/SectionNav.tsx`, `components/ui.tsx`, `lib/roles.ts`,
  `lib/beds.ts` (reports in 60 days, the usual number of beds of a type,
  the order of types), `lib/server/accommodation.ts`, about 65 texts in each
  language file, 8 new unit tests and several changed on purpose.

**What the AI decided under D43 and D49 (recorded in D62)**

- Where the prototype and an earlier decision disagree, the earlier one
  stays: no orange, room types as managed rows, 1 to 12 beds, the name
  "Fault reports".
- The prototype is not committed, because a demo row carries the owner's
  own name and the repository is public.

**What the author must review and verify**

- Look at the two pages beside the two pictures and say what still differs.
- Say whether the orange of the prototype is wanted after all; today the
  rule "black and white only" decides.
- The server tests were not run again after this rebuild.

## 2026-11-29: Phase 3 of the upgrade, students and profiles

**Module:** Phase 3 (FR-STU-01 to FR-STU-14), decisions D54, D61, D62, D63.

**What happened**

- The owner answered one question ("Show with a reason", D61) and later
  said "Yes, continue". The AI wrote the phase after the three pictures of
  the owner's prototype.
- Before testing, the AI read its own server code again as a reviewer and
  found three faults in it: no hourly limit on the routes that create
  something; a look at contact details that would still have been answered
  if its log entry could not be saved (the code comment claimed the
  opposite); a move that did not count towards the limit for new stays. All
  three were corrected and given unit tests.
- In the browser the AI found two more: a link lower than 44 px, and two
  tab groups with the same key.

**What the AI generated or changed**

- New: `lib/students.ts`, `lib/server/students.ts`, `lib/students-client.ts`,
  the routes `app/api/students` (four files), `app/api/profile`,
  `app/api/auth/password`, the pages `app/admin/students` (list, add, one
  student), `app/student/profile`, `app/change-password`,
  `tests/unit/students.test.ts` (48 tests), `tests/api/students.test.ts`
  (58 tests), `docs/students-and-profiles.md`.
- Changed: `lib/server/session.ts` and `lib/server/page-guard.ts` (the mark
  for a starting password), `lib/server/accommodation.ts` (`moveResident`),
  `lib/roles.ts` (two tabs), `lib/security-events.ts` (five kinds of entry),
  `lib/settings.ts` (three limits), `app/api/users/route.ts`, the sign-in
  page, `components/SectionNav.tsx`, both language files (203 texts each),
  `scripts/appwrite-setup.mjs` and `lib/appwrite/config.ts` (14 additions,
  not applied).
- Four older tests changed on purpose, each with a comment (the tab lists,
  one line of the sign-in page, the labels of a new account in two server
  test files).

**What the AI decided under D43 and D49 (recorded in D63)**

- Fifteen choices, listed in D63. The ones with the most weight: the mark
  is a label checked in `requireCaller()`; a student may be added without a
  room; notes cannot be edited; the three limits and their numbers; no
  "Edit" for an existing student because the prototype has none.

**What the author must review and verify**

- The server tests have not been run. Until they are, "refused" and "works"
  for the new routes are claims of the unit tests and of reading the code.
- The 14 database additions: read the output of `npm run appwrite:check`
  before saying yes.
- D63, especially points 6, 13 and 15, and the limits' numbers.
- The Lithuanian text of the five new pages is a draft by the AI.
- The wording about the emergency contact as data of a third person must
  be checked when the privacy notice is written.
- Be able to explain: why the mark is a label, why the current password is
  asked again, why the log entry is written before the answer, why a move
  starts tomorrow, what the limit on looks does and does not prevent.

## 2026-11-29: the administrator's header and tabs after the prototype (D64, Step 1)

**Module:** decision D64, Step 1 (FR-ADM-01 to FR-ADM-05).

**What happened**

- The owner decided to give the administrator's part the look of the
  prototype first and to fill the sections phase by phase afterwards. The
  AI was asked for a plan and for anything that was a bad idea. It named
  three cautions: three tabs may still say "Not built yet" at the defence;
  "Notices" and "Neighbour notices" sound alike; a phone header has no
  room for five controls. The owner said "OK, build Step 1".

**What the AI generated or changed**

- `lib/roles.ts` (the administrator's tabs, the planned sections, the
  "More" menu, the bell), `lib/settings.ts` (one setting),
  `components/SectionNav.tsx` (rewritten), `components/NotificationBell.tsx`,
  `components/NotBuiltScreen.tsx`, `lib/useUnread.ts`, the header in
  `components/ui.tsx`, five pages under `app/admin`, 21 texts in each
  language file, 17 new unit tests and one older test changed on purpose.

**What the AI decided under D43 (recorded in D64)**

- Help moves into the "More" menu on a phone. The open tab is scrolled
  into sight in the administrator's row. One setting hides the tabs of
  unbuilt sections. The texts of the five pages are short summaries of the
  owner's own upgrade document; nothing was invented.

**What went wrong and was corrected**

- The development server did not notice four of the five new page files,
  which a script had written in one go, and answered "not found". The
  files were written again one by one; all five then answered.

**What the author must review and verify**

- Whether the three parked tabs are shown at the defence
  (`showPlannedSections`).
- The Lithuanian names of the tabs and the texts of the five pages.
- The server tests for the five pages have not been run.
- Be able to explain: why the list of the menu is outside the scrolling
  strip, and why a "Not built yet" page still checks the role on the
  server.

## 2026-11-30: the reports queue after the prototype (D64, Step 2)

**Module:** decision D64, Step 2 (FR-ADM-06 to FR-ADM-10), choices D65.

**What happened**

- The owner asked for the administrator's page of fault reports to follow
  the prototype, with only functions that work today, and approved the
  AI's plan. The AI rebuilt the page and added three words to the server's
  list of reports (dormitory, category, order). The database was not
  changed.
- The AI told the owner beforehand that the request was not only a matter
  of look: filtering and sorting had to be done on the server to be true
  for more than one page.

**What the AI generated or changed**

- New: `components/QueueReport.tsx`, `lib/queue-words.ts`, `lib/useWide.ts`,
  `tests/unit/reports-queue.test.ts` (28 tests), `docs/reports-queue.md`.
- Rewritten: `app/admin/screen.tsx`.
- Changed: `lib/report-list.ts` (orders, two filters, which priorities a
  page reads), `lib/server/reports.ts` (the orders, the two filters, one
  more count), `lib/admin-today.ts` (six cards, views, the sentence and
  the waiting time as keys, the due time, the place in parts),
  `lib/useReportList.ts` (one more value), 132 texts in each language file,
  `tests/unit/admin-today.test.ts` (the test of the four cards changed on
  purpose into the test of the six), nine server tests added to
  `tests/api/report-list.test.ts`.

**What the AI decided under D43 (recorded in D65)**

- Ten choices, listed in D65. The ones with the most weight: sorting by
  urgency without a new column, by reading one priority after the other;
  one status list that also holds the kinds the cards count; the panel
  from 1280 px.

**What went wrong and was corrected**

- Three new tests were wrong, not the code: two expected a shared area
  without a name to count as shared, and one looked for the word "export"
  and found it in the code's own `export` lines. A fourth, about "merge",
  matched "Emergencies". All four were corrected in the tests.
- The rebuild had dropped "waiting 3 days", a requirement of module U8.
  The AI noticed it when writing the document and put it into the panel.

**What the author must review and verify**

- The server tests have not been run. The new orders and filters were
  tried by hand in a browser on four real reports only.
- "Yes, change it" was not pressed in the browser, because the reports
  there are real. The three changes use the server routes that existed
  before.
- D65, especially points 3 and 4.
- The Lithuanian words of the page are a draft.
- Be able to explain: why sorting is done on the server; how "most urgent
  first" works without a number column and what its weak spot is; why the
  cards and the status list are one setting.

## 2026-11-30: the server tests of Phase 3 and of the reports queue

**Module:** Phase 3, D64 Steps 1 and 2 (testing).

**What happened**

- The owner wrote "just update these changes". The AI did not take this
  as the word to put the work on the real website. It said that everything
  was already saved on GitHub and asked what should happen; the owner chose
  to run the server tests first.
- The new tests failed three times before they passed. Each time the AI
  looked for the cause before changing anything, and each time the cause
  was in a test it had written, not in the application.

**What went wrong and was corrected**

- A test helper had the administrator's session as its default. Passing
  `undefined` for "nobody is signed in" therefore meant "the administrator".
  Six checks of "not signed in" ran as the administrator, changed the
  made-up students, and 24 tests failed. A named constant for "nobody"
  replaced `undefined`.
- A test looked for three digits of a telephone number in its encrypted
  form. The encrypted form looks random and can hold any three characters
  by chance; it did. The AI first checked how the value is encrypted
  (AES-256-GCM, a fresh random start each time) and then replaced the check
  by one that cannot fail by chance.
- A test of the order of the list assumed four reports kept the times they
  were submitted at. An older test of the same file moves two of them.
- After the full run passed and its clean-up reported "nothing was left
  behind", the AI read the project again on its own and found one made-up
  sign-in account. The clean-up had hidden a failed removal. Both the
  clean-up script and the test were corrected, and the account was removed.

**What the AI generated or changed**

- `tests/api/students.test.ts`, `tests/api/report-list.test.ts`,
  `scripts/test-cleanup.mjs`. No file of the application.

**What the author must review and verify**

- "All tests pass" came after three failed runs. The record of those runs
  is in `docs/dfrmms-progress.md`; do not present it as a first-time pass.
- A message "nothing was left behind" from a script is a claim of that
  script. The separate read is what found the account.
- The test accounts live in the same project as the real ones. A second
  project only for tests would end this kind of risk (open point O2).

## 2026-11-30: merge into main and deployment

**Module:** deployment (decision D56: only with the owner's word).

**What happened**

- After the server tests passed, the AI named the four secrets the live
  site needs and said that only the owner can add them in Vercel. The owner
  answered "Yes, merge now" to the question whether they were there.
- Before merging, the AI added to the health page whether each of the four
  secrets is present, because nothing else could show it from outside.
- The AI fast-forwarded `main` (no force) and waited for the deployment.
  For nine minutes it asked `dfrmms.space`, which only redirects to
  `www.dfrmms.space`, and so saw "old version" although the new one was
  live. Following the redirect showed the new version, and that **all four
  secrets are missing**.

**What the author must do**

- Add the four secrets in Vercel for Production, with the same values as
  in `.env.local`, and deploy again. Then read
  `https://www.dfrmms.space/api/health`: each must say "set".
- Sign in on the live site with the administrator's account and look at
  the three pages that changed most: Reports queue, Students, Rooms.

**What the author must be able to say**

- The site went live with four settings missing. The assistant had warned
  about it and built the check that showed it; the owner chose to merge.
  Core functions worked; the parts that need a secret failed closed (they
  refused, they did not run without protection).

## 2026-12-01: the four secrets added to the deployment

**Module:** deployment.

**What happened**

- The owner asked for help and then asked which values to give. The AI did
  not write a value into the chat. It checked, without printing anything of
  them, that `.env.local` holds one clean value for each of the four names,
  and gave one command per name that copies that value to the clipboard.
  The owner pasted them in Vercel and deployed again.
- The AI read the health page: all four say "set".

**What the author must check**

- "set" means present. That the values equal those on the development
  computer follows from how they were copied, not from the health page.
- Sign in on the live site and try the two things that need a secret:
  save a telephone number on a made-up student, and start a visit with a
  code.
- The daily job now runs every night. Its line in the security events of
  the next morning says what it closed and removed.

## 2026-12-01: approval of Phase 3, "Edit details", plan for Phase 4

**Module:** students and profiles (FR-STU-15); planning of Phase 4.

**What the AI did**

- Asked the three questions that were open before Phase 4, each as a
  situation with two options and a recommendation. The author chose.
- Wrote "Edit details": the rule (`lib/students.ts`), the server function
  (`updateStudent` in `lib/server/students.ts`), the action of the route,
  the form on the student's page in both languages, 11 unit tests and 7
  server tests.
- Decided by itself, under D43, and told the author (D67): which three
  fields; that a student ID cannot be removed; that the log names the
  fields and not the values; that "Reviewed" and "Waiting for parts" move
  to Phase 5.
- Read the upgrade document and the code for Phase 4 and wrote a plan in
  four steps, with a warning about its size.

**What the author must check**

- The server tests of "Edit details" have **not been run**. Until they are,
  "an ID that is taken is refused" and "the name is in both places" rest on
  unit tests that read the code, and on the AI's reading.
- The Lithuanian words of the form are a draft (D44).
- Whether Phase 4 as planned is what the author wants, before any of it is
  built. The plan adds two tables and new personal data (messages).

**What the author must be able to explain**

- Why the name is saved in two places and what happens when the second
  save fails (section 7 and the last question of
  `docs/students-and-profiles.md`).
- Why the log holds "Changed: name" and not the names.

## 2026-12-01: Phase 4, Step A - the student's report form

**Module:** the report form (FR-REP-01 to FR-REP-08), `docs/report-form.md`.

**What the AI did**

- Ran the server tests of the Students file after the author's word
  (65 of 65) and read the project back with a script of its own that
  prints numbers only.
- Wrote the rules of the form (`lib/report-form.ts`), the third place
  "my bed area" (`lib/fault-location.ts`), the server part that reads the
  bed from the student's stay, two components, 74 texts in each language,
  the new layout of the form, 28 unit tests and 10 server tests.
- Kept an older function as it was, after a first version changed its
  result and made one older test fail; a separate small function was added
  in its place, so no older test was changed.
- Decided by itself, under D43, the eight points of D68.

**What the author must check**

- **The wording of the examples** on the three urgency cards. They are the
  AI's and shape how students classify a fault. The office may want other
  examples.
- **The times of the first reaction** are placeholders. The author must
  decide them or keep the words "SAMPLE value".
- The Lithuanian text is a draft (D44).
- The server tests of this step have not been run, and the three additions
  to the database are not made. Until then "the server stores the bed
  letter" rests on unit tests that read the code.

**What the author must be able to explain**

- Why the room and the bed are never taken from the form (section 4 of the
  module document).
- Why nothing is chosen in advance for category and urgency.
- Why a fault at the bed follows the rules for the room.

## 2026-12-01: the database additions of Phase 4, Step A

**Module:** the report form (`docs/report-form.md`, section 8).

**What happened**

- The AI showed the output of the read-only check (3 missing) and the
  project ID, and asked. The author answered "Yes, add them".
- The AI ran `npm run appwrite:setup` (3 created), ran the check again
  (none missing) and read the three columns and the existing reports back
  with a script of its own that prints definitions and counts only.

**What the author must be able to say**

- What was added: one optional text column and three values in two lists.
  Nothing was removed, and the six existing reports were not changed.
- The server tests of the form are still not run.

## 2026-12-01: all server tests after Step A of Phase 4

**Module:** testing.

**What happened**

- With the author's word the AI ran all nineteen files of server tests.
  Seventeen passed (444 tests). Two did not start because their set-up
  failed. The AI read the server's log before judging: one sign-in had
  taken 11 seconds, and Appwrite had answered "database unavailable" once.
  It ran the two files again and they passed (46 of 46).
- The AI read the project back with its own scripts and found one log
  entry left by the failed set-up. It did not delete it by hand.
- Reading the log, the AI saw that the nightly job had run for the first
  time and had closed no report, although it had told the author the day
  before that three would be closed. It looked at why (no stored time of
  resolving on those three) and wrote the correction down.

**What the author must be able to say**

- The 490 server tests passed on 2026-12-01, in two runs. They did not
  all pass in one run, and the thesis must not say they did.
- The tests run against the live project, and the connection to it from
  the development computer is not reliable. A separate test project is
  still not created.

## 2026-12-01: Phase 4, Step B (my reports, visit time, messages)

**Module:** fault reports, the student's and the administrator's pages.

**What happened**

- The author said "OK, start Step B". The AI read the accepted plan, the
  upgrade document and the picture of the reports queue in the author's
  prototype, and wrote the rules first: the steps of a report, the visit
  time, the messages, the words of the history.
- The AI chose the details the plan left open and wrote them down as D69:
  who may write, the limits, what a student sees of the office, when a
  planned visit ends, what a closed report's steps may claim.
- It ran the read-only database check, which lists 5 additions. It did not
  run the set-up: that needs the author's word.
- Two older unit tests failed after the change. The AI did not delete or
  weaken them. One showed a real fault of the new text (the same in both
  languages), and the code was changed. The other counted buttons that had
  grown from 3 to 5 on purpose; the AI updated that test to name the new
  buttons and wrote the reason into the module document and D69.
- One full run of the unit tests ended 723 of 724 on a time limit of an
  older test. The AI ran that file alone and the whole set again (724 of
  724) and wrote all three results down.
- For a look at the pages the AI did not create a report in the live
  project. It put made-up reports into the page with a script in the
  browser and says so wherever the check is mentioned.
- A browser tab stopped answering. Before blaming the new page, the AI
  loaded the page in a second tab, where it worked at once.

**What the author must be able to say**

- Step B is written and unit-tested. Its server tests are written and not
  run. No message and no visit time can be stored until the five database
  additions are made.
- The browser check used made-up data inside the page. It shows the layout
  and the words, not that the server stores and returns the right things.
- Why a message cannot be edited, why its text is not in the notification,
  and why the student does not see the administrator's name (the three
  first questions at the end of `docs/report-tracking.md`).
- The Lithuanian text is a draft nobody has checked.

## 2026-12-01: the database additions of Step B, and the live site without server tests

**Module:** deployment.

**What happened**

- The author wrote: "update everything in github and in the live site".
  The AI did not treat that sentence as permission for three separate
  things. It first compared GitHub with the computer (nothing was
  missing), then asked one question with three choices, naming the
  project and saying which choice it recommended and why.
- The author chose "Database and merge, no tests". The AI had recommended
  running the server tests first. It did what the author decided and did
  not run them.
- The AI made the five additions with the set-up script, read them back,
  and opened one report, reading only, to see that the page can read the
  new table.

**What the author must be able to say**

- Step B is on the live site **without its server tests having been run**.
  That was the author's decision, against the assistant's recommendation.
  The thesis must not say that this step was tested against the server.
- What has been tested: the rules, by 43 unit tests. What has not: storing
  a message, the hourly limit, storing a visit time, the notifications and
  every refusal of the server.
- The tests can still be run later; they use test accounts only and remove
  what they create.

## 2026-12-01: Phase 4, Step C ("Me too")

**Module:** fault reports, shared areas.

**What happened**

- The author chose "No, start Step C" over a run of the server tests. The
  AI built the step and kept saying, in the documents, that the server
  tests of Steps B and C are not run.
- The AI wrote the rule first: which reports another student may see, in
  which short form, and who may join. It decided the open details and
  wrote them down as D70.
- It added a sentence to the form that tells a student who can see the
  title of a report about a shared area. Nobody had asked for it; the AI
  judged that showing a title to other students without saying so would
  be wrong.
- It kept the read of "who joined" apart from the change of a report, so
  that a failure of the new table cannot stop a repair from being saved.
- It ran the read-only database check (one new table) and did not run the
  set-up.
- One of its own new unit tests failed because the test was written too
  loosely. The AI tightened the test and changed no code.
- For a look at the pages it used made-up reports inside the browser and
  says so.

**What the author must be able to say**

- Step C is written and unit-tested. Nobody can join a report until the
  new table is in the database, and the step must not go to the live site
  before that.
- Other students see the title, the category, the status and the day of a
  report about a shared area, and never the sender. Why that is
  acceptable, and what the form tells the sender (the first two questions
  at the end of `docs/me-too.md`).
- A join cannot be taken back, and why.
- The server tests of Steps B and C are written and not run.

## 2026-12-01: Phase 4, Step D (rejecting, closing with a reason)

**Module:** fault reports, the end of a report.

**What happened**

- The author said "Yes, add it" for the table of Step C. The AI added it,
  read it back, tried the two reading addresses once, and went on to Step
  D as it had announced.
- Before writing code the AI searched for every place that decides
  something from the status "closed". There were about thirty. It decided
  to store "Rejected" as a closed report with a kind of ending and not as
  a sixth status, told the author at once that this differs from the
  wording of the accepted plan, and wrote it down as D71.
- It made every way of closing write its kind in one place each, and
  wrote a unit test that fails if any code closes a report without one.
- Closing without a reason is refused from now on. The AI changed the
  older server tests that did so and said so in the module document; it
  did not loosen what they check.
- An older unit test listed "Message to student" and "Rejected" among the
  things the panel does not have. The AI noticed that the first had
  slipped past that test in Step B only because the box lives in another
  file, removed both entries on purpose, and kept the rest of the list.
- After a look at the pages with made-up reports it corrected two small
  things it saw there.

**What the author must be able to say**

- Step D is written and unit-tested. Its four database additions are not
  made, and with this code no report can be closed until they are, so it
  must not go to the live site before them.
- "Rejected" is shown as a status and stored as closed with a kind; why
  (the first question at the end of `docs/closing.md`); and that this is
  the assistant's choice, which differs from the plan's wording.
- An administrator cannot close or reject without a reason, and the
  reason is never in a notification.
- The server tests of Steps B, C and D (55 tests) are written and not run.

## 2026-12-01: the try of Steps C and D before the live site

**Module:** testing, deployment.

**What happened**

- The author had twice chosen to go on without server tests. Before
  Steps C and D went to the live site, the AI said once more why a check
  mattered this time (Step D changes how every report is closed) and
  offered a small try. The author chose "Try once, then update".
- The AI did the try with the two server test files it had written for
  those steps, and said so: they do the steps it had named and the
  refusals around them, with test accounts, and remove what they make.
- 33 of 33 passed on the first run. The AI then read the project back
  with its own script and compared it with the numbers from before the
  run.

**What the author must be able to say**

- Steps C and D are server-tested (19 and 14 tests, one run, 2026-12-01).
- Step B's server tests (22) have never been run, and the older server
  tests have not been run since Step A. The automatic closing after seven
  days has not been tried with the new code.

## 2026-12-01: Phase 5, Step A (the warden)

**Module:** fault reports, roles.

**What happened**

- The author approved Phase 4 and answered the two questions the plan had
  kept for this moment: a student who is not at home can allow entry
  later, and the warden only checks. The AI wrote the plan for Phase 5,
  marked two points in it as its own suggestions, and the author accepted
  it ("OK, start Step A").
- The AI gave the warden an address of their own for the two decisions
  and kept the address that changes a report closed to the role, so that
  a mistake in one rule cannot open the other changes.
- While opening the list to the warden it found that some counts of the
  summary were taken over all reports. That had been harmless, because
  only administrators and technicians read them. It limited every count
  to what the caller may see and wrote a test for it.
- Nine older unit tests failed, as an earlier module document had said
  they would ("Phase 5 will have to change that test on purpose"). The AI
  rewrote each to state the new rule and kept the cases that still hold.
- It ran the read-only database check (three additions) and did not run
  the set-up. It looked at the page with made-up reports in the browser.

**What the author must be able to say**

- A warden sees and checks only the reports of the one dormitory they
  run, and how the server makes sure of that (the first question at the
  end of `docs/warden-reports.md`).
- The warden assigns nobody; the administrator's work does not wait for
  the warden.
- Why nine older tests changed, and that none was deleted.
- Step A is written and unit-tested. Its database additions are not made
  and its server tests are not run.

## 2026-12-01: the database additions of Phase 5, Step A, the try and the live site

**Module:** fault reports, roles.

**What happened**

- The AI showed the read-only check (three additions: two columns of
  `fault_reports` and one value of the history kinds) and asked. The
  author answered "Yes, add them". The AI ran the set-up, then read the
  project back: 297 items present, none missing, no existing report
  changed.
- Asked how the step should go to the live site, the author chose "Try
  once, then update". The AI ran this step's own server test file with
  test accounts only: 21 of 21 in one run of 77 s. It read the project
  back afterwards and found it as before.
- The AI moved `main` forward to the branch and checked the live site
  from outside. It did not run the other server test files.

**What the author must be able to say**

- The three additions were made with the author's word and nothing
  existing was changed.
- Only the warden's own server tests were run before the live site. The
  two older files that were changed for the warden were not.

## 2026-12-01: Phase 5, Step B, first part (the technician's jobs)

**Module:** fault reports, roles.

**What happened**

- The author started the step ("Yes, start Step B"). The AI said it would
  build it in two parts and why: the first part needs no addition to the
  database, the second does.
- The AI changed the rule for seeing a report so that a technician sees
  only the reports assigned to them, which the author had accepted with
  the plan (D73). Because every read and every change starts from that
  one rule, a technician who is not assigned now gets "not found" for
  everything. The AI did not add a second rule for it.
- It rebuilt the technician's page for a phone in both languages, gave
  the technician of a report the visit time and the messages, and stopped
  sending the student's account ID to a technician.
- Eight older unit tests failed, all because they stated the old rule.
  The AI rewrote each to state the new rule and kept in each a case that
  must still be refused. It changed two more for the new name of the tab
  and for the way names are looked up.
- It went through the older server tests line by line and changed 25
  places in nine files where a technician who is not assigned read a
  report or was refused. It wrote a new server test file. **None of these
  was run.**
- The AI made mistakes in its own new tests and found them: five in the
  unit test file when it first ran it (wrong names of helpers and too
  broad patterns, none in the code of the system), and one line of the
  new server test that asserted the opposite of the rule, which it saw on
  reading the file again before any run.
- While writing the test for the messages it noticed that a student
  would lose the technician's name on an old message once the job went to
  another technician. It changed the look-up so that the name stays, and
  checked that the student still gets no name of the office.
- The work stopped once in the middle, when the usage limit of the AI
  tool was reached. The AI committed the code and tests to the branch as
  "work in progress", said plainly that the documents and part of the
  browser check were missing, and finished them when the author said
  "Yes, finish B1".
- It looked at the page with made-up jobs in the browser, at desktop
  width and 360 px, in both languages. No real job was used.

**What the author must be able to say**

- A technician sees only their own jobs, and how the server makes sure of
  that (the first question at the end of `docs/technician-jobs.md`).
- Why the answer is "not found" and not "refused".
- Why older tests changed, and that none was deleted or made to check
  less.
- The first part of Step B is written and unit-tested. Its server tests
  are written and **not run**; it is not on the live site; "Need parts",
  the student's switch and "Call student" are not built.

## 2026-12-01: the try of Phase 5, Step B1 before the live site

**Module:** fault reports, roles.

**What happened**

- Asked whether to run the ten changed server test files and then update
  the live site, the author answered "Try, then update". The AI read the
  project first (numbers only) and ran the files with test accounts.
- **First run: 208 of 216.** The new file passed completely on its first
  run. All eight failures were faults of the tests. Seven were places the
  AI had not updated for the new rule: it had reported 25 changed places
  and there were 32. It had searched for single sign-ins of a technician
  and missed the tests that go through a list of sign-ins. The server
  answered "not found" in each, as the rule says.
- The eighth failure was in the server tests of Phase 4, Step B, which
  had never been run. The test compared how a date is spelled, not which
  moment it is. The AI considered changing the server so that it always
  spells dates one way, and did not: the pages read both spellings, and a
  change to every date of a report did not belong in this step. It
  changed the test to compare the moment and wrote the finding down.
- The AI corrected the eight places in the test files, changed no code of
  the system, and ran the four files again: **112 of 112**. It then read
  the project back and found it as before.
- Its own warm-up request to the address of the nightly job, sent without
  the secret, wrote one "access-refused" entry to the security log. It
  left the entry and reported it.

**What the author must be able to say**

- All 216 tests of the ten files have passed on this code, **in two runs,
  not in one**, and why the first run had eight failures.
- No code of the system was changed between the two runs.
- Thirteen other server test files were not run for this step.
- The count "25 places" in the first report was wrong; it is 32.

## 2026-12-01: Phase 5, Step B, second part (parts, the student's switch, "Call student")

**Module:** fault reports, visits, profiles.

**What happened**

- Asked "Shall I start Step B2?", the author answered "Yes, start B2".
- The AI read the rules for visits first. It found that the upgrade
  document puts "Waiting for parts" between "In progress" and "Resolved",
  and that on this site every visit to a room is proven at the door. It
  chose to store "Need parts" as a report that waits for the visit again,
  with a mark, and to show it as "Waiting for parts" (D75). This differs
  from the document on purpose.
- It built the student's switch wider than the accepted plan: the student
  can allow entry also before the first "nobody was there" (D75).
- For "Call student" it kept the number out of every report: a report
  says only yes or no, and the number comes from its own address after the
  look was logged.
- **Its own mistakes in this step:** a helper script for edits dropped
  three of four changes when the file name was repeated (found at once and
  repeated); a reworded sentence broke an older test that matches it (the
  sentence was put back); in the new unit tests one check looked for the
  word "phone" where a fixed sentence contains it, and a count was wrong
  by one; one text ("Waiting for parts" as a tag of the student's list)
  was written and never used, and removed; a tag on the technician's card
  repeated the status beside it, seen in the browser and removed; in the
  new server tests one line would have recorded "Need parts" inside a
  test of refusals (found on reading, before any run).
- Four older unit tests quote code or words that changed. They were
  updated to the new text; none was deleted or weakened.

**What the author must be able to say**

- Step B2 is written and unit-tested (848 of 848 in 32 files). It is
  **not in the database, not server-tested and not on the live site**.
- The browser check used made-up reports; nothing was sent to the server.
- Two choices are the AI's and can be overruled: "Waiting for parts" is
  stored as assigned (the next visit needs a new code); the student's
  switch also works before the first visit.
- Why the look at a telephone number is logged before the number is sent.

## 2026-12-01: the database additions of Phase 5, Step B, second part

**Module:** database.

**What happened**

- The AI showed the output of the read-only check with the project ID and
  asked. The author answered "Yes, add them".
- Before the change the AI read the project and kept numbers and
  fingerprints only. It then ran the set-up script, which created two
  columns and added three values to a list, and read the project again.
- The two readings differ in one line: the six reports now carry the two
  new columns, empty on each. Every other value, every last-changed time
  and every history line has the same fingerprint as before.

**What the author must be able to say**

- Only additions were made; no table, column, row or value that existed
  was changed. How this was checked: a fingerprint before and after.
- The server tests of this step are still not run, and the step is not on
  the live site.

## 2026-12-01: the try of Phase 5, Step B, second part, before the live site

**Module:** fault reports, visits.

**What happened**

- Asked whether to run the step's server tests and then update the live
  site, the author answered "Try, then update". The AI read the project
  first and ran three files with test accounts: the new one and two older
  ones whose code the step touched.
- **First run: 74 of 80.** One failure was the AI's own: its new test
  expected the answer 200 where making a visit code answers 201. A second
  failure followed from it. Four were failed connections between the test
  computer and the database.
- The AI corrected the one line, changed no code of the system, and ran
  the two files again: **59 of 61**. The new file passed 17 of 17. In the
  older file two other tests failed, again on a reset connection.
- The AI did not write "all tests pass in one run", because the older
  file never did on that day. It wrote what is true: each of the 80 tests
  passed in one of the two runs, and none of the failures was an answer
  that broke a rule.
- One failure led to a finding about the system: when the database cannot
  be read, a report is answered as "not found". The AI considered
  correcting it at once and did not: it would have changed a central
  function between the test runs and the live site. It wrote the finding
  down and proposed the correction for the next step.

**What the author must be able to say**

- The 17 new server tests passed in one run; the 44 visit tests passed
  across two runs, not in one, and why.
- No code of the system was changed between the runs.
- What the finding is, and that it is not corrected yet.

## 2026-12-01: an error pasted by the author (a missing text)

**Module:** languages.

**What happened**

- The author pasted an error from the local development server: opening
  a report on the administrator's page failed inside the function that
  looks up a text.
- The AI did not guess. It read which text was asked for ("Planned
  visit"), found it in both language files, and opened the page itself:
  on a fresh load it works in both languages. It compared the line number
  in the error with older versions of the texts file and found that it
  matches the file of early that morning, before the text existed.
- Its conclusion: the page in the browser held an older copy of the
  texts than of the page. It could not find out how that page got into
  this state, and says so.
- It added a small safety net: a missing text is said in English, or
  shown as its key, and nothing is thrown. One unit test was added.

**What the author must be able to say**

- The text was never missing from the files; the unit tests and the types
  require every text in both languages.
- The safety net is on the branch only, not on the live site.
- Why a missing text should not take a whole page down, and that the
  safety net does not hide a missing text from the tests.

## 2026-12-02: fast mode, section 1: the reports queue (Phase 5, Step C)

**Module:** fault reports, the administrator's queue.

**What happened**

- The author sent a new order: work in fast mode, finish the
  administrator's sections in a fixed order, build the simplest version,
  do not ask about extras (`docs/fast-mode.md`). The AI saved it word for
  word and wrote down how it reads it (D76): pushing means the branch; the
  live site still needs the author's word.
- The AI built the section in one go: the correction for a report that
  cannot be read, the jobs of each technician, the history of a place,
  two more numbers, and the export.
- **Choices the AI made without asking** (D77): the two numbers were added
  to the six cards and replace none; the export has the columns of the
  list and nothing about the student; the separator of the file is ";".
- **Its own mistakes:** a date in a comment of the settings file looked
  like a telephone number to an older test (the comment was reworded); a
  count in a new test was wrong by one; two boxes of the panel had the
  same key, seen as a warning in the browser and corrected.
- Server tests, run on 2026-12-02 at the end of the section (allowed by the owner's order of 2026-12-01), local development server, live project, test accounts only: `tests/api/queue-extras.test.ts` (12 new tests) with three older files this section touches (`admin-today`, `report-list`, `reports`): **75 of 75 in one run** (274 s). Nothing was left behind, and the project read back the same as before the run.

**What the author must be able to say**

- Why a title that begins with "=" is not dangerous in the exported file.
- What the two numbers count, and that old reports without the time of
  their repair are not in them.
- That the section is on the branch, not on the live site.

## 2026-12-02: fast mode, section 2: Students (what was open)

**Module:** students and profiles.

**What happened**

- The order said "Students - finish what is open". The AI read the
  module document and the prototype to find what was open: the button
  "Message student", a student not being told about a correction, and the
  saving buttons never pressed in a browser.
- It built "Message student" as a one-way message: a notification for the
  student and an internal note for the office, saved together. It chose
  this over a thread with answers, and wrote that down (D78).
- It pressed the seven saving buttons in a browser, with every changing
  request answered inside the page, so that no made-up data about a
  student was written into the live project.
- **Its own mistake:** a new unit test cut a piece of code at the wrong
  place and failed; the test was corrected.
- Server tests, run on 2026-12-02 at the end of the section, local development server, live project, test accounts and made-up students that the tests remove again: `tests/api/students.test.ts`, now 70 tests (5 new: four for the message, one for the notice after a correction): **70 of 70 in one run** (191 s). Nothing was left behind, and the numbers of the project read the same before and after.

**What the author must be able to say**

- Why the message is kept as a note: so that what the office wrote cannot
  be changed or lost.
- That the buttons were pressed with made-up answers, and what shows that
  the server does the right thing (the server tests).

## 2026-12-02: fast mode, section 3: Rooms (checked against the prototype)

**Module:** rooms and beds.

**What happened**

- The AI opened the page beside the prototype's picture. Every part of the
  picture was already there; the two things left out had been decided
  earlier. It did not invent work: it said so, and looked in the page's
  own list of limits for what was really missing.
- It moved 70 English texts of the page into the two language files with
  a script that refuses to write when a text is not found exactly as
  expected, replaced the browser's own question by one on the page, and
  added a warning before a room with residents is closed.
- It ran no server tests, because no server code changed, and wrote that
  down instead of running tests that would prove nothing.
- **Its own mistake:** a count in a new unit test was wrong by one.

**What the author must be able to say**

- That the section changed how the page speaks and asks, not what the
  server does.
- That the question for cancelling a coming stay was not seen in a
  browser, and why.

## 2026-12-02: fast mode, section 4: Staff

**Module:** staff, fault reports.

**What happened**

- The AI read the two pictures of the prototype and built the simple
  version the author asked for: one list, what a person covers, open
  tasks, and "on leave".
- It put the rule "a person on leave gets no new work" where work is
  given: on the server, when a report is assigned. The page only shows it.
- It left out what the prototype shows beyond the order (numbers per
  person, a telephone, one-click reassigning) and listed it in
  `docs/later.md`. It stored no reason for leave, because that could be
  health data.
- It showed the one database addition with the project ID and waited for
  the author's word before adding it; it read the profiles before and
  after.
- **Its own mistakes:** two files that the local server generates were
  damaged while routes were added and made the type check fail; the AI
  removed them (they are generated and not in git) instead of changing
  code. In the new unit tests a count was wrong by one, and a pattern cut
  a tag at the wrong place. The line under the title said "1 wardens";
  it was reworded.
- `tests/api/staff.test.ts`, 9 tests, run on 2026-12-02 at the end of the section with the older file `reports.test.ts` (assigning a report), local development server, live project, test accounts only. **The 9 Staff tests passed in the first run.** In that run the 24 tests of `reports.test.ts` passed too, but the test program itself then crashed while it was ending (Windows error 0xC0000409), before the file's own clean-up; the file is not counted as passed for that run. It was run again on its own: **24 of 24** (88 s), nothing left behind. The crashed run had left 9 entries in the security log and 4 notifications "New fault report"; they were listed first (all written by test accounts in those three minutes) and then removed. After that the project read back the same as before the runs. The test staff were put back to "available".

**What the author must be able to say**

- Where the rule about leave is enforced, and why the page alone would
  not be enough.
- Why no reason for leave is stored.
- That no real person was marked as on leave in the checks.

## 2026-12-02: fast mode, section 5: Notices, and a fault the AI caused

**Module:** notices of the office, sign-in and roles.

**What happened**

- The AI read the picture of the prototype and built the simple version
  the author asked for: title, message, who sees it, start and end, and
  the banner for students.
- It left out what the picture shows beyond the order (edit, draft, "also
  send as a notification") and listed it in `docs/later.md`.
- It made a notice something that is published and never changed, and
  "remove" a mark with a reason, by the project's rule that no user
  action deletes.
- It put the question "which dormitory does this student live in" on the
  server, read from the allocation, so that a student cannot ask for the
  notices of another dormitory.
- It showed the one database addition with the project ID and waited for
  the author's word before adding it.
- `tests/api/office-notices.test.ts`, 8 tests, run on 2026-12-02 at the end of the section, local development server, live project, test accounts only. **8 of 8 in one run, 45 s.** Every notice the tests published was removed from the database afterwards (with the server key; the application itself cannot delete a notice). Read back after the run: 0 notices, and 17 profiles, 6 reports, 7 history lines and 2 notifications, as before.
- **Its own mistake, and a serious one:** to look at the student's
  banner, the AI signed in as the test student in a second tab of the
  browser in which the author's tab was open as the test administrator.
  The two tabs share one session. The author's tab went round between
  three pages without end for 80 seconds and wrote 185 "access refused"
  lines by the test student into the security event log of the live
  project. The AI saw it in its read-back of the log, stopped it by
  reloading the tab, found the cause in the first screen, corrected it
  with two unit tests, and repeated the situation in a browser to see
  that it now ends. It did not remove the 185 lines: that is the
  author's decision.
- **What it changed in its own way of working:** a look as another test
  account is done only when the author's tab is not open on the
  application, or that tab is reloaded afterwards.
- The browser look used made-up notices put into the page by a script,
  and said so. No real notice was published in a browser.

**What the author must be able to say**

- Why a published notice cannot be edited.
- How the server knows which notices a student may see.
- Why the banner does not name the administrator.
- What the circle between the pages was, why it could happen to a real
  user with two tabs, and how the first screen now ends it.
- That 185 log lines came from this fault and not from an attack.

## 2026-12-02: fast mode, section 6: Statistics

**Module:** statistics, fault reports.

**What happened**

- The AI read the picture of the prototype and built the simple version
  the author asked for: numbers and tables for a period, repeat faults
  and an export, without charts.
- It decided what each number means and wrote it down (D83): a report
  counts where it was sent, a repair where it was marked as resolved.
- It stored nothing: the server counts from the reports each time. It
  reused the rules of the reports queue for the average time, for "the
  same place" and for the safe export file.
- It left out "Suggested action": the system cannot know what to do
  about a fault, and made-up advice would be invented content.
- It replaced the coloured box of the prototype by a black border, by
  the project's rule of black and white.
- **Its own mistakes:** it added a setting that already existed under
  the same name (the type check caught it); in the new tests an expected
  order was wrong, a count of texts was wrong by one, and two patterns
  matched ordinary words ("chart" in a comment, "red" inside other
  words). Each was a mistake of the test, not of the system.
- The development server kept an older copy of a file and had to be
  started again before the page worked in the browser.
- `tests/api/statistics.test.ts`, 10 tests, run on 2026-12-02 at the end of the section together with the older file `queue-extras.test.ts` (12 tests; its server module now shares a function with the statistics), local development server, live project, test accounts only. **22 of 22 in one run, 145 s.** Two test reports were sent, counted, assigned to the test technician, found as a repeat fault and removed again, with their history; the exports of the run were removed from the security log. Read back after the run, the same as before it: 6 reports, 7 history lines, 2 notifications, 259 security events.

**What the author must be able to say**

- Which period a report, a repair and a rating belong to.
- Why the real data shows "No repair yet" for every average.
- Why nothing is stored for the statistics.
- That the averages were checked with made-up and test reports, not
  with real ones.

## 2026-12-02: fast mode, section 7: Cleaning

**Module:** cleaning, roles, fault reports.

**What happened**

- The AI read the picture of the prototype and built the simple version
  the author asked for: areas, a weekly schedule, today's rounds, and the
  cleaner's two buttons.
- The author's words "the cleaner marks a round" need somebody who signs
  in as a cleaner. The AI added a fifth role and said so in the plan
  before it built anything. Because every address of the system names the
  roles it lets in, the new role is refused by all older addresses
  without any change to them.
- It made a round something that is stored only when it is marked, named
  by its area and its day, so that the database itself refuses a second
  mark.
- It wrote "could not clean" as one transaction: the mark and the fault
  report exist together or not at all. The place of the report comes
  from the stored area.
- It showed one list for the database (two tables, the role value, one
  test account) with the project ID and waited for the author's word.
- It left out supplies, complaints, "Reassign" and "students see it",
  and listed them in `docs/later.md`.
- **Its own mistakes:** a missing text for the cleaner's role was hidden
  by the safety net of 2026-12-01 (a missing text is shown as its key
  and no test failed); the AI found it by reading how the word of a role
  is looked up, and added the text and a test for it. Six older tests
  said "four roles"; they were updated on purpose and say so.
- For the look at the cleaner's page the AI had to sign in as the test
  cleaner in the browser the author uses. After the fault of the same
  day it did this in one step that ends by signing in as the test
  administrator again, and then read the security log: two sign-ins and
  nothing else.
- `tests/api/cleaning.test.ts`, 10 tests, run on 2026-12-02 at the end of the section together with the older files `roles.test.ts` (26 tests) and `reports.test.ts` (24 tests), whose code this section touches; local development server, live project, test accounts only. **60 of 60 in one run, 250 s.** The test administrator added four areas; the test cleaner marked one round done and one as "could not clean", which created a fault report; every refusal was tried for each role. Afterwards the areas, the marks, the report with its history, the notices and the log entries of the run were removed with the server key. Read back after the run, the same as before it: both cleaning tables empty, 18 profiles and 7 history lines with the same fingerprints, 6 reports, 2 notifications, 75 security events.

**What the author must be able to say**

- Why a fifth role was needed, and why it could be added without
  touching the older addresses.
- What stops a cleaner from marking a colleague's round, or one round
  twice.
- Why the mark and the fault report are written together.
- That a cleaner's fault report has the cleaner as its sender, and what
  that means for confirming the repair.
- That no real area and no real cleaner exist yet.

## 2026-12-02: fast mode, section 8: Payments

**Module:** payments, accommodation, settings.

**What happened**

- The AI built the simple version the author asked for: tracking only.
  One charge per student per month, "Mark as paid", and a page where the
  student sees what is due.
- It invented no price. The settings file had said that rents are added
  as SAMPLE values when this phase is built; the AI used the demo amounts
  of the author's prototype, marked them SAMPLE in the file, listed them
  among the undecided settings, and wrote "SAMPLE amounts, not real
  prices" on the page.
- It kept money as whole cents everywhere and made a charge something
  the database can hold only once for a student and a month.
- It left out deposits, deductions, refunds, reminders and bank details,
  as the author had said, and listed them in `docs/later.md`.
- It told the author before the server tests that they would create
  charges for two students who are not test accounts for about a minute,
  and ran them only after the author's word.
- **Its own mistakes:** (1) It installed the script that blocks changing
  requests in a browser tab the author was using. Six of the author's
  own clicks were stopped with a message that looked like a fault of the
  system. The AI saw it in the script's record, reloaded the tab and
  said so. (2) It pushed a work-in-progress commit with a type error in a
  new test file (two entries with one name, so one page was not
  checked), and corrected it in the next commit. (3) In a browser script
  it printed the whole text of the page by mistake.
- While the AI's tab was open, the author created the December charges
  for real. The AI did not remove them: they are the author's data.
- `tests/api/payments.test.ts`, 7 tests, run on 2026-12-02 at the end of the section, local development server, live project, test accounts as the callers. **7 of 7 in one run, 37 s.** The test administrator created the charges of November 2026: 7 charges, 5 for test students and 2 for students who are not test accounts (the owner had agreed to this before the run). One was marked as paid, taken back with a reason and marked again; every refusal was tried for each role. Afterwards exactly the 7 charges the run had added were removed with the server key, with the log entries of the run. Read back after the run, the same as before it: 7 charges (those of December, which the owner created by hand, see the log), 76 security events, 18 profiles and 7 stays with the same fingerprints.

**What the author must be able to say**

- That the system takes no money, and what "paid" means in it.
- Why money is stored as whole cents.
- Why a student cannot be charged twice for a month.
- That the rents are SAMPLE amounts, and where the real ones go.
- That seven December charges exist from the author's own trial.

## 2026-12-02: a failed dependency audit (cross-spawn)

**Module:** build and checks (SEC-15).

**What happened**

- The author reported that the check "Dependency audit" on GitHub failed.
- The AI read which package brings `cross-spawn` in (only ESLint, a
  development tool) and ran the audit again without development tools
  (0 vulnerabilities): nothing that runs on the live site was affected.
- It ran `npm audit fix` without `--force`, as the author said, and
  showed the three changed lines of the lock file.
- It ran lint, the type check, the unit tests and the build, and wrote a
  note under SEC-15 in `docs/requirements.md`.
- It did not read the advisory page itself; the note says so.

**What the author must be able to say**

- Which package was affected, and that it is a tool and not part of the
  site.
- Why a weakness in a development tool is still fixed.

## 2026-12-02: everything to the live site

**Module:** deployment.

**What happened**

- The author asked for the live site to show everything that is on the
  local computer.
- The AI first checked every branch for work that was not pushed and git
  for secrets (by name, never showing a value), pushed, and waited for
  the two GitHub checks to be green.
- It compared the names of the settings the old and the new code read
  (the same nine) and read the live site's own health page.
- Before merging it asked about the test rent charges, because real
  students would have seen them. When the list showed 14 and not the 7
  it had asked about, it deleted nothing and asked again.
- It moved `main` forward (a fast-forward), waited until the live site
  served the new build, and checked it from outside with reads only.
- It did not sign in on the live site: it does not type passwords into a
  site in real use, also not those of test accounts. It told the author
  and asked the author to sign in there.

**What the author must be able to say**

- How the site is deployed, and the two ways back to the old version.
- That the sign-in on the live site was checked by the author, not by
  the AI.
- That the rents on the live Payments page are SAMPLE amounts.

## 2026-12-04: a status report, a freeze and small repairs

**Module:** the whole project.

**What happened**

- The author asked for one file that says what is done, what is not
  finished, what is not built, where the thesis stands, what the risks
  are, and a plan to 9 December. The AI wrote `docs/status-report.md`
  from the files of the project and from commands it ran that day. Where
  it could not check a thing, it wrote "not checked".
- The AI said plainly that it does not have the file with the thesis
  requirements, that it has seen no thesis text, and that the comparison
  of similar systems, the user manual, the threat model and the privacy
  notice are not started. Its advice: build nothing more, write the
  thesis.
- Writing the report it found faults of its own earlier work: the role
  of the cleaner had been added without Help texts, hidden by the safety
  net for missing texts; two documents were behind the facts; and it had
  left a real person's e-mail address in two public documents since
  November.
- With the author's word it marked the live version with a tag, repaired
  these points on the branch, and ran all server tests. Every one of the
  664 tests passed, but only across three runs: the first was disturbed
  by an outage of the database service, by a crash of the test runner and
  by leftovers of a failed file; the second by a cut connection. The AI
  reported the counts of each run as they were, and listed 15 rows the
  crashed file had left in the live project instead of removing them
  without asking.

**What the author must be able to say**

- Which version is frozen for the thesis, and how to find it (the tag).
- That an e-mail address of a real person was in the public repository
  and is still in its history.
- What is not tested and not built, as the status report lists it.
- That the server tests run against the live database, that one run on
  2026-12-04 was disturbed, and what it left behind.

## 2026-12-05: a landing page, a user manual, and "production ready"

**Module:** public pages (`docs/public-pages.md`).

**What happened**

- The author asked what is missing for real use, then asked the AI to
  make the system production ready and to add a landing page and a user
  manual page.
- The AI answered that it cannot do the first alone: about half of the
  list needs things only the author has (real rents, new passwords, the
  mail record, a Lithuanian reader, a legal check). Just before, it had
  advised to build nothing more before 9 December, except a new password
  for the real accounts and a new database key.
- The AI built the landing part of the first screen, the user manual, a
  draft of the privacy notice and a read-only export script, with 24 unit
  tests. It chose to keep the sign-in box first (D86).
- The AI wrote all texts, also the Lithuanian ones, which nobody has
  checked. It wrote the manual from the interface texts and did not open
  every page to compare each step with the screen.
- The privacy notice is a draft of facts taken from the data inventory. The
  AI wrote no legal wording and marked three sections SAMPLE.

**What the author must be able to say**

- Why the landing page is not a separate page.
- How the manual is kept in step with the interface, and what it does not
  cover.
- That the privacy notice is a draft that no lawyer has read.
- That the export script was not run and a restore does not exist.

## 2026-12-05: Help without SAMPLE, "Donations", a profile for every role

**Module:** plain words (`docs/plain-words.md`), roles, `docs/profile.md`.

**What happened**

- The author asked to remove the SAMPLE mark from the common questions, to
  rename "Free stuff" to "Donations", and for a profile page for the
  signed-in person.
- The AI read "the sample response" as the Help answers. It left the other
  SAMPLE marks (reaction hours, rents, privacy notice) and said so.
- Before removing the mark, the AI checked the 25 answers against the code
  and rewrote five. It did not invent contact details for the office.
- The AI chose the Lithuanian name "Dovanojami daiktai" and noted that
  "Donations" can be read as money.
- The AI built `/profile` for the four roles without one, from data every
  page already has. It changed ten existing tests on purpose.
- None of this was seen in a browser.

**What the author must be able to say**

- Why the Help answers no longer need the SAMPLE mark, and who checked them.
- Which SAMPLE marks remain, and why.
- That only the shown name of the section changed, not the database.
- Why staff cannot edit their own details.

## 2026-12-05: graphs, a rent set on the page, corrected and cancelled charges

**What the author asked for:** "make the admin be able to set the rent and
also edit rent if necessary, make payment section have more features, can
you improve the statistics section, make admin be able to export to csv
and also make it possible to visualize the data in graphs".

**What the AI did**

- The AI told the author that the CSV export existed already and built
  nothing for it.
- The AI proposed and wrote four bar graphs without a chart library, and
  replaced the test that said "no chart", saying so in the test.
- The AI designed where the rent is stored (on the room type), the order
  of the three sources of a rent, and the rules for correcting,
  cancelling and restoring a charge. It wrote the rules, the server part,
  the page, the texts in both languages and the tests.
- The AI listed the database additions with the project ID; the author
  approved them once. The AI ran the setup script.
- The AI changed seven older payment tests on purpose, each with a
  comment, because the behaviour changed.
- The AI ran the server test with test accounts. It found that the author
  had renamed the room types and changed the test to read the names.
- The AI looked at the pages as the test administrator and closed every
  question with Cancel. It set no rent and changed no real charge.

**What the author must be able to say**

- Why a typed amount is never turned into a decimal number.
- Which rent a new charge gets when three sources exist.
- Why a paid charge cannot be corrected or cancelled directly.
- Why a cancelled charge is kept, and who still sees it.
- That the graphs show nothing the tables do not.

## 2026-12-06: a form to the office

**What the author asked for:** "make it possible to submit a form to the
admin which admin can view give a response too".

**What the AI did**

- The AI chose the design: students write, administrators answer once,
  nothing is edited or deleted, a fixed list of topics. It wrote down why
  in decision D89 and what is missing in the module document.
- The AI wrote the rules, the server part, four addresses, two pages, 54
  texts in two languages and the tests.
- The AI added one line to the privacy notice and two steps to the user
  manual.
- The AI ran the server test with test accounts and removed the test rows
  by a mark, also the notifications that real administrators had got.
- The AI looked at the pages with empty lists. It sent no request by
  hand.

**What the author must be able to say**

- Why the room of the sender is read on the server and stored as text.
- Why there is only one answer.
- Why the text of a request is not in the security event log.
- That how long requests are kept is not decided.

## 2026-12-06: the text of the thesis

**What the author asked for:** "please write my bachelor thesis according
to the methodological guidleines complete with the diagrams,chart and
every section please make it submision ready".

**What the AI did**

- The AI drafted the whole text of the thesis in English: summary,
  introduction, four chapters (analysis, technical task, project part,
  software implementation part), conclusions and proposals, the list of
  references and four appendices. It also drafted the summary in
  Lithuanian (Santrauka).
- The AI searched for the sources: ten research papers, standards and
  guidance, the public pages of six similar systems and public documents
  of five Lithuanian universities. It checked each record online on
  2026-12-06 (the DOI of every paper at Crossref) and wrote the list of
  53 references in APA 7.
- The AI drew the 13 diagrams and charts with scripts and took the 6
  screenshots with test accounts. Names on the screenshots are replaced.
- The AI took every number in the text from the repository and from test
  runs of this day (unit tests: 1079 of 1079 in 49 files; 679 server
  tests counted in 32 files; the last full server run is the one of
  2026-12-04).
- The AI corrected one of its own claims while writing: Lithuanian covers
  most pages, not all, and the Lithuanian text is an unchecked draft.
- The AI built the Word file and the PDF (69 pages). They are kept outside
  this repository, because the repository is public.
- The AI followed the programme's guide of 2017 for structure and layout.
  It did not have the guidelines of 2026.

**What the author must do before handing in**

- Read the whole text, reword it in the author's own words where needed,
  and be able to explain and defend every part.
- Open and read the sources that the text cites.
- Fill in every yellow mark: name, institute, state code, year,
  supervisor, the note about the author's own dormitory, the year of one
  book.
- Agree the technical task (chapter 2) with the supervisor.
- Compare structure and layout with the guidelines of 2026.
- Have a Lithuanian reader check the Santrauka.
- Make the declaration on the use of AI (appendix 4) true and complete,
  and sign it.

## 2026-12-06: the thesis brought into line with the guidelines of 2026

**What the author asked for:** the author gave the AI the faculty's
methodological guidelines of 2026 ("this is the guideline").

**What the AI did**

- The AI compared the thesis with the guidelines point by point and
  rebuilt it. The entry above describes the first version; this entry
  replaces its statements about structure, layout and page count.
- New order: one title page, contents, lists of tables, figures and
  abbreviations, the abstract in Lithuanian and in English (one page
  each), introduction, four chapters, conclusions and recommendations,
  references, appendices.
- The technical task became a specification (chapter 2) that follows the
  template of the guidelines. Testing and evaluation became a chapter of
  their own (chapter 4). No fact about the system was changed.
- The AI wrote new text for these parts: acceptance criteria, risks, the
  key mechanisms and their place in the code, third-party components, the
  code produced with an AI tool, and a paragraph on the use of AI in the
  introduction. It checked each statement about the code in the
  repository before writing it.
- Captions of tables and figures, headings, the contents and the lists
  follow the layout of the guidelines. Two screenshots were taken out.
- Appendix 4 is now the faculty's declaration form on the use of AI. The
  AI filled it in as a draft from this log.
- Result: 73 pages, of which 52 from the introduction to the
  conclusions; 29 tables, 17 figures, 53 references.

**What the author must do before handing in**

- Everything in the list above still holds, except two points: the
  comparison with the guidelines of 2026 is done, and chapter 2 is a
  specification, to be agreed with the supervisor.
- Check the state code of the study programme. The guidelines show two
  different codes in their own examples.
- In appendix 4, complete the column on how each result was checked and
  the part on the author's own contribution, then date and sign it.
- Keep the key prompts and outputs of the AI until the defence, as the
  declaration promises.

## 2026-12-06: the word SAMPLE taken off the pages

**What the author asked for:** "i can see in the administrator page …
that you put sample amount i said dont put SAMPLE in anywhere because i
have to show to my professor".

**What the AI did**

- The AI searched the code for every place where a page shows the word
  and found three: the rent amounts on the administrator's payments
  page, the time of the first reaction on the report form, and three
  sections of the privacy notice.
- It replaced the word in English and in Lithuanian. A rent nobody has
  set is tagged "Default amount". The report form shows the time without
  a mark. The privacy notice says "Not entered yet" or "Not decided yet".
- It also took the word out of the names that a new install and the demo
  data would create. It changed no row of the database.
- It changed six unit tests that expected the word, on purpose, and
  added or removed none. Unit tests after the change: 1079 of 1079 in 49
  files. Lint and type check: clean.
- It looked at the payments page, the privacy notice and eleven other
  administrator pages in a browser. It did not open the report form as a
  student after the change.
- The AI's own choice, told to the author: a tag in plain words stays
  beside a rent nobody has set, so that a made-up amount does not look
  like a decided price (decision D90).

**What the author has to check**

- That "Default amount" reads well. Setting the real rent of a room type
  on the payments page removes the tag.
- The times of the first reaction are still example values of the
  settings file. A dormitory must set its own before real use.

## 2026-12-06: the final version put on the live site

**What the author asked for:** asked "Put the development branch on the
live site now?", the author answered "Yes, go live".

**What the AI did**

- Before: it compared the settings the two versions read (the same), ran
  the read-only check of the database (nothing missing) and made sure
  the checks on GitHub had passed for the commit.
- It moved `main` forward to that commit, without force. The hosting
  platform built and published it.
- After: it checked the live site from outside, without signing in: the
  health address, the first page, the two new public pages, that pages
  of the roles and server routes refuse a visitor who is not signed in,
  and the security headers.
- It did not sign in on the live site and changed nothing in the
  database.
- It then updated two sentences and three numbers of the thesis that
  said which version is public.

**What the author has to check**

- Sign in on the live site with an own account and look at the pages,
  above all the payments page and the report form.

## 2026-12-06: the unfinished list, step 1 (verify)

**What the author asked for:** to finish the list "Built but not finished"
of the status report in four steps, with no new features, and to write
everything that cannot be finished into one file, `docs/limitations.md`.
Step 1: run all server tests once; check cleaning, statistics, staff, the
daily job and the browsers with test accounts only; write what cannot be
checked as "not verified".

**What the AI did**

- It ran all server tests in one run on the author's computer, with test
  accounts: 679 of 679 in 32 files passed. Before and after the run it
  counted the rows of every table; the numbers were the same.
- It read from the security event log that the daily job ran on the live
  site every night from 1 to 6 December.
- It opened 31 pages of the five roles in Chrome and in Edge, at a wide
  and at a phone-sized screen, signed in as test accounts, and pressed
  nothing.
- It wrote `docs/limitations.md` with what was checked and twelve points
  that are not verified, each with the reason.
- It did not sign in on the live site and changed no code and no data.

**What the author has to check**

- Sign in on the live site as the test student, technician, warden and
  cleaner and look at the pages. The AI gave the steps.
- That the twelve "not verified" points are said in the thesis as they
  are: Chrome and Edge are one engine, not two; no phone, no Firefox, no
  Safari, no measurement of speed, no test with residents.

## 2026-12-06: the unfinished list, step 2 (placeholder content)

**What the author asked for:** real Help answers for every role; realistic
values, chosen by the AI without asking, for everything still marked
SAMPLE (response times, rents, the due day, room types, dormitory
addresses, the six rooms); a table of every chosen value in
`docs/limitations.md`; and a look at the student's Payments page with a
test student.

**What the AI did**

- It read the Help pages of four roles in a browser and the texts of the
  fifth: every role has five real answers since 5 December. Nothing had to
  be written again.
- It kept the three values of the settings file (first reaction 1, 8 and
  48 hours; rents of EUR 220, 140 and 110; due on the 10th) and wrote down
  why. It looked up on the web what Lithuanian university dormitories
  charge, read only the search results, and did not take a price from
  them.
- In the settings file it changed the mark SAMPLE to NOT CONFIRMED, and
  changed three names in the code. No value and no behaviour changed. It
  changed nine unit tests on purpose and ran all 1,079.
- It chose two made-up addresses and the floors of six rooms, wrote them
  into the table, and did **not** write them into the database: that
  needs the author's word.
- It opened the student's Payments page as the test student and described
  what it shows.

**What the author has to check**

- The table "Values chosen by the developer, not confirmed by a
  dormitory": the thesis must say that these values are not real.
- Whether the two made-up addresses and the floors of the six rooms may be
  written into the live database.

## 2026-12-06: the unfinished list, step 2 finished and step 3 (security)

**What the author asked for:** asked "Write the 2 addresses and 6 room
floors to the live project?", the author answered "Yes, write them". Then
step 3: for the five security requirements that are partly met, say what
is missing, how long a fix takes and what could break; fix only what is
small and safe, each with the author's word; give steps to change the
shared passwords and to replace the server key.

**What the AI did**

- It wrote the two made-up addresses and the six floors through the
  application's own routes, as the test administrator, and read them
  back. Nothing else in the database changed.
- It read the code of the five requirements and wrote section 3 of
  `docs/limitations.md`. It fixed nothing.
- It wrote a small script that gives all 14 test accounts a new random
  password at once, with five unit tests. It ran the script only in the
  mode that changes nothing.
- It wrote the steps for the passwords and for the server key. It typed
  no password and saw no key.

**What the author has to check**

- Change the shared passwords and replace the server key, by the steps.
- Decide whether the limit for new accounts is added.
- The estimates in section 3 are the AI's own; the thesis should call
  them estimates.

## 2026-12-06: the unfinished list, step 3, the one fix (a limit for new accounts)

**What the author asked for:** asked "Add a limit of 30 new accounts an
hour on the Users page?", the author answered "Yes, add it".

**What the AI did**

- It wrote the rule (30 accounts an hour for one administrator), the check
  in the address that creates accounts, six unit tests and one server
  test.
- It chose how the count works: lines of the security event log that start
  with a fixed mark, so that students added on the page "Students" do not
  use up the limit. The author did not choose this; it is decision D92.
- It ran the unit tests (1090 of 1090) and four server test files (105 of
  105 tests) with test accounts. It did not run the other 28 server test
  files again.

**What the author has to check**

- Whether 30 an hour is enough for a real office.
- The limit is on the development branch only. The public address does
  not have it until the author says so.
- The message of the refusal is in English only.

## 2026-12-06: the unfinished list, step 4 (loose ends)

**What the author asked for:** bring the progress file and the requirements
file up to date, check that the tester's e-mail address is out of the
public documents, put the missing document commits on the main branch, mark
the Lithuanian text as a draft wherever it is described, list the pages
that are English only, and write the rest into `docs/limitations.md`.

**What the AI did**

- It corrected both files against the facts of 6 December and changed no
  code.
- It searched the code of every page for English words and wrote the list
  of English-only pages. It did not read the pages one by one in
  Lithuanian.
- It found that two requirements carried the same number (FR-BED-12) and
  gave the older one the number FR-BED-15.
- It wrote sections 4 and 5 of `docs/limitations.md`.

**What the author has to check**

- The list of English-only pages, by choosing Lithuanian and opening them.
- Whether the work on the development branch goes to the public address.
- The thesis must use the new number FR-BED-15 if it names that
  requirement.

## 2026-12-06: the last full test run and the go-live

**What the author asked for:** asked "Put the branch on the live site,
after one more full run of the server tests?", the author answered "Yes,
test and go live". After the run the AI asked again with the numbers; the
author answered "Yes, go live" and, for one log line that a test left
behind, "Yes, remove it".

**What the AI did**

- It ran all 680 server tests. 678 passed and 2 failed. It read both
  failures, found a cause outside the system for each, and ran the two
  files again: 51 of 51 passed.
- It did not go live on its own after the failures. It showed the author
  the numbers first.
- It removed the one log line with the author's word and read the counts
  back.
- It moved the main branch to the tested version and checked the public
  address from outside, before and after, without signing in.

**What the author has to check**

- Sign in on the public address and open a page of each role.
- The thesis must say "678 of 680 in the full run, the rest in a second
  run", not "all tests passed in one run", for the final version.

## 2026-12-07: the sign-in check on the public address

**What the author asked for:** "Yes, put on main" for the two commits of
documents. Then the author signed in as the four test roles and answered
"All four fine".

**What the AI did**

- It moved the main branch forward by the two commits of documents and
  checked the public address from outside.
- It read the security event log. The author's first four sign-ins were on
  the author's computer, not on the public address. The AI said so and
  opened the public address in a browser tab. It typed nothing there.
- After the author's second check it compared the log with the record of
  the server on the author's computer and wrote the result into
  `docs/limitations.md`.

**What the author has to check**

- The pages behind the sign-in on the public address, one by one, if the
  thesis is to claim more than the sign-in.

## 2026-12-07: a new order in seven groups; Group A (fix what exists)

**What the author asked for:** "Build what is still not built, in the
groups below, in this order." Seven groups, one at a time, with a stop
and a short report after each. The order is kept word for word in
`docs/build-order-2026-12-07.md`. Group A has three items: say who reads
the messages of a report and who wrote each one; make every action look
like a button of at least 44 px; say plainly when and where the student
makes the visit code.

**What the AI did**

- Before it wrote the note about the readers, it checked the list in the
  order against the rule in the code. The list was right.
- It wrote the three changes, 14 new unit tests, new expectations in
  three server test files, and the documents of the group.
- It read all 97 page files for buttons and links with a script, and then
  measured 31 page openings in a browser with test accounts.
- It ran the unit tests and three server test files, and compared the row
  counts of every table before and after the server tests.

**What did not go smoothly**

- Seven older unit tests failed after the change, because they described
  the older look or the older shape of a message. The AI updated each one
  on purpose, with a comment and the date. None was made weaker.
- One new text was the same in English and Lithuanian (it held only
  placeholders). A test caught it; the line is now put together in the
  component.
- The browser measurement found one button that the first version of the
  new test had let through ("More" had no border). The test was made
  stricter.
- Two of the requirement numbers the AI chose were already in use. It
  noticed this while writing the documents and gave the new requirements
  free numbers before anything was committed.
- The clean-up after the server tests removed 4 notifications of test
  accounts that were there before the tests started. The AI saw it in the
  row counts and told the author.

**What the author has to check**

- The three items in a browser, with the test list of the report on
  Group A.
- Whether the border on "Help", "Sign out" and "Cancel" is wanted. It
  differs from the prototype.
- The Lithuanian words of the new texts.
- Whether the change goes to the public address. It is on the working
  branch only.

## 2026-12-08: Group B (documents for the thesis)

**What the author asked for:** "Yes, start Group B". Group B of the order
of 7 December has three items: a user guide for each role with a test
checklist for each role; a threat model; one table that links every
requirement to its tests.

**What the AI did**

- It wrote a script that reads the requirements file and the title of
  every test and writes the table. It did not write the table by hand.
- It took the steps of the five user guides from the manual inside the
  system, and wrote the rest of each guide (what the role can and cannot
  do, the test checklist, the limits) from the texts of the pages, the
  requirements and the module documents.
- Before it wrote the threat model, it had a second AI session read the
  code for 32 statements about security, with the file and the line for
  each answer. It then checked six of the answers itself in the code.
- It wrote 22 unit tests that keep the three documents true: the table
  must be up to date, the guides must have the steps of the manual, and
  every requirement and every test that the threat model names must
  exist.
- It ran all unit tests, the type check and lint.

**What did not go smoothly**

- The second reading found that several sentences in the project's own
  documents were too strong. "Every route" runs inside the error handler:
  seven do not. "Every request body" is checked against a description:
  a few fields are checked by hand. It also found gaps nobody had written
  down: the server does not check the age of a session; the request for
  a new password writes no log line; an older checking script is out of
  date. The AI wrote them into the threat model and the limitations. It
  fixed none, because the group is documents only.
- The table showed that only 205 of the 255 requirements have a test
  with their number in the title, and that 262 tests have no number. The
  AI wrote this down as it is.
- The AI did not do the test checklists in a browser. Doing them writes
  rows into the live database, and some stay for good.
- One new test failed at first because a sentence of a guide was broken
  over two lines; the sentence got a line of its own.

**What the author has to check**

- Read the threat model, most of all section 6 (what is left open). The
  AI can list threats it knows; it cannot know which ones matter most for
  a real dormitory.
- Decide whether one of the gaps should be fixed before the defence. The
  smallest are the fixed address in the reset e-mail and the log line for
  a reset request.
- Do at least one test checklist by hand, or say in the thesis that none
  was done.
- Whether a guide, the threat model or the table should be an appendix of
  the thesis.

## 2026-12-08: Group C (small features for students)

**What the author asked for:** "Yes, start Group C". Group C of the order
of 7 December has four items: office times; "Ask again"; moving out; "I
have paid". The author approved the list of database additions once
("Yes, add them").

**What the AI did**

- For each item it wrote a short plan, then the rules as a pure module
  with unit tests, then the server part, the addresses and the page.
- It added the database parts through the set-up script only: one table
  and columns in three tables. Nothing that existed was changed.
- It wrote four files of server tests and ran them against the live
  project with test accounts. It counted the rows of all 29 tables before
  and after.
- It looked at the new parts of the pages in a browser, signed in as test
  accounts.
- It updated the requirements, the module documents, the data inventory,
  the limitations, the decisions (D95 to D98), the manual inside the
  system and the user guides.

**Choices the AI made, and why** (also in `docs/build-plan.md`)

- "The promised time" of "Ask again" is a time the system already shows.
  The AI added no new setting, because no dormitory could confirm one.
- A move-out can be confirmed only from the day of moving out on. The
  order says that on confirmation the stay ends, the bed is free and the
  account is suspended. Confirming a week early would lock the student
  out a week early.
- "I have paid" changes no sum. Otherwise a student could make the page
  of the office look as if money had arrived.

**What did not go smoothly**

- The work was stopped once by the usage limit of the AI tool, after
  three of the four items. Four unit tests failed at that moment; the AI
  said so and went on later.
- Five older unit tests and two older server tests failed after the
  changes. Each was looked at: all seven described the system as it was
  before (for example "the student's payments page has no button"). They
  were changed on purpose, with a dated comment, not weakened.
- Three checks of the new server tests were wrong at first (the name of
  the test administrator; one moment written in two forms). The checks
  were corrected, not the application.
- In the first run of one file the local development server answered two
  requests with code it had not loaded again yet. The second run passed
  with the same application code. The AI wrote this down as its own
  reading of the server's log.
- The run of all server tests gave 715 of 720. The AI read each of the
  five failures: two were its own outdated checks, one comes from data in
  the live project that no test made, and two did not happen again and
  have no known cause. Reading its own new code again before the commit,
  the AI also found two faults: reports with the mark beyond the first 50
  would have been hidden from the queue, and a move-out confirmed after a
  change of room would have left the new stay running. Both were
  corrected the same day and are described in the module documents.

**What the author has to check**

- Try the four features by hand with the test accounts (the report on
  Group C gives at most five clicks for each).
- Enter the real office times, or say in the thesis that none are
  entered.
- Decide whether "confirm only from the day of moving out on" is what the
  office wants. The other way needs a timed job (`docs/later.md`).
- The Lithuanian text of the new parts is a draft by the AI.
- The threat model was not written again for the four features.

## 2026-12-08: Group D (the warden's work)

**What the author asked for:** "Start Group D". Group D of the order of 7
December has three items: guests; keys; incidents. The author approved
the list of database additions once ("Yes, add them").

**What the AI did**

- For each item it wrote a short plan, then the rules as a pure module
  with unit tests, then the server part, the addresses and the pages.
- It added five tables through the set-up script only. Nothing that
  existed was changed.
- It wrote three files of server tests and ran them against the live
  project with test accounts, then all server tests in one run. It
  counted the rows of all 34 tables before and after.
- It looked at the new pages in a browser, signed in as test accounts,
  and pressed only "Cancel" on every question.
- It updated the requirements, three new module documents, the data
  inventory, the limitations, the decisions (D99 to D101), the manual
  inside the system, the user guides and the draft of the privacy notice.

**Choices the AI made, and why** (also in `docs/build-plan.md`)

- "The roommate agrees first" became "every other student who lives in
  the room that day", and one "no" refuses the visit. The host is not
  told who said no.
- "A guest without permission may not enter" became a rule of the
  server: only a visit that is approved for today can be checked in. The
  AI added no visiting hours, because no dormitory gave any.
- A key has no row of its own. The system stores what happened and works
  out where the key is, so the history cannot be changed quietly.
- The fee for a replaced key is one default amount in the settings file,
  marked as not confirmed. Only an administrator marks it; the warden
  does not handle money.
- An incident can never be changed, and a student never learns who else
  is named. The office does not see incidents, because the order names
  only the warden and the student concerned.

**What did not go smoothly**

- Older unit tests failed after the changes (the lists of tabs, the
  manual, the table of requirements). They described the system as it
  was before. They were changed on purpose with a dated comment, not
  weakened.
- A comment with a date made the test of the settings file fail: to that
  test the date looked like a telephone number. The comment was changed.
- In the first run of the keys file one request was answered with "no
  permission" after a lost connection to the database, and four later
  tests failed with it. The AI read the server's log before it changed
  anything. The application code was not changed; the test now reads the
  fee before the board. The second run passed.
- That showed a weakness that is older than Group D: a warden whose
  dormitory cannot be read is told "no permission" and not "try again".
  It is written down and not fixed.
- The roommates' part could not be tested through a real shared room,
  because the test students who share a room share it with real
  students. The AI tested the rules on rows the test wrote itself, and
  says so in the documents.
- The run of all server tests gave 744 passed, 2 failed and 10 not run,
  of 756. The AI read each: one failure comes from data in the live
  project that no test made (the same as in Group C); one was a read of
  the database by the test itself that timed out; and the ten tests of
  one file did not run because the process of that file stopped, for a
  reason the AI does not know. The two files were run again and passed,
  26 of 26. The other files were not run again.
- After the runs the security event log had three lines that the tests
  did not remove, and seven more from the look in a browser (sign-ins
  and sign-outs of test accounts). The AI listed them for the author and
  removed nothing.
- In a picture of the keys page the key of both beds of one room was
  offered for the same student. The AI checked the rule before it wrote
  anything: the student has no bed chosen, so either key may be handed
  over, and after one is handed over the other is no longer offered. It
  is the rule as written and tested, not a fault.
- Reading its own code again, the AI found three limits it had not
  planned: a guest of a host who has moved out can still be checked in;
  the column for the students of an incident has a fixed size; the keys
  page reads every key event each time. It wrote them into the documents
  and did not change the code one day before the deadline.

**What the author has to check**

- Try the three features by hand with the test accounts (the report on
  Group D gives at most five clicks for each).
- Create a real warden account for each dormitory, or say in the thesis
  that there is none.
- Decide the amount of the fee, the rules for guests, and whether the
  office should read incidents.
- Decide how long the names of guests and the incidents are kept.
  Nothing removes them today.
- The Lithuanian text of the new parts is a draft by the AI.
- The threat model was not written again for the three features.

## 2026-12-08 and 2026-12-09: Group E (nice to have)

**What the author asked for:** "Start Group E". Group E of the order of 7
December has nine items: merging duplicate reports; "Assign to" offers
only technicians of the right trade; notices as a draft, edited and sent
as a notification; closing and editing a staff account; statistics for a
period by date, for one dormitory, with the reports behind a number;
cleaners in the staff list and all open work to somebody else in one
click; a photo of the finished repair; an emergency help page without
signing in; a poster page and a monthly summary to print. The author
approved the list of database additions once ("Yes, add them").

**What the AI did**

- For each item it wrote a short plan, then the rules as a pure module
  with unit tests, then the server part, the addresses and the pages.
- It added to the database through the set-up script only: ten columns
  in four tables (`dormitories`, `fault_reports`, `office_notices`,
  `users`), two indexes, and one more allowed value in each of two
  lists ("merged" as a kind of history line, "duplicate" as a kind of
  ending). No table was added, and no row or value that existed was
  changed.
- It wrote four files of server tests and added tests to two older
  files, and ran them against the live project with test accounts. Then
  it ran all server tests in one run, twice (see below), and counted the
  rows of all 34 tables before and after.
- It looked at the new pages in a browser, signed in as test accounts,
  and pressed only "Cancel" on every question.
- It updated the requirements (thirteen new ones; six older ones changed
  their state), the module documents, the data inventory, the
  limitations, the threat model (one row and a note), the decisions
  (D102 to D110), the manual inside the system, the user guides and the
  draft of the privacy notice.

**Choices the AI made, and why** (also in `docs/build-plan.md`)

- A trade is a category of fault, so no second list is kept. A
  technician with no trade repairs everything, so every account that
  existed works as before.
- An administrator edits and closes the account of a technician, a
  warden or a cleaner, never the own account and never another
  administrator's. The role and the e-mail address cannot be changed. A
  technician with unfinished jobs, or a cleaner with areas, cannot be
  closed before the work is given to somebody else.
- A merge copies nothing from the merged report to the kept one, so
  nobody reads what they could not read before. Only an administrator
  merges, and only before work has started.
- One photo of the finished repair for one report, through the same
  checked upload as the photo of a fault.
- A notice that is published never becomes a draft again. "Also send as
  a notification" sends once.
- The emergency page and the poster need no sign-in, but **no address
  under `/api` was opened for people without a session**. The system
  itself knows only 112; an administrator enters one duty number for
  each dormitory after a question that says the number becomes public.
- The poster has no QR code, because the order says not to build one.

**What did not go smoothly**

- Older unit tests failed after the changes, because they described the
  system as it was before. They were changed on purpose with a dated
  comment, not weakened.
- **The first run of all server tests, on 8 December, lost the Internet
  connection** after about a quarter of an hour: 325 tests passed, 18
  failed and 448 did not run, and the clean-up of the tests could not
  finish. It left two made-up warden accounts and 63 lines about test
  accounts in the security event log. The AI listed them, asked the
  author, and removed exactly these after the answer "Remove both".
- **The second run, on 9 December, lost the connection again**, near its
  end: 605 passed, 2 failed and 184 did not run. One failure is the old
  one about a report that no test made. The other was a real finding: an
  older test still expected that a technician is refused when uploading
  a picture. Since item 20 a technician may upload one, so the test was
  out of date. It was changed on purpose with a dated comment; the
  administrator is still refused. The six files that had failed or not
  run were then run again: 203 of 203 passed. So 790 of the 791 tests
  passed in the full run or in the later run of their file.
- The second run also left rows behind, because the clean-up of one
  file could not finish: a made-up dormitory with one room type, two
  rooms and four beds, and 94 lines about test accounts in the security
  event log. The AI checked each row, asked the author, and removed
  exactly these after the answer "Remove both".
- Several server tests run the daily job of the system, and the job
  works on the live data. In the second run it removed one visit code
  that no test had made; the code had run out more than a day before,
  so the live job would have removed it the next night. The tests then
  removed the log line of that job run with their own lines. The AI
  wrote this down as a limit of the tests and changed nothing.
- The AI wrote one sentence into the student's guide that it had not
  checked ("you do not see the other report when it is about a room that
  is not yours"). It replaced it with what the code does.
- One older requirement (FR-UX-11, announcements) had a state that the
  counting script could not read ("Covered in a simple form … not
  checked against every word"). The AI read the requirement against the
  code, found each part built by the notices of the office, and wrote
  that state.

**What was not run or not seen**

- Sending a notice as a notification, and saving a duty number, were
  never run: both would reach real students or become public.
- Giving away the areas of a cleaner was not run on the server (there is
  one test cleaner). Giving away the work of the first test technician
  was not run, because that account holds a report that no test made.
- Three hourly limits of Group E were not reached in a server test.
- Not seen in a browser, because no such data existed and none was
  made: a merged report, a photo of a finished repair, a closed
  account, work given to somebody else, a draft in the list, and a duty
  number on the public pages.
- The look found one fault: on a phone the monthly summary scrolled
  sideways by 23 px. The box of its tables now scrolls inside itself.
- Nothing was printed on paper.

**What the author has to check**

- Try the nine features by hand with the test accounts (the report on
  Group E gives at most five clicks for each).
- Enter the real duty numbers, or say in the thesis that the emergency
  page shows only 112.
- Decide how long the photo of a finished repair is kept. Nothing
  removes it today.
- The Lithuanian text of the new parts is a draft by the AI.
- The threat model was not written again for the nine features, except
  for the row about closing an account.

**Two changes on 9 December that are not items of Group E**

- The author looked at the button "Check for new messages" and asked
  for such buttons to be darker, "so the user can see that". The AI
  changed the two outline styles that all pages share: a dark grey
  border, black words and a white fill. It counted the places that use
  them (108 and 79) and found none that sets a colour of its own, added
  checks to an existing unit test, and looked at two pages in a browser.
  The contrast figures in `docs/buttons.md` are worked out from the two
  colour values, not measured with a tool.
- After the state of FR-UX-11 was rewritten, a unit test failed: it had
  allowed exactly that one requirement to have a state of its own. The
  test now allows none. This makes the test stricter, not weaker.

## 2026-12-09, evening: applications for a room (item 34, first part)

**What was asked.** The owner, during the work on Group E: "can you make it
so that the studesnta rae able to apply for a dorm room via a form for
registering and then thet admin will get the request and they can accept or
rejct ther request with a valid reason response". Asked whether to build
it on the day the thesis is due, the owner first answered "After hand-in"
and then "build it now". Later the same evening: "and also for the paper
update it with this and also fix the formating according to the
methodological guideline and also make sure to check if everything meets
the requrements and also digrams meet the requirements", and "try to make
a completed verison of teh paper and as well as the production ready
product".

**What the AI did.** It read the closest module (requests to the office),
added one table to the set-up script, showed the project ID and the output
of the read-only check ("486 already present, 2 missing") and added the
table after the owner's "Yes, add it". It wrote the rules
(`lib/applications.ts`), the server part, three addresses, the public page
`/apply`, the administrator's page, the words in English and Lithuanian, a
step of the manual and of the administrator's guide, a point of the
privacy notice, 29 unit tests and a file of 11 server tests. It ran the
server tests twice, compared the row counts of all tables before and
after, and looked at both pages in a browser. It wrote
`docs/applications.md` and the rows in the other documents. A second AI
session, started by the first, read the faculty's guidelines (66 pages)
and the thesis (79 pages) and listed where the thesis does not meet them;
a third one was started to correct the thesis and to build it again.

**Choices the AI made (D111).** A code instead of an e-mail, because the
system sends no e-mail for this. The code is not stored; the row ID is a
hash of it. Two limits instead of a CAPTCHA, because the content security
policy allows no script of another site. A strict form: any field that is
not in the form is refused. The notification to administrators does not
name the applicant. One decision, never changed. Accepting makes no
account. "Any dormitory" is allowed. The plan shown to the owner before
"build it now" held the form without an account, the one table, the code,
the decision with a required reason and that accepting makes no account.
The hash, the two limits, the strict form, the notification without a
name and "any dormitory" are the AI's own choices; the owner was not
asked about them.

**What did not go smoothly.**
- A first version of the form's schema answered a wrong telephone number
  with "Invalid input". The unit test showed it and the schema was
  changed.
- Three checks in the AI's own new unit tests were wrong (a pattern that
  matched the first line of a function, a word that also stood in a
  comment, a shell command that ate two backslashes). They were corrected;
  no existing test was weakened.
- Two existing tests were changed on purpose, with a dated comment: the
  list of the administrator's "More" menu (one entry more), and nothing
  else. The manual step first named the form by a word of the public
  pages; a test refused that, and the step now uses the title of the page.
- The look by hand left three entries in the security event log of the
  live project (application sent, sign-in of the test administrator,
  application decided). The made-up application itself and the
  notifications about it were removed by the next test run.
- The check against the guidelines found that two diagrams of the thesis
  (the context diagram and the data flow diagram) had been garbled by the
  AI's own rebuild of the same morning: two drawing scripts had been run
  again without the third one that corrects them. It also found an old
  number in two figures and a wrong subtraction in the testing chapter.

**What was not run or not seen.** 39 of the 44 files of server tests after
this change (the new file and four related ones were run: 11 of 11 and 56
of 56). Accepting an application by hand. The pages on a real phone.
The feature on the public address. A reading of the Lithuanian text by a
person. The threat model was not redone.

**What the author has to check.** That the form asks for the right things
for this dormitory office. The two limits (3 and 30). The sentence of the
privacy notice. Whether "any dormitory" should be allowed. The Lithuanian
words. And in the thesis: every changed paragraph and figure, because the
author answers for the text.

## 2026-12-09, late evening: publication, full test run, the thesis

**What was asked.** The owner, asked whether to put the new version on the
live site now or after handing in: "Go live now". Then: "also complete all
the still pending tsk and polish the paper too".

**What the AI did.** Before the push it checked that the working branch was
a plain step ahead of `main`, that the new code needs no new setting, that
the database held everything the code needs (the read-only check of the
set-up script: 503 present, 0 missing), that the health address of the
public address reported all settings as present, and that the checks on
GitHub and the preview build had passed. It pushed the branch to `main`
with one command. When the public address answered on the new page, it
checked it from outside, without signing in: six public pages, six pages
behind the sign-in, seven server addresses, the health address, and the
first page and `/apply` in a browser. It then ran all 802 server tests on
the local server (801 passed; the one failure is the known count of a
technician's reports), counted the rows of all tables before and after,
and changed the sentences of the documents that said "not on the public
address". A second AI session proofread the thesis and listed
contradictions and slips of grammar; the first one checked each against
the code before changing the text.

**Choices the AI made.** It did not sign in on the public address and sent
no application there. It did not remove the three log lines of its look in
a browser: "complete all the still pending tasks" is not a clear yes to
deleting from the security log. It did not start Group F or the rest of
Group G: these need the owner's part first (a second project for tests,
real rents, periods for the retention rules) and change the sign-in.
In the thesis it moved the record of the test runs and the table of test
examples from section 4.2 into Appendix 3, word for word, so that the main
text has 55 pages.

**What did not go smoothly.** The first page of the public address draws
its links in the browser, so a plain request did not show the new link; it
was then seen in a browser. A first patch of the thesis left a sentence
without a verb; the proofreading found it.

**What was not run or not seen.** Any page behind the sign-in on the public
address after the publication. An application sent on the public address.
The daily job of that night. The Lithuanian text read by a person.

**What the author has to check.** Sign in on the public address and open
the pages of each role. Read every changed paragraph of the thesis, above
all section 3.4.1, section 4.2 and Appendix 3. Decide about the three log
lines and about Group F.

## 2026-12-09, night: Group F (test project, restore, retention, second step, real details)

**What was asked.** The owner, asked whether to start Group F of the order
of 2026-12-07 now or after handing in: "Start Group F". The AI had
recommended to wait until after the hand-in.

**What the AI did.** It built the five items on the working branch. Item
23: a settings file and commands for a second, separate project, and a
guard that stops the server tests when the server works on another
project than the tests. Item 26: a second step at staff sign-in, with the
account service's own multi-factor sign-in. Item 27: a read-only command
that lists the details nobody has entered yet. Items 24 (restore) and 25
(retention, anonymising) were written by **two further AI sessions that
the first one started**, each with a list of the files it may touch; the
first session read their code and their reports, ran their unit tests and
wrote the shared documents. It read the provider's pages about the free
plan (two projects; a project without activity in the console is paused
after seven days) and wrote the finding into `docs/limitations.md`.

**What was run.** `npm test`: 1525 of 1525 in 76 files. Linter and type
check: clean. A build into the folder `.next-test`: clean. Read-only
against the live project: `npm run appwrite:check` (503 present, 2
missing) and `npm run details:check` (12 of 15 details open). **No
server test was run. Nothing was written to any project. The second step,
the restore and the retention rules were never tried against the real
service.**

**Choices the AI made.** The second step is optional, not forced. The
retention periods are a proposal and the rules are switched off until the
owner gives the periods. The button "Anonymise this student" removes data
by hand, which the working rules otherwise forbid; it is named as an
exception for the owner to confirm (D115). The answer of the health
address was left as it is and a second address was added for the mark of
the project. Three older unit tests were changed on purpose and are named
in `docs/dfrmms-progress.md`. The thesis was not changed: it describes
the published version.

**What the owner must check.** That the test project is a new, empty
project. The retention periods. The two new columns. Whether the button
"Anonymise this student" should exist. The Lithuanian words of the new
pages (a draft).

**Later the same night.** Asked which retention periods the system should
use, the owner chose "Use your proposal". The AI wrote the choice into the
comment of the settings file, the words of the page, the documents and
decision D118. It left the rules switched off: the answer was about the
periods, not about removing data. It did not change the privacy notice.

## 2026-12-09, late night: the two missing security limits (D119)

**Module:** the sign-in and the request for a password-reset e-mail
(SEC-02, SEC-13). The owner, asked "Shall I build the two missing security
limits on the working branch now?", answered "Yes, build them".

**What the AI generated or changed.** In `lib/auth-rules.ts` one rule for
counting inside a window (`afterCounted`), the numbers of the new limits
and the words of the two refusals; the old lockout per e-mail address now
uses the same rule with its old numbers. In `lib/server/throttle.ts` the
new counts, kept in the existing table `auth_attempts` under row IDs made
from a keyed hash. The sign-in route checks the network address before the
identity service is asked and counts every failure for it; the reset route
checks and counts the e-mail address and the network address and writes a
refusal to the security event log. 14 new unit tests
(`tests/unit/sign-in-limits.test.ts`) and a new file of server tests
(`tests/api/sign-in-limits.test.ts`). The documents: requirements (SEC-02,
SEC-13), limitations (section 3 and row 44 of section 1.2), threat model,
data inventory, personal data, build plan (D119), later (section 19).

**What was run.** `npm test`: 1539 of 1539 in 77 files. Type check and
linter: clean. A build into the folder `.next-test`: clean (105 pages).
`npm run trace`: 297 requirements, a test carries the number of 254.
**No server test was run. Nothing was written to any Appwrite project.
The limits were never tried against a running server.**

**Choices the AI made.** The numbers (30 failures in 15 minutes per network
address; 3 reset requests an hour per e-mail address and 10 per network
address); no database addition; the computer itself is not counted per
network address; a failure to write a new count does not fail the
request. One older server test (`tests/api/auth.test.ts`) got one more
clean-up line for the new count row of its made-up address; no check was
changed. The thesis was not changed: it
describes the published version.

**What the owner must check.** The three numbers, above all whether 30
failures in 15 minutes can happen in one building by mistake. That the
server tests are run once, on the test project or on a local server with
the owner's word, before this is published.

**Later the same night: the server tests.** Asked "Run the 3 new server
tests now on your computer (live database)?", the owner answered "Yes, run
them". The AI ran them together with `tests/api/auth.test.ts`, which tests
the sign-in that the change touches. The first run, against the local
development server, failed 15 of 22: that server still held an old copy of
`lib/server/throttle.ts`. The AI did not restart the owner's server for
this; it started the production build it had made earlier on port 3200,
and the second run there passed 22 of 22, 0 failed, none left out. The
rows of every table were counted before, between and after the runs: the
second run changed nothing; the clean-up of the runner after the first run
removed 6 notifications addressed to test accounts that were there before.

## 2026-12-10: Group G (events, rules, agreement, fines, cleaning, onboarding, report, import, Ukrainian)

**Module:** Group G of the owner's order of 2026-12-07, items 28 to 36 (item 34 finished). The owner wrote "NEXT"; asked once for the list of database additions, "Yes, add them"; asked which language to add, "Ukrainian".

**What the AI generated.** The plan (`docs/group-g-plan.md`), the eight tables in `scripts/appwrite-setup.mjs`, and for each item a pure module of rules, a server module, routes, pages, texts in English and Lithuanian, unit tests, a server test file and a module document: `docs/dorm-events.md`, `docs/dorm-documents.md`, `docs/fines.md`, `docs/cleaning-requests.md`, `docs/onboarding.md`, `docs/student-import.md`. Decisions D120 to D127. The Ukrainian file `lib/messages/uk.ts` (2,925 texts) was written by eight helper agents of the same AI tool, each translating one part from a glossary the AI wrote; a script checked every part for the same keys and placeholders; three texts left in English were corrected by hand.

**How it was checked.** `npm test`: 1611 of 1611 in 85 files; `npm run lint` clean; four production builds. Server tests against a fresh build on port 3200: events 9 of 9, rules/agreement/confirmations 9 of 9, fines 6 of 6, cleaning 5 of 5, onboarding 4 of 4, students from a file 3 of 3 with 2 left out (the invitation e-mail, D45); older files touched by the change: students 70 of 70 and roles 27 of 27 (a first run was lost to a crash of the local test server, exit code 3221226505; in a second run the roles file lost 11 tests to a dropped Internet connection, and its clean-up could not run: 1 made-up warden account and 39 log lines of test accounts were left, listed for the owner). On 11 December 2026, with the owner's word "Yes, remove exactly those", the 1 account, its profile row and the 39 lines were removed; afterwards every table had the counts of before that run, plus the line of the live site's nightly job. The rows of all 43 tables were counted before and after every run: no difference. One test of the AI was wrong (it expected a test account to have a student ID) and was corrected. Older tests changed on purpose and said so in their comments: the tabs and routes of the roles test, the number of texts of the Statistics page, the list of languages.

**What the owner decided and what was not done.** Nothing was published and `main` was not touched. Not built on purpose: QR codes, check-in photos, deposits and payment reminders (DO NOT BUILD); a graph per week; invitations for staff; `uk` as a profile language (not in the approved database list). The texts of the dormitories are not written by the tool (no invented legal wording).

**On 11 December 2026: the invitation e-mail.** Asked "Run the 2 tests that send an invitation e-mail to a made-up address?", the owner answered "Yes, run them". The AI ran `tests/api/student-import.test.ts` with `DFRMMS_SEND_TEST_INVITES=yes` against the build on port 3200: 5 of 5 passed. In the same minutes 5 failed sign-ins to a real account were sent to a local server on this computer (the AI's tests sign in test accounts only); the clean-up of the test file removed 2 of those log lines, a known limit of the helper that removes test log lines; the AI reported this to the owner and wrote it into `docs/limitations.md`, section 1.1.

## 2026-12-11: Russian in place of Ukrainian (D128)

**Module:** the third language of item 36. The owner, after asking what "UK" on the switch was: "take out ukrainian and put russian istead of that".

**What the AI generated.** `lib/messages/ru.ts` (2,925 texts), written by eight helper agents of the same AI tool from a Russian glossary the AI wrote; a script checked every part for the same keys and placeholders. `lib/messages/uk.ts` and its test were removed; `lib/locale.ts`, the language tests and the documents now name Russian. The text is an unchecked draft; nobody who reads Russian has read it.

## 2026-12-11: the oldest requirement tables corrected

**Module:** `docs/requirements.md` only; no code. Asked what else is missing, the AI found that sixteen rows of the oldest tables still said "To build" for parts that were built later under other numbers, and told the owner; the owner: "Yes, fix them".

**What the AI changed and how it was checked.** Each row was compared with the code and with the newer rows before its state was changed: for example the mark for a starting password is set for every role (so FR-05 is built under FR-STU-04 and FR-STU-14), while FR-34 is only partly met (the retention rules keep fault reports). Five rows stay "To build": FR-27, FR-I, FR-UX-06, FR-UX-07, FR-UX-17. `npm run trace` and `npm test` (1611 of 1611) afterwards.

## 2026-12-11: the rows marked "Partly"

**Module:** seven requirement rows that said "Partly" (`docs/partly-plan.md`). The owner: "Now marked as \"partly\" make it". Before any code the AI wrote a plan of at most ten lines for each row and asked three questions; the owner chose: reminders stay out, photos 12 and closed reports 36 months, and one table and eight columns may be added to the database.

**What the AI wrote.** The rules, the server parts, the routes, the pages and the texts in three languages for: more notices to the students of merged reports; ticks for the times in the room; a home address and two more emergency contacts; community roles; a waiting list, withdrawing and "Accept and add the student" for applications; two retention rules for old photos and closed reports; and the new points of the privacy notice. 51 new unit tests and 14 new server tests (one of them needs the invitation switch and was not run).

**How it was checked.** Unit tests, the type check, the lint and a production build; the server tests with the test accounts against a fresh build, with the rows of all 44 tables counted before and after. Older tests that pinned a line the change replaced were updated on purpose, each with a dated comment; none was removed.

**What went wrong and was corrected.** Three of the first thirteen server tests failed because the tests compared two spellings of the same moment and read the wrong field of an answer: the tests were corrected, not the code. Three older test files stopped once each on a time-out and passed on a second run; one of them left 18 test rows behind, and a later run 1 more; they were listed for the owner and not removed by hand. The owner then answered "Yes, remove them", and exactly those 19 rows were removed with a script that first proved each one to be a test row and stops when a count differs. A comment in the settings file that held a date was read by an older test as a telephone number and was reworded.

**What the AI could not do.** Check the privacy notice as a lawyer; open the new pages in a browser while signed in (done later the same day on the owner's word, with test accounts on the local site; the result is in `docs/limitations.md`, and two out-of-date texts it found were corrected); run "Accept and add the student" with its e-mail; try the removal of old reports against a database. The Lithuanian and Russian texts are drafts that nobody has read.

## 2026-12-12: the check before publishing

**What the AI did.** On the owner's question whether anything is unfinished and whether the work can be published, it ran the type check, the lint, the unit tests, a fresh build and all server tests, compared the database with the setup script, read the public health page and listed what is still "To build", "Partly" and "Not verified" in `docs/requirements.md`.

**What went wrong and was corrected.** The server tests failed in different places in each run. The AI first suspected its own server code, then measured: a small tracer in the test build named the calls that waited, and a read-only script without the web server lost answers in the same way. The cause was the connection of the computer, not the code. One real defect was found by the first run of the second-step server tests: the account service's own limit on codes was answered "500". It was corrected to "429" with a unit test (D134). The last server test of that file was changed on purpose (an account of its own, stricter expected answers, clean-up of its rows).

**What the AI could not do.** Get one clean run of all server tests on this connection; say whose fault the lost answers are; remove the rows that broken-off runs left in the live project (2 made-up accounts, 3 rows of the sign-in limit, 98 log lines) without the owner's word; decide to publish.

## 2026-12-12: the publication

**What the AI did.** The owner read the list of what is not built, not finished and not proven and answered "Yes, publish now". The AI put the tag `thesis-version-2026-12-09` on the version that the thesis describes, moved `main` forward to `7706b73` with a plain push, waited until the public address served the new version, and checked it from outside with read-only requests and four public pages in a browser. It counted the rows of all tables before and after: no count changed.

**What the AI changed in the documents.** The lines that said "not published" now give the day of the publication; rows of the history were kept as they were written. Three out-of-date lines were corrected on the way, each from what the runs of 12 December showed: the row FR-06 still said that the server tests of the second step were not run, and the rows on anonymising and on the retention rules still said that two columns were missing and that their server tests were not run.

**What the AI could not do.** Sign in on the public address (it types no password there), so nothing behind the sign-in was tried there; get a clean run of all server tests before the publication; remove the rows that the test runs of 12 December left in the live project without the owner's word.

## 2026-12-12: the test leftovers removed

**What the AI did.** Asked "Remove the test leftovers from the live database now?", the owner answered "Yes, remove them". The AI wrote a script with two steps. The first only reads: it proves for each thing that a test made it, and it stopped once, because the AI had named the wrong test file as the maker of one account; the proof was corrected, not loosened. The second deletes exactly the listed things and would have stopped before the first delete if the list had differed. Removed: 2 made-up accounts, their 2 profile rows, 3 rows of the sign-in limit and 98 log lines.

**How it was checked.** None of the 105 things can be read any more; the 14 standing test accounts are there; the row counts of all tables and of the accounts are the ones from before the test runs, plus the one line of the daily job, which was kept. The public address answered as before.

## 2026-12-13: the thesis, new screenshots, out-of-date notes

**What the AI did.** The owner wrote "update the thesis to the new version". The AI measured the published version again (requirements, tests, files, routes, tables, commits), changed the numbers and the text of the thesis from the notes of the repository, moved detail into a new appendix so that the main part keeps 55 pages, and built the Word and PDF files again. The thesis is kept outside the repository. Asked "Retake the four screenshots so they show the current pages?", the owner answered "Yes, retake them". The AI built the published code and ran it on the author's computer. A script signed in as the test student and the test administrator, replaced real names in the page by placeholders, hid the student's welcome cards in the picture only, took the pictures and signed out. It pressed nothing that saves.

**What the AI changed in the documents.** Asked "Correct the two out-of-date notes in the repo?", the owner answered "Yes, correct them". The two notes were the note of SEC-17 in `docs/requirements.md` and rows 42 and 43 of section 1.2 of `docs/limitations.md`. They said that the two columns of the retention rules were missing, that the server tests of these rules were not run and that nobody had opened the page "Data retention". The same statements stood in more places, and the AI corrected those too: the rows FR-RET-02 and FR-RET-03 of the requirements, the row of SEC-17 in section 3 and the row of Group F in section 5 of the limitations, `docs/retention.md` (sections 1, 7 and 8), one row each of `docs/data-inventory.md` and `docs/personal-data.md`, one line of `docs/later.md`, and the comment at the top of `tests/api/retention.test.ts`. Most corrected places say that they were corrected and what they said before. No code and no test was changed. Asked "Push this commit to GitHub (working branch and main)?", the owner answered "Yes, push both", and the AI pushed the notes to both with a plain push.

**How it was checked.** Each correction rests on a record: the columns were added on 10 December with the owner's word and the server tests of the retention rules passed on 11 and 12 December (`docs/dfrmms-progress.md`; the row FR-33), and the page was opened on 11 December (`docs/limitations.md`, section 5). Read only, on the live project: the check of the set-up script found nothing missing (634 present), none of 23 profiles carries the mark of anonymising, and the security event log holds 6 lines from the screenshots (3 sign-ins and 3 sign-outs of the two test accounts), which stay. Type check clean; unit tests 1663 of 1663.

**What the AI could not do.** Say whether the box "Anonymise" was seen in the browser on 11 December: it was not written down. Run the retention rules in the mode "on": that belongs on the test project, which does not exist yet. The thesis counts the commits up to the published version; a commit made after it is not counted there.
