# DFRMMS build plan

Plan for extending DFRMMS from fault reporting into a wider dormitory portal.
Written 2026-11-21 from the build brief and the owner's answers. **Status:
approved by the owner on 2026-11-21. A1 is done and approved. A2 is done and was approved on 2026-11-24 (branch pushed at `a9e7147`). A3 is in progress: the two tables exist and the security event log is written (writer, routes, hooks, pages, 16 API tests). The API tests pass (193 of 193 on 2026-11-24). The limiter is done (201 of 201 API tests on 2026-11-25). The secrets are set locally and the daily job and `docs/platform.md` are written (2026-11-25). A3 is done and was approved by the owner on 2026-11-25. A4 (navigation) is done and was approved on 2026-11-25. Phase A is complete. B1 (fault notifications) is done and was approved by the owner on 2026-11-25. B2 (confirmation and rating) is written and API-tested; the answer box was checked in a browser on 2026-11-25. B2 is done and was approved by the owner on 2026-11-26. B3 (visit verification) is written (schema applied 2026-11-28); its API tests pass (2026-11-28, in two runs); its pages were checked in a browser on 2026-11-28. B3 is done and was approved by the owner on 2026-11-28, with decisions D37 and D38. B4 (abuse limits and photo hardening) is written, the bucket permission is removed, `sharp` is declared and the API tests pass (2026-11-28, in two runs); an upload through the report form was checked in a browser. B4 is done and was approved by the owner on 2026-11-28. The session check was corrected on 2026-11-28 (D41); the full API run after it was the first to pass completely in one run (322 of 322). B5 (location of a fault) is written, its two columns exist and its API tests pass (2026-11-28, in two runs); its pages were checked in a browser on 2026-11-28. B5 is done and was approved by the owner on 2026-11-28. Two add-ons to the brief (25 ease-of-use items, FR-UX-01 to FR-UX-25) were received on 2026-11-28 and are listed in section 6; the owner answered on 2026-11-28 (D43 to D45): the assistant's proposed order stands, starting with U0. U0 (plain words) is done and was approved by the owner on 2026-11-28. A third add-on (the administrator's main page, FR-UX-26 to 35, module U8) was received the same day; U8 is written, API-tested and checked in a browser; it is done and was approved by the owner on 2026-11-29. Earlier note: then the daily job, paging of the report lists and `docs/platform.md`.**

A new session without the earlier conversation starts here: read this file,
then continue at the first unticked step. Rules that apply to every step are
in section 2.

**Read this first (2026-11-29):** the order of work is no longer the one in
section 6 of this plan. On 2026-11-28 the owner gave a new document, "DFRMMS
upgrade" (saved word for word in `docs/dfrmms-upgrade.md`), and on 2026-11-29
set the order: `docs/dfrmms-progress.md` is the checklist to continue from.
The work is on the branch `dfrmms-upgrade` (made from `feature/dormitory-portal`
at `d2666e7`). This plan stays the record of what was built before, of the
working rules (section 2) and of every decision (section 3, D1 to D62).
Where the new document disagrees with an earlier decision, the earlier
decision wins unless the owner said otherwise (D49).

## 1. Where things stand

Baseline on branch `feature/dormitory-portal` (created from `main` at
`375141b`), measured 2026-11-20:

| Check | Result |
|-------|--------|
| `npm run lint` | fails: 4 errors, all in `app/student/page-backup.tsx` (removed in A1) |
| `npx tsc --noEmit` | passes |
| `npm test` | 134 of 134 |
| `npm run build` | succeeds |
| `npm run test:api` | not run for the baseline; last run 2026-11-20 against the live site: 134 of 134 |
| `npm audit` | 39 advisories (27 moderate, 12 high); 20 without dev tools |

Built on `main`: fault reports with workflow, triage, targets and history;
in-app notifications; confidential neighbour notices; free-item sharing.

## 2. Working rules (short form of the brief)

- One module at a time, in the order below. Inside a module: pure rules and
  unit tests, schema, server operations, routes, API tests, pages, document.
- After each module: attacker's review of my own change, stop report, tick
  this plan, entry in `docs/ai-use-log.md`, then wait.
- Branch `feature/dormitory-portal`. Small commits. No push, merge or deploy
  without the owner's word; after a module is approved the branch is pushed
  as a backup. Never push or merge to `main` without the owner's word.
- Before any command that writes to Appwrite: show the project ID and ask.
  Schema only through `scripts/appwrite-setup.mjs`: show
  `npm run appwrite:check`, wait, then `npm run appwrite:setup`.
- Nothing is deleted or altered in Appwrite except test data the tests made.
- No secret is printed, logged or committed. `migration-data/` is not opened.
- Sample content (rules, templates, prices, limits, retention periods) is
  marked `SAMPLE`. No invented phone numbers, addresses or legal wording.
- Test titles start with the requirement ID.
- If something is unclear: ask, do not guess.

## 3. Decisions taken (owner, 2026-11-21)

