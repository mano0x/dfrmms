# Students and profiles

Thesis material for Phase 3 of the upgrade (`docs/dfrmms-upgrade.md`) on the
branch `dfrmms-upgrade`: requirements FR-STU-01 to FR-STU-14. Everything
under a heading exists in the code. Section 11 says exactly which tests were
run and what was not tested.

Status on 2026-11-30: written; unit tests, lint, type-check and build pass.
The additions to the database were made on 2026-11-30 with the owner's word
("Yes, add them") and read back: 271 items present, none missing, no
existing row changed. The server tests passed on 2026-11-30: 58 of 58 for
this phase, and 473 of 473 in one run of all eighteen files (section 11).
The pages were looked at in a browser, read-only. Merged into `main` and
deployed on 2026-11-30. **Approved by the owner on 2026-12-01.** Added on
2026-12-01 with the owner's word: "Edit details" (FR-STU-15, section 7);
its unit tests and its server tests pass (65 of 65 for the file on
2026-12-01).

## 0. The layout follows the owner's prototype

The three pages for the administrator follow the pictures
`phase3-students-list`, `phase3-add-student` and `phase3-student-details`
in `docs/prototype/admin` (D62): the same order, the same headings, the
same columns. They were compared at 1440 px beside the pictures, and
checked at 360 px and in Lithuanian.

Where the pages differ from the pictures, and why:

| In the picture | On the page | Why |
|---|---|---|
| "Send password reset" | "Set a new starting password" | The invitation and reset e-mail is parked. The administrator types a starting password (D54). |
| "Send the invitation email now" | A field "Starting password" | The same decision. |
| "Message student" | A short message from the office; the student reads it under Notifications and cannot answer there | Built in fast mode (section 13). Messages about one report are on the report (Phase 4). |
| "Many students at once?" with "Go to import" | Not there | The import from a file is parked. |
| Dormitory, bed and move-in day are required | They may be left empty | A student can be added before the room is known, and such students exist already. |
| Grey example text inside the fields | A short line under the field | Text inside a field disappears when typing starts and is paler than the contrast rule allows. |
| "Suspend account" has an orange line | A black line | The site is black, white and grey only. |
| Account is "Active" or "Suspended" | Also "Moved out" | A student whose stay is over is not the same as an active one (FR-STU-13). |
| Tabs "Staff", "Cleaning", "Payments", "Statistics" | Not there yet | A tab appears when its phase is built. |

Not in the pictures and added: the row "How to tell before a visit" on the
student's page, the pages "My profile" and "Change my password", because
the upgrade document asks for them.

## 1. Purpose

Before this phase an administrator had one page, "Users", for every kind of
account. A student had no page about themselves. There was no student ID,
no telephone number, no emergency contact, no way to suspend an account and
nothing that made a person replace a password somebody else had typed.

This phase adds: a list of students, a form to add one, a page for one
student, a page "My profile" for the student, and a page to change one's
own password.

## 2. Decisions that shaped this phase

| Decision | What it says |
|---|---|
| D54 (owner) | The administrator types a starting password. The student must change it at the first sign-in. No invitation e-mail, no import. |
| D58 (owner) | A bed is chosen by hand. |
| D61 (owner) | Telephone and emergency contact are stored encrypted. An administrator sees them only after giving a reason. The look is recorded and the student can see it. |
| D62 (owner) | The pages follow the prototype. Earlier decisions win where it differs. |
| D63 (assistant, to be confirmed with the approval of this phase) | The choices listed in `docs/build-plan.md`: what a student may change, notes are only added, a suspended student keeps the room, a move starts tomorrow, the three hourly limits, and the others. |

## 3. Three kinds of data, three rules

| Data | Who changes it | Who sees it |
|---|---|---|
| Name, e-mail address, student ID, university, room, bed, suspended or not | An administrator | The administrator and the student |
| Telephone, emergency contact, visit preferences | The student | The student. An administrator sees the telephone and the emergency contact only after giving a reason (section 7). |
| Staff notes | Administrators add them. Nobody changes or removes one. | Administrators only |

The rules are in `lib/students.ts`, which uses no database and no page, so
each rule has a unit test. The server side is `lib/server/students.ts`.

