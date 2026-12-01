# Rejecting a report, closing with a reason, and who closed it

Thesis material for Phase 4 of the upgrade (`docs/dfrmms-upgrade.md`),
Step D, on the branch `dfrmms-upgrade`: requirements FR-REP-21 to
FR-REP-24. Everything under a heading exists in the code. Section 8 says
exactly which tests were run and what was not tested.

Status on 2026-12-01: written; unit tests, lint, type-check and build pass.
The four additions to the database were made on 2026-12-01 with the
owner's word (section 7). The server tests of this step passed on
2026-12-01 (14 of 14, section 8): test reports were closed with a reason,
rejected, reopened and confirmed through the real routes. The pages were
looked at in a browser with made-up reports that a script put into the
page. No report of a real student has been closed or rejected with this
code yet. Merged into `main` and deployed on 2026-12-01 with the owner's
word. This is the last step of Phase
4.

## 1. What the owner asked for

From the document, Part 4: "Rejected: not a fault. The student sees the
reason." and "Only the student can close a report."

The owner decided otherwise on the second point on 2026-11-29: the
student closes the report, and **an administrator may close it with a
reason**; the statistics will count the two separately (D53). The earlier
decision wins.

From the accepted plan for Phase 4, Step D: the status "Rejected", set by
an administrator with a reason the student reads; an administrator closes
a report only with a reason; who closed it is recorded: the student, an
administrator, or the automatic closing after seven days. "Reviewed" and
"Waiting for parts" come in Phase 5 (D67).

## 2. How a report ends (FR-REP-23)

A report ends in one of four ways (`lib/closing.ts`):

| Kind | Who | Reason |
|---|---|---|
| `student` | The student confirmed the repair ("Yes, it is fixed") | none |
| `system` | Nobody answered within seven days; the report closed by itself | none |
| `admin` | An administrator closed it | required; the student reads it |
| `rejected` | An administrator rejected it as not a fault | required; the student reads it |

All four are stored as the status "closed", with the kind, the reason and
the time of closing beside it. Each way of closing writes its own kind;
no code closes a report without one.

- The student reads on the report who ended it and why: "Closed by the
  dormitory office.", "Rejected by the dormitory office: it was not
  accepted as a fault.", "Closed automatically, because no answer came
  within 7 days.", each with the reason when there is one. A student never
  reads the word "administrator".
- Staff read the same in the panel of the reports queue, in their words.
- **Opening a closed report again** clears how it ended. The history
  keeps the reason.
- **A report closed before this step** has no stored kind. If it shows a
  confirmation by the student or the automatic closing, that is what is
  said. Otherwise the panel says plainly: "Closed. Who closed it was not
  recorded at that time."
- How a report ended is set by the server only. A request cannot write
  it.

## 3. Closing with a reason (FR-REP-22)

An administrator who closes a report must give a reason of 5 to 300
characters. Without one the server refuses the change and the report
stays as it is.

- In the panel, choosing "Closed" shows a field "Reason (the student reads
  it)". The button waits until the reason is long enough, then asks "Close
  this report? The student reads your reason." Only "Yes, change it" sends
  it.
- The reason is kept on the report and in the history line of the change.
- No other change of status asks for a reason. A technician marks work as
  repaired without one, as before, and still cannot close a report.
- The student gets the notification they got before ("Your report was
  closed"). The reason is read on the report, not in the notification.

**This changes what the server accepts.** Before this step an
administrator could close a report with no reason. Three older server
tests did exactly that and now send a reason; one of them also checks
that closing without a reason is refused.

## 4. Rejecting (FR-REP-21)

An administrator can reject a report as "not a fault", with a reason the
student reads.

- **Only before work has started**: while the report waits ("open") or has
  a technician who has not started ("assigned"). Later the administrator
  closes it with a reason instead.
- In the panel the list of statuses has one more line, "Rejected (not a
  fault)", while the report can be rejected. It shows the same field for
  the reason and asks "Reject this report as not a fault? The student
  reads your reason."
- The student and the technician (if one was assigned) get a notification
  ("Your report was rejected"). The reason is never in it.
- The history has a line of its own kind: "Rejected: not accepted as a
  fault", with the reason.
- Since Phase 5, Step A the warden of the report's dormitory rejects too,
  but only a new report that nobody is assigned to (`docs/warden-reports.md`).

## 5. A rejected report is a closed report (FR-REP-24)

**"Rejected" is shown as a status, and it is not a stored status.** The
database keeps its five statuses. A rejected report is a closed report
whose kind of ending is "rejected".