| # | Decision |
|---|----------|
| D1 | Build the whole brief, Phase A to F, in order, with no date limit. |
| D2 | The application keeps the name DFRMMS and its current title. The thesis title is settled between the owner and the supervisor. |
| D3 | A separate Appwrite test project is wanted. Fallback if the plan allows only one project: tests use the live project with test accounts only, and the owner is told before each run. |
| D4 | Firebase files, packages and migration scripts are removed, but only after `npm run appwrite:verify`, the health check and one API test run succeed. `rename-account-emails.mjs` goes too. `sync-stored-names.mjs` stays. |
| D5 | Local tag `migration-scripts-final` marks `main` before the removal (at `375141b`). The older branch `appwrite-migration` is kept. |
| D6 | A status `assigned` is added between `open` and `in-progress`. |
| D7 | Community roles: `event-organiser` works (events published without review). `floor-representative` and `council-member` can be requested and approved but allow nothing extra yet. |
| D8 | Identity documents: numbers only, no scans. |
| D9 | Residence confirmation: a `SAMPLE` template with an editable line for the signer's name and position. |
| D10 | Rent per room type with an optional override per resident. Euro. Due day is a setting per dormitory, `SAMPLE` default 10. Deposit is a charge type. |
| D11 | Guest policy is a setting per dormitory. `SAMPLE` defaults: 2 guests at once, 08:00 to 22:00, overnight needs approval, at most 2 nights. |
| D12 | Map with a pin and one content-security-policy exception for the tile host, plus the link. |
| D13 | No mail provider. In-app notifications only, plus Appwrite's own e-mails. E-mail must be addable later. |
| D14 | English now. All new interface text in a messages module. |
| D15 | Retention defaults are proposed and marked `SAMPLE`. |
| D16 | Only made-up data for now; build as if real data could come later. |
| D17 | Test accounts may be added as needed through `npm run appwrite:test-users`. |
| D18 | CI runs lint, type-check, unit tests, build, audit and secret scan. API tests stay a local, manual step; date and counts are recorded. |
| D19 | The daily job runs once a day. |
| D20 | `vercel.json` asks for region `fra1`. The owner is reminded at the next deployment to check the region in the Vercel dashboard. |
| D21 | The account `thayyab200@gmail.com` (student, created by the owner on purpose) is left as it is and is never used in tests. It is to be listed in `docs/data-inventory.md`, when that file exists, as a tester account with a real address. |
| D22 | A2 is built and tested on the live project `6afa1cbf000cec97cead` (there is no test project). Conditions: tables and columns are only added; dry run first, with its full output shown; a backup file before any row changes; the owner's word before the real run; everything read back after it; tests clean up every row they create. |
| D23 | Migration: ID columns are added beside the old text columns, which stay filled and are never cleared. The backup goes into a git-ignored folder. The run is repeatable and is run again just before the merge, to pick up rows the live site created in between. |
| D24 | The migration covers all seven student profiles, including the owner's student account and the tester account. `scripts/appwrite-test-users.mjs` gives re-created test accounts a room and an allocation. |
| D25 | Room types are data an administrator manages. Seeded: single, double, triple, marked `SAMPLE`. |
| D26 | Migrated rooms get the `SAMPLE` type double and capacity 2, raised to fit when more residents share the room number (shown in the dry run), and are marked "needs review". |
| D27 | Rent is per room type and dormitory (built in D1); there is no rent on the room. The allocation gets an empty rent override column now. |
| D28 | One allocation per resident at a time. A future first day is allowed. Capacity is checked over overlapping periods, under a lock per room. |
| D29 | A resident without a current allocation still reads their own history, but sees no dormitory content and creates nothing. Their open free-item listings and reservations are handled in the simplest safe way, reported to the owner. |
| D30 | A report keeps its dormitory and room as text, as the record of where the fault was; the IDs go beside it. |
| D31 | An administrator creating a resident chooses a room, which creates the allocation. Two existing tests and the documents change with it. |
| D32 | Dormitory coordinates stay empty until E3; the address is marked `SAMPLE`. |
| D33 | (Settles O3, 2026-11-25.) The setup script may make one change to an existing column: add values to a list column. It never removes or renames a value and does not touch rows. The addition is shown by `appwrite:check` first and needs the owner's approval like any schema change. |
| D34 | (2026-11-25.) The limits on notices and free items stay "in any 24 hours"; counting and writing run under a lock row per person (settled during A3). |
| D35 | (Owner, 2026-11-28.) Every visit is proven. When a resolved report goes back to work (the resident answers "not fixed", or the technician takes it back), it becomes `assigned`, not `in-progress`, and the technician needs a new visit code or one of the other ways in. This changes B2 on purpose; B2's tests and document are updated with the server code of B3. |
| D36 | (Settles O5, 2026-11-28.) No row is migrated for the new status. Read on 2026-11-28: no stored report is `open` with a technician; one real report is `in-progress` and stays so. Should a report ever be `open` with a technician, an administrator can set it to `assigned` (rule `allowedNextStatuses`). |
| D37 | (Proposed by the assistant, approved by the owner with B3 on 2026-11-28.) Nobody sets `in-progress` directly, not even an administrator: the step from `assigned` is taken only by a visit code, entry in absence that the resident allowed, an emergency entry an administrator authorised with a reason, or a fault in a shared area. Giving work in progress to another technician returns it to `assigned`; removing the technician from unfinished work returns it to `open`. |
| D38 | (Proposed by the assistant, approved by the owner with B3 on 2026-11-28.) "May a technician enter in my absence?" is asked on the report form; left out, it means no, and reports from before B3 count as no. The emergency authorisation is a time on the report (`entryAuthorisedAt`) that is cleared when work starts or the technician changes. A visit code is stored as one row per report whose ID is the report's ID. Shared areas come with B5; until then every fault is in a room and needs proof. |
| D39 | (Owner, 2026-11-28.) Limits per resident in any 24 hours: 10 fault reports; an emergency report is still accepted until 20 reports in all; 20 photo uploads, counted separately for fault photos and free-item photos. |
| D41 | (Owner, 2026-11-28.) The session check is corrected before B5: a failure to reach the identity service is tried once more, logged by its kind, and answered "try again" (503) instead of "not signed in". Nobody is let in without a clear answer from the service. |
| D48 | (Assistant, under D43, 2026-11-28.) Choices in U8: the views of the list are Active, New, Without technician, Overdue, Waiting for confirmation, Emergencies, Closed and All; within a view the newest report is first; "Needs action today" lists emergencies, overdue, without technician and new, and leaves out reports waiting for a resident; a row stands out when it is an unfinished emergency, urgent or overdue; priority changes also ask for confirmation; the users page has cards on a phone; the role label is not shown on a phone. |
| D47 | (Assistant, under D43, 2026-11-28; the owner was asked both questions and gave no preference.) On the administrator's main page the card "New" counts the reports submitted in the last 24 hours, whatever happened to them since; "Without technician" counts every unfinished report nobody is assigned to. The administrator's main page (U8) is built right after U0, before the first screen (U1), because it is the owner's latest request. |
| D46 | (Assistant, under D43, 2026-11-28.) Choices in U0: only residents get the plain status words, staff keep the short ones; a reader of unknown role gets the resident's words; once a target time has passed the text says that it is late; Help answers are SAMPLE text in the texts file with no editing page yet; the contact text holds no number until U1; the Lithuanian draft is written now but shown only from U1. |
| D45 | (2026-11-28.) Invitation e-mail (FR-UX-16): no paid mail service will be used. Asked which real mailbox may receive test e-mails, the owner's answer was cut off after "since we are not going to pay for email". Read as: leave the e-mail test for now. To be asked again when B7 starts; until then nothing is sent. Appwrite's own e-mail costs nothing, and its text cannot be changed. |
| D49 | (Owner, 2026-11-29.) General rule for the document "DFRMMS upgrade" (`docs/dfrmms-upgrade.md`): where it disagrees with a decision the owner already made on this site, the earlier decision wins, unless the owner's answers of 2026-11-29 say otherwise. The rule stands at the top of that document. |
| D50 | (Owner, 2026-11-29.) New order of work: first U8; then Phases 1, 2, 3, 4, 5 and 7 of the upgrade document, Phase 1 with the warden role only (no cleaner); then the threat model, the privacy notice and the user guides for what exists. Phases 6, 8, 9 and 10 are parked: nothing is built for them now. From then on, every phase that adds personal data also updates the threat model and the privacy notice. The checklist is `docs/dfrmms-progress.md`. This replaces the order of section 6 (D1, D43, D47). |
| D51 | (Owner, 2026-11-29.) The bug of Phase 1 ("an administrator clicks a student and lands on the student's own page") is removed from the plan: it was a mistake in the prototype, not in the real site. |
| D52 | (Owner, 2026-11-29.) Starting a job: the 6-digit code at the door stays (D35). No plain "Start job" button. Before Phase 5 the assistant suggests one simple and safe way to handle a student who is not at home, and asks. |
| D53 | (Owner, 2026-11-29.) Closing a report: the student closes it as now. The administrator can also close it, but must give a reason. Who closed it is recorded, and the statistics count the two kinds separately. |
| D54 | (Owner, 2026-11-29.) Passwords: the administrator keeps typing a starting password. The student must change it at the first sign-in. The invitation e-mail (FR-UX-16) and the import from a file (FR-UX-13) are parked. This settles the question left open in D45. |
| D55 | (Owner, 2026-11-29.) Languages: English and Lithuanian, as in the earlier plan. Every new screen uses the message files in both languages from the start. (The Lithuanian text stays an unchecked draft, D44.) |
| D56 | (Owner, 2026-11-29.) How to work: branch `dfrmms-upgrade`, made from today's work and not from `main`; it is pushed as before, as a backup; no merge into `main` and no deployment without the owner's word; every write to the live database is asked first; the seed is not run; before Phase 2 the assistant reports what a second Appwrite project only for testing would take; money in whole cents; the owner adds screenshots to `docs/prototype/` before each phase, and without them the document and the existing style are followed. |
| D57 | (Assistant, under D43, 2026-11-29.) Choices for Phase 1: the one sign-in box (FR-UX-01, 02) and the language switch (FR-UX-04) are built in Phase 1, because four roles and two languages need them; the warden sees no reports until Phase 5; old screens are moved to the two message files when their phase touches them; a tab appears only when its page exists. Items of the earlier plan that match a phase of the new order are built inside that phase; the others are parked, not deleted (list in `docs/dfrmms-progress.md`). |
| D58 | (Owner, 2026-11-29.) Beds of the students who already live in a room: chosen by hand. Every student starts without a bed, and the administrator gives each one a bed on the Rooms page. Nothing is matched automatically. |
| D59 | (Assistant, under D43 and D49, 2026-11-29.) In Phase 2 the room types stay rows the administrator manages, with a number of places per room (A2). Beds are made from the number of places and lettered A, B, C and so on. The fixed types Single, Double, Triple and Custom of the upgrade document are not introduced. A resident who has a room and no bed still counts as filling one place of the room. |
| D60 | (Assistant, under D43, 2026-11-29.) This narrows D57. A phase moves to the two text files what it builds or rebuilds, not every part of a page it touches. In Phase 2 the Rooms tab is new and is in both languages; the tabs for who lives where, dormitories and room types are left as they were and stay English until Phase 3 works on them. Other choices of Phase 2: a bed row is never deleted, only retired; a bed of another room, a missing bed and a retired bed get the same answer; the reason for blocking a bed is stored on the bed and not copied into the event log; shared areas get no table of their own in the database. |
| D61 | (Owner, 2026-11-29: "Show with a reason".) A student's telephone number and emergency contact are stored encrypted. An administrator sees them only after pressing "Show" and giving a reason; the look is recorded, and the student can see that somebody looked and why. |
| D62 | (Owner, 2026-11-29.) After seeing the pages the owner said the administrator's pages were not what was wanted, and sent a prototype (`docs/prototype/admin`: one HTML file and one picture per page). The pages follow its layout, its order and its wording. Where the prototype disagrees with an earlier decision, the earlier decision wins (D49), as the prototype's own read-me also says. (Assistant, under D43:) so the pages stay black, white and grey where the prototype uses orange; the first tab keeps the name "Fault reports"; the room types are the ones the administrator manages, shown as the cards of the prototype with their usual number of beds; a room has 1 to 12 beds, not 1 to 6. Not built, because they belong to later or parked work: "Print room QR codes", the column "Last inspection", the upload of a spreadsheet of rooms. Pages the prototype does not show (neighbour notices, free stuff, users, security events, notifications, Help, the language switch) are kept. The prototype is kept on the owner's computer and is not committed: one demo row carries the owner's own name and the repository is public. |
| D63 | (Assistant, under D43 and D49, 2026-11-29. Told to the owner in the plan for Phase 3 and in the stop report; the owner can say no to any of them.) Choices for Phase 3. (1) "Send password reset" of the prototype becomes "Set a new starting password", typed by the administrator (D54); no e-mail is sent. (2) "Message student" waits for Phase 4. (3) The mark "must change the password" is a label on the sign-in account, set by the server for every account an administrator creates with a typed password (students and staff) and when a new starting password is set. Accounts that existed before are not marked. (4) Changing one's own password needs the current password and ends every session. (5) A student ID has 3 to 20 letters, digits and `. / -`, is stored in capital letters and is unique. (6) A student can be added without a room; the prototype marks dormitory, bed and move-in day as required. (7) Staff notes are added, never changed or removed; each shows who wrote it and when; administrators only. (8) A suspended student cannot sign in, is signed out at once and keeps room and bed. Staff cannot be suspended from these pages. (9) A student changes their telephone, emergency contact and visit preferences, and not name, e-mail address or student ID. (10) A student sees roommates by name only. (11) A move ends the present stay today and starts the new one tomorrow. (12) The state "moved out" is worked out: the student had a room and has none now or coming. (13) Hourly limits, in the settings file: 300 students added by all administrators together, 120 staff notes per administrator, 30 looks at contact details per administrator. (14) Short help lines under the fields instead of grey example text inside them. (15) Not built because the prototype has no button for it: correcting the name, the student ID or the university of an existing student. |
| D64 | (Owner, 2026-11-29: "New decision. First make the administrator's part of the site look like the prototype. After that, we develop each section, phase by phase.") Step 1: the administrator's header and tabs are those of the prototype: the logo, "DFRMMS" with "Dormitory Maintenance Management", a black "Administrator" badge, the name with "All dormitories", "Sign out"; the tabs Reports queue, Students, Staff, Rooms, Cleaning, Notices, Payments, Statistics, in this order. What the picture does not show stays: the language switch and Help in the header; Users, Neighbour notices, Free stuff and Security events in one "More" menu at the end of the row; Notifications as a bell in the header. A tab whose section is not built opens a page that says "Not built yet", what will be there and its phase, with no demo data and no buttons that do nothing. Step 2: Reports queue (until now "Fault reports"), Students and Rooms follow their pictures with real data and only functions that work today; the owner approved the assistant's plan for the reports page, including the panel beside the list. Step 3: the phases in the agreed order, each filling its section. Rules: only the administrator's part changes; students, wardens and technicians see what they saw; no database change for Steps 1 and 2; both languages. **This replaces, for the administrator only:** "a tab only when its phase is built" (D57), the name "Fault reports" for the tab (D62), "do not add tabs for parked phases", and the note in the prototype's read-me about keeping the separate way of opening a report. (Assistant, under D43:) on a phone the header has no room for Help, so Help is in the "More" menu there; the open tab is scrolled into sight in the administrator's row; one setting, `showPlannedSections`, hides the tabs of sections that are not built, so the owner can decide before the defence whether parked sections are shown; overdue and other marks stay black, not orange. |
| D65 | (Assistant, under D43 and D64, 2026-11-30. Told to the owner in the plan of 2026-11-29, which the owner approved, and in the report.) Choices for the reports queue. (1) The six counts are Overdue, Without technician, Emergencies, In progress, Waiting for confirmation and New; "Resolved this week" and "Average time to fix" of the prototype wait for Phase 5. (2) The panel beside the list starts at 1280 px; below that the report opens over the page. (3) The column "Urgency" shows the priority staff work with (Critical, High, Medium, Low) and under it the student's choice (Emergency, Priority, Routine); the words of the prototype ("Needs attention soon", "Can wait") come with Phase 4. (4) Status is one list that also holds the four kinds the cards count, so a card and the list cannot disagree. (5) The queue opens with the most urgent report first; "oldest first" and "newest first" are the other orders; "due soonest" needs a stored due time and waits for Phase 5. (6) Filtering and sorting are done on the server; this added `dormitory`, `category` and `sort` to the list of reports, with no change to the database. (7) The telephone number is not in the panel (D61); the reporter's name links to the student's page. (8) Each change keeps its own question; there is no single "Save and notify". (9) The waiting time of U8 (FR-UX-30) moved into the panel. (10) Overdue stands out in black. |
| D66 | (Owner, 2026-12-01.) The owner approved Phase 3 (students and profiles) and the reports queue (Step 2 of D64) with "Approve both". Three answers before Phase 4, each chosen from two options. (1) A report the student answers with "not fixed" goes back to `assigned`, as D35 says, and not to "in progress" as the upgrade document says: the technician comes again and needs a new visit code. (2) There are no pictures for the student's pages: "No, follow the document". The pages are built from the text of the document in the present style and shown to the owner early. (3) "Yes, add it first": an "Edit" function for a student is built before Phase 4. |
| D67 | (Assistant, under D43, 2026-12-01. Told to the owner in the report of that day.) Correcting a student (FR-STU-15). Only the name, the student ID and the university can be corrected; the e-mail address is the sign-in name and is not changed there. A student ID that was given can be corrected and not removed; a student from before Phase 3 may stay without one. The security event log records which fields were changed, by whom and when, and never the values, because a name is personal text (new event type `account-changed`; that column is free text, so the database does not change). The copy of a student's name stored on older reports is not rewritten; lists and pages show the current name from the sign-in account. No hourly limit, because nothing is created. In Phase 4: "Rejected" is added with the administrator's button; "Reviewed" and "Waiting for parts" are added in Phase 5 together with the warden's and the technician's buttons, so that each status can be tried from start to end when it arrives. |
| D68 | (Assistant, under D43, 2026-12-01. Told to the owner in the report of that day. The owner accepted the plan for Phase 4 with "OK, go ahead".) Step A of Phase 4, the report form (`docs/report-form.md`). (1) The urgency starts empty like the category: the student must choose. (2) The site keeps its word "shared area" for the document's "common area" (module B5). (3) "My bed area" can be chosen only by a student whose bed is set; the bed letter is read from the student's stay and stored on the report, in a new column. (4) In the counts "assigned" counts as waiting, as on the page before. (5) The times of the first reaction are shown with the words "SAMPLE value" until the owner decides them. (6) The examples on the urgency cards are the assistant's wording, not a rule of the dormitory. (7) A cleaning report goes to the administrator's queue, because the cleaner's role is parked. (8) "My reports" and the details of one report stay in English until Step B. |
| D69 | (Assistant, under D43, 2026-12-01. Told to the owner in the report of that day. The owner started the step with "OK, start Step B".) Step B of Phase 4, my reports (`docs/report-tracking.md`). (1) Messages are between the student who sent the report and administrators only; the technician and the warden join in Phase 5, as the plan says. (2) A closed report takes no more messages; a reopened one does again. (3) The limits: 1000 characters, 10 messages an hour for a student, 60 for an administrator; all three are in the settings file. (4) A student reads "Dormitory office" and never the name of the administrator who wrote; the history still shows names, as before. (5) No history line is written for a message: the table of messages is its own record, added to and never changed. (6) The report keeps when the last message came and from which side, so the queue can mark "Student wrote, no answer yet" and the student's list "Message from the dormitory office". It means "the other side wrote last", not "unread": the site does not record reading. (7) The visit time is one moment, not a range; typed on the dormitory's clock, stored in UTC; at most 60 days ahead (settings file). (8) A plan holds for the status and the technician it was made for; the server removes it when either changes. (9) Setting a time does not start the work (D35 stays). (10) The technician's page shows the planned time already; the technician sets it in Phase 5. (11) A closed report shows an earlier step as done only when the report carries its trace; otherwise "no record". (12) In the administrator's panel a message asks "Yes, send it" before it is sent, like every change there (FR-UX-31); the student sends with one button. (13) The history list, "Is it fixed?" and the visit-code box moved to the language files, so the history on the administrator's and the technician's pages follows the reader's language too. (14) An older test counted three buttons in the panel that ask first; it now counts five and names the two new ones. |
| D70 | (Assistant, under D43, 2026-12-01. Told to the owner in the report of that day. The owner started the step with "No, start Step C", choosing it over a run of the server tests.) Step C of Phase 4, "Me too" (`docs/me-too.md`). (1) The list shows the title, the category, the status and the day, as the plan says, and never the description, the photo, the room or the technician. (2) The form says under the list that students of the dormitory can see the title of a report about a shared area. (3) The number who joined is shown to students as well as to staff; it is a number and names nobody. (4) Nobody sees who joined in this step, also not staff; whether staff should is asked in Phase 5. (5) A join cannot be taken back: the table is only added to. (6) The limit is 20 joins an hour for one student (settings file). (7) No notification is sent when somebody joins; the number is there for whoever looks. (8) The number is counted from the rows each time and not stored. (9) Those who joined are told about every change of status, whatever caused it, and about nothing else. (10) If the read of who joined fails, the change of the report is still saved. (11) A student who joined cannot confirm the repair and cannot open the report; "My reports" shows a short list "Reports I joined". (12) The list on the form shows at most 20 reports of an area, the newest first. (13) A join gets no line in the report's history: the history shows names, and who joined is not shown to anybody. |
| D71 | (Assistant, under D43, 2026-12-01. Told to the owner in the report of that day and at the moment it was decided.) Step D of Phase 4, rejecting and closing (`docs/closing.md`). (1) **"Rejected" is stored as the status "closed" with the kind of ending "rejected", not as a sixth stored status.** The accepted plan says "the status Rejected"; what people see agrees with the plan (they read "Rejected"), how it is stored does not. Reason: about thirty places decide something from "closed" (messages, visit time, "Me too", counts, filters, steps); with a new status each would need a change, and a missed one would treat a rejected report as open. The owner can ask for a real status instead. (2) Every report records how it ended: student, system, admin or rejected (this is what D53 needs for the statistics). (3) A rejection is possible only while the report is "open" or "assigned"; after work has started the administrator closes it with a reason. (4) The reason for closing or rejecting has 5 to 300 characters, like the reason for a new urgency. (5) The reason is read on the report and in the history, never in a notification. (6) Opening a closed report again clears how it ended; the history keeps it. (7) Reports closed before this step are not rewritten; what they show (a confirmation, the automatic closing) is used, otherwise "not recorded". (8) The student cannot answer a rejection on the report; they send a new report. (9) An administrator closing without a reason is refused from now on: three older server tests were changed to send one. (10) The older unit test that listed "Message to student" and "Rejected" as not built lost those two entries; the rest of its list stays. (11) The warden's rejection, a filter for rejected reports and the statistics by kind of ending are later phases. |
| D72 | (Owner, 2026-12-01, before Phase 5, in answer to two questions with choices.) (1) **A student who is not at home and did not allow entry:** the technician records "nobody was there"; the student is told and can switch on "The technician may enter without me" for that one report, or wait for a new visit time. Only the student can switch it on. Every entry without the student is recorded and the student is told at once. The owner chose this over "only a new visit time" and over "the warden opens the door". The 6-digit code stays, and there is no plain "Start job" button (D52). (2) **The warden checks only:** the warden marks a report of their dormitory as a real fault or rejects it with a reason; the administrator assigns the technician. An administrator can assign a report the warden has not checked. The owner chose this, the default of the document, over "check and assign". |
| D73 | (Owner and assistant, 2026-12-01.) **Owner:** the plan for Phase 5 is accepted ("OK, start Step A", in answer to "Is the plan for Phase 5 OK, with my two suggestions?"), and with it the two suggested points: a technician will see only their own jobs, and "Call student" will be shown only when the student chose "by phone" for visits, with each look at the number logged. Both are built in Step B. **Assistant, under D43, for Step A, the warden (`docs/warden-reports.md`):** (1) The warden acts on new reports only (nobody assigned): "checked" or "not a fault". Once the office has assigned a technician, the report is no longer the warden's to reject. (2) "Checked" is shown as a status and stored as a mark on an open report (when, which warden), as "Rejected" is on a closed one (D71). (3) The warden's two decisions have an address of their own that lets in only wardens; the address that changes a report stays closed to the role. (4) The warden's dormitory is put on the caller by the server for every request. (5) Every count of the summary is limited to what the caller may see; before, some were taken over all reports. (6) A warden sees the student's name, the room and the description, and no account ID, telephone number or e-mail address. (7) To the student every message of staff reads "Dormitory office", also a warden's. A student's message is announced to the administrators and to the wardens of the report's dormitory. (8) The administrators get no notification when a warden checks a report; the queue shows it. The student does. (9) No rule about assigning reads the check: nothing waits for the warden (D72). (10) The warden's list has three views and no other filter. (11) "Send to cleaner" is not built. (12) Nine older unit tests and two older server test files said that a warden can do nothing with fault reports; they were rewritten to state the new rule, and none was deleted. |
| D74 | (Assistant, under D43, 2026-12-01. Told to the owner in the report of that day. The owner started the step with "Yes, start Step B" and, after the first part was half done, with "Yes, finish B1".) Step B of Phase 5, the technician, first part (`docs/technician-jobs.md`). (1) **Step B is built in two parts.** B1: the rule that a technician sees only their own jobs (accepted by the owner in D73), the page "My jobs", the visit time and the messages for the technician. B2: "Need parts" and "Parts arrived", the student's switch "The technician may enter without me" (D72), "Call student" (D73). B1 needs no addition to the database; B2 does. (2) A technician who is not the one assigned gets **"not found"** for a report, for reading and for every change, and no longer "refused": one rule decides it, and "refused" would say that the report exists. (3) A technician is not sent the student's account ID. (4) The student's best time for a visit is read from the student's profile each time and sent only to the technician of the job; it is not copied onto the report. (5) The technician of a report sets, moves and removes its visit time, with the limits of FR-REP-11. The administrator still can. (6) Messages: the technician of a report reads and writes; a student's message is also announced to that technician; the student is told "The technician wrote to you" and reads the technician's name on that message, also after the job went to another technician. The office is not told about a technician's message, and the technician is not told about the office's: both read it on the report. (7) The jobs that are not closed are listed most urgent first (FR-UX-14); "All my jobs" the newest first. (8) "Mark as done", "Take back", the visit time and a message first ask. Saving the note "What was done" does not ask: it has its own button and can be saved again. (9) **A note is not required before "Mark as done".** No earlier rule required one and the document does not ask for it. The owner can ask for it. (10) The tab is called "My jobs" (before: "Work queue"); the tab "All reports" and the filter by status are removed. (11) The technician's page does not show how many students joined a report. (12) The photo before and after the repair (FR-16, part of FR-UX-14) is not built in this step. |
| D75 | (Assistant, under D43, 2026-12-01. Told to the owner in the report of that day. The owner started the step with "Yes, start B2".) Step B of Phase 5, second part (`docs/technician-parts.md`). (1) **"Waiting for parts" is a shown status, not a sixth stored one.** "Need parts" puts the report back to `assigned` (it waits for the technician's visit) with a mark beside it: when, and what is missing. As for "Rejected" (D71) and "Checked" (D73), about thirty rules that decide from the five statuses stay as they are. (2) **Why `assigned` and not `in-progress`:** the technician leaves and comes back, and on this site every visit to a room is proven at the door (D35, D52). As a report that waits for the visit, the second visit needs a new code, "nobody was there" can be recorded, the student's switch applies, and an entry without the student is logged. The upgrade document lists the status between "In progress" and "Resolved"; this differs from it on purpose, and the owner can overrule it. (3) The next visit time is required with "Need parts", as the document says; the technician can move it afterwards. (4) Only the technician of the job presses "Need parts" and "Parts arrived". The administrators are not told; their queue shows the status and what is missing. (5) The wait ends by itself when the report stops waiting for the visit (work starts, the report is closed or unassigned); a new technician keeps it. (6) "Waiting for parts" does not stop the target time: the document says a report is overdue until it is resolved. (7) **The student's switch is wider than the plan.** The plan (point 9) said: after "nobody was there". As built, the student can allow entry, and take it back, whenever a technician is assigned and work has not started, so also before the first visit. It is the same value as the answer on the report form; no new column. The owner can ask for the narrower rule. (8) Nobody but the student who sent the report can change it (D72): not the technician, the warden or an administrator. The administrator's emergency authorisation stays as it was. (9) **"Call student":** a report carries only yes or no; the number comes from its own address, after the look was written to the security event log in a transaction. A student who did not choose "by phone" and a student without a number get one and the same answer. Only while the repair is not finished. A new kind of log entry, `phone-viewed`, which the student reads under "Access to your data" as "The technician of your report". (10) Limits, all in the settings file: "Need parts" 3 times for one report in 24 hours; the switch 6 times for one report in 24 hours; 10 looks at numbers for one technician in an hour. (11) The student's profile now says, under the choice, what "By phone" means. (12) The notification after an entry in absence says "You allowed this on the report" (before: "when you reported the fault"), because the permission can now be given later. (13) Four older unit tests (three files) quote code or words that changed and were updated; none was deleted. |
| D76 | (Owner, 2026-12-01; the text is kept word for word in `docs/fast-mode.md`.) **Fast mode.** It replaces "stop after every step"; the safety rules stay. The administrator's sections are finished in this order: Reports queue (Step C), Students, Rooms, Staff, Notices, Statistics, Cleaning, Payments; "More" keeps today's pages. Each section is built in its simplest version that really works, after the prototype's picture; extras go into `docs/later.md` and are not asked about. One plan of at most ten lines, then the whole section without stopping. Obvious choices are made, written here and told at the end. One list of database additions per section, approved once. Server tests may be run at the end of each section without asking. At the end of a section: commit, push, a short report. This un-parks Staff, Notices, Statistics, Cleaning and Payments (D49 to D57 had parked them). **How the assistant reads it (told to the owner):** "commit, push" means the branch `dfrmms-upgrade`; the live site still moves only with the owner's word. "The decisions file" is this file. `docs/personal-data.md` did not exist: the list of personal data stays in `docs/data-inventory.md`, and `docs/personal-data.md` is a page that points to it, so that there is one list and not two. |
| D77 | (Owner and assistant, 2026-12-01 and 2026-12-02.) Step C of Phase 5, the reports queue (`docs/reports-queue.md`, section 11). **Owner:** "Average time to fix" uses the last 30 days; every export is recorded in Security events; the exported file is safe to open in Excel. **Assistant, under D76:** (1) A report that cannot be read from the database is answered "try again" (503), no longer "not found"; only "no such report" is "not found" (the finding of the try of Step B). (2) The two new numbers are added to the six cards and replace none of them, as the accepted plan of Phase 5 says (the prototype shows six cards in all). They are figures, not filters. (3) "Resolved this week": resolved or closed, with the time of the repair in this week; the week begins on Monday at 00:00 on the dormitory's clock. A report sent back as "not fixed" is no repair. (4) "Average time to fix": from "sent" to "marked as resolved"; a report without that time is left out and not guessed, so the three old resolved reports are not in it. (5) "Unfinished jobs" of a technician: assigned and waiting for the visit, or in progress. (6) The same place: the same room of the same dormitory (a fault at a bed counts for its room), or the same shared area of it. The history shows the newest five earlier reports as short lines, with no name of a person, to administrators only. (7) The export has the columns of the list and nothing about the student who sent a report; it holds the technician's name, as the list does. It is a POST, so that it passes the same-origin check; the entry in the security event log is written in a transaction before the file is sent; the search text is never in the entry. Limit: 20 exports an hour for one administrator; at most 2000 reports in one file. (8) **Safe for Excel:** a value that begins with = + - @ gets an apostrophe in front; tabs and line breaks become spaces; every value is quoted; the file starts with the UTF-8 mark; lines end with CR LF. (9) **The separator is ";"**, one setting (`exportSeparator`): Excel with Lithuanian regional settings expects it. Excel with English regional settings shows such a file in one column; the owner can ask for ",". (10) No database addition was needed. |
| D78 | (Assistant, under D76, 2026-12-02.) Fast mode, section 2, "Students - finish what is open" (`docs/students-and-profiles.md`, section 13). What was open: the button "Message student" of the prototype; a student was not told about a correction; the saving buttons had never been pressed in a browser. (1) **"Message student" is one-way**: the office writes, the student reads it under Notifications and cannot answer there. A thread with answers would be a second message system beside the messages on a report; it is left for later. (2) The text is kept as an internal note on the student's page, in the same transaction as the notification, so that the office has a record that cannot be changed. No new table. (3) 5 to 280 characters: a notification holds 300. (4) It counts towards the existing hourly limit for notes. (5) The notification says "the dormitory office", never which administrator (as everywhere for a student). (6) After a correction the student is told which details changed, not the values. (7) The saving buttons were pressed in a browser with the requests answered inside the page, because pressing them for real would have written made-up data about test students into the live project. (8) Not done on purpose: the import from a file and the invitation e-mail stay parked; the preferred language is still not used at sign-in; an hourly limit for creating accounts on "Users" is not added, because "More" keeps today's pages. |
| D79 | (Assistant, under D76, 2026-12-02.) Fast mode, section 3, "Rooms - check it against the prototype and fix what is missing" (`docs/rooms-and-beds.md`, section 11). The page was rebuilt after the picture on 2026-11-29 and has every part of it; the two things it leaves out (QR codes, "Last inspection") were decided then and stay out. What was missing was found in the page's own list of limits: (1) the three older parts of the page were English only; all their words went into the two language files. (2) Cancelling a coming stay used the browser's own question; it now asks on the page, as every other change does. (3) A room with residents could be closed without a word; the form now warns before saving. The rule is not changed: stopping it would also stop closing a room that must be emptied, and moving the residents is the administrator's decision. (4) No server code was changed, so no server tests were run for this section. (5) Not done: the present room of a resident in one list of choices is a text the server writes in English; changing it means changing what the server sends, which was not needed for the section. |
| D80 | (Owner and assistant, 2026-12-02.) Fast mode, section 4, Staff (`docs/staff.md`). **Owner:** "list by role, dormitory, open jobs, 'on leave'. A person on leave gets no new work"; the one database addition approved with "Yes, add it". **Assistant, under D76:** (1) The list holds technicians and wardens. The cleaner joins it when the Cleaning section is built. (2) "Open tasks" of a warden are the new reports of their dormitory that are not checked; of a technician, the reports assigned to them that are not repaired. (3) "On leave" is one value, since when, with no reason (it could be health data) and no end date. (4) "No new work" is enforced where work is given: assigning a report to a technician on leave is refused by the server. A warden is not assigned work, so for a warden the mark is only shown. (5) Work a person already has is not moved by itself; the prototype's button "Reassign current jobs" is replaced by a sentence and a link to the reports queue, where each report is given to somebody else with its own question. (6) Leave does not close the account. (7) "+ Add staff member" opens the existing page "Users"; no second form for accounts. (8) Left out of the prototype's table: "Fixed this month", "Rating", and in the panel the telephone, the working hours and "Avg. days to fix" (numbers per technician belong to Statistics; the telephone and hours of staff are not stored). (9) Staff is no longer a planned section: the tab opens the real page, and four sections are left as "Not built yet". |
| D44 | (Owner gave no preference, 2026-11-28.) Lithuanian text written by the assistant is an unchecked draft. It is labelled so in the documents until a native speaker has read it; the thesis must not say it was reviewed. |
| D43 | (Owner, 2026-11-28: "Follow your suggestions".) For the small choices in the two add-ons the assistant follows its own suggestions, writes each one down here and tells the owner in the report; the owner can change any of them later. This does not touch the approval gates: schema changes, API test runs on the live project, browser checks that create data, pushes and merges still need the owner's word each time. The suggestions accepted so far: the order U0, U1, U2, U3, U6, U7, then B6 to B10, then Phase C; Lithuanian now for the new public pages and the rest with F3; the public emergency page lists every dormitory by name with office or duty-desk numbers only, never a private mobile; the "New here?" page may show dormitory addresses; the eight fault pictures sit on top of the existing categories and the icons are drawn by the assistant as black line drawings; tips are the same for all dormitories; the technician sets the visit time and the resident is told, with no accept or refuse step; linked duplicate reports follow the main report; technician photos are optional and the resident may see them; the poster has no QR code; making any account an administrator asks for the acting administrator's password again; the CSV file holds name, e-mail, dormitory and room, and each student is then invited; the welcome cards get one optional column on the profile. |
| D42 | (Proposed by the assistant, 2026-11-28; told to the owner before the code was written.) B5 uses only the area list of the notices: no field for floor or wing (the description says where exactly). A shared-area report is seen by its reporter and staff like any report; residents do not see each other's, so duplicates are possible. The reporter's room number stays on the report. A missing or unknown location counts as a room. |
| D40 | (Owner, 2026-11-28; settles O13.) The create permission for the `student` label on the bucket `dormitory-fault-photos` is removed. The setup script may make this one change to an existing bucket: take away bucket-level permissions the definition does not list, keep every other setting, touch no file, and show it in `appwrite:check` first. |

## 4. Decisions still open

These need an answer before the step that depends on them. None blocks A1.

| # | Question | Needed before |
|---|----------|---------------|
| O2 | Can the Appwrite plan hold a second project? (Owner tries; see "Test project" in the report of 2026-11-21.) | A1 API test run, if possible |
| O3 | **Altering existing columns.** Three steps need a new value in an existing enum column: `applicant` in `users.role` (C5), `assigned` in `fault_reports.status` (B3), and new entries in `status_log.type`. The rule "the setup script only adds; never alter columns" forbids this as written. Proposal: allow the setup script one narrow extra action, "add elements to an enum column, never remove", shown in `appwrite:check` before it runs. | B1 (first new history type) |
| O5 | Settled on 2026-11-28, see D36: no migration is needed. | - |
| O7 | A nonce-based content security policy makes every page render on the server per request (no static pages). Accept that cost if it works, or keep the current policy? Decided after a trial in B8. | B8 |
| O8 | Which secrets the owner will create and where (see section 7). They must be set in `.env.local`, the test env file and Vercel by the owner; I never see the values. | A3 |
| O9 | Optional extras (announcements, planned maintenance, room condition check): build any of them? Suggested place: after Phase B for the first two, after C6 for the third. | end of Phase B |
| O10 | Abilities of floor representative and council member. | whenever decided |
| O12 | NFR-08 (export and restore with a documented script) has no module in the brief. Proposal: a read-only `backup:export` script and a `backup:restore` script that only writes into an empty project, built in F5 and tried on the test project. | F5 |
| O13 | Settled on 2026-11-28, see D40: the permission is removed. | - |
| O11 | Real wording: dormitory rules, agreement template, residence confirmation, helpline numbers, guest policy, rent, retention periods. | before real use |

## 5. Risks I want on record

- **Size.** This is a large system for one person to explain at a defence.
  Every module document ends with "How it works in ten lines" and "Questions
  a reviewer may ask" for that reason; the owner should read each module's
  code before approving it.
- **Title.** Phases C to E are dormitory administration, not maintenance.
  The thesis title is the owner's to settle (D2).
- **Sensitive data.** Identity documents, emergency contacts and guests are
  built for made-up data (D16). Real use would need a legal basis, a privacy
  notice with real wording and the dormitory's agreement.
- **One live project.** Until a test project exists, tests write to the live
  project.
- **Unverified platform behaviour**, each checked by a small experiment
  before it is relied on: atomic `incrementRowColumn` (A3), multi-factor
  sign-in with a cookie session (F2), Vercel cron protection (A3), a nonce
  policy with this Next.js version (B8).

## 6. Phases, modules and steps

Ideas from the owner are marked "idea 1" to "idea 12".

### Phase A. Groundwork

**A1. Clean-up and guard rails** (SEC-15)

- [x] Confirm Appwrite works: `npm run appwrite:verify`, health check, API tests. Done 2026-11-21; see the progress log for both test runs.
- [x] Remove Firebase: `lib/firebase.ts`, `app/student/page-backup.tsx`, `firestore.rules`, `storage.rules`, `firebase.json`, `.firebaserc`, `firestore.indexes.json`, `tests/rules`, `scripts/dev-emulator.mjs`, `scripts/seed-emulator.mjs`, `scripts/firestore-export.cjs`, `scripts/migrate-to-appwrite.mjs`, `scripts/migrate-check.mjs`, `scripts/rename-account-emails.mjs`, their npm scripts, and the packages `firebase`, `firebase-admin`, `firebase-tools`, `@firebase/rules-unit-testing`.
- [x] Re-run lint, type-check, unit tests, build, audit. Lint: 0 errors, 5 warnings. Audit: 39 advisories before, 14 after the removal, 0 after `npm audit fix` (locked versions only).
- [x] Add `FREE_RESERVATION_HOURS` and `TEST_USER_PASSWORD` to `.env.example`.
- [x] Rewrite `README.md` as a developer guide; remove the table of sign-in addresses.
- [x] GitHub Actions: lint, type-check, unit tests, build, `npm audit`, secret scan, on every push. First run 2026-11-21 on commit `bf830e4`: both jobs succeeded.
- [x] `vercel.json` with `fra1` (D20).
- [ ] Test project: the `tp:*` commands exist; creating the project and `.env.test.local` is the owner's step (D3, O2).
- [x] Module report, plan ticked, AI-use log.

**A2. Reference data: dormitories, rooms, allocations** (FR-24)

- [x] Pure rules `lib/accommodation.ts` (35 unit tests) and the migration planner `lib/accommodation-migration.ts` (19 unit tests). Done 2026-11-24.
- [x] Tables `dormitories`, `room_types`, `rooms`, `allocations`, `allocation_locks`; `dormitoryId` on reports, notices and listings, `roomId` on reports. Created 2026-11-24 with the owner's approval.
- [x] Server operations and admin routes; allocation under the lock-row pattern. Written 2026-11-24 (`lib/server/accommodation.ts`, `app/api/accommodation/**`).
- [x] Migration scripts `reference:dry` and `reference:run` (D23), with a backup file; test accounts get rooms (D24). Run on 2026-11-24. Four test residents without a room were added for the allocation tests.
- [x] Switch users, reports, notices and listings to IDs; names resolved at read time. Done 2026-11-24.
- [x] API tests: capacity under simultaneous allocation; dormitory isolation proven on the IDs; a resident without an allocation (D29). 43 tests; run on 2026-11-24 with the owner's word, results in the progress log.
- [x] Report to the owner: every place that still reads the old text columns; none may be a permission decision. In `docs/accommodation.md`, section 8.
- [x] Admin pages; `docs/accommodation.md`; `docs/data-inventory.md` started. Page checked in the browser at 360 px on 2026-11-24.
- [ ] Run the migration dry run again just before the merge (D23).

**A3. Shared server utilities** (FR-29, SEC-11, SEC-13, FR-17, NFR-07)

- [x] Pure rules and unit tests for all of A3 (35 tests in `tests/unit/platform.test.ts`): `lib/security-events.ts`, `lib/rate-limit.ts`, `lib/paging.ts`, `lib/messages/en.ts`, `lib/server/crypto.ts`. Done 2026-11-24.
- [x] Tables `security_events` and `rate_limit_places`: created 2026-11-24 with the owner's approval.
- [x] Security event log: table `security_events`, one writer, admin viewer, no update or delete route; hashed network address. **Written 2026-11-24** (`lib/server/events.ts`, `/api/security-events`, `/api/security-events/mine`, `/admin/events`, "Access to your data" on the notifications page; hooks in sign-in, sign-out, role and origin refusals, account creation, sender lookup, allocations). API tests run and pages checked in a browser on 2026-11-24 (see the progress log). Not yet done: `SECURITY_HASH_KEY` is not set, so entries carry no address hash; which request header carries the client address on Vercel has not been checked against Vercel's documentation; limit refusals and reference-data changes are recorded since 2026-11-25 (API-tested). A request waits at most three seconds for its own log entry.
- [x] Rate limiter. **Decided by the owner on 2026-11-25: the limits stay "in any 24 hours".** So the count is still read from the table, but counting and writing now run under a lock row per person and kind of limit (`lib/server/limiter.ts`, `oneAtATime`), the same pattern as room allocation. Used for notices and free items; written and tested through the API on 2026-11-25 (8 tests in `tests/api/limits.test.ts`). The fixed-window places (`placeNames`) stay in `lib/rate-limit.ts` for limits without rows of their own (per network address, B7); nothing uses them yet. The `incrementRowColumn` experiment was not done and is no longer needed.
- [x] `lib/server/crypto.ts`: AES-256-GCM, fresh IV, versioned format, key rotation; unit tests. Written 2026-11-24; nothing uses it until C2.
- [x] Daily job route protected by the cron secret, per the current Vercel documentation; every job idempotent. **Written 2026-11-25** after reading Vercel's cron documentation that day (GET to the production deployment; `Authorization: Bearer <CRON_SECRET>` sent automatically; a run can be missed, doubled or overlap; Hobby plan: once a day, any time within the hour, UTC). `lib/server/jobs.ts`, `/api/jobs/daily`, `crons` in `vercel.json`. Two tasks so far: remove limit locks and allocation locks left behind. API-tested on 2026-11-25 (8 tests in `tests/api/jobs.test.ts`). Not yet seen: the scheduler itself, which calls the route only after a deployment.
- [x] Paging helper (25 rows, cursor, server-side filters); retrofit report lists. **Written 2026-11-25:** `/api/reports` takes `status`, `priority`, `overdue`, `assigned`, `q`, `cursor`, `limit` and returns one page with the counts for the headings (`lib/report-list.ts`, `lib/server/reports.ts`, `lib/useReportList.ts`); the three report pages use it and have a "Show older reports" button. API tests run and pages checked in a browser on 2026-11-25 (see the progress log); the text search ignores case, shown by a test. A count that fails on the connection is tried once more, and the page of reports is returned without counts if they still cannot be read. Known limits: the "Show older reports" button has not been seen in a browser, because the project holds fewer than 25 reports (the cursor itself is API-tested); the search looks in the name stored with the report, not the account's current name; NFR-01 (response time with 5,000 reports) is still not measured.
- [x] Messages module `lib/messages/en.ts`. Written 2026-11-24; used by the new pages of A3 only.
- [x] `docs/platform.md`. Written 2026-11-25.
- [x] Secrets (O8): `SECURITY_HASH_KEY`, `DATA_ENCRYPTION_KEY` and `CRON_SECRET` are in `.env.local` since 2026-11-25, made by `npm run secrets:add`, which writes them without showing them (the owner asked the assistant to do this; presence was checked, values were not read). Still to do by the owner: keep a copy outside the project; set all three in Vercel before the merge.

**A4. Navigation**

- [x] Grouped navigation inside the existing design; technicians get notifications. Done 2026-11-25 in `components/SectionNav.tsx`: groups Maintenance, Community, Residents, System, then Notifications; the group names are shown from 1280 px wide and are always given to screen readers; technicians now have the bar with "Work queue" and "Notifications".
- [x] Check at 360 px and by keyboard. Done 2026-11-25 (see the progress log).

### Phase B. Maintenance core

**B1. Fault notifications** (FR-26)
- [x] Rules for who is told about what; `notify()` inside the existing transactions; tests. **Written 2026-11-25:** `lib/report-notifications.ts` (12 unit tests), called from the two places in `lib/server/reports.ts` that write a report; `docs/fault-notifications.md`. No schema change was needed (the notification type is text), so open decision O3 is not touched yet; it comes with B3. API-tested on 2026-11-25 (10 tests in `tests/api/report-notifications.test.ts`).

**B2. Confirmation and rating** (FR-11)
- [x] Pure rules `lib/confirmation.ts` with 16 unit tests. Done 2026-11-25. The resident answers within 7 days of "resolved"; "not fixed" at most 3 times per report; the rating is optional and given with the confirmation.
- [x] Schema: columns `resolvedAt`, `confirmedAt`, `rating`, `notFixedCount` on `fault_reports`; values `confirmed` and `not-fixed` in `status_log.type` (the first use of D33). Created 2026-11-25 with the approval of the owner.
- [x] Confirm, "not fixed" with reason, rating 1 to 5, auto-close after 7 days decided on read. **Written 2026-11-25:** `confirmRepair`, `reportNotFixed` and `closeUnanswered` in `lib/server/reports.ts`; the actions `confirm` and `not-fixed` on the report route; a third task in the daily job; `components/RepairAnswer.tsx` on the resident page; the rating on the administrator page. The seven-day rule applies only to reports resolved from now on: a report without a stored time of resolving is never closed automatically (three real reports have been resolved for months and are left as they are). The module's own API tests pass (22 of 22 on 2026-11-25) and `docs/repair-confirmation.md` is written. Every one of the eleven API test files has passed completely on this code (2026-11-25), though not all in a single run: see the progress log. The answer box was checked in a browser on 2026-11-25 with one report of a test resident, created for the check with the owner's word and removed afterwards (see the progress log). **Approved by the owner on 2026-11-26.**

**B3. Visit verification with a one-time code** (FR-V, idea 2)
- [x] Status `assigned` (D6, O3, O5) and its transitions. **Rules written 2026-11-28** (`restingStatus`, `allowedNextStatuses`, `statusAfterAssignment` in `lib/maintenance.ts`; decisions D35 to D37), with unit tests; older unit tests that said a technician or administrator can set "in progress" were changed on purpose. **Server and pages written 2026-11-28:** assignment, "not fixed", the counts and the overdue rule use the new status; the pages show it. API-tested on 2026-11-28 (progress log).
- [x] Schema: table `visit_codes`; columns `entryAllowed`, `entryAuthorisedAt`, `workStartedAt`, `entryMode` on `fault_reports`; value `assigned` in `fault_reports.status`; five values in `status_log.type` (D33). **Defined 2026-11-28** in `scripts/appwrite-setup.mjs` and `lib/appwrite/config.ts`; `appwrite:check` shows 8 missing items (progress log). **Created 2026-11-28 with the approval of the owner** (progress log). The setting `VISIT_CODE_SECRET` is in `.env.example` and `scripts/add-secrets.mjs` and was set locally without being shown; it must also be set in Vercel before the merge.
- [x] Code rules as pure functions: 6 digits, 10 minutes, single use, 5 attempts, 3 codes per hour, HMAC-SHA-256, constant-time compare. **Written 2026-11-28:** `lib/visit.ts` (rules, no secret) and `lib/server/visit-code.ts` (making and hashing a code), 35 unit tests in `tests/unit/visit.test.ts`.
- [x] Entry in absence, "no access", emergency entry with reason; shared areas need no code. **Written 2026-11-28:** `lib/server/visits.ts`, the route `/api/reports/[id]/visit-code`, four actions on the report route, `components/VisitCode.tsx`, `components/VisitStart.tsx`, `components/EntryAuthorise.tsx`, the daily job removes expired codes, `docs/visit-verification.md`. Shared areas: the rule exists; a resident can choose one only with B5. API tests run and pages checked in a browser on 2026-11-28 (progress log). **Approved by the owner on 2026-11-28.**
- [x] Tests listed in the brief. **Written 2026-11-28:** `tests/api/visits.test.ts` (44 tests); four older API test files changed on purpose for the new status (`reports`, `report-list`, `report-notifications`, `confirmation`). Run on 2026-11-28: every file passes, in two runs (progress log).

**B4. Abuse limits and photo hardening** (FR-12, SEC-08, SEC-13)
- [x] Limits through the shared limiter; `sharp` declared and pinned; re-encode in both buckets; daily job removes unattached uploads. **Written 2026-11-28:** `lib/abuse-limits.ts`, `lib/server/image.ts`, `lib/server/uploads.ts` (both upload routes now call it), the report limit in `createReport`, the clean-up in the daily job, the bucket action in the setup script, 17 unit tests, `tests/api/abuse-limits.test.ts` (19 tests), `docs/abuse-limits.md`. The bucket permission was removed on 2026-11-28 with the owner's approval (progress log). `sharp` 0.35.5 was declared in `package.json`, pinned exactly, on 2026-11-28 (the version Next.js had already installed; nothing new was downloaded). API tests run and an upload tried in a browser on 2026-11-28 (progress log). **Approved by the owner on 2026-11-28.**

**B5. Location of a fault** (FR-08)
- [x] Own room or a shared area of the resident's dormitory. **Written 2026-11-28:** `lib/fault-location.ts` (8 unit tests), the two fields in `reportInputSchema`, `contentOf` in `lib/server/reports.ts`, the shared-area way of B3 switched on in `lib/server/visits.ts`, `components/LocationChoice.tsx` and the three report pages, `tests/api/fault-location.test.ts` (15 tests), `docs/fault-location.md`. The columns `locationType` and `area` on `fault_reports` were created on 2026-11-28 with the owner's approval (progress log). API tests run and pages checked in a browser on 2026-11-28 (progress log). **Approved by the owner on 2026-11-28.**

**B6. Management reporting** (FR-22, FR-23, FR-28)
- [ ] Timestamps `assignedAt`, `startedAt`, `resolvedAt`, `closedAt`; aggregates on the server; inline SVG charts; CSV export; daily overdue check.

**B7. Account lifecycle and sign-in hardening** (FR-04, FR-05, SEC-02, SEC-16)
- [ ] Edit, deactivate, reactivate, trigger reset; own password change; forced change of a starting password.
- [ ] New lockout: per e-mail and network address pair, per network address, high ceiling per e-mail; trade-offs documented.

**B8. Browser hardening** (SEC-09)
- [ ] `proxy.ts` early redirect (optimistic only); nonce policy trial (O7).

**B9. If time allows** (FR-16, FR-21, FR-27)
- [ ] Completion photo; suggested technician; e-mail only with a provider (D13).

### Phase C. Residents and accommodation

**C1. Profile and community roles** (FR-P, idea 10)
- [ ] Profile page; community role requests and approval (D7); protected fields never settable from a request.

**C2. Citizenship and identity documents** (FR-I, idea 5)
- [ ] Encrypted numbers, masked display, reveal with a reason, owner sees the access log, expiry reminders (D8).

**C3. Emergency information and helplines** (FR-E, idea 6)
- [ ] Home address, up to three contacts, emergency access with a reason; helplines page seeded with 112 only.

**C4. Dormitory rules** (FR-R, idea 4)
- [ ] Versioned sections, acknowledgement per version, safe rendering, `SAMPLE` seed.

**C5. Applications for a place** (FR-A, idea 11)
- [ ] Role `applicant` (O3); public registration with limits, e-mail verification and a trap field; draft, submit, withdraw; approve with allocation, waiting list, reject. The agreement step is a hook completed in C6.

**C6. Agreements and residence declaration** (FR-G, idea 1)
- [ ] Versioned templates, snapshot with SHA-256, acceptance by typed name, print page; residence confirmation (D9).

### Phase D. Charges

**D1. Rent and reminders** (FR-C, idea 3)
- [ ] `charges`, append-only `charge_events`, idempotent monthly creation, reminder dates as a pure function (D10).

**D2. Fines and appeals** (FR-C, idea 12)
- [ ] Fine linked to a rule section (C4), one appeal within 14 days, uphold, reduce or cancel.

### Phase E. Community and campus

**E1. Guests** (FR-GU, idea 7)
- [ ] Registration, policy per dormitory (D11), check-in and check-out, removal after 30 days.

**E2. Events** (FR-EV, idea 8)
- [ ] Proposal and review; organisers publish at once (D7); atomic capacity; reminders.

**E3. Dormitory location** (FR-LO, idea 9)
- [ ] Coordinates, Leaflet from npm, one tile host in the policy, link (D12).

### Phase F. Cross-cutting

**F1. Privacy toolkit** (FR-32, FR-33, FR-34, SEC-17)
- [ ] `docs/data-inventory.md`, including the tester account of D21 (started in A2 and kept up to date by every module), privacy notice, "My data" export, retention module with `SAMPLE` periods and a dry run, anonymisation.

**F2. Second factor for staff** (FR-06, SEC-18)
- [ ] Trial with Appwrite multi-factor and the cookie session; build or report what blocks it.

**F3. Lithuanian interface** (NFR-09)
- [ ] Second messages module and a language switch.

**F4. Accessibility** (NFR-03)
- [ ] Automated scan and fixes on every new page.

**F5. Documents and traceability**
- [ ] `docs/threat-model.md`, traceability script, user guide per role, developer guide.

### Add-on of 2026-11-28: ease of use (FR-UX)

The owner sent an add-on to the brief on 2026-11-28: fifteen items to make
the system easy for students and for the dormitory owner. The ground rules
of the brief apply to all of them. For every item the report explains in
simple words what the user sees and what could go wrong; it works at
360 px; it has tests for who may see and do what.

The owner wants Part 1 built first. The order below was proposed by the assistant and accepted by the owner on
2026-11-28 (D43); nothing of it is built.

| ID | Item | Proposed module | Proposed place in the order | Overlaps with |
|----|------|-----------------|-----------------------------|---------------|
| FR-UX-01 | One sign-in for everyone; the server reads the role | U1 | Next, right after B5 | The sign-in tests change on purpose |
| FR-UX-02 | The first screen speaks to the student first | U1 | Next, right after B5 | |
| FR-UX-03 | Emergency numbers readable without signing in; an administrator edits them; only 112 is seeded | U1 | Next, right after B5 | C3 (helplines). The one public page: an exception to "every route identifies the caller" |
| FR-UX-04 | Language switch, English and Lithuanian, on every page | U1 for the switch and the public pages; the other pages as asked in the questions | Next, right after B5 | F3 (NFR-09) |
| FR-UX-05 | "New here?" page without signing in; SAMPLE text an administrator edits | U1 | Next, right after B5 | C5 (application form), E3 (map): linked when they exist |
| FR-UX-06 | Choose the fault by picture | U2 | After U1 | The category list of a report |
| FR-UX-07 | "What to do right now" tips written by administrators | U2 | After U1 | |
| FR-UX-08 | The resident marks when they are in; the technician sets the visit time | U3 | After U2 | B3 (the visit code still applies) |
| FR-UX-09 | First-week checklist per dormitory; only the student sees their ticks | U4 | Start of Phase C | C1 |
| FR-UX-10 | "Today" screen for administrators | B6 | With B6 | B6 (management dashboard) |
| FR-UX-11 | Announcements for one dormitory or all, with start and end | U5 | After Phase B | Settles the first part of O9 |
| FR-UX-12 | Link duplicate reports to a main report | B10 | After B6 | B5 (duplicates of shared-area reports, D42), B1, B2 |
| FR-UX-13 | Add students from a CSV file, with a preview; password set at first sign-in | B7b | After B7 | B7 (first sign-in password), A2 (allocations) |
| FR-UX-14 | Technician phone screen; photo before and after the repair | B9 | B9, no longer "if time allows" | B9 (FR-16), B4 (uploads) |
| FR-UX-15 | Monthly summary to print, without names | B6 | With B6 | B6 (FR-22, FR-23) |

**U1. The first screen** (FR-UX-01 to FR-UX-05)
- [ ] One sign-in box; role from the account; sign-in tests changed on purpose.
- [ ] Wording of the first screen for students; staff use the same box.
- [ ] Emergency numbers: table, public read route, administrator page; seed 112 only.
- [ ] Language switch on every page (scope as answered by the owner).
- [ ] "New here?" page with SAMPLE text an administrator edits.

**U2. Reporting made easy** (FR-UX-06, FR-UX-07)
- [ ] Fault types with our own icons.
- [ ] Tips per fault type, written by administrators; the one fixed tip about danger and 112.

**U3. Time of the visit** (FR-UX-08)
- [ ] The resident's availability on the report; the technician sets the visit time; notification.

**U4. First-week checklist** (FR-UX-09)
- [ ] Items per dormitory (SAMPLE), ticks per student.

**U5. Announcements** (FR-UX-11)
- [ ] An administrator writes; residents see it on their home page between start and end.

**B10. Duplicate reports** (FR-UX-12)
- [ ] Link to a main report; linked residents are told; no names shown to each other.

**B7b. Students from a file** (FR-UX-13)
- [ ] Preview before saving; at most 200 rows; every step in the security event log.



### Add-on 2 of 2026-11-28: the first day (FR-UX-16 to FR-UX-25)

The owner sent a second add-on on 2026-11-28: ten items about the first
day of a new dormitory owner and a new student. The ground rules apply.
Every item works at 360 px, in English and Lithuanian, and has tests for
who may see and do what. The owner wants the small ones first: empty
screens, plain status words, "Dormitory office" and the Help page.

The order below was proposed by the assistant and accepted by the owner on
2026-11-28 (D43); nothing of it is built.

| ID | Item | Proposed module | Proposed place in the order | Overlaps with |
|----|------|-----------------|-----------------------------|---------------|
| FR-UX-16 | Invitation by e-mail link instead of a shared password; "First time here? Set your password"; the same answer whether or not the address exists; inviting an administrator asks for the inviter's password again and is logged | B7 | With B7 | B7 (account lifecycle), FR-UX-13 (students from a file), SEC-01 |
| FR-UX-17 | Setup checklist for administrators, worked out from the real data, only for modules that exist | U6 | After U1; grows with later modules | A2, U1, C3, C4, D1, E1 |
| FR-UX-18 | Walk-through "See how it works": a pretend fault on screen only, nothing saved | U6 | After U1 | |
| FR-UX-19 | Poster for A4: site address, three steps, English and Lithuanian, emergency numbers; a QR code only after the owner's yes | U6 | After U1 (needs the emergency numbers) | FR-UX-03, FR-UX-04 |
| FR-UX-20 | Every empty list says what will appear there and what causes it | U0 | First, right after B5 | |
| FR-UX-21 | Welcome cards at first sign-in, shown once, with a skip button, reachable from Help | U7 | After U2 | FR-UX-25 |
| FR-UX-22 | "Who can see this" notes beside personal fields, taken from the rules the server enforces, with tests that note and rule agree | C1, then every module with personal fields | Start of Phase C | C1, C2, F1 |
| FR-UX-23 | Plain words for every status with what happens next, using the report's real target time; stored values and routes unchanged | U0 | First, right after B5 | B3 (the status "assigned") |
| FR-UX-24 | Students see "Dormitory office" where the screen says "Administrator" | U0 | First, right after B5 | |
| FR-UX-25 | Help page behind "?" on every page: five SAMPLE questions per role and how to reach the office | U0 | First, right after B5 | FR-UX-03 |

**U0. Plain words** (FR-UX-20, FR-UX-23, FR-UX-24, FR-UX-25)
- [x] Texts for empty lists. **Written 2026-11-28:** keys `empty.*` in `lib/messages/en.ts`, used by every list page.
- [x] Status words and "what happens next" as pure functions with unit tests; pages use them. **Written 2026-11-28:** `lib/plain-words.ts`, 27 unit tests; the resident's page, the status badge and the history use them.
- [x] "Dormitory office" for residents. **Written 2026-11-28:** resident pages, history, notifications and refusals; three tests guard it; three older tests changed on purpose.
- [x] Help page with SAMPLE questions per role. **Written 2026-11-28:** `/help`, linked by "?" from every signed-in page. A Lithuanian draft of all U0 texts is in `lib/messages/lt.ts` (unchecked, D44; not shown until U1). API tests run and pages checked in a browser on 2026-11-28 (progress log). **Approved by the owner on 2026-11-28.**

**U6. The owner's first day** (FR-UX-17, FR-UX-18, FR-UX-19)
- [ ] Setup checklist worked out from the data.
- [ ] Walk-through on screen only.
- [ ] Poster page for printing.

**U7. Welcome cards** (FR-UX-21)
- [ ] Three cards at first sign-in; shown once.

**What was found about Appwrite's own e-mails (2026-11-28, from Appwrite's
documentation and the installed library; needed for FR-UX-16):**
- A password recovery link is valid for 1 hour. So "First time here? Set
  your password" is needed, as the owner expected.
