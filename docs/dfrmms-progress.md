# DFRMMS upgrade: progress

Checklist for the owner's document `docs/dfrmms-upgrade.md` (2026-11-28) in
the order the owner set on 2026-11-29. A step is ticked only when it is
built, tested and accepted by the owner.

**A new session starts here:** read this file, then `docs/dfrmms-upgrade.md`
(the rule and the answers at its top come first), then continue at the first
unticked step. The working rules are in `docs/build-plan.md`, section 2, and
every decision is in its section 3 (D1 to D62). **The owner's prototype of
the administrator's pages is in `docs/prototype/admin` (kept on the owner's
computer, not in git): look at the picture of a page before building it.**

**Status on 2026-12-12: everything on the working branch is published (the newest; the paragraphs below are older and are kept as they were written).** The owner was shown what is not built, not finished and not proven, was asked "Publish the working branch to the live site and GitHub main now?" and answered "Yes, publish now". `main` was moved forward to `7706b73` with a plain push (25 commits, no force); the version before it, which the thesis describes, has the tag `thesis-version-2026-12-09`. **The public address runs `7706b73` since about 06:04 UTC:** Group F, the limits of D119, Group G, the rows that were "Partly" and the correction D134 are live. After it the public address was checked from outside only: nine public pages, 18 pages behind the sign-in, 23 server addresses and the health address with read-only requests, and four public pages in a browser with no error in the console. The row counts of all 44 tables and of the sign-in accounts were the same before and after. Nobody signed in there. **Open:** no full run of the server tests on this version was clean (the connection of the owner's computer; `docs/limitations.md`, section 5); the rows that the test runs of 12 December left in the live project (2 made-up accounts with their records, 3 rows of the sign-in limit, 98 log lines) were removed the same day on the owner's word ("Yes, remove them"; the last row of this file), so that is no longer open; the thesis describes the version of 9 December; the retention rules are switched off; the second sign-in step was never used with a real phone app; five rows of `docs/requirements.md` are "To build" and fifteen "Partly".

**Status on 2026-12-10: Group G is built on the working branch and is NOT published (older; it was published on 2026-12-12).** The owner wrote "NEXT"; the plan is `docs/group-g-plan.md`. Asked once for the database list, the owner answered "Yes, add them": eight tables (`dorm_events`, `event_places`, `dorm_documents`, `document_acceptances`, `checklist_ticks`, `residence_confirmations`, `cleaning_requests`, `fines`) and the column `users.welcomeDoneAt`, with the two waiting columns of Group F; added with the set-up script and read back (614 present, 0 missing; 43 tables). Asked for a third language, the owner chose "Ukrainian"; on 11 December 2026 the owner asked for Russian in its place (D128). Built: **28** events (D120), **29** and **34** rules, agreement and residence confirmation (D121), **35** fines and appeals (D122), **31** cleaning for students and supplies (D123), **33** onboarding (D124), **32** the Statistics page as a printed or PDF report (D125; the graphs existed since 2026-12-05), **30** students from a file and the invitation e-mail (D126), **36** a map link and a third language, Russian (D127, D128). Unit tests 1611 of 1611 in 85 files; lint and build clean. Server tests of the new files: 36 passed, 0 failed, 2 left out on purpose (the invitation e-mail, D45); older files touched: students 70 of 70 and roles 27 of 27 (a first run was lost to a crash of the local test server, exit code 3221226505; in a second run the roles file lost 11 tests to a dropped Internet connection, and its clean-up could not run: 1 made-up warden account and 39 log lines of test accounts were left, listed for the owner). On 11 December 2026, with the owner's word "Yes, remove exactly those", the 1 account, its profile row and the 39 lines were removed; afterwards every table had the counts of before that run, plus the line of the live site's nightly job. **Since 11 December 2026** the 2 tests that send an invitation e-mail have passed too ("Yes, run them": 5 of 5). **What waits for the owner:** the texts of each dormitory (rules, agreement, confirmation text, welcome text, checklist) are not written, and "New here?" shows the addresses of the dormitories as they are on the Rooms page; retention periods for the new tables; a reader of the Ukrainian draft; the word to publish (publishing `dfrmms-upgrade` would include Group F, D119 and Group G). The thesis was not changed: it describes the published version.

**Status on 2026-12-09, late night: the two missing security limits (D119) are built on the working branch and are NOT published (older; they were published on 2026-12-12).** The owner, asked "Shall I build the two missing security limits on the working branch now?": "Yes, build them". Failed sign-ins are now also counted per network address (30 in 15 minutes block that address for 15 minutes, SEC-02), and the request for a reset e-mail has limits of its own (3 an hour per e-mail address, 10 per network address, SEC-13). Kept in the existing table `auth_attempts`: nothing was added to the database. Unit-tested (1539 of 1539 in 77 files). Asked "Run the 3 new server tests now on your computer (live database)?", the owner said "Yes, run them": with `tests/api/auth.test.ts` they passed 22 of 22 against a fresh production build on port 3200 (a first run against the development server failed 15 of 22, because that server still held an old copy of `lib/server/throttle.ts`; `docs/limitations.md`, section 1.1). `main` was not touched.

**Status on 2026-12-09, night: Group F is built on the working branch and is NOT published (older; it was published on 2026-12-12).** The owner, asked whether to start Group F now or after handing in: "Start Group F". The five items of Group F of the order of 2026-12-07 are built and unit-tested: **23** a separate database for tests (commands and a guard; `docs/test-project.md`), **24** restore from a backup (`docs/restore.md`), **25** retention rules and anonymising a student who left (`docs/retention.md`), **26** a second step at staff sign-in (`docs/second-step.md`), **27** the list of real details (`docs/real-details.md`). `npm test`: 1525 of 1525 in 76 files; linter, type check and build clean. **What waits for the owner:** (1) create the test project and run `npm run tp:env` (five steps in `docs/test-project.md`); until then nothing of items 23, 24 and 26 was tried against a real project, the restore was not tried, and the server tests of items 25 and 26 were not run; (2) the retention periods ("Ask me for the periods"): **answered on 2026-12-09, "Use your proposal" (D118); the rules stay switched off**; (3) approval of two new columns, `users.anonymisedAt` and `users.anonymisedById` (`npm run appwrite:check` on the live project: 503 present, 2 missing); (4) the word for the button "Anonymise this student", which removes data by hand (D115); (5) the real values of `docs/real-details.md` (12 of 15 details were open on the live project); (6) the word to publish. The public address still runs version `24f3b92`. Decisions D113 to D117. The thesis was not changed: it describes the published version. **Next for a new session:** when the owner writes "done" for the test project, show its project ID (never open the settings file), ask once, then `tp:check`, `tp:setup`, `tp:test-users`, `tp:dev`, `tp:test-api`, the restore try, and the server tests of items 25 and 26 there. Then Group G.

**Status on 2026-12-09, late evening, after the publication.** The owner: "Go live now", then "also complete all the still pending tsk and polish the paper too". **The public address runs the code of version `24f3b92` since about 16:26 UTC:** Group A, Groups C, D and E and the applications for a room are live. Before the push: the branch a plain step ahead of `main`, no new setting, the database complete (503 present, 0 missing), the health address fine, the checks on GitHub and the preview build passed. After it the public address was checked from outside only (public pages, redirects, refusals, health; the first page and `/apply` in a browser); nobody signed in there and no application was sent there. **All server tests after the publication: 801 of 802 in 44 files** (the one failure is the known count of a technician's reports); nothing left behind, the row counts of all 35 tables the same before and after. Unit tests 1388 of 1388. The documents that said "not on the public address" were changed (D112). The thesis was proofread and built again: 80 pages, 55 from the introduction to the conclusions. **Open:** the three log lines of the look in a browser are still in the security event log (not removed without a clear word); the owner has not signed in on the public address since the publication; Group F and the rest of Group G wait: Group F begins with the owner's part (a second project for tests).

**Status on 2026-12-09, evening, after the applications for a room (older; the paragraphs below are kept as they were written).** The owner, asked whether to build the application form now or after handing in, first said "After hand-in" and then "build it now". Built: item 34 of Group G, first part (`docs/applications.md`, D111): the public form `/apply`, the code, the page "Applications" of the administrator with "Accept" and "Reject". One new table `room_applications`, added with the set-up script after the owner's "Yes, add it" (project `6afa1cbf000cec97cead`). Unit tests 1388 of 1388 in 71 files; the new server test file 11 of 11, twice; four related files 56 of 56; the other 39 files of server tests were not run again. Commit `361c692` on `dfrmms-upgrade`; not on `main`. The thesis was checked against the faculty's guidelines the same evening and rebuilt. Groups F and G (the rest) wait for the owner.

**Status on 2026-12-09, after Group E (older; the paragraphs below
are kept as they were written).** The owner answered "Start Group E"
and approved the database additions once. **Group E, "nice to have",
is built on the branch `dfrmms-upgrade` and is not on the live site:**
merging duplicate reports (FR-REP-29, FR-REP-30, `docs/duplicates.md`);
trades, editing and closing a staff account, cleaners in the list and
all work to somebody else (FR-STF-06 to FR-STF-10, `docs/staff.md`);
notices as a draft, edited and as a notification (FR-NOT-09 to
FR-NOT-11); statistics between two days, for one dormitory, with the
reports behind a number (FR-STA-09, FR-STA-10); the photo of the
finished repair (FR-TEC-13, `docs/completion-photo.md`); emergency help
without signing in (FR-UX-03, `docs/emergency.md`); the poster and the
monthly summary (FR-UX-19, FR-UX-15, `docs/poster.md`). The database
has ten columns more in four tables, two indexes and two more allowed
values; no table more (34 tables); no row that existed was changed.
Tests on 2026-12-09: `npm test` 1,359 of 1,359 in 69 files; the type
check, lint and the build clean; all 43 server test files in one run:
605 passed, 2 failed, 184 did not run (the Internet connection was lost
near the end); the six files concerned run again 203 of 203, so 790 of
791 passed in the full run or in the later run of their file (see
`docs/limitations.md`, section 1.1). A test carries the number of 239
of the 286 requirements. What is not done: sending a notice as a
notification and saving a duty number were never run; a merged report,
a repair photo, a closed account and work given away were not seen in a
browser; nothing was printed. **On 2026-12-09 the owner also asked for
darker outline buttons** (`docs/buttons.md`); done on the same branch.
**Next: stop and report.** Groups F and G are not built. During the
work the owner asked for applications for a room (item 34 of Group G):
not started; a plan and the database additions come first.

**Status on 2026-12-08, after Group D (the paragraphs below
are kept as they were written).** The owner answered "Start Group D"
and approved the database additions once. **Group D, "the warden's
work", is built on the branch `dfrmms-upgrade` and is not on the live
site:** guests (FR-WAR-09 to FR-WAR-12, `docs/guests.md`); keys
(FR-WAR-13, FR-WAR-14 and the fee FR-PAY-12, `docs/keys.md`); incidents
(FR-WAR-15, FR-WAR-16, `docs/incidents.md`); FR-WAR-17 says that all
three are the warden's work in the warden's own dormitory only. The
database has five tables more (`guest_visits`, `key_events`, `key_fees`,
`incidents`, `incident_replies`; 34 tables); nothing that existed was
changed. Tests on 2026-12-08: `npm test` 1,254 of 1,254 in 62 files; the
type check, lint and the build clean; the three new server test files 36
of 36 (the keys file in its second run); all 39 server test files in one
run: 744 passed, 2 failed, 10 did not run; the two files concerned run
again 26 of 26 (see `docs/limitations.md`, section 1.1). A test carries
the number of 223 of the 273 requirements. What is not done: the live
project has no real warden account; a visit on the warden's board, a key
with a student, a key fee and a recorded incident were not seen in a
browser; the roommates' part was not run through a real shared room; the
threat model was not written again. The live site still runs `f9837af`.
**Next:** Group E (nice to have), after the owner's OK. Choices: D99 to
D101.

**Status on 2026-12-08, after Group C (kept as it was written).** The owner answered "Yes, start Group C"
and approved the database additions once. **Group C, "small features for
students", is built on the branch `dfrmms-upgrade` and is not on the live
site:** office times (FR-NOT-07, FR-NOT-08, `docs/office-times.md`); "Ask
again" (FR-REP-27, FR-REP-28, `docs/ask-again.md`); moving out (FR-STU-18,
FR-STU-19, `docs/move-out.md`); "I have paid" (FR-PAY-10, FR-PAY-11,
`docs/payments.md`, section 12). The database has one table more
(`move_out_requests`, 29 tables) and new columns in three tables; nothing
that existed was changed. Tests on 2026-12-08: `npm test` 1,191 of 1,191
in 59 files; the type check and lint clean; the four new server test
files 40 of 40; all 36 server test files in one run 715 of 720; six
files run again 174 of 175 (the one check that still fails counts the
reports of a test technician and is wrong because of a report that no
test made; see `docs/limitations.md`, section 1.1); five more files 88
of 89, and the file with that failure 12 of 12 when run again. A test carries the
number of 213 of the 263 requirements. What is not done: no real office
times are entered; "Ask again", the office's side of moving out and a
waiting charge were not seen in a browser; the threat model was not
written again. The live site still runs `f9837af`. **Next:** Group D (the
warden's work), after the owner's OK. Choices: D95 to D98.

**Status on 2026-12-08, after Group B (kept as it was written).** The
owner answered "Yes, start Group B". **Group B, "documents for the thesis", is written on the branch
`dfrmms-upgrade`:** one table that links every requirement to its tests
(`docs/requirements-tests.md`, `npm run trace`); a user guide with a test
checklist for each of the five roles (`docs/user-guide/`); a threat model
with 42 threats, of which 26 are covered, 13 partly and 3 open
(`docs/threat-model.md`). No code of a page or of the server was changed
and nothing was added to the database. Tests on 2026-12-08: `npm test`
1126 of 1126 in 55 files (22 new); the type check and lint clean; no
server test was run. What the table shows: a test carries the number of
205 of the 255 requirements. What is not done: nobody has done a
checklist in a browser, and nobody else has read the threat model. The
live site still runs `f9837af`. **Next:** Group C (small features for
students), after the owner's OK. Choices: D94.

**Status on 2026-12-08, after Group A (kept as it was written).** A new order of the owner came on 2026-12-07: build what is
still not built, in seven groups (A to G), one group at a time, with a stop
and a report after each (`docs/build-order-2026-12-07.md`). **Group A, "fix
what exists", is built on the branch `dfrmms-upgrade` and is not on the
live site:** the messages of a report say who reads them and who wrote
each one (FR-REP-25, FR-REP-26); every action on every page looks like a
button of at least 44 px (FR-UX-39, `docs/buttons.md`); the student is
told when and where to make the visit code (FR-UX-40). Nothing was added
to the database. Tests on 2026-12-07: `npm test` 1104 of 1104 in 52
files; the three server test files of the messages, 62 tests: 61 in the
first run, and the file with the one failed test again, 22 of 22, after
its expectation was updated on purpose; the other 29 server test files
were not run again. The live site still runs `f9837af`. **Next:** Group B
(documents for the thesis), after the owner's OK. Choices: D93.

**Status on 2026-12-07 (the paragraph below is kept as it was
written).** Everything in "The order" and in "Fast mode" below is
built. Since 2026-12-06, 15:26 UTC, the live site runs the code of `main`
at `f9837af`, with the owner's word ("Yes, test and go live", and after the
result of the test run "Yes, go live"). It holds the work of the owner's
order in four steps (finish the list "Built but not finished"): the mark
"NOT CONFIRMED" in place of "SAMPLE" in the settings file, a script for the
password of the test accounts, and a limit of 30 new accounts an hour on
the page "Users" (D92). Commits after `f9837af` change documents only; `main` holds them since
2026-12-07, with the owner's word ("Yes, put on main").
Tests: `npm test` 1090 of 1090 in 51 files; all server tests on
2026-12-06 at `e58f0fc`: 678 of 680 in the full run, and the two files
with a failed test run again, 51 of 51 (both failures had a cause outside
the system; see the log). On 2026-12-07 the owner signed in on the live
site as the four test roles; each opened its own page (see the log).
**Open:** the boxes "The owner looked at the
pages" below and the headings of Phases 5 and 7 stay unticked, because the
owner's acceptance is not on record; a list of the 25 pages to open was
given to the owner on 2026-12-06. What was not shown to work, which values
no dormitory confirmed and what is not built is collected in
`docs/limitations.md`.

Status on 2026-11-29: the order is set and U8 is approved. **Phase 1 is
written** (the owner said "OK Phase 1" on 2026-11-29); unit tests, lint,
type-check and build pass. The database additions are made and the test
warden exists (owner's word, 2026-11-29). All 375 server tests pass in one
run and the pages were checked in a browser. **Phase 1 was approved by the
owner on 2026-11-29.** **Phase 2 (rooms and beds) is written and tested**:
the database additions are made, the 12 beds exist, all 406 server tests
pass in one run and the page was checked in a browser. **Phase 2 was
approved by the owner on 2026-11-29.** **Phase 3 (students and profiles) is
written**: unit tests, lint, type-check and build pass; the pages were
looked at in a browser; its database additions were made on 2026-11-30.
Its server tests passed on 2026-11-30 (473 of 473 for all eighteen files).
**Since 2026-11-29 the administrator's part first gets the look of the
owner's prototype (D64): Step 1 (header and tabs) and the reports queue of
Step 2 are written.** **On 2026-11-30 the owner said "Yes, merge now": the
branch was merged into `main` and Vercel put it on www.dfrmms.space. The
four secrets of the deployment were missing in Vercel at first (the health
page said so). The owner added them on 2026-12-01 and deployed again; the
health page now says "set" for all four.** **On 2026-12-01 the owner
approved Phase 3 and the reports queue ("Approve both"). "Edit details"
for a student (FR-STU-15) was built the same day; its server tests passed
(65 of 65). The owner accepted the plan for Phase 4 the same day ("OK, go
ahead"). Step A of Phase 4, the report form, is written; its three
additions to the database were made on 2026-12-01, and its server tests
passed the same day (all 490 server tests, in two runs).**

## Rules that stand

- **Earlier decisions win.** Where the document disagrees with a decision
  the owner made before, the earlier decision counts, unless the owner's
  answers of 2026-11-29 say otherwise (D49).
- **Branch:** `dfrmms-upgrade`, made on 2026-11-29 from `feature/dormitory-portal`
  at `d2666e7`. Pushed to GitHub as a backup after each approval. Never
  merged into `main` and never deployed without the owner's word.
- **Live database:** ask before every write. Schema changes only through
  `scripts/appwrite-setup.mjs`, after the owner saw `npm run appwrite:check`.
  The seed is not run.
- **Languages:** every new screen takes its words from `lib/messages/en.ts`
  and `lib/messages/lt.ts` from the start. The Lithuanian text is an
  unchecked draft until a native speaker has read it (D44).
- **Screenshots:** the owner adds them to `docs/prototype/` before a phase.
  Without them, the document and the existing style are followed.
- **Money:** whole cents.

## The order

### [x] 0. The administrator's main page (U8)

Built, tested and checked in a browser on 2026-11-28 (`docs/admin-main-page.md`).
**Approved by the owner on 2026-11-29**, after the page was explained and
opened for the owner to look at. Pushed with the branch `dfrmms-upgrade`.

### [x] 1. Phase 1 - Foundations (warden only)

Plan: see "Plan for Phase 1" below. Written on 2026-11-29; module document
`docs/roles.md`. **Approved by the owner on 2026-11-29** and pushed with the
branch `dfrmms-upgrade`.

Changed by the owner: no cleaner role now. The "administrator clicks a
student" bug is removed from the plan: it was a mistake of the prototype.

### [x] 2. Phase 2 - Rooms and beds

**Written and tested on 2026-11-29** (module document
`docs/rooms-and-beds.md`). The 7 additions to the database were made and
the 12 beds of the 6 existing rooms were created, with the owner's word
("Yes, all four"). Server tests 406 of 406 in one run; page checked in a
browser. **Approved by the owner on 2026-11-29** and pushed with the branch
`dfrmms-upgrade`.

Before it starts (both done on 2026-11-29):
- The owner was told what a second Appwrite project only for testing would
  take: a second project in Frankfurt, an API key and `localhost` as a web
  platform (the owner's part, about 20 minutes); then `.env.test.local`,
  `npm run tp:setup` and `npm run tp:test-users` (about 15 minutes).
  Appwrite's education page, read that day, says students can create 2
  projects at no cost; this was not checked in the owner's account. The
  owner has not yet said when to do it. Phase 2 does not wait for it.
- Asked (Part 8) how students are matched to beds. **The owner's answer:
  "I choose by hand"** (D58): every student starts without a bed, and the
  administrator gives each one a bed on the Rooms page.

Choice for this phase (D59): the room types stay rows the administrator
manages, with a number of places per room (earlier decision, A2). Beds are
made from the number of places and lettered A, B, C and so on. The fixed
types Single, Double, Triple and Custom of the document are not introduced.

Exists: dormitories, room types, rooms (floor, number, number of places),
who lives in which room and from when to when, the page "Rooms and
residents". A room cannot be over-filled, also when two administrators act
at the same moment.

Missing: beds with a letter; blocking one bed; room status "under repair"
and "closed"; own bathroom and kitchen; occupancy bars and the table by room
type; the repeat-fault mark; adding a range of rooms; a table of common
areas.

### [x] 3. Phase 3 - Students and profiles

**Plan shown to the owner on 2026-11-29. The owner answered the one question:
"Show with a reason" (D61).** The phase was started and then paused the same
day: the owner said the administrator's pages were not what was wanted and
sent a prototype (D62). The Rooms pages were rebuilt first. The phase then went
on after the pictures `phase3-students-list`, `phase3-add-student` and
`phase3-student-details`.

**State on 2026-11-29: written, not yet in the database.** Module document:
`docs/students-and-profiles.md`. Choices: D63.

- [x] Rules as pure functions with unit tests (`lib/students.ts`, 48 tests).
- [x] Server: the list, adding a student, one student's page, notes, the
  look at contact details with a reason, suspend and reactivate, a new
  starting password, a move; the student's own profile; the change of
  one's own password; the mark for a starting password in
  `requireCaller()` and `requirePage()`; three hourly limits.
- [x] Pages in both languages: Students, Add student, one student, My
  profile, Change my password. Compared with the three pictures at
  1440 px; checked at 360 px and in Lithuanian.
- [x] `tests/api/students.test.ts` written (58 tests). Not run yet.
- [x] `docs/students-and-profiles.md`, `docs/requirements.md`
  (FR-STU-01 to 14), `docs/data-inventory.md`, `docs/ai-use-log.md`, D63.
- [x] Database: 14 additions, shown by `npm run appwrite:check`, made on
  2026-11-30 with the owner's word and read back (271 present, 0 missing).
- [x] Server tests run on 2026-11-30: the new file 58 of 58 (third run;
  the first two failed on mistakes in the tests), then all eighteen files,
  **473 of 473 in one run**.
- [x] The buttons that save pressed in a browser on 2026-12-02 (fast
  mode, section 2), signed in as the test administrator: seven buttons,
  each sent the right request and said what happened. The requests were
  answered inside the page by a script, so nothing was written; what the
  server does with them is covered by the server tests.
- [x] **Approved by the owner on 2026-12-01** ("Approve both": Phase 3 and
  the reports queue).
- [x] Added on 2026-12-01 with the owner's word ("Yes, add it first"):
  "Edit details" on a student's page (FR-STU-15, D67): name, student ID
  and university. 11 unit tests; looked at in a browser; nothing saved.
- [x] The 7 server tests of "Edit details" run on 2026-12-01 with the
  owner's word: 65 of 65 for the file; the project read back afterwards.

New personal data this phase collects: student ID, telephone number,
emergency contact (name, telephone, relationship), visit preferences, staff
notes about a student, whether an account is suspended.

Choices the assistant intends to make (told to the owner, who can say no):
- "Send password reset" becomes "Set a new starting password", typed by the
  administrator; the student must change it at the next sign-in (D54). No
  e-mail is sent.
- "Message the student" waits for Phase 4, where messages are built.
- Staff notes can be added, never changed or deleted; each shows who wrote
  it and when; administrators only.
- A suspended student cannot sign in and keeps room and bed until the stay
  is ended.
- A student can change telephone, emergency contact and visit preferences,
  and not name, e-mail or student ID.
- A student sees the names of the people in the same room, and nothing else
  about them.
- Moving to another room ends the stay today and starts the new one
  tomorrow, because two stays of one resident must not share a day.

Owner's decisions: the administrator keeps typing a starting password, and
the student must change it at the first sign-in (D54). Parked: the
invitation e-mail and the import from a file.

Exists: the Users page, "Add user", "forgot password" by e-mail.

Missing: the students list with details; student ID; internal staff notes;
suspend; change of bed; the forced change of the starting password; the
page "My profile"; emergency contact; visit preferences on the profile.

Built inside this phase from the earlier plan: edit and suspend a user,
change of one's own password (were B7).

### [x] 4. Phase 4 - Reporting and tracking (student)

Owner's decisions:
- The 6-digit code at the door stays. No plain "Start job" button (D52).
- The student closes a report as now. The administrator may also close it,
  but must give a reason. Who closed it is recorded (D53).

Exists: the report form (category, how urgent, photo, "in my room" or "in a
shared area"); dormitory and room come from the account; the counts; "what
happens next"; my reports with the history; "Is it fixed?" with yes, no and
a rating; automatic closing after 7 days; notifications; limits.

Missing: "My bed area"; the categories Cleaning and Pests; the "Call"
button for an emergency (the number comes from the settings: 112); "Me
too"; messages with staff; the visit time; the reason when an administrator
closes; the statuses Reviewed, Rejected and Waiting for parts.

Asked on 2026-12-01. **The owner's answers (D66):** "No, it is not fixed"
sends a report back to "Assigned", as today (D35 stays); there are no
pictures for the student's pages, so the document and the present style
are followed and the page is shown early.

Plan: see "Plan for Phase 4" below. **Accepted by the owner on 2026-12-01
("OK, go ahead").**

**Step A, the report form: written on 2026-12-01.** Module document
`docs/report-form.md`; choices D68; requirements FR-REP-01 to 08.

- [x] Rules as pure functions with unit tests (`lib/report-form.ts`, the
  third place in `lib/fault-location.ts`; 28 tests).
- [x] Server: the bed letter is read from the student's stay and stored
  with a report "at my bed"; a student without a bed is refused.
- [x] The form in both languages, checked in a browser at 1440 px and
  360 px. No report was sent.
- [x] `tests/api/report-form.test.ts` written (10 tests). Not run.
- [x] `docs/report-form.md`, `docs/requirements.md`, `docs/data-inventory.md`,
  `docs/ai-use-log.md`, D68.
- [x] Database: 3 additions, shown by `npm run appwrite:check` on
  2026-12-01 and made the same day with the owner's word ("Yes, add
  them"); read back (272 present, 0 missing; no existing report changed).
- [x] Server tests run on 2026-12-01: 10 of 10 for the file. All nineteen
  files: 444 tests passed in one run; the 46 tests of two files whose
  set-up failed on the connection passed when those files were run again.
- [ ] The owner looked at the form.

**Step B, my reports: written on 2026-12-01.** Module document
`docs/report-tracking.md`; choices D69; requirements FR-REP-09 to 16.

- [x] Rules as pure functions with unit tests (`lib/report-steps.ts`,
  `lib/visit-time.ts`, `lib/report-messages.ts`, `lib/history-words.ts`;
  43 tests in `tests/unit/report-tracking.test.ts`).
- [x] Server: messages (`lib/server/report-messages.ts`, route
  `/api/reports/[id]/messages`); the visit time (`planVisit`, action
  "visit-time"); a plan ends with the status or the technician.
- [x] Pages in both languages: "My reports" and one report (steps,
  technician, planned visit, messages, "Is it fixed?", history); the
  queue's panel ("Planned visit", "Message to student"); the mark "Student
  wrote, no answer yet"; the planned time on the technician's card.
- [x] Looked at in a browser at desktop width and 360 px, in English and
  Lithuanian, **with made-up reports put into the page by a script**.
  Nothing was sent to the server.
- [x] `tests/api/report-tracking.test.ts` written (22 tests). Not run.
- [x] `docs/report-tracking.md`, `docs/requirements.md`,
  `docs/data-inventory.md`, `docs/ai-use-log.md`, D69.
- [x] Database: 5 additions, shown by `npm run appwrite:check` on
  2026-12-01 and made the same day with the owner's word ("Database and
  merge, no tests"); read back (284 present, 0 missing; no existing report
  changed).
- [x] Server tests run. Not run at the time: the owner chose to update the
  live site without them. **Run later:** the file of this step is part of
  the full runs of 2026-12-04 (all 664 tests passed, across three runs)
  and of 2026-12-06 (679 of 679 in one run).
- [ ] The pages tried with a real test report. Not done; only one
  read-only look at the box of messages.
- [ ] The owner looked at the pages.

**Step C, "Me too": written on 2026-12-01.** Module document
`docs/me-too.md`; choices D70; requirements FR-REP-17 to 20.

- [x] Rules as pure functions with unit tests (`lib/me-too.ts`; 25 tests in
  `tests/unit/me-too.test.ts`).
- [x] Server: the list for an area, joining, the number, "Reports I
  joined" (`lib/server/me-too.ts`, `lib/server/followers.ts`, routes
  `/api/reports/shared` and `/api/reports/[id]/me-too`); those who joined
  are told when the status changes.
- [x] Pages in both languages: the box on the report form, "Reports I
  joined" in "My reports", the number in the queue's panel.
- [x] Looked at in a browser at desktop width and 360 px, in English and
  Lithuanian, **with made-up reports put into the page by a script**.
  Nothing was sent to the server. The number in the panel was not looked
  at.
- [x] `tests/api/me-too.test.ts` written (19 tests). Not run.
- [x] `docs/me-too.md`, `docs/requirements.md`, `docs/data-inventory.md`,
  `docs/ai-use-log.md`, D70.
- [x] Database: 1 addition (the table `report_followers`), shown by `npm
  run appwrite:check` on 2026-12-01 and made the same day with the owner's
  word ("Yes, add it"); read back (292 present, 0 missing; no existing
  report changed).
- [x] Server tests run on 2026-12-01: 19 of 19 for the file (in one run
  with the file of Step D, 33 of 33).
- [ ] The owner looked at the pages.

**Step D, rejecting and closing: written on 2026-12-01.** Module document
`docs/closing.md`; choices D71; requirements FR-REP-21 to 24.

- [x] Rules as pure functions with unit tests (`lib/closing.ts`; 20 tests in
  `tests/unit/closing.test.ts`).
- [x] Server: an administrator closes only with a reason; `rejectReport`
  (action "reject"); every way of closing writes how the report ended;
  reopening clears it.
- [x] Pages in both languages: the reason field and "Rejected (not a
  fault)" in the queue's panel; who closed a report and why, for the
  student and for staff; "Rejected" as the shown status and as the last
  step.
- [x] Looked at in a browser at desktop width and 360 px, **with made-up
  reports put into the page by a script**. Nothing was sent to the server.
- [x] `tests/api/closing.test.ts` written (14 tests). Not run. Seven lines
  of other server tests now send a reason when an administrator closes.
- [x] `docs/closing.md`, `docs/requirements.md`, `docs/data-inventory.md`,
  `docs/ai-use-log.md`, D71.
- [x] Database: 4 additions, shown by `npm run appwrite:check` on
  2026-12-01 and made the same day with the owner's word ("Yes, add
  them"); read back (295 present, 0 missing; no existing report changed).
- [x] Server tests of this step run on 2026-12-01: 14 of 14 (in one run
  with the file of Step C, 33 of 33).
- [x] The other server tests: Step B's file (22 tests) has never been run,
  and the seventeen older files have not been run since Step A.
  **Later on 2026-12-01 (Phase 5, Step B1): Step B's file ran, 22 of 22,
  and seven of the older files ran and passed.** Thirteen files had still
  not been run since Step A. **2026-12-06: all 32 files ran in one run,
  679 of 679.**
- [ ] The owner looked at the pages of Steps A to D.

With Step D all four steps of the plan for Phase 4 are written, in the
database and on the live site. **Approved by the owner on 2026-12-01**:
asked "Is Phase 4 approved, so that I can start Phase 5?", the owner
answered "Yes, start Phase 5". The owner did not say whether they had
looked at the pages, so the four "looked at" lines above stay open. Also
open, and carried into Phase 5: the server tests of Step B (22) have never
been run, and the seventeen older files have not been run since Step A.

Built inside this phase from the earlier plan: "Me too" covers the linking
of duplicate reports (FR-UX-12); the visit time (FR-UX-08).

### [ ] 5. Phase 5 - Handling reports (warden, administrator, technician)

Before it starts:
- Suggest ONE simple and safe way to handle a student who is not at home,
  and ask the owner (D52). **Asked on 2026-12-01. The owner: "Student can
  allow it later"** (D72).
- Ask (Part 8): does the warden only check, or also assign? **Asked on
  2026-12-01. The owner: "Check only"** (D72).

Plan: see "Plan for Phase 5" below. **Accepted by the owner on 2026-12-01
("OK, start Step A"), with the two suggestions in it** (D73).

**Step A, the warden: written on 2026-12-01.** Module document
`docs/warden-reports.md`; choices D73; requirements FR-WAR-01 to 08.

- [x] Rules as pure functions with unit tests (`lib/review.ts`; the warden
  in `lib/access.ts`, `lib/closing.ts` and `lib/report-messages.ts`; 26
  tests in `tests/unit/warden-reports.test.ts`).
- [x] Server: the warden's dormitory is put on the caller for every
  request; the list and every count are limited to it; `reviewReport`
  (route `/api/reports/[id]/review`, wardens only); the warden reads one
  report, its history, photo and messages.
- [x] Pages in both languages: the warden's "Fault reports" page and the
  card on "My dormitory"; "Checked by the warden" in the administrator's
  queue and on the student's report.
- [x] Looked at in a browser at desktop width and 360 px, in English and
  Lithuanian, **with made-up reports put into the page by a script**.
  Nothing was sent to the server.
- [x] `tests/api/warden-reports.test.ts` written (21 tests). Not run.
- [x] `docs/warden-reports.md`, `docs/requirements.md`,
  `docs/data-inventory.md`, `docs/ai-use-log.md`, D73.
- [x] Database: 3 additions, shown by `npm run appwrite:check` on
  2026-12-01 and made the same day with the owner's word ("Yes, add
  them"); read back (297 present, 0 missing; no existing report changed).
- [x] Server tests of this step run on 2026-12-01, as the try before the
  live site: 21 of 21 in one run. The two older server test files that
  were changed for the warden were not run.
- [ ] The owner looked at the pages.

**Step B, the technician, first part (B1): written on 2026-12-01.** Step B
is built in two parts; the owner was told when it started. Module document
`docs/technician-jobs.md`; choices D74; requirements FR-TEC-01 to 07.

- [x] Rules as pure functions with unit tests (`lib/jobs.ts`; the
  technician in `lib/access.ts`, `lib/visit-time.ts`,
  `lib/report-messages.ts` and `lib/report-notifications.ts`; 23 tests in
  `tests/unit/technician-jobs.test.ts`).
- [x] Server: a technician's list and counts are limited to their own
  jobs; a report of somebody else is "not found" for every read and every
  change; the best time for a visit is sent to the technician of the job;
  the student's account ID is not sent to a technician; the technician of
  a report plans its visit and reads and writes its messages.
- [x] Page "My jobs" rebuilt for a phone in both languages; the tab "All
  reports" is gone; the technician's tab is called "My jobs".
- [x] Ten older unit tests changed on purpose (eight failed after the new
  rule; two more for the name of the tab and the look-up of names).
- [x] Looked at in a browser at desktop width and 360 px, in English and
  Lithuanian, **with made-up jobs put into the page by a script**. Nothing
  was sent to the server.
- [x] `tests/api/technician-jobs.test.ts` written (19 tests), and nine
  older server test files changed for the new rule (32 places; the first
  round found 25 and the first run showed 7 more).
- [x] `docs/technician-jobs.md`, `docs/requirements.md`,
  `docs/data-inventory.md`, `docs/ai-use-log.md`, D74.
- [x] Database: no addition needed.
- [x] Server tests of this step and of the nine changed files run on
  2026-12-01, with the owner's word ("Try, then update"): 216 of 216, in
  two runs (208 of 216, then the four corrected files 112 of 112). All
  eight failures were faults of the tests.
- [x] On the live site since 2026-12-01 (`main` at `12bce84`), with the
  owner's word ("Try, then update"). Checked from outside without signing
  in; not tried there as a technician.
- [ ] The owner looked at the page.

**Step B, second part (B2): written on 2026-12-01.** The owner started it
with "Yes, start B2". Module document `docs/technician-parts.md`; choices
D75; requirements FR-TEC-08 to 12.

- [x] Rules as pure functions with unit tests (`lib/parts.ts`,
  `lib/call-student.ts`, the student's choice in `lib/visit.ts`,
  `shownStatus` in `lib/closing.ts`; 30 tests in
  `tests/unit/technician-parts.test.ts`).
- [x] Server: "Need parts" and "Parts arrived"; the student's switch; the
  address for "Call student", which logs each look before it answers.
- [x] Pages: the two new boxes on the technician's job; the switch on the
  student's report; "Waiting for parts" and the reason on the student's
  report and in the administrator's panel. English and a Lithuanian draft.
- [x] Four older unit tests changed on purpose (three files, five
  places): they quote code or words that changed. None deleted.
- [x] Looked at in a browser, in English, **with made-up reports put into
  the page by a script**: "Need parts", "Call student", the student's
  switch (also at 360 px). Nothing was sent to the server.
- [x] `tests/api/technician-parts.test.ts` written (17 tests).
- [x] `docs/technician-parts.md`, `docs/requirements.md`,
  `docs/data-inventory.md`, `docs/ai-use-log.md`, D75.
- [x] Database: two columns (`fault_reports.partsNeededAt`, `partsNote`)
  and three values in `status_log.type` (`parts-needed`, `parts-arrived`,
  `entry-permission`). Shown to the owner on 2026-12-01 and made the same
  day with the owner's word ("Yes, add them"); read back (299 present, 0
  missing; no existing report or history line changed).
- [x] Server tests of this step run on 2026-12-01, with the owner's word
  ("Try, then update"): 17 of 17 in the second run (12 of 17 in the
  first: one wrong line of the new test, one failure that followed from
  it, three failed connections). With them `technician-jobs.test.ts`, 19
  of 19, and `visits.test.ts`, 43 of 44 and then 42 of 44: each of its 44
  tests passed in one of the two runs, never all in one.
- [x] On the live site since 2026-12-01 (`main` at `b02a51a`), with the
  owner's word ("Try, then update"). Checked from outside without signing
  in; not tried there as a technician or a student.
- [ ] The owner looked at the pages.

Steps C (the administrator's queue) and D (duplicates): not started.

Exists: the administrator's page "Fault reports"; the technician's work
queue; the history of a report.

Missing (as it was when Phase 5 began; "Need parts", "Parts arrived" and
"Call student" are written since Step B, second part): everything for the
warden; both urgencies in one row; a reason for changing the urgency; the
number of jobs per technician; messages; the history of a room; merging
duplicates; "Export list"; "Need parts" and "Parts arrived"; "Call
student".

Not built here, because Phase 6 is parked: offering only technicians with
the right trade who are not on leave.

Built inside this phase from the earlier plan: the technician's phone
screen (FR-UX-14).

### [ ] 6. Phase 7 - Notices and statistics

Owner's decision: the statistics count reports closed by the student and
reports closed by the administrator separately (D53).

Exists: "Neighbour notices" (from residents to each other). These are not
office notices.

Missing: office notices with a start and an end; all statistics; the
export.

Built inside this phase from the earlier plan: announcements (FR-UX-11);
the statistics of B6; the monthly summary without names (FR-UX-15).

### [ ] 7. Documents for what exists

- [ ] Threat model (`docs/threat-model.md`).
- [ ] Privacy notice. *(2026-12-05: a draft is at `/privacy`; on the live
  site since 2026-12-06. Three sections say "Not entered yet" or "Not
  decided yet" (until 2026-12-06 they were marked SAMPLE) and nobody with
  legal knowledge has read it, so the box stays empty.
  `docs/public-pages.md`)*
- [ ] User guide for each role. *(2026-12-05: a first version is at
  `/manual`, on the live site since 2026-12-06: one part for each role, text only, no
  pictures. The owner has not yet read the steps against the pages, so the
  box stays empty. `docs/public-pages.md`)*

**From then on, every phase that adds personal data also updates the threat
model and the privacy notice.**

## Parked: build nothing for these now

Nothing here is deleted. It waits for the owner's word.

- **Phase 6** (staff), **Phase 8** (cleaning, and the cleaner role),
  **Phase 9** (guests, keys, incidents), **Phase 10** (payments),
  **Phase 11** (only if the owner asks). *Note of 2026-12-08: staff,
  cleaning and payments were built in the fast-mode sections; guests,
  keys and incidents were built on 2026-12-08 as Group D of the order of
  2026-12-07 (`docs/guests.md`, `docs/keys.md`, `docs/incidents.md`).*
- **Invitation e-mail** (FR-UX-16) and **import of students from a file**
  (FR-UX-13).
- From the earlier plan, with no place in the phases above: the public page
  of emergency numbers (FR-UX-03), the "New here?" page (FR-UX-05), fault by
  picture and the tips (FR-UX-06, 07), the first-week checklist (FR-UX-09),
  the setup checklist, the walk-through, the poster and the welcome cards
  (FR-UX-17 to 20), the "who can see this" notes (FR-UX-22), the new lockout
  rule, the completion photo, identity-document numbers, emergency
  contacts with emergency access, dormitory rules, applications,
  agreements, fines and appeals, events, the campus map, "My data" and the
  retention job, two-step sign-in, the accessibility scan.

## Plan for Phase 1

Shown to the owner on 2026-11-29 and accepted ("OK Phase 1").

**What you will see when it is done**

- One sign-in box for everybody. The site no longer asks "Who are you
  signing in as?". The account decides where you land.
- A switch "English / Lietuvių" on every page.
- A new kind of user, the warden. An administrator creates a warden and
  chooses the ONE dormitory that warden runs.
- A warden who signs in sees a small home page: the name of the dormitory,
  the notifications and the Help page. Nothing else yet. The warden's work
  with reports comes in Phase 5.
- One settings file that holds the values you may want to change.
- A seed file with demo data. It is written, not run.

**Steps**

- [x] Rules as pure functions with unit tests (`lib/roles.ts`): the four
      roles, the home page of each, the tabs of each, which section each
      may open; a warden always has exactly one dormitory.
- [x] Settings file `lib/settings.ts`. The values that exist today move
      into it (target times, days before automatic closing, limits,
      categories, shared areas, the emergency number 112). Values nobody
      decided yet are marked `SAMPLE`. Values for parked phases (rent, bank
      details, guest hours) are not invented.
- [x] Database, with the owner's word at each step: the role name "warden";
      one new field on a user for the warden's dormitory; one test warden
      account. Nothing is changed or removed. **Prepared, not done:** the
      lines are in `scripts/appwrite-setup.mjs` and
      `scripts/appwrite-test-users.mjs`; `npm run appwrite:check` on
      2026-11-29 lists exactly three additions (log below). **Done on
      2026-11-29** with the owner's word ("Yes, all three"), and read back.
- [x] Server: sign-in knows the warden; an administrator can create a
      warden with a dormitory; the dormitory is checked against the real
      list; nobody can set their own role or dormitory.
- [x] Pages: the sign-in box; the language switch; the warden's home page;
      the tabs taken from the rules; "Add user" offers "Warden".
- [x] A page of another role is refused by the server before it loads.
      Checked against the Next.js 16 documentation first: the check is in
      each page (`lib/server/page-guard.ts`), not in a layout or the proxy.
- [x] Seed file `scripts/seed-demo.mjs`: made-up people only; shows the
      project ID and does nothing without a clear "yes"; **not run**.
- [x] `tests/api/roles.test.ts`: **25 of 25** on 2026-11-29; the full run
      of all sixteen files: **375 of 375** in one run.
      Server tests: a warden signs in; a warden is refused on every
      administrator, student and technician action; nobody else can open
      the warden's page data; an administrator creates a warden; a warden
      without a dormitory is refused; a made-up dormitory is refused;
      another origin; too many tries; invalid input.
- [x] `docs/roles.md`, `docs/requirements.md`, `docs/data-inventory.md`,
      the AI-use log; lint, type-check, unit tests, build.
- [x] Stop report with a click-by-click test list for each role. Given on
      2026-11-29.

**Choices made by the assistant for Phase 1 (D57)**

- The one sign-in box and the language switch are built now. Both were the
  owner's earlier requests (FR-UX-01, FR-UX-04), and four roles and two
  languages need them.
- The warden sees no reports until Phase 5. What a warden may see of a
  student is decided there.
- Old screens are moved to the two message files when their phase touches
  them. Until then an old screen stays English also when Lithuanian is
  chosen.
- New tabs appear only when their page exists.

**Not in Phase 1:** the cleaner; the warden's report page; any tab for a
page that does not exist yet.

## Fast mode: the administrator's sections (owner's order of 2026-12-01)

The order is kept word for word in `docs/fast-mode.md`. One section at a
time: a plan of at most ten lines, the whole section without stopping, one
list of database additions, the server tests at the end, then a short
report. The live site moves only with the owner's word.

**Section 1, Reports queue (Phase 5, Step C): built on 2026-12-02.**
Requirements FR-ADM-11 to 14 and NFR-10; decisions D76, D77;
`docs/reports-queue.md`, section 11; left out: `docs/later.md`.

- [x] A report that cannot be read is "try again", not "not found".
- [x] Jobs per technician in "Assign to".
- [x] "Room history" in the panel.
- [x] "Resolved this week" and "Average time to fix" (last 30 days).
- [x] "Export list": safe for Excel, recorded in Security events, limited.
- [x] English and a Lithuanian draft; administrators only, on the server.
- [x] Unit tests (23 new; 872 of 872 in 33 files).
- [x] Database: no addition needed.
- [x] Server tests at the end of the section (see the log below).
- [x] Seen in a browser with the real reports, read only, and one export.
- [x] On the live site since 2026-12-02 (`main` at `b6fa452`), with the owner's word ("Everything, nothing hidden").

**Section 2, Students (finish what is open): built on 2026-12-02.**
Requirements FR-STU-16 and 17; decision D78;
`docs/students-and-profiles.md`, section 13; left out: `docs/later.md`.

- [x] "Message student": the student reads it under Notifications; kept
  as an internal note.
- [x] The student is told when the office corrects their details.
- [x] The seven saving buttons pressed in a browser (answered inside the
  page; nothing written).
- [x] English and a Lithuanian draft; administrators only, on the server.
- [x] Unit tests (8 new; 880 of 880 in 34 files).
- [x] Database: no addition needed.
- [x] Server tests at the end of the section (see the log below).
- [x] On the live site since 2026-12-02 (`main` at `b6fa452`), with the owner's word ("Everything, nothing hidden").

**Section 3, Rooms (checked against the prototype): done on 2026-12-02.**
Requirements FR-BED-12 to 14; decision D79; `docs/rooms-and-beds.md`,
section 11; left out: `docs/later.md`.

- [x] Compared with the picture at 1440 px: every part is there; "Print
  room QR codes" and "Last inspection" stay out by an earlier decision.
- [x] The three older parts of the page in both languages (70 texts).
- [x] Cancelling a coming stay asks on the page.
- [x] A warning before a room with residents is closed.
- [x] Unit tests (5 new; 885 of 885 in 35 files).
- [x] Database: no addition. Server: no change, so no server tests.
- [x] Seen in a browser in Lithuanian. Not seen: the cancelling question
  (no coming stay in the live project).
- [x] On the live site since 2026-12-02 (`main` at `b6fa452`), with the owner's word ("Everything, nothing hidden").

**Section 4, Staff: built on 2026-12-02.** Requirements FR-STF-01 to 05;
decision D80; `docs/staff.md`; left out: `docs/later.md`.

- [x] The page "Staff": technicians and wardens, role and work, what they
  cover, open tasks, availability; the chosen person with current work.
- [x] "Mark as on leave" / "Mark as available", after a question; the
  person is told; written to the security event log.
- [x] A technician on leave gets no new work: refused by the server,
  shown in "Assign to".
- [x] English and a Lithuanian draft; administrators only, on the server.
- [x] Unit tests (16 new; 901 of 901 in 36 files).
- [x] Database: one addition (`users.onLeaveAt`), shown to the owner and
  made on 2026-12-02 with the owner's word ("Yes, add it"); read back (300
  present, 0 missing; no existing profile changed).
- [x] Server tests at the end of the section (see the log below).
- [x] Seen in a browser with the real staff, read only.
- [x] On the live site since 2026-12-02 (`main` at `b6fa452`), with the owner's word ("Everything, nothing hidden").

**Section 5, Notices: built on 2026-12-02.** Requirements FR-NOT-01 to 06;
decision D81; `docs/office-notices.md`; left out: `docs/later.md`.

- [x] The page "Notices": the form (title, type, who sees it, start, end,
  message) and the published notices with their state.
- [x] Publishing asks first; a published notice cannot be changed.
- [x] The banner on the student's fault report page: for all dormitories
  or the student's own, at most three, urgent first.
- [x] "Remove" with a reason; the row is kept.
- [x] English and a Lithuanian draft; administrators only, on the server.
- [x] Unit tests (21 new; 924 of 924 in 38 files).
- [x] Database: one addition (the table `office_notices`), shown to the
  owner and made on 2026-12-02 with the owner's word ("Yes, add it");
  read back (313 present, 0 missing; 0 rows).
- [x] Server tests at the end of the section (8 of 8, see the log below).
- [x] Seen in a browser, with made-up notices; both questions cancelled.
- [x] Found and corrected on the way: the first screen and a tab that
  remembers another account (D82).
- [x] On the live site since 2026-12-02 (`main` at `b6fa452`), with the owner's word ("Everything, nothing hidden").

**Section 6, Statistics: built on 2026-12-02.** Requirements FR-STA-01 to
07; decision D83; `docs/statistics.md`; left out: `docs/later.md`.

- [x] The page "Statistics": a period, five numbers, tables by category,
  by dormitory and per technician, and the repeat faults. No charts.
- [x] "Export report": one file, safe for a spreadsheet, written to the
  security event log.
- [x] No student is named; administrators only, on the server.
- [x] English and a Lithuanian draft.
- [x] Unit tests (33 new; 957 of 957 in 40 files).
- [x] Database: no addition needed.
- [x] Server tests at the end of the section (see the log below).
- [x] Seen in a browser with the real reports, read only.
- [x] On the live site since 2026-12-02 (`main` at `b6fa452`), with the owner's word ("Everything, nothing hidden").

**Section 7, Cleaning: built on 2026-12-02.** Requirements FR-CLN-01 to
07; decision D84; `docs/cleaning.md`; left out: `docs/later.md`.

- [x] A fifth role, the cleaner, with the page "My rounds".
- [x] The page "Cleaning": four numbers, today's rounds, the weekly
  schedule, "+ Add area", "Edit", "Remove" with a reason.
- [x] The cleaner marks a round done, once; only their own.
- [x] "Could not clean" creates a fault report about the area, in one
  transaction with the mark.
- [x] English and a Lithuanian draft; roles checked on the server.
- [x] Unit tests (32 new; 989 of 989 in 42 files).
- [x] Database: one list (two tables, the value "cleaner" in two role
  columns, one test account), shown to the owner and made on 2026-12-02
  with the owner's word ("Yes, add them"); read back (338 present, 0
  missing; no existing row changed).