What people see:

- In the student's list and on the report: "Rejected", and the row of
  steps ends in "Rejected" with the steps in between marked as not done.
- In the reports queue: "Rejected" in the status column and in the panel.

What follows without being written a second time, because the report is
closed: it takes no more messages; no visit can be planned; nobody can
join it with "Me too"; it is not in the list of open reports of a shared
area; it counts as closed in the student's row of numbers, as the plan
says; the queue hides it with the other closed reports.

Why this way and not a sixth stored status is the first question at the
end.

## 6. Choices made by the assistant (D71)

See D71 in `docs/build-plan.md`. In short: "Rejected" is stored as closed
with a kind, not as a new status, and this differs from the wording of
the accepted plan; a rejection is possible only before work has started;
the reason has 5 to 300 characters, like the reason for a new urgency;
the reason is never in a notification; reopening clears how the report
ended; older closed reports are not rewritten.

## 7. The database

`npm run appwrite:check` on 2026-12-01, project `6afa1cbf000cec97cead`:
292 items present, 4 additions missing.

| Addition | Why |
|---|---|
| Column `fault_reports.closeKind` (list: student, system, admin, rejected; optional) | How the report ended |
| Column `fault_reports.closeReason` (text, 300 characters, optional) | The administrator's reason |
| Column `fault_reports.closedAt` (date and time, optional) | When it was closed |
| Value "rejected" in the list column `status_log.type` | The history line of a rejection |

No column is changed in kind or dropped, no value is removed, no existing
row is changed. The list of statuses of a report is not touched.

**Made on 2026-12-01** with the owner's word ("Yes, add them"). The script
reported 4 created: the three columns and the value. Read back the same
day: the check says 295 present and none missing; `closeKind` accepts the
four kinds and is optional; `closeReason` is a text of 300 characters;
the list of statuses of a report still holds its five values; the list of
history kinds holds its fourteen old values and "rejected"; the three new
columns are empty on all six existing reports, and no report was changed
(the newest change to a report is of 2026-11-30).

Every way of closing a report (also the student's "Yes, it is fixed" and
the nightly automatic closing) writes the kind of ending. Before the
columns existed that write would have failed, which is why this step
could not go to the live site without them.

## 8. Tests

Unit tests (`npm test` on 2026-12-01: **769 of 769** over 29 files).
`tests/unit/closing.test.ts` has 20 tests and passed on its first run: who
may reject and when; the reason; that the server checks the right before
the reason; that the reason is never in a notification; the words of the
history; when a reason is needed; that every way of closing writes its
kind and none closes without one; what an older closed report shows;
what reopening clears; the words for the student and for staff; that
"rejected" is not a stored status and that the rules of a closed report
hold for it; the row of steps; the words in both languages.

After the change two other unit tests failed, and both were changed on
purpose:

- The older test of what the panel leaves out (`reports-queue.test.ts`,
  FR-ADM-10) listed "Message to student" and "Rejected" among the things
  that are not built. Both are built now (Steps B and D) and left the
  list. Every other item of the list stays. The test now also says that
  the panel has exactly one text box, the reason for closing or rejecting.
- A test of Step B quoted a line of the server that this step wrote in
  another shape. The behaviour it checks (a planned visit ends with the
  status) is unchanged; the quoted line was updated.

`npm run lint`: 0 errors, 2 older warnings. `npx tsc --noEmit` and `npm run
build`: pass.

Server tests: `tests/api/closing.test.ts` (14 tests), **14 of 14**,
run on 2026-12-01 with the owner's word ("Try once, then update"), together
with the file of the other step: **33 of 33 in one run** (2 files, 139 s,
none skipped), against the local server and the live project with test
accounts only. Read back afterwards: the project held what it held before
(6 reports, 7 history lines, no message, no join, the same 48 log
entries), so the tests removed everything they had made.
It covers closing without a reason, too short and too long;
closing with a reason; who cannot close; reopening; rejecting by each
role; rejecting without a reason; rejecting after work started; the
notification without the reason; that a rejected report takes no message
and no visit time and counts as closed; that the student's confirmation
is stored as closed by the student; that a request cannot write how a
report ended. Seven lines of other server test files that close a report
as an administrator now send a reason.