- On Appwrite Cloud the built-in mail service does not allow changing the
  e-mail's text. The person receives Appwrite's standard password-reset
  e-mail, in English, not an invitation written by the dormitory. A custom
  mail server is offered only on a paid plan.
- The link in the e-mail may only lead to a site address that is registered
  as a platform in the Appwrite project.
- The documentation read does not state a rate limit for the recovery
  e-mail, nor a daily cap for a free project, nor the sender address. These
  must be found by trying with a real mailbox.
- The other built-in e-mail, the "magic link", creates an account for an
  address that has none, so it must not be used here.
- The test accounts and the owner's three accounts have no real mailbox, so
  the e-mail itself can only be tried with a real address the owner gives.



### Add-on 3 of 2026-11-28: the administrator's main page (FR-UX-26 to FR-UX-35)

The owner asked on 2026-11-28 to fix the administrator's main page and to
treat it as one piece of work with the "Today" screen (FR-UX-10). Module
name: **U8. The administrator's main page**. Nothing of it is built. It comes
right after U0 (D47).

| ID | Item |
|----|------|
| FR-UX-10 | "Today" on top: emergencies, new reports, reports without a technician and overdue reports, each one click from the filtered list (from add-on 1) |
| FR-UX-26 | The page leads with what needs action, for example "1 report is overdue", not with "Every open report has a technician assigned" |
| FR-UX-27 | Active reports first; closed ones hidden by default |
| FR-UX-28 | Four cards: New, Without technician, Overdue, Waiting for confirmation; clicking a card filters the list |
| FR-UX-29 | Location never shows ".": dormitory and room, or "No location"; find out why it is missing on some rows |
| FR-UX-30 | Dates as "28 Nov 2026", plus how long the report has been waiting |
| FR-UX-31 | Status and technician are labels in the list; they are changed inside the report, with a confirmation |
| FR-UX-32 | Urgent and overdue rows stand out without colour: weight, a filled label or an icon |
| FR-UX-33 | Users move to their own section, with one "Add user" button |
| FR-UX-34 | "Admin console" is renamed "Fault reports"; the role is shown once in the header |
| FR-UX-35 | On a phone each report is a card, not a table row |

