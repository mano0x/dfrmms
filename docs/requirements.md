# DFRMMS requirements: master list

Every requirement ID used in the project, with its state. Updated after each
module. Written 2026-11-21.

States:

- **Built**: in the code on the working branch and covered by a test.
- **Partly**: something exists, but the requirement as worded is not met; the
  note says what is missing.
- **To build**: nothing exists yet.
- **Not verified**: cannot be shown true or false with the tests that exist.

"Built" here repeats what the brief's appendix states and what the tests on
`main` cover. The "Partly" and "Not verified" notes are my own reading of the
code on 2026-11-21. When a module starts, each of its requirements is checked
again against the code before work begins.

## Functional requirements (core)

| ID | Requirement | State | Module | Note |
|----|-------------|-------|--------|------|
| FR-01 | Sign in with e-mail and password under a chosen role | Built | | |
| FR-02 | Reset a forgotten password through an e-mailed link | Built, delivery not verified | | The domain cannot receive mail and no test has followed a real link. |
| FR-03 | Administrator creates an account with a role and profile | Built | | |
| FR-04 | Administrator edits a profile, deactivates or reactivates an account, triggers a password reset | To build | B7 | |
| FR-05 | User changes own password; a starting password must be changed at first sign-in | To build | B7 | |
| FR-06 | Second factor for administrator and technician accounts | To build | F2 | |
| FR-07 | Resident submits a fault: title, category, classification, description, optional photo | Built | | |
| FR-08 | Resident chooses the location: own room or a shared area | Built, API-tested, pages checked in a browser | B5 | `docs/fault-location.md` |
| FR-09 | Resident edits own report while it is open, unassigned and not triaged | Built | | |
| FR-10 | Resident lists own reports with status, history and target time | Built | | |
| FR-11 | Resident confirms a repair or reports it as not fixed, and rates it | Built | B2 | `docs/repair-confirmation.md`. The module's own API tests pass. |
| FR-12 | Limits on reports and photo uploads per resident in 24 hours | Built and API-tested | B4 | `docs/abuse-limits.md`. 10 reports (20 in all for emergencies) and 20 photos of each kind. |
| FR-13 | Technician sees the reports assigned to them, with overdue marks. **Changed on 2026-12-01 (Phase 5, Step B, FR-TEC-01):** until then a technician also saw all other reports and filtered them by status | Built | | `docs/technician-jobs.md` |
| FR-14 | Technician changes status on assigned reports | Built | B3 changes it | The `assigned` status and the visit code change the transitions. |
| FR-15 | Technician records resolution notes, each kept in the history | Built | | |
| FR-16 | Technician attaches a completion photo | To build | B9 | |
| FR-17 | Administrator searches and filters all reports, paged on the server | Built | A3 | Since 2026-11-25; `docs/platform.md`, section 4. Before:  Search and filters run in the browser over the whole list; no paging. |
| FR-18 | Administrator assigns or unassigns a technician | Built | | |
| FR-19 | Administrator overrides priority with a recorded reason | Built | | |
| FR-20 | Administrator closes, reopens or returns a report | Built | | |
| FR-21 | The system suggests a technician by specialisation and open workload | To build | B9 | |
| FR-22 | Management dashboard | To build | B6 | |
| FR-23 | CSV export of the filtered report list | To build | B6 | |
| FR-24 | Dormitories and rooms are reference data | Built | A2 | FR-24.1 to FR-24.11 below and in `docs/accommodation.md`. |
| FR-25 | Every report change goes to an append-only history in the same transaction | Built | | |
| FR-26 | In-app notifications for fault events | Built | B1 | `docs/fault-notifications.md`. |
| FR-27 | E-mail for selected events | To build | B9 | Only with a mail provider. |
| FR-28 | Daily check of reports past their target | Partly | A3, B6 | The daily job and its protection exist (A3; its API tests are not run yet). The check of overdue reports itself is B6. |
| FR-29 | Security event log | Built | A3 | `docs/platform.md`, section 2. |
| FR-30 | Confidential neighbour notices | Built | | FR-N01 to FR-N15 in `docs/neighbour-notices.md`. |
| FR-31 | Free-item sharing | Built | | FR-F01 to FR-F18 in `docs/free-stuff.md`. |
| FR-32 | Privacy notice | To build | F1 | |
| FR-33 | Anonymise a departed resident and keep the fault history | To build | F1 | |
| FR-34 | Remove old photos and closed reports after a set period | To build | F1 | |

## FR-24 in detail (module A2)

| ID | Requirement | State |
|----|-------------|-------|
| FR-24.1 | An administrator manages dormitories: name, address, coordinates, active | Built |
| FR-24.2 | Room types are data an administrator manages | Built |
| FR-24.3 | An administrator manages rooms: number unique in its dormitory, floor, type, capacity, active | Built |
| FR-24.4 | An administrator allocates a resident to a room from a first day, which may be in the future, with an optional last day | Built |
| FR-24.5 | A resident has at most one allocation at a time | Built |
| FR-24.6 | A room never holds more residents than its capacity on any day, also under simultaneous requests | Built |
| FR-24.7 | A person's dormitory and room are worked out from their allocations and today's date in the dormitory's time zone | Built |
| FR-24.8 | An allocation can be ended or, before it starts, cancelled. A resident without a current allocation reads their own history, sees no dormitory content and creates nothing | Built |
| FR-24.9 | A room's capacity cannot be lowered below the residents already placed | Built |
| FR-24.10 | Existing free-text dormitory and room names are moved to reference data by a repeatable migration with a dry run and a backup | Built; run on 2026-11-24 with a read-back |
| FR-24.11 | Only administrators manage reference data | Built |

## Functional requirements (new modules)

IDs inside each prefix are numbered when the module's first step fixes its
requirements. Until then only the prefix exists.

| Prefix | Module | Idea | Subject | State |
|--------|--------|------|---------|-------|
| FR-N | built | | Neighbour notices (15 requirements) | Built |
| FR-F | built | | Free-item sharing (18 requirements) | Built |
| FR-V | B3 | 2 | Technician visit verification with a one-time code | Built, API-tested, pages checked in a browser. `docs/visit-verification.md` |
| FR-P | C1 | 10 | Profile and community roles | To build |
| FR-I | C2 | 5 | Citizenship and identity documents | To build |
| FR-E | C3 | 6 | Emergency information and helplines | To build |
| FR-R | C4 | 4 | Dormitory rules | To build |
| FR-A | C5 | 11 | Applications for a place | To build |
| FR-G | C6 | 1 | Agreements and residence declaration | To build |
| FR-C | D1, D2 | 3, 12 | Rent, reminders, fines and appeals | To build |
| FR-GU | E1 | 7 | Guests | To build |
| FR-EV | E2 | 8 | Events | To build |
| FR-LO | E3 | 9 | Dormitory location | To build |

## Ease-of-use requirements (add-on of 2026-11-28)

Sent by the owner on 2026-11-28. The proposed module and order are in
`docs/build-plan.md` ("Add-on of 2026-11-28") and wait for the owner's
answers. Nothing here is built.

