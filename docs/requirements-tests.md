# Requirements and their tests

**This file is written by a script. Do not edit it by hand.** Write it again
with `npm run trace` after a requirement or a test changes; a unit test
fails while it is out of date.

How a requirement is linked to its tests: the title of a test begins with
the identifier of the requirement it checks, for example `FR-REP-25: the
page names who reads the messages`. The script
`scripts/requirements-tests.mjs` reads every requirement of
`docs/requirements.md` and the title of every test in `tests/unit` (unit
tests) and `tests/api` (server tests). It runs no test: whether the tests
pass, and when they were last run, is written in `docs/limitations.md`,
section 1. To list the tests of one requirement: `npm run trace -- FR-REP-25`.

## 1. In numbers

- Requirements with a number: **329**. A test carries the identifier of **297** of them; **32** have no test with their identifier.
- Tests: **2564**. Unit tests: 1663 in 88 files, 1533 with an identifier in the title. Server tests: 901 in 55 files, 769 with an identifier.
- 11 tests carry two identifiers and are counted for both requirements.
- Identifiers in titles that the requirements file does not hold: none.

| State | Requirements | With a test of their identifier | Without |
|---|---|---|---|
| Built | 304 | 284 | 20 |
| Partly | 15 | 10 | 5 |
| To build | 4 | 0 | 4 |
| Not verified | 5 | 2 | 3 |
| Replaced | 1 | 1 | 0 |
| **All** | **329** | **297** | **32** |

Built requirements without a test of their identifier (20): FR-01, FR-03, FR-05, FR-15, FR-16, FR-19, FR-22, FR-23, FR-24, FR-30, FR-31, FR-UX-11, FR-UX-33, FR-UX-34, FR-UX-35, FR-BED-15, SEC-01, SEC-03, SEC-10, NFR-05.
What this means is said in section 5.

## 2. Every requirement

In the order of `docs/requirements.md`. The requirement is shortened; its
full text and the note on its state are in that file.