**U8. The administrator's main page** (FR-UX-10, FR-UX-26 to FR-UX-35)
- [x] What needs action, the four cards and their filters (rules as pure functions with unit tests; counts from the server). **Written 2026-11-28:** `lib/admin-today.ts` (17 unit tests); the counts `today` in the report summary and the filters `fresh` and `active` in `lib/report-list.ts` and `lib/server/reports.ts`; `tests/api/admin-today.test.ts` (13 tests).
- [x] The list: active first, closed hidden, location, dates and waiting time, labels, rows that stand out, cards on a phone. **Written 2026-11-28** in `app/admin/page.tsx`, now titled "Fault reports".
- [x] Changes inside the report, with a confirmation. **Written 2026-11-28:** status, technician and priority each ask before anything is sent.
- [x] Users in their own section. **Written 2026-11-28:** `app/admin/users/page.tsx`, linked from the navigation. No schema change in this module. `docs/admin-main-page.md`. API tests run and pages checked in a browser on 2026-11-28 (progress log). **Approved by the owner on 2026-11-29.**



## 7. Data model changes (summary)

New tables by module. Every table: row security on, no permissions.

| Module | Tables | Changes to existing tables |
|--------|--------|----------------------------|
| A2 | `dormitories`, `room_types`, `rooms`, `allocations`, `allocation_locks` | `dormitoryId` added to `fault_reports`, `neighbour_notices`, `free_listings`; `roomId` to `fault_reports`. Nothing is added to `users`: where a person lives is worked out from their allocations |
| A3 | `security_events`, `rate_limits` | none |
| B2 | none | `rating`, `ratingComment`, `resolvedAt` use on `fault_reports` |
| B3 | `visit_codes` | `entryAllowed` on `fault_reports`; `assigned` status (O3) |
| B5 | none | `locationType`, `area` on `fault_reports` |
| Phase 1 of the upgrade | none | `wardenDormitoryId` on `users`; the value `warden` in `users.role` and in `status_log.actorRole` (added 2026-11-29) |
| Phase 2 of the upgrade | `beds` | `bedId` on `allocations`; `status`, `ownBathroom`, `ownKitchen`, `note` on `rooms` (added 2026-11-29) |
| B6 | none | `assignedAt`, `startedAt`, `resolvedAt`, `closedAt` on `fault_reports` |
| B7 | `auth_attempts` reused with new row keys | `mustChangePassword` on `users` |
| C1 | `community_role_requests` | profile columns on `users` |
| C2 | `identity_documents` | `citizenship` on `users` |
| C3 | `emergency_contacts`, `helplines` | home address columns on `users` |
| C4 | `rule_versions`, `rule_sections`, `rule_acknowledgements` | none |
| C5 | `applications` | `applicant` in `users.role` (O3) |
| C6 | `agreement_templates`, `agreements`, `residence_confirmations` | none |
| D1, D2 | `charges`, `charge_events`, `fine_appeals` | rent on `rooms`, override on `allocations`, due day on `dormitories` |
| E1 | `guest_visits` | guest policy columns on `dormitories` |
| E2 | `events`, `event_attendance`, `event_locks`, `event_moderation_actions` | none |
| E3 | none | coordinates already on `dormitories` (A2) |
| F1 | `privacy_acceptances`, `retention_log` | none |