New columns of the table `users`: `studentNumber`, `university`,
`preferredLanguage`, `phoneEnc`, `emergencyEnc`, `entryWhenOut`,
`bestVisitTime`, `visitNotify`, `suspendedAt`, `suspendedById`,
`suspendedReason`. New table: `staff_notes`. New unique index on the
student ID. Nothing existing is changed or removed.

## 4. The list of students (FR-STU-01)

Page `/admin/students`, route `GET /api/students`. Administrators only.

One line per student: name, student ID, dormitory, room and bed, number of
fault reports, state of the account, and the day the contract ends. The
list can be searched by name, student ID, room number and e-mail address,
and narrowed to one dormitory and to one state. The counts are worked out
from the rows each time; none is stored.

A line carries no telephone number and no emergency contact.

## 5. Adding a student (FR-STU-02, FR-STU-03)

Page `/admin/students/add`, route `POST /api/students`. Administrators only.

Required: full name, student ID, e-mail address, starting password.
Optional: telephone, university, preferred language, dormitory, bed,
move-in day, contract end.

- The student ID has 3 to 20 letters, digits and `. / -`. It is stored in
  capital letters, so `ab-12` and `AB-12` are one ID. Two students cannot
  have the same one: the server looks first, and the database has a unique
  index as the last line of defence.
- Only free beds of rooms that take residents are offered. The server
  checks the bed again under the room's lock (Phase 2), so a bed that was
  taken in the meantime is refused.
- The server makes the sign-in account, gives it the role `student` and the
  mark "must change the password", writes the profile and, when a room was
  chosen, the stay. If a later step fails, what was made is removed, so no
  account is left without a profile.
- Nothing but the fields of the form is read. A role or a status sent along
  is dropped.
- The starting password is passed to the identity service and is not
  logged, stored or sent back by this application.

## 6. Passwords (FR-STU-04, FR-STU-09, FR-STU-14)

**The mark.** A sign-in account whose password was typed by somebody else
carries the label `mustchangepw` beside its role. Only the server sets it:
when an administrator adds a student, adds any user on the "Users" page, or
sets a new starting password. Accounts that existed before this phase are
not marked.

**What the mark does.** `requireCaller()`, which every route with a role
uses, answers such a caller with "Choose your own password first" (403)
before it looks at the role. `requirePage()`, which every page uses, sends
them to `/change-password`. Only four things work: reading who is signed in,
signing out, changing the password, and that one page.

**Changing one's own password** (`POST /api/auth/password`, any signed-in
person). The current password is asked again; it proves that the person at
the keyboard owns the account. Wrong tries are counted like wrong sign-ins,
so the route cannot be used to guess. The new password must have 8 to 128
characters and differ from the current one. Afterwards the mark is removed,
every session of the account ends, and the person signs in with the new
password. The change is written to the security event log; neither password
is.

