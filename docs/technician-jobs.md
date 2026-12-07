# The technician's page "My jobs"

Thesis material for Phase 5 of the upgrade (`docs/dfrmms-upgrade.md`),
Step B, **first part (B1)**, on the branch `dfrmms-upgrade`: requirements
FR-TEC-01 to FR-TEC-07. Everything under a heading exists in the code.
Section 9 says exactly which tests were run and what was not tested.
Section 10 lists what the second part (B2) still has to build.

Status on 2026-12-01: written; unit tests, lint, type-check and build pass.
No addition to the database was needed. **The server tests of this step
passed on 2026-12-01** (19 of 19), and so did the nine older server test
files that were changed for the new rule: 216 tests in all, in two runs
(section 9). The page was looked at in a browser with made-up jobs that a
script put into the page; nothing was sent to the server. Merged into
`main` and deployed on 2026-12-01 with the owner's word ("Try, then
update"). No technician has used the page with a real job yet, and nobody
has signed in to the live site as a technician since the change.

## 1. What the owner asked for

From the document, Phase 5: the technician's page "My jobs", on a phone:
the counts on top, then a card for each job with the place, the urgency,
the description, the photo, "may enter when out", the student's best time
and the planned visit; buttons to start, to mark as done, "Need parts",
"Parts arrived" and "Call student".

Two earlier decisions shape this step:

- **D52:** work on a fault in a room starts with the student's 6-digit
  visit code, not with a plain "Start job" button. That stays.
- **D73:** the owner accepted the plan for Phase 5 with two suggestions.
  One of them is built here: **a technician sees only their own jobs**.
  Until this step a technician could read every report of every
  dormitory.

Step B is built in two parts. This part is the page and the rule about
whose reports a technician sees. The second part adds "Need parts",
"Parts arrived", the student's switch "The technician may enter without
me" (D72) and "Call student". It needs additions to the database; this
part needs none.

## 2. Which reports a technician sees (FR-TEC-01)

The reports assigned to that technician, whatever their status, and no
other report.

- **Whose jobs these are comes from the server.** The server reads who is
  signed in from the session. The page asks for a view and names nobody.
- The list is limited to the technician's jobs in the database query
  itself, and the rule is applied again to every row that came back.
- **Every count is limited the same way** (the counts all start from what
  the caller may see, since Step A).
- One report, its history, its photo, its messages and the number of
  students who joined it follow the same rule. For a report of another
  technician, or of nobody, the answer is **"not found"**, the same as for
  a report that does not exist.
- **Every change starts from the same reading.** So a technician who
  tries to change a report that is not theirs gets "not found" for every
  action. Before this step the answer was "refused" (403), which told the
  technician that the report exists.
- When the office gives a job to another technician, it is gone for the
  first one at once: the rule reads the assignment each time.
- A report from before account IDs were stored has only the technician's
  name. It is matched by the name, and only when no ID is stored.

The tab "All reports" of the earlier page is removed. The technician's tab
is now called "My jobs" (before: "Work queue").

## 3. The counts and the views (FR-TEC-02)

On top of the page four numbers: "Waiting for the visit", "In progress",
"Done, waiting for the student" and "Overdue", and under them the number of
all the technician's jobs. The server counts them over the technician's own
jobs, whatever view is chosen. The page counts nothing itself. The
"Overdue" box gets a heavy border when the number is not 0.

Two views:

- **"Jobs that are not closed"** (the first): most urgent first, and the
  oldest first among equally urgent ones (FR-UX-14).
- **"All my jobs"**: the newest first, closed jobs too.

Each job is a card: the title, the place, the category, the urgency, the
status, and marks for "Overdue", the planned visit (or that its time has
passed), "May enter when the student is out" and "Student wrote, no answer
yet". A job that waits for the technician's next step has a heavy border.

## 4. What an opened job shows (FR-TEC-03)