| ID | Requirement | State | Unit tests | Server tests | Test files |
|---|---|---|---|---|---|
| FR-01 | Sign in with e-mail and password under a chosen role | Built | 0 | 0 | – |
| FR-02 | Reset a forgotten password through an e-mailed link | Not verified | 0 | 0 | – |
| FR-03 | Administrator creates an account with a role and profile | Built | 0 | 0 | – |
| FR-04 | Administrator edits a profile, deactivates or reactivates an account, triggers a password reset | Partly | 0 | 0 | – |
| FR-05 | User changes own password; a starting password must be changed at first sign-in | Built | 0 | 0 | – |
| FR-06 | Second step at sign-in for staff accounts (administrator, technician, warden, cleaner): after the password, a … | Built | 6 | 5 | second-step (6 unit, 5 server) |
| FR-07 | Resident submits a fault: title, category, classification, description, optional photo | Built | 0 | 1 | workflow (1 server) |
| FR-08 | Resident chooses the location: own room or a shared area | Built | 6 | 2 | fault-location (6 unit, 2 server) |
| FR-09 | Resident edits own report while it is open, unassigned and not triaged | Built | 0 | 1 | fault-location (1 server) |
| FR-10 | Resident lists own reports with status, history and target time | Built | 0 | 1 | report-list (1 server) |
| FR-11 | Resident confirms a repair or reports it as not fixed, and rates it | Built | 19 | 15 | confirmation (15 unit, 12 server); report-notifications (4 unit); workflow (3 server) |
| FR-12 | Limits on reports and photo uploads per resident in 24 hours | Built | 6 | 6 | abuse-limits (6 unit, 6 server) |
| FR-13 | Technician sees the reports assigned to them, with overdue marks. Changed on 2026-12-01 (Phase 5, Step B, … | Built | 0 | 2 | report-list (2 server) |
| FR-14 | Technician changes status on assigned reports | Built | 6 | 1 | access (3 unit); maintenance (3 unit); workflow (1 server) |
| FR-15 | Technician records resolution notes, each kept in the history | Built | 0 | 0 | – |
| FR-16 | Technician attaches a completion photo | Built | 0 | 0 | – |
| FR-17 | Administrator searches and filters all reports, paged on the server | Built | 3 | 6 | platform (3 unit); report-list (6 server) |
| FR-18 | Administrator assigns or unassigns a technician | Built | 3 | 3 | maintenance (3 unit); report-list (1 server); visits (1 server); workflow (1 server) |
| FR-19 | Administrator overrides priority with a recorded reason | Built | 0 | 0 | – |
| FR-20 | Administrator closes, reopens or returns a report | Built | 4 | 0 | access (1 unit); maintenance (3 unit) |
| FR-21 | The system suggests a technician by specialisation and open workload | Partly | 0 | 0 | – |
| FR-22 | Management dashboard | Built | 0 | 0 | – |
| FR-23 | CSV export of the filtered report list | Built | 0 | 0 | – |
| FR-24 | Dormitories and rooms are reference data | Built | 0 | 0 | – |
| FR-25 | Every report change goes to an append-only history in the same transaction | Built | 0 | 4 | confirmation (2 server); visits (1 server); workflow (1 server) |
| FR-26 | In-app notifications for fault events | Built | 12 | 16 | report-notifications (12 unit, 9 server); confirmation (3 server); fault-location (2 server); visits (2 server) |
| FR-27 | E-mail for selected events | To build | 0 | 0 | – |
| FR-28 | Daily check of reports past their target | Partly | 1 | 7 | platform (1 unit); abuse-limits (1 server); confirmation (2 server); jobs (3 server); visits (1 server) |
| FR-29 | Security event log | Built | 6 | 12 | platform (6 unit); events (7 server); jobs (2 server); limits (2 server); retention (1 server) |
| FR-30 | Confidential neighbour notices | Built | 0 | 0 | – |
| FR-31 | Free-item sharing | Built | 0 | 0 | – |
| FR-32 | Privacy notice | Partly | 2 | 0 | public-pages (2 unit) |
| FR-33 | Anonymise a departed resident and keep the fault history | Built | 3 | 0 | retention (3 unit) |
| FR-34 | Remove old photos and closed reports after a set period | Partly | 10 | 0 | retention (10 unit) |
| FR-24.1 | An administrator manages dormitories: name, address, coordinates, active | Built | 2 | 5 | accommodation (2 unit, 5 server) |
| FR-24.2 | Room types are data an administrator manages | Built | 1 | 1 | accommodation (1 unit, 1 server) |
| FR-24.3 | An administrator manages rooms: number unique in its dormitory, floor, type, capacity, active | Built | 4 | 5 | accommodation (4 unit, 5 server) |
| FR-24.4 | An administrator allocates a resident to a room from a first day, which may be in the future, with an … | Built | 6 | 7 | accommodation (6 unit, 7 server) |
| FR-24.5 | A resident has at most one allocation at a time | Built | 2 | 2 | accommodation (2 unit, 2 server) |
| FR-24.6 | A room never holds more residents than its capacity on any day, also under simultaneous requests | Built | 11 | 4 | accommodation (11 unit, 4 server) |
| FR-24.7 | A person's dormitory and room are worked out from their allocations and today's date in the dormitory's time … | Built | 7 | 8 | accommodation (5 unit, 8 server); neighbour (1 unit); sharing (1 unit) |
| FR-24.8 | An allocation can be ended or, before it starts, cancelled. A resident without a current allocation reads … | Built | 5 | 7 | accommodation (4 unit, 7 server); sharing (1 unit) |
| FR-24.9 | A room's capacity cannot be lowered below the residents already placed | Built | 1 | 1 | accommodation (1 unit, 1 server) |
| FR-24.10 | Existing free-text dormitory and room names are moved to reference data by a repeatable migration with a dry … | Built | 19 | 0 | accommodation-migration (19 unit) |
| FR-24.11 | Only administrators manage reference data | Built | 1 | 2 | accommodation (1 unit, 2 server) |
| FR-UX-01 | One sign-in for everyone: e-mail and password only; the server reads the role from the account and opens the … | Built | 7 | 5 | auth-rules (2 unit); locale (5 unit); auth (2 server); roles (3 server) |
| FR-UX-02 | The first screen speaks to the student first: "Something broken? Report it in one minute."; staff use the … | Built | 2 | 0 | locale (2 unit) |
| FR-UX-03 | Emergency help without signing in: "Emergency? Call 112" and the dormitory's duty numbers; an administrator … | Built | 13 | 3 | emergency (13 unit, 3 server) |
| FR-UX-04 | Language switch, English and Lithuanian, on every page, starting with the first screen | Partly | 17 | 0 | applications-pages (1 unit); ask-again (1 unit); guests (1 unit); incidents (1 unit); keys (1 unit); locale (7 unit); move-out (1 unit); office-times (1 unit); paid-claim (1 unit); profile-page (1 unit); public-pages (1 unit) |
| FR-UX-05 | "New here?" (/new-here) without signing in: how to get a place, and for each dormitory in use its name, … | Built | 2 | 1 | onboarding (2 unit, 1 server) |
| FR-UX-06 | Choose the fault by picture: no heating, no hot water, water leak, no electricity, broken lock or door, … | To build | 0 | 0 | – |
| FR-UX-07 | "What to do right now" tip after the fault type is chosen; written by administrators; two or three seeded … | To build | 0 | 0 | – |
| FR-UX-08 | The resident marks when they are in the room (morning, afternoon, evening, by day); the technician sees it … | Built | 4 | 2 | partly-profile (4 unit); partly (2 server) |
| FR-UX-09 | First-week checklist: an administrator writes the items of a dormitory as a versioned dormitory text (one per … | Built | 2 | 1 | onboarding (2 unit, 1 server) |
| FR-UX-10 | "Today" screen for administrators: emergencies, new reports, reports without a technician and overdue reports … | Built | 3 | 2 | admin-today (3 unit, 2 server) |
| FR-UX-11 | Announcements by an administrator for one dormitory or all, with a start and an end time; residents see them … | Built | 0 | 0 | – |
| FR-UX-12 | An administrator links reports as the same problem as one main report; when the main report changes every … | Built | 4 | 1 | partly-profile (4 unit); duplicates (1 server) |
| FR-UX-13 | An administrator adds students from a CSV file ("Add from a file" on the Students page): a first line of … | Built | 5 | 3 | student-import (5 unit, 3 server) |
| FR-UX-14 | Technician phone screen: today's jobs, most urgent first, big buttons; a photo before and after the repair | Partly | 0 | 0 | – |
| FR-UX-15 | Monthly summary an administrator can print: repair times, reports per category, rooms with repeated faults; … | Built | 6 | 1 | poster (6 unit); emergency (1 server) |
| FR-UX-16 | Invitation instead of a shared password, for students: "Add student" offers "Send an invitation e-mail … | Built | 3 | 2 | student-import (3 unit, 2 server) |
| FR-UX-17 | Setup checklist "Set up your dormitory" with a progress bar until complete; each step says why it matters and … | To build | 0 | 0 | – |
| FR-UX-18 | Walk-through "See how it works" (/how-it-works, public): a pretend fault, "The kitchen tap drips", in five … | Built | 2 | 1 | onboarding (2 unit, 1 server) |
| FR-UX-19 | Poster page that prints well on A4: site address in big letters, three steps to report a fault, in English … | Built | 6 | 1 | poster (6 unit); emergency (1 server) |
| FR-UX-20 | Every empty list says what will appear there and what causes it | Built | 1 | 0 | plain-words (1 unit) |
| FR-UX-21 | Welcome cards at a student's first sign-in: report a problem, follow it, confirm it is fixed. "Done" or … | Built | 1 | 1 | onboarding (1 unit, 1 server) |
| FR-UX-22 | "Who can see this" notes beside every personal field, taken from the same rules the server enforces; a test … | Partly | 0 | 0 | – |
| FR-UX-23 | Plain words for every status with what happens next, using the report's real target time; no invented … | Built | 15 | 0 | plain-words (15 unit) |
| FR-UX-24 | Students see "Dormitory office" where the screen says "Administrator" | Built | 4 | 0 | plain-words (4 unit) |
| FR-UX-25 | Help page behind "?" on every page: five common questions for each role, and how to reach the office. Until … | Built | 6 | 0 | plain-words (6 unit) |
| FR-UX-26 | The administrator's main page leads with what needs action, for example "1 report is overdue" | Built | 4 | 0 | admin-today (4 unit) |
| FR-UX-27 | Active reports are shown first; closed ones are hidden by default | Built | 3 | 2 | admin-today (2 unit, 2 server); reports-queue (1 unit) |
| FR-UX-28 | Four cards: New, Without technician, Overdue, Waiting for confirmation; clicking a card filters the list | Replaced | 2 | 5 | admin-today (2 unit, 5 server) |
| FR-UX-29 | The location never shows ".": dormitory and room, or "No location" | Built | 2 | 0 | admin-today (2 unit) |
| FR-UX-30 | Dates are shown as "28 Nov 2026", with how long the report has been waiting | Built | 4 | 0 | admin-today (4 unit) |
| FR-UX-31 | Status and technician are labels in the list; they are changed inside the report, with a confirmation | Built | 1 | 0 | reports-queue (1 unit) |
| FR-UX-32 | Urgent and overdue rows stand out without colour: weight, a filled label or an icon | Built | 2 | 0 | admin-today (2 unit) |
| FR-UX-33 | Users are in their own section with one "Add user" button | Built | 0 | 0 | – |
| FR-UX-34 | "Admin console" is renamed "Fault reports"; the role is shown once in the header | Built | 0 | 0 | – |
| FR-UX-35 | On a phone each report is shown as a card instead of a table row | Built | 0 | 0 | – |
| FR-UX-36 | The first screen goes on below the sign-in box as a landing page: how a report goes in three steps, what each … | Built | 4 | 0 | public-pages (4 unit) |
| FR-UX-37 | A user manual at /manual, readable without signing in: a part for everybody and a part for each role, each … | Built | 11 | 0 | public-pages (7 unit); user-guides (4 unit) |
| FR-UX-38 | Every signed-in person has "My profile". The student keeps the page of Phase 3. The technician, the warden, … | Built | 4 | 0 | profile-page (4 unit) |
| FR-UX-39 | On every page, whatever does an action looks like a button: a border or a filled background, at least 44 px … | Built | 9 | 0 | applications-pages (1 unit); buttons (8 unit) |
| FR-UX-40 | The student is told plainly when and where the one-time visit code is made: a note on the student's first … | Built | 4 | 0 | visit (4 unit) |
| FR-RO-01 | Five roles: student, technician, administrator, warden and, since 2026-12-02, cleaner (FR-CLN-01; there were … | Built | 4 | 0 | roles (4 unit) |
| FR-RO-02 | A warden runs exactly one dormitory, chosen by an administrator from the dormitories that exist and are in … | Built | 3 | 6 | roles (3 unit, 6 server) |
| FR-RO-03 | After sign-in each role lands on its own first page | Built | 2 | 0 | roles (2 unit) |
| FR-RO-04 | A page of another role is refused by the server before it is produced; the visitor is sent to the sign-in box … | Built | 10 | 9 | roles (9 unit, 6 server); user-guides (1 unit); report-form (1 server); students (2 server) |
| FR-RO-05 | Each role sees only its own tabs; a tab exists only for a page that exists | Built | 6 | 0 | roles (6 unit) |
| FR-RO-06 | Until Phase 5 a warden can sign in, see their first page, their own notifications, their own access log and … | Built | 4 | 3 | roles (4 unit, 3 server) |
| FR-SET-01 | The values the dormitory may want to change are in one settings file; a value no dormitory has confirmed is … | Built | 10 | 0 | settings (10 unit) |
| FR-SET-02 | One command lists which real details of the dormitory are still not entered (address, office times and duty … | Built | 8 | 0 | details (8 unit) |
| FR-SEED-01 | Demo data is created only by a separate seed script, with made-up people, that writes nothing unless the … | Built | 10 | 0 | seed (10 unit) |
| FR-BED-01 | Every room has one bed for each place, lettered A, B, C and so on, made by the server and never typed in; a … | Built | 9 | 3 | beds (9 unit, 3 server) |
| FR-BED-02 | A bed is free, occupied or blocked, worked out from the stays and today's date, never stored; a resident is … | Built | 5 | 0 | beds (5 unit) |
| FR-BED-03 | The administrator gives a resident of a room one of its beds by hand, moves them to another, or takes them … | Built | 6 | 7 | beds (6 unit, 7 server) |
| FR-BED-04 | A bed with a resident cannot be blocked or retired; a room cannot get fewer places than it has residents | Built | 3 | 4 | beds (3 unit, 3 server); students (1 server) |
| FR-BED-05 | One bed can be blocked with a reason while the room stays in use; a blocked bed cannot be given | Built | 3 | 3 | beds (3 unit, 3 server) |
| FR-BED-06 | Beds, filled, free and percent filled are worked out from the data, for all dormitories, for each one and by … | Built | 9 | 2 | beds (9 unit, 2 server) |
| FR-BED-07 | A room has a status (available, under repair, closed), own bathroom, own kitchen and a note; a room under … | Built | 5 | 2 | beds (5 unit, 2 server) |
| FR-BED-08 | Rooms are added one at a time or as a range on one floor; the page shows the beds that will be created; … | Built | 8 | 3 | beds (8 unit, 3 server) |
| FR-BED-09 | A room where the same kind of fault was reported more than once in 60 days is marked; rooms with an … | Built | 8 | 1 | beds (8 unit, 1 server) |
| FR-BED-10 | The list of rooms can be narrowed to a dormitory, a room type and rooms with a free bed, and searched by room … | Built | 6 | 0 | beds (6 unit) |
| FR-BED-11 | Shared areas with an unfinished or a repeated fault are listed in a table of their own, per dormitory and area | Built | 2 | 1 | beds (2 unit, 1 server) |
| FR-BED-12 | The whole Rooms page is in English and Lithuanian: also the three older parts (who lives where, dormitories, … | Built | 3 | 0 | rooms-words (3 unit) |
| FR-BED-13 | Cancelling a coming stay asks its question on the page, in the reader's language; only "Yes, cancel it" sends … | Built | 1 | 0 | rooms-words (1 unit) |
| FR-BED-14 | When a room where somebody lives today is changed to "closed", the form says before saving that closing does … | Built | 1 | 0 | rooms-words (1 unit) |
| FR-BED-15 | (Until 2026-12-06 this row carried the number FR-BED-12 a second time.) The rooms that existed before get … | Built | 0 | 0 | – |
| FR-ADM-01 | The administrator's tabs are Reports queue, Students, Staff, Rooms, Cleaning, Notices, Payments and … | Built | 3 | 0 | roles (3 unit) |
| FR-ADM-02 | Users, Neighbour notices, Free stuff and Security events are in one "More" menu at the end of the row. It … | Built | 4 | 0 | roles (4 unit) |
| FR-ADM-03 | The administrator opens the notifications with a bell in the header that says the number of unread ones; the … | Built | 2 | 0 | roles (2 unit) |
| FR-ADM-04 | A tab whose section is not built opens a page that says "Not built yet", what will be there and its phase, in … | Built | 5 | 0 | roles (5 unit) |
| FR-ADM-05 | The administrator's header follows the prototype: a black "Administrator" badge, the name with "All … | Built | 2 | 0 | roles (2 unit) |
| FR-ADM-06 | Six small counts in one row above the list: Overdue first and standing out, then Without technician, … | Built | 4 | 1 | admin-today (3 unit); reports-queue (1 unit); report-list (1 server) |
| FR-ADM-07 | From 1280 px the chosen report is in a panel beside the list; below that it opens over the page; on a phone … | Built | 3 | 0 | reports-queue (3 unit) |
| FR-ADM-08 | The table has the columns Report (with the place under the title), Category, Urgency (with the student's … | Built | 6 | 0 | admin-today (3 unit); reports-queue (3 unit) |
| FR-ADM-09 | The list is searched, narrowed to a dormitory, a category and a status, and put in one of three orders (most … | Built | 6 | 4 | admin-today (1 unit); reports-queue (5 unit); report-list (4 server) |
| FR-ADM-10 | The panel shows the report, who reported it (a link to the student's page), whether staff may enter, the due … | Built | 4 | 0 | reports-queue (4 unit) |
| FR-ADM-11 | "Assign to" shows beside each technician how many unfinished jobs they have now (assigned and waiting for the … | Built | 5 | 2 | queue-extras (5 unit, 2 server) |
| FR-ADM-12 | The panel of a report shows the history of its place: how many earlier reports came from the same room or … | Built | 4 | 3 | queue-extras (4 unit, 3 server) |
| FR-ADM-13 | Two more numbers beside the six cards: "Resolved this week" (since Monday 00:00, Vilnius time) and "Average … | Built | 5 | 1 | queue-extras (5 unit, 1 server) |
| FR-ADM-14 | "Export list": a CSV file of what the filters show, with the columns of the list and nothing about the … | Built | 7 | 5 | queue-extras (7 unit, 5 server) |
| FR-STU-01 | An administrator has a list of students with student ID, dormitory, room and bed, number of fault reports, … | Built | 5 | 2 | students (5 unit, 2 server) |
| FR-STU-02 | A student ID has 3 to 20 characters, is stored in capital letters and is unique | Built | 2 | 2 | students (2 unit, 2 server) |
| FR-STU-03 | An administrator adds a student: name, student ID, e-mail address and a starting password; optionally … | Built | 5 | 2 | students (5 unit, 2 server) |
| FR-STU-04 | An account whose password was typed by an administrator is marked on the server; until the person has chosen … | Built | 4 | 4 | students (4 unit, 4 server) |
| FR-STU-05 | A student's page shows personal details, accommodation and access, the student's fault reports and the … | Built | 1 | 1 | students (1 unit, 1 server) |
| FR-STU-06 | Telephone and emergency contact are stored encrypted. An administrator sees them only after giving a reason; … | Built | 5 | 4 | students (5 unit, 4 server) |
| FR-STU-07 | Administrators keep notes about a student. A note is added, never changed or removed; the student does not … | Built | 2 | 3 | students (2 unit, 3 server) |
| FR-STU-08 | An administrator suspends a student's account with a reason, and reactivates it. A suspended account cannot … | Built | 2 | 2 | students (2 unit, 2 server) |
| FR-STU-09 | An administrator sets a new starting password; the student is signed out everywhere and must replace it | Built | 2 | 1 | students (2 unit, 1 server) |
| FR-STU-10 | An administrator moves a student to another room: the present stay ends today and the new one starts … | Built | 1 | 3 | students (1 unit, 3 server) |
| FR-STU-11 | A student reads their own profile and changes only their telephone, emergency contact and visit preferences. … | Built | 6 | 4 | students (6 unit, 4 server) |
| FR-STU-12 | A student sees the people in the same room by name, and nothing else about them | Built | 2 | 1 | students (2 unit, 1 server) |
| FR-STU-13 | The state of an account (active, suspended, moved out) is worked out from the records and never typed in | Built | 3 | 1 | students (3 unit, 1 server) |
| FR-STU-14 | Any signed-in person changes their own password by giving the current one; wrong tries are counted like wrong … | Built | 2 | 3 | students (2 unit, 3 server) |
| FR-STU-15 | An administrator corrects a student's name, student ID and university, and nothing else. A student ID cannot … | Built | 10 | 4 | students (10 unit, 4 server) |
| FR-STU-16 | "Message student": an administrator sends one student a short message (5 to 280 characters). The student … | Built | 6 | 2 | student-message (6 unit); students (2 server) |
| FR-STU-17 | When the office corrects a student's name, student ID or university, the student is told which of them were … | Built | 2 | 1 | student-message (2 unit); students (1 server) |
| FR-STU-18 | "I am moving out": a student who has a room gives the day they move out (today or later, not after the end of … | Built | 8 | 6 | move-out (8 unit, 6 server) |
| FR-STU-19 | An administrator sees all requests to move out and decides each once: refuses with a reason of 3 to 200 … | Built | 10 | 8 | move-out (10 unit, 8 server) |
| FR-REP-01 | The student sees their reports in numbers in one small row: all, waiting, being repaired, repaired, closed. … | Built | 2 | 1 | report-form (2 unit, 1 server) |
| FR-REP-02 | The category starts empty and must be chosen. Cleaning and Pests are categories | Built | 3 | 2 | report-form (3 unit, 2 server) |
| FR-REP-03 | The place of a fault is the student's bed area, the whole room, or a shared area with its name. "My bed area" … | Built | 5 | 4 | report-form (5 unit, 4 server) |
| FR-REP-04 | "How urgent is it?" offers three cards with everyday examples and the time of the first reaction from the … | Built | 5 | 0 | report-form (5 unit) |
| FR-REP-05 | Choosing "Emergency" shows a warning with a button that calls the emergency number of the settings file | Built | 2 | 0 | report-form (2 unit) |
| FR-REP-06 | Beside the form: "What happens next" in four steps, and the student's newest report with its status and what … | Built | 2 | 0 | report-form (2 unit) |
| FR-REP-07 | Every word of the form comes from the language files (English and Lithuanian). The form names the first thing … | Built | 5 | 0 | report-form (5 unit) |
| FR-REP-08 | The dormitory, the room and the bed of a report come from the student's stay in the server's records and are … | Built | 4 | 1 | report-form (4 unit, 1 server) |
| FR-REP-09 | One report shows its five steps in a row (sent, technician assigned, being repaired, repaired, closed) with … | Built | 6 | 0 | report-tracking (6 unit) |
| FR-REP-10 | The student sees the technician's name and the planned time of the visit: the time while it is to come, a … | Built | 2 | 1 | report-tracking (2 unit, 1 server) |
| FR-REP-11 | An administrator sets, moves and removes the visit time in the panel of the reports queue, after a question. … | Built | 11 | 7 | report-tracking (11 unit, 7 server) |
| FR-REP-12 | The student who sent a report and administrators write messages about it. Nobody else reads or writes them … | Built | 4 | 8 | report-tracking (4 unit, 8 server) |
| FR-REP-13 | A message is added and never changed or removed. It has at most 1000 characters. A student can send 10 in any … | Built | 4 | 3 | report-tracking (4 unit, 3 server) |
| FR-REP-14 | The other side is told that a message came and for which report; the text is never in the notification. What … | Built | 4 | 2 | report-tracking (4 unit, 2 server) |
| FR-REP-15 | "My reports", one report, the edit form, the messages, the steps, "Is it fixed?", the visit-code box and the … | Built | 8 | 0 | report-tracking (8 unit) |
| FR-REP-16 | A list shows that a message waits for an answer: the reports queue marks "Student wrote, no answer yet", the … | Built | 3 | 1 | report-tracking (3 unit, 1 server) |
| FR-REP-17 | When a student chooses a shared area on the report form, the form lists the unfinished reports about that … | Built | 7 | 5 | me-too (7 unit, 5 server) |
| FR-REP-18 | "Me too" joins such a report in place of a duplicate: only a student, only for an unfinished report about a … | Built | 9 | 9 | me-too (9 unit, 9 server) |
| FR-REP-19 | Students and staff see how many joined a report: a number counted from the data each time, never names. Since … | Built | 3 | 2 | me-too (3 unit, 2 server) |
| FR-REP-20 | Everyone who joined is told when the status of the report changes, without anybody's name. "My reports" lists … | Built | 6 | 3 | me-too (6 unit, 3 server) |
| FR-REP-21 | An administrator rejects a report as not a fault, only before work on it has started and only with a reason … | Built | 6 | 5 | closing (6 unit, 5 server) |
| FR-REP-22 | An administrator closes a report only with a reason of 5 to 300 characters, which the student reads on the … | Built | 4 | 4 | closing (4 unit, 4 server) |
| FR-REP-23 | Who ended a report is recorded with it: the student (confirmed), the system (no answer in time), an … | Built | 6 | 4 | closing (6 unit, 4 server) |
| FR-REP-24 | A rejected report is a closed report whose ending is "rejected": people read "Rejected" as its status, and … | Built | 4 | 1 | closing (4 unit, 1 server) |
| FR-REP-25 | Under the message field of a report the page names who can read the messages: the student who sent the … | Built | 1 | 0 | report-tracking (1 unit) |
| FR-REP-26 | Every message shows the role of its writer: "Student", "Dormitory office" (an administrator), "Warden" or … | Built | 1 | 0 | report-tracking (1 unit) |
| FR-REP-27 | "Ask again": when the promised time of a report has passed (the response time of its urgency while nobody has … | Built | 11 | 4 | ask-again (11 unit, 4 server) |
| FR-REP-28 | A report that waits after "Ask again" stands first in the administrator's queue and in the warden's list, the … | Built | 6 | 3 | ask-again (6 unit, 3 server) |
| FR-REP-29 | An administrator merges a duplicate report into the report that is kept: only before work on it has started, … | Built | 7 | 4 | duplicates (7 unit, 4 server) |
| FR-REP-30 | Only an administrator sees which report a duplicate was merged into, and how many were merged into one. When … | Built | 4 | 3 | duplicates (4 unit, 3 server) |
| FR-WAR-01 | A warden sees the fault reports of the one dormitory they run and of no other. Which dormitory that is, is … | Built | 5 | 6 | warden-reports (5 unit, 5 server); roles (1 server) |
| FR-WAR-02 | On a new report of their dormitory the warden says "Checked: a real fault", once. The server stores when and … | Built | 5 | 6 | warden-reports (5 unit, 6 server) |
| FR-WAR-03 | The warden rejects a new report of their dormitory as not a fault, with a reason of 5 to 300 characters that … | Built | 4 | 3 | warden-reports (4 unit, 3 server) |
| FR-WAR-04 | A warden assigns nobody and changes no status, urgency, note or visit time, and sends no report. The … | Built | 3 | 2 | warden-reports (3 unit, 2 server) |
| FR-WAR-05 | The warden reads and writes the messages of reports of their dormitory. A student's message is announced to … | Built | 3 | 3 | warden-reports (3 unit, 3 server) |
| FR-WAR-06 | The administrator's queue and the student see that the warden checked a report | Built | 1 | 0 | warden-reports (1 unit) |
| FR-WAR-07 | What is sent to a warden holds no account ID of the student or the technician, no telephone number and no … | Built | 2 | 2 | warden-reports (2 unit, 2 server) |
| FR-WAR-08 | The warden's page works on a phone, in English and Lithuanian; only a warden opens it; each decision asks … | Built | 3 | 0 | warden-reports (3 unit) |
| FR-TEC-01 | A technician sees the fault reports assigned to them and no other. The server reads who is signed in; the … | Built | 4 | 4 | technician-jobs (4 unit, 4 server) |
| FR-TEC-02 | "My jobs" shows on top how many of the technician's jobs wait for the visit, are in progress, are done and … | Built | 3 | 1 | technician-jobs (3 unit, 1 server) |
| FR-TEC-03 | A job shows the place, the student's name, the urgency, the description, the photo, whether the technician … | Built | 3 | 2 | technician-jobs (3 unit, 2 server) |
| FR-TEC-04 | Work on a room starts with the student's 6-digit code as before (D52); the page has no plain "start". "Mark … | Built | 4 | 2 | technician-jobs (4 unit, 2 server) |
| FR-TEC-05 | The technician of a report sets, moves and removes the planned time of the visit, within the limits of … | Built | 3 | 5 | technician-jobs (3 unit, 5 server) |
| FR-TEC-06 | The technician of a report reads and writes its messages while it is not closed. The technician is told when … | Built | 3 | 5 | technician-jobs (3 unit, 5 server) |
| FR-TEC-07 | "My jobs" is made for a phone, in English and Lithuanian; only a technician opens it; buttons and fields are … | Built | 3 | 0 | technician-jobs (3 unit) |
| FR-TEC-08 | "Need parts": the technician of a job in progress says what is missing (5 to 300 characters) and gives the … | Built | 5 | 4 | technician-parts (5 unit, 4 server) |
| FR-TEC-09 | "Parts arrived": the technician of a job that waits for parts says so; the mark is removed, the visit time … | Built | 5 | 3 | technician-parts (5 unit, 3 server) |
| FR-TEC-10 | The student who sent a report about their room can allow the technician to enter without them, on that … | Built | 7 | 4 | technician-parts (7 unit, 4 server) |
| FR-TEC-11 | "Call student" (D73): the technician of a job can see the student's telephone number only when the student … | Built | 8 | 6 | technician-parts (8 unit, 6 server) |
| FR-TEC-12 | The new boxes (parts, "Call student", the student's switch) are in English and Lithuanian, ask before each … | Built | 5 | 0 | technician-parts (5 unit) |
| FR-TEC-13 | The technician a report is assigned to adds one photo of the finished repair, while the work is in progress … | Built | 10 | 5 | completion-photo (10 unit, 5 server) |
| FR-STF-01 | The page "Staff" lists the technicians and the wardens for an administrator: name, role and work, what they … | Built | 3 | 2 | staff (3 unit, 2 server) |
| FR-STF-02 | Open tasks: for a technician the reports assigned to them that wait for the visit or are in progress; for a … | Built | 3 | 1 | staff (3 unit, 1 server) |
| FR-STF-03 | An administrator marks a warden or a technician as on leave, or as available again, after a question. The … | Built | 5 | 5 | staff (5 unit, 5 server) |
| FR-STF-04 | A person on leave gets no new work: a report cannot be assigned to a technician on leave (the server refuses … | Built | 2 | 1 | staff (2 unit, 1 server) |
| FR-STF-05 | The Staff page is in English and Lithuanian, shows cards on a phone and a panel on a wide screen, and "+ Add … | Built | 3 | 0 | staff (3 unit) |
| FR-STF-06 | A technician can have trades: the categories of fault they repair. With no trade they repair every kind. … | Built | 4 | 1 | staff-accounts (4 unit, 1 server) |
| FR-STF-07 | An administrator edits the account of a technician, a warden or a cleaner, never their own: the name (2 to 80 … | Built | 7 | 3 | staff-accounts (7 unit, 3 server) |
| FR-STF-08 | An administrator closes a staff account with a reason (3 to 200 characters) and opens it again without one. A … | Built | 4 | 3 | staff-accounts (4 unit, 3 server) |
| FR-STF-09 | The Staff page also lists the cleaners, after the wardens. A cleaner has no leave and no reports of their … | Built | 2 | 1 | staff-accounts (2 unit, 1 server) |
| FR-STF-10 | "Give all work to somebody else": an administrator gives every unfinished job of a technician, or every area … | Built | 6 | 2 | staff-accounts (6 unit, 2 server) |
| FR-NOT-01 | An administrator publishes a notice of the dormitory office: a title (3 to 120 characters), a message (5 to … | Built | 4 | 4 | office-notices-pages (1 unit); office-notices (3 unit, 4 server) |
| FR-NOT-02 | The start and the end of a notice are typed on the dormitory's clock. No start means now; no end means until … | Built | 2 | 0 | office-notices (2 unit) |
| FR-NOT-03 | A notice is scheduled before its start, active from then and ended after its end. The administrator's list … | Built | 4 | 1 | office-notices-pages (2 unit); office-notices (2 unit, 1 server) |
| FR-NOT-04 | While a notice is active, the students it is for see it as a banner at the top of their fault report page: … | Built | 4 | 2 | office-notices-pages (2 unit); office-notices (2 unit, 2 server) |
| FR-NOT-05 | An administrator removes a notice after a question, with a reason (3 to 200 characters). It is hidden from … | Built | 3 | 1 | office-notices-pages (2 unit); office-notices (1 unit, 1 server) |
| FR-NOT-06 | The Notices page follows the prototype (the form on one side, the published notices on the other), in English … | Built | 4 | 0 | office-notices-pages (4 unit) |
| FR-NOT-07 | An administrator sets, for each dormitory in use, the times somebody is in the office: each of the seven days … | Built | 7 | 5 | office-times (7 unit, 5 server) |
| FR-NOT-08 | A student sees the office times on their first page and on the Help page: of their own dormitory when they … | Built | 3 | 3 | office-times (3 unit, 3 server) |
| FR-NOT-09 | "Save as draft": an administrator saves a notice as a draft, after a question. A draft is shown to no student … | Built | 4 | 1 | office-notices-edit (4 unit); office-notices (1 server) |
| FR-NOT-10 | An administrator edits a notice that is not removed: "Edit" fills the form with it, and the changes are saved … | Built | 7 | 2 | office-notices-edit (7 unit); office-notices (2 server) |
| FR-NOT-11 | "Also send as a notification": for a notice that is shown or still to come, the administrator can tick a box, … | Built | 6 | 1 | office-notices-edit (6 unit); office-notices (1 server) |
| FR-STA-01 | The page "Statistics" is for administrators only. A period is chosen from four: this month, last month … | Built | 6 | 1 | statistics-pages (2 unit); statistics (4 unit, 1 server) |
| FR-STA-02 | Five numbers for the period: reports received; average time to fix; the share fixed within the target time of … | Built | 4 | 1 | statistics-pages (1 unit); statistics (3 unit, 1 server) |
| FR-STA-03 | Tables by category (reports, share, average time) and by dormitory (reports, open now, overdue now, average … | Built | 3 | 1 | statistics (3 unit, 1 server) |
| FR-STA-04 | Technician workload: open jobs today, repairs in the period, their average time, and the average rating, by … | Built | 3 | 2 | statistics-pages (1 unit); statistics (2 unit, 2 server) |
| FR-STA-05 | Repeat faults: the same place (a room, or a shared area) and the same category more than once in the last 60 … | Built | 4 | 1 | statistics-scope (1 unit); statistics (3 unit, 1 server) |
| FR-STA-06 | "Export report" saves the numbers and the tables of the chosen period as one file, in the reader's language, … | Built | 7 | 4 | statistics-pages (3 unit); statistics (4 unit, 4 server) |
| FR-STA-07 | The Statistics page follows the prototype (a period and "Export report", five numbers, three tables, the … | Built | 6 | 0 | statistics-pages (6 unit) |
| FR-STA-08 | Graphs (2026-12-05, the owner: "make it possible to visualize the data in graphs"). Four bar graphs of the … | Built | 4 | 0 | statistics-pages (1 unit); statistics (3 unit) |
| FR-STA-09 | A fifth period, "between two days": two typed days of the dormitory's clock, both counted in full, at most … | Built | 9 | 2 | statistics-scope (9 unit); statistics (2 server) |
| FR-STA-10 | Nine numbers of the Statistics page can be opened to see the reports they count: received, repaired, repaired … | Built | 9 | 2 | statistics-scope (9 unit); statistics (2 server) |
| FR-STA-11 | Group G of the order of 2026-12-07, item 32 (2026-12-10; D125): "Print or save as PDF" on the Statistics page … | Built | 2 | 0 | statistics-print (2 unit) |
| FR-CLN-01 | A fifth role, the cleaner: an administrator makes the account on the Users page; a cleaner signs in to "My … | Built | 4 | 1 | cleaning-pages (3 unit); cleaning (1 unit, 1 server) |
| FR-CLN-02 | An administrator adds a cleaning area (dormitory, kind, name, days, planned time, cleaner), changes its name, … | Built | 8 | 4 | cleaning-pages (3 unit); cleaning (5 unit, 4 server) |
| FR-CLN-03 | The weekly schedule: an area is cleaned on the days of the week chosen for it, at its planned time on the … | Built | 4 | 1 | cleaning (4 unit, 1 server) |
| FR-CLN-04 | Today's rounds for the administrator, all dormitories, with four numbers: cleaned, still due, late (not … | Built | 4 | 0 | cleaning-pages (1 unit); cleaning (3 unit) |
| FR-CLN-05 | A cleaner sees only today's rounds of their own areas and marks one as done, after a question, once. The … | Built | 4 | 3 | cleaning-pages (2 unit); cleaning (2 unit, 3 server) |
| FR-CLN-06 | "Could not clean": the cleaner says what is wrong and why (5 to 300 characters). The mark and a fault report … | Built | 4 | 1 | cleaning-pages (2 unit); cleaning (2 unit, 1 server) |
| FR-CLN-07 | The Cleaning page follows the prototype (numbers, today's rounds, weekly schedule, "+ Add area"); "My rounds" … | Built | 5 | 0 | cleaning-pages (4 unit); plain-words (1 unit) |
| FR-PAY-01 | The day rent is due and a default rent for each room type are in the settings file, in whole cents (values … | Built | 4 | 0 | payments (3 unit); settings (1 unit) |
| FR-PAY-02 | "Create charges" makes one rent charge for each student who has a room in the chosen month, after a question. … | Built | 7 | 3 | payments-pages (2 unit); payments (5 unit, 3 server) |
| FR-PAY-03 | The administrator's Payments page shows one month: the sums expected, received, still to come and overdue, … | Built | 3 | 0 | payments-pages (1 unit); payments (2 unit) |
| FR-PAY-04 | An administrator marks a charge as paid, after a question, and can take the mark back with a reason. Each … | Built | 6 | 3 | payments-pages (3 unit); payments (3 unit, 3 server) |
| FR-PAY-05 | A student sees their own charges: what is to pay, until when, and what is marked as paid. Nobody else's, no … | Built | 2 | 1 | payments-pages (2 unit); payments (1 server) |
| FR-PAY-06 | Tracking only: no money moves through the system; no deposits, deductions, refunds or bank details. The pages … | Built | 3 | 0 | payments-pages (3 unit) |
| FR-PAY-07 | An administrator sets the monthly rent of a room type on the Payments page ("Change"), in euros, after a … | Built | 4 | 3 | payments-pages (1 unit); payments (3 unit, 3 server) |
| FR-PAY-08 | An administrator corrects the amount of one charge, with a reason (3 to 200 characters), after a question. … | Built | 2 | 2 | payments-pages (1 unit); payments (1 unit, 2 server) |
| FR-PAY-09 | An administrator cancels a charge that should not exist, with a reason, and can restore it. Nothing is … | Built | 3 | 3 | payments-pages (1 unit); payments (2 unit, 3 server) |
| FR-PAY-10 | "I have paid": on their Payments page a student presses the button on a charge that is not paid, after a … | Built | 9 | 7 | paid-claim (9 unit, 7 server) |
| FR-PAY-11 | Only an administrator marks a charge as paid. The charges that wait after "I have paid" stand first in the … | Built | 7 | 4 | paid-claim (7 unit, 4 server) |
| FR-WAR-09 | Guests: a student who has a room registers a guest before the visit on the page "Guests": the guest's name, … | Built | 7 | 5 | guests (7 unit, 5 server) |
| FR-WAR-10 | An overnight stay in a shared room first waits for the roommates, who are read from the stays of the room. … | Built | 6 | 4 | guests (6 unit, 4 server) |
| FR-WAR-11 | The warden of the host's dormitory approves a visit that waits, or refuses it with a reason of 3 to 200 … | Built | 5 | 3 | guests (5 unit, 3 server) |
| FR-WAR-12 | The warden checks a guest in and out and sees who is in the building now, who is expected today and who … | Built | 6 | 3 | guests (6 unit, 3 server) |
| FR-WAR-13 | Keys: the warden's page "Keys" lists every room and bed of the warden's dormitory. One key per bed. Where a … | Built | 9 | 5 | keys (9 unit, 5 server) |
| FR-WAR-14 | A lost key: the warden gives the student who has the key a replacement (the next copy), after a question. The … | Built | 3 | 1 | keys (3 unit, 1 server) |
| FR-WAR-15 | Incidents: the warden records what happened on the page "Incidents": a room of the warden's dormitory, the … | Built | 7 | 3 | incidents (7 unit, 3 server) |
| FR-WAR-16 | Each student concerned is told and reads the incident on a page of their own, opened from "My profile" or the … | Built | 6 | 5 | incidents (6 unit, 5 server) |
| FR-WAR-17 | Guests, keys and incidents are the warden's work in the warden's own dormitory only. The role and the … | Built | 5 | 3 | guests (3 unit, 1 server); incidents (1 unit, 1 server); keys (1 unit, 1 server) |
| FR-PAY-12 | The key replacement fee stands on the student's Payments page (their own fees only) and on the … | Built | 6 | 4 | keys (6 unit, 4 server) |
| FR-REQ-01 | A student sends a request to the dormitory office with a form: a topic from a fixed list of five, a subject … | Built | 8 | 3 | requests-pages (4 unit); requests (4 unit, 3 server) |
| FR-REQ-02 | The student sees their own requests with the state (waiting, answered) and the answer of the office. Nobody … | Built | 1 | 1 | requests-pages (1 unit); requests (1 server) |
| FR-REQ-03 | An administrator sees all requests, the ones that wait first and the one that has waited longest on top, with … | Built | 4 | 1 | requests-pages (2 unit); requests (2 unit, 1 server) |
| FR-REQ-04 | An administrator answers a request once, after a question. The server stores who answered and when. An answer … | Built | 5 | 2 | requests-pages (4 unit); requests (1 unit, 2 server) |
| FR-REQ-05 | Sending and answering are written to the security event log in the same transaction as the change, with the … | Built | 3 | 1 | requests-pages (2 unit); requests (1 unit, 1 server) |
| FR-REQ-06 | The two pages are in English and Lithuanian, every field has a visible label, every button is at least 44 px … | Built | 2 | 0 | requests-pages (2 unit) |
| FR-APP-01 | A person without an account applies for a room with a public form: first name and surname (3 to 120 … | Built | 7 | 3 | applications-pages (3 unit); applications (4 unit, 3 server) |
| FR-APP-02 | After sending, the applicant is shown a code of twelve signs, once. With the code they read the state … | Built | 5 | 2 | applications-pages (3 unit); applications (2 unit, 2 server) |
| FR-APP-03 | The form is taken only from this site, and it is limited: at most 3 applications from one network address in … | Built | 3 | 2 | applications-pages (2 unit); applications (1 unit, 2 server) |
| FR-APP-04 | An administrator sees all applications on the page "Applications", the ones that wait first and the one that … | Built | 4 | 1 | applications-pages (2 unit); applications (2 unit, 1 server) |
| FR-APP-05 | An administrator accepts an application (a note is optional) or rejects it (a reason of 3 to 500 characters … | Built | 5 | 3 | applications-pages (3 unit); applications (2 unit, 3 server) |
| FR-APP-06 | Sending and deciding are written to the security event log in the same transaction as the change, without the … | Built | 3 | 1 | applications-pages (2 unit); applications (1 unit, 1 server) |
| FR-RET-01 | The retention rules and their periods are in one place: lines of the security event log 12 months, … | Built | 10 | 0 | retention (10 unit) |
| FR-RET-02 | The daily job applies the rules only when the setting RETENTION_MODE is exactly "on". Empty or any other word … | Built | 17 | 1 | retention (17 unit, 1 server) |
| FR-RET-03 | An administrator sees on the page "Data retention" (/admin/retention) who chose the periods and that the … | Built | 7 | 2 | retention (7 unit, 2 server) |
| FR-EV-01 | A student proposes an event in the dormitory they live in today: a name (3 to 80 characters), what happens … | Built | 6 | 2 | dorm-events (6 unit, 2 server) |
| FR-EV-02 | The warden of that dormitory or an administrator publishes a proposal, or refuses it with a reason (3 to 200 … | Built | 7 | 2 | dorm-events (7 unit, 2 server) |
| FR-EV-03 | A student sees the published events of their own dormitory that have not ended, with the day, the times, the … | Built | 3 | 1 | dorm-events (3 unit, 1 server) |
| FR-EV-04 | A student of the dormitory takes a place at a published event until it starts and gives it back, each after a … | Built | 4 | 2 | dorm-events (4 unit, 2 server) |
| FR-EV-05 | A published event that has not ended is cancelled with a reason, after a question. Everybody with a place and … | Built | 1 | 1 | dorm-events (1 unit, 1 server) |
| FR-EV-06 | The daily job sends one notification to everybody with a place at a published event that starts tomorrow on … | Built | 1 | 1 | dorm-events (1 unit, 1 server) |
| FR-R-01 | An administrator writes the rules of a dormitory as plain text (a title of 3 to 120 characters and a text of … | Built | 4 | 1 | dorm-documents (4 unit, 1 server) |
| FR-R-02 | The students of that dormitory see the newest rules on the page "Rules and documents", and a band on their … | Built | 1 | 1 | dorm-documents (1 unit, 1 server) |
| FR-R-03 | The administrator sees, for the newest version of the rules or the agreement, how many of the students who … | Built | 1 | 1 | dorm-documents (1 unit, 1 server) |
| FR-R-04 | Every text of a dormitory is shown as plain paragraphs, never as HTML, so nothing in it can run. The security … | Built | 1 | 0 | dorm-documents (1 unit) |
| FR-G-01 | An administrator writes the agreement of a dormitory in versions, as the rules. The system writes no legal … | Built | 1 | 0 | dorm-documents (1 unit) |
| FR-G-02 | A student sees the newest agreement of their dormitory with the facts of their own stay from the records … | Built | 2 | 1 | dorm-documents (2 unit, 1 server) |
| FR-G-03 | A page without menus prints, or saves as a PDF with the browser, the student's accepted agreement (text, … | Built | 1 | 1 | dorm-documents (1 unit, 1 server) |
| FR-G-04 | A student asks for a residence confirmation (an optional purpose of up to 120 characters; one may wait at a … | Built | 5 | 4 | dorm-documents (5 unit, 4 server) |
| FR-C-01 | An administrator gives a fine to a student the server knows: an amount from 0.01 to 1,000.00 EUR in whole … | Built | 3 | 1 | fines (3 unit, 1 server) |
| FR-C-02 | The student sees their own fines on the Payments page with the amount, the rule, the reason, the day and the … | Built | 2 | 2 | fines (2 unit, 2 server) |
| FR-C-03 | The student appeals once against an open fine, within 14 days of the fine, with a reason (10 to 1,000 … | Built | 1 | 2 | fines (1 unit, 2 server) |
| FR-C-04 | An administrator decides a waiting appeal once: keeps the fine, lowers it to a smaller amount (the amount … | Built | 2 | 1 | fines (2 unit, 1 server) |
| FR-CLN-08 | A student sees on the page "Cleaning" the cleaning schedule of the dormitory they live in today: each area in … | Built | 1 | 1 | cleaning-requests (1 unit, 1 server) |
| FR-CLN-09 | A student complains about one area in use of their own dormitory (5 to 500 characters), after a question; at … | Built | 1 | 2 | cleaning-requests (1 unit, 2 server) |
| FR-CLN-10 | A cleaner asks for supplies (3 to 300 characters) for a dormitory where they have an area, after a question; … | Built | 3 | 2 | cleaning-requests (3 unit, 2 server) |
| FR-LO-01 | Where a dormitory is: an administrator enters its coordinates on the Rooms page (possible since A2). "New … | Built | 5 | 0 | applications-more (1 unit); community-roles (1 unit); onboarding (1 unit); partly-profile (1 unit); retention (1 unit) |
| FR-E-01 | A student stores a home address in their profile (at most 200 characters) and removes it again. It is stored … | Built | 2 | 3 | partly-profile (2 unit); partly (3 server) |
| FR-E-02 | A student stores a second and a third emergency contact (name, telephone, relationship), and not a fourth. … | Built | 2 | 3 | partly-profile (2 unit); partly (3 server) |
| FR-P-01 | A student who lives in a dormitory asks for one of three community roles (event organiser, floor … | Built | 4 | 1 | community-roles (4 unit); partly (1 server) |
| FR-P-02 | The student sees their own requests and roles with the state and, after a refusal or an ending, the reason. … | Built | 3 | 1 | community-roles (3 unit); partly (1 server) |
| FR-P-03 | An administrator approves or refuses a request, and ends a role that is held, each once and after a question; … | Built | 2 | 1 | community-roles (2 unit); partly (1 server) |
| FR-P-04 | An event that an approved event organiser proposes is published at once, without a review; the staff who … | Built | 2 | 1 | community-roles (2 unit); partly (1 server) |
| FR-A-01 | An administrator puts a waiting application on the waiting list, with an optional note, after a question; … | Built | 5 | 1 | applications-more (5 unit); partly (1 server) |
| FR-A-02 | The applicant withdraws a waiting application with the code, after a question, from this site only. Nothing … | Built | 4 | 1 | applications-more (4 unit); partly (1 server) |
| FR-A-03 | "Accept and add the student": an administrator accepts a waiting application and makes the student's account … | Built | 4 | 2 | applications-more (4 unit); partly (2 server) |
| SEC-01 | Authentication by e-mail and password; no passwords stored by the application; one message for unknown … | Built | 0 | 0 | – |
| SEC-02 | Brute-force protection that an attacker cannot turn against the account owner; a limit per network address | Partly | 8 | 1 | sign-in-limits (8 unit, 1 server) |
| SEC-03 | Session secret only in an httpOnly, Secure, SameSite=Strict cookie; revoked at sign-out | Built | 0 | 0 | – |
| SEC-04 | Identity, role and object checks on the server for every route | Built | 12 | 44 | platform (2 unit); reports-queue (1 unit); session-rules (8 unit); threat-model (1 unit); abuse-limits (1 server); admin-today (2 server); beds (4 server); fault-location (4 server); jobs (3 server); report-list (4 server); retention (2 server); roles (3 server); students (11 server); visits (4 server); workflow (6 server) |
| SEC-05 | Tables and buckets grant the browser nothing | Built | 0 | 1 | abuse-limits (1 server) |
| SEC-06 | Requests that change data must come from this site's origin | Built | 0 | 8 | accommodation (1 server); confirmation (1 server); retention (1 server); roles (1 server); students (2 server); visits (2 server) |
| SEC-07 | Schema validation and size limits on the server | Built | 9 | 19 | beds (1 unit, 2 server); reports-queue (2 unit); students (3 unit, 7 server); visit (3 unit); admin-today (1 server); confirmation (1 server); events (1 server); fault-location (1 server); report-form (1 server); report-list (2 server); roles (1 server); visits (2 server) |
| SEC-08 | Uploads checked by content, size-limited, private, served through an authorised route, metadata removed on … | Built | 11 | 7 | abuse-limits (11 unit, 7 server) |
| SEC-09 | Security headers; a content policy without inline scripts | Partly | 0 | 0 | – |
| SEC-10 | Append-only histories written with the change | Built | 0 | 0 | – |
| SEC-11 | Security events recorded and readable by administrators | Built | 10 | 13 | platform (9 unit); students (1 unit, 3 server); abuse-limits (2 server); events (3 server); fault-location (1 server); roles (2 server); visits (2 server) |
| SEC-12 | A notice never reveals its sender; a lookup needs a reason and is logged | Built | 2 | 4 | platform (2 unit); events (4 server) |
| SEC-13 | Abuse limits on every create route | Partly | 30 | 15 | accommodation (1 unit); account-limit (6 unit); community-roles (1 unit); confirmation (1 unit, 1 server); platform (8 unit); sign-in-limits (6 unit, 2 server); students (3 unit, 1 server); visit (4 unit); abuse-limits (1 server); limits (6 server); roles (1 server); visits (3 server) |
| SEC-14 | Generic error messages; no internal detail leaves the server | Built | 1 | 0 | session-rules (1 unit) |
| SEC-15 | Secrets only in server settings; dependency audit and secret scan in CI | Built | 5 | 0 | platform (3 unit); threat-model (1 unit); user-guides (1 unit) |
| SEC-16 | A deactivated account cannot sign in and loses its sessions; starting passwords must be changed | Built | 0 | 1 | students (1 server) |
| SEC-17 | Minimal personal data in responses; privacy notice; retention and erasure; processing in the EU | Partly | 28 | 11 | profile-page (1 unit); public-pages (5 unit); report-notifications (1 unit, 1 server); retention (21 unit, 8 server); admin-today (1 server); report-list (1 server) |
| SEC-18 | Second factor for staff | Partly | 16 | 7 | second-step (16 unit, 7 server) |
| SEC-19 | Sensitive fields are encrypted with authenticated encryption, bound to their record; keys can be replaced … | Built | 8 | 2 | platform (8 unit); students (2 server) |
| NFR-01 | A page of 25 rows is answered within 1 second at the 95th percentile with 5,000 reports stored | Not verified | 0 | 0 | – |
| NFR-02 | A first-time resident submits a report in under 2 minutes | Not verified | 0 | 0 | – |
| NFR-03 | Key flows work by keyboard and meet WCAG 2.2 level AA for contrast and labels | Not verified | 7 | 0 | applications-pages (1 unit); page-rules (5 unit); public-pages (1 unit) |
| NFR-04 | Current Chrome, Firefox, Safari and Edge; usable at 360 px wide | Not verified | 8 | 0 | page-rules (4 unit); public-pages (1 unit); report-tracking (1 unit); reports-queue (1 unit); roles (1 unit) |
| NFR-05 | A change and its history are atomic; of simultaneous reservations exactly one succeeds | Built | 0 | 0 | – |
| NFR-06 | Rules in pure modules with unit tests; lint, type-check and tests pass in CI | Built | 14 | 0 | requirements-tests (8 unit); threat-model (6 unit) |
| NFR-07 | Lists are paged and filtered on the server | Built | 8 | 5 | maintenance (1 unit); platform (4 unit); reports-queue (3 unit); events (1 server); report-list (4 server) |
| NFR-08 | Data can be exported and restored with a documented script | Partly | 39 | 0 | backup (5 unit); restore (34 unit) |
| NFR-09 | Interface in English, Lithuanian as an option | Partly | 16 | 0 | locale (2 unit); plain-words (4 unit); platform (3 unit); reports-queue (3 unit); russian (3 unit); second-step (1 unit) |
| NFR-10 | A report that cannot be read from the database is answered "try again" (503), not "not found". Only a report … | Built | 2 | 1 | queue-extras (2 unit, 1 server) |
| NFR-11 | The server tests can run against a separate test project, and they refuse to run when the server and the … | Built | 15 | 0 | test-project (15 unit) |

## 3. Groups that have a prefix only

These groups are one line in `docs/requirements.md`; their requirements
are numbered in the document of their module, or not written yet.

| Prefix | Subject | State | Unit tests | Server tests | Test files |
|---|---|---|---|---|---|
| FR-N | Neighbour notices (15 requirements) | Built | 26 | 34 | neighbour (26 unit); neighbour (34 server); most of these titles carry no identifier |
| FR-F | Free-item sharing (18 requirements) | Built | 42 | 57 | sharing (42 unit); sharing (57 server); most of these titles carry no identifier |
| FR-V | Technician visit verification with a one-time code | Built | 39 | 35 | access (1 unit); fault-location (2 unit, 4 server); maintenance (3 unit); report-notifications (5 unit, 1 server); visit (28 unit); visits (26 server); workflow (4 server) |
| FR-P | Profile and community roles | Built | 0 | 0 | – |
| FR-I | Citizenship and identity documents | To build | 0 | 0 | – |
| FR-E | Emergency information and helplines | Built | 0 | 0 | – |
| FR-R | Dormitory rules | Built | 0 | 0 | – |
| FR-A | Applications for a place | Partly | 0 | 0 | – |
| FR-G | Agreements and residence declaration | Built | 0 | 0 | – |
| FR-C | Rent, reminders, fines and appeals | Partly | 0 | 0 | – |
| FR-GU | Guests | Built | 0 | 0 | – |
| FR-EV | Events | Built | 0 | 0 | – |
| FR-LO | Dormitory location | Built | 0 | 0 | – |

## 4. Tests without an identifier in the title

These tests cannot be linked to one requirement by their title. The last
column gives the headings under which the file groups its tests.

| File | Kind | Tests without an identifier | Of | Groups of tests in the file |
|---|---|---|---|---|
| access | unit | 14 | 19 | viewing reports; creating and editing reports; changing status; assignment, triage and notes; photo upload checks |
| auth-rules | unit | 11 | 13 | brute-force lockout policy; authentication input validation |
| maintenance | unit | 27 | 40 | priorityForClassification; status workflow; assignment; target resolution times; report input validation; other validation |
| names | unit | 8 | 8 | current names on reports; current names on profiles |
| neighbour | unit | 25 | 26 | notice content; rate limit; status changes; who may do what; what each viewer is shown |
| sharing | unit | 40 | 42 | listing content; listing end date; limits; current status; who may see a listing; who may change a listing; reserving; ending a reservation; what each viewer is shown |
| test-password | unit | 5 | 5 | a new shared password for the test accounts |
| auth | server | 17 | 19 | sign-in; cross-site request protection; sessions; user management is for administrators only; brute-force lockout; password recovery; deployment checks |
| neighbour | server | 34 | 34 | access without signing in; technicians; sending a notice; before an administrator publishes the notice; moderation by residents; moderation by an administrator; a published notice; notifications; viewing the sender; removing a notice; rate limit |
| reports | server | 24 | 24 | access without signing in; the life of a fault report; fault photos; names follow the sign-in account |
| sharing | server | 57 | 57 | access without signing in; technicians; photo uploads; publishing an item; browsing; editing; reserving; cancelling a reservation; a reservation that runs out; handing the item over; simultaneous reservations; withdrawing; reports and moderation; limits |
| **All** | | **262** | | |

## 5. What this table shows, and what it does not

- A test is linked to a requirement by its title only. That the test
  really checks the requirement was decided by whoever wrote the title;
  the script cannot judge it.
- A requirement with 0 and 0 has no test that carries its identifier. It
  can still be checked by a test without an identifier (section 4), or by
  a test that carries the identifier of a later requirement which took
  its place. The table does not show such links.
- The number of tests says nothing about how thorough they are.
- Server tests need the database and are started by hand. The table
  counts them from the code; it does not say when they last ran.
- A requirement that is "To build" has no test, as it should.
