# Left for later

The owner's order of 2026-12-01 (`docs/fast-mode.md`): build the simplest
version of each administrator's section that really works, leave out the
extras, and write them here. Nothing on this page is built. Nothing on
this page was asked about.

## 1. Reports queue (Phase 5, Step C)

- The two new numbers ("Resolved this week", "Average time to fix") are
  figures. Clicking one does not filter the list, as the six cards do.
- "Average time to fix" is one number for all reports. Not per category,
  dormitory or technician (that belongs to Statistics).
- The history of a place lists the newest five earlier reports. No page
  with all of them, and a line cannot be clicked to open that report.
- The history of a place is for administrators. The warden and the
  technician do not see it.
- The export has the columns of the list. No student name, no
  description, no history, no messages. No choice of columns.
- The export is a CSV file. No Excel file (.xlsx) and no PDF.
- The separator of the file is one setting for everybody (";"). It does
  not follow each person's own Excel.
- An export longer than 2000 reports is cut. No export in parts.
- "Assign to" shows the number of unfinished jobs. It does not sort the
  technicians by it, and it does not hide a technician who is on leave or
  of another trade (that comes with Staff).
- Merging duplicates (Step D of Phase 5).
- A filter "Waiting for parts", and the order "due soonest".
- "External contractor" in "Assign to".

## 2. Students

- A student cannot answer a message of the office in the application. No
  thread, no "read" mark for the office.
- A message goes to one student. No message to all students of a room, a
  floor or a dormitory (that is what Notices are for).
- The import of students from a file, and the invitation e-mail (both
  parked by the owner earlier).
- The preferred language of a student is stored and still not used when
  they sign in.