| ID | Module (proposed) | Requirement | Status |
|----|-------------------|-------------|--------|
| FR-UX-01 | Phase 1 | One sign-in for everyone: e-mail and password only; the server reads the role from the account and opens the right dashboard; one message for a wrong e-mail or password | Built in Phase 1 of the upgrade; unit-tested; server-tested (`tests/api/roles.test.ts`, `tests/api/auth.test.ts`); seen in a browser. `docs/roles.md`. Since 2026-12-02 the first screen asks the server again who is signed in before it sends a visitor on, so a tab that remembers another account cannot go round in a circle (D82; two unit tests; seen in a browser) |
| FR-UX-02 | Phase 1 | The first screen speaks to the student first: "Something broken? Report it in one minute."; staff use the same sign-in box | Built in Phase 1 of the upgrade; unit-tested; seen in a browser in both languages and at 360 px. `docs/roles.md` |
| FR-UX-03 | U1 | Emergency help without signing in: "Emergency? Call 112" and the dormitory's duty numbers; an administrator edits them; the page returns only these numbers and no personal data; only 112 is seeded | To build |
| FR-UX-04 | Phase 1 | Language switch, English and Lithuanian, on every page, starting with the first screen | Partly: the switch is on every page since Phase 1; the first screen, the frame, the warden's page, Help and the status words are in both languages; the bodies of older pages and all server messages are English only. Lithuanian is an unchecked draft. Since 2026-12-01 a text that a language does not have is said in English, or shown as its key, and the page no longer falls over (unit-tested; on the live site since 2026-12-02). `docs/roles.md` |
| FR-UX-05 | U1 | "New here?" page without signing in: how to get a place, where the building is, what to do in the first week; SAMPLE text an administrator edits; links to the application form and the map when they exist | To build |
| FR-UX-06 | U2 | Choose the fault by picture: no heating, no hot water, water leak, no electricity, broken lock or door, internet, pests, other; the icons are the project's own files | To build |
| FR-UX-07 | U2 | "What to do right now" tip after the fault type is chosen; written by administrators; two or three seeded tips marked SAMPLE; the one fixed tip: if you are in danger, leave and call 112 | To build |
| FR-UX-08 | U3 | The resident marks when they are in the room (morning, afternoon, evening, by day); the technician sees it and sets the visit time; the resident is notified; the visit code still applies | To build |
| FR-UX-09 | U4 | First-week checklist that each dormitory can edit (SAMPLE items); the student ticks what is done; only the student sees their own ticks | To build |
| FR-UX-10 | U8 | "Today" screen for administrators: emergencies, new reports, reports without a technician and overdue reports on top, each one click from the filtered list | Built with U8, API-tested, pages checked in a browser. `docs/admin-main-page.md` |
| FR-UX-11 | U5 | Announcements by an administrator for one dormitory or all, with a start and an end time; residents see them on their home page | Covered in a simple form since 2026-12-02 by the notices of the office (FR-NOT-01 to 06). Not checked against every word of this line |
| FR-UX-12 | B10 | An administrator links reports as the same problem as one main report; when the main report changes every linked resident is told; residents never see each other's names | To build |
| FR-UX-13 | B7b | An administrator adds students from a CSV file: preview of what will be created and what is wrong before anything is saved; at most 200 rows; each new student sets their own password at first sign-in; everything in the security event log | To build |
| FR-UX-14 | B9 | Technician phone screen: today's jobs, most urgent first, big buttons; a photo before and after the repair | Partly built on 2026-12-01 (Phase 5, Step B, FR-TEC-01 to FR-TEC-07): the phone screen "My jobs", the jobs that are not closed most urgent first, buttons at least 44 px tall. **Not built:** the photo before and after the repair (FR-16) |
| FR-UX-15 | B6 | Monthly summary an administrator can print: repair times, reports per category, rooms with repeated faults; no names | To build |



### Add-on 2 of 2026-11-28: the first day

| ID | Module (proposed) | Requirement | Status |
|----|-------------------|-------------|--------|
| FR-UX-16 | B7 | Invitation instead of a shared password: the administrator enters name, e-mail and role (for a student also the room); the person gets an e-mail link from Appwrite and sets their own password; "First time here? Set your password" sends a fresh link; the same answer whether or not the address exists; inviting an administrator asks for the inviter's password again and is logged | To build |
| FR-UX-17 | U6 | Setup checklist "Set up your dormitory" with a progress bar until complete; each step says why it matters and links to its page; every tick is worked out from the real data, not stored; only steps whose modules exist are shown | To build |
| FR-UX-18 | U6 | Walk-through "See how it works": a pretend fault from new to fixed, on screen only; nothing is saved and no demo accounts are created | To build |
| FR-UX-19 | U6 | Poster page that prints well on A4: site address in big letters, three steps to report a fault, in English and Lithuanian, and the emergency numbers; a QR code only with the owner's yes | To build |
| FR-UX-20 | U0 | Every empty list says what will appear there and what causes it | Built, API-tested, pages checked in a browser. `docs/plain-words.md` |
| FR-UX-21 | U7 | Welcome cards at first sign-in: report a problem, follow it, confirm it is fixed; shown once, with a skip button, reachable again from Help | To build |
| FR-UX-22 | C1 and later | "Who can see this" notes beside every personal field, taken from the same rules the server enforces; a test shows that note and rule agree | To build |
| FR-UX-23 | U0 | Plain words for every status with what happens next, using the report's real target time; no invented durations; stored status values and routes unchanged | Built, API-tested, pages checked in a browser. `docs/plain-words.md` |
| FR-UX-24 | U0 | Students see "Dormitory office" where the screen says "Administrator" | Built, API-tested, pages checked in a browser. `docs/plain-words.md` |
| FR-UX-25 | U0 | Help page behind "?" on every page: five common questions for each role, and how to reach the office. Until 2026-12-05 every answer was marked SAMPLE. By the owner's order (D87) the mark is gone: an answer says only what the system does, and names a button or a tab by the text the page itself shows. The office's contact details are still not entered, and the page says so | Built, API-tested, pages checked in a browser. `docs/plain-words.md`. The change of 2026-12-05 is unit-tested and was not yet seen in a browser; it is on the branch, not live |



### Add-on 3 of 2026-11-28: the administrator's main page

Built together with FR-UX-10 as module U8.

| ID | Module (proposed) | Requirement | Status |
|----|-------------------|-------------|--------|
| FR-UX-26 | U8 | The administrator's main page leads with what needs action, for example "1 report is overdue" | Built, API-tested, pages checked in a browser. `docs/admin-main-page.md` |
| FR-UX-27 | U8 | Active reports are shown first; closed ones are hidden by default | Built, API-tested, pages checked in a browser. `docs/admin-main-page.md` |
| FR-UX-28 | U8 | Four cards: New, Without technician, Overdue, Waiting for confirmation; clicking a card filters the list | Replaced on 2026-11-30 by six small cards (FR-ADM-06, decision D64). A click still filters the list |
| FR-UX-29 | U8 | The location never shows ".": dormitory and room, or "No location" | Built, API-tested, pages checked in a browser. `docs/admin-main-page.md` |
| FR-UX-30 | U8 | Dates are shown as "28 Nov 2026", with how long the report has been waiting | Built. Since 2026-11-30 (D64) the waiting time is in the panel of the report, under "Submitted", and the list shows when the report is due. `docs/reports-queue.md` |
| FR-UX-31 | U8 | Status and technician are labels in the list; they are changed inside the report, with a confirmation | Built, API-tested, pages checked in a browser. `docs/admin-main-page.md` |
| FR-UX-32 | U8 | Urgent and overdue rows stand out without colour: weight, a filled label or an icon | Built, API-tested, pages checked in a browser. `docs/admin-main-page.md` |
| FR-UX-33 | U8 | Users are in their own section with one "Add user" button | Built, API-tested, pages checked in a browser. `docs/admin-main-page.md` |
| FR-UX-34 | U8 | "Admin console" is renamed "Fault reports"; the role is shown once in the header | Built, API-tested, pages checked in a browser. `docs/admin-main-page.md` |
| FR-UX-35 | U8 | On a phone each report is shown as a card instead of a table row | Built, API-tested, pages checked in a browser. `docs/admin-main-page.md` |
| FR-UX-36 | - | The first screen goes on below the sign-in box as a landing page: how a report goes in three steps, what each of the five roles gets, how personal data is treated, and links to the user manual and the privacy notice. The sign-in box stays first (FR-UX-01). No number, price, address or SAMPLE value | Built on 2026-12-05, unit-tested, seen in a browser at 360 px. On the branch, not on the live site. `docs/public-pages.md` |
| FR-UX-37 | - | A user manual at `/manual`, readable without signing in: a part for everybody and a part for each role, each task as numbered steps. A step names a button or a tab by the text the page itself shows, in the reader's language. A print button; a button on the Help page | Built on 2026-12-05, unit-tested, seen in a browser at 360 px in both languages; the printed page and the button on the Help page were not seen. On the branch, not on the live site. `docs/public-pages.md` |
| FR-UX-38 | - | Every signed-in person has "My profile". The student keeps the page of Phase 3. The technician, the warden, the cleaner and the administrator get `/profile`: their own name, e-mail address, role and dormitory as the server holds them, and the way to a new password, the language, Help, the user manual and the privacy notice. Nothing can be changed there, and the page calls no address of its own | Built and unit-tested on 2026-12-05. **Not yet seen in a browser.** On the branch, not on the live site. `docs/profile.md` |



## Requirements of the upgrade (document of 2026-11-28)

From `docs/dfrmms-upgrade.md`, in the order the owner set on 2026-11-29
(`docs/dfrmms-progress.md`). The IDs of a phase are fixed when it is built.

### Phase 1: foundations

