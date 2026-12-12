# Merging duplicate reports (FR-REP-29, FR-REP-30)

Written on 2026-12-08. Group E of the owner's order of 2026-12-07, item 14.
Decision D105.

## 1. What the owner asked for

"Merging duplicate reports." The simplest version that really works.

## 2. What merging means here

Two students sometimes report the same fault. The administrator then
merges the later report into the one that is kept.

- The merged report is **closed** with the ending "duplicate". It
  remembers which report was kept.
- **Nothing is deleted and nothing is copied.** Each report keeps its own
  text, photo, messages and history.
- Both reports get a line in their history: "Merged into an earlier
  report about the same fault; report closed" on the one, "Another report
  about the same fault was merged into this one" on the other.
- The student of the merged report is told at once. The notice says
  nothing about the other report.
- When the kept report is marked as repaired, the students of the reports
  merged into it are told (FR-REP-30).
- An administrator can open a merged report again. It is then a report
  of its own again and forgets the other one.

## 3. On the page

In the administrator's queue (`/admin`), in the panel of a report on which
no work has started: the box "Duplicate report" with the button "Merge
into another report". It opens a list "Report to keep" and asks before it
merges. The list holds at most 20 unfinished reports of the same
dormitory, the most likely first:

1. the same place and the same kind of fault,
2. the same place,
3. the same kind of fault,
4. the rest, the newest first.

A line of the list shows the title, the kind, the status, the place and
the day. It names no student.

The panel of a kept report says how many reports were merged into it. The
panel of a merged report says "Merged into: ..." with the title of the
kept report. The student reads on their own report: "Closed as a
duplicate: the dormitory office merged it into an earlier report about
the same fault. You are told when that report is repaired."

## 4. Rules on the server

| Rule | Where |
|---|---|
| Only an administrator merges and gets the list | `mergeProblem` in `lib/duplicates.ts`; `mergeReport`, `duplicateInfo` in `lib/server/reports.ts`; both routes ask `requireCaller(request, ["admin"])` |
| Only a report on which no work has started (open, or assigned and not started) | `canBeRejected` in `lib/closing.ts` |
| Only into another unfinished report of the same dormitory that is not itself a duplicate; never into itself | `mergeProblem`, `isCandidate` |
| The closing, both history lines, the notice and a void visit code are one transaction | `change(...)` with `alongside` in `mergeReport` |
| One merge at a time in a dormitory, so two reports are never merged into each other by two presses | `oneAtATime("report-merge", dormitoryId)` |
| Only an administrator is sent which report a duplicate was merged into | `duplicateOfId` is set to null for every other viewer in `lib/server/reports.ts` |
| A merged report that is opened again forgets the kept one | `change(...)`: `duplicateOfId: null` when the status is no longer "closed" |
| When the kept report is marked as repaired, at most 50 students of merged reports are told; a student who is told about the repair anyway is not told twice | `duplicateSendersOf`, `repairedNotice`, `DUPLICATES_TOLD_MAX` |

Addresses: `GET /api/reports/<id>/duplicates` (the list and the counts)
and `PATCH /api/reports/<id>` with `{ "action": "merge", "intoId": "..." }`.

## 5. Data

One new column in the table `fault_reports`, `duplicateOfId`, with an
index; one new value "duplicate" of `closeKind`; one new value "merged" of
`status_log.type`. Added on 2026-12-08 with the owner's approval. No new
table.

| What | Where | Who reads it |
|------|-------|--------------|
| Which report a duplicate was merged into | `fault_reports.duplicateOfId` | Administrators only |
| That a report ended as a duplicate | `fault_reports.closeKind` | Everybody who may see the report |
| That a merge happened | two rows in `status_log` | Everybody who reads the history of either report |

No reason is stored for a merge: the student reads a fixed sentence in
their own language. A duplicate is **not counted as a repeat fault** in
the statistics (`repeatFaults` in `lib/statistics.ts`).

## 6. Tests

**Unit tests:** `tests/unit/duplicates.test.ts`, 11 tests (FR-REP-29: 7,
FR-REP-30: 4). One older test was **changed on purpose** with a dated
comment: `tests/unit/closing.test.ts` (there are five kinds of ending now,
one more than before).

