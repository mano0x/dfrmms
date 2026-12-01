# "Me too": joining a report about a shared area

Thesis material for Phase 4 of the upgrade (`docs/dfrmms-upgrade.md`),
Step C, on the branch `dfrmms-upgrade`: requirements FR-REP-17 to
FR-REP-20. Everything under a heading exists in the code. Section 8 says
exactly which tests were run and what was not tested.

Status on 2026-12-01: written; unit tests, lint, type-check and build pass.
The one addition to the database (a new table) was made on 2026-12-01 with
the owner's word (section 7). The server tests of this step passed on 2026-12-01
(19 of 19, section 8). The pages were looked at in a browser with made-up
reports that a script put into the page, and the two reading addresses
were tried once with the real database. Merged into `main` and deployed
on 2026-12-01 with the owner's word. Step D of
Phase 4 is written too (`docs/closing.md`).

## 1. What the owner asked for

Phase 4 of the document: "In common areas, show reports that already exist
and let a student press "Me too" in place of creating a duplicate."

From the accepted plan for Phase 4, Step C: when a student chooses a common
area, the page shows the open reports for that area in their dormitory:
title, category, status and day, and never who reported it. "Me too" joins
a report in place of a duplicate. Staff see how many joined; everyone who
joined is told when the status changes.

This also covers the linking of duplicate reports of the earlier plan
(FR-UX-12) for the case where the student sees the duplicate before
sending it. Merging two reports that were both sent is the
administrator's work and belongs to Phase 5.

The site says "shared area" everywhere since module B5; the document's
"common area" is the same thing.

## 2. The list on the report form (FR-REP-17)

When the student chooses "A shared area" and then an area, the form shows a
box "Already reported in this area" under the choice. It lists the reports
about that area in the student's own dormitory that are not finished
(waiting, with a technician, being repaired), the newest first, at most 20.

Each line shows the **title**, the **category**, the **status** and the
**day**, and how many students joined. It never shows who sent the report,
its description, its photo, its room or its technician: the server does
not send them. What a student gets is nine values and nothing else
(`SharedReportView` in `lib/me-too.ts`): the report's ID, the title, the
category, the status, the area, the day, "is it mine", "did I join", and
the number who joined.

- The dormitory comes from the stay the student has today in the server's
  records. The request names an area and nothing else; a dormitory written
  into the address is not read.
- A student without a room today gets an empty list.
- A fault in a room or at a bed is never in the list, for anybody.
- The server asks the database for the right rows and then applies the
  rule again to every row it got back (`listedFor`).
- If the list cannot be loaded, the form says so and the student can still
  send a report.

**What other students can see is said on the form.** Under the list:
"Students of your dormitory can see the title, the category and the status
of a report about a shared area. They never see who sent it." A student
who reports a fault in a shared area reads this before sending.

## 3. Joining (FR-REP-18)

Each line has one of three things at its end: the button **"Me too"**, the
words "Your report", or the words "You joined".

Rules (`joinProblem` in `lib/me-too.ts`), all decided on the server:

- Only a student joins. A technician, an administrator and a warden are
  refused.
- Only a report about a shared area of the student's own dormitory. For
  any other report (another dormitory, a room, a student without a room,
  an ID that does not exist) the answer is "not found": the student learns
  nothing about it.
- Not the student's own report.
- Only while the report is not finished.
- Once. Pressing again changes nothing, and the database refuses a second
  row for the same student and report (a unique index).
- At most 20 joins by one student in any 60 minutes (`meTooPerHour` in the
  settings file). The server counts and writes under a lock; a refusal is
  written to the security event log.

The request has no body that matters: who joins comes from the session and
where they live from the server's records.

After joining the form says: "You joined this report. You are told when
its status changes. You do not need to send a new report." The form stays
usable: a student whose fault is a different one sends their own report.

**A join cannot be taken back.** There is no button and no route for it,
and no code changes or removes a row of the table. Joining says "I saw
this fault too", which stays true. See the limitations for what that
means for the student.

## 4. How many joined (FR-REP-19)

The number is counted from the rows each time it is shown. No counter is
stored with the report, so the number cannot drift away from the data.

- The student sees it in the list ("2 students joined").
- An administrator sees it in the panel of the reports queue, for a report
  about a shared area: "Also reported by: 2 more students (Me too)" or
  "Nobody else".