| ID | Requirement | Status |
|----|-------------|--------|
| FR-RO-01 | Five roles: student, technician, administrator, warden and, since 2026-12-02, cleaner (FR-CLN-01; there were four). The role is a label on the account that only the server sets; a role that does not exist is refused | Built, unit-tested and server-tested. `docs/roles.md` |
| FR-RO-02 | A warden runs exactly one dormitory, chosen by an administrator from the dormitories that exist and are in use, and stored on the server; the warden is told it by name; nobody else is given one | Built, unit-tested and server-tested; the field exists in the database since 2026-11-29; seen in a browser. Creating a warden through the form was not tried in a browser |
| FR-RO-03 | After sign-in each role lands on its own first page | Built, unit-tested; seen in a browser for the warden, a student and an administrator |
| FR-RO-04 | A page of another role is refused by the server before it is produced; the visitor is sent to the sign-in box or to their own first page; a signed-in account that asks for another role's page is written to the security event log | Built, unit-tested and server-tested (every role against every role page); seen in a browser; the refusal is in the event log |
| FR-RO-05 | Each role sees only its own tabs; a tab exists only for a page that exists | Built, unit-tested. Since D64 the administrator's tabs include sections that are planned and not built; each has a page, which says so (FR-ADM-04) |
| FR-RO-06 | Until Phase 5 a warden can sign in, see their first page, their own notifications, their own access log and Help, and nothing else: every other server route refuses a warden | Built, unit-tested (every route file is read by a test) and server-tested (23 actions and 2 uploads refused). |
| FR-SET-01 | The values the dormitory may want to change are in one settings file; a value nobody decided is marked SAMPLE and listed; no value is invented for a parked phase; the only telephone number is 112 | Built, unit-tested |
| FR-SEED-01 | Demo data is created only by a separate seed script, with made-up people, that writes nothing unless the command names the project the settings point at, and that never changes or deletes | Built, unit-tested; dry run tried. Never run with the write flag (D56) |

The first screen and the language switch of this phase are FR-UX-01, FR-UX-02
and FR-UX-04 above.

### Phase 2: rooms and beds

Module document: `docs/rooms-and-beds.md`. The database additions of this
phase were made on 2026-11-29.

| ID | Requirement | Status |
|----|-------------|--------|
| FR-BED-01 | Every room has one bed for each place, lettered A, B, C and so on, made by the server and never typed in; a room and its beds are written together; a bed is never deleted, only retired | Built, unit-tested and server-tested; the 12 beds of the existing rooms exist since 2026-11-29 |
| FR-BED-02 | A bed is free, occupied or blocked, worked out from the stays and today's date, never stored; a resident is never hidden by a block | Built, unit-tested; seen in a browser |
| FR-BED-03 | The administrator gives a resident of a room one of its beds by hand, moves them to another, or takes them out; one bed has one resident at a time, also when two requests come together; the change is recorded and the resident is told | Built, unit-tested and server-tested, including two requests at the same moment; seen in a browser |
| FR-BED-04 | A bed with a resident cannot be blocked or retired; a room cannot get fewer places than it has residents | Built, unit-tested and server-tested |
| FR-BED-05 | One bed can be blocked with a reason while the room stays in use; a blocked bed cannot be given | Built, unit-tested and server-tested; seen in a browser |
| FR-BED-06 | Beds, filled, free and percent filled are worked out from the data, for all dormitories, for each one and by room type; a resident without a chosen bed still fills a place | Built, unit-tested and server-tested; the numbers were compared with the real data in a browser |
| FR-BED-07 | A room has a status (available, under repair, closed), own bathroom, own kitchen and a note; a room under repair takes no new resident; no room is deleted | Built, unit-tested and server-tested. Changing a room's details was not tried in a browser |
| FR-BED-08 | Rooms are added one at a time or as a range on one floor; the page shows the beds that will be created; numbers that exist are skipped and left as they are | Built, unit-tested and server-tested; the preview was seen in a browser, the form was not sent there |
| FR-BED-09 | A room where the same kind of fault was reported more than once in 60 days is marked; rooms with an unfinished fault are counted | Built, unit-tested and server-tested. No room of the real data has a repeat fault, so the mark itself was not seen in a browser |
| FR-BED-10 | The list of rooms can be narrowed to a dormitory, a room type and rooms with a free bed, and searched by room number or resident's name | Built, unit-tested; seen in a browser |
| FR-BED-11 | Shared areas with an unfinished or a repeated fault are listed in a table of their own, per dormitory and area | Built, unit-tested and server-tested. The real data has no such area, so the table was seen empty in a browser |
| FR-BED-12 | The whole Rooms page is in English and Lithuanian: also the three older parts (who lives where, dormitories, room types), the notice about rooms made from old room numbers, the kinds of fault and the names of shared areas (`docs/rooms-and-beds.md`, section 11; D79) | Built and unit-tested on 2026-12-02; seen in a browser in Lithuanian. No server code changed, so no server tests were run for it. On the live site since 2026-12-02 |
| FR-BED-13 | Cancelling a coming stay asks its question on the page, in the reader's language; only "Yes, cancel it" sends the request | Built and unit-tested on 2026-12-02. **Not seen in a browser:** the live project has no coming stay. On the live site since 2026-12-02 |
| FR-BED-14 | When a room where somebody lives today is changed to "closed", the form says before saving that closing does not move the residents | Built and unit-tested on 2026-12-02; seen in a browser in Lithuanian. No server code changed, so no server tests were run for it. On the live site since 2026-12-02 |
| FR-BED-12 | The rooms that existed before get their beds from a script that shows its list first, only creates, and gives no resident a bed (D58) | Built; run on 2026-11-29 with the owner's word: 12 beds created for 6 rooms, no resident given a bed |

### The administrator's header and tabs after the prototype (D64, Step 1)

Written on 2026-11-29. No database change. Described in `docs/roles.md`, section 6.

| ID | Requirement | Status |
|----|-------------|--------|
| FR-ADM-01 | The administrator's tabs are Reports queue, Students, Staff, Rooms, Cleaning, Notices, Payments and Statistics, in this order. The tabs of the student, the technician and the warden do not change | Built, unit-tested; seen in a browser |
| FR-ADM-02 | Users, Neighbour notices, Free stuff and Security events are in one "More" menu at the end of the row. It works with mouse, touch and keyboard, and Escape closes it | Built, unit-tested; tried in a browser with mouse and keyboard |
| FR-ADM-03 | The administrator opens the notifications with a bell in the header that says the number of unread ones; the other roles keep their tab | Built, unit-tested; seen in a browser with no unread notification (the number itself was not seen) |
| FR-ADM-04 | A tab whose section is not built opens a page that says "Not built yet", what will be there and its phase, in both languages. The page has no data, no buttons and asks the server for no data; the server checks the role first. One setting hides these tabs | Built, unit-tested; the five pages seen in a browser; the role check of each page server-tested on 2026-11-30 |
| FR-ADM-05 | The administrator's header follows the prototype: a black "Administrator" badge, the name with "All dormitories", "Sign out" in words. The language switch and Help stay; on a phone Help is in the "More" menu | Built, unit-tested; seen in a browser at 1440 px and 360 px |

### The reports queue after the prototype (D64, Step 2)

Written on 2026-11-30. No database change. Module document: `docs/reports-queue.md`.

