# My reports: steps, visit time and messages

Thesis material for Phase 4 of the upgrade (`docs/dfrmms-upgrade.md`),
Step B, on the branch `dfrmms-upgrade`: requirements FR-REP-09 to
FR-REP-16. Everything under a heading exists in the code. Section 10 says
exactly which tests were run and what was not tested.

Status on 2026-12-01: written; unit tests, lint, type-check and build pass.
The five additions to the database were made on 2026-12-01 with the
owner's word (section 9). **The server tests were not run when this step
went live:** asked how to update the live site, the owner chose "Database
and merge, no tests" (section 10). **They first ran later the same day,
with Phase 5, Step B: 22 of 22** (21 in the first run; one test compared
the spelling of a date and was corrected; `docs/technician-jobs.md`,
section 9). The pages were looked at in a browser with made-up
reports that a script put into the page, and once, reading only, with the
real database. Merged into `main` and deployed on 2026-12-01 with the
owner's word, **without the server tests having been run**. Step C is written
(`docs/me-too.md`); Step D is written too (`docs/closing.md`).

## 1. What the owner asked for

Phase 4 of the document, the part "My reports": the list, and for each
report the progress steps, the assigned person and the visit time, messages
with staff, and "Is it fixed?" (yes closes the report and asks for a
rating, no reopens it).

From the accepted plan for Phase 4 (section "Plan for Phase 4" in
`docs/dfrmms-progress.md`), Step B: the steps in a row with the present
one marked; the technician's name and the planned visit time, set by the
administrator in the panel of the reports queue; messages between the
student and the office about one report, never changed or removed, with a
length limit, an hourly limit and a notification to the other side; "Is it
fixed?" as it is (D66). The rest of the student's page moves to the two
language files.

The administrator's panel follows the owner's prototype
(`phase5-reports-queue`), which has a box "Message to student" under
"Assign to" and "Status".

## 2. The steps of a report (FR-REP-09)

One report shows a row of five steps: **Sent, Technician assigned, Being
repaired, Repaired, Closed**. These are the five stored statuses in their
order. Nothing new is stored for the row (`lib/report-steps.ts`).

- The present step is marked with a heavy ring and bold words. The steps
  behind it have a filled circle with a tick. The steps still to come have
  a light ring. Shape and weight carry the meaning; there is no colour.
- A screen reader hears each step with its state ("Sent, done";
  "Technician assigned, now"), and the present step has `aria-current`.
- Each card of the list has the same in one line: five short bars and
  "Step 2 of 5: Technician assigned".

**The row does not claim a step that the records do not show.** A report
can be closed without a repair (the office closes a duplicate). For a
closed report an earlier step counts as done only when the report carries
its trace: a technician's name, the time work started, the time it was
marked as repaired. A step without a trace gets a dashed ring and the
words "no record".

A report sent back as "not fixed" stands at "Technician assigned" again:
the row follows the present status, not the furthest point ever reached.

## 3. The technician and the planned visit, as the student sees them (FR-REP-10)

One report shows the technician's name, or "Not assigned yet". While a
technician is named and the repair is not finished, it also shows the
planned visit:

| What is stored | What the student reads |
|---|---|
| No time | "No time is planned yet." |
| A time that is still to come | The day and the time, for example "3 Dec, 14:30" |
| A time that is over, and work has not started | "The planned time, 3 Dec, 14:30, has passed. If nobody came, write to the dormitory office below." |

The card of the report in the list says "Visit planned: 3 Dec, 14:30"
while the time is to come. The technician's own page shows the same line
on the job.

Every time is written on the dormitory's clock (Europe/Vilnius), whatever
the reader's own computer is set to.

## 4. Setting the visit time (FR-REP-11)