- The address that gives the number answers an administrator or a
  technician who may see the report, and gives a number only.

**Nobody sees who joined**: not other students, not the student who sent
the report, and in this step not staff either. Who joined leaves the
database through one function only, and that function is used to send the
notifications of section 5.

## 5. Who is told, and "Reports I joined" (FR-REP-20)

When the status of a report about a shared area changes, every student who
joined it gets a notification: "A report you joined has changed", with the
report's title, its place and the new status in plain words ("is now with
a technician", "being repaired", "repaired", "closed"). It never names the
student who sent the report or anybody else who joined.

- It does not matter what kind of change moved the status: an
  administrator's change, the technician's visit, the student's answer, or
  the automatic closing.
- A change that leaves the status (a note, a new urgency, a planned visit)
  is not sent to them.
- The server reads who joined only when a status of a shared-area report
  changes. If that read fails, nobody is told and **the change itself
  still goes through**: a missing notification must not stop a repair from
  being recorded.

"My reports" has a second list, **"Reports I joined"**, when there are
any: the same short lines, with the area. They stay in the list when the
report is finished. Nothing in it can be opened: the full report, its
history and its messages stay closed to a student who joined (the rule for
seeing a report, `canViewReport`, is unchanged).

A student who joined cannot confirm the repair; that stays with the
student who sent the report. So for them "repaired" is said plainly and
not as "please confirm".

## 6. Choices made by the assistant (D70)

See D70 in `docs/build-plan.md`. In short: the number is shown to students
too; nobody sees who joined; a join cannot be taken back; the limit is 20
an hour; no notification is sent when somebody joins; the description is
never shown to other students; the list shows at most 20 reports of an
area.

## 7. The database

`npm run appwrite:check` on 2026-12-01, project `6afa1cbf000cec97cead`:
284 items present, 1 addition missing (the script prints the new table on
two lines, so it says "missing: 2").

| Addition | Why |
|---|---|
| Table `report_followers` with 4 columns and 3 indexes | Which student joined which report, and when |

The columns: the report, the student who joined, the dormitory, the time.
Indexes on the report, on the student (for the hourly limit and for
"Reports I joined"), and a unique one on report and student together, so
that the database itself refuses a second join. Like every table it
grants no permission to anyone: only the server reads and writes it.

No existing table, column or row is changed.

**Made on 2026-12-01** with the owner's word ("Yes, add it"). The script
reported 8 lines created: the table, its four columns and its three
indexes. Read back the same day: the check says 292 present and none
missing; the table grants no permission to anyone, its columns and
indexes are ready (the unique one on report and student too), and it
holds no join; the six existing reports are unchanged (the newest change
to a report is of 2026-11-30).

Before the table existed, the two new addresses answered with an error on
the local server and the page showed nothing in that place.

## 8. Tests

Unit tests (`npm test` on 2026-12-01: **749 of 749** over 28 files).
`tests/unit/me-too.test.ts` has 25 tests: which reports are listed and
which never are; that the short form holds nine values and no person; the
area that can be asked for; who can join and who gets "not found"; the
hourly limit; that the server uses the session and its own records and no
request body; that no code changes or removes a join; that the number is
counted and not stored; that who joined leaves the database only for
notifications; who is told about a change of status and in which words;
that a failed read does not stop a change; the list "Reports I joined";
the words in both languages. The first run of this file was 24 of 25: one
check of the test itself was written too loosely (it matched a word in a
comment) and was replaced by an exact one. No code was changed for it.

`npm run lint`: 0 errors, 2 older warnings. `npx tsc --noEmit` and `npm run
build`: pass.

Server tests: `tests/api/me-too.test.ts` (19 tests), **19 of 19**,
run on 2026-12-01 with the owner's word ("Try once, then update"), together
with the file of the other step: **33 of 33 in one run** (2 files, 139 s,
none skipped), against the local server and the live project with test
accounts only. Read back afterwards: the project held what it held before
(6 reports, 7 history lines, no message, no join, the same 48 log
entries), so the tests removed everything they had made.
It covers the list (same dormitory, another
dormitory, no room, a room fault, a wrong area, other roles), joining
(twice, a body that names somebody else, the own report, "not found",
other roles, another site, a finished report, the hourly limit, no PATCH
or DELETE), the number, the notifications and "Reports I joined". It uses
four reports of a test resident and removes them and every join of a test
resident afterwards. The clean-up of the tests now removes joins too.