| ID | Requirement | Status |
|----|-------------|--------|
| FR-ADM-06 | Six small counts in one row above the list: Overdue first and standing out, then Without technician, Emergencies, In progress, Waiting for confirmation, New. The server counts them; a click shows the reports a number counts | Built, unit-tested and server-tested on 2026-11-30; tried in a browser |
| FR-ADM-07 | From 1280 px the chosen report is in a panel beside the list; below that it opens over the page; on a phone each report is a card | Built, unit-tested; tried in a browser at 1440, 1024 and 360 px |
| FR-ADM-08 | The table has the columns Report (with the place under the title), Category, Urgency (with the student's choice), Status, Assigned to and Due. An overdue report stands out by weight, an icon and a word, not by colour | Built, unit-tested; tried in a browser |
| FR-ADM-09 | The list is searched, narrowed to a dormitory, a category and a status, and put in one of three orders (most urgent first, oldest first, newest first), all on the server. It opens with everything that is not closed, the most urgent first | Built, unit-tested and server-tested on 2026-11-30; tried in a browser |
| FR-ADM-10 | The panel shows the report, who reported it (a link to the student's page), whether staff may enter, the due time, and lets an administrator change urgency (with a reason), technician and status; each change asks first. Only what works today is shown | Built, unit-tested; tried in a browser up to the question, not confirmed on real reports |
| FR-ADM-11 | "Assign to" shows beside each technician how many unfinished jobs they have now (assigned and waiting for the visit, or in progress). The server counts them over all reports, for administrators only; the page reads them again after every change (`docs/reports-queue.md`, section 11; D77) | Built, unit-tested and server-tested on 2026-12-02 (75 of 75 with three older files, one run); seen in a browser with the real reports. On the live site since 2026-12-02 |
| FR-ADM-12 | The panel of a report shows the history of its place: how many earlier reports came from the same room or shared area, how many of the same category, and the newest five as short lines without the name of a person. Administrators only | Built, unit-tested and server-tested on 2026-12-02 (75 of 75 with three older files, one run); seen in a browser with the real reports. On the live site since 2026-12-02 |
| FR-ADM-13 | Two more numbers beside the six cards: "Resolved this week" (since Monday 00:00, Vilnius time) and "Average time to fix" (from sent to marked as resolved, over the repairs of the last 30 days). A report sent back as "not fixed", or without the time of its repair, is not counted; with no repair the page says so and shows no number | Built, unit-tested and server-tested on 2026-12-02 (75 of 75 with three older files, one run); seen in a browser with the real reports. On the live site since 2026-12-02 |
| FR-ADM-14 | "Export list": a CSV file of what the filters show, with the columns of the list and nothing about the student who sent a report. Safe to open in Excel (a value that begins with = + - @ is made plain text; every value quoted; UTF-8 mark). Each export is written to the security event log before the file is sent, without the search text. At most 20 exports an hour for one administrator and 2000 reports in one file. Administrators only | Built, unit-tested and server-tested on 2026-12-02 (75 of 75 with three older files, one run); seen in a browser with the real reports. On the live site since 2026-12-02 |

### Phase 3: students and profiles

Module document: `docs/students-and-profiles.md`. The database additions of
this phase were made on 2026-11-30. Its server tests (58) passed on 2026-11-30, alone and in the full run of all eighteen files (473 of 473).

| ID | Requirement | Status |
|----|-------------|--------|
| FR-STU-01 | An administrator has a list of students with student ID, dormitory, room and bed, number of fault reports, state of the account and contract end; it can be searched and narrowed to a dormitory and a state; a line has no telephone number | Built, unit-tested and server-tested on 2026-11-30 |
| FR-STU-02 | A student ID has 3 to 20 characters, is stored in capital letters and is unique | Built, unit-tested and server-tested on 2026-11-30 |
| FR-STU-03 | An administrator adds a student: name, student ID, e-mail address and a starting password; optionally telephone, university, language, room, bed, move-in day and contract end. Nothing else is read from the form; a failure half-way leaves no account behind | Built, unit-tested and server-tested on 2026-11-30 |
| FR-STU-04 | An account whose password was typed by an administrator is marked on the server; until the person has chosen their own password, every route that asks for a role refuses them and every page sends them to the password page (D54) | Built, unit-tested and server-tested on 2026-11-30 |
| FR-STU-05 | A student's page shows personal details, accommodation and access, the student's fault reports and the account, as in the owner's prototype | Built; seen in a browser; server-tested on 2026-11-30 |
| FR-STU-06 | Telephone and emergency contact are stored encrypted. An administrator sees them only after giving a reason; the look is recorded before the answer is given, and the student can read that it happened and why (D61) | Built, unit-tested and server-tested on 2026-11-30 |
| FR-STU-07 | Administrators keep notes about a student. A note is added, never changed or removed; the student does not see them | Built, unit-tested and server-tested on 2026-11-30 |
| FR-STU-08 | An administrator suspends a student's account with a reason, and reactivates it. A suspended account cannot sign in and loses its sessions; room and bed stay | Built, unit-tested and server-tested on 2026-11-30 |
| FR-STU-09 | An administrator sets a new starting password; the student is signed out everywhere and must replace it | Built, unit-tested and server-tested on 2026-11-30 |
| FR-STU-10 | An administrator moves a student to another room: the present stay ends today and the new one starts tomorrow, in one transaction, with a bed if one is chosen | Built, unit-tested and server-tested on 2026-11-30 |
| FR-STU-11 | A student reads their own profile and changes only their telephone, emergency contact and visit preferences. The record is always the caller's own | Built, unit-tested and server-tested on 2026-11-30 |
| FR-STU-12 | A student sees the people in the same room by name, and nothing else about them | Built, unit-tested and server-tested on 2026-11-30 |
| FR-STU-13 | The state of an account (active, suspended, moved out) is worked out from the records and never typed in | Built, unit-tested and server-tested on 2026-11-30 |
| FR-STU-14 | Any signed-in person changes their own password by giving the current one; wrong tries are counted like wrong sign-ins; every session ends afterwards | Built, unit-tested and server-tested on 2026-11-30 |
| FR-STU-15 | An administrator corrects a student's name, student ID and university, and nothing else. A student ID cannot be given twice and cannot be removed. The name is changed in the sign-in account and in the profile together, or in neither. The log records which fields were changed, not their values | Built, unit-tested and server-tested on 2026-12-01 |
| FR-STU-16 | "Message student": an administrator sends one student a short message (5 to 280 characters). The student reads it under Notifications, from "the dormitory office"; the same text is kept on the student's page as an internal note that cannot be changed or removed. Both are saved together. Administrators only; it counts towards the hourly limit for notes (`docs/students-and-profiles.md`, section 13; D78) | Built, unit-tested and server-tested on 2026-12-02 (70 of 70 in the students file, one run); the buttons pressed in a browser with made-up answers. On the live site since 2026-12-02 |
| FR-STU-17 | When the office corrects a student's name, student ID or university, the student is told which of them were corrected, never the old or the new values; nothing is said when nothing changed | Built, unit-tested and server-tested on 2026-12-02 (70 of 70 in the students file, one run); the buttons pressed in a browser with made-up answers. On the live site since 2026-12-02 |

### Phase 4, Step A: the student's report form

Module document: `docs/report-form.md`. Decisions D66 and D68.

| ID | Requirement | Status |
|---|---|---|
| FR-REP-01 | The student sees their reports in numbers in one small row: all, waiting, being repaired, repaired, closed. The four groups add up to the total; the server counts them | Built, unit-tested and server-tested on 2026-12-01 |
| FR-REP-02 | The category starts empty and must be chosen. Cleaning and Pests are categories | Built and unit-tested on 2026-12-01. The two values were added to the database on 2026-12-01. Server-tested the same day |
| FR-REP-03 | The place of a fault is the student's bed area, the whole room, or a shared area with its name. "My bed area" needs a bed that is set; a fault there counts as inside the room | Built and unit-tested on 2026-12-01. The column and the value were added to the database on 2026-12-01. Server-tested the same day |
| FR-REP-04 | "How urgent is it?" offers three cards with everyday examples and the time of the first reaction from the settings file; none is chosen in advance; the form says that staff may change the urgency | Built and unit-tested on 2026-12-01. The times are SAMPLE values and are shown as such |
| FR-REP-05 | Choosing "Emergency" shows a warning with a button that calls the emergency number of the settings file | Built and unit-tested on 2026-12-01; seen in a browser, the button not pressed |
| FR-REP-06 | Beside the form: "What happens next" in four steps, and the student's newest report with its status and what happens next | Built and unit-tested on 2026-12-01 |
| FR-REP-07 | Every word of the form comes from the language files (English and Lithuanian). The form names the first thing that is missing in the reader's language; the server checks everything again | Built and unit-tested on 2026-12-01. The Lithuanian text is a draft. The server's own refusals are English |
| FR-REP-08 | The dormitory, the room and the bed of a report come from the student's stay in the server's records and are never taken from the request | Built, unit-tested and server-tested on 2026-12-01 |
| FR-REP-09 | One report shows its five steps in a row (sent, technician assigned, being repaired, repaired, closed) with the present one marked, without colour. A closed report shows an earlier step as done only when the report carries its trace | Built and unit-tested on 2026-12-01; seen in a browser with made-up reports |
| FR-REP-10 | The student sees the technician's name and the planned time of the visit: the time while it is to come, a note when it is over and work has not started. Every time is written on the dormitory's clock | Built and unit-tested on 2026-12-01. The database additions were made the same day. Server tests not run when it went live (the owner chose to update the live site without them); **first run later on 2026-12-01, with Phase 5, Step B: 22 of 22** (21 in the first run; one test compared the spelling of a date and was corrected) |
| FR-REP-11 | An administrator sets, moves and removes the visit time in the panel of the reports queue, after a question. Only while a technician is named and the repair is not finished; a time that is still to come, at most 60 days ahead; typed in Vilnius time, stored in UTC. The plan ends when the status or the technician changes. The student and the technician are told; the history keeps the change. **Since Phase 5, Step B the technician the report is assigned to sets it too, on "My jobs" (FR-TEC-05)** | Built and unit-tested on 2026-12-01. The database additions were made the same day. Server tests not run when it went live (the owner chose to update the live site without them); **first run later on 2026-12-01, with Phase 5, Step B: 22 of 22** (21 in the first run; one test compared the spelling of a date and was corrected) |
| FR-REP-12 | The student who sent a report and administrators write messages about it. Nobody else reads or writes them (another student gets "not found"). **Since Phase 5 also the warden of the report's dormitory (Step A, FR-WAR-05) and the technician the report is assigned to (Step B, FR-TEC-06); a technician it is not assigned to gets "not found".** A closed report takes no more messages | Built and unit-tested on 2026-12-01. The database additions were made the same day. Server tests not run when it went live (the owner chose to update the live site without them); **first run later on 2026-12-01, with Phase 5, Step B: 22 of 22** (21 in the first run; one test compared the spelling of a date and was corrected) |
| FR-REP-13 | A message is added and never changed or removed. It has at most 1000 characters. A student can send 10 in any 60 minutes, an administrator 60; a refusal is recorded. Message, trace and notification are written together | Built and unit-tested on 2026-12-01. The database additions were made the same day. Server tests not run when it went live (the owner chose to update the live site without them); **first run later on 2026-12-01, with Phase 5, Step B: 22 of 22** (21 in the first run; one test compared the spelling of a date and was corrected) |
| FR-REP-14 | The other side is told that a message came and for which report; the text is never in the notification. What is sent to a page holds no account ID, and a student reads "Dormitory office" in place of an administrator's name. **Since Phase 5, Step B a student's message is also announced to the report's technician, and a technician's own message carries the technician's name for the student (FR-TEC-06)** | Built and unit-tested on 2026-12-01. The database additions were made the same day. Server tests not run when it went live (the owner chose to update the live site without them); **first run later on 2026-12-01, with Phase 5, Step B: 22 of 22** (21 in the first run; one test compared the spelling of a date and was corrected) |
| FR-REP-15 | "My reports", one report, the edit form, the messages, the steps, "Is it fixed?", the visit-code box and the history take every word from the language files (English and Lithuanian), and write dates on the dormitory's clock | Built and unit-tested on 2026-12-01. The Lithuanian text is a draft. The server's refusals and the texts of notifications are English |
| FR-REP-16 | A list shows that a message waits for an answer: the reports queue marks "Student wrote, no answer yet", the student's list "Message from the dormitory office". The mark is sent only to those who may read the messages | Built and unit-tested on 2026-12-01. The database additions were made the same day. Server tests not run when it went live (the owner chose to update the live site without them); **first run later on 2026-12-01, with Phase 5, Step B: 22 of 22** (21 in the first run; one test compared the spelling of a date and was corrected) |
| FR-REP-17 | When a student chooses a shared area on the report form, the form lists the unfinished reports about that area in the student's own dormitory: title, category, status and day. Never who sent a report, its description or its photo. The dormitory comes from the student's stay in the server's records. The form says what other students can see | Built and unit-tested on 2026-12-01; seen in a browser with made-up reports. The new table was added and the server tests passed (19 of 19) on 2026-12-01 |
| FR-REP-18 | "Me too" joins such a report in place of a duplicate: only a student, only for an unfinished report about a shared area of their own dormitory, not their own, once, at most 20 times an hour. A report the student may not know of is answered "not found". A join is never changed or removed | Built and unit-tested on 2026-12-01; seen in a browser with made-up reports. The new table was added and the server tests passed (19 of 19) on 2026-12-01 |
| FR-REP-19 | Students and staff see how many joined a report: a number counted from the data each time, never names. **Since Phase 5, Step B a technician gets the number only for a report assigned to them** | Built and unit-tested on 2026-12-01; seen in a browser with made-up reports. The new table was added and the server tests passed (19 of 19) on 2026-12-01. The number in the administrator's panel was not looked at |
| FR-REP-20 | Everyone who joined is told when the status of the report changes, without anybody's name. "My reports" lists the reports a student joined in the short form; the full report stays closed to them | Built and unit-tested on 2026-12-01; seen in a browser with made-up reports. The new table was added and the server tests passed (19 of 19) on 2026-12-01 |
| FR-REP-21 | An administrator rejects a report as not a fault, only before work on it has started and only with a reason of 5 to 300 characters. The student reads "Rejected" and the reason on the report; the reason is never in a notification; the history keeps it | Built and unit-tested on 2026-12-01; seen in a browser with made-up reports. The database additions were made and the server tests passed (14 of 14) the same day |
| FR-REP-22 | An administrator closes a report only with a reason of 5 to 300 characters, which the student reads on the report. No other change of status needs a reason; a technician still cannot close | Built and unit-tested on 2026-12-01; seen in a browser with made-up reports. The database additions were made and the server tests passed (14 of 14) the same day. Changes what the server accepted before (closing without a reason) |
| FR-REP-23 | Who ended a report is recorded with it: the student (confirmed), the system (no answer in time), an administrator (closed with a reason), or rejected. The student and staff read it. Opening the report again clears it. Only the server writes it | Built and unit-tested on 2026-12-01; seen in a browser with made-up reports. The database additions were made and the server tests passed (14 of 14) the same day |
| FR-REP-24 | A rejected report is a closed report whose ending is "rejected": people read "Rejected" as its status, and every rule for a closed report holds (no messages, no visit, no joining, it counts as closed) | Built and unit-tested on 2026-12-01; seen in a browser with made-up reports. The database additions were made and the server tests passed (14 of 14) the same day |
| FR-WAR-01 | A warden sees the fault reports of the one dormitory they run and of no other. Which dormitory that is, is read by the server from the warden's record for every request. The list and every count are limited to it; a report of another dormitory is "not found" | Built and unit-tested on 2026-12-01; seen in a browser with made-up reports. The database additions were made and the server tests passed (21 of 21) the same day |
| FR-WAR-02 | On a new report of their dormitory the warden says "Checked: a real fault", once. The server stores when and which warden. The student is told. "Checked" is shown as a status and stored as a mark on an open report | Built and unit-tested on 2026-12-01; seen in a browser with made-up reports. The database additions were made and the server tests passed (21 of 21) the same day |
| FR-WAR-03 | The warden rejects a new report of their dormitory as not a fault, with a reason of 5 to 300 characters that the student reads. Not once a technician is assigned | Built and unit-tested on 2026-12-01; seen in a browser with made-up reports. The database additions were made and the server tests passed (21 of 21) the same day |
| FR-WAR-04 | A warden assigns nobody and changes no status, urgency, note or visit time, and sends no report. The administrator assigns a report whether the warden has checked it or not (D72) | Built and unit-tested on 2026-12-01; seen in a browser with made-up reports. The database additions were made and the server tests passed (21 of 21) the same day |
| FR-WAR-05 | The warden reads and writes the messages of reports of their dormitory. A student's message is announced to the administrators and to the wardens of that dormitory. To the student every message of staff reads "Dormitory office" | Built and unit-tested on 2026-12-01; seen in a browser with made-up reports. The database additions were made and the server tests passed (21 of 21) the same day |
| FR-WAR-06 | The administrator's queue and the student see that the warden checked a report | Built and unit-tested on 2026-12-01; seen in a browser with made-up reports. The database additions were made and the server tests passed (21 of 21) the same day |
| FR-WAR-07 | What is sent to a warden holds no account ID of the student or the technician, no telephone number and no e-mail address. The warden's list can be narrowed to the new reports nobody has checked | Built and unit-tested on 2026-12-01; seen in a browser with made-up reports. The database additions were made and the server tests passed (21 of 21) the same day |
| FR-WAR-08 | The warden's page works on a phone, in English and Lithuanian; only a warden opens it; each decision asks before it is sent | Built and unit-tested on 2026-12-01; seen in a browser at desktop width and 360 px. The Lithuanian text is a draft |
| FR-TEC-01 | A technician sees the fault reports assigned to them and no other. The server reads who is signed in; the list and every count are limited to those reports; a report of another technician or of nobody is "not found" for reading (the report, its history, photo, messages, the number who joined) and for every change (`docs/technician-jobs.md`, D74) | Built and unit-tested on 2026-12-01; seen in a browser with made-up jobs. Server tests passed on 2026-12-01 (19 of 19 in the new file; the nine older files changed for the rule passed too, 216 tests in two runs) |
| FR-TEC-02 | "My jobs" shows on top how many of the technician's jobs wait for the visit, are in progress, are done and wait for the student, and are overdue, and how many there are in all. The server counts them. Two views: the jobs that are not closed, most urgent first, and all jobs | Built and unit-tested on 2026-12-01; seen in a browser with made-up jobs. Server tests passed on 2026-12-01 (19 of 19 in the new file; the nine older files changed for the rule passed too, 216 tests in two runs) |
| FR-TEC-03 | A job shows the place, the student's name, the urgency, the description, the photo, whether the technician may enter when the student is out, the student's best time for a visit and the planned visit. The best time is sent only to the technician of the job. A technician is not sent the student's account ID, telephone number or e-mail address | Built and unit-tested on 2026-12-01; seen in a browser with made-up jobs. Server tests passed on 2026-12-01 (19 of 19 in the new file; the nine older files changed for the rule passed too, 216 tests in two runs) |
| FR-TEC-04 | Work on a room starts with the student's 6-digit code as before (D52); the page has no plain "start". "Mark as done" and "Take back for a new visit" first ask. The technician writes what was done (3 to 1000 characters). A technician cannot close a report | Built and unit-tested on 2026-12-01; "Mark as done" seen in a browser with made-up jobs. Server tests passed on 2026-12-01 (19 of 19 in the new file; the nine older files changed for the rule passed too, 216 tests in two runs) |
| FR-TEC-05 | The technician of a report sets, moves and removes the planned time of the visit, within the limits of FR-REP-11, after a question. The student is told; the history keeps the change under the technician's role | Built and unit-tested on 2026-12-01; the fields seen in a browser, no time was set there. Server tests passed on 2026-12-01 (19 of 19 in the new file; the nine older files changed for the rule passed too, 216 tests in two runs) |
| FR-TEC-06 | The technician of a report reads and writes its messages while it is not closed. The technician is told when the student writes; the student is told "The technician wrote to you" and reads the technician's name on that message, and still no name on a message of the office | Built and unit-tested on 2026-12-01; the thread seen in a browser with a made-up message, none was sent. Server tests passed on 2026-12-01 (19 of 19 in the new file; the nine older files changed for the rule passed too, 216 tests in two runs) |
| FR-TEC-07 | "My jobs" is made for a phone, in English and Lithuanian; only a technician opens it; buttons and fields are at least 44 px tall and every field has a visible label | Built and unit-tested on 2026-12-01; seen in a browser at desktop width and 360 px, in both languages. The Lithuanian text is a draft |
| FR-TEC-08 | "Need parts": the technician of a job in progress says what is missing (5 to 300 characters) and gives the day and time of the next visit (a time still to come, at most 60 days ahead). The report then waits for that visit and is shown to everybody as "Waiting for parts"; it is stored as assigned with a mark and the reason. The student is told; the history keeps the reason and the new time. At most 3 times for one report in 24 hours (`docs/technician-parts.md`, D75) | Built and unit-tested on 2026-12-01; seen in a browser with made-up jobs. The database additions were made on 2026-12-01 with the owner's word ("Yes, add them") and read back. Server tests passed on 2026-12-01 (17 of 17 in the new file, in the second run; `docs/technician-parts.md`, section 8) |
| FR-TEC-09 | "Parts arrived": the technician of a job that waits for parts says so; the mark is removed, the visit time stays, the student is told. The wait also ends by itself when the work starts again or the report is closed or unassigned. The next visit starts like every visit: a new code, or a way the report allows | Built and unit-tested on 2026-12-01; not seen in a browser. The database additions were made on 2026-12-01 with the owner's word ("Yes, add them") and read back. Server tests passed on 2026-12-01 (17 of 17 in the new file, in the second run; `docs/technician-parts.md`, section 8) |
| FR-TEC-10 | The student who sent a report about their room can allow the technician to enter without them, on that report, and take it back, while a technician is assigned and work has not started. Nobody else can (D72). Each change first asks, is kept in the history and tells the technician; at most 6 changes for one report in 24 hours. After "nobody was there" the student is told that they can. An entry without the student is recorded and the student is told at once, as before | Built and unit-tested on 2026-12-01; seen in a browser with a made-up report. The database additions were made on 2026-12-01 with the owner's word ("Yes, add them") and read back (one new kind of history entry). Server tests passed on 2026-12-01 (17 of 17 in the new file, in the second run; `docs/technician-parts.md`, section 8) |
| FR-TEC-11 | "Call student" (D73): the technician of a job can see the student's telephone number only when the student chose "by phone" and has a number stored, while the repair is not finished. No report or list carries the number. Each look is written to the security event log before the number is sent, and the student reads it under "Access to your data"; at most 10 looks for one technician in an hour. The student's profile says what "by phone" means | Built and unit-tested on 2026-12-01; seen in a browser with a made-up number. Server tests passed on 2026-12-01 (17 of 17 in the new file, in the second run; `docs/technician-parts.md`, section 8). Needs no database addition |
| FR-TEC-12 | The new boxes (parts, "Call student", the student's switch) are in English and Lithuanian, ask before each change, have visible labels and buttons at least 44 px tall | Built and unit-tested on 2026-12-01; seen in a browser at desktop width and, for the switch, at 360 px, in English only. The Lithuanian text is a draft |
| FR-STF-01 | The page "Staff" lists the technicians and the wardens for an administrator: name, role and work, what they cover, open tasks and availability; technicians first. Nobody else gets the list, and it holds no telephone number (`docs/staff.md`; D80) | Built, unit-tested and server-tested on 2026-12-02 (9 of 9 in the new file); seen in a browser with the real staff, read only. On the live site since 2026-12-02 |
| FR-STF-02 | Open tasks: for a technician the reports assigned to them that wait for the visit or are in progress; for a warden the new reports of their dormitory that are not checked. The five most urgent are shown as short lines without a student | Built, unit-tested and server-tested on 2026-12-02 (9 of 9 in the new file); seen in a browser with the real staff, read only. On the live site since 2026-12-02 |
| FR-STF-03 | An administrator marks a warden or a technician as on leave, or as available again, after a question. The person is told; the change is written to the security event log; doing it twice changes nothing; at most 30 changes an hour for one administrator. Leave does not close the account | Built, unit-tested and server-tested on 2026-12-02 (9 of 9 in the new file); seen in a browser with the real staff, read only. On the live site since 2026-12-02 |
| FR-STF-04 | A person on leave gets no new work: a report cannot be assigned to a technician on leave (the server refuses it; "Assign to" shows them as on leave). Work they already have stays with them until the office gives it to somebody else | Built, unit-tested and server-tested on 2026-12-02 (9 of 9 in the new file); seen in a browser with the real staff, read only. On the live site since 2026-12-02 |
| FR-STF-05 | The Staff page is in English and Lithuanian, shows cards on a phone and a panel on a wide screen, and "+ Add staff member" opens the page that makes staff accounts | Built and unit-tested on 2026-12-02; seen in a browser at desktop width in English. The Lithuanian text is a draft |
| FR-NOT-01 | An administrator publishes a notice of the dormitory office: a title (3 to 120 characters), a message (5 to 1000), a type (planned work, urgent, announcement) and who sees it (all dormitories, or one that the server knows). Nobody else can. At most 20 notices an hour for one administrator (`docs/office-notices.md`; D81) | Built, unit-tested and server-tested on 2026-12-02 (8 of 8 in the new file); seen in a browser with made-up notices. On the live site since 2026-12-02 |
| FR-NOT-02 | The start and the end of a notice are typed on the dormitory's clock. No start means now; no end means until it is removed. The end is after the start and still to come; neither is more than 90 days away | Built, unit-tested and server-tested on 2026-12-02 (8 of 8 in the new file); seen in a browser with made-up notices. On the live site since 2026-12-02 |
| FR-NOT-03 | A notice is scheduled before its start, active from then and ended after its end. The administrator's list shows active notices first, then scheduled, then ended, each with its type, who sees it, its time and who wrote it | Built, unit-tested and server-tested on 2026-12-02 (8 of 8 in the new file); seen in a browser with made-up notices. On the live site since 2026-12-02 |
| FR-NOT-04 | While a notice is active, the students it is for see it as a banner at the top of their fault report page: the notices for all dormitories and for the dormitory of their own allocation, at most three, urgent first, without the author. Wardens and technicians get nothing from this address | Built, unit-tested and server-tested on 2026-12-02 (8 of 8 in the new file); seen in a browser with made-up notices. On the live site since 2026-12-02 |
| FR-NOT-05 | An administrator removes a notice after a question, with a reason (3 to 200 characters). It is hidden from students at once and stays in the database with who removed it, when and why. A notice is never changed in another way and never deleted | Built, unit-tested and server-tested on 2026-12-02 (8 of 8 in the new file); seen in a browser with made-up notices. On the live site since 2026-12-02 |
| FR-NOT-06 | The Notices page follows the prototype (the form on one side, the published notices on the other), in English and Lithuanian; every field has a visible label, buttons and fields are at least 44 px tall, and publishing first asks. The tab opens the real page for the administrator alone | Built and unit-tested on 2026-12-02; seen in a browser in English at 912 px and 360 px. Not seen at 1440 px. The Lithuanian text is a draft |
| FR-STA-01 | The page "Statistics" is for administrators only. A period is chosen from four: this month, last month (months of the dormitory's clock), the last 90 days, all time. Any other period is refused (`docs/statistics.md`; D83) | Built, unit-tested and server-tested on 2026-12-02 (10 of 10 in the new file); seen in a browser with the real reports, read only. On the live site since 2026-12-02 |
| FR-STA-02 | Five numbers for the period: reports received; average time to fix; the share fixed within the target time of the priority; reports the student sent back; the average student rating. A report counts where it was sent, a repair where it was marked as resolved, a rating where it was confirmed. With nothing to count the page says so in words | Built, unit-tested and server-tested on 2026-12-02 (10 of 10 in the new file); seen in a browser with the real reports, read only. On the live site since 2026-12-02 |
| FR-STA-03 | Tables by category (reports, share, average time) and by dormitory (reports, open now, overdue now, average time). Every dormitory has a line. "Open now" and "Overdue" are counted today | Built, unit-tested and server-tested on 2026-12-02 (10 of 10 in the new file); seen in a browser with the real reports, read only. On the live site since 2026-12-02 |
| FR-STA-04 | Technician workload: open jobs today, repairs in the period, their average time, and the average rating, by the technician's present name. The answer names no student and carries no ID of an account or a report | Built, unit-tested and server-tested on 2026-12-02 (10 of 10 in the new file); seen in a browser with the real reports, read only. On the live site since 2026-12-02 |
| FR-STA-05 | Repeat faults: the same place (a room, or a shared area) and the same category more than once in the last 60 days. Rejected reports do not count. The ten places with the most reports are listed | Built, unit-tested and server-tested on 2026-12-02 (10 of 10 in the new file); seen in a browser with the real reports, read only. On the live site since 2026-12-02 |
| FR-STA-06 | "Export report" saves the numbers and the tables of the chosen period as one file, in the reader's language, safe to open in a spreadsheet program. Every export is written to the security event log before the file is returned; at most 20 an hour for one administrator | Built, unit-tested and server-tested on 2026-12-02 (10 of 10 in the new file); seen in a browser with the real reports, read only. On the live site since 2026-12-02 |
| FR-STA-07 | The Statistics page follows the prototype (a period and "Export report", five numbers, three tables, the repeat faults), with numbers and tables and no chart, in English and Lithuanian. The period has a visible label; tables have column and row headings; the repeat faults stand out by a black border, not a colour | Built and unit-tested on 2026-12-02; seen in a browser in English and Lithuanian at 912 px and 360 px. Not seen at 1440 px. The Lithuanian text is a draft |
| FR-CLN-01 | A fifth role, the cleaner: an administrator makes the account on the Users page; a cleaner signs in to "My rounds" and is refused by every other page and address except those of every signed-in person (`docs/cleaning.md`; D84) | Built, unit-tested and server-tested on 2026-12-02 (10 of 10 in the new file); seen in a browser with made-up rounds. On the live site since 2026-12-02 |
| FR-CLN-02 | An administrator adds a cleaning area (dormitory, kind, name, days, planned time, cleaner), changes its name, days, time and cleaner, and removes it with a reason; each first asks. The dormitory and the cleaner must be ones the server knows. A removed area stays in the database. Every change is written to the security event log; at most 60 an hour | Built, unit-tested and server-tested on 2026-12-02 (10 of 10 in the new file); seen in a browser with made-up rounds. On the live site since 2026-12-02 |
| FR-CLN-03 | The weekly schedule: an area is cleaned on the days of the week chosen for it, at its planned time on the dormitory's clock, and has a round on each of those days | Built, unit-tested and server-tested on 2026-12-02 (10 of 10 in the new file); seen in a browser with made-up rounds. On the live site since 2026-12-02 |
| FR-CLN-04 | Today's rounds for the administrator, all dormitories, with four numbers: cleaned, still due, late (not marked one hour after the planned time) and "could not clean". A round is stored only when it is marked | Built, unit-tested and server-tested on 2026-12-02 (10 of 10 in the new file); seen in a browser with made-up rounds. On the live site since 2026-12-02 |
| FR-CLN-05 | A cleaner sees only today's rounds of their own areas and marks one as done, after a question, once. The cleaner and the day come from the server. An area that is not theirs is "not found"; a second mark is refused | Built, unit-tested and server-tested on 2026-12-02 (10 of 10 in the new file); seen in a browser with made-up rounds. On the live site since 2026-12-02 |
| FR-CLN-06 | "Could not clean": the cleaner says what is wrong and why (5 to 300 characters). The mark and a fault report about that shared area of that dormitory are written in one transaction; the place comes from the stored area | Built, unit-tested and server-tested on 2026-12-02 (10 of 10 in the new file); seen in a browser with made-up rounds. On the live site since 2026-12-02 |
| FR-CLN-07 | The Cleaning page follows the prototype (numbers, today's rounds, weekly schedule, "+ Add area"); "My rounds" is made for a phone. Both are in English and Lithuanian; every field has a visible label and buttons are at least 44 px tall | Built and unit-tested on 2026-12-02; seen in a browser in English at desktop width and at 360 px, with made-up rounds. The Lithuanian text is a draft. The Help page has five questions for the cleaner since 2026-12-04 (on the branch; before that it had none) |
| FR-PAY-01 | The monthly rent of each room type and the day it is due are in the settings file, in whole cents, marked SAMPLE until the owner sets real amounts. A rent agreed for one stay is used instead. A room type without a rent gets no charge. Money is whole cents everywhere (`docs/payments.md`; D85) | Built, unit-tested and server-tested on 2026-12-02 (7 of 7 in the new file); the administrator's page seen in a browser with the real December charges and with made-up ones. On the live site since 2026-12-02 |
| FR-PAY-02 | "Create charges" makes one rent charge for each student who has a room in the chosen month, after a question. The server decides who and how much; the request names only the month. A student has at most one charge for a month: pressing it again creates nothing twice. Only for the present month and the eleven before it | Built, unit-tested and server-tested on 2026-12-02 (7 of 7 in the new file); the administrator's page seen in a browser with the real December charges and with made-up ones. On the live site since 2026-12-02 |
| FR-PAY-03 | The administrator's Payments page shows one month: the sums expected, received, still to come and overdue, and each student's charge as due, overdue (after the due day) or paid | Built, unit-tested and server-tested on 2026-12-02 (7 of 7 in the new file); the administrator's page seen in a browser with the real December charges and with made-up ones. On the live site since 2026-12-02 |
| FR-PAY-04 | An administrator marks a charge as paid, after a question, and can take the mark back with a reason. Each mark stores who and when and is written to the security event log in the same transaction. A charge is never deleted and its amount is never changed | Built, unit-tested and server-tested on 2026-12-02 (7 of 7 in the new file); the administrator's page seen in a browser with the real December charges and with made-up ones. On the live site since 2026-12-02 |
| FR-PAY-05 | A student sees their own charges: what is to pay, until when, and what is marked as paid. Nobody else's, no ID, and the page has no button and no field | Built, unit-tested and server-tested on 2026-12-02 (7 of 7 in the new file). The student's page was not seen in a browser. On the live site since 2026-12-02 |
| FR-PAY-06 | Tracking only: no money moves through the system; no deposits, deductions, refunds or bank details. The pages are in English and Lithuanian; the amounts are said to be SAMPLE on the page | Built and unit-tested on 2026-12-02; the administrator's page seen in a browser in English at desktop width and at 360 px. The Lithuanian text is a draft |

## Security requirements

| ID | Requirement | State | Module | Note |
|----|-------------|-------|--------|------|
| SEC-01 | Authentication by e-mail and password; no passwords stored by the application; one message for unknown address and wrong password | Built | | |
| SEC-02 | Brute-force protection that an attacker cannot turn against the account owner; a limit per network address | Partly | B7 | Failures are counted per e-mail address only, so anyone can lock a known account; no limit per network address. |
| SEC-03 | Session secret only in an httpOnly, Secure, SameSite=Strict cookie; revoked at sign-out | Built | | |
| SEC-04 | Identity, role and object checks on the server for every route | Built for the routes that exist | every module | Checked again for each new route. Since 2026-11-28 a failure to reach the identity service is answered "try again" (503) and logged, not "not signed in" (`docs/platform.md`, section 9a). |
| SEC-05 | Tables and buckets grant the browser nothing | Built | B4 | The last leftover, a create permission for the `student` label on the bucket `dormitory-fault-photos`, was removed on 2026-11-28 with the owner's approval (D40); both buckets were read back with no permissions. An API test checks it. |
| SEC-06 | Requests that change data must come from this site's origin | Built | | |
| SEC-07 | Schema validation and size limits on the server | Built for the routes that exist | every module | |
| SEC-08 | Uploads checked by content, size-limited, private, served through an authorised route, metadata removed on the server | Built and API-tested | B4 | Every upload is decoded and written anew on the server (`lib/server/image.ts`); unit tests show that a GPS position, a device and a name in the EXIF data are gone. |
| SEC-09 | Security headers; a content policy without inline scripts | Partly | B8 | Headers are set; the policy allows inline scripts and styles. |
| SEC-10 | Append-only histories written with the change | Built | | |
| SEC-11 | Security events recorded and readable by administrators | Built | A3 | The network address is stored as a keyed hash only. |
| SEC-12 | A notice never reveals its sender; a lookup needs a reason and is logged | Built | A3 | The lookup is also in the event log, written with the lookup itself, and the sender can read that it happened. |
| SEC-13 | Abuse limits on every create route | Partly | A3, B4 | Notices and listings: the limit now holds under simultaneous requests (A3, API-tested); dormitories, room types, rooms and allocations have an hourly limit shared by all administrators (unit-tested, not tested through the API); reports and photo uploads: limited since B4 (`docs/abuse-limits.md`), visit codes and "no access" since B3. Earlier note: reports, photos and account creation have none. Phase 3 of the upgrade: adding a student, staff notes and looks at a student's contact details have hourly limits, and a move counts as a new stay (unit-tested; the limit on looks is server-tested). Still without a limit: creating an account on the page "Users". |
| SEC-14 | Generic error messages; no internal detail leaves the server | Built | | |
| SEC-15 | Secrets only in server settings; dependency audit and secret scan in CI | Built | A1 | CI first ran on 2026-11-21; both jobs succeeded. The audit step fails on high or critical advisories only. On 2026-12-02 the audit step failed once, on a critical advisory in a development tool; it was fixed the same day (note below this table). |
| SEC-16 | A deactivated account cannot sign in and loses its sessions; starting passwords must be changed | Built for students, server-tested on 2026-11-30 | B7, Phase 3 of the upgrade | An administrator suspends a student: sign-in is blocked and every session ends (FR-STU-08). A password typed by an administrator must be replaced before anything else works, for every role (FR-STU-04). Not built: suspending a technician, a warden or an administrator in the application. |
| SEC-17 | Minimal personal data in responses; privacy notice; retention and erasure; processing in the EU | Partly | F1 | Responses are minimal and Appwrite runs in Frankfurt. Since 2026-12-05 there is a **draft** of the privacy notice at `/privacy` (on the branch, not live): it states what the system stores and who reads it, says that no lawyer has checked it, and marks as SAMPLE who is responsible, the retention periods and how to make a request. Retention and erasure do not exist. `docs/public-pages.md` |
| SEC-18 | Second factor for staff | To build | F2 | |
| SEC-19 | Sensitive fields are encrypted with authenticated encryption, bound to their record; keys can be replaced without losing older values | Built; first used in Phase 3 of the upgrade | A3 | Added on 2026-11-24: the brief asks for this in its section on sensitive data but gave it no ID. Unit-tested in `tests/unit/platform.test.ts`. Since Phase 3 a student's telephone and emergency contact are stored this way (FR-STU-06; server-tested on 2026-11-30). |

### Dependency audit: the advisory of 2026-12-02 (SEC-15)

- **What failed.** The CI step "Dependency audit" (`npm audit --audit-level=high`). It reported one
  advisory: `cross-spawn` 7.0.0 to 7.0.6, severity critical, GHSA-ghv9-86vm-4v8m, "Command injection on
  Windows when spawning batch files" (the title as `npm audit` shows it; the advisory page was not read).
- **Where the package comes from.** One place: ESLint 9.39.4, the lint tool, which is a development
  dependency (`npm ls cross-spawn`). The project's own code does not use `cross-spawn`.
- **Does it run on the live site?** No. ESLint runs when a developer or the CI checks the code. The
  audit of the packages that run on the live site (`npm audit --omit=dev`) found 0 vulnerabilities
  before the fix.
- **The fix.** `npm audit fix`, without `--force`. It changed one package, `cross-spawn` 7.0.6 to
  7.1.2, in three lines of `package-lock.json`. `package.json` and every other package stayed as they
  were.
- **After the fix.** `npm audit`: 0 vulnerabilities. `npm run lint`, `npx tsc --noEmit`, `npm test`
  (1014 of 1014 in 44 files) and `npm run build` pass.
- **Why it matters although it is only a tool.** The code is written on a Windows computer, and the
  lint tool runs there. A weakness in a tool can harm the developer's computer and what is built on it.
  That is why the audit step also looks at development tools.

## Quality requirements

| ID | Requirement | State | Module | Note |
|----|-------------|-------|--------|------|
| NFR-01 | A page of 25 rows is answered within 1 second at the 95th percentile with 5,000 reports stored | Not verified | A3, B6 | Needs paging first, then a measurement with generated data in a test project. |
| NFR-02 | A first-time resident submits a report in under 2 minutes | Not verified | F5 | Needs a small test with people; cannot be shown by code. |
| NFR-03 | Key flows work by keyboard and meet WCAG 2.2 level AA for contrast and labels | Not verified | F4 | Since Phase 1 of the upgrade a unit test checks that every text colour has a contrast of at least 4.5 to 1 on every background of the design (the grey text was darkened for this). Keyboard use and labels are not verified page by page. |
| NFR-04 | Current Chrome, Firefox, Safari and Edge; usable at 360 px wide | Not verified | each module | Checked so far only in a Chromium browser. Since Phase 1 of the upgrade the shared buttons, fields, tabs and language buttons are at least 44 px tall (unit test on the shared styles); the frame was looked at at 360 px. |
| NFR-05 | A change and its history are atomic; of simultaneous reservations exactly one succeeds | Built | | |
| NFR-06 | Rules in pure modules with unit tests; lint, type-check and tests pass in CI | Built | A1 | CI runs lint, type-check, unit tests and build on every push. The API tests are not part of CI. |
| NFR-07 | Lists are paged and filtered on the server | Built for fault reports and the event log | A3 | Notices, free items, users and allocations are still read whole (up to 500 rows). |
| NFR-08 | Data can be exported and restored with a documented script | Partly | **no module in the brief** | Since 2026-12-05: `npm run backup:export`, a read-only export of every table and of the accounts without password hashes (`scripts/backup-export.mjs`, 5 unit tests). **Not run yet; it waits for the owner's word. Restore is not built.** Open decision O12. `docs/public-pages.md` |
| NFR-09 | Interface in English, Lithuanian as an option | Partly | A3, F3 | Since Phase 1 of the upgrade: a language switch on every page; the first screen, the frame, the warden's page, Help and the status words in both languages. The bodies of older pages and all server messages are English only. The Lithuanian text is an unchecked draft (D44). |
| NFR-10 | A report that cannot be read from the database is answered "try again" (503), not "not found". Only a report that does not exist, or that the caller may not see, is "not found" | Built | Phase 5, Step C | `readFailure` in `lib/queue-extras.ts`; unit-tested. The server tests show that a missing report is still "not found"; a failing database cannot be produced in a test |