An administrator sets it in the panel of the reports queue, in a block
"Planned visit" between "Assign to" and "Status": a day, a time, the button
"Set the time", and "Remove the time" when one is planned. Like every
change in that panel, the button first asks ("Plan the visit for 3 Dec,
14:30?") and only "Yes, change it" sends it.

Rules (`lib/visit-time.ts`), all checked again on the server:

- **Who:** an administrator. A student, a technician and a warden are
  refused. (Since Phase 5, Step B the technician the report is assigned
  to sets it too: `docs/technician-jobs.md`.)
- **When:** while a technician is named and the status is "assigned" or
  "in progress". Without a technician the panel says "Assign a technician
  first"; for a repaired or closed report it says that the repair is
  finished.
- **Which time:** a time that is still to come, at most 60 days ahead
  (`visitPlanMaxDays` in the settings file).
- **The clock:** the day and the time are typed as the dormitory's clock
  shows them and stored in UTC. A day that does not exist (31 February)
  and the hour that is skipped when the clocks go forward are refused.
- **A plan is a plan.** Setting a time does not start the work and does
  not change the status. Work still starts only through the visit itself
  (the code at the door, module B3).
- **A plan holds for the status and the technician it was made for.** When
  the status changes or another technician is assigned, the server removes
  the time in the same write. Nothing is written for a report that never
  had a plan.

The student and the technician get a notification with the time ("A visit
time was set for your report", "The visit ... was moved", "The planned
visit ... was cancelled"). The administrator who made the change gets
none. The history of the report keeps a line "Visit planned for ...",
"Visit moved from ... to ..." or "Planned visit removed".

## 5. Messages (FR-REP-12 to FR-REP-14)

One report has a box "Messages". The student writes to the dormitory
office and the office answers there; the administrator's panel has the
same box under "Status", labelled "Message to student" as in the
prototype.

**Who (FR-REP-12).** Only the student who sent the report and
administrators read and write (`lib/report-messages.ts`). The route lets in
a student or an administrator and nobody else; a technician and a warden
were refused there when this step was written, also the technician the
report is assigned to. (Changed in Phase 5: the warden of the report's
dormitory joined in Step A, the technician the report is assigned to in
Step B.) Another student gets "not found", because the report
itself is not theirs to see. A closed report takes no more messages and
still shows the ones it has; a reopened report takes messages again.

**Kept as written (FR-REP-13).**

- A message is added and never changed or removed. The server module has
  no function that updates or deletes a row of the table, and the address
  answers no PATCH, PUT or DELETE. The box says so before sending.
- A message has 1 to 1000 characters after trimming (`messageMaxLength`).
- A student can send 10 messages in any 60 minutes over all their
  reports, an administrator 60 (`messagesPerHour`,
  `staffMessagesPerHour`). The server counts and writes under a lock, so
  two messages sent at the same moment cannot both pass the limit. A
  refusal is written to the security event log.
- The message, the trace on the report and the notification are written in
  one transaction.
- In the administrator's panel sending first asks "Send this message to
  the student?", like every change there. The student sends with one
  button.

**What the other side learns (FR-REP-14).**

- The other side gets a notification: a student's message goes to every
  administrator, an administrator's message to the student. The writer
  gets none.
- The notification says that a message came and for which report. **The
  text of the message is never in it**: the rule that builds it does not
  receive the text. The message is read on the report, where access is
  checked again.
- What is sent to a page holds no account ID. It says whether the reader
  wrote the message (`mine`) and from which side it came.
- A student never gets the name of the administrator who wrote: the page
  writes "Dormitory office". An administrator sees the student's name and
  the names of colleagues.

There is no live connection. New messages appear when the report is opened
and with the button "Check for new messages".

## 6. Who waits for an answer (FR-REP-16)

A report remembers when its last message was written and by which side
("student" or "office"), not what it said. From that:

- the reports queue marks a report "Student wrote, no answer yet", in the
  table and on the phone cards;
- the student's list marks a report "Message from the dormitory office".

The mark goes when the other side answers or the report is closed. It is
not a "read" mark: the site does not record who has read what.

This trace is sent only to those who may read the messages. A technician
who opens the report gets neither value.

## 7. Words and dates (FR-REP-15)

"My reports", one report, the edit form, the messages, the steps, "Is it
fixed?", the box of the visit code and the history take every word from
the two language files (161 new texts in each). The history list is used
on the administrator's and the technician's pages too, so it now follows
the reader's language there as well.

- How a history line is said is a rule of its own
  (`lib/history-words.ts`): a student reads the plain status words, staff
  the short ones; what a person typed (a reason, a note) is shown as typed.
- The edit form checks with the same rule as the form for a new report and
  names the first missing thing in the reader's language.
- Dates on these pages are written on the dormitory's clock. Before, some
  used the clock and the habits of the reader's browser.
- The filter buttons of "My reports" are at least 44 px tall; the one that
  is on has a heavier border and bold words.

"Is it fixed?" works as before (module B2, D66): yes closes the report and
asks for a rating; no sends it back to "Assigned" with the student's
reason. Only its words moved to the language files.

## 8. Choices made by the assistant (D69)

See D69 in `docs/build-plan.md`. In short: a closed report takes no
messages; the student reads "Dormitory office", not a name; the limits are
10 and 60 an hour; the mark in the lists means "the other side wrote
last", not "unread"; a plan ends with the status or the technician; the
technician sees the planned time now and sets it in Phase 5; no history
line is written for a message, because the table of messages is its own
record.

## 9. The database

`npm run appwrite:check` on 2026-12-01, project `6afa1cbf000cec97cead`:
272 items present, 5 additions missing (the script prints the new table on
two lines, so it says "missing: 6").

| Addition | Why |
|---|---|
| Column `fault_reports.visitAt` (date and time, optional) | The planned time of the visit |
| Column `fault_reports.lastMessageAt` (date and time, optional) | When the last message was written |
| Column `fault_reports.lastMessageFrom` (list: student, office; optional) | Which side wrote it |
| Value "visit-planned" in the list column `status_log.type` | The history line of a visit time |
| Table `report_messages` with 6 columns and 2 indexes | The messages |

The columns of `report_messages`: the report, the report's owner, the
writer, the writer's role, the text (1000 characters), the time. Indexes on
the report and on the writer (for the hourly limit). Like every table it
grants no permission to anyone: only the server reads and writes it.

No column is changed in kind or dropped, no value is removed, no existing
row is changed. Adding a value to a list column is the one change the
script may make to an existing column (D33).

**Made on 2026-12-01** with the owner's word ("Database and merge, no
tests", in answer to a question that named the project). The script
reported 13 lines created: the three columns, the value, the table, its six
columns and its two indexes. Read back the same day: the check says 284
present and none missing; the three new columns of a report are optional
and empty on all six existing reports; the list of history kinds holds its
thirteen old values and the new one; the table `report_messages` grants no
permission to anyone, has its six columns and two indexes ready, and holds
no message; no existing report was changed (the newest change to a report
is of 2026-11-30).

The code writes none of the new columns for an existing flow (a report
without a plan gets no `visitAt`, the trace of a message is written only
when a message is sent).

## 10. Tests

Unit tests (`npm test` on 2026-12-01: **724 of 724** over 27 files, on the
second run; see below). `tests/unit/report-tracking.test.ts` has 43 tests:
the steps for every status and for a closed report with and without a
trace; the clock (winter, summer, a day that does not exist, the skipped
hour, the hour that comes twice); who may plan a visit and when; the time
that is over or too far ahead; when a plan ends; who may read and write
messages; the length and the hourly limit; that no code updates or deletes
a message; that a message as sent to a page holds no account ID and no
administrator's name for a student; who is told about a message and that
the rule does not receive its text; the mark "waits for an answer"; the
words of every kind of history line; that no English is written into the
pages; that every new text has a Lithuanian draft.

Two things about that day's runs:

- The first run after the change: 679 of 681. Two older tests noticed the
  change. One requires a Lithuanian text to differ from the English one;
  a new text held only placeholders, and the code was changed (the line is
  put together in the component). The other counted the buttons of the
  panel that ask before a change: 3 before, 5 now, because the two buttons
  of the planned visit were added **on purpose**. That test was updated to
  cover the two new buttons (`tests/unit/reports-queue.test.ts`,
  FR-UX-31); nothing in it was made weaker.
- One full run ended 723 of 724: an older test (`platform.test.ts`,
  SEC-04) ran into its 5-second limit while loading a module. Run alone it
  passed (49 of 49), and the next full run was 724 of 724. It is a timing
  limit on a busy computer, not a wrong result, and it is written here
  because it happened.

`npm run lint`: 0 errors, 2 older warnings. `npx tsc --noEmit` and `npm run
build`: pass.

Server tests: `tests/api/report-tracking.test.ts` (22 tests) is written and
**not run**. The assistant recommended running all server tests before the
live site is updated; the owner chose "Database and merge, no tests" on
2026-12-01. So the server part of this step (storing a message, the hourly
limit, storing and removing a visit time, the notifications, the
refusals) has not been tested against the server, and the older server
tests have not been run since the change to how a report is written
(`change` in `lib/server/reports.ts`). The file covers the
working path and the refusals for messages (not signed in, another site,
another student, technician, warden, empty, too long, a body that names
another writer, the hourly limit, a closed report, PATCH and DELETE) and
for the visit time (student, technician, warden, a day that does not
exist, a time that is over, too far ahead, moved, removed, another
technician, a change of status). It uses two reports of two test residents
and removes them, their history, their messages and the notifications they
caused. The clean-up of the tests (`removeReport`, `scripts/test-cleanup.mjs`)
now removes the messages of a test report too.

In a browser (local server, 2026-12-01), with **made-up reports that a
script put into the page in place of the server's answers; nothing was
sent to the server and nothing was written to the database**: the list
with the step line, "Visit planned" and "Message from the dormitory
office"; one report with the steps row, the technician, the planned visit,
the messages and the history line of the visit; the same at 360 px and in
Lithuanian, with nothing running off the side; the administrator's queue
with the mark "Student wrote, no answer yet"; the block "Planned visit"
(a day in the past is refused with words, a day to come asks "Plan the
visit for ...?"); the box "Message to student" (it asks before sending,
and an answer of refusal is shown while the typed text stays). After the
database additions, once, with the real database and the test
administrator, **reading only**: one report of the queue was opened; the
box of messages asked the server and showed "No messages yet." (answer
200), and the block "Planned visit" showed "no time is planned". Nothing
was sent. **Not tried:** storing a message, storing a visit time, the
notifications, any refusal of the server. Not tried at all: a screen
reader.

## 11. Limitations and not implemented

- The server tests of this step were not run before it went to the live
  site (the owner's decision of 2026-12-01). They ran later that day (22
  of 22, with test accounts). No real person has stored a message or a
  visit time yet.
- No live updates: a new message appears when the report is opened or
  "Check for new messages" is pressed. The notification bell tells the
  reader that one came.
- The mark in the lists says who wrote last. The site does not record
  whether a message was read.
- A report shows its newest 200 messages.
- When this step was written the technician could not read or write
  messages and could not set the planned time. Both changed in Phase 5,
  Step B, for the technician the report is assigned to
  (`docs/technician-jobs.md`). The warden of the report's dormitory reads
  and writes messages since Phase 5, Step A (`docs/warden-reports.md`).
- The history shows the name of the administrator who acted, as it did
  before this step; only the messages hide it from the student.
- The server's refusals are English, also for a reader of Lithuanian. The
  texts of notifications are English and are stored as written.
- The technician's page is still English, except its history list.
- The Lithuanian text is an unchecked draft (D44).
- "Me too" is Step C (`docs/me-too.md`). "Rejected" and closing with a
  reason are Step D (`docs/closing.md`).

## 12. Who reads the messages, and who wrote (FR-REP-25, FR-REP-26)

Added on 2026-12-07. Group A, item 1, of the owner's order
(`docs/build-order-2026-12-07.md`): "under the message box, say who sees
them (the student, the dormitory office, the warden of that dormitory, the
assigned technician). Show who wrote each message by role."

**Checked first.** The four readers in the order are the four the server
lets in. `canReadMessages` in `lib/report-messages.ts` lets in every
administrator, the student who sent the report, the warden of the report's
dormitory and the technician the report is assigned to. Everybody else
gets "not found".

**The note (FR-REP-25).** Under the message field stands: "Who can read
these messages: you, the dormitory office, the warden of this dormitory
and the technician assigned to this report (when there is one). Nobody
else." Staff read "the student who sent the report" in place of "you". A
closed report takes no new message and shows the same note under its
messages. The four readers come from one list, `MESSAGE_READERS`, which
stands beside the rule in the same module, and the message field points to
the note for screen readers. The student's page, the technician's page,
the warden's page and the panel of the reports queue all use this one box.

**The writer (FR-REP-26).** Each message has a line that says who wrote
it:

| The reader | Own message | A student's | An administrator's | A warden's | A technician's |
|---|---|---|---|---|---|
| The student | "You" | - | "Dormitory office" | "Warden" | "Technician" and the name |
| Staff | "You" | "Student" and the name | "Dormitory office" and the name | "Warden" and the name | "Technician" and the name |

- The role is the one stored with the message when it was written
  (`authorRole`). Nothing new is stored. A stored role the code does not
  know is shown as "Dormitory office", never as the student.
- The view of a message got one more field, `writer`. It now holds seven
  things: the ID of the message, the text, the time, the side, the writer,
  whether the reader wrote it, and a name or nothing. It holds no account
  ID.
- Who gets a name did not change: staff read names; a student reads the
  name of a technician, which the report shows anyway, and no other.
- **Changed on purpose:** to the student a warden's message read
  "Dormitory office" until now (`docs/warden-reports.md`). It reads
  "Warden". The order asks for the role.

**Tests.** `tests/unit/report-tracking.test.ts` has two new tests. One
shows that each of the four kinds of reader the page names passes the
rule, that five kinds of other people do not, and that the page builds its
sentence from the same list. The other shows that every stored role gives
a writer and that no view holds an account ID. Two older tests of
FR-REP-14 were updated on purpose: the view has seven fields, and the
author line is "You" or a role. `tests/unit/technician-jobs.test.ts` got
the new field in one expectation. The server tests
`tests/api/report-tracking.test.ts`, `tests/api/technician-jobs.test.ts`
and `tests/api/warden-reports.test.ts` now also check the writer of each
message; no expectation was removed. They were run on 2026-12-07 with
test accounts: 61 of 62 in the first run; one test of the first file
still expected six fields and was corrected; that file again: 22 of 22.
Seen in a browser on the author's computer with made-up messages: the
note, and the lines "Dormitory office", "Warden" and "Technician" with a
made-up name.

**Limits.**

- The database holds no message yet, so no real message was ever shown
  this way.
- "When there is one" is all the note says about the technician. The rule
  looks at who the report is assigned to now: a technician who is taken
  off the report no longer reads its messages, and one who is assigned
  later reads the earlier ones too.
- The other 29 server test files were not run after this change.
- The Lithuanian words are an unchecked draft.
- The change is on the public address since the evening of 2026-12-09; it was not tried there.

## How it works in ten lines

1. One report shows five steps in a row; the present one is marked without colour.
2. A closed report shows an earlier step as done only when the report carries its trace.
3. An administrator sets the visit time in the queue's panel; the button asks before it sends.
4. The time is typed on the dormitory's clock and stored in UTC; it must be still to come.
5. The plan holds for one status and one technician; the server removes it when either changes.
6. The student and the technician are told the time; the history keeps the change.
7. Only the report's student and administrators read and write messages; the server decides.
8. A message is added once: no route changes or removes it; length and hourly limits apply.
9. The other side is told that a message came; its text is never in the notification.
10. A page gets no account ID, and a student reads "Dormitory office", not a name.

## Questions a reviewer may ask

**Why can a message not be edited or deleted?** It is part of the record
of a repair: what the student was told and when. If either side could
change it later, the record would be worth less in a dispute. A mistake is
corrected by a second message.

**Why is the text of a message not in the notification?** A notification
is read without opening the report, and the list of notifications is a
second place where the text would be stored. Keeping the text in one place
means access is checked in one place, each time it is read.

**Why does the student not see who at the office wrote?** The student
needs the answer, not the person. To the student the office is one
address. Staff see each other's names, because they need to know who
promised what.

**How do you know nobody else can read the messages?** Three layers. The
route accepts only a student or an administrator. The server then finds
the report as that caller may see it: another student gets "not found".
Then the rule `canReadMessages` is asked for that report. The table itself
grants no permission, so the browser cannot read it at all.

**What stops a flood of messages?** The hourly limit per person, counted
under a lock so that two requests at the same moment cannot both pass, a
length limit, and a record of every refusal in the security event log.

**Why is the visit time typed in Vilnius time?** The dormitory is there,
and "14:30" must mean 14:30 at the door, also when the administrator's
computer is set to another zone. The server turns it into UTC and refuses
a time that does not exist on that day's clock.

**Does setting a visit time start the work?** No. It is a plan. The work
starts only when the technician proves the visit (the code at the door,
entry the student allowed, or an emergency authorisation). That rule of
module B3 is unchanged.

**Why does a closed report not show all steps as done?** Because that
would be untrue for a report that was closed without a repair. The row
shows what the records support and marks the rest as "no record".

**What was not tested?** The server tests of this step are written and not
run, because the database additions wait for the owner. The browser check
used made-up data inside the page. No screen reader was used.