**A new starting password** (button on the student's page). The
administrator types it. The student is signed out everywhere, the mark is
set again, and the log says who did it.

## 7. One student's page (FR-STU-05 to FR-STU-10)

Page `/admin/students/<id>`, route `GET /api/students/<id>`. Administrators
only. Somebody who is not a student, or does not exist, is "not found".

- **Personal and contact; accommodation and access; fault reports; account**
  (FR-STU-05): as in the picture. The roommate is shown with the bed.
- **Telephone and emergency contact** (FR-STU-06, D61). The page says only
  whether they are stored. To see them the administrator presses "Show phone
  and emergency contact" and types why, in at least 10 characters. The
  server first writes an entry to the security event log (who, whose data,
  the reason), in a transaction, and only then answers. If the entry cannot
  be saved, nothing is shown. The student reads the entry under
  Notifications, "Access to your data": that it happened, when, and the
  reason, but not which administrator. Both values are stored encrypted
  with the application's key, each bound to its own student and field, so a
  value copied into another row cannot be read.
- **Internal notes** (FR-STU-07). An administrator adds a note of 3 to 1000
  characters. Each note shows who wrote it and when. The application has no
  operation that changes or removes a note. The student never sees them.
- **Suspend and reactivate** (FR-STU-08). Suspending needs a reason. The
  sign-in account is blocked, every session ends, and the log names who did
  it and why. The room and the bed stay as they are. Reactivating needs no
  reason and is logged too.
- **Change room** (FR-STU-10). The stay in the present room ends today and
  the stay in the new room starts tomorrow, with the same last day, because
  two stays of one resident must not share a day. Both changes are one
  transaction under the locks of the resident and the new room, after the
  same rules as any new stay. A bed of the new room can be chosen at once.
  The old stay remains as the record. The student gets a notification.
- **Edit details** (FR-STU-15, added on 2026-12-01, D67). The administrator
  corrects the name, the student ID and the university in one form that
  starts from what is stored. Nothing else is read from the request: the
  e-mail address, the password, the role, the room and the state of the
  account cannot be changed this way. A student ID that another student
  has is refused, also when two administrators act at the same moment (the
  unique index decides). A student ID that was given can be corrected and
  not removed. The name is changed in the sign-in account first and then,
  in one transaction, in the profile together with the entry of the log; if
  that transaction fails the name in the account goes back. The log says
  which fields were corrected, by whom and when, and never the values.
  Saving what is already stored writes nothing.

## 8. "My profile" (FR-STU-11, FR-STU-12, FR-STU-13)

Page `/student/profile`, routes `GET` and `PATCH /api/profile`. Students
only. The record is always the caller's own: the route takes no ID.

- The student reads: name, student ID, e-mail address, university, where
  they live (dormitory, room, bed, room type), the names of the people in
  the same room, and three counts of their own fault reports.
- The student changes: telephone, emergency contact (name, telephone, who
  they are), whether staff may enter when nobody is in, the best time for a
  visit, and how to be told before a visit. Everything else sent along is
  dropped.
- A roommate is a name and nothing else (FR-STU-12).
- The state of an account is worked out, never typed in (FR-STU-13):
  suspended if an administrator suspended it; moved out if the student had
  a room and has none now or coming; otherwise active.

## 9. Limits against misuse (SEC-13)

Counted from stored rows over any 60 minutes; the numbers are in
`lib/settings.ts`:

| What | Limit | Counted for |
|---|---|---|
| Students added | 300 | all administrators together |
| Staff notes added | 120 | one administrator |
| Looks at contact details | 30 | one administrator |

A move counts towards the existing limit for new stays (300 an hour). The
numbers are far above normal use. They stop a runaway script or a stolen
session; the third also stops one person from reading everybody's telephone
number in one go. A refusal is written to the security event log.

**The page "Users" (D92, 2026-12-06).** One administrator can create at most
30 accounts there in any 60 minutes (`lib/account-limit.ts`, setting
`accountsPerHour`). This count is not read from stored profiles but from the
security event log: every account created on that page writes an "Account
created" line whose detail starts with "Added on the page Users.", and the
server counts the lines of the asking administrator that start so. A student
added on the page "Students" writes the line without that beginning, so the
students of this section do not use up the limit of the page "Users". The
count and the new account run under a lock row for each administrator
(`oneAtATime`), so two requests at the same moment cannot both pass. The
31st is answered with 429 and written to the log as "rate-limited"; no
account is created. Tests: 6 unit tests (`tests/unit/account-limit.test.ts`)
and one server test (`tests/api/roles.test.ts`, named "SEC-13"). Two things
this limit does not do: a line that the log could not store is not counted,
and an administrator who is refused here can still add students on the page
"Students", up to that page's own limit.

## 10. Who may do what

| | Student | Technician | Warden | Administrator |
|---|---|---|---|---|
| List of students, a student's page | no | no | no | yes |
| Add a student, correct name, student ID and university, notes, suspend, new starting password, move | no | no | no | yes |
| See telephone and emergency contact of a student | own only | no | no | with a reason, logged |
| Read and change "My profile" | own only | none | none | none |
| Change one's own password | yes | yes | yes | yes |

Every line is checked on the server by `requireCaller()` with the role from
the session. Requests that change data must come from this site.

## 11. Tests

Unit tests (`npm test` on 2026-11-29: **585 of 585** over 24 files).
`tests/unit/students.test.ts` has 48 tests: the student ID; the form for a
new student and what it drops; the mark for a starting password and where
it is enforced; the password change; what a student may change; who may see
what; the reason and the log entry for a look at contact details;
encryption of both values; notes; suspension; the three limits; the state
of an account; the list, its search and its filters; days; roommates.

Four older tests were changed on purpose and say so in a comment: the tab
lists in `tests/unit/roles.test.ts` (two new tabs), one line in
`tests/unit/locale.test.ts` (where sign-in sends a person with a starting
password), and the labels of a new account in `tests/api/auth.test.ts` and
`tests/api/roles.test.ts` (now `["student", "mustchangepw"]` and
`["warden", "mustchangepw"]`).

Server tests: `tests/api/students.test.ts`, 58 tests. They add three
made-up students in a dormitory of their own and remove everything
afterwards. They cover the working paths and the refusals: not signed in,
wrong role (student, technician, warden), another site, invalid input,
duplicate student ID and e-mail address, a taken bed, a person with a
starting password, a look without a reason, the limit on looks, notes that
cannot be changed, suspension, a new starting password, a move, and the
pages.

Run on 2026-11-30 against a local development server and the Appwrite
project, with the owner's word, test accounts only:

- First run: 34 of 58. Second: 57 of 58. Third: **58 of 58**. Both
  failures were mistakes in the new tests, not in the application. (1) A
  helper took the administrator's session when the test passed "nobody" as
  `undefined`, so six "not signed in" checks ran as the administrator and
  the tests after them started from the wrong state. (2) One test looked
  for the characters "600" in an encrypted telephone number; an encrypted
  value looks random and that time it held them by chance. The test now
  checks the shape of the value and the whole number.
- The full run of all eighteen files (`npm run test:api`): **473 of 473 in
  one run**, 1710 s.
- **One thing was left behind and found by a separate check afterwards:**
  the sign-in account of one made-up student from the third run, without a
  profile. The test's clean-up had removed the profile and the removal of
  the account had failed without a message. The clean-up script
  (`scripts/test-cleanup.mjs`) and the test now look among the sign-in
  accounts themselves and check that an account is gone; the script then
  removed the account. Afterwards the project had its 17 accounts, 17
  profiles, 6 reports, 6 rooms, 12 beds and 7 stays, as before the tests.

Other checks on 2026-11-29: `npx tsc --noEmit` passes; `npm run lint` gives
0 errors (5 older warnings); `npm run build` succeeds. No new package was
added.

Seen in a browser (read-only, with test accounts): the list, the form, a
student's page with and without fault reports, "My profile" and "Change my
password", at 1440 px and 360 px, in English and Lithuanian. Every button,
link and field is at least 44 px tall and every field has a visible label.
Not pressed in the browser: "Add student", "Show", "Save note", "Suspend",
"Set a new starting password", "Change room" and "Save my profile". Each is
exercised by the server tests, which call the same routes the buttons call.

The database step, on 2026-11-30: `npm run appwrite:check` showed the same
14 additions as on 2026-11-29; `npm run appwrite:setup` created them (11
columns and one unique index on `users`, the table `staff_notes` with 4
columns and one index); the check afterwards showed 271 present and 0
missing. Read back with the server key: both tables grant no permissions;
17 profile rows, none with a value in a new column; 17 sign-in accounts,
none blocked, none marked; `staff_notes` is empty.

**Added on 2026-12-01: "Edit details" (FR-STU-15).** Eleven unit tests in
`tests/unit/students.test.ts` (now 59 in that file): what is read from the
request and what is dropped; the limits of the three fields; that a student
ID is not removed; what counts as a change; that nothing is written when
nothing changed; who may do it; the order of the writes and the way back;
the refusal of an ID that is taken; that e-mail address, password, role and
state cannot be reached; the line of the log; the button and the form in
both languages. `npm test` on 2026-12-01: **653 of 653** over 25 files.
Seven server tests were added to `tests/api/students.test.ts` (now 65 in
that file). Run on 2026-12-01 with the owner's word: **65 of 65** for the
file (252 s). The project was read back afterwards and held what it held
before: 17 accounts, 17 profiles, no made-up student, no log entry of a
correction. Seen in a browser with the test
administrator at 1440 px and 360 px, in English: the button, the form with
its three named fields filled from what is stored, and "Save changes",
which stays inactive until a valid change is typed. **"Save changes" was
not pressed**, and the form was not looked at in Lithuanian.

## 12. Limitations and not implemented

- The eleven students who existed before Phase 3 show "—" as their student
  ID until an administrator gives them one with "Edit details".
- A report keeps the name its student had when it was made. After a name
  is corrected, lists and pages show the new name, but the search of the
  reports queue still looks at the stored copy.
- Since fast mode (section 13) a student is told which of their details
  the office corrected. The notification does not hold the values.
- A student cannot answer a message of the office in the application.
  They write about a report on that report, or go to the office.
- The e-mail address of a student cannot be changed in the application.
- The preferred language is stored and not used yet: the language is still
  chosen with the switch in the browser.
- The visit preferences are shown to the administrator. Technicians do not
  see them yet (Phase 5).
- A sign-in account is not part of a database transaction. Adding a student
  removes what was made when a later step fails; if the server stopped
  exactly between two steps, an account without a profile could remain.
- A limit is counted and then the action is done; two requests at the same
  instant could both pass at the limit, so a limit can be passed by one.
- A suspended student who tries to sign in gets the same message as for a
  wrong password. They are not told that the account is suspended.
- A person with a starting password who uses "Forgot password" by e-mail
  keeps the mark, and is asked once more to choose a password after signing
  in.
- Creating an account on the page "Users" still has no hourly limit.
- The emergency contact is personal data of a third person, who is not
  asked. The privacy notice must say so (it is written after Phase 7).
- There is no rule yet for how long notes and contact details are kept.
- The Lithuanian text is an unchecked draft (D44).
- Parked, not built: the invitation e-mail, the import from a file.

## 13. What fast mode added (FR-STU-16, FR-STU-17)

Written on 2026-12-02 (`docs/fast-mode.md`, section 2: "Students - finish
what is open"). Decision D78. No addition to the database was needed.

**"Message student" (FR-STU-16).** The first button on a student's page,
as in the owner's prototype. The administrator writes a short message (5
to 280 characters, so that it fits into one notification).

- The student reads it under Notifications, as "Message from the
  dormitory office". No name of an administrator is in it, and there is
  nothing to answer or open.
- The same text is kept on the student's page as an internal note
  ("Message sent to the student: ..."), with who sent it and when. Like
  every note it cannot be changed or removed, so the office can always see
  what was written.
- The note and the notification are saved in one transaction: both or
  neither.
- The box says all this before anything is sent. It counts towards the
  administrator's hourly limit for notes (120).
- Administrators only, checked on the server; anybody who is not a student
  is "not found".

**The student is told about a correction (FR-STU-17).** When the office
corrects a student's name, student ID or university ("Edit details"), the
student gets a notification that says which of the three were corrected,
and never the old or the new values. They read the values on "My
profile". It is saved in the same transaction as the correction. Saving
what is already stored tells nobody.

**The saving buttons, pressed in a browser.** On 2026-12-02, signed in as
the test administrator on the local server, every button of the Students
pages that saves was pressed: "Send message", "Save changes", "Set
password", "Suspend account", "Save note", "Move" and "Add student". Each
sent the request the server expects and then said what happened. **The
requests were answered inside the page by a script and never reached the
server**, so nothing was written; what the server does with them is shown
by the server tests. The list has the columns of the prototype.

**Tests.** Unit tests: `tests/unit/student-message.test.ts` (8 tests);
`npm test` on 2026-12-02: **880 of 880 in 34 files**. One older unit test
counted the places that write a note; there are two now, and both only
add. Server tests, run on 2026-12-02 at the end of the section, local development server, live project, test accounts and made-up students that the tests remove again: `tests/api/students.test.ts`, now 70 tests (5 new: four for the message, one for the notice after a correction): **70 of 70 in one run** (191 s). Nothing was left behind, and the numbers of the project read the same before and after.

**Left out:** see `docs/later.md`, section 2.

## How it works in ten lines

1. A student is a sign-in account with the role `student`, plus a profile row.
2. Only an administrator adds one, with a unique student ID, and corrects name, student ID and university later.
3. A password typed by somebody else puts a mark on the account.
4. With the mark, every route and page refuses the person until they choose their own password.
5. Changing a password needs the current one and ends every session.
6. Telephone and emergency contact are stored encrypted, bound to their student.
7. An administrator sees them only after giving a reason; the look is logged first, and the student can read it.
8. Staff notes are only ever added, and only administrators read them.
9. A suspended account cannot sign in and keeps its room; a move ends one stay today and starts the next tomorrow.
10. A student reads their own record, changes only contact and visit details, and sees roommates by name only.

## Questions a reviewer may ask

**Why a label on the account and not a column in the profile?** The role is
already a label that only the server can set, and every route reads the
labels when it identifies the caller. Putting the mark there means the
check costs no extra read and cannot be forgotten in a new route: it is in
`requireCaller()`, before the role is looked at.

**Could a student skip the password change by calling the routes
directly?** No. The refusal is on the server. A unit test reads the guard,
and a server test signs in as a new student and calls six routes and four
pages.

**Why is the current password asked again?** A session alone proves that
somebody has the browser, not that they are the owner. Without the current
password, a person at an unlocked computer could take the account over.

**Why encrypt two fields when the database is private anyway?** The tables
grant the browser nothing, but a backup, an export or a person with the
database console would read plain text. Encrypted with a key that only the
server holds, the values are unreadable there. Each value is bound to its
student and its field, so it cannot be moved to another row.

**What stops an administrator from reading every telephone number?** Three
things: a reason must be typed each time, each look is written to a log the
administrator cannot change, and the student sees that it happened. On top
of that, 30 looks an hour is the limit. None of this stops a determined
insider; it makes the misuse visible and slow.

**Why is the look logged before the answer and not after?** If the log
were written afterwards and failed, the administrator would have seen the
data with no record. Written first, in a transaction, a failure means
nothing is shown.

**Why can a note not be corrected?** A note is a record of what staff
thought at the time. If it could be edited, it would no longer show that. A
mistake is corrected by adding a second note.

**Why does a move start tomorrow?** A stay covers whole days, and the rule
of Phase A2 is that two stays of one resident never share a day. Ending
today and starting tomorrow keeps that rule without an exception.

**Why does the student not see who looked at their data?** The entry tells
them that the dormitory office looked, when, and why. The name stays in the
administrators' log. This protects staff from being approached personally
and still lets the student complain to the office, which can see the name.

**Why does the log of a correction not show the old and the new name?** The
log is read by every administrator and is kept longer than most data. Its
own rule is that an entry holds no free personal text. "Changed: name" with
who and when is enough to ask the person who did it; the values themselves
are on the student's page.

**Why can a student ID be corrected but not removed?** A new student cannot
be added without one, so removing it would create a state the form for a
new student forbids. A wrong ID is replaced by the right one.

**What happens if the name is saved in the sign-in account and the profile
then fails?** The account and the database are two systems, so one
transaction cannot cover both. The code changes the account first and, if
the transaction for the profile and the log fails, sets the old name again.
If the server stopped exactly between the two steps, the account would
have the new name and the profile the old one; pages show the account's
name, and saving the form again repairs the copy.

## Added on 11 December 2026: the times in the room, a home address, more emergency contacts (FR-UX-08, FR-E-01, FR-E-02)

Three of the rows that were "Partly" (`docs/partly-plan.md`, items 7 and 4;
decision D129). On the branch `dfrmms-upgrade`. Published on 12 December 2026.

- **When the student is usually in the room (FR-UX-08).** On "My profile" the
  student ticks morning, afternoon or evening for each day of the week
  (`lib/visit-slots.ts`). The ticks are kept as one short text in
  `users.visitSlots`. An administrator sees them on the student's page; the
  technician of a job sees them with the job. They are a wish: the visit time
  is set as before.
- **A home address (FR-E-01).** At most 200 characters, optional, stored
  encrypted in `users.homeAddressEnc`.
- **A second and a third emergency contact (FR-E-02).** Name, telephone and
  relationship each; stored encrypted in `users.emergencyMoreEnc`. These are
  data about other people: the page asks the student to tell them.
- The student's page of the administrator says only that an address or more
  contacts are stored. "Show" asks for a reason and shows the telephone, the
  contacts and the address in one look, with one line in the security event
  log; the student can see that it happened.
- Anonymising a student empties the three columns.
- Tests: `tests/unit/partly-profile.test.ts` (13 tests); five tests in
  `tests/api/partly.test.ts` with test student 4, whose three columns are put
  back afterwards. That the technician of a job is sent the ticks is
  unit-tested only. Not opened in a browser.