- [x] Server tests at the end of the section (see the log below).
- [x] Seen in a browser, with made-up rounds; every question cancelled.
- [x] On the live site since 2026-12-02 (`main` at `b6fa452`), with the owner's word ("Everything, nothing hidden").

**Section 8, Payments: built on 2026-12-02.** Requirements FR-PAY-01 to
06; decision D85; `docs/payments.md`; left out: `docs/later.md`.

- [x] Rent per room type and the due day in the settings file, as SAMPLE
  amounts. *(Since 2026-12-06 the mark is NOT CONFIRMED, D91.)*
- [x] "Create charges": one charge per student per month; never twice.
- [x] The page "Payments": a month, four sums, "Rent by student",
  "Monthly rent per room type".
- [x] "Mark as paid" and "Mark as not paid" (with a reason); each asks
  first and is logged.
- [x] The student's page "Payments": what is due; nothing to press.
- [x] English and a Lithuanian draft; roles checked on the server.
- [x] Unit tests (25 new; 1014 of 1014 in 44 files).
- [x] Database: one addition (the table `rent_charges`), shown to the
  owner and made on 2026-12-02 with the owner's word; read back (356
  present, 0 missing).
- [x] Server tests at the end of the section (7 of 7, see the log below).
- [x] The administrator's page seen in a browser. Not seen: the
  student's page. *(The student's page was seen on 2026-12-06 with a test
  student; see the log.)*