- The e-mail address of a student cannot be changed in the application.
- An hourly limit for creating accounts on the page "Users" ("More" keeps
  today's pages).
- Two requests at the same instant can pass an hourly limit by one.
- A rule for how long notes and contact details are kept.

## 3. Rooms

- "Print room QR codes" (the upgrade document: "only if I ask later").
- "Last inspection" of a common area: no inspections are stored.
- Common areas without a fault are not listed.
- Setting up a whole building from a spreadsheet.
- Closing a room that still has residents is warned about, not stopped.
- The present room of a resident in the list "Give a resident a room" is
  written by the server in English.
- The messages the server sends (for example a refusal) are English only.
- Paging of the rooms list for thousands of rooms.

## 4. Staff

- "On leave" for a cleaner. (Cleaners in the list were built on
  2026-12-08, FR-STF-09.)
- "Fixed this month", "Rating" and "Avg. days to fix" for each person
  (numbers per technician belong to Statistics).
- A telephone number and working hours of a member of staff.
- (Built on 2026-12-08, Group E: "Give all work to somebody else",
  FR-STF-10; "Edit the account" and closing an account, FR-STF-07 and
  FR-STF-08.) A form for a new member of staff on this page (the page
  "Users" makes staff accounts today).
- A reason, a start in the future and an end date for leave.
- A line on the technician's own page that says they are marked as on
  leave.
- Showing a warden's leave to the students of the dormitory.
- (Built on 2026-12-08, Group E: trades, FR-STF-06.)
- A search and filters on the Staff page.

## 5. Notices

- (Built on 2026-12-08, Group E: "Edit", "Save as draft" and "Also send
  as a notification", FR-NOT-09 to FR-NOT-11.) An e-mail.
- The ticks "Show as a banner on the fault report page" and "Hide
  automatically when it ends": every notice is a banner, and a notice
  with an end stops at its end.
- Banners for wardens, technicians and cleaners.
- Banners on the student's other pages, and a way for a student to close
  one.
- A notice for one floor, one wing or one room, or for some dormitories
  and not all.
- The removed notices and their reasons on the page.
- Publishing and removing in the security event log.
- Telling the administrator that more than three notices are active for
  one dormitory (a student sees three).
- A hint on the form not to name a person in a notice.
- A link between a notice and the fault reports about the same thing.
- Found with the correction of the first screen (D82): a limit on how
  many "access refused" lines one account can write to the security event
  log in a minute.

## 6. Statistics

- Lines over time and other kinds of graph. (Bar graphs were built on
  2026-12-05, FR-STA-08, after the owner asked for graphs.)
- "Suggested action" for a repeat fault.
- (Built on 2026-12-08, Group E: a period by date, one dormitory, the
  reports behind a number, FR-STA-09 and FR-STA-10.) A comparison with
  the period before.
- How many ratings a technician's average is taken over, and a smallest
  number of ratings before an average is shown.
- How often a report was sent back, and when.
- Numbers per warden, and the time from "sent" to "checked by the
  warden" and to "assigned".
- Numbers of cleaning and payments (those sections come later).
- Stored monthly totals, for a system with many more reports.
- A PDF of the report, and sending it by e-mail on a schedule.

## 7. Cleaning

- "Supplies" of an area (stocked, low) and what is missing.
- Complaints of students about cleaning, "Student complaints today" and
  "Send cleaner back".
- "Students see it": the schedule on the students' pages.
- "Reassign" one round to another cleaner, and marking by the
  administrator.
- A page for earlier days, and a list of rounds that were never marked.
- A cleaner on leave, and somebody who takes over their areas.
- A photo with "could not clean".
- A page where the cleaner follows the fault report they caused, and
  notices that lead to a page a cleaner can open.
- The title of the created fault report in the reader's language.
- More than one round a day for one area, and a round every second week.
- A warden who sees the rounds of their dormitory.

## 8. Payments

- Real rents: the owner enters them on the page (built on 2026-12-05,
  FR-PAY-07; nobody has entered one yet). The due day on the page.
  "Apply the new rent to the charges of this month".
- Deposits, "Deposits held", deductions for damage from fault reports and
  refunds at move-out (the owner: "not yet").
- "Student says paid, to confirm", and a receipt.
- Reminders to students, and "Send reminders to all late".
- "Export for accounting".
- Telling the student when a charge is created or marked.
- Part of a month for a student who moves in or out, and a rule for
  which room is charged after a move.
- (Built on 2026-12-05, FR-PAY-08 and FR-PAY-09: correcting the amount
  of a charge, cancelling and restoring a charge.)
- Bank details for the student (none are stored).
- Creating the charges by themselves at the start of each month.
- The history of the marks of one charge on the page (it is in the
  security event log).
- Paying online.

## 9. Public pages (2026-12-05)

- A separate landing page before the sign-in box (decided against: D86).
- Pictures in the user manual; a manual for each role as its own file.
- Every button in the manual (it covers the main tasks and names every tab).
- The manual inside the signed-in pages, with the role's own part opened.
- The three SAMPLE sections of the privacy notice; a legal check.
- A tick "I have read the privacy notice" at the first sign-in.
- A restore script, and one try of it in an empty second project.
- Running the export on a schedule; an encrypted copy in a second place.

## 10. My profile for staff (2026-12-05)

- Changing one's own name or e-mail address (needs e-mail that works).
- A telephone number for staff; a photo.
- A list of one's own sign-ins; "sign out everywhere".
- Editing the Help answers on a page.

## 11. Requests to the office (2026-12-06)

- A thread: the student replies to the answer, the office answers again.
- Attachments; an e-mail when a request is answered.
- Correcting an answer; closing a request without an answer.
- "Assigned to" one administrator; the warden sees the requests of their
  dormitory.
- Search, a filter by topic, an export, more than the newest 200.
- Topics that the office edits on a page.
- How long a request is kept, and deleting it after that time.
- A count of waiting requests on the administrator's "Today".

## 12. Group A of the order of 2026-12-07

- A "who can see this" note beside other personal fields (FR-UX-22): the
  telephone number, the room, a request to the office.
- The clean-up after server tests should remove only what a run created:
  by the time of the run, not by the account (`docs/limitations.md`,
  section 5).
- Measuring in a browser the boxes that open after a click, and the same
  pages in Firefox and on a real phone.
- The visit note on the student's first page should not depend on the
  status filter of "My reports" or on the first page of the list.
- The words of the visit code, tried with students.

## 13. Group B of the order of 2026-12-07 (2026-12-08)

From the threat model (`docs/threat-model.md`, section 6), in its order:

- A second factor for staff (SEC-18; built on 2026-12-09 as an option,
  section 18), a second administrator who approves a new administrator,
  and a warning for sensitive events.
- Suspending and reactivating the account of every role (SEC-16, FR-04),
  with a guard for the last administrator. **Built on 2026-12-08 for
  technicians, wardens and cleaners** (Group E, `docs/staff.md`, section
  8); the account of an administrator is still left.
- A second count of wrong passwords for each network address (SEC-02), and
  the lock for that counter.
- Refuse on the server a session that is older than the cookie; read the
  session setting of the account service.
- The request for a new password: a limit of its own, a security event,
  and a fixed address of the site in the settings in place of the address
  of the request.
- A page policy without inline scripts (SEC-09).
- A limit on `/api/health`; the lock for the limits that are counted
  without it.
- Fill in the account number of the technician on old reports, then remove
  the match by name.
- Put the five sign-in addresses, the health check and the list of users
  inside the handler that answers an unexpected error.
- Bring `npm run appwrite:verify` up to date: all 28 tables, both file
  stores, no permission anywhere.
- Tests that are missing: that every address under `/api` calls
  `requireCaller` or is on a short list of exceptions; that no secret has
  a name the build gives to the browser; the general sentence of an
  unexpected error.

From the table and the guides:

- Give the 262 tests without a number the number of their requirement, so
  that the 17 built requirements without a linked test get one.
- Do the five test checklists once in a browser, on a project without real
  students, and write the result into `docs/limitations.md`.
- The user guides in Lithuanian, after a native speaker has read the
  Lithuanian text of the pages.

## 14. Group C of the order of 2026-12-07 (2026-12-08)

Office times:

- A calendar of single days (closed days, holidays), a lunch break, and a
  history of earlier times.
- The box for wardens, technicians and cleaners.

"Ask again":

- A notice to the technician of the report, and the mark on "My jobs".
- The promised time of a report with a technician counted from the moment
  it was assigned, not from the moment it was sent.
- "Ask again" for a repaired report that waits for the student.
- A count of such reports in the statistics.

Moving out:

- Confirming in advance, with the daily job ending the stay and
  suspending the account on the day.
- A reminder to the office when the day of a waiting request has come.
- Taking a request back; ending a later stay of the same student with the
  confirmation; telling the student about the confirmation by e-mail.
- The requests of their dormitory for the warden.
- Retention for the table.

"I have paid":

- A reminder to the office for charges that wait for a long time.
- Taking a press back; the history of the office's answers on the page.
- Not to build, by the owner's order: receipts, online payment, reminders
  to pay.

For all four:

- The four features in the threat model (`docs/threat-model.md`).
- Server tests that reach the three limits not reached yet
  (`docs/limitations.md`, section 1.2, row 21).
- A person's look at the pages in Lithuanian and on a phone.
- The table `move_out_requests` in `npm run appwrite:verify` (that script
  is out of date already; section 13).

## 15. Group D of the order of 2026-12-07 (2026-12-08)

Guests:

- Visiting hours, the largest number of guests at one time and the
  largest number of overnight stays, as values a dormitory gives.
- A notice to the warden when a host cancels, and a reminder when a
  guest should have left.
- Asking again when the people of a room change before every roommate
  has answered.
- The guests of a dormitory for the administrator, to read.
- A list of everybody in the building as a file, for an emergency.
- A server test of the roommates' part through a real shared room of
  two test students.

Keys:

- An amount of the fee for each dormitory, set by the office on a page.
- Key fees in the totals of "Payments" and in the statistics.
- A check of the key when a move-out is confirmed.
- Opening again a fee that was marked by mistake.
- Keys that belong to no bed (the building, a post box).
- The answer "try again" (503) in place of "no permission" (403) when
  the dormitory of a warden cannot be read after a lost connection.

Incidents:

- A way for the student to ask the office to look at an incident, and
  the incidents for the administrator.
- An answer of the warden to a reply.
- Kinds of incident, an incident in a shared place, and naming a student
  who has moved out.

For all three:

- A real warden account for each dormitory. Today the only warden is a
  test account.
- How long guest visits, key events, fees, incidents and replies are
  kept, and a job that removes them.
- The three features in the threat model (`docs/threat-model.md`).
- A person's look at the pages in Lithuanian and on a phone.
- The five tables in `npm run appwrite:verify` (that script is out of
  date already; section 13).
- Not to build, by the owner's order: QR codes on rooms, move-in and
  move-out checks with photos, deposits, damage charges.

## 16. Group E of the order of 2026-12-07 (2026-12-08)

Duplicates:

- Moving the photo, the messages and the "Me too" of a merged report to
  the kept one.
- Undoing a merge in one step.
- A hint "this looks like a report that exists" while the student writes.
- Showing the technician and the warden which report a duplicate was
  merged into.

Staff:

- A warning when the only warden of a dormitory is closed.
- Choosing some jobs, not all, when work is given away on the Staff page.
- A server test that gives away the areas of a cleaner (it needs a
  second test cleaner).
- Trades that are not categories of fault.

Notices:

- Taking back a notification, and telling students that a notice was
  edited.
- A draft that keeps its stored start when it is saved again without
  one (today the log then says "Edited: start.").
- A server test of the sending, on a project without real students.

Statistics:

- Opening a report from a line of the list, and exporting the list.
- Opening the numbers of a technician.
- The monthly summary for one dormitory, as a file, or by e-mail.
- Repeat faults counted over the chosen period.

Repair photo:

- More than one photo, and keeping the photos that were replaced.
- A photo as a condition for "done".

Emergency page and poster:

- A link to "Emergency help" on the sign-in page and the two password
  pages.
- A setting for the address of the site, for the poster.
- A second duty number, hours and a name for a dormitory.
- One store for the duty numbers that every server shares, in place of
  60 seconds in the memory of each.
- A person's look at a printed poster and a printed summary.

For all of them:

- The features of Group E in the threat model (`docs/threat-model.md`).
- A person's look at the pages in Lithuanian and on a phone.
- Not to build, by the owner's order: QR codes on rooms.

## 17. Applications for a room (2026-12-09)

- An e-mail to the applicant when the office has decided.
- "Create the account from this application": the form "Add student"
  filled in with the name and the e-mail address of an accepted applicant.
- Agreements and the residence confirmation (the rest of item 34).
- A retention rule: remove or anonymise a decided application after a
  set time (with item 25).
- Withdrawing an application with the code.
- A filter on the office's page (waiting, accepted, rejected) and a
  search by name.
- The application form in the threat model (`docs/threat-model.md`).
- A limit on reading answers per network address.

## 18. Group F of the order of 2026-12-07 (2026-12-09)

The separate test project (item 23):

- Retire the plain command `npm run test:api` (the live project) once the
  test project works; move the 14 test accounts out of the live project.
- Server tests in the checks of GitHub, against the test project.
- A test with 5,000 made-up reports for NFR-01 (speed).

Restore (item 24):

- Save the name of each photo in the export, so that a restored photo
  keeps its name.
- A restore that continues after a stop; a restore of chosen tables.
- E-mail verification, telephone and preferences of an account.

The second step at sign-in (item 26):

- A QR picture of the key (needs a dependency or own code).
- Forcing the second step for administrators, with a date from which it
  holds.
- A step in the in-app manual and in the user guides of staff.
- New recovery codes without switching off and on.
- A warning to the person when their second step was switched off.
- Asking for the password again before the second step is switched on, so
  that an open, unattended session cannot add somebody else's app. (Today
  an administrator can switch it off again.)

Retention (item 25):

- `RETENTION_MODE=on`, after the server tests have passed with that mode
  on the test project. The two columns exist since 2026-12-10, and with the
  setting empty the tests passed on 2026-12-11 and 2026-12-12 against the
  live database. (The owner chose the periods on
  2026-12-09; a dormitory that uses the system should confirm them.)
- A link to the page "Data retention" in the administrator's menu.
- Rules for the tables that have none: requests to the office, requests
  to move out, incidents, key events, internal notes about a student.
- Free text and photos of an anonymised student (they stay as they are).
- The server refusing the other actions on an anonymised profile (they
  are only hidden on the page).
- The retention periods in the privacy notice, once the rules are
  switched on.
- Old backups that still hold the name of an anonymised student.

Real details (item 27):

- A page for the administrator with the list of `npm run details:check`.
- Typing the values of the settings file on a page (response hours, the
  day rent is due, the fee for a key).

## 19. Limits on sign-in and on reset requests, D119 (2026-12-09)

- A count per pair of e-mail address and network address, so that somebody
  who knows a person's address cannot keep that person out of the sign-in
  (the part of SEC-02 that remains) or keep them from asking for a reset
  link.
- The retention job removing rows of `auth_attempts` whose window and
  block ended long ago (they are overwritten now, never removed).
- A security event for every request for a reset e-mail, not only for a
  refused one.
- Wrong codes of the second step counted per network address as well.
- A sentence in the privacy notice about these counts (it names the keyed
  hash of the network address for the security log only).
- The two reset pages in Lithuanian (they are English only).

## 20. Group G of the order of 2026-12-07 (2026-12-10)

What the simplest versions of Group G left out, so that it is not forgotten:

- Events: a waiting list, repeating events, a picture, an event for several
  dormitories, events past midnight; the names of those who come for staff;
  a reminder a fixed number of hours before.
- Rules and agreement: numbered sections that a fine can point at; a version
  that is withdrawn; a reminder notification to read new rules; one text for
  all dormitories; an electronic signature (a typed name is not one).
- Residence confirmation: a text checked by a lawyer; a stamp or a signature
  image; a confirmation in Lithuanian next to the English one.
- Fines: a warden who proposes a fine; a fine chosen from the rules; payment
  online and reminders (on the DO NOT BUILD list).
- Cleaning: a stock list of supplies with numbers; a photo with a complaint;
  telling the cleaner about a complaint.
- Onboarding: FR-UX-17, the setup checklist of the office; due days on the
  first-week checklist; pictures in the walk-through.
- Statistics: a graph of reports per week (promised in the plan of
  2026-12-10, not built: it changes the shape of the statistics that the
  export and its tests depend on).
- Import and invitation: invitations for staff; the words of the invitation
  e-mail (Appwrite's recovery template; the owner can change it in the
  Appwrite console); importing other things than students.
- Languages: the Russian draft (since 11 December 2026, in place of the
  Ukrainian one) read by a native speaker; the nine pages and the server
  texts that are English only, also in Russian; "ru" as a
  value of the student's preferred language (needs a database addition).
- Retention: periods for the eight new tables of Group G (they are not among
  the rules of D118).

## 21. The rows that were "Partly" (2026-12-11)

Left out on purpose when the rows were built (`docs/partly-plan.md`); not asked about.

- **Applications:** giving the room in the same step as "Accept and add the student"; an account for applicants; e-mail verification; a draft that is saved before sending. A withdrawn application is counted by the retention rule as "never decided" (12 months from the day it was sent), not from the day of the withdrawal.
- **Community roles:** showing other students who the floor representative or a council member is; a page of their own for these two roles; a role given by the office without a request; an end date.
- **When the student is in the room:** using the ticks when a visit time is set (a warning for a time outside them); ticks for one report only.
- **Duplicates:** a notice at every other change of the kept report; the notices in Lithuanian and Russian (everything the server writes is English only).
- **Old reports:** a closed report without a stored time of closing (closed before about 8 December 2026) is never removed by the rule; a period for each of the eight tables of Group G; an export before a report is removed; a merged report that points to a removed kept report keeps that pointer (the rule does not clear it).
- **Privacy notice:** the three parts only the organisation can write; a reader for the Lithuanian and Russian drafts.
- **User manual and user guides:** the new buttons (waiting list, withdraw, community roles, the ticks, the home address) are not in `lib/manual.ts` and not in `docs/user-guide/` yet.
- **Server tests:** "Accept and add the student" with the invitation e-mail was not run; that the technician of a job is sent the ticks is unit-tested only; no page of this work was opened in a browser while signed in.

## 22. The check before publishing (2026-12-12)

Seen while the server tests ran on 12 December 2026; not built, not asked about.

- **A time limit of our own on calls to the database.** The server waits for an answer of the database service as long as the network package waits (five minutes). On 12 December some answers started and never finished, on this computer's connection; the request of the person then waited with them. A limit of some seconds with one more try, and a plain "try again" answer, would be better. On the public address the hosting platform ends a request after its own time limit; how long that is was not checked.
- **The account service's limit on sign-in codes** (about ten code checks for one account in an hour) cannot be changed from this system. A word about it on My profile, next to the sign-in code, is not written.
- **The server tests need a steady connection.** A test stops after 60 seconds; one slow answer of the database fails it and often the tests after it. A separate test project on the same computer would not change that; running the tests from a computer with a wired connection might.