In a browser (local server, 2026-12-01), with **made-up reports that a
script put into the page in place of the server's answers; nothing was
sent to the server and nothing was written to the database**. Student: a
rejected report in the list ("Rejected", "Step 5 of 5: Rejected"); the
report itself with the row of steps ending in "Rejected", the box with
who rejected it and the reason. Administrator: the queue with "Open",
"Rejected" and "Closed" in the status column; for an open report the
choices "Closed" and "Rejected (not a fault)", the field for the reason,
the button that waits for five characters, the question before sending
(answered "Cancel"); the same at 360 px without sideways scrolling and
with every control at least 44 px tall; a rejected report with "Rejected
by an administrator (not a fault)", its reason, and "Open" as the only
choice. Two things seen there were corrected: the line of the row of
steps into "Rejected" is no longer drawn as if the steps before it had
happened, and a closed report without a technician shows a dash in place
of "Not assigned yet". After the additions, once, with the real database and
the test administrator, **reading only**: the lists of closed, resolved
and assigned reports answered 200, and each of the six real reports came
back with no kind of ending, no reason and no time of closing, which is
right for reports closed before this step. **Not tried:** any real
closing or rejecting, the notifications, any refusal of the server. Not
tried at all: a screen reader.

## 9. Limitations and not implemented

- This step changes how every report is closed. Closing by an
  administrator, rejecting, reopening and the student's confirmation were
  tried by the server tests. **The nightly automatic closing was not
  tried with this code**: its server test is in a file that has not been
  run since Step A.
- The server tests of Step B (22 tests) are written and not run, and the
  seventeen older files have not been run since Step A, also not after
  the changes of Steps B to D to how a report is written.
- A warden rejects only new reports of their own dormitory (Phase 5, Step
  A). The sentences "Rejected by the dormitory office" and "Rejected by an
  administrator" are shown for a warden's rejection too; the history names
  the warden.
- The queue has no filter for rejected reports; they are among the closed
  ones.
- Reports closed before this step do not say who closed them, unless the
  student's confirmation or the automatic closing shows it.
- The student cannot answer a rejection on the report itself: a closed
  report takes no messages. The report says "If the fault is still there,
  send a new report."
- A report closed by an administrator can be opened again by an
  administrator; the student cannot ask for that on the page.
- The statistics that count the four kinds of ending are Phase 7.
- The server's refusals and the texts of notifications are English.
- The Lithuanian text is an unchecked draft (D44).

## How it works in ten lines

1. A report ends in one of four ways: confirmed by the student, closed by itself, closed by an administrator, rejected.
2. All four are stored as "closed", with the kind, the reason and the time beside it.
3. An administrator cannot close a report without a reason of 5 to 300 characters.
4. An administrator can reject a report as not a fault, with a reason, only before work has started.
5. The server checks the role and the rule first, then the reason, and writes all in one transaction.
6. The reason is kept on the report and in the history; it is never in a notification.
7. The student reads who ended the report and why, and never the word "administrator".
8. "Rejected" is shown as a status but is a closed report, so every rule for closed reports holds.
9. Opening a report again clears how it ended; the history keeps it.
10. A request cannot write how a report ended: only the server does.

## Questions a reviewer may ask

**Why is "Rejected" not a sixth status?** About thirty places in the code
decide something from the status "closed": no more messages, no visit, no
joining, the counts, the filters, the steps. A sixth status would have to
be added to each of them, and a place that was missed would treat a
rejected report as still open. Storing it as closed with a kind makes all
of those rules hold at once. It is how issue trackers do it: closed, with
a reason for closing. People still read "Rejected".

**What does the plan say, and does this agree with it?** The accepted plan
says "the status Rejected". What people see agrees with it. How it is
stored differs, and that is written down as D71 so the owner can change
it.

**Why must an administrator give a reason?** A student whose report
disappears without a word does not know whether to wait, to send it again
or to complain. The reason costs the administrator a sentence and is kept
in the history, where it can be checked later.

**Why can a report not be rejected after work has started?** Once a
technician has been at the place, "it is not a fault" is no longer an
office decision made from the report. The administrator then closes the
report with a reason, which is recorded as closed by an administrator.

**Can a student forge who closed a report?** No. The kind of ending is
written only by the server's own code, one line for each way of closing.
Nothing in a request is copied into it; a server test sends such fields
and checks that they are ignored.

**What about reports that were closed before?** They are not rewritten. A
report that shows the student's confirmation or the automatic closing is
said to have ended that way. For the others the site says that who closed
them was not recorded.

**What was not tested?** The server tests of this step are written and not
run. The browser check used made-up data inside the page. No screen
reader was used.