Exact columns are fixed in each module's first step and shown in
`npm run appwrite:check` before anything is created.

## 8. New settings

Names only. Values are created and stored by the owner; they go into
`.env.local`, the test env file and Vercel, and into `.env.example` with a
comment and no value. The health check reports presence only.

| Setting | Module | Purpose |
|---------|--------|---------|
| `DATA_ENCRYPTION_KEY` | A3 | field encryption (C2, C3) |
| `SECURITY_HASH_KEY` | A3 | keyed hash of network addresses in the event log and limiter |
| `CRON_SECRET` | A3 | protects the daily job |
| `VISIT_CODE_SECRET` | B3 | keyed hash of visit codes |
| `MAP_TILE_URL` | E3 | tile address, so the provider can be changed |
| `FREE_RESERVATION_HOURS` | exists | reservation length; to be listed in `.env.example` (A1) |

## 9. New dependencies (each needs a yes when its module starts)

| Package | Module | Why |
|---------|--------|-----|
| `sharp` 0.35.5, pinned exactly (declared 2026-11-28; the version Next.js 16.4.6 installs as an optional dependency) | B4 | re-encode uploads on the server |
| `leaflet` | E3 | map with a pin |

Nothing else is planned. Charts are inline SVG; PDF is the browser's print.

## 10. Progress log