In a browser (local server, 2026-12-01), with **made-up reports that a
script put into the page in place of the server's answers; nothing was
sent to the server and nothing was written to the database**: the box
"Already reported in this area" after choosing "Kitchen", with the three
endings of a line ("Me too", "Your report", "You joined"); pressing "Me
too" (the line changed to "You joined", the number rose, the note
appeared); "Reports I joined" in "My reports"; the same at 360 px and in
Lithuanian, with nothing running off the side and every button at least
44 px tall. **Not looked at:** the number in the administrator's panel.
After the table was added, once, with the real
database and the test student, **reading only**: the address of "Reports I
joined" answered 200; the list for the kitchen and for the corridor
answered 200 with no report; an area that does not exist was refused
(400). **Not tried:** a real join, the limit, the notifications, any
other refusal of the server. Not tried at all: a screen reader.

## 9. Limitations and not implemented

- No real student has pressed "Me too" yet. The server tests did, with
  test residents, and removed what they made.
- A join cannot be taken back. A student who pressed the wrong line gets
  that report's notifications until it is closed. This is a deliberate
  simplification; a way to leave would need its own rule about what
  "removed" means in a table that is only added to.
- The title of a report about a shared area is visible to the students of
  that dormitory. A student can write something personal into a title.
  The form says who can see it; nothing checks what is typed.
- Staff see how many joined and not who. Whether staff should see the
  names is a question for Phase 5.
- The technician's page does not show the number yet; the address
  answers a technician. Since Phase 5, Step B it answers only the
  technician the report is assigned to (`docs/technician-jobs.md`).
- A student who moves to another dormitory keeps the reports they joined
  in their list.
- Merging two reports that were both sent is not built (Phase 5).
- No live updates: the list is read when the area is chosen.
- The server's refusals and the texts of notifications are English.
- The Lithuanian text is an unchecked draft (D44).
- "Rejected" and closing with a reason are Step D (`docs/closing.md`).

## How it works in ten lines

1. Choosing a shared area on the form asks the server for the unfinished reports of that area.
2. The server takes the student's dormitory from their stay, never from the request.
3. It answers with nine values per report: no name, no description, no photo.
4. "Me too" sends only the report's ID; who joins is the signed-in student.
5. The server refuses the own report, a finished report, and anybody who is not a student.
6. A report of another dormitory, or a room fault, is answered "not found".
7. One row per student and report; the database refuses a second one; there is an hourly limit.
8. The number who joined is counted from the rows each time; nobody sees who joined.
9. When the status of the report changes, everyone who joined gets a notification without names.
10. "My reports" lists the reports a student joined, in the short form, with nothing to open.

## Questions a reviewer may ask

**Why may other students see a report at all?** A broken kitchen sink is
seen by everybody who uses the kitchen. Showing that it is already
reported saves the office ten copies of the same report and tells the
student that somebody is on it. Only the title, the category, the status
and the day are shown, and only for shared areas of the student's own
dormitory.

**How do you know the sender stays unknown?** The server builds what it
sends from a type that has no field for the sender, the room or the
description, and a unit test checks the list of fields. The account ID of
the sender is used on the server for one yes/no answer ("is it mine?") and
is not sent.

**Can a student find out about reports of another dormitory by trying
IDs?** No. For a report they may not join because it is in another
dormitory or about a room, the answer is "not found", the same as for an
ID that does not exist.

**Why can a join not be removed?** The table is only added to, like the
history and the messages. A way to leave would have to mark a row as left
and decide what the number then means. For a first version the cost of a
wrong press is small: a few notifications.

**Why is the number counted each time and not stored?** A stored counter
can disagree with the rows it counts, for example after two presses at the
same moment. Counting is one cheap question to the database.

**What happens if the notifications for those who joined fail?** The read
of who joined is separate from the change. If it fails, the change is
still saved with its history, and nobody who joined is told. The other
way round would let a broken side table stop repairs from being recorded.

**What was not tested?** The server tests of this step are written and not
run. The browser check used made-up data inside the page. The number in
the administrator's panel was not looked at. No screen reader was used.