- [ ] Real rents in the settings file (the owner's). *(2026-12-06, D91: no
  dormitory took part. The amounts are the developer's choice, marked NOT
  CONFIRMED and listed in `docs/limitations.md`, section 2. The box stays
  empty.)*
- [x] On the live site since 2026-12-02 (`main` at `b6fa452`), with the owner's word ("Everything, nothing hidden").

**All eight sections of the owner's order of 2026-12-01 are built.** All
of them are on the live site since 2026-12-02 (`main` at `b6fa452`). The owner's approval of each section is not on record. Since 2026-12-06
`main` is at `8d2cada`; a list of the pages to look at was given to the
owner on that day.

## Plan for Phase 5

Shown to the owner on 2026-12-01 and accepted the same day ("OK, start
Step A"), with the two suggested points (10 and 11). Four steps;
after each one the page is opened for the owner to look at.

The owner's two answers (D72): a student who is not at home can allow
entry later, on the report, and only the student can; the warden checks
reports and the administrator assigns the technician.

**Step A - the warden.**
1. A page "Fault reports" for the warden: the reports of the warden's ONE
   dormitory. The dormitory comes from the warden's account in the
   server's records. A report of another dormitory is "not found".
2. On a new report two buttons: "Checked: a real fault", and "Not a fault"
   with a reason the student reads (the rejection of Phase 4, Step D,
   opened to the warden for their own dormitory).
3. The administrator's queue shows that a report was checked by the
   warden. The administrator can assign a report whether it is checked or
   not, so nothing waits for the warden.
4. The warden reads and writes the messages of reports of their dormitory.
5. "Send to cleaner" is not built: the cleaner's role is parked.

**Step B - the technician, on a phone.**
6. "My jobs" rebuilt for a phone and in both languages: the counts on top,
   then one card for each job with the place, the urgency, the
   description, the photo, "may enter when out", the student's best time
   and the planned visit.
7. Buttons: the visit with the 6-digit code as today (no plain "Start
   job", D52); "Mark as done"; "Need parts" with a reason and the next
   visit time; "Parts arrived".
8. The technician sets and moves the visit time of their own jobs, and
   reads and writes the messages of their own jobs.
9. **The student who is not at home (D72).** After the technician records
   "nobody was there", the student is told and can switch on "The
   technician may enter without me" for that one report, and off again
   until work starts. Only the student can. Every entry without the
   student is recorded and the student is told at once, as today.
10. **Suggested, for the owner to accept or refuse:** the technician sees
    only their own jobs, as the document says. Today a technician can read
    every report.
11. **Suggested, for the owner to accept or refuse:** "Call student" is
    shown only when the student chose "by phone" for visits in their
    profile, and each look at the number is written to the security event
    log.

**Step C - the administrator's queue.**
12. "Assign to" shows how many unfinished jobs each technician has.
13. The history of the place: earlier reports from the same room or
    shared area, and how many were of the same category.
14. Two more counts on top: "Resolved this week" and "Average time to
    fix".
15. "Export list": a CSV file of what the filters show, without telephone
    numbers and e-mail addresses.

**Step D - duplicates.**
16. The administrator merges a duplicate into another report: the
    duplicate is closed with a reason that names the main report, and its
    sender follows the main report from then on.

**How the new statuses are stored.** "Checked by the warden" and "Waiting
for parts" are shown as statuses and stored as marks on the five statuses
that exist, as "Rejected" is (D71).

**The database.** Nothing is made before the owner saw `npm run
appwrite:check` and said yes. Expected, all additions: columns on a
report (who checked it and when, waiting for parts since when and why,
merged into which report), new kinds of history line. No column is
changed in kind or dropped and no existing row is changed.

**New personal data:** which warden checked a report; that a technician
looked at a telephone number. They go into `docs/data-inventory.md`.

**Tests.** Unit tests for every rule. Server tests are written for each
step; before a step goes to the live site, that step's server tests are
run as a try, as for Steps C and D of Phase 4, with the owner's word.

**Not in this phase:** the cleaner; offering only technicians of the
right trade who are not on leave (Phase 6, parked); the telephone number
in the administrator's panel (it stays on the student's page, D61).

## Plan for Phase 4

Shown to the owner on 2026-12-01 and accepted the same day ("OK, go
ahead"). Four steps; after each
one the page is opened for the owner to look at.

**Step A - the report form.**
1. The words of the student's main page move into the two language files
   (today that page is English only).
2. The counts in one small row: total, open, in progress, resolved,
   closed. They add up to the total ("Assigned" counts as open, as today;
   "Rejected" counts as closed).
3. The category starts empty and must be chosen. New: Cleaning and Pests.
   A cleaning report goes to the administrator's queue like any report,
   because the cleaner's role is parked.
4. "Where is it?": my bed area, the whole room, or a common area with its
   list. The bed comes from the account.
5. The three urgency cards with everyday examples and the response time
   from the settings file (those hours are SAMPLE values), and the line
   "Staff may change the urgency after checking your report."
6. Choosing "Emergency" shows a warning with a "Call 112" button (the
   number is in the settings file).
7. A side panel: "What happens next" and "Your latest report".

**Step B - my reports.**
8. The steps of a report in a row, with the present one marked.
9. The technician's name and the planned visit time. The administrator
   sets the visit time in the panel of the reports queue; the technician
   sets it in Phase 5.
10. Messages between the student and the office about one report. The
    administrator answers in the panel of the reports queue. A message is
    never changed or removed, has a length limit and an hourly limit, and
    the other side gets a notification. Technician and warden join in
    Phase 5.
11. "Is it fixed?" stays as it is: yes closes and asks for a rating; no
    sends the report back to "Assigned" (D66).

**Step C - common areas and "Me too".**
12. When a student chooses a common area, the page shows the open reports
    for that area in their dormitory: title, category, status and day, and
    never who reported it. "Me too" joins a report in place of a duplicate.
    Staff see how many joined; everyone who joined is told when the status
    changes.

**Step D - statuses and closing.**
13. The status "Rejected": set by an administrator with a reason the
    student reads.
14. An administrator closes a report only with a reason. Who closed it is
    recorded: the student, an administrator, or the automatic closing
    after seven days (D53).
15. "Reviewed" and "Waiting for parts" come in Phase 5 with the warden's
    and the technician's buttons (D67).

**The database.** Nothing is made before the owner saw `npm run
appwrite:check` and said yes. Expected, all additions: allowed values (two
categories, the place "bed", the status "rejected", new kinds of history
line); new columns on a report (bed letter, visit time, who closed it, the
reason); two new tables (messages of a report, "me too"). No column is
changed in kind or dropped and no existing row is changed.

**New personal data:** the text of messages, who pressed "me too", the
planned time of a visit. They go into `docs/data-inventory.md`. The threat
model and the privacy notice are written after Phase 7, as ordered.

**Not in this phase:** choosing the fault by picture and the tips (parked);
merging duplicates by an administrator, messages for technician and
warden, "Reviewed", "Waiting for parts" (all Phase 5).

**The assistant's warning to the owner:** this is the largest phase so
far. Messages are its riskiest part: free text between people needs
limits, plain text only, and a decision on who may read it. That is why it
is its own step.

## In the site today, not named in the document (kept)

- Proof of a repair visit by a 6-digit code.
- Limits against misuse (reports per day, photos, sign-in attempts).
- The security event log and its page.
- Neighbour notices and Free stuff, with the administrator's checks.
- The Help page and the plain status words.
- 401 unit tests and 350 server tests, each named after a requirement.

## Log

| Date | What | Result |
|------|------|--------|
| 2026-11-28 | Document saved, project read, checklist written | No code changed. Two questions open. |
| 2026-11-29 | Owner's answers received: general rule, five answers, how to work, new order | Rule and answers added to the top of `docs/dfrmms-upgrade.md`; this checklist rewritten in the new order; decisions D49 to D57 in `docs/build-plan.md`; branch `dfrmms-upgrade` made from `d2666e7`. The answer about U8 was left unfilled and is open. Plan for Phase 1 written; no code changed. |
| 2026-11-29 | U8 explained in simple words and opened in the browser for the owner; the owner answered "Approve U8" | U8 ticked here and in `docs/build-plan.md`; branch `dfrmms-upgrade` pushed to GitHub as a backup. `main` untouched. |
| 2026-11-29 | Phase 1 written after the owner's "OK Phase 1" | Warden role, one sign-in box, language switch, server check of every role page, settings file, seed file. No write to the database. |
| 2026-11-29 | Phase 1: `npm test` | **471 of 471** over 22 files (401 before; 69 new in five files, and one older test split in two) |
| 2026-11-29 | Phase 1: `npm run lint`, `npx tsc --noEmit`, `npm run build` | Lint: 0 errors, 5 older warnings. Type-check passes. Build succeeds; the pages of a role are now produced by the server on each visit |
| 2026-11-29 | Phase 1: `npm run appwrite:check` (reads only), project `6afa1cbf000cec97cead` | 236 present, 3 missing: column `users.wardenDormitoryId`; value "warden" in the list column `users.role`; value "warden" in the list column `status_log.actorRole`. Existing values are kept. **Not applied.** |
| 2026-11-29 | Phase 1: pages asked for without a session, local development server | `/admin`, `/admin/users`, `/student`, `/technician`, `/warden`, `/notifications`, `/help`, `/login`: redirect (307) to `/`. `/`: 200. `/adminx`: 404 |
| 2026-11-29 | Phase 1: looked at in a browser, signed in as an administrator, 360 px, nothing submitted | Frame with the language switch: no overflow, the four controls are 44 px. Lithuanian chosen: tabs in Lithuanian, the draft note shown. "Add user": "Warden" offered, the list shows Dormitory A and Dormitory B. Language set back to English |
| 2026-11-29 | Phase 1: `npm run seed:demo` (dry run) and once with a wrong project name | Dry run listed 8 things and wrote nothing; the wrong name was refused. The seed was not run with its write flag |
| 2026-11-29 | Phase 1: server tests | **Not run.** `tests/api/roles.test.ts` (25 tests) needs the database additions and the test warden. Three tests in `tests/api/auth.test.ts` were changed on purpose (sign-in takes no role) and are not run either |
| 2026-11-29 | Phase 1: `npm run appwrite:setup`, project `6afa1cbf000cec97cead` (live), owner's word "Yes, all three" | Created 3: column `users.wardenDormitoryId`; value "warden" in `users.role`; value "warden" in `status_log.actorRole`. Read back: `appwrite:check` 237 present, 0 missing; both lists hold student, technician, admin, warden; the new field is text of 36, not required. Rows unchanged: 16 accounts, 16 profiles, 6 reports, 6 history rows, 0 notifications |
| 2026-11-29 | Phase 1: `npm run appwrite:test-users -- --add-missing` | Created 1 account, `dfrmms.test.warden@example.com` (label warden, runs Dormitory A). The other test accounts were left as they are. 17 accounts now |
| 2026-11-29 | Phase 1: `npm run test:api -- tests/api/roles.test.ts`, local development server, live project | **25 of 25** on the first run, 74 s. Clean-up: nothing was left behind |
| 2026-11-29 | Phase 1: `npm run test:api -- tests/api/auth.test.ts` | **19 of 19**, 46 s. Clean-up: nothing was left behind |
| 2026-11-29 | Phase 1: `npm run test:api` (all sixteen files) | **Not run.** The permission system of the assistant's tool refused the command. The fourteen files other than the two above have not been run against the code of this phase |
| 2026-11-29 | Phase 1: browser check with test accounts, local development server, owner's word | First screen signed out (English, Lithuanian, 360 px, a wrong password on purpose); test warden (own page in both languages, `/admin` and `/student` end on `/warden`, Notifications, Help); test student (`/admin`, `/warden` and `/` end on `/student`); test administrator (Users page lists the test warden with "Runs Dormitory A"; a warden without a dormitory is refused on the page). Details in `docs/roles.md`, section 9. Not done: creating a warden through the form (refused by the tool's permission system) |
| 2026-11-29 | Phase 1: clean-up after the browser check | Removed 9 log entries (8 of test accounts, 1 failed sign-in made on purpose) and the failed-attempt counter of the test lockout address. **Kept:** 1 log entry of a real account, the sign-out of the administrator who was signed in in the browser panel when the check began. Counts afterwards: 17 accounts, 6 reports, 6 history rows, 0 notifications, 10 log entries, 5 failed-attempt rows |
| 2026-11-29 | Phase 1: `npm run test:api` (all sixteen files, 375 tests), local development server, live project, owner's word "Run API tests" | **375 of 375 in one run**, 1139 s. Clean-up: nothing was left behind |
| 2026-11-29 | Phase 1: row counts after the run (read only) | 17 accounts, 17 profiles, 6 reports, 6 history rows, 0 notifications, 0 visit codes, 5 failed-attempt rows, 11 log entries. No account created by a test was left. The log has two entries more than before the phase: the sign-out of the administrator in the browser panel, and one refused call to the daily job's address without its secret, made by the assistant when warming up the local server before the run. Both are true records and were left in place |
| 2026-11-29 | Before Phase 2: the owner was told about a test project and asked about beds | Answer about beds: "I choose by hand" (D58). No answer yet about when to make the test project |
| 2026-11-29 | The owner answered "Approve Phase 1" | Phase 1 ticked; branch `dfrmms-upgrade` pushed to GitHub as a backup. `main` untouched |
| 2026-11-29 | Phase 2 written | Beds from the number of places (`lib/bed-plan.ts`, `lib/beds.ts`), the server side in `lib/server/accommodation.ts`, two new routes and one new action, the Rooms board (`components/RoomsBoard.tsx`) in both languages, `scripts/beds-create.mjs`. No write to the database |
| 2026-11-29 | Phase 2: `npm test`, `npm run lint`, `npx tsc --noEmit`, `npm run build` | **528 of 528** unit tests over 23 files (57 new). Lint: 0 errors, 5 older warnings. Type-check passes. Build succeeds |
| 2026-11-29 | Phase 2: `npm run appwrite:check` (reads only), project `6afa1cbf000cec97cead` | 237 present, 7 missing: columns `rooms.status`, `rooms.ownBathroom`, `rooms.ownKitchen`, `rooms.note`, `allocations.bedId`; table `beds` with 8 columns and 2 indexes. **Not applied.** |
| 2026-11-29 | Phase 2: `npm run beds:create` (dry run, reads only) | 6 rooms, 0 beds exist, 12 beds to create (A and B in each): Dormitory A rooms 001, 204, 310, 412; Dormitory B rooms 117 and 306 B. No resident is given a bed. **Nothing written.** |
| 2026-11-29 | Phase 2: server tests | **Not run.** `tests/api/beds.test.ts` (31 tests) needs the additions to the database |
| 2026-11-29 | Phase 2: `npm run appwrite:setup`, project `6afa1cbf000cec97cead` (live), owner's word "Yes, all four" | Created: columns `rooms.status`, `rooms.ownBathroom`, `rooms.ownKitchen`, `rooms.note`, `allocations.bedId`; table `beds` with 8 columns and 2 indexes. Read back: `appwrite:check` 253 present, 0 missing. Rows unchanged: 6 rooms, 7 allocations, 6 reports, 6 history rows, 0 notifications, 11 log entries, 17 accounts; no room has a stored status |
| 2026-11-29 | Phase 2: `npm run beds:create -- --write-to=6afa1cbf000cec97cead` | Created 12 beds (A and B in each of the 6 rooms). Read back: 12 beds, all in use, none blocked, no permissions; 0 of 7 allocations have a bed. A second dry run: nothing to create |
| 2026-11-29 | Phase 2: `npm run test:api -- tests/api/beds.test.ts`, local development server, live project | **31 of 31** on the first run, 148 s. Clean-up: nothing was left behind |
| 2026-11-29 | Phase 2: `npm run test:api -- tests/api/accommodation.test.ts` | **43 of 43**, 155 s. Rows afterwards: 6 rooms, 12 beds, 7 allocations, 2 dormitories, 3 room types |
| 2026-11-29 | Phase 2: `npm run test:api` (all seventeen files, 406 tests) | **406 of 406 in one run**, 1305 s. Clean-up: nothing was left behind |
| 2026-11-29 | Phase 2: browser check as the test administrator, local development server, live project, owner's word | Rooms tab with the real data: 6 rooms, 12 beds, 5 free, 7 residents without a bed; "All dormitories: 7 of 12 beds filled, 5 free"; A 5 of 8, B 2 of 4. In the room of a test resident: bed given, bed blocked with a reason, unblocked, resident taken out; left as found. Filters, search, the preview of a range (not sent), 360 px, Lithuanian. **Found and corrected:** tabs inside the page 36 px tall (now 44); the room form kept an old choice after a change (now cleared). Details in `docs/rooms-and-beds.md`, section 9 |
| 2026-11-29 | Phase 2: clean-up after the browser check | Removed 7 log entries of the test administrator (1 sign-in, 6 about the test resident's bed) and 2 messages to the test resident. Counts afterwards: 6 rooms, 12 beds (none blocked), 7 allocations (none with a bed), 6 reports, 6 history rows, 0 notifications, 11 log entries. No row named BED-TEST or ACC-TEST is left |
| 2026-11-29 | Phase 2 after the two corrections: `npm test`, lint, type-check, build | 529 of 529 unit tests; lint 0 errors, 5 older warnings; type-check and build pass. The server tests were not run again after the two corrections, which change the page only |
| 2026-11-29 | The owner answered "Approve Phase 2" | Phase 2 ticked; branch `dfrmms-upgrade` pushed to GitHub as a backup. `main` untouched |
| 2026-11-29 | The owner answered "Show with a reason" | D61. Phase 3 started (`lib/students.ts` written, not committed) |
| 2026-11-29 | The owner: "this administration page is not like what I wanted", then sent `dfrmms-admin-prototype.zip` | Phase 3 paused. The prototype was unpacked into `docs/prototype/admin` (not in git) and read: 16 pages as HTML and as pictures, with a read-me. D62 |
| 2026-11-29 | The Rooms pages rebuilt after the prototype (`phase2-rooms-and-beds`, `phase2-add-room`, `phase2-add-room-several`, `phase2-add-room-confirmation`) | Tab bar as one plain row, in the prototype's order; "All dormitories" under the administrator's name; the page 1280 px wide. Rooms page: title "Rooms and beds", "+ Add room", five counts, Occupancy with one card per dormitory, By room type, search with chips, a table with Room, Type, Beds, Used, Open faults, Reports in 60 days and Note, the footnote, Common areas. "Add room" is a page of its own with the prototype's form, the beds that will be created, the two side cards and the confirmation. The server now also sends the number of reports in 60 days for a room and an area; a range can be added as "under repair" and with a note. No change to the database |
| 2026-11-29 | After the rebuild: `npm test`, lint, type-check, build | **537 of 537** unit tests; lint 0 errors, 5 older warnings; type-check and build pass |
| 2026-11-29 | After the rebuild: looked at in a browser as the test administrator, beside the pictures, at 1440 px and at 360 px | Rooms page and "Add room" page (a range 401 to 420 with a type of three beds, not sent) match the pictures in layout, order and wording, with the differences of D62. At 360 px nothing overflows, each room is a card, no control is lower than 44 px. **Not done:** the server tests were not run again after the rebuild; adding a room by sending the form was not tried in the browser |
| 2026-11-29 | The owner: "Yes, continue". Phase 3 written after the three pictures | Rules, server, six route files, five pages with their server wrappers, 203 texts in each language file. Nothing written to the database |
| 2026-11-29 | The AI reviewed its own server code before testing it | Three things found and corrected: the routes that create something had no hourly limit (three limits added, in the settings file); a look at contact details could have been answered although its log entry failed (the entry is now written in a transaction, so a failure shows nothing); a move did not count towards the limit for new stays |
| 2026-11-29 | Looked at in a browser as the test administrator and as a test student, read-only, at 1440 px, at 360 px and in Lithuanian | The three administrator pages match the pictures with the differences listed in the module document. Two things found and corrected: the student's name in the list was a link only 24 px tall; the tab row gave two groups the same key (a warning in the browser console, no visible effect). **Not done:** no button that writes was pressed |
| 2026-11-29 | `npm test`, lint, type-check, build | **585 of 585** unit tests over 24 files; lint 0 errors, 5 older warnings; type-check and build pass. Server tests: written (58), **not run** |
| 2026-11-29 | The owner: a new decision (D64). First the administrator's part gets the look of the prototype, then the phases fill the sections. Step 1 plan shown; the owner: "OK, build Step 1" | Header, tabs, "More" menu, bell and five pages "Not built yet" written. No database change |
| 2026-11-29 | Step 1: `npm test`, lint, type-check, build; looked at in a browser | **602 of 602** unit tests over 24 files (17 new); lint 0 errors, 5 older warnings; type-check and build pass. In a browser as the test administrator at 1440 px and 360 px, in English and Lithuanian: header, eight tabs, the "More" menu with mouse and keyboard, the five pages. As a test student: header and tabs as before. **Not done:** server tests not run; the bell was not seen with an unread notification |
| 2026-11-30 | The owner on Step 1: "everything is good". The branch was pushed as a backup (`b22adc6`) | Step 2 started with the reports queue; the owner had approved its plan on 2026-11-29 |
| 2026-11-30 | Step 2, the reports queue, written after `phase5-reports-queue` | Six counts, the list with five filters and three orders, the chosen report in a panel from 1280 px. Server: `dormitory`, `category`, `sort` added to the list of reports; "in progress" added to the counts. No database change. D65 |
| 2026-11-30 | The AI found and corrected while testing | Three of its own new tests expected a rule the code does not have or matched a word of the code itself; corrected in the tests, not in the code. The waiting time of U8 had been lost in the rebuild; put back in the panel. While a new filter loads, the old rows are now shown paler |
| 2026-11-30 | Step 2: `npm test`, lint, type-check, build; tried in a browser | **639 of 639** unit tests over 25 files (37 new); lint 0 errors, 4 older warnings; type-check and build pass. In a browser at 1440, 1024 and 360 px, English and Lithuanian, on the real reports, read-only. **Not done:** server tests not run (nine new ones written); "Yes, change it" not pressed on real reports |
| 2026-11-30 | The owner: "Yes, add them" (project `6afa1cbf000cec97cead`, the live one) | `npm run appwrite:check` showed the same 14 additions as before; `npm run appwrite:setup` created 11 columns and a unique index on `users` and the table `staff_notes` (4 columns, 1 index). Check afterwards: **271 present, 0 missing**. Read back: no permissions on either table; 17 profile rows, none changed; 17 accounts, none blocked or marked; `staff_notes` empty. The Students pages load as before. **Not done:** server tests not run; no button that saves was pressed |
| 2026-11-30 | The owner: "just update these changes". Asked what that should do; the owner chose "Run API tests first" | Nothing was merged or deployed |
| 2026-11-30 | `npm run test:api -- tests/api/students.test.ts`, local development server, live project, test accounts only | 34 of 58, then 57 of 58, then **58 of 58**. Both failures were mistakes in the new tests (a helper that used the administrator for "nobody"; a chance match of three characters in an encrypted value). The application was not changed |
| 2026-11-30 | `npm run test:api -- tests/api/report-list.test.ts tests/api/roles.test.ts` | Pages and roles **25 of 25**. Report list 25 of 26, then **26 of 26**: a new test had not allowed for an older test that moves two reports back in time |
| 2026-11-30 | `npm run test:api` (all eighteen files, 473 tests) | **473 of 473 in one run**, 1710 s. The script's clean-up said nothing was left behind |
| 2026-11-30 | A separate read of the project after the run | One sign-in account of a made-up test student was left (no profile). Cause: the test's clean-up did not look among the sign-in accounts and did not notice a failed removal. Clean-up script and test corrected; `npm run test:cleanup` removed the account. Read back: 17 accounts, none blocked or marked; 17 profiles, 6 reports, 6 rooms, 12 beds, 7 stays, no staff notes. One log entry of the test runs remains (a refused request by a test account at 21:41); it is a true record and was left |
| 2026-11-30 | The health page now says, by name, whether each of the four deployment secrets is present ("set" or "missing", never a value) | Written before the merge so that a missing setting can be seen from outside. Unit tests **642 of 642**; `tests/api/auth.test.ts` **19 of 19** (its test of the health page changed on purpose) |
| 2026-11-30 | The owner: "Yes, merge now" (asked: "Are the four settings in Vercel, so that I can put the work on the real website?") | `main` on GitHub fast-forwarded from `409a8d5` to `4822bfb` (94 commits, no force). Vercel deployed it |
| 2026-11-30 | The live site checked without signing in | The site is at `https://www.dfrmms.space` (`dfrmms.space` redirects there). Home page 200; the new routes answer (`/api/students` 401, `/admin/staff` to the sign-in box); security headers present. **Health page: backend ok, and all four secrets "missing"** (`SECURITY_HASH_KEY`, `DATA_ENCRYPTION_KEY`, `CRON_SECRET`, `VISIT_CODE_SECRET`). Effect on the live site until they are added and the site is deployed again: a telephone or emergency contact cannot be saved; visit codes cannot be made or checked; the daily job answers "not configured"; security events are stored without an address hash. Sign-in, reports, rooms and lists do not need them. **Not done:** no sign-in was tried on the live site by the assistant |
| 2026-12-01 | The owner added the four secrets in Vercel and deployed again | Health page of `https://www.dfrmms.space`: backend ok, and all four secrets "set". The page says only that a value is present, not that it equals the one in `.env.local`; the owner copied each value from that file with a command that puts it on the clipboard (the assistant never showed, typed or pasted a value). From now on the daily job runs at 02:00 UTC: it closes resolved reports nobody answered within seven days, and removes leftover locks, visit codes that expired more than a day ago and photos uploaded more than a day ago that nothing refers to. **Not done:** no sign-in on the live site by the assistant; saving a telephone number and making a visit code were not tried there |
| 2026-12-01 | The owner: "Approve both" | Phase 3 (students and profiles) and the reports queue (Step 2 of D64) are approved. Phase 3 is ticked. Not done and said so: the buttons that save were not pressed in a browser |
| 2026-12-01 | Three questions before Phase 4, each with two options | The owner's answers: "Back to Assigned" (D35 stays); "No, follow the document" (no pictures for the student's pages); "Yes, add it first" (an Edit function for a student). Decision D66 |
| 2026-12-01 | "Edit details" on a student's page (FR-STU-15, D67) | Name, student ID and university; nothing else can be changed that way. No change to the database. `npm test` **653 of 653** (25 files; 11 new); lint 0 errors (4 older warnings); `npx tsc --noEmit` and `npm run build` pass. Seen in a browser with the test administrator at 1440 px and 360 px: the form opens with what is stored, "Save changes" is inactive until a valid change is typed, every control is 44 px tall. **Not done:** "Save changes" was not pressed; the form was not looked at in Lithuanian; the 7 new server tests were **not run** (they need the owner's word) |
| 2026-12-01 | Plan for Phase 4 written (section "Plan for Phase 4") | Four steps: the report form; my reports with messages and visit time; common areas with "Me too"; "Rejected" and closing with a reason. Waits for the owner's OK. Nothing of it is built |
| 2026-12-01 | The owner: "OK, go ahead" (asked: "OK to run the server tests for Edit and then start Phase 4, Step A?") | `npm run test:api -- tests/api/students.test.ts` against the live project `6afa1cbf000cec97cead`, test accounts and made-up students only: **65 of 65** (252 s). Read back afterwards, numbers only: 17 accounts (none made up, none blocked, none marked), 17 profiles, 2 dormitories, 3 room types, 6 rooms, 12 beds, 7 stays, 0 staff notes, 6 reports, no log entry of a correction. As before the run |
| 2026-12-01 | Phase 4, Step A: the student's report form (FR-REP-01 to 08, D68) | Counts in one row; empty category with Cleaning and Pests; my bed area, the whole room or a shared area; three urgency cards with examples and SAMPLE times; emergency warning with "Call 112"; side panel; both languages. `npm test` **681 of 681** (26 files; 28 new; no older test changed); lint 0 errors (4 older warnings); `npx tsc --noEmit` and `npm run build` pass. Seen in a browser with the test student at 1440 px and 360 px, English and Lithuanian. **Not done:** no report was sent; the 10 server tests were not run; a student with a bed was not looked at |
| 2026-12-01 | `npm run appwrite:check` (read-only), project `6afa1cbf000cec97cead` | 271 present, **3 missing**: the column `fault_reports.bedLetter`; the values "cleaning" and "pests" in `fault_reports.category`; the value "bed" in `fault_reports.locationType`. Nothing was made. Waits for the owner's word |
| 2026-12-01 | The owner: "Yes, add them" (asked: "May I add the 3 database items to the live project 6afa1cbf000cec97cead?") | `npm run appwrite:setup`: 271 already present, **3 created** (the column `fault_reports.bedLetter`; the values "cleaning" and "pests" in `fault_reports.category`; the value "bed" in `fault_reports.locationType`). Read back: `npm run appwrite:check` says 272 present, 0 missing; `bedLetter` is a text of 4 characters, optional, available; `category` holds its seven old values and the two new ones; `locationType` holds "room", "shared" and "bed"; 6 reports as before (3 electrical, 2 furniture, 1 plumbing), none with a stored place or a bed letter, newest change to a report 2026-11-30 18:37 UTC, so no report was touched |
| 2026-12-01 | The owner: "Yes, run all". `npm run test:api`, all nineteen files, against the live project `6afa1cbf000cec97cead`, test accounts and made-up students only | 1567 s. **17 files passed, 444 tests. 2 files did not start, 46 tests skipped:** the set-up of `reports.test.ts` failed on a sign-in that took 11.4 s and was answered 401, and the set-up of `confirmation.test.ts` on a 500 whose cause in the server's log is Appwrite's answer 503 `database_unavailable` ("usually transient ... Retry the request"). Neither is in the changed code. `tests/api/report-form.test.ts`: 10 of 10 |
| 2026-12-01 | The two files run again by themselves (the same word of the owner) | `npm run test:api -- tests/api/reports.test.ts tests/api/confirmation.test.ts`: **2 files, 46 of 46** (162 s). All 490 server tests passed on this day, in two runs and not in one |
| 2026-12-01 | Read back after the runs, numbers only | As before: 17 accounts (none made up, none blocked, none marked), 17 profiles, 2 dormitories, 3 room types, 6 rooms, 12 beds, 7 stays, 0 staff notes, 6 reports (the same categories; none changed since 2026-11-30). **Left behind:** one entry of the security event log, `room-entered` by the test technician at 03:49 UTC, from the set-up that failed; its test report is removed. Not deleted by hand. Two more new entries are true records: a sign-in of the test student from the browser check, and a sign-out of a real account |
| 2026-12-01 | The nightly job on the live site (read from its own log entry) | It ran for the first time at 02:45 UTC: 0 locks, **0 reports closed**, 0 visit codes, 0 photos. **Correction of what the assistant told the owner the day before** ("three resolved reports will be closed"): the three resolved reports are from before module B2 and have no time of resolving stored, so the seven days never start for them. They stay "resolved" until the student answers or an administrator closes them |
| 2026-12-01 | The owner: "OK, start Step B". Step B of Phase 4 written (`docs/report-tracking.md`, D69, FR-REP-09 to 16) | The steps of a report, the planned visit, the messages with the office, "My reports" in both languages. Nothing of it is in the database yet |
| 2026-12-01 | Step B: `npm run appwrite:check` on `6afa1cbf000cec97cead` (reads only) | 272 present, 5 additions missing, printed on 6 lines: columns `fault_reports.visitAt`, `fault_reports.lastMessageAt`, `fault_reports.lastMessageFrom`; value "visit-planned" in `status_log.type` (the thirteen existing values are kept); table `report_messages` with 6 columns and 2 indexes. **Nothing changed.** `npm run appwrite:setup` not run: it waits for the owner's word |
| 2026-12-01 | Step B: `npm test`, lint, type-check, build | First run after the change: 679 of 681. Two older tests noticed it: a new text was the same in both languages (the code was changed), and the panel's "ask first" buttons went from 3 to 5 on purpose (the test `FR-UX-31` in `reports-queue.test.ts` now names the two new buttons; D69). One later full run: 723 of 724, an older test (`platform.test.ts`, SEC-04) hit its 5-second limit while loading a module; alone 49 of 49, and the next full run **724 of 724** over 27 files (43 new tests). Lint 0 errors, 2 older warnings; type-check and build pass. `npm run test:api` **not run** (the table and the columns do not exist) |
| 2026-12-01 | Step B: browser check, local development server, signed in as the test student and the test administrator | The pages were shown **made-up reports by a script in the page; no request for a report, a message or a visit time reached the server, and nothing was written**. Seen: the list with the step line and the two marks; one report with steps, technician, planned visit, messages, history; 360 px and Lithuanian without sideways scrolling; the queue's mark "Student wrote, no answer yet"; "Planned visit" refusing a day in the past and asking before a day to come; "Message to student" asking before sending. Each sign-in of a test account wrote its usual entry to the security event log. An older browser tab had stopped answering after an hour of live reloads; a new tab loaded the page at once |
| 2026-12-01 | The owner: "update everything in github and in the live site then give me plan of what you are going to do". GitHub compared first | The branch `dfrmms-upgrade` on GitHub was at `ccdab26`, the same as this computer, with nothing uncommitted. `main` was 7 commits behind and had nothing the branch lacks |
| 2026-12-01 | Asked once, with three choices and the project ID `6afa1cbf000cec97cead` in the question: all three steps with the server tests first (recommended); database and merge without tests; GitHub only | **The owner chose "Database and merge, no tests".** The assistant had written in the question that the new server code would then go to the live site untested. `npm run test:api` was therefore **not run** |
| 2026-12-01 | Step B: `npm run appwrite:setup` on `6afa1cbf000cec97cead` | 272 present, **13 created**: columns `fault_reports.visitAt`, `lastMessageAt`, `lastMessageFrom`; value "visit-planned" in `status_log.type`; table `report_messages`, its 6 columns and 2 indexes. No error |
| 2026-12-01 | Step B: read back (`npm run appwrite:check` and a read-only script, numbers and definitions only) | Check: **284 present, 0 missing**. The three new columns are optional and empty on all 6 reports; `lastMessageFrom` accepts "student" and "office"; `status_log.type` holds its 13 old values and "visit-planned"; `report_messages` grants no permission, row security on, 6 columns and 2 indexes ready, 0 messages. Reports as before: 6 (3 resolved, 2 closed, 1 assigned), newest change 2026-11-30; 7 history lines, none of a planned visit |
| 2026-12-01 | Step B: one look with the real database, local development server, test administrator, **reading only** | One report of the queue opened; `GET /api/reports/<id>/messages` answered 200 and the box showed "No messages yet."; "Planned visit" showed "no time is planned". No button that changes anything was pressed. The sign-in of the test account wrote its usual log entry |
| 2026-12-01 | Merged into `main` with the owner's word ("Database and merge, no tests"). `main` on GitHub moved forward from `4822bfb` to `bca0129`, the tip of `dfrmms-upgrade`; a fast-forward, nothing overwritten. Vercel built and published it | The new version answered after about one minute (the watcher's fifth try, 12 seconds apart): the address `/api/reports/x/messages` answered 404 before and 401 after. **Went live with this:** "Edit details" for a student, Step A (the report form) and Step B (my reports, visit time, messages) |
| 2026-12-01 | The live site `https://www.dfrmms.space` checked from outside, without signing in; nothing was changed | Health page: ok, backend ok, both settings and all four secrets "set". The first page 200; `/login`, `/student`, `/admin` redirect (307) without a sign-in; `/api/reports`, `/api/reports/x/messages`, `/api/reports/x/history`, `/api/notifications` answer 401 without a sign-in; a POST to the messages address from another site is refused (403). The headers Content-Security-Policy, Strict-Transport-Security, X-Frame-Options DENY and X-Content-Type-Options are sent. **Not checked on the live site:** signing in, sending a report, writing a message, setting a visit time. `npm run test:api` was **not run** before or after |
| 2026-12-01 | The plan of the next work given to the owner (server tests; a look with a real test report; Step C; Step D; Phase 5; Phase 7; the documents). Asked whether to start with the server tests | **The owner: "No, start Step C".** The server tests of Step B stay not run |
| 2026-12-01 | Step C of Phase 4 written (`docs/me-too.md`, D70, FR-REP-17 to 20) | The list of open reports for a shared area on the form, "Me too", the number who joined, the notifications for those who joined, "Reports I joined". Nothing of it is in the database yet |
| 2026-12-01 | Step C: `npm run appwrite:check` on `6afa1cbf000cec97cead` (reads only) | 284 present, 1 addition missing, printed on 2 lines: table `report_followers` with 4 columns and 3 indexes. **Nothing changed.** `npm run appwrite:setup` not run: it waits for the owner's word |
| 2026-12-01 | Step C: `npm test`, lint, type-check, build | **749 of 749** over 28 files (25 new). The new file's first run was 24 of 25: one check of the test itself matched a word in a comment and was replaced by an exact check; no code was changed for it. Lint 0 errors, 2 older warnings; type-check and build pass. `npm run test:api` **not run** |
| 2026-12-01 | Step C: browser check, local development server, signed in as the test student | The page was shown **made-up reports by a script in the page; no request about a shared area or a join reached the server, and nothing was written**. Seen: the box "Already reported in this area" for the kitchen with "Me too", "Your report" and "You joined"; a press of "Me too"; "Reports I joined"; 360 px and Lithuanian without sideways scrolling, every button at least 44 px. After the script was gone, the real address `/api/reports/shared?joined=1` answered 500 on the local server, because the table does not exist; the page shows nothing in that place. The sign-in of the test account wrote its usual log entry |
| 2026-12-01 | The owner: "Yes, add it" (asked with the project ID `6afa1cbf000cec97cead` in the question). Step C: `npm run appwrite:setup` | 284 present, **8 created**: table `report_followers`, its 4 columns and 3 indexes. No error |
| 2026-12-01 | Step C: read back (`npm run appwrite:check` and a read-only script, numbers and definitions only) | Check: **292 present, 0 missing**. `report_followers` grants no permission, row security on, 4 columns and 3 indexes ready (one unique on report and student), 0 joins. Reports as before: 6 (3 resolved, 2 closed, 1 assigned), newest change 2026-11-30. `report_messages` still holds 0 messages |
| 2026-12-01 | Step C: the two reading addresses with the real database, local development server, test student, **reading only** | `/api/reports/shared?joined=1` answered 200 (it had answered 500 before the table existed). `?area=kitchen` and `?area=corridor` answered 200 with no report; `?area=room` was refused (400). Nothing was sent that changes anything |
| 2026-12-01 | Step D of Phase 4 written (`docs/closing.md`, D71, FR-REP-21 to 24) | Rejecting a report with a reason, closing only with a reason, who ended a report. "Rejected" is shown as a status and stored as closed with a kind (D71). Nothing of it is in the database yet |
| 2026-12-01 | Step D: `npm run appwrite:check` on `6afa1cbf000cec97cead` (reads only) | 292 present, 4 additions missing: columns `fault_reports.closeKind`, `closeReason`, `closedAt`; value "rejected" in `status_log.type` (the fourteen existing values are kept). **Nothing changed.** `npm run appwrite:setup` not run: it waits for the owner's word |
| 2026-12-01 | Step D: `npm test`, lint, type-check, build | First run after the change: 747 of 749. Two tests were changed on purpose: the older list of what the panel leaves out (`FR-ADM-10` in `reports-queue.test.ts`) lost "Message to student" and "Rejected", which are built now; a test of Step B quoted a server line that was rewritten with the same behaviour. Then **769 of 769** over 29 files (20 new; the new file passed on its first run). Lint 0 errors, 2 older warnings; type-check and build pass. `npm run test:api` **not run** |
| 2026-12-01 | Step D: browser check, local development server, signed in as the test student and the test administrator | The pages were shown **made-up reports by a script in the page; no request about a report reached the server, and nothing was written**. Seen: a rejected report as the student sees it (status, steps, who rejected it and why); the queue's status column; the reason field for "Closed" and "Rejected (not a fault)", the waiting button and the question before sending, answered "Cancel"; 360 px without sideways scrolling; a rejected report in the panel. Two things were corrected after the look (the line of the steps; "Not assigned yet" on a closed report). Each sign-in of a test account wrote its usual log entry |
| 2026-12-01 | The owner: "Yes, add them" (asked with the project ID `6afa1cbf000cec97cead` in the question). Step D: `npm run appwrite:setup` | 292 present, **4 created**: columns `fault_reports.closeKind`, `closeReason`, `closedAt`; value "rejected" in `status_log.type`. No error |
| 2026-12-01 | Step D: read back (`npm run appwrite:check` and a read-only script, numbers and definitions only) | Check: **295 present, 0 missing**. `closeKind` accepts student, system, admin, rejected; `closeReason` holds 300 characters; `fault_reports.status` still has its five values; `status_log.type` has its 14 old values and "rejected". The three new columns are empty on all 6 reports. Reports as before: 3 resolved, 2 closed, 1 assigned; newest change 2026-11-30; 7 history lines, none of a rejection. Still 0 messages and 0 joins stored |
| 2026-12-01 | Step D: the real reports read once through the local development server, test administrator, **reading only** | `/api/reports?status=closed`, `?status=resolved` and `?status=assigned` answered 200. All 6 real reports came back with no kind of ending, no reason and no time of closing: neither of the two closed ones shows a confirmation by the student, so the panel will say that who closed them was not recorded. Nothing was sent that changes anything |
| 2026-12-01 | Asked how Steps C and D should go to the live site, with the reason (Step D changes how every report is closed, and nobody had closed one with it). **The owner: "Try once, then update".** The try was done with the two server test files of those steps, which do the steps named to the owner and the refusals around them | `npm run test:api -- tests/api/closing.test.ts tests/api/me-too.test.ts` against the local development server and the live project `6afa1cbf000cec97cead`, test accounts only, the routes warmed up first: **2 files, 33 of 33, none skipped, 139 s, on the first run.** The clean-up of the run reported nothing left behind |
| 2026-12-01 | Read back after the try (numbers only), not relying on the clean-up's own report | As before the try: 6 reports (3 resolved, 2 closed, 1 assigned; none of a test account; no kind of ending stored; newest change 2026-11-30), 7 history lines, 0 messages, 0 joins, 0 visit codes, 0 limit locks, 48 security events (26 by test accounts, as before), 0 notifications to test accounts. The 2 notifications in the project are of 2026-11-30 and went to real accounts |
| 2026-12-01 | The try had passed, so, with the owner's word ("Try once, then update"), merged into `main`: `main` on GitHub moved forward from `bca0129` to `0673bc6`, the tip of `dfrmms-upgrade`; a fast-forward, nothing overwritten. The first push was cut off by a connection reset and had not arrived; the second went through. Vercel built and published it | The new version answered after about one minute (the watcher's fifth try): the address `/api/reports/x/me-too` answered 404 before and 401 after. **Went live with this:** Step C ("Me too") and Step D (rejecting, closing with a reason, who closed). All four steps of Phase 4 are now on the live site |
| 2026-12-01 | The live site `https://www.dfrmms.space` checked from outside, without signing in; nothing was changed | Health page: ok, backend ok, both settings and all four secrets "set". The first page 200; `/login`, `/student`, `/admin` redirect (307). `/api/reports`, `/api/reports/shared?area=kitchen`, `/api/reports/x/me-too`, `/api/reports/x/messages`, `/api/reports/x/history`, `/api/notifications` answer 401 without a sign-in. From another site a join, a message and a rejection are refused (403); a rejection from this site without a sign-in is refused (401). **Not checked on the live site:** signing in and anything behind it |
| 2026-12-01 | Asked "Is Phase 4 approved, so that I can start Phase 5?" | **The owner: "Yes, start Phase 5".** Phase 4 is ticked. The owner did not say whether they had looked at the pages |
| 2026-12-01 | The two questions before Phase 5, each with choices and a recommendation | **A student who is not at home: "Student can allow it later".** **The warden: "Check only".** Recorded as D72 |
| 2026-12-01 | Plan for Phase 5 written (section "Plan for Phase 5") | Four steps: the warden; the technician on a phone, with the student who is not at home; the administrator's queue; duplicates. Two points are marked as suggestions for the owner to accept or refuse (a technician sees only their own jobs; "Call student"). Waits for the owner's OK. Nothing of it is built |
| 2026-12-01 | Asked "Is the plan for Phase 5 OK, with my two suggestions?" | **The owner: "OK, start Step A".** The plan and the two suggestions are accepted (D73) |
| 2026-12-01 | Step A of Phase 5 written (`docs/warden-reports.md`, D73, FR-WAR-01 to 08) | The warden sees the reports of their one dormitory, checks a new one as a real fault or rejects it with a reason, and reads and writes its messages. Nothing of it is in the database yet |
| 2026-12-01 | Step A: `npm run appwrite:check` on `6afa1cbf000cec97cead` (reads only) | 295 present, 3 additions missing: columns `fault_reports.reviewedAt` and `fault_reports.reviewedById`; value "reviewed" in `status_log.type` (the fifteen existing values are kept). **Nothing changed.** `npm run appwrite:setup` not run: it waits for the owner's word |
| 2026-12-01 | Step A: `npm test`, lint, type-check, build | First run after the change: **9 older unit tests failed, all because they said that a warden can do nothing with fault reports.** Each was rewritten to state the new rule (list in `docs/warden-reports.md`, section 9); none was deleted. Then 769 of 769, and with the new file **795 of 795** over 30 files (26 new, passed on their first run). Lint 0 errors, 2 older warnings; type-check and build pass. `npm run test:api` **not run** |
| 2026-12-01 | Step A: browser check, local development server, signed in as the test warden | "My dormitory" with the new card and tab used the real server. The reports page was shown **made-up reports by a script in the page; no request about a report reached the server, and nothing was written**. Seen: the view "New: to check"; one report; "Checked: a real fault" with its question and the result; "Not a fault" at 360 px and in Lithuanian up to its question, answered "Cancel". The sign-in of the test account wrote its usual log entry |
| 2026-12-01 | The owner: "Yes, add them" (asked with the project ID `6afa1cbf000cec97cead` in the question). Phase 5, Step A: `npm run appwrite:setup` | 295 present, **3 created**: columns `fault_reports.reviewedAt` and `fault_reports.reviewedById`; value "reviewed" in `status_log.type`. No error |
| 2026-12-01 | Phase 5, Step A: read back (`npm run appwrite:check` and a read-only script, numbers and definitions only) | Check: **297 present, 0 missing**. Both columns are optional and empty on all 6 reports; `fault_reports.status` still has its five values; `status_log.type` has its 15 old values and "reviewed". Reports as before: 3 resolved, 2 closed, 1 assigned; newest change 2026-11-30; 7 history lines, none of a check. All 6 reports carry a dormitory, the same one. **The project has one warden account, and it is the test warden**: no real warden exists yet |
| 2026-12-01 | Phase 5, Step A: the warden's list read from the real database, local development server, test warden, **reading only** | The page opened in "New: to check" and said "Nothing to check". `/api/reports?unchecked=1`, `?active=1` and the list without a filter answered 200 with 0, 4 and 6 reports, all from one dormitory; no account ID of a student or a technician was in any answer; the summary counted 6. Nothing was sent that changes anything |
| 2026-12-01 | Asked "How shall Step A (the warden) go to the live site?" **The owner: "Try once, then update".** The try, as described to the owner: this step's server test file | `npm run test:api -- tests/api/warden-reports.test.ts` against the local development server and the live project `6afa1cbf000cec97cead`, test accounts only, the routes warmed up first: **21 of 21, none skipped, 77 s, on the first run.** The clean-up of the run reported nothing left behind |
| 2026-12-01 | Read back after the try (numbers only), compared with the numbers taken just before it | The same: 6 reports (3 resolved, 2 closed, 1 assigned; none of a test account; none checked), 7 history lines, 0 messages, 0 joins, 0 visit codes, 0 limit locks, 53 security events (28 by test accounts), 2 notifications (of 2026-11-30, to real accounts), 1 warden account (the test warden) |
| 2026-12-01 | The try had passed, so, with the owner's word ("Try once, then update"), merged into `main`: `main` on GitHub moved forward from `0673bc6` to `cf9acf0`, the tip of `dfrmms-upgrade`; a fast-forward, nothing overwritten. Vercel built and published it | The new version answered after about one minute (the watcher's fifth try): a POST to `/api/reports/x/review` answered 404 before and 401 after. **Went live with this:** Phase 5, Step A (the warden) |
| 2026-12-01 | The live site `https://www.dfrmms.space` checked from outside, without signing in; nothing was changed | Health page: ok, backend ok, both settings and all four secrets "set". The first page 200; `/warden`, `/warden/reports`, `/admin`, `/student` redirect (307). `/api/reports` (also with `unchecked=1`), one report, its history, its messages and `/api/notifications` answer 401 without a sign-in. The warden's address `/api/reports/x/review`: 401 without a sign-in, 403 from another site, 405 for a GET. **Not checked on the live site:** signing in and anything behind it. The live project has no real warden account |
| 2026-12-01 | The owner: "Yes, start Step B". Phase 5, Step B, first part (B1, the technician's jobs; FR-TEC-01 to 07, D74): `npm test`, lint, type-check, build | First run after the rule changed: **8 older unit tests failed, all because they stated the old rule** (a technician reads every report, only the office plans a visit, a technician is no part of the messages). Each was rewritten to state the new rule and keeps a case that is still refused; two more were changed for the new name of the tab and the look-up of names (list in `docs/technician-jobs.md`, section 9). Then 795 of 795, and with the new file **818 of 818** over 31 files (23 new). The new file's first run was 18 of 23, then 22 of 23: six mistakes of the test itself, none in the code. Lint 0 errors, 0 warnings; type-check and build pass. No addition to the database. `npm run test:api` **not run** |
| 2026-12-01 | The work stopped once in the middle (usage limit of the assistant's tool) | The code and tests were committed to the branch as work in progress (`c514441`), with the missing documents and the unfinished browser check named in the message. The owner: "Yes, finish B1". Finished and pushed (`ebe1e90`, `bacc787`) |
| 2026-12-01 | Step B1: browser check, local development server, signed in as the test technician | "My jobs" was shown **made-up jobs by a script in the page; no request about a report reached the server, and nothing was written**. Seen at desktop width and at 360 px, in English and Lithuanian: the counts, the cards, one job with every box, "Mark as done" with its question and the result. Nothing ran off the side at 360 px; every control 44 px tall; no error in the console. The page asked for `active=1&sort=urgent` and named no technician. The two sign-ins of the test account wrote two entries to the security log. **Not tried:** a real job, a visit code, a visit time or a message through the real routes |
| 2026-12-01 | Asked "Shall I run the 10 changed server test files, then update the live site?" **The owner: "Try, then update".** Read before the run (numbers only) | Project `6afa1cbf000cec97cead`: 6 reports (3 resolved, 2 closed, 1 assigned; none of a test account), 7 history lines, 0 messages, 0 joins, 0 visit codes, 2 notifications, 56 security events (30 by test accounts); the best visit time of the test student empty |
| 2026-12-01 | The try, first run: `npm run test:api` with the new file and the nine changed older files, local development server, live project, test accounts only, the routes warmed up first | **208 of 216, 1227 s.** `technician-jobs.test.ts` 19 of 19 on its first run; five older files passed completely. **8 failures in four files, all faults of the tests:** seven places still expected "refused" (403) for a technician who is not assigned, where the server answered "not found" (404) as the rule says - the first round of changes had missed them (`visits.test.ts` 5, `confirmation.test.ts` 1, `reports.test.ts` 1); one test of Phase 4, Step B compared the spelling of a date (`+00:00` against `Z`) and not the moment. The clean-up at the end of `visits.test.ts` ran past its two minutes; the clean-up after the run removed 8 notifications of test accounts |
| 2026-12-01 | The eight test places corrected (test files only; no code of the system). Second run: the four files that had failed | **112 of 112, 436 s**, nothing left behind. **So all 216 tests of the ten files have passed on this code, in two runs, not in one.** The 22 server tests of Phase 4, Step B have now run for the first time. Not run: the thirteen other server test files |
| 2026-12-01 | Read back after the two runs (numbers only), compared with the numbers taken before | The same: 6 reports (3 resolved, 2 closed, 1 assigned; none of a test account, none assigned to a test technician), 7 history lines, 0 messages, 0 joins, 0 visit codes, 0 limit locks, 2 notifications; the best visit time of the test student empty again (the test set it and put it back, so the profile's time of last change is now 2026-12-01). Security events 58, still 30 by test accounts. The two new entries are not of the tests: "access-refused" without an actor, written by the assistant's own warm-up request to the address of the nightly job without its secret; and one sign-in of a real account during the second run. Neither was removed |
| 2026-12-01 | The try had passed, so, with the owner's word ("Try, then update"), merged into `main`: `main` on GitHub moved forward from `cf9acf0` to `12bce84`, the tip of `dfrmms-upgrade`; a fast-forward, nothing overwritten. Vercel built and published it | The live site's first page changed at the watcher's third try (under one minute); GitHub shows the Vercel deployment of `12bce84` as completed. **Went live with this:** Phase 5, Step B, first part (a technician sees only their own jobs; "My jobs" for a phone; the technician's visit time and messages) |
| 2026-12-01 | The live site `https://www.dfrmms.space` checked from outside, without signing in; nothing was changed | Health page: ok, backend ok, both settings and all four secrets "set". The first page 200; `/technician`, `/admin`, `/student`, `/warden/reports` redirect (307). `/api/reports` (also with `active=1&sort=urgent`), one report, its history, its messages, the number who joined, a photo and `/api/notifications` answer 401 without a sign-in; so do a change of a report and a new message. **Not tried on the live site:** signing in as a technician, the page "My jobs", a visit time or a message |
| 2026-12-01 | Asked "Shall I start Step B2 (parts, the student's switch, "Call student")?" | **The owner: "Yes, start B2"** |
| 2026-12-01 | Step B2 of Phase 5 written (`docs/technician-parts.md`, D75, FR-TEC-08 to 12) | "Need parts" and "Parts arrived"; the student's switch "The technician may enter without me"; "Call student". "Waiting for parts" is a shown status, stored as assigned with a mark. Nothing of it is in the database |
| 2026-12-01 | `npm run lint`, `npx tsc --noEmit`, `npm test`, `npm run build` | Lint: 0 errors. Types: pass. **Unit tests: 848 of 848 in 32 files** (30 new in `tests/unit/technician-parts.test.ts`; four older tests in three files changed on purpose, none deleted). Build: pass |
| 2026-12-01 | Looked at in a browser, local server, signed in as the test technician and the test student, **with made-up reports put into the page by a script** | Seen in English: the job in progress with "Call student" (button, then the dial link) and "Need parts" (fields, the question, the result: status "Waiting for parts", the reason, "Parts arrived", the new visit time, two history lines); the student's list ("Waiting for parts") and the switch (the question, then "Do not allow entry without me" and a history line), also at 360 px without sideways scrolling. The script answered every request about reports: nothing was sent to the server. **Not seen:** Lithuanian, "Parts arrived" pressed, the administrator's panel. Two sign-ins of test accounts were written to the security log by the look |
| 2026-12-01 | `tests/api/technician-parts.test.ts` written (17 tests) | **Not run.** It needs the database additions and the owner's word |
| 2026-12-01 | `npm run appwrite:check` (reads only), shown to the owner with the project ID `6afa1cbf000cec97cead` | 297 present, 3 missing: columns `fault_reports.partsNeededAt` and `partsNote`; the values `parts-needed`, `parts-arrived`, `entry-permission` in `status_log.type`. **The owner: "Yes, add them"** |
| 2026-12-01 | The project read before the change (numbers and fingerprints only), then `npm run appwrite:setup`, then read back | Created: the three, and nothing else. Check afterwards: 299 present, 0 missing. Before and after: 6 reports (3 resolved, 2 closed, 1 assigned), 7 history lines, 0 messages, 0 joins, 0 visit codes, 2 notifications, 60 security events. The fingerprint of every stored value of the reports (without the two new columns), of their last-changed times and of the history lines is the same before and after. All 6 reports now carry the two new columns, empty on each |
| 2026-12-01 | Asked "Shall I run this step's server tests with test accounts, then update the live site?" | **The owner: "Try, then update"** |
| 2026-12-01 | The project read first (numbers and fingerprints only). The try, first run: `npm run test:api` with the new file and two older files whose code this step touched, local development server, live project, test accounts only, the routes warmed up with plain reads | **74 of 80, 824 s.** `technician-jobs` 19 of 19. `technician-parts` 12 of 17: one wrong line of the new test (a visit code is answered with 201, the test expected 200), one failure that followed from it, three failed connections to the database (the server log shows the reset behind the one 500). `visits` 43 of 44: one "not found" for a report that answered before and after. Nothing left behind |
| 2026-12-01 | The one line of the new test corrected (no code of the system). Second run: the two files that had failed | **59 of 61, 614 s.** `technician-parts` **17 of 17**. `visits` 42 of 44: two other tests failed on a reset connection (the server log shows the one behind the 500); the test that failed in the first run passed. So each of the 80 tests passed in one of the two runs; `visits.test.ts` did not pass completely in a single run. Nothing left behind |
| 2026-12-01 | Read back after the two runs, compared with the reading before | The same: 6 reports with the same fingerprints, 7 history lines, 0 messages, 0 joins, 0 visit codes, 2 notifications, 60 security events (32 by test accounts), no limit lock. The test student's profile is as before (no telephone, no choice); only its "last changed" time is newer |
| 2026-12-01 | A finding of the try, written down and not changed | When the server cannot read a report it answers "Report not found." (`getReportFor` treats every failure of that read as "not found"). It was so before this step. Proposed as the first thing of the next step, with a unit test |
| 2026-12-01 | With the owner's word ("Try, then update"), merged into `main`: `main` on GitHub moved forward from `12bce84` to `b02a51a`, the tip of `dfrmms-upgrade`; a fast-forward, nothing overwritten. The push needed three tries: the connection to GitHub failed twice, and `main` was read back unchanged after each failure. Vercel built and published it | The live site's first page changed at the watcher's fourth try (about a minute); GitHub shows the Vercel deployment "dfrmms" of `b02a51a` as completed. **Went live with this:** Phase 5, Step B, second part ("Need parts" and "Parts arrived"; the student's switch; "Call student") |
| 2026-12-01 | The live site `https://www.dfrmms.space` checked from outside, without signing in, with plain reads; nothing was changed | Health page: ok, backend ok, both settings and all four secrets "set". The first page 200; `/technician`, `/student`, `/admin`, `/warden/reports` redirect (307). The lists and one report, its history, messages and visit code, the notifications, "Access to your data" and the profile answer 401 without a sign-in. The new address for "Call student" answers 405 to a read (it exists and takes only a POST), which shows that the new build is served. **Not tried on the live site:** signing in, "Need parts", the switch, "Call student" |
| 2026-12-01 | The owner pasted an error of the local development server: on the administrator's page, opening a report failed with "Cannot read properties of undefined (reading 'replace')" in the function that looks up a text, for the text "Planned visit" (`queue.visit`) | The text exists in both language files (the types and the unit tests require it). On a fresh load of the page, signed in as the test administrator, a report opens in English and in Lithuanian with no error. The line number in the error matches the texts file as it was early on 2026-12-01, before that text was added: the page in the browser held an older copy of the texts than of the page. **How that page got into this state was not found.** Reloading the page cures it |
| 2026-12-01 | A safety net added, on the branch only: `message()` in `lib/messages/en.ts` says a text that a language does not have in English, or shows its key, and throws nothing | One new unit test (FR-UX-04). `npm test`: **849 of 849 in 32 files**; lint, types and build pass. Seen in a browser: the administrator's page lists the reports and opens one. **Not on the live site** (`main` stays at `b02a51a`) |
| 2026-12-01 | The owner sent a new order: fast mode (`docs/fast-mode.md`) | It replaces "stop after every step"; the safety rules stay. Eight sections of the administrator in a fixed order, the simplest version of each, extras into `docs/later.md`. Recorded as D76 |
| 2026-12-02 | Section 1, Reports queue (Phase 5, Step C), built without stopping (D77; FR-ADM-11 to 14, NFR-10) | The "not found" correction; jobs per technician; "Room history"; "Resolved this week" and "Average time to fix"; "Export list". No database addition. Unit tests: **872 of 872 in 33 files** (23 new; one older test updated because it listed these as not built); lint, types and build pass |
| 2026-12-02 | Looked at in a browser, local server, signed in as the test administrator, with the real reports (read only) | The two numbers, the jobs beside the names (one real technician with 1 job), "Room history" with 4 earlier reports, and one export saved by the browser. A doubled key between two boxes of the panel was found and corrected. One export and one sign-in of the test administrator were written to the security log by the look |
| 2026-12-02 | Server tests at the end of the section (the owner's order of 2026-12-01 allows them without asking): the new file (12 tests) and three older files this section touches, local development server, live project, test accounts only; the project read before and after | **75 of 75 in one run, 274 s.** Nothing left behind. The reading after the run is the same as before: 6 reports with the same fingerprints, 7 history lines, 2 notifications, 64 security events |
| 2026-12-02 | Section 2, Students, built without stopping (D78; FR-STU-16, FR-STU-17) | "Message student"; the student is told about a correction. No database addition. Unit tests: **880 of 880 in 34 files** (8 new; one older test updated: two places write a note now, both only add); lint, types and build pass |
| 2026-12-02 | The saving buttons of the Students pages pressed in a browser, local server, signed in as the test administrator; **every request that would change something was answered inside the page by a script** | Seven buttons ("Send message", "Save changes", "Set password", "Suspend account", "Save note", "Move", "Add student"): each sent the request the server expects and said what happened. Nothing reached the server. The list of students has the six columns of the prototype. One sign-in of the test administrator was written to the security log by the look |
| 2026-12-02 | Server tests at the end of the section: `tests/api/students.test.ts` (70 tests, 5 new), local development server, live project, test accounts and made-up students; the numbers of the project read before and after | **70 of 70 in one run, 191 s.** Nothing left behind: 17 profiles, 17 sign-in accounts, 0 staff notes, 2 notifications, 7 allocations, 6 rooms, 12 beds, 65 security events, as before |
| 2026-12-02 | Section 3, Rooms: the page opened beside the prototype's picture at 1440 px, signed in as the test administrator | Every part of the picture is on the page in the same order. Not on the page, by the decisions of 2026-11-29: "Print room QR codes", "Last inspection". Missing was the second language on the three older parts, a question on the page, and a warning (D79) |
| 2026-12-02 | Section 3 built (FR-BED-12 to 14): 70 texts moved into the two language files; cancelling a coming stay asks on the page; a warning before a room with residents is closed | Unit tests: **885 of 885 in 35 files** (5 new); lint, types and build pass. No server code changed, so no server tests were run. Seen in a browser in Lithuanian; the warning seen for the room with two residents and the box closed without saving. Not seen: the cancelling question |
| 2026-12-02 | Section 4, Staff, built without stopping (D80; FR-STF-01 to 05) | The page, "on leave", and the rule that a technician on leave gets no new work. Unit tests: **901 of 901 in 36 files** (16 new; two older tests updated: Staff is no longer a planned section); lint, types and build pass. Seen in a browser with the real staff (4 people), read only; the question for "Mark as on leave" was answered with "Cancel" |
| 2026-12-02 | `npm run appwrite:check` (reads only), shown to the owner with the project ID `6afa1cbf000cec97cead`: 299 present, 1 missing (column `users.onLeaveAt`) | **The owner: "Yes, add it".** The profiles read before; `npm run appwrite:setup` created the one column; check afterwards: 300 present, 0 missing. All 17 profiles carry the column, empty on each; the fingerprints of their other values and of their last-changed times are the same before and after |
| 2026-12-02 | Server tests at the end of the section: `tests/api/staff.test.ts` (9 new tests) and the older `reports.test.ts`, local development server, live project, test accounts only; the project read before and after | **Staff: 9 of 9.** `reports.test.ts`: its 24 tests passed, then the test program crashed while ending (Windows error 0xC0000409) before the file's clean-up, so the file does not count as passed in that run. Run again alone: **24 of 24, 88 s**, nothing left behind. The crashed run had left 9 security-log entries and 4 notifications, all by test accounts in those three minutes: listed, then removed. The project then read back the same as before the runs (6 reports, 7 history lines, 2 notifications, 66 security events); the test staff are "available" again |
| 2026-12-02 | Section 5, Notices, built without stopping (D81; FR-NOT-01 to 06) | The administrator's page (form and published notices), the banner on the student's fault report page, "Remove" with a reason. Unit tests: **922 of 922 in 38 files** (21 new in two files; one older test updated: three planned sections are left); lint, types and build pass |
| 2026-12-02 | `npm run appwrite:check` (reads only), shown to the owner with the project ID `6afa1cbf000cec97cead`: 300 present, 2 missing lines (the table `office_notices`; its 11 columns and 1 index) | **The owner: "Yes, add it".** The numbers of the project read before; `npm run appwrite:setup` created the table, the 11 columns and the index, and nothing else; check afterwards: 313 present, 0 missing. The table grants no permission and has 0 rows. Before and after: 17 profiles, 17 sign-in accounts, 6 reports, 7 history lines, 2 notifications. Security events 66 before and 67 after: the one more is an export of the reports list by the test administrator's session, which was open in the browser pane at that minute; the set-up writes no events |
| 2026-12-02 | Looked at in a browser, local server, signed in as the test administrator and the test student | The real (empty) list and the form; the form filled with SAMPLE text and the question for "Publish notice" cancelled (a script in the page stopped every request that would change something; none was sent). **With made-up notices put into the page by a script:** the list with four notices in three states, the question for "Remove" with its reason field (cancelled), 360 px without sideways scrolling, and two banners on the student's page. With the real data the student's page shows no banner. Not seen: a real notice, 1440 px, Lithuanian |
| 2026-12-02 | Server tests at the end of the section: `tests/api/office-notices.test.ts` (8 new tests), local development server, live project, test accounts only | **8 of 8 in one run, 45 s.** Every test notice was removed from the database afterwards. Read back: 0 notices; profiles, reports, history lines and notifications as before |
| 2026-12-02 | **A fault caused by the assistant's browser look, found right after the tests.** The look signed in as the test student in a second tab, while the owner's tab in the same browser was open as the test administrator. The owner's tab then went round between the first screen, the administrator's page and the student's page without end, from 01:23:11 to 01:24:29 (Vilnius time) | Each round wrote "access refused" lines to the security event log of the live project: **185 lines by the test student** (184 for `/admin`, 1 for `/admin/notices`). Stopped by reloading the tab as the test administrator. No other data was written or changed. **The 185 lines are still in the log; the owner is asked whether to remove them** |
| 2026-12-02 | The cause corrected (D82): the first screen sent a signed-in visitor on by the role the page remembered | Now it asks the server again first; a tab asks again when it is shown again; a server that cannot be asked signs nobody out. Two new unit tests (FR-UX-01). `npm run lint`, `npx tsc --noEmit`, `npm test`, `npm run build`: lint 0 errors, types pass, **924 of 924 in 38 files**, build pass. Repeated in a browser after the correction: a tab that remembered the administrator, with the student's session, went `/admin/staff`, `/student`, `/`, `/student` and rested (no request in the next 5 s); one "access refused" line. The look wrote 6 sign-ins of test accounts to the security log in all |
| 2026-12-02 | Section 6, Statistics, built without stopping (D83; FR-STA-01 to 07) | The page with a period, five numbers, four boxes and the export; everything counted on the server from the reports; nothing stored, no database addition. Unit tests: **957 of 957 in 40 files** (33 new in two files; two older tests updated: two planned sections are left); lint, types and build pass |
| 2026-12-02 | Looked at in a browser, local server, signed in as the test administrator, with the real reports (read only) | First the page said "could not be loaded": the development server kept an older copy of a server file and answered "is not a function"; started again, it worked (the build was never affected). Seen: "This month" and "All time" (6 reports: 3 electrical, 2 furniture, 1 plumbing; every average "No repair yet"), Lithuanian, 360 px without sideways scrolling. Not seen: "Export report" pressed, a repeat fault, a rating, 1440 px. No sign-in was needed and nothing was written |
| 2026-12-02 | Server tests at the end of the section: `tests/api/statistics.test.ts` (10 new tests) and the older `queue-extras.test.ts` (12), local development server, live project, test accounts only; the numbers of the project read before and after | **22 of 22 in one run, 145 s.** Nothing left behind: 6 reports, 7 history lines, 2 notifications and 259 security events before and after |
| 2026-12-02 | Asked the owner: "My browser look wrote 186 'access refused' lines by the test student into the live security log (01:23 to 01:29 today). Remove them?" | **The owner: "Remove them".** Listed first, without deleting: 186 lines of type `access-refused` by the account `test-student1` between 01:23:09 and 01:28:29 (Vilnius time): 184 for `/admin` and 1 for `/admin/notices` from the circle, and 1 for `/admin/staff` from the check after the correction; none that did not fit. Then removed with the server key, these and nothing else. Read back: 259 entries before, 73 after; profiles, reports, history lines and notifications unchanged. The application itself still cannot remove an entry of this log |
| 2026-12-02 | Section 7, Cleaning, built without stopping (D84; FR-CLN-01 to 07) | A fifth role, the cleaner; the administrator's page (areas, weekly schedule, today's rounds); the cleaner's page "My rounds"; "could not clean" creates a fault report. Unit tests: **989 of 989 in 42 files** (32 new in two files; six older tests updated on purpose: five roles, one planned section left); lint, types and build pass |
| 2026-12-02 | `npm run appwrite:check` (reads only), shown to the owner with the project ID `6afa1cbf000cec97cead`: 313 present, 6 missing lines (the value "cleaner" in `users.role` and in `status_log.actorRole`; the tables `cleaning_areas` and `cleaning_rounds` with their columns and indexes). Asked in the same question: one test account, "Test Cleaner" | **The owner: "Yes, add them".** The project read before; `npm run appwrite:setup` created the 2 values, 2 tables, 19 columns and 4 indexes, and nothing else; check afterwards: 338 present, 0 missing. `npm run appwrite:test-users -- --add-missing` created the one account and left the others as they are. Read back: both tables empty and without permissions; 18 profiles and 18 sign-in accounts (one more: the test cleaner); the 17 profiles that existed and the 7 history lines have the same fingerprints as before; 6 reports, 2 notifications, 73 security events, as before |
| 2026-12-02 | Looked at in a browser, local server, signed in as the test administrator and, for half a minute, as the test cleaner (then as the test administrator again in the same step) | The real (empty) Cleaning page; the form "New area" filled with SAMPLE text and its question cancelled; the cleaner's page with "No rounds today". **With made-up rounds put into the pages by a script:** the four states, the schedule, the questions for "Remove" and "Could not clean" (both cancelled), both pages at 360 px. A script stopped every request that would change something; none was sent. The look wrote 2 sign-ins of test accounts to the security log and nothing else. Not seen: a real area, a real mark, Lithuanian, 1440 px |
| 2026-12-02 | Server tests at the end of the section: `tests/api/cleaning.test.ts` (10 new tests) with the older `roles.test.ts` (26) and `reports.test.ts` (24), local development server, live project, test accounts only; the project read before and after | **60 of 60 in one run, 250 s.** Nothing left behind: both cleaning tables empty; 18 profiles and 7 history lines with the same fingerprints; 6 reports, 2 notifications and 75 security events before and after. Not run on the server: the two hourly limits of this section |
| 2026-12-02 | Section 8, Payments, built without stopping (D85; FR-PAY-01 to 06) | Tracking only: the rent per room type in the settings file as SAMPLE amounts; "Create charges"; "Mark as paid" and "Mark as not paid"; the student's page. Unit tests: **1014 of 1014 in 44 files** (25 new; older tests updated on purpose: the settings file may hold a rent, the student has one more tab, no section is "Not built yet"); lint, types and build pass. A type error in the new page test was pushed with the work in progress and corrected in the next commit |
| 2026-12-02 | `npm run appwrite:check` (reads only), shown to the owner with the project ID `6afa1cbf000cec97cead`: 338 present, 2 missing lines (the table `rent_charges`; its 15 columns and 2 indexes). Told in the same question: the server test creates charges for all students with a room, also the 2 who are not test accounts, and removes them | **The owner: "Add table, run all tests".** The project read before; `npm run appwrite:setup` created the table, 15 columns and 2 indexes, and nothing else; check afterwards: 356 present, 0 missing. The table empty and without permissions; 18 profiles and 7 stays with the same fingerprints as before |
| 2026-12-02 | Looked at in a browser, local server, signed in as the test administrator | The real page: 12 months, four sums of €0.00, "7 students with a room have no charge for this month yet", the rents with the SAMPLE note. **While the tab was open the owner pressed "Create charges" for December in it: 7 charges were created for real** (5 for test students, 2 for other students, €140.00 each, by the test administrator's session; one log entry). They were left as they are; the owner is asked about them |
| 2026-12-02 | **A second fault of the assistant's browser look.** The script that stops every changing request during a look was installed in the tab the owner was using | It stopped six of the owner's own clicks in that tab (four "Mark as paid", two "Create charges" for November) with the words "Stopped by the browser check: nothing was sent". Nothing was written by them. The tab was reloaded, which removed the script, and the owner was told. The rest of the look was done in a background tab, with made-up charges: the three states, both questions (cancelled), 360 px. The student's page was not looked at, so as not to change the session the owner was using |
| 2026-12-02 | Server tests at the end of the section: `tests/api/payments.test.ts` (7 new tests), local development server, live project; the project read before and after | **7 of 7 in one run, 37 s.** The run created the 7 charges of November 2026 (5 for test students, 2 for other students), marked one, and removed exactly those 7 afterwards. Read back, the same as before: 7 charges (December, the owner's), 76 security events, profiles and stays unchanged. Not run on the server: the hourly limits |
| 2026-12-02 | The owner reported that the GitHub check "Dependency audit" failed: `npm audit` named `cross-spawn` 7.0.0 to 7.0.6, critical, GHSA-ghv9-86vm-4v8m | `npm ls cross-spawn`: brought in only by ESLint 9.39.4, a development tool; `npm audit --omit=dev` (what runs on the live site): 0 vulnerabilities. `npm audit fix` without `--force` changed one package, `cross-spawn` 7.0.6 to 7.1.2, three lines of `package-lock.json`. Afterwards `npm audit`: 0 vulnerabilities; lint 0 errors, types pass, **1014 of 1014 unit tests in 44 files**, build pass. Noted under SEC-15 in `docs/requirements.md` |
| 2026-12-02 | The owner asked for everything to go to the live site. Before the merge the owner was asked about the test rent charges, because real students would see them: first about December's 7 ("Remove the 7, then deploy"); the list then showed 14, since the owner had meanwhile also created November's 7 and marked 3 charges as paid, so nothing was deleted and the owner was asked again | **The owner: "Remove all 14, then deploy".** Listed first: 14 charges (7 of November, 7 of December 2026; 10 for test students, 4 for other students; 3 marked as paid), all created by the test administrator's session on that day with the SAMPLE amount; none that did not fit and no other charge in the table. Removed with the server key, these and nothing else. Read back: `rent_charges` 0 rows; 18 profiles and 7 stays with the same fingerprints; 80 security events (the entries of the owner's test clicks stay) |
| 2026-12-02 | Before pushing, at the owner's request: every branch checked for work that is not saved or not pushed, and git checked for secrets and data files | Not committed: only the audit fix and its notes. No stash. The branch `feature/dormitory-portal` is 2 commits ahead of its copy on GitHub, and both commits are inside `dfrmms-upgrade`, as is every other branch; nothing is only on this computer. No secret value of `.env.local` (6 checked, by name) is in any tracked file or in the history of any branch; no tracked file looks like a key; `.env.local`, `migration-data/` and `migration-backups/` are ignored by git and not tracked. Pushed `ea37b8b`; GitHub checks: "Lint, types, unit tests, build, audit" success, "Secret scan" success |
| 2026-12-02 | **The owner asked for everything to go to the live site** ("I want dfrmms.space to show exactly what I see on localhost today. Everything, nothing hidden"). The settings the code reads were compared by name: the new version reads the same nine as the live one, no new one; the live health page said ok, backend ok, both settings and all four secrets "set" | After the test rent charges were removed (row above) and the checks of `b6fa452` were green: `main` on GitHub moved forward from `b02a51a` to `b6fa452`, a fast-forward of 22 commits, nothing overwritten. Vercel built and published it; the live site answered with the new build about 50 seconds later (04:12 Vilnius time); GitHub shows the production deployment as "success". **Went live with this:** fast mode, sections 1 to 8 (reports queue Step C, Students, Rooms, Staff, Notices, Statistics, Cleaning with the cleaner's role, Payments), the correction of the first screen (D82), the safety net for a missing text, and the audit fix |
| 2026-12-02 | The live site `https://www.dfrmms.space` checked from outside, without signing in, with reads only; nothing was changed | Health: ok, backend ok, settings and secrets "set". The first page 200, with the sign-in box and no error in the browser's console. 17 pages of the five roles (also the new ones: Staff, Notices, Statistics, Cleaning, Payments, the cleaner's page, the student's Payments) send a visitor to the sign-in box (307). 13 addresses, the new ones among them, answer 401 without a sign-in. The security headers are there. **Not done: signing in with the test accounts.** The assistant does not type a password into the live site; the owner was asked to sign in there. Going back, if needed: the deployment of `b02a51a` in Vercel, or one commit on `main` that restores the old code |
| 2026-12-02 | The owner signed in on the live site in the browser pane (04:18 Vilnius time), with an administrator account of their own, not a test account. The assistant typed nothing; it then opened the administrator's eight pages in a tab of its own, with reads only | The sign-in is in the security event log as successful, role administrator. Reports queue, Students, Staff, Rooms and beds, Cleaning, Notices, Payments and Statistics each opened with its heading and its content, no error message on the page, no error in the browser's console, and every one of the 28 requests to the server answered 200; all were reads. Payments shows no charge and the rents with the note that they are SAMPLE amounts. **Still not checked on the live site:** a sign-in and the main page of a student, a technician, a warden and a cleaner |
| 2026-12-04 | The owner asked for one file to check the whole project. Written: `docs/status-report.md` (done; built but not finished; not built; thesis; risks; plan to 9 December). No code and no data was changed for it. `npm test` that day: **1014 of 1014 in 44 files** | Found while writing it: this file and `docs/requirements.md` still said that the eight sections of 2026-12-02 were not live; the cleaner had no Help texts; a real person's e-mail address stood in two public documents; the whole set of 664 server tests had never been run together on the final code. The report is not committed: the repository is public and one part lists weaknesses |
| 2026-12-04 | The owner: "Yes, start it" (asked: "Shall I start Friday's list: freeze the version, run all server tests, small repairs?") | **Freeze:** the tag `thesis-freeze-2026-12-04` marks `b6fa452`, the version on the live site; pushed to GitHub. **Repairs, on the branch only:** five Help questions for the cleaner in both languages (answers marked SAMPLE); the warden's first Help answer, which still said the work with reports "comes in a later step"; two new unit tests, one of which reads the list of roles so that a new role cannot be forgotten again. The tester's e-mail address was taken out of `docs/build-plan.md` and `docs/data-inventory.md`; it is still in the history of the repository. This file and `docs/requirements.md` now say what is live |
| 2026-12-04 | All server tests on the final code, with the owner's word ("Yes, start it"): `npm run test:api`, 664 tests in 31 files, through the local server against the live project, test accounts only. The code under test: the branch at `a045c0a` (the live version `b6fa452` plus the Help texts and documents of this day) | **Every one of the 664 tests passed, but not in one run.** Run 1, all files, 15:47 to 16:30 UTC: **607 passed, 11 failed, 44 skipped**; 27 files passed, 3 failed, and the process of one file crashed, so 2 of its 24 tests did not run. Run 2, the four disturbed files, 111 tests: **100 passed, 11 failed**. Run 3, `reports.test.ts`, 24 tests: **24 passed**. So 553 tests in 27 files passed in run 1, 87 in 3 files in run 2, 24 in 1 file in run 3. **Causes, none of them a fault found in the system:** (1) the database service answered "unavailable" (HTTP 503) for some minutes at the start: in `visits` the sign-in failed and its 44 tests were skipped, in `technician-parts` 9 tests failed; (2) two count tests of `report-list` found two reports too many, most likely the ones the failed file had not removed yet; (3) the worker process of the test runner crashed in `reports.test.ts` (Windows exit code 3221226505; cause not found); (4) in run 2 one request from the local server to the database was cut off (`ECONNRESET`) in the first test of `reports.test.ts`, and the ten tests that build on that report failed with it. **The project after the runs, read back:** 7 fault reports, 8 history lines, 7 stays, 0 charges, 0 rounds, 2 cleaning areas, 1 notice of the office, as before. No profile of an account that is not a test account was changed (newest change: 2026-11-20). **Left behind: 15 rows.** The crashed file could not tidy up: 12 lines of the security log by the test accounts (16:12 UTC) and 2 "new fault report" notifications in the inbox of the real administrator. One more notification to the real administrator ("new neighbour notice", marked API-TEST, 16:19 UTC) stayed although its file passed; a delete that fails is not reported by that test. The clean-up script after the tests does not cover log lines. The owner is asked whether to remove these 15 rows; nothing was removed by hand. Also seen: the test clean-up removed one notification of the test administrator from before the run (the copy of a "new fault report" message of 14:40 UTC that day); that is what it is built to do. One line "sign-in failed" of 15:48 UTC has no account on it; I cannot say whether a test or a person caused it, so it stays |
| 2026-12-04 | The owner, asked about the 15 rows the crashed test file had left in the live project (the question named the project): "Remove the 15" | Removed, by their saved ids and nothing else: **12 lines of the security log** written by the test accounts at 16:12 UTC, and **3 notifications** in the inbox of the real administrator that the tests had caused (2 "new fault report", 1 "new neighbour notice" marked API-TEST). Read back after: 3 notifications (the same three real ones as before the run, without the test administrator's copy), 103 lines in the security log. That is 5 more than the 98 before the run: 4 of an account that is not a test account (signing out and in, one wrong password) and the line "sign-in failed" of 15:48 UTC whose cause I do not know. The checks on GitHub are green for `ce4bf60` |
| 2026-12-05 | The owner: "make it production ready please and also create a landing page and user manual page too please" | The assistant said first that it cannot make the system production ready alone, and why (`docs/public-pages.md`, section 6). **Built, on the branch only:** the landing part of the first screen (FR-UX-36), the user manual at `/manual` (FR-UX-37), a draft of the privacy notice at `/privacy` (SEC-17, still "Partly"), and a read-only export script, `npm run backup:export` (NFR-08, "Partly"; **not run**, restore not built). 167 new texts in each language; the Lithuanian ones are an unchecked draft. `npm test`: **1040 of 1040 in 46 files** (24 new). Lint, type check and build pass. No server code changed and no server test was run. Seen in a browser on the local server at 360 px in both languages, nobody signed in; not seen: the button on the Help page and a printed page. Nothing was written to the live project. Decision D86 |
| 2026-12-05 | The owner: "remove the sample response … change free stuff to donations and also please make a user profile section for the logged in user … the sample in the common questions … remove the sample part" | **Help:** the SAMPLE mark is gone from the 25 answers and the note above them; five answers were corrected against the code; names of buttons come from the interface texts (`HELP_WORDS`). The office's contact details are not invented. **Other SAMPLE marks stay** (reaction hours, rents, privacy notice). **Donations:** the shown name of "Free stuff"; addresses and tables unchanged. **My profile** for technician, warden, cleaner and administrator at `/profile` (FR-UX-38); no database addition. Ten existing tests were changed on purpose and say so (four about the SAMPLE mark, six about the tabs of a role). `npm test`: **1048 of 1048 in 47 files**. Lint, type check and build pass. **Not seen in a browser**: these pages need a signed-in look. The checks on GitHub were green for `f82b733` (the public pages). Decision D87; `docs/profile.md` |
| 2026-12-05 | The owner: "make the admin be able to set the rent and also edit rent if necessary … more features … improve the statistics … export to csv … graphs". Database question (project ID shown): "Yes, live. Add them". Tests and looks: "Yes, test accounts only" | **Statistics:** four bar graphs (FR-STA-08), no library; "Export report" existed already. **Payments:** an administrator sets the rent of a room type on the page (FR-PAY-07), corrects the amount of a charge (FR-PAY-08), cancels and restores a charge (FR-PAY-09); every change asks first, needs a reason where it changes a charge, and is logged. **No real rent was set and no real charge was changed.** Database: 10 empty columns added (and the table for the next section); check afterwards 380 present, 0 missing. `npm test`: **1059 of 1059 in 47 files**; lint, type check and build pass. Seven older payment tests and one statistics test were changed on purpose and say so. Server test `tests/api/payments.test.ts`: **14 of 14** (first run 12 of 14: the file had the old names of the room types, which the owner renamed on 2026-12-04; the file now reads them from the table). The clean-up removed 2 notifications of test accounts that came from real neighbour notices (`docs/payments.md`, section 11). Seen in a browser as the test administrator on a separate local address, so that the owner's own sign-in in the pane stayed; every question closed with Cancel. Decision D88 |
| 2026-12-06 | The owner: "make it possible to submit a form to the admin which admin can view give a response too" (same message as the rent and the graphs; the database and test approvals of 2026-12-05 covered it) | **Requests to the office** (FR-REQ-01 to 06): a student sends a form (topic, subject, message), every administrator sees it, one answers once; the student sees the answer and is notified. Nothing is edited or deleted; the log has no text. Student tab "Requests"; for the administrator in "More". One line added to the privacy notice and two steps to the user manual. `npm test`: **1079 of 1079 in 49 files**; lint and type check pass. Three older tab tests changed on purpose. Server test: **8 of 8** (first run 7 of 8, a check corrected). Seen in a browser with empty lists only. The checks on GitHub were green for `7ea3002`. Decision D89; `docs/requests.md` |
| 2026-12-06 | The owner: "i can see in the administrator page … that you put sample amount i said dont put SAMPLE in anywhere because i have to show to my professor" | **The word SAMPLE is no longer shown on any page** (decision D90). Rent amounts nobody has set are tagged "Default amount"; the report form shows the time of the first reaction without a mark; the three unfilled sections of the privacy notice begin with "Not entered yet" or "Not decided yet"; names for a new install and for the demo data no longer say SAMPLE. Texts in English and Lithuanian (draft). No command wrote to the database and no existing row was changed. Six unit tests changed on purpose, none added or removed: `npm test` **1079 of 1079 in 49 files**; lint and type check clean. Seen in a browser as an administrator: payments, privacy notice and eleven other administrator pages. Not done: the report form was not opened as a student; the live site still shows the old texts until the branch is merged |
| 2026-12-06 | The owner, asked "Put the development branch on the live site now?": "Yes, go live" | **Before:** the live version was `b6fa452` (2 December). The branch read the same settings by name as the live version; `npm run appwrite:check` on the project of the local settings: 380 present, 0 missing; the checks on GitHub had passed for `a0ac971`. **Done:** `main` was moved forward to `a0ac971` without force (12 commits); the hosting platform built it. **After, from outside and without signing in, reads only:** health "ok" with backend "ok" and all settings "set"; the first page 200 with the landing part and the sign-in box, no error in the browser's console; `/privacy` and `/manual` 200 (both were 404 before); ten pages of the five roles redirect to the first page; five server routes answer 401; the security headers are present; the word SAMPLE is on none of the three public pages. **Not checked:** signing in and the pages behind it on the live site, because the assistant types no password there; the owner was asked to sign in and look. Nothing in the database was changed by this step |
| 2026-12-06 | The owner's order in four steps: "Finish the "Built but not finished" list from the status report in four steps. Stop after each step with a short report and wait for my OK. No new features." **Step 1, verify** | **All server tests in one run, for the first time:** `npm run test:api`, **679 of 679 in 32 files**, 2,565 s, started 04:26 UTC, test accounts only. The clean-up reported nothing left behind; the row count of each of the 28 tables was the same before and after. **Daily job:** the security event log of the live database holds 6 runs, one each night from 1 to 6 December, each "ok" and each with nothing to do. **Browsers:** 31 pages of the five roles opened in Chrome 158 and Edge 159 at 1280 px and at 360 px as test accounts, reads only: 119 of 124 openings complete, without an error, without sideways scrolling at 360 px and without the word SAMPLE; 4 were `/login`, which forwards to the first page as built; 1 was read while still loading and was complete in the three other openings. The five sign-ins and five sign-outs of the test accounts for this check stay in the security event log (10 lines). Firefox is not installed on the owner's computer and Safari does not exist for Windows. **Written:** `docs/limitations.md` (what was checked; twelve points that are not verified). **Not done by the assistant:** signing in on the live site as student, technician, warden and cleaner; the owner got the steps and does it personally. No code and no data was changed |
| 2026-12-06 | The owner's order in four steps, **Step 2, placeholder content**: "Do not ask me about the values still marked SAMPLE. Choose sensible, realistic values yourself for all of them". The owner had said "sure continue" before step 1 ended | **Help:** every role has five questions with real answers in English and in the Lithuanian draft (since D87, on the live site since 2026-12-06); the pages of the student, the technician, the warden and the cleaner were read in a browser, and the warden's first answer names the page "Fault reports". **Values (D91):** the first reaction stays 1, 8 and 48 hours, the default rents EUR 220.00, 140.00 and 110.00, the due day the 10th; in the settings file they are now marked NOT CONFIRMED in place of SAMPLE, and three names in the code lost the word. No value and no behaviour changed. Nine unit tests in six files changed on purpose; `npm test` **1079 of 1079 in 49 files**; type check and lint clean. **The student's Payments page** was opened as the test student in Chrome and Edge, wide and at 360 px: "To pay", together EUR 140.00, "Rent for December 2026", "Due 10 December", and the note that nothing is paid on this page. **Written:** section 2 of `docs/limitations.md`, "Values chosen by the developer, not confirmed by a dormitory" (eleven lines). **Not done yet:** the two dormitory addresses and the six rooms marked "To check" are rows of the live database; the chosen values are in the table, and they are written only with the owner's word. The server tests were not edited and not run again in this step |
| 2026-12-06 | The owner, asked "Write the 2 addresses and 6 room floors to the live project 6afa1cbf000cec97cead?": "Yes, write them" | **Written to the live database, 8 changes, through the application's own routes as the test administrator:** the address of Dormitory A is "Taikos pr. 12, Kaunas" and of Dormitory B "Taikos pr. 14, Kaunas" (made up; before: "VU KNF DORMITORY A" and "B"); the rooms 001, 204, 310 and 412 of Dormitory A have the floors 0, 2, 3 and 4, the rooms 117 and 306 B of Dormitory B the floors 1 and 3; none of the six carries "To check" any more. **Read back** from the server and from the database: all eight stored; type "Double Space", 2 places, 2 beds and the stays of each room unchanged. Of the 28 tables only the security event log grew, from 152 lines in the morning to 174: 8 lines for these changes and 14 for sign-ins and sign-outs of test accounts during today's checks. The first try failed before anything was written, because the local server had stopped; it was started again. `docs/limitations.md` and D91 say that the values are written |
| 2026-12-06 | The owner's order in four steps, **Step 3, security requirements that are partly met**: "For each of the five, tell me in simple words: what is missing, how long a fix takes, and what could break. Fix only what is small and safe, and only after my OK for each one" | **Read in the code** for SEC-02, SEC-09, SEC-13, SEC-17 and SEC-16 with FR-04, and written as section 3 of `docs/limitations.md`: what is built, what is missing, the estimate, what could break. Four are not small: the sign-in block (per e-mail address only), the content policy (inline scripts allowed), privacy (no retention, no erasure) and closing a staff account. One part is small: a limit for new accounts on the page "Users"; **nothing was fixed**, it waits for the owner's word. **New, for the owner's instructions:** `scripts/test-users-password.mjs` with `npm run appwrite:test-password` (shows the 14 test accounts, changes nothing) and `npm run appwrite:test-password:write` (new random password on all of them, sessions ended, `.env.local` updated, password never shown); 5 new unit tests. The assistant ran only the first command. `npm test`: **1084 of 1084 in 50 files**; type check and lint clean. The owner got the steps to change the shared passwords and to replace the server key; the owner does both personally |
| 2026-12-06 | The owner, asked "Add a limit of 30 new accounts an hour on the Users page?": "Yes, add it" (Step 3, the one small fix) | **Built (D92, SEC-13):** `lib/account-limit.ts`, the setting `accountsPerHour` (30) and the check in `POST /api/users`. One administrator can create 30 accounts in any 60 minutes on the page "Users"; the 31st is answered with 429, written to the log as "rate-limited", and no account is created. The count is read from the security event log: the "Account created" line of this page now starts with "Added on the page Users.", so students added on the page "Students" do not use up the limit. The count and the new account run under a lock row for each administrator. **No database change.** **Tests run:** `npx tsc --noEmit` and `npm run lint` clean; `npm test`: **1090 of 1090 in 51 files** (6 new); `npm run test:api -- tests/api/roles.test.ts`: **27 of 27** (1 new, "SEC-13"); `npm run test:api -- tests/api/auth.test.ts tests/api/accommodation.test.ts tests/api/events.test.ts`: **78 of 78 in 3 files** (the three other files that create accounts on this address). Both runs used test accounts only, on project `6afa1cbf000cec97cead`; the clean-up found nothing left behind, and each of the 28 tables had the same number of rows after the runs as before (security events 174, users 23). The other 28 server test files were **not** run again after this change. **Not done:** a limit of our own for the request of a password-reset e-mail, so SEC-13 stays "Partly". On the branch only: the live site is still `8d2cada`, without this limit, until the owner's word |
| 2026-12-06 | The owner's order in four steps, **Step 4, loose ends** ("Yes, start Step 4"): bring the progress file and the requirements file up to date; take the tester's e-mail address out of the two public documents; put the two missing document commits on `main`; mark the Lithuanian text as a draft wherever it is described and list the pages that are English only; write the rest into `docs/limitations.md` | **Progress file:** a status paragraph of 2026-12-06 at the top; two boxes about server tests ticked (all 32 files ran in one run on 2026-12-06); the notes on the privacy notice, the user guide, the rents and the student's page "Payments" corrected. **Requirements file:** a line on its state and one on language at the top; FR-02, FR-04 (it stays "To build"; a note now says that its part for students is built under FR-STU-08, FR-STU-09 and FR-STU-15 and counted there), FR-28 (the daily job runs every night on the live site; a daily message about overdue reports is not built), FR-UX-04, NFR-09, NFR-01 to NFR-04, SEC-02, SEC-09 and FR-UX-14 brought up to date; seven rows that name Lithuanian now say "unchecked draft". **A mistake in the numbering found and corrected:** two rows carried the number FR-BED-12; the older one (the script that creates the beds) is now FR-BED-15. **Tester's address:** no tracked file holds it (`git grep`, 0 files; it was taken out of both documents on 2026-12-04). **The two document commits** (`39b04a8`, `a045c0a`) are on `main` since the owner's "Yes, go live" of 2026-12-06 (checked with `git merge-base --is-ancestor`). **Language:** a search through the code of every page: nine pages are English only or almost so, and everything the server writes is English only; the list is section 4 of `docs/limitations.md`. **Limitations file:** new sections 4 (language) and 5 (password reset by e-mail not proven, no separate database for tests, the script for demo data never run with the write flag, the photo before and after a repair not built, backup not run and restore not built, the owner's acceptance not on record, what is on the branch only). **No code changed in this step.** `npm test`: **1090 of 1090 in 51 files**; type check and lint clean. The status report with its part on risks stays outside the repository |
| 2026-12-06 | The owner, asked "Put the branch on the live site, after one more full run of the server tests?": "Yes, test and go live". After the result, asked again with the numbers: "Yes, go live", and for the one log line a test left: "Yes, remove it" | **Full run of all server tests** at `e58f0fc`, `npm run test:api`, started 13:04 UTC, test accounts only, project `6afa1cbf000cec97cead`: **678 of 680 passed, 2 failed**, in about 48 minutes. (1) `neighbour.test.ts`, "administrators are notified, without the sender's identity": the test looks for the digits of the sender's room number, "204", in the whole answer; the random ID of the notification held these digits. (2) `technician-parts.test.ts`, FR-TEC-09: a request of the test process could not connect to the database service within 10 seconds. **The two files run again at once: 51 of 51.** So every one of the 680 tests passed, across two runs; no fault of the system was found. **Left behind:** one "access refused" line of the test student in the security event log (13:08 UTC); listed, then removed with the owner's word (175 lines became 174). After that each of the 28 tables had the same number of rows as before the run. **Two corrections before the go-live (`f9837af`):** FR-04 stays "To build" with a note (its part for students is counted under FR-STU-08, 09 and 15), and the six unit tests of the new limit carry "SEC-13" in their titles; `npm test` 1090 of 1090 in 51 files; the checks on GitHub passed. **Go-live:** `main` moved from `8d2cada` to `f9837af` at 15:26 UTC, a fast-forward of 7 commits; the hosting service reported the production deployment as finished at 15:27 UTC. **Checked from outside, before and after, with the same read-only requests to 22 addresses:** the health address says "ok"; the first screen, the manual and the privacy notice answer 200; `/help`, `/login` and the five roles' pages forward a visitor to the first screen; seven addresses of the server answer 401 to a visitor; the security headers are the same. No difference between before and after. The first screen was opened in a browser: the sign-in box is there, no error in the console. **Two new lines in the security event log:** the check before and the check after each asked for the address of the daily job without its secret; the server refused both and logged both (15:24 and 15:28 UTC, actor nobody). They are a true record and stay; the log has 176 lines. **Not done:** nobody signed in on the live site after the go-live; the AI assistant types no password there. Going back, if needed: the hosting service's "Instant Rollback" to the deployment of `8d2cada`, or a revert commit on `main` with the owner's word |
| 2026-12-07 | The owner, asked "Put the two documents-only commits on main too?": "Yes, put on main". Later, asked "Will you do the same check on www.dfrmms.space?": "Yes, I do it now", and after it: "All four fine" | **`main` moved from `f9837af` to `7939c49`** at 05:51 UTC, a fast-forward of 2 commits that change four documents and no code; the checks on GitHub passed and the hosting service reported the production deployment as finished. Checked from outside afterwards, read-only and without the address of the daily job: health "ok"; the first screen, the manual, the privacy notice and the forgot-password page answer 200; `/admin`, `/student` and `/help` forward a visitor to the first screen; `/api/users`, `/api/reports` and `/api/payments` answer 401. **Sign-in as the four test roles, by the owner.** First on the owner's computer (06:34 to 06:40 UTC): student, technician, warden and cleaner, each accepted; the owner: all fine. Then **on the live site** (06:46 to 06:50 UTC), in a browser tab at `www.dfrmms.space` that the assistant opened and in which it typed nothing: technician, cleaner, warden and student, each accepted; the owner: "All four fine". How it is known where each check was made: the server on the owner's computer keeps a record of its sign-in requests; the first four are in it, the second four are not. Which pages the owner opened after signing in was not written down. `docs/limitations.md`, sections 1.1 and 1.2, updated: point 1 of "not verified" now covers only the pages behind the sign-in on the live site |
| 2026-12-07 | The owner's order "Build what is still not built, in the groups below, in this order." (kept word for word in `docs/build-order-2026-12-07.md`). **Group A, fix what exists** | **Item 1, messages:** under the message field the page names the four kinds of readers, the same four the server's rule lets in; every message shows the role of its writer (`writer` in the view, read from the stored role; no account ID). To the student a warden's message now reads "Warden" (before: "Dormitory office"). **Item 2, buttons:** 97 page files with 229 buttons were read; the quiet style, used in 60 places, got a border; underlined actions and two small "Remove" buttons became buttons; "More" became a button; a fourth shared style `btn.open` was added; a new unit test file reads the source of every page (`tests/unit/buttons.test.ts`, 8 tests). **Item 3, visit code:** a note on the student's first page while a code will be needed, three numbered steps in the box on the report, the same in Help. **Tests:** `npm test` 1104 of 1104 in 52 files (14 new tests; 7 older tests were updated on purpose, each with a comment: they pinned the three shared styles, the underlined title of a row, the look of "More", and the six fields of a message). Type check and lint: clean. Server tests, test accounts only, project `6afa1cbf000cec97cead`: the three files of the messages, 61 of 62, then the one file again, 22 of 22, after its expectation of six fields was updated to seven. Row counts of the 28 tables before and after: equal, except notifications, 16 before and 12 after (the clean-up removes every notification of a test account, also 4 that were there before the run; told to the owner). In a browser on the owner's computer, test accounts, made-up reports: 31 page openings measured, no control under 44 px. Two of the requirement numbers chosen first (FR-UX-30, FR-UX-31) were already taken; they became FR-UX-39 and FR-UX-40 before the commit. **Not done:** the other 29 server test files were not run again; `npm run build` was not run on the owner's computer (the checks on GitHub run it after a push); nothing is on `main` or on the live site. Decisions: D93 |
| 2026-12-08 | The owner, asked "Start Group B (documents for the thesis)?": "Yes, start Group B". **Group B, documents for the thesis** | **Item 6, the table:** `scripts/requirements-tests.mjs` reads `docs/requirements.md` and the title of every test and writes `docs/requirements-tests.md`; `npm run trace` and `npm run trace:check`; 8 unit tests, one of which fails while the table is out of date. Result: 255 requirements, 1,806 tests; a test carries the number of 205 requirements; 17 built requirements have no test with their number; 262 tests carry no number. **Item 4, the guides:** `docs/user-guide/` with a list and one guide for each role: what the role can and cannot do, the steps of the manual word for word, a test checklist (19, 15, 13, 10 and 19 rows) and the known limits; 6 unit tests. **Item 5, the threat model:** `docs/threat-model.md`: what is protected, who could attack, 42 threats with the measure, its place in the code, the requirement, one test and the state (26 covered, 13 partly, 3 open), what is left open in 12 rows, the same by the OWASP list, and what was not analysed; 8 unit tests. A second reading of the code for 32 statements about security came first; what differed from the documents is in `docs/limitations.md`, section 3. **Tests:** `npm test` 1126 of 1126 in 55 files; the type check and lint clean; no server test was run, because only documents, one script and unit tests were added. **Not done:** no checklist was done in a browser; no gap of the threat model was fixed; nothing is on `main` or on the live site. Choices: D94 |
| 2026-12-08 | The owner, asked "Start Group C (small features for students)?": "Yes, start Group C". For the database additions (project ID `6afa1cbf000cec97cead` shown; one new table, new columns in three tables): "Yes, add them". **Group C, small features for students** | **Item 7, office times** (FR-NOT-07, FR-NOT-08): an administrator sets a week of times and a note for each dormitory on the Notices page; students see it on their first page and in Help; nothing is made up while no times are entered. **Item 8, "Ask again"** (FR-REP-27, FR-REP-28): after the promised time the student presses it once in 24 hours; the office and the warden are told and the report comes first in their lists until the office answers. **Item 9, moving out** (FR-STU-18, FR-STU-19): the student gives the day; an administrator refuses with a reason or confirms from that day on; the confirmation ends the stay, frees the bed and suspends the account. **Item 10, "I have paid"** (FR-PAY-10, FR-PAY-11): the charge waits for confirmation; only the administrator marks it paid or answers "money not received" with a reason. Decisions D95 to D98. **Unit tests:** 1,191 of 1,191 in 59 files; lint, type check and build pass. Five older unit tests and two older server tests were changed on purpose (each with a dated comment). **Server tests:** the four new files 40 of 40 (two needed a second run for faults of the tests themselves and of the local development server; the application was not changed between those runs). All server tests in one run (36 files, 720 tests, 47 minutes): **715 of 720**. Of the five failures, two were checks of the payments file that listed the fields of a student's charge (changed on purpose, see the row of FR-PAY-10); one, in the report list file, counts the reports of the first test technician and stays wrong as long as a report that no test made is assigned to that account (data, not code; left as it is); two, one in the students file and one in the visits file, did not happen again and their cause is not known. After two small corrections of the new code (`docs/ask-again.md`, `docs/move-out.md`) six files were run again: **174 of 175**, with only the report-list check failing, for the same reason. Five more files that read the list of reports were then run again (89 tests): **88 of 89**; one request of the export test failed because the connection to the database service was reset (the server's log names it), and that file passed 12 of 12 when run again. The other 25 files were not run again after the two corrections. The rows of all 29 tables were counted before and after each run: the same numbers, except lines in the security event log about test accounts: one refused second "Ask again" of a test student, which the clean-up of that test did not remove in the full run, and four sign-ins from the look in a browser. They are listed for the owner; nothing was removed without asking. **Browser:** the office-times box and its editor, the question of "I am moving out" and the question of "I have paid" appeared as described and were closed with "Cancel"; the new steps of the manual were read in English and in Lithuanian; no page scrolled sideways at 360 px and the console showed no error. **Not seen in the browser:** the button "Ask again" and its mark, the office's buttons for a move-out request, and a charge that waits (no such data existed, and none was made). **Not on the public address.** Left out: `docs/later.md`, section 14 |
| 2026-12-08 | The owner: "Start Group D". For the database additions (project ID `6afa1cbf000cec97cead` shown; five new tables): "Yes, add them". **Group D, the warden's work** | **Item 11, guests** (FR-WAR-09 to FR-WAR-12): the student registers a guest before the visit; for an overnight stay every other student of the room answers first, and one "no" refuses the visit; the warden approves or refuses with a reason, checks the guest in and out and sees who is in the building; only a visit approved for today can be checked in. **Item 12, keys** (FR-WAR-13, FR-WAR-14, FR-PAY-12): one key per bed; the warden hands it over, takes it back, and gives a replacement for a lost one; where a key is, is worked out from events that are only added; a replacement makes a fee of the default amount on the Payments pages, which only an administrator marks as paid or cancels with a reason. **Item 13, incidents** (FR-WAR-15, FR-WAR-16): the warden records what happened, with the room, the students concerned and the action taken; an incident is never changed; each student concerned reads it and replies at most three times, and does not learn who else is named. FR-WAR-17: all three only in the warden's own dormitory, checked on the server. Decisions D99 to D101. Five new tables; nothing that existed was changed. **Unit tests:** 1,254 of 1,254 in 62 files; lint, type check and build pass. Two older unit test files were changed on purpose, each with a dated comment (the lists of tabs; the text of the privacy notice). **Server tests:** the three new files 36 of 36 (the keys file needed a second run: one request was answered with "no permission" after a lost connection to the database service, and four later tests fell with it; the test now reads the fee before the board; the application was not changed). All server tests in one run (39 files, 756 tests, 48 minutes): **744 passed, 2 failed, 10 did not run**. One failure is the check of the report list file that counts the reports of the first test technician (data, not code); the other was a read of the database by the guests test itself that timed out; the ten tests of the cleaning file did not run because the process of that file stopped, cause not known. The guests file and the cleaning file run again together: **26 of 26**. The other 37 files were not run again. The rows of all 34 tables and the sign-in accounts were counted before and after: the same numbers, except ten lines in the security event log about test accounts (three left by the tests, seven sign-ins and sign-outs from the look in a browser). They are listed for the owner; nothing was removed without asking. **Browser** (without a window, test accounts, 1280 px and 360 px): the five new pages and the box of key fees appeared as described; the questions of "Register guest", "Hand over" and "Record incident" were closed with "Cancel"; no page scrolled sideways and the console showed no error. **Not seen in the browser:** a visit on the warden's board, the roommate's question, a key with a student, a key fee, a recorded incident and a reply (no such data existed, and none was made). **Not on the public address.** Left out: `docs/later.md`, section 15 |
| 2026-12-09 | The owner: "Start Group E". For the database additions (project ID `6afa1cbf000cec97cead` shown; columns in four tables, two indexes, two more allowed values): "Yes, add them". **Group E, nice to have** | **Item 14, duplicates** (FR-REP-29, FR-REP-30): an administrator merges a report into another unfinished report of the same dormitory before work has started; nothing is copied or deleted; the student is told, and told again when the kept report is repaired. **Item 15, trades** (FR-STF-06): "Assign to" offers the technicians whose trade fits the category; a technician without a trade repairs everything. **Item 17, staff accounts** (FR-STF-07, FR-STF-08): an administrator edits and closes the account of a technician, a warden or a cleaner, with a reason; never the own account, never the role or the e-mail address. **Item 19** (FR-STF-09, FR-STF-10): cleaners in the Staff list; all unfinished work of a technician or all areas of a cleaner to somebody else after one question. **Item 16, notices** (FR-NOT-09 to FR-NOT-11): a draft, an edit, and one notification to the students of the dormitory. **Item 18, statistics** (FR-STA-09, FR-STA-10): between two typed days, for one dormitory, and the reports behind nine numbers. **Item 20** (FR-TEC-13): one photo of the finished repair. **Item 21** (FR-UX-03): `/emergency` without signing in, with 112 and one duty number for each dormitory. **Item 22** (FR-UX-19, FR-UX-15): `/poster` and the monthly summary to print; no QR code. Decisions D102 to D110. **Unit tests:** 1,359 of 1,359 in 69 files; lint, type check and build pass. Older tests changed on purpose, each with a dated comment (among them two server tests that expected a technician to be refused when uploading a picture, and the test that allowed one requirement with a state of its own, FR-UX-11). **Server tests:** the four new files 27 of 27 on 8 December (duplicates in its second run). All 43 files in one run: on 8 December the Internet connection was lost and the run cannot be used (325 passed, 18 failed, 448 not run); on 9 December 605 passed, 2 failed, 184 not run (connection lost near the end); the six files concerned again: 203 of 203. So 790 of 791; the one failure is the count of the first test technician's reports (data, not code). **Rows:** counted before and after; what the two broken runs left (two made-up warden accounts and 63 log lines; a made-up dormitory with eight rows and 94 log lines) was listed and removed with the owner's word, nothing else. **Browser:** the new pages on the local server with test accounts, every question closed with "Cancel"; one fault found and corrected (the summary on a phone). **Also on 2026-12-09, at the owner's wish:** the two outline button styles are darker (`docs/buttons.md`). **Not done:** a notification of a notice and a duty number were never sent or saved; not on the live site; the threat model was not written again; the Lithuanian texts are a draft |
| 2026-12-09 | The owner: "can you make it so that the students are able to apply for a dorm room via a form … the admin … can accept or reject their request with a valid reason", then "build it now". For the database addition (project ID `6afa1cbf000cec97cead` shown; one new table, 13 columns, 3 indexes): "Yes, add it". **Applications for a room (item 34, first part)** | Public form `/apply` without an account; a code shown once, stored only as a hash; two limits; the administrator's page "Applications" with a decision made once and a reason required to reject. FR-APP-01 to FR-APP-06. Unit tests 1388 of 1388 in 71 files; server tests of the new file 11 of 11, twice; row counts of all tables the same before and after. Seen by hand in a browser on the local server. Four related server test files again: 56 of 56. Not run: the other 39 server test files. Commits `361c692` and `8992fc7`; the three checks on GitHub passed |
| 2026-12-09 | The owner: "Go live now". **Publication of everything built on 7, 8 and 9 December 2026** | `git push origin dfrmms-upgrade:main` (`7939c49` to `24f3b92`, ten commits, a plain step ahead). The hosting platform built it; the new page `/apply` answered after about 70 seconds. Checked from outside without signing in: six public pages 200, six pages behind the sign-in sent back to the first page, seven server addresses 401, the health address fine, an unknown page 404; in a browser the first page with the link "Apply for a room" and the form. Then all server tests on the local server: **801 of 802 in 44 files**, 54 minutes, nothing left behind, row counts the same. The documents were changed to say what is on the public address (D112) |
| 2026-12-09 | The owner: "Start Group F". **Group F of the order of 2026-12-07, items 23 to 27**, built on the working branch, not published | Item 23: `npm run tp:env`, `tp:dev` and the other `tp:` commands; the mark of a project at `/api/health/project`; the test runner and every server test stop when the server works on another project. Item 24: `scripts/backup-restore.mjs`, `scripts/test-project-empty.mjs`. Item 25: `lib/retention.ts`, the daily job, the page "Data retention", the box "Anonymise" on a student's page; switched off by default. Item 26: the code from an app after the password, optional for staff, with the account service's own multi-factor sign-in. Item 27: `npm run details:check`. Items 24 and 25 were written by two further AI sessions and checked by the first | `npm test`: 1525 of 1525 in 76 files (15 + 34 + 58 + 22 + 8 new tests in five new files). Linter, type check and a build into `.next-test`: clean. Read-only against the live project: `npm run appwrite:check` (503 present, 2 missing) and `npm run details:check` (12 of 15 open). **No server test was run and nothing was written to any project.** Three older unit tests were changed on purpose (the routes a warden may call; the example of a requirement without a test; the count of text keys was kept by naming the new keys differently) |
| 2026-12-09 | The owner, asked which retention periods the system should use: "Use your proposal" (D118) | The comment of the settings file, the words of the page "Data retention" (English and Lithuanian), the documents and decision D118 now say that the owner chose the periods and that no dormitory has confirmed them. **The rules stay switched off**; the privacy notice is unchanged | One unit test of the words of the page was changed on purpose. `npm test` after the change: 1525 of 1525 in 76 files; linter and type check clean. No server test was run |
| 2026-12-09 | The owner, asked "Shall I build the two missing security limits on the working branch now?": "Yes, build them" (D119) | `lib/auth-rules.ts` (`afterCounted`, `SIGN_IN_PER_ADDRESS`, `RESET_PER_EMAIL`, `RESET_PER_ADDRESS`, `resetRefusal`), `lib/server/throttle.ts` (counts in `auth_attempts` under keyed row IDs), `app/api/auth/login/route.ts`, `app/api/auth/recovery/route.ts`; `tests/unit/sign-in-limits.test.ts` (14 tests); `tests/api/sign-in-limits.test.ts` (3 tests; with the owner's "Yes, run them" they and `tests/api/auth.test.ts` passed 22 of 22 against a production build on port 3200, after a first run against the stale development server failed 15 of 22). Documents: requirements, limitations, threat model, data inventory, personal data, build plan, later, AI use log. `npm test` 1539 of 1539 in 77 files; type check and lint clean; build clean; `npm run trace` 297 requirements, 254 with a test. One older server test, `tests/api/auth.test.ts`, got one more clean-up line (the new count row of its made-up address); no check was changed. No database addition; nothing written to Appwrite; not published |
| 2026-12-10 | The owner: "NEXT"; the database list of Group G: "Yes, add them"; the third language: "Ukrainian"; after an interrupted test run: "Try again" | Group G built on `dfrmms-upgrade` (D120 to D127): events, rules, agreement and residence confirmation, fines and appeals, cleaning for students and supplies, onboarding, the printed statistics report, students from a file and the invitation e-mail, a map link and Ukrainian. Unit tests 1611 of 1611; server tests of the new files 36 passed, 2 left out (D45); not published |
| 2026-12-11 | The owner: "take out ukrainian and put russian istead of that" | `lib/messages/uk.ts` removed; `lib/messages/ru.ts` written (2,925 texts, an unchecked draft); the switch offers EN, LT, RU (D128) |
| 2026-12-11 | The owner, asked "Fix the old tables in docs/requirements.md that still say \"To build\" for built parts?": "Yes, fix them" | Sixteen rows of the oldest tables of `docs/requirements.md` checked against the code and corrected; five rows stay "To build". No code changed |
| 2026-12-11 | The owner: "Now marked as \"partly\" make it"; reminders: "Keep them out"; periods: "Photos 12, reports 36 months"; database: "Yes, add them" | Seven of the eight "Partly" rows worked on (`docs/partly-plan.md`, D129 to D133): FR-UX-12, FR-UX-08, FR-E, FR-P and FR-34 built; FR-A further; FR-32 still partly; reminders stay out. One table (`community_roles`) and eight columns added (634 present, 0 missing). Nine new requirements. Server tests with the test accounts: `partly` 12 of 12 (one more needs the invitation switch and was not run); `duplicates`, `retention` and `applications` 34 of 34 in one run; `dorm-events` passed; `technician-jobs` and `technician-parts` 36 of 36; `students` 69 of 70 and 68 of 70 in the two runs that got through their set-up (every failure a time-out of 60 seconds while the database answered slowly, a different test each time; each of the 70 tests passed in one of the two runs, never all in one run; two more tries stopped in their set-up). 19 test rows left by broken-off runs were removed on 11 December 2026 on the owner's word ("Yes, remove them"), each checked to be a test row first. On the working branch, not published |
| 2026-12-12 | The owner: "Is there is anything to build or not finished also i miss something important if everything is well then update it in live and github" | Checked before publishing, on `dfrmms-upgrade`: type check, lint, 1663 unit tests, the build, the database check (nothing missing), the public health page, the automatic checks of the repository. The server tests had no clean run because the connection of the computer lost calls to the database (found with a tracer and a read-only script; `docs/limitations.md`, section 5); each test passed in at least one run, except the known FR-13. Found and corrected: the account service's own limit on sign-in codes was answered as an error (D134); the server tests of the second step ran for the first time, 12 of 12. Not published: the owner is asked first, with what is still not built and not finished. Leftover test rows are listed for the owner |
| 2026-12-12 | The owner: "Yes, publish now" | **Published.** `main` moved forward to `7706b73` with a plain push (25 commits); the tag `thesis-version-2026-12-09` marks the version before it. The public address runs the new version since about 06:04 UTC. Checked from outside only, with read-only requests and four public pages in a browser; no row count changed. The documents that said "not published" were changed (D135). **Not done:** nobody signed in on the public address; the rows left by the test runs of 12 December are not removed; the thesis was not built again |
| 2026-12-12 | The owner, asked "Remove the test leftovers from the live database now?": "Yes, remove them" | **The rows that the test runs of 12 December left in the live project are removed:** 2 made-up accounts, their 2 profile rows, 3 rows of the sign-in limit and 98 log lines, 105 things. Each was proven to be a test's first, and the script would have stopped before the first delete if the list had differed. Kept: the line of the daily job of 02:45 UTC and the 14 standing test accounts. Read back: none of the 105 is there; the row counts of all 44 tables and of the accounts are the ones from before the runs, plus that one line. The public address answered as before. **Not done:** nothing else was changed |
| 2026-12-13 | The owner: "update the thesis to the new version"; asked "Retake the four screenshots so they show the current pages?": "Yes, retake them"; asked "Correct the two out-of-date notes in the repo?": "Yes, correct them"; asked "Push this commit to GitHub (working branch and main)?": "Yes, push both" | **The thesis** (kept outside the repository) describes the published version now: 84 pages, 55 in the main part. Its four screenshots were taken again on a local server of the published code with the test student and the test administrator; nothing was pressed that saves. This wrote 6 lines to the security event log of the live project (3 sign-ins and 3 sign-outs, 12 December 2026, 23:22 and 23:23 UTC), which stay. **Out-of-date notes corrected:** in places the notes still said that the two columns of the retention rules were missing, that their server tests were not run and that the page "Data retention" was never opened. Corrected from the records of 10, 11 and 12 December in `docs/requirements.md` (SEC-17, FR-RET-02, FR-RET-03), `docs/limitations.md` (section 1.2, rows 42 and 43; section 3, SEC-17; section 5, the row of Group F), `docs/retention.md` (sections 1, 7 and 8), `docs/data-inventory.md`, `docs/personal-data.md`, `docs/later.md` and the comment at the top of `tests/api/retention.test.ts`. Read only, on the live project: the check of the set-up script (634 present, 0 missing) and a count (none of 23 profiles carries the mark of anonymising). No code changed; type check clean, unit tests 1663 of 1663. Pushed to GitHub, the working branch and `main`, with a plain push on the owner's word ("Yes, push both"); the change is notes and one comment, so the code on the public address stays that of `7706b73`. What the check of the public address after the push showed is not in this file. **Not done:** `docs/group-g-plan.md` still says that the two columns wait for approval (a plan of 10 December, kept as it was written); whether the box "Anonymise" was seen in a browser is not known |