| Date | Step | Result |
|------|------|--------|
| 2026-11-20 | Baseline | see section 1 |
| 2026-11-21 | Plan written and approved | tag `migration-scripts-final` at `375141b` |
| 2026-11-21 | A1 check: `npm run appwrite:verify` on project `6afa1cbf000cec97cead` | 21 of 21 |
| 2026-11-21 | A1 check: health check on `www.dfrmms.space` | healthy |
| 2026-11-21 | A1 check: `npm run test:api`, first run (local production build, same project) | **123 of 134.** 11 failures, all in `tests/api/auth.test.ts`, all `fetch failed` / `ECONNRESET`: the local server dropped a connection. The other three files passed. Why the local server stopped was not found; its log shows no error. |
| 2026-11-21 | A1 check: second run, `tests/api/auth.test.ts` only, after a server restart | 19 of 19; the server was still answering afterwards |
| 2026-11-21 | A1 after the removal: lint, type-check, `npm test`, build | 0 lint errors; type-check passes; 134 of 134; build succeeds, also with no Appwrite settings present |
| 2026-11-21 | A1 | done; the API suite has not been run since the removal (see the A1 report) |
| 2026-11-21 | A1 approved by the owner; branch pushed to GitHub as a backup | first CI run on `bf830e4`: checks job and secret scan both succeeded |
| 2026-11-24 | A2 step 1: `npm test` | 188 of 188 (134 before + 35 accommodation + 19 migration planner); lint 0 errors; type-check passes |
| 2026-11-24 | A2: `npm run appwrite:check` on `6afa1cbf000cec97cead` | 140 present, 17 missing (5 tables with their columns and indexes, 4 columns and 3 indexes on existing tables); nothing created |
| 2026-11-24 | A2: `npm run appwrite:setup` on `6afa1cbf000cec97cead`, approved by the owner | 53 items created (5 tables, 37 columns, 11 indexes); `appwrite:check` afterwards: 193 present, 0 missing. Read back: row counts and row data of all 11 existing tables identical before and after; no existing column changed or removed; the 5 new tables have row security on, no permissions and 0 rows; live health check fine |
| 2026-11-24 | A2: `npm run reference:dry` on the same project | 24 changes planned (3 room types, 2 dormitories, 6 rooms, 7 allocations, 6 reports get IDs); 0 warnings; a second run would plan 0. Nothing changed. Waiting for the owner's word before `reference:run` |
| 2026-11-24 | A2: `npm run reference:run` on the same project, approved by the owner | Backup written first to `migration-backups/` (git-ignored). 24 steps done, 0 failed: 3 room types, 2 dormitories, 6 rooms, 7 allocations created; `dormitoryId` and `roomId` filled on 6 reports. Read back: a fresh plan has 0 changes; the old fields of profiles, reports, notices and listings are unchanged. `reference:dry` straight after: 0 changes planned. Live health check fine |
| 2026-11-24 | A2: `npm run appwrite:test-users -- --add-missing` on the same project | 4 test accounts created (`dfrmms.test.roomless1..4@example.com`, residents without a room); the 8 existing test accounts were left as they are |
| 2026-11-24 | A2, after all code: `npm test`, `npm run lint`, `npx tsc --noEmit`, `npm run build` | 194 of 194 unit tests; lint 0 errors, 5 warnings (all older); type-check passes; build passes |
| 2026-11-24 | A2: `tests/api/accommodation.test.ts` alone, local built server, live project, approved by the owner | First run: 38 of 43. The 5 failures were one group that started with a request the test itself got wrong (it sent the classification `routine`, which does not exist; the server correctly answered 400). Test input corrected to `normal`; second run: 43 of 43 |
| 2026-11-24 | A2: `npm run test:api` (all five files) | First full run: 175 of 177. One test in `tests/api/sharing.test.ts` ("a reservation that runs out") timed out after 60 s and the next test depends on it. Cause not established; that file alone then passed 57 of 57. Second full run: **177 of 177** (134 before + 43 new), 338 s |
| 2026-11-24 | A3 step 1: `npm test` | 229 of 229 (194 before + 35 platform); lint 0 errors; type-check passes |
| 2026-11-24 | A3: `npm run appwrite:check` on `6afa1cbf000cec97cead` | 193 present, 4 missing (table `security_events` with 10 columns and 5 indexes; table `rate_limit_places` with 3 columns and 1 index); nothing created |
| 2026-11-24 | A3: `npm run appwrite:setup` on `6afa1cbf000cec97cead`, approved by the owner | First run: table `security_events` and its 10 columns created, then 1 error: my index definitions lacked the index type. Script corrected; second run created the 5 indexes and table `rate_limit_places` (3 columns, 1 index). `appwrite:check` afterwards: 214 present, 0 missing. Snapshot before and after: all 16 older tables have identical row counts, row data and columns; the 2 new tables have row security on, no permissions, 0 rows. Live health check fine |
| 2026-11-24 | A3, event log written: `npm test`, lint, type-check, build | 232 of 232 unit tests; lint 0 errors, 5 older warnings; type-check and build pass. `npm run test:api` **not run** since these changes |
| 2026-11-24 | A3: `tests/api/events.test.ts` alone, then `npm run test:api` (six files), local built server, live project, approved by the owner | 16 of 16, then **193 of 193** (177 before + 16 new), 430 s, on the first run |
| 2026-11-24 | A3: row counts after the run (read-only) | All tables as before, except two findings. (1) Two log entries were left by an account that the sign-in tests create and delete: the clean-up only knew the fixed test accounts. Helper corrected to take the IDs of created accounts; the two entries were removed after checking that the account no longer exists; `tests/api/auth.test.ts` rerun alone: 19 of 19, nothing left. (2) Seven log entries and one history row are **not** test data: the owner's own accounts signed in to the local server between 23:42 and 23:44 and changed the status of one report at 23:51, during the test run. They were left untouched |
| 2026-11-24 | A3: browser check of `/admin/events` and "Access to your data" on `/notifications`, as the test administrator | The viewer lists the entries newest first with names and roles; no sideways scrolling at 360 px; every filter field has a label; no console errors. Times are shown in the browser's own time zone and format, like everywhere else in the application, not fixed to Europe/Vilnius. The one sign-in entry this check caused was removed |
| 2026-11-25 | A3, limiter written: `npm test`, lint, type-check, build | 234 of 234 unit tests; lint 0 errors, 5 older warnings; type-check and build pass. `npm run test:api` **not run** since these changes (8 new tests in `tests/api/limits.test.ts`) |
| 2026-11-25 | A3: `tests/api/limits.test.ts` alone, local built server, live project, approved by the owner | 8 of 8 on the first run |
| 2026-11-25 | A3: `npm run test:api` (seven files), first full run | 197 of 201. Four failures in `reports.test.ts` and `sharing.test.ts`. The server log shows the cause: the connection from the local server to Appwrite stalled and reset (one request took 64 s; one read failed with ECONNRESET). No rule gave a wrong answer. The 64 s request was a role refusal that waited for its log entry: a real weakness of the new code, corrected (a request now waits at most 3 s for its log entry) |
| 2026-11-25 | A3: `npm run test:api` after that correction and a rebuild | **201 of 201** (193 before + 8 new), 458 s |
| 2026-11-25 | A3: row counts after the runs (read-only) | All tables as before the runs; 0 lock rows; no row of a test account in the log. The log holds 8 entries of the owner's own accounts (7 from 2026-11-24 and one administrator sign-in at 00:31 during the first full run), left untouched |
| 2026-11-25 | A3, report list paged on the server: `npm test`, lint, type-check, build | 237 of 237 unit tests; lint 0 errors, 5 older warnings; type-check and build pass. `npm run test:api` **not run** since this change |
| 2026-11-25 | A3: `tests/api/report-list.test.ts` alone, local built server, live project, approved by the owner | First run stopped in the test's own set-up: it asked for a status change that the rules correctly refuse (assigning a technician already moves a report to "in progress"). Set-up corrected; second run: 17 of 17 |
| 2026-11-25 | A3: `npm run test:api` (eight files), first full run | 216 of 218. Both failures were list requests answered with an error; the server log shows a connect timeout and a connection reset to Appwrite inside the count queries. No rule gave a wrong answer. Corrected afterwards: a count is tried once more on a connection failure, and the list is returned without counts if they cannot be read |
| 2026-11-25 | A3: `npm run test:api` after that correction and a rebuild | **218 of 218** (201 before + 17 new), 540 s |
| 2026-11-25 | A3: row counts after the runs (read-only) | As before the runs. One room of a deleted test dormitory was left by the first full run (its removal failed on the connection); removed after checking that its dormitory is gone and nobody was allocated to it; the test clean-up now tries a failed removal once more. Not test data and left untouched: two history rows from the owner's administrator account, which assigned a technician to a real report at 00:55 during the first run |
| 2026-11-25 | A3: browser check of `/admin`, `/technician` and `/student` as test accounts, read-only | Administrator: counts shown; the status filter and the search change the list from the server; "No reports match" for a search with no hits. Technician: both tabs with their counts. Resident: counts, status chips and the empty state; no sideways scrolling at 360 px. The log entries these sign-ins caused were removed |
| 2026-11-25 | A3, daily job written: `npm test`, lint, type-check, build | 240 of 240 unit tests; lint 0 errors, 5 older warnings; type-check and build pass. `npm run test:api` **not run** since this change (8 new tests in `tests/api/jobs.test.ts`) |
| 2026-11-25 | A3: `tests/api/jobs.test.ts` alone, then `npm run test:api` (nine files), local built server, live project, approved by the owner | 8 of 8, then **226 of 226** (218 before + 8 new) on the first run. The full run took 1008 s, about twice the usual time; nothing failed |
| 2026-11-25 | A3: row counts after the run (read-only) | All tables as before the run: 0 lock rows, no row of a test account in the log, the 8 log entries of the owner's own accounts unchanged |
| 2026-11-25 | A4: lint, type-check, build; browser check as test administrator, technician and resident | Lint 0 errors, type-check and build pass. Administrator: six links in four named groups plus Notifications; the bar fits without scrolling at 897 px (names hidden) and at 1400 px (names shown); at 360 px the bar scrolls inside itself, the page does not, and a link focused by keyboard is brought into view. Technician: "Work queue" and "Notifications"; the notifications page opens. Resident: four links. Unit and API tests were not run again: only the navigation component changed |
| 2026-11-25 | B1 written: `npm test`, lint, type-check | 252 of 252 unit tests (240 before + 12 new); lint 0 errors, 5 older warnings; type-check passes. `npm run test:api` **not run** since this change |
| 2026-11-25 | B1: `tests/api/report-notifications.test.ts` alone, then `npm run test:api` (ten files), local server, live project, approved by the owner. Correction of 2026-11-25: this run went against the development server (`next dev`), not a built one, because the app started the server from a settings file in the folder above the repository; the code under test was the same | 10 of 10, then **236 of 236** tests (226 before + 10 new), 723 s. One file was still reported as failed: the clean-up at the end of `limits.test.ts` could not connect to Appwrite (connect timeout from the test process), after all its tests had passed |
| 2026-11-25 | B1: row counts after the run (read-only) | That failed clean-up left test rows: 5 free items and 1 dormitory named LIM-TEST, 6 notifications mentioning LIM-TEST (3 of them in the inbox of the owner's real administrator account), 7 log entries of test accounts. All were listed first, then removed; counts afterwards as before the run. The clean-up of that file now tries up to three times; rerun alone: 8 of 8, nothing left |
| 2026-11-25 | B2 step 1: `npm test`; `npm run appwrite:check` on `6afa1cbf000cec97cead` | 268 of 268 unit tests (252 before + 16 new); lint 0 errors; type-check passes. Check: 214 present, 5 missing (4 columns on `fault_reports`; the values `confirmed` and `not-fixed` in the list column `status_log.type`, existing values kept); nothing changed |
| 2026-11-25 | B2: `npm run appwrite:setup` on `6afa1cbf000cec97cead`, approved by the owner | First run: the 4 columns on `fault_reports` were created; the list-value step stopped before sending anything, because the library requires a parameter the script had left out. Script corrected; second run added the values `confirmed` and `not-fixed` to `status_log.type`. `appwrite:check` afterwards: 218 present, 0 missing. Snapshot before and after: the row data of all 18 tables is identical; `fault_reports` has 4 more columns; `status_log.type` lists the 6 old values and the 2 new ones, is still required, and the 6 stored history rows are unchanged. Live health check fine |
| 2026-11-25 | B2 written: `npm test`, lint, type-check, build | 271 of 271 unit tests; lint 0 errors, 5 older warnings; type-check and build pass. `npm run test:api` **not run** since this change |
| 2026-11-25 | B2: `tests/api/confirmation.test.ts` alone, local development server, live project, approved by the owner | First run 21 of 22: a resident answering after the seven days was refused with a general message instead of "closed automatically". A real defect; the code was corrected (the report now carries `autoClosed`), not the test. Second run: 22 of 22 |
| 2026-11-25 | B2: `npm run test:api` (eleven files, 258 tests), three attempts | **None completed cleanly.** (1) 204 passed, 12 failed, 42 skipped: the computer lost its internet connection; the server log shows `getaddrinfo ENOTFOUND fra.cloud.appwrite.io`. (2) 246 passed, 12 failed, 1386 s: requests to Appwrite stalled for up to 2.5 minutes; one test in `reports.test.ts` timed out and the tests after it depend on it; that file alone afterwards: 24 of 24. (3) 122 passed, 2 failed, 91 skipped: one timeout, then the test process itself crashed (exit code 3221226505). No failure was traced to a rule giving a wrong answer, but a complete passing run does not exist for this state of the code |
| 2026-11-25 | B2: row counts after each attempt (read-only), and clean-up | Each attempt left a few test rows because clean-ups were cut off: log entries of test accounts, one free item named ACC-TEST, two notifications to test accounts, one log entry of an account the tests had created and deleted. Each was listed, checked and removed. Final counts as before the runs: 6 reports (statuses unchanged, the three old resolved reports untouched), 6 history rows, 8 log entries of the owner's own accounts, everything else empty |
| 2026-11-25 | B2: `npm run test:api`, fourth attempt, after checking that Appwrite answered steadily | 246 of 258 passed; **nine of the eleven files passed completely** (auth, confirmation, events, jobs, limits, neighbour, report-notifications, reports, sharing). `accommodation.test.ts`: one test timed out after 60 s (a request took 44 s) and the next depends on it. `report-list.test.ts`: the test process crashed (exit code 3221226505), 10 tests not run |
| 2026-11-25 | B2: the two remaining files on their own | `report-list.test.ts`: 17 of 17. `accommodation.test.ts`: first 42 of 43 (one list request failed; server log: connect timeout to Appwrite), then 43 of 43. **So all 258 API tests have passed on this code, in three separate runs, not in one** |
| 2026-11-25 | B2: row counts after these runs (read-only), and clean-up | The crashed file left 4 test reports with 9 history rows, 13 notifications and 6 log entries; all listed, checked and removed. Final counts as before the runs; the three old resolved reports of the owner are untouched |
| 2026-11-25 | B2: browser check of the answer box, local development server, live project, one report of `test-student1` created for the check, approved by the owner | As the test resident: the box "Is the fault fixed?" appears on a resolved report with the date to answer by; a reason of 5 characters is stopped by the browser; a valid reason sends the report back to "in progress" and the history shows it; after the test technician resolved it again, a rating was chosen and the repair confirmed by keyboard only at 360 px width (no horizontal overflow; focus ring present but faint); the dialog then shows "You confirmed this repair and rated it 2 of 5." As the test administrator: the dialog shows "Rated 2 of 5 · sent back as not fixed 1 time". Not checked in the browser: the fourth "not fixed", the automatically closed state, a screen reader |
| 2026-11-25 | B2: clean-up after the browser check | Listed first, all rows belonged to the check: the report, 7 history rows, 8 notifications (one "new report" message had gone to each administrator, also the real one), 6 sign-in log entries of test accounts. Removed. Counts afterwards as before: 6 reports, 6 history rows, 0 notifications, 8 log entries |
| 2026-11-26 | `npm run test:api`, fifth attempt at one complete run (eleven files, 258 tests), local development server, live project, asked for by the owner | 246 of 258 passed, 1011 s; **nine of the eleven files passed completely**; the test process did not crash. Both failing files trace to Appwrite answering 503 `database_unavailable` ("usually transient ... Retry the request") twice in the server log: once while creating a room (`accommodation.test.ts`) and once while changing a report (`confirmation.test.ts`); the other failures in those files are tests that depend on that step. The code is unchanged since the runs of 2026-11-25 in which both files passed on their own. **A single complete passing run still does not exist** |
| 2026-11-26 | Row counts after the run (read-only), and clean-up | The tests cleaned up after themselves: 6 reports, 6 history rows, 0 notifications, no test rows in any table. One log entry was left by the assistant's own warm-up request (a refused call to the daily job without its secret); checked and removed, 8 log entries as before. `auth_attempts` holds 5 rows from 15 to 17 November, older than this work and left alone (an earlier note here that "everything else" was empty overlooked them) |
| 2026-11-28 | B3 step 1: `npm test`, lint, type-check, build; `npm run appwrite:check` on `6afa1cbf000cec97cead` | 317 of 317 unit tests (272 before; 35 new in `visit.test.ts`, 10 more in `maintenance.test.ts` and `access.test.ts`); lint 0 errors, 5 older warnings; type-check and build pass. The first unit run was 316 of 317: a test of the assistant used a test secret whose text also occurs in the error message; the test value was changed, not the code. Check: 218 present, 8 missing (4 columns on `fault_reports`; value `assigned` in `fault_reports.status`; 5 values in `status_log.type`; table `visit_codes` with 10 columns and 1 index); nothing changed. `npm run test:api` **not run** |
| 2026-11-28 | B3: `npm run appwrite:setup` on `6afa1cbf000cec97cead`, approved by the owner | 18 items created: 4 columns on `fault_reports`, the value `assigned` in `fault_reports.status`, 5 values in `status_log.type`, the table `visit_codes` with 10 columns and 1 index. `appwrite:check` afterwards: 234 present, 0 missing. Fingerprint of the rows of all 18 older tables before and after: identical; the two list columns hold their old values plus the new ones. `VISIT_CODE_SECRET` added to `.env.local` by `npm run secrets:add`, not shown |
| 2026-11-28 | B3 written: `npm test`, lint, type-check, build | 323 of 323 unit tests; lint 0 errors, 5 older warnings; type-check and build pass. `npm run test:api` **not run**: it needs the owner's word. Pages **not** looked at in a browser |
| 2026-11-28 | B3: `tests/api/visits.test.ts` alone, local development server, live project, approved by the owner | 44 of 44 on the first run |
| 2026-11-28 | B3: `npm run test:api` (twelve files, 303 tests) | 291 of 303 passed, 884 s; **eleven of the twelve files passed completely**. `reports.test.ts`: 12 failed. One was a test the assistant had not updated for B3 (a technician resolving a report that was only assigned). The first of the other eleven got "not signed in" (401) for a signed-in test resident when submitting a report, and the ten after it depend on that report; the server log shows no error for it. The session check answers "not signed in" for any failure to read the account, also a dropped connection, and logs nothing, so the cause cannot be shown; this is older behaviour, noted under the limitations of `docs/visit-verification.md` |
| 2026-11-28 | B3: `tests/api/reports.test.ts` alone, after correcting that one test | 24 of 24. **So all 303 API tests have passed on this code, in two runs, not in one** |
| 2026-11-28 | Row counts after the runs (read-only) | As before the runs: 6 reports (statuses unchanged), 6 history rows, 0 notifications, 8 log entries, 0 visit codes, no test rows in any table |
| 2026-11-28 | B3: browser check, local development server, live project, two reports of `test-student1` created for the check, approved by the owner | Report form: submitting without an answer to the entry question is stopped by the browser; with "No" the report is stored. Resident: "Assigned" is a status and a filter of its own; the code box makes a six-digit code with its time of expiry and says what the resident allowed; no horizontal overflow at 360 px. Technician: a wrong code shows "The code is not valid"; the right code, typed and sent by keyboard at 360 px, makes the report "in progress" with a "visit verified" history entry; on the second report "Enter in the resident's absence" does the same with its own entry. Administrator: the status list of an assigned report offers no "in progress"; the emergency form saves the reason, shows "Authorised on ...", and the technician then sees the emergency button. Resident afterwards: "Verified: Test Technician One, time" and "Entered in your absence: ...", the code no longer on the page, and three messages without a code or reason. Not checked in the browser: entering on the emergency authorisation, "no access", the blocked code, the hourly limit, the edit form, a screen reader |
| 2026-11-28 | B3: clean-up after the browser check | Listed first, all rows belonged to the check: 2 reports, 9 history rows, 1 visit code, 12 notifications (two "new report" messages had gone to the real administrator), 9 log entries of test accounts. Removed. Counts afterwards as before: 6 reports, 6 history rows, 0 notifications, 8 log entries, 0 visit codes |
| 2026-11-28 | B4 written: `npm test`, lint, type-check, build; `npm run appwrite:check` on `6afa1cbf000cec97cead` | 340 of 340 unit tests (323 before, 17 new); lint 0 errors, 5 older warnings; type-check and build pass. Check: 234 present, 1 missing: "removal of the bucket permission 'create("label:student")' from dormitory-fault-photos (no file is touched; all other settings are kept)"; nothing changed. Read-only look at the two photo buckets: both hold 0 files, so the new clean-up has nothing to remove. `npm run test:api` **not run** |
| 2026-11-28 | B4: `npm run appwrite:setup` on `6afa1cbf000cec97cead`, approved by the owner | One change: the bucket permission `create("label:student")` was removed from `dormitory-fault-photos`. The settings of both buckets were read before and after: name, file security, enabled, maximum size, allowed extensions, compression, encryption and antivirus are identical; the permissions of both buckets are now empty; both hold 0 files. `appwrite:check` afterwards: 234 present, 0 missing. (The script prints the removal under the heading "created", which is its word for "done".) |
| 2026-11-28 | B4: `npm install --save-exact sharp@0.35.5`, approved by the owner | `package.json` gained the line `"sharp": "0.35.5"`; the lock file gained that line and lost four `optional` marks; npm removed 5 packages from `node_modules` that the lock file did not list. Type-check passes; the 17 unit tests of the module pass |
| 2026-11-28 | B4: `tests/api/abuse-limits.test.ts` alone, local development server, live project, approved by the owner | 19 of 19 on the first run |
| 2026-11-28 | B4: `npm run test:api` (thirteen files, 322 tests) | 320 of 322 passed, 905 s; **twelve of the thirteen files passed completely**. `limits.test.ts`: of eight requests sent at the same moment by one signed-in test resident, one was answered "not signed in" (401) instead of 201 or 429, and the next test depends on that one. The server log shows no error. This is the second time the session check answered "not signed in" for a signed-in account under load (first seen on 2026-11-28 in the B3 run); it is older behaviour, not changed by B4 |
| 2026-11-28 | B4: `tests/api/limits.test.ts` alone | 8 of 8. **So all 322 API tests have passed on this code, in two runs, not in one** |
| 2026-11-28 | Row counts and files after the runs (read-only) | As before the runs: 6 reports (statuses unchanged), 6 history rows, 0 notifications, 8 log entries, 0 visit codes; both photo buckets hold 0 files; no test rows in any table |
| 2026-11-28 | B4: browser check, local development server, live project, one report of `test-student1` with a photo, approved by the owner | The test resident submitted a report with a picture of 2600 by 1300 pixels through the report form (the file was put into the form's file field by script, because the browser tool cannot pick a file). The stored photo shows in the resident's dialog and on the technician's card: 1920 by 960, served as `image/jpeg` with `nosniff` and a private cache header, no EXIF block and not the sender's file name in its bytes; the stored file is named after the uploader and has no permissions. Not checked in the browser: reaching a limit, a refused file, free-item photos |
| 2026-11-28 | B4: clean-up after the browser check | Listed first, all belonged to the check: 1 report, 1 history row, 1 photo file, 2 notifications (one "new report" message had gone to the real administrator), 2 sign-in log entries of test accounts. Removed. Afterwards as before: 6 reports, 6 history rows, 0 notifications, 8 log entries, 0 files |
| 2026-11-28 | Session check corrected (D41): `npm test`, lint, type-check, build | 349 of 349 unit tests (340 before, 9 new in `session-rules.test.ts`); lint 0 errors, 5 older warnings; type-check and build pass. `npm run test:api` **not run** since this change; the change is in the path of every route, so the next full run is its test |
| 2026-11-28 | `npm run test:api` after the correction of the session check (thirteen files, 322 tests), local development server, live project, approved by the owner | **322 of 322 in one run, 935 s: the first complete passing run since module B2.** The server log holds no "session could not be checked" line and no error, so no lookup failed during this run: the run shows that the change broke nothing, not that it cured the earlier "not signed in" answers |
| 2026-11-28 | Row counts and files after the run (read-only) | As before: 6 reports (statuses unchanged), 6 history rows, 0 notifications, 8 log entries, 0 visit codes, both photo buckets empty, no test rows |
| 2026-11-28 | B5 written: `npm test`, lint, type-check, build; `npm run appwrite:check` on `6afa1cbf000cec97cead` | 357 of 357 unit tests (349 before, 8 new); lint 0 errors, 5 older warnings; type-check and build pass. Check: 234 present, 2 missing (`fault_reports.locationType`, `fault_reports.area`); nothing changed. `npm run test:api` **not run**: the code writes columns that do not exist yet |
| 2026-11-28 | B5: `npm run appwrite:setup` on `6afa1cbf000cec97cead`, approved by the owner | 2 columns created on `fault_reports`: `locationType` and `area`. `appwrite:check` afterwards: 236 present, 0 missing. Fingerprint of the rows of all 19 tables before and after: identical; `fault_reports` has the two new columns and lost none |
| 2026-11-28 | B5: `tests/api/fault-location.test.ts` alone, local development server, live project, approved by the owner | 15 of 15 on the first run |
| 2026-11-28 | B5: `npm run test:api` (fourteen files, 337 tests) | 335 of 337 passed, 971 s; **twelve of the fourteen files passed completely**. `auth.test.ts`: a test account that had just signed in was answered "not signed in" (401) on its next request. `accommodation.test.ts`: creating a resident for a full room was answered 400 instead of 409. Neither is in code B5 touches. The server log holds no error and **no "session could not be checked" line**: so this 401 did not come from a failed lookup. The correction of D41 therefore does not explain it; either the identity service itself answered that the session was not valid, or the sign-in of that test gave no session. The cause is open |
| 2026-11-28 | B5: `auth.test.ts` and `accommodation.test.ts` on their own | 62 of 62. **So all 337 API tests have passed on this code, in two runs, not in one** |
| 2026-11-28 | Row counts, files and accounts after the runs (read-only) | As before: 16 accounts, 6 reports (statuses unchanged), 6 history rows, 0 notifications, 8 log entries, both photo buckets empty, no test rows |
| 2026-11-28 | B5: browser check, local development server, live project, one report of `test-student1`, approved by the owner | Report form: choosing "In a shared area" shows the list of areas and hides the entry question; submitting without an area is stopped by the browser; with "Kitchen" the report is stored as shared, kitchen, entry not allowed; no horizontal overflow at 360 px. Resident's dialog: "Dormitory A, kitchen (shared area)" and the sentence that no visit code is needed; no code button. Technician: "Dormitory A · Kitchen", no code field, one "Start work" button, which at 360 px made the report "in progress" with a status entry. Administrator: "Dormitory A · Kitchen" in the list, "Dormitory A, kitchen (shared area) · reporter's room 204" in the dialog, no emergency form. **Found and corrected:** on the technician's card the line under "Update status" still spoke of the resident's visit code for a shared area; it now says "Start the work above". The corrected line was type-checked and linted, not looked at again in the browser. Not checked in the browser: editing the location, the other seven areas, a screen reader |
| 2026-11-28 | B5: clean-up after the browser check | Listed first, all rows belonged to the check: 1 report, 4 history rows, 5 notifications (one "new report" message had gone to the real administrator), 5 sign-in log entries of test accounts. Removed. Counts afterwards as before: 6 reports, 6 history rows, 0 notifications, 8 log entries |
| 2026-11-28 | U0 written: `npm test`, lint, type-check, build | 384 of 384 unit tests (357 before, 27 new in `plain-words.test.ts`); lint 0 errors, 5 older warnings; type-check and build pass. No schema change. `npm run test:api` **not run** since this change |
| 2026-11-28 | U0: `npm run test:api` (fourteen files, 337 tests), local development server, live project, approved by the owner | 303 passed and none failed; **thirteen of the fourteen files passed completely**. The test program itself stopped (exit code 3221226505) when it reached `neighbour.test.ts`, so that file's 34 tests did not run. The server log holds no error |
| 2026-11-28 | U0: `tests/api/neighbour.test.ts` alone | 34 of 34. **So all 337 API tests have passed on this code, in two runs, not in one** |
| 2026-11-28 | The owner saw rows named "LIMIT-TEST seeded" from Test Student Four in the administrator's list (read-only look afterwards) | They were there because the test run above was under way: `abuse-limits.test.ts` puts 19 such rows in place to reach the limit and removes them when it ends. After the run: 0 such rows, 0 reports of test accounts, 6 reports in all; nothing had to be removed by hand. Their location showed as " · " because the test wrote them without a dormitory and a room; all 6 real reports have both |
| 2026-11-28 | Tests made to clean up after a failed run | `tests/api/abuse-limits.test.ts` now finds its rows by their title and removes them before it starts and after it ends, and gives them a place. New: `scripts/test-cleanup.mjs` removes what is left of the test accounts' reports (with history and visit codes), notifications and photos; `scripts/run-api-tests.mjs` runs it after every `npm run test:api`, also after a failed or crashed run; `npm run test:cleanup` runs it alone. First run: "nothing was left behind". Not covered by it: neighbour notices and free items of test accounts, and log entries |
| 2026-11-28 | U0: browser check, local development server, live project, one report of `test-student1`, approved by the owner | Resident: the empty list says "You have no reports yet ..."; the filter buttons and the badge use the plain words; the report shows "Current status: Technician assigned" and "What happens next: Test Technician One will come to your room. When they are at your door, open this report and make a visit code. Target: fixed by 29 Nov, 18:48." (submitted at 18:48, high priority, 24 hours); the history says "(Dormitory office)" and "Status changed from "Waiting for a technician" to "Technician assigned""; no "administrator" anywhere on the page; no overflow in the dialog at 360 px. Help: the "?" opens five SAMPLE questions for a resident; at 360 px the page does not overflow. **Found and corrected:** two summary cards still said "In progress" and "Resolved"; they now say "Being repaired" and "Repaired" (type-checked, not looked at again). Not checked in the browser: the Help page as technician and administrator, the other statuses, the staff pages' empty lists, a screen reader |
| 2026-11-28 | U0: clean-up after the browser check | `npm run test:cleanup` removed 1 report, 3 history rows and 3 notifications of test accounts; one "new report" message to the real administrator and 3 sign-in log entries of test accounts were removed separately. Counts afterwards as before: 6 reports, 6 history rows, 0 notifications, 8 log entries |
| 2026-11-28 | U8 written: `npm test`, lint, type-check, build | 401 of 401 unit tests (384 before, 17 new in `admin-today.test.ts`); lint 0 errors, 5 older warnings; type-check and build pass. No schema change. `npm run test:api` **not run** since this change |
| 2026-11-28 | U8: `tests/api/admin-today.test.ts` alone, local development server, live project, approved by the owner | 13 of 13 on the first run |
| 2026-11-28 | U8: `npm run test:api` (fifteen files, 350 tests) | **350 of 350 in one run**, 948 s. The clean-up that now follows every run reported "nothing was left behind" |
| 2026-11-28 | U8: browser check, local development server, live project, five reports of `test-student1` in different states (two of them put in place directly, to be old and to have no place), approved by the owner | Main page: title "Fault reports"; first sentence "2 emergency reports are not finished."; "Needs action today" with four lines in the right order; cards New 3, Without technician 3, Overdue 2, Waiting for confirmation 4; "Active reports · closed reports are hidden"; no control in any row. Rows read for example "Test Student One · 16 Nov 2026 · waiting 12 days", "Dormitory A, room 204" and "No location". Clicking the Overdue card showed exactly 2 reports. Below 768 px each report is a card; at 360 px nothing overflows; the emergency stands out by a bold title, an icon, a dark border and the filled label. Inside a report: choosing a technician and pressing "Change" sent nothing; "Cancel" left the report unchanged; "Yes, change it" (by keyboard) assigned the technician and the history shows it. Users page: "16 people can sign in.", one "Add user" button that opens the form, cards at 360 px. **Found and corrected:** the confirmation appeared at the top of the column, out of sight after pressing "Change" further down; it now appears directly under the button that was pressed and takes the keyboard focus (checked again at 360 px). Not checked in the browser: changing a status and a priority, the table layout above 768 px after the correction, adding a user, a screen reader |
| 2026-11-28 | U8: clean-up after the browser check | `npm run test:cleanup` removed 5 reports, 11 history rows and 11 notifications of test accounts; 3 messages to the real administrator about the test reports and 5 log entries of test accounts were removed separately. Counts afterwards as before: 6 reports, 6 history rows, 0 notifications, 8 log entries |
| 2026-11-24 | A2: row counts after the runs (read-only) | Same as before the runs: 6 reports, 3 history rows, 2 dormitories, 3 room types, 6 rooms, 7 allocations (all active); 0 notices, listings, reservations, notifications and locks; no row named ACC-TEST or API-TEST; the 4 roomless test residents have no allocation and no room text. 16 accounts and profiles (12 before + the 4 new test residents) |
| 2026-11-24 | A2: browser check of `/admin/accommodation` and the create-user form, signed in as the test administrator, read-only | All four tabs show the migrated data; no sideways scrolling at 360 px; every field has a label. No change was made through the page |