The photo, then the facts: where, the student's name, the category, the
urgency (the office's and what the student chose), the status, whether the
technician may enter when the student is out, the student's best time for
a visit, and when the report was sent. Then the description, the planned
visit, the box to start the work, the box to finish it, the messages and
the history.

- **The best time for a visit** is a line of text the student wrote in
  their own profile (Phase 3). The server reads it for the technician of
  the job and sends it with the job. Nobody else is sent it with a report.
  If the profiles cannot be read, the jobs are shown without it.
- **The technician is not sent the student's account ID.** The technician
  gets the name, the place and the description, which is what somebody
  needs to do a repair. No telephone number and no e-mail address.

## 5. Starting, finishing, taking back (FR-TEC-04)

What the page offers follows the status of the job:

| Status | The technician's next step |
|---|---|
| Assigned | The visit: the student's 6-digit code at the door. If the student allowed entry when they are out, or the office authorised an emergency entry, there is a button for that; each such entry is recorded and the student is told. Otherwise the technician records "nobody was there". A fault in a shared area starts with one button, because nobody's room is entered. |
| In progress | "Mark as done" |
| Resolved | "Take back for a new visit" (the repair did not hold) |
| Closed | Nothing. Only the office can open it again. |

- There is no plain "start" button for a room, as before (D52). The page
  itself starts nothing; starting is only in the visit box.
- "Mark as done" and "Take back" first ask. Nothing is sent before "Yes".
- The technician writes "What was done" (3 to 1000 characters). The
  student reads that note. It can be saved while the job is not closed.
- A technician cannot close a report and cannot set "in progress" by
  hand. These rules are from earlier modules and are unchanged.

## 6. The visit time (FR-TEC-05)

The technician of a report sets, moves and removes the planned time of the
visit, on "My jobs". Until this step only an administrator could.

- Only the technician the report is assigned to, and an administrator as
  before. Another technician gets "not found"; a student and a warden are
  refused.
- The limits are the ones of Phase 4 (`docs/report-tracking.md`): only
  while the repair is not finished, a time still to come, at most 60 days
  ahead, typed on the dormitory's clock and stored in UTC. The plan ends
  when the status or the technician changes.
- Each change first asks. The student is told; the history keeps the
  change under the technician's role. The technician who planned is not
  sent a notification about their own change.

## 7. Messages (FR-TEC-06)

The technician of a report reads and writes its messages, while the report
is not closed. Until this step a technician was refused.

- A technician the report is not assigned to gets "not found".
- When the student writes, the technician of the report is told, with a
  link to "My jobs", next to the administrators and the wardens. The text
  of the message is never in a notification.
- When the technician writes, the student is told "The technician wrote
  to you".
- **The student reads the technician's name on a technician's message.**
  The student already reads that name on the report. An administrator's
  or a warden's message still reads "Dormitory office", with no name.
  (Changed on 2026-12-07, FR-REP-26: every message shows the role of its
  writer. For the student a technician's message reads "Technician" and
  the name, a warden's message "Warden" with no name, and an
  administrator's message "Dormitory office" with no name.)
- The technician reads who wrote, like the other staff.
- The technician has the staff limit of 60 messages an hour. A message is
  sent only after "Yes, send it".

## 8. The page (FR-TEC-07)

The page is made for a phone first and works on a wide screen too. A job
opens over the page and closes with Escape. Every word comes from the
language files, in English and as a Lithuanian draft; dates are written on
the dormitory's clock in the reader's language. Buttons and fields are at
least 44 px tall and every field has a visible label. Only a technician
can open the page; the server checks that before anything of it is
produced.

New in the code: `lib/jobs.ts` (the counts, the views, the next step),
`components/VisitPlan.tsx` (the visit time for the technician),
`components/VisitStart.tsx` (now in both languages). 58 words were added
to each language file and 4 words of the earlier page, now unused, were
removed. The sample help text for technicians names the new page.

No table, column, setting or dependency was added.

## 9. Tests

Unit tests (`npm test` on 2026-12-01: **818 of 818** over 31 files).
`tests/unit/technician-jobs.test.ts` is new and has 23 tests: which
reports a technician sees and which never; that the list and every count
are limited in the database; that every read and every change starts from
the same check; the counts; the two views and their order; what a job
shows; that the best time goes only to the technician of the job; that
the student's account ID is not sent; the next step for each status; that
work does not start from the page; the questions before a change; the
visit time; the messages and the name on them; the words in both
languages; the sizes of buttons.

**Older unit tests were changed on purpose.** After the rule changed, eight
failed. They said that a technician can read every report, cannot plan a
visit and is no part of the messages: true until this step and no longer
the intention. Two more were changed for the new name of the tab and for
the way the server looks up names. None was deleted and none checks less:

- the test "staff view any report" now says that an administrator sees
  any report and a technician only their own, with five more cases;
- two tests quote the new rule for seeing a report and its message;
- the test of who plans a visit adds the report's technician and keeps
  the student, the warden and another technician as refused;
- three tests of the messages add the report's technician and keep
  another technician as refused;
- the test of the notifications adds that the report's technician is told
  about a student's message;
- the test of the tabs names "My jobs";
- the test of what a student reads on a message quotes the new look-up,
  and a new check shows that the student still gets no name of the office.

`npm run lint`: 0 errors, 0 warnings. `npx tsc --noEmit` and `npm run
build`: pass.

**Server tests: run on 2026-12-01** with the owner's word ("Try, then
update"), against the local development server and the live project with
test accounts only. `tests/api/technician-jobs.test.ts` is
new (19 tests): the list with several filters, "not found" for the report,
history, messages and number of another technician's and of nobody's
report, that no change reaches such a report, the counts against the
database, what is sent to the technician and to nobody else, the visit
time (set, move, remove, who is told, the refusals), the messages (who is
told, the name the student reads, who wrote comes from the session), the
work (no start by status, the note, done, take back), and that a job given
to another technician is gone at once.

Nine older server test files were changed for the new rule, each place
marked with a comment: where a technician who is not assigned read a
report or was refused with 403, the test now expects "not found" (404),
and where the purpose of the test needed a technician who can see the
report, it now uses the assigned one.

**The first run of the ten files: 208 of 216 passed** (1227 s). The new
file passed 19 of 19 on its first run, and five of the older files passed
completely. Eight tests in four older files failed, and **all eight were
faults of the tests, not of the system**:

- **Seven were places the first round of changes had missed.** The
  assistant had changed 25 places and overlooked seven more in three files
  (`visits.test.ts` five, `confirmation.test.ts` one, `reports.test.ts`
  one), because it had searched for single sign-ins and these tests go
  through a list of them. Each still expected "refused" for a technician
  who is not assigned. The server answered "not found", as the rule says.
  So the rule was changed in 32 places of nine files, not 25.
- **One compared the spelling of a date** (`report-tracking.test.ts`, a
  test of Phase 4, Step B, that had never been run). A report that is read
  back spells its dates as the database does (`+00:00`); the answer to a
  change spells them with `Z`. It is the same moment and the pages read
  both. The test now compares the moment.

In the same run the clean-up at the end of `visits.test.ts` took longer
than its two minutes. The clean-up that follows every run then removed 8
notifications of test accounts that were left.

**The second run, of the four corrected files: 112 of 112** (436 s),
nothing left behind. **So all 216 tests of the ten files have passed on
this code, in two runs, not in one.** Between the runs only test files
were changed; no code of the system.

With this the server tests of Phase 4, Step B (22 in
`report-tracking.test.ts`) have run for the first time.

Read back before and after (numbers only): the project held the same 6
reports, 7 history lines, 0 messages, 0 joins, 0 visit codes and 2
notifications. The "best time for a visit" of the test student was empty
before and after; the test set it and put it back. The security log grew
by two entries that are not of the tests: "access-refused", written when
the assistant warmed up the address of the nightly job without its secret
before the run, and a sign-in of a real account during the second run.

Not run: the thirteen other server test files. None of them has a
technician read a report. `roles.test.ts`, which was changed for the
warden in Step A, is one of them and is still not run.

In a browser (local server, 2026-12-01), signed in as the test
technician, with **made-up jobs that a script put into the page in place
of the server's answers; nothing was sent to the server and nothing was
written to the database** (signing in created a session for the test
account): the page at desktop width and at 360 px, in English and
Lithuanian; the counts; the cards with their marks; an opened job with
the facts, the planned visit, the visit box, the finish box, the messages
and the history; "Mark as done" (a question first, nothing sent before
"Yes", then the status "Resolved" and the button "Take back"). Nothing ran
off the side at 360 px and every control was 44 px tall. The page asked
the server for `active=1&sort=urgent` and nothing that names a
technician. The order on the screen came from the made-up list, so the
server's ordering by urgency was not seen here; it is the ordering the
administrator's queue already uses. **Not
tried:** the real server with a real job, a visit code, the visit time and
a message through the real routes, the notifications, a photo. Not tried
at all: a screen reader.

## 10. Limitations and not implemented

- No technician has used the page with a real job. The server tests used
  test accounts and reports that were removed afterwards.
- The ten server test files passed in two runs, not in one. The thirteen
  other server test files were not run.
- **The second part of Step B** ("Need parts" and "Parts arrived"; the
  student's switch "The technician may enter without me"; "Call student")
  was written later on 2026-12-01: `docs/technician-parts.md`. It is in
  the database and on the live site since 2026-12-01.
- Not built: a photo before and after the repair (FR-16, part of
  FR-UX-14).
- The technician's page does not show how many students joined a report
  about a shared area. The address answers the technician of the report.
- An administrator's message and a technician's message go to the student
  only. The technician is not told when the office writes to the student,
  and the office is not told when the technician does. Both read it on the
  report.
- The mark "Student wrote, no answer yet" says who wrote last. If the
  office answered, the mark is gone for the technician too.
- The student reads the name of a technician who wrote, also after the
  job went to another technician.
- The list has two views and no search.
- A report that is assigned by name only (from before account IDs) is
  matched by the name. Two technicians with the same name would both see
  it. No such report was made by this code; new assignments store the ID.
- The server's refusals and the texts of notifications are English.
- The Lithuanian text is an unchecked draft (D44).

## How it works in ten lines

1. A technician sees the reports assigned to them and no other report.
2. The server reads who is signed in; the page names nobody.
3. The list and every count are limited to those reports in the database query.
4. A report of another technician is answered "not found", for reading and for every change.
5. "My jobs" shows the counts, then one card per job, the most urgent first.
6. Work on a room starts with the student's 6-digit code, as before; there is no plain start button.
7. "Mark as done" and "Take back" first ask; the note says what was done.
8. The technician sets the visit time of their own job; the student is told.
9. The technician reads and writes the messages of their own job; the student reads the technician's name.
10. The technician is sent the student's name, place and best time, and no account ID, telephone number or e-mail address.

## Questions a reviewer may ask

**How do you know a technician cannot read another technician's
reports?** Three things. The page does not say whose jobs to list; the
server takes that from the session. The database query asks only for
reports assigned to that account. And the rule is applied again to each
row and to every single report, history, photo, message thread and
change, where a report of somebody else is "not found". Unit tests cover
the rule with two technicians, an unassigned report and a report with a
name only. A server test tries it with real reports of another technician
and of nobody, for reading and for eight kinds of change.

**Why "not found" and not "refused"?** "Refused" says that the report
exists. "Not found" says nothing. It is the same answer a student gets
for another student's report and a warden for another dormitory's.

**Why did a technician see every report before?** The first version
treated technicians as staff who may read everything. The upgrade
document asks for "My jobs", and the owner accepted the narrower rule
(D73). It is also less personal data in front of each person.

**Why can the technician now set the visit time?** It is the
technician's own visit, and the document asks for it. The office can
still set and move it. Every change is in the history with the role of
who made it, and the student is told each time.

**Why does the student see the technician's name on a message but not an
administrator's?** The student already sees which technician has the
report. The office answers as one office; the name of the person at the
desk is not needed (FR-REP-14).

**Why is the student's best time sent to the technician?** The student
wrote it so that a visit can be planned. Only the technician of the job
gets it, and only with that job.

**Why did older tests change?** They stated the old rule: every technician
reads every report, only the office plans, a technician is no part of the
messages. Each was rewritten to state the new rule, and each keeps a case
that must still be refused.

**What was not tested?** The browser check used made-up jobs inside the
page, so no real job, visit code, message or notification went through the
new page itself; the server tests sent those requests directly. Thirteen
of the twenty-three server test files were not run for this step. No
screen reader was used.

**Why did eight server tests fail on the first run?** Seven were test
lines the assistant had not updated for the new rule; it had counted 25
places and there were 32. The server did what the rule says. One was an
older test that compared how a date is spelled and not which moment it
is. The tests were corrected, the code was not changed, and the four files
passed on the second run.