**Server tests:** `tests/api/duplicates.test.ts`, 7 tests (FR-REP-29: 4,
FR-REP-30: 3), run on 2026-12-08 through the local server against the live
project, test accounts as callers. **First run: 5 of 7.** One failure was
a mistake in the test itself: the same test student had sent both reports,
and one person is told about a repair only once, so the notice the test
waited for was rightly not sent. The other failure was a connection of the
test to the database that timed out. The test was corrected (a second test
student of the same dormitory sends the other report) and run again:
**7 of 7.** Checked: the list for administrators only, with the most
likely report first and no student in it; refused for a student, a
technician, a warden, another site and a report on which work has
started; the merged report closed as a duplicate with both history lines
and nothing copied; the student told once; which report it was merged
into sent to the administrator only; the student of a merged report told
when the kept one is repaired, and a student who sent both told once;
opened again, the report forgets the kept one. Afterwards the four
reports, their history, the notices and the log entries were removed.

**Browser:** looked at on 2026-12-09, on the local server, with a browser without a window (Edge, driven by a script) and test accounts; every question was closed with "Cancel", and the only request that was not a read was the sign-out. In the queue of the test administrator a report that can still be merged showed the box "Duplicate report" with its sentence and the button "Merge into another report". The question "Merge this report into the chosen one?" opened with the field "Report to keep" and one report to choose; "Yes, merge" could not be pressed before a report was chosen. Nothing was merged. **Not seen:** a merged report on the student's page and in the queue, and the notices of a merge, because no report was merged outside the server tests.

## 7. Limitations and not implemented

- **A merge cannot be undone in one step.** The administrator opens the
  merged report again; it then waits like a new report.
- The photo, the messages and the "Me too" of the merged report are
  **not** moved to the kept report.
- The system proposes nothing by itself: it sorts the list, and a person
  decides.
- Only reports of the same dormitory can be merged, and only before work
  on the merged one has started.
- At most 20 reports are offered and at most 50 students of merged
  reports are told about the repair.
- The technician and the warden do not see which report a duplicate was
  merged into.
- Merging has no hourly limit of its own. Only an administrator can
  merge, and one merge at a time runs in a dormitory.
- The Lithuanian text is an unchecked draft.

## How it works in ten lines

1. An administrator opens a report that nobody works on yet.
2. "Merge into another report" asks the server for the reports to keep.
3. The server lists unfinished reports of the same dormitory, the most likely first.
4. The administrator chooses one and says "Yes, merge".
5. The server checks the person and both reports again, under a lock.
6. In one transaction it closes the report as a duplicate and stores the kept report.
7. Both reports get a line in their history; the student is told.
8. Nothing is deleted or copied.
9. When the kept report is marked as repaired, the students of merged reports are told.
10. Opening the merged report again makes it a report of its own.

## Questions a reviewer may ask

**Is anything lost by a merge?** No. The merged report stays in the
database with its text, photo, messages and history. Only its status
changes.

**Can a student find out who else reported the fault?** No. The notice
and the student's own report say only that it was merged into an earlier
report. Which one is sent to administrators only.

**Why not move the messages to the kept report?** The simple version
copies nothing, so nothing can be shown to a person who was not allowed
to read it before.

**Can two administrators merge two reports into each other?** The server
takes one merge at a time in a dormitory and checks both reports again
inside that lock. The second press finds a report that is no longer
unfinished and is refused.

## Added on 11 December 2026: more changes are told (FR-UX-12)

One of the rows that were "Partly" (`docs/partly-plan.md`, item 8; decision
D129). On the branch `dfrmms-upgrade`. Published on 12 December 2026.

The students of the merged reports were told only when the kept report was
repaired. Now they are told at four changes of the kept report: it gets a
technician, it gets a planned visit, it is repaired, or it is closed without
a repair (`keptChangeOf` and `keptNotice` in `lib/duplicates.ts`). A closing
after a repair says nothing new and is not sent. A student who already gets a
notice about the same change (the sender of the kept report) gets no second
one. The notice names the student's own report only, never the kept report
and never another student. Other changes (a message, a photo, parts) are not
told. Tests: four unit tests in `tests/unit/partly-profile.test.ts`; one
test in `tests/api/duplicates.test.ts`. The notices are in English only.
