# "Ask again" (FR-REP-27, FR-REP-28)

Written on 2026-12-08. Group C of the owner's order of 2026-12-07, item 8.
Decision D96.

## 1. What the owner asked for

""Ask again": when a report has no answer after the promised time, the
student can press it once in 24 hours. It notifies the office and the
warden, and such reports come first in the queue."

## 2. What "the promised time" is

The system already shows two times. "Ask again" uses them and adds none.

| The report is | The promised time ends | From the settings file |
|---|---|---|
| new, nobody has taken it ("open") | after the response time of its urgency: emergency 1 hour, urgent 8, normal 48 | `responseHours` |
| with a technician ("assigned", "in progress") | after the repair target of its priority: critical 4 hours, high 24, medium 72, low 168 | `targetHours` |
| repaired or closed | never: it waits for nothing | |

Both are counted from the moment the report was sent. **No dormitory has
confirmed these hours** (`docs/limitations.md`).

## 3. The student's part (FR-REP-27)

On the student's own report, in the box that opens from "My reports":

- Before the promised time has passed, nothing is shown.
- After it: "No answer yet?", when the promised time ended, and the
  button "Ask again".
- The button asks first and says what happens: the office and the warden
  get a notice, the report comes first in their list, and the student can
  ask once in 24 hours.
- After the press: "You asked again on ...", and when the student can ask
  once more.
- The history of the report gets the line "The student asked again: the
  promised time had passed".

## 4. The office's and the warden's part (FR-REP-28)

- Every administrator and the warden of that dormitory get a notice: the
  place and the title of the report, "The promised time has passed.",
  never the student's name.
- In the administrator's queue (`/admin`) and the warden's list
  (`/warden/reports`) the reports that wait after "Ask again" stand
  **first**, the one asked about longest ago on top, each with the mark
  "Asked again". A filter still holds: a filtered list puts only its own
  such reports in front.
- The report leaves the front when the office **answers**: a new status,
  a technician (or another one), or a message of the office, the warden
  or the technician. A message of the student is no answer.
- When the student asked stays stored. It decides when they can ask once
  more.

## 5. Rules on the server

| Rule | Where |
|---|---|
| Only the student who sent the report asks; another student gets "not found", staff are refused | `askAgainProblem` in `lib/ask-again.ts`; `getReportFor`, `askAgain` in `lib/server/reports.ts` |
| Not before the promised time has passed (409); not for a repaired or closed report (409) | `promisedUntil`, `askAgainState` |
| Once in 24 hours for one report (429); the refusal is logged | `askAgainProblem`, `askAgain` |
| Two presses sent together cannot both pass | `oneAtATime("ask-again", reportId)` |
| The mark, the line in the history and the notices are one transaction | `change(...)` in `askAgain` |
| Who is told comes from the server's records: the administrators and the wardens of the report's dormitory | `administratorIds`, `wardenIdsOf`, `askAgainNotifications` |
| The mark is taken away by a change of status or technician, and by a message of staff | `askAgainEnds`; `lib/server/report-messages.ts` |
| First in the queue for administrators and wardens only, inside what each may see | `putsAskedFirst`, `askedAgainRows`, `comesFirst` |
| Only a report that stands in front is left out of the ordinary rows of the list. If those reports cannot be read, or if there are more than the front holds (50), the others stay at their ordinary place: no report is hidden | `askedAgainRows` returns null; `inFront` in `listReports` |

Address: `PATCH /api/reports/<id>` with `{ "action": "ask-again" }`. The
request names nothing else.

## 6. Data

Two new columns in the table `fault_reports`, one new index and one new
value of `status_log.type` ("asked-again"), added on 2026-12-08 with the
owner's approval. No new table.

| What | Column | Who reads it |
|------|--------|--------------|
| When the student last asked again | `askedAgainAt` | The student; administrators; the warden of the dormitory. It is also in what the technician of the report is sent, but "My jobs" does not show it |
| Whether the report waits for the office's answer | `askAgainWaiting` | The same people |
| That the student asked, and when | a row in `status_log` | Everybody who reads the history of the report |

Neither holds a text written by a person.

## 7. Tests

**Unit tests:** `tests/unit/ask-again.test.ts`, 18 tests (FR-REP-27: 11,
FR-REP-28: 6, FR-UX-04: 1). Two older tests were **changed on purpose**,
each with a dated comment: FR-REP-13 in `tests/unit/report-tracking.test.ts`
(the line that saves a message now also takes the mark away), FR-TEC-12 in
`tests/unit/technician-parts.test.ts` (the history has 20 kinds of entry,
one more than before).

**Server tests:** `tests/api/ask-again.test.ts`, 7 tests (FR-REP-27: 4,
FR-REP-28: 3), run on 2026-12-08 through the local server against the live
project, test accounts as callers: **7 of 7** in the first run. The third
test student sent one report. To let the promised time pass, the file set
the sending time of that one report back by 49 hours with the server key.
Checked: refused before the time has passed; refused for everybody but the
sender; the press stored and in the history; one notice each to the test
administrator and the test warden, none to the student, a technician or
the cleaner, and no name of the student in it; a second press refused
(429) and logged; first in both queues; a message of the student left it
in front and a message of the administrator took it away; 24 hours later
(the stored time set back) a second press went through; assigning a
technician took it from the front. Afterwards the report, its history, its
messages, the notices and the log entries of the run were removed.

Every administrator is told, also a real one. During the run a real
administrator had such notices for some seconds; they were removed by the
word of the run in their text.

**A fault found by reading the code again, the same day, before the
commit:** the first version left every report with the mark out of the
ordinary rows, also one that did not stand in front. With more than 50
such reports the others would not have been in the list at all. Now only
the reports that stand in front are left out below. The unit test of
these lines was changed with the code, and the server test file was run
again afterwards (section "Server tests" above gives the first result;
`docs/limitations.md`, section 1.1, gives the last).

**Browser:** Looked at on 2026-12-08 on the local server with the test
accounts. **The button "Ask again" and the mark "Asked again" were not
seen in a browser**: no report of a test account had waited past its
promised time, and none was made for the look. The administrator's queue
and the warden's list opened without an error and showed no mark, which
is right for the data. What the button does was checked by the server
tests above.

## 8. Limitations and not implemented

- **The promised hours are the developer's values.** No dormitory
  confirmed them.
- The time is counted from the sending of the report in both cases. A
  report that got its technician late has less time left before the
  student can ask.
- A report that is "repaired" and waits for the student's confirmation
  cannot be asked about.
- The technician of the report is **not** told: no notice, and "My jobs"
  does not show the mark.
- The front of the queue holds at most 50 such reports. Further ones
  stay at their ordinary place in the list.
- "Asked again" does not change the priority, the urgency or the target
  time, and it is not counted in the statistics.
- No e-mail and no text message: the notice is inside the system only.
- The Lithuanian text is an unchecked draft.

## How it works in ten lines

1. A student opens their own report.
2. The page works out the promised time from the urgency or the priority.
3. After that time it shows "Ask again".
4. The button asks first.
5. The server checks: the sender, the status, the time, and the 24 hours.
6. It stores the moment, sets the mark and writes a line into the history.
7. In the same transaction it tells the administrators and the warden.
8. Their lists put the report first, with the mark "Asked again".
9. A new status, a technician or a message of staff takes the mark away.
10. After 24 hours the student can ask once more if the report still waits.

## Questions a reviewer may ask

**Can a student press it at once, for every report?** No. The server
works out the promised time itself and refuses before it has passed. The
page only hides the button; the rule is on the server, and a server test
presses too early and gets 409.

**Can a student flood the office?** One press in 24 hours for one report,
checked on the server under a lock, and each refusal is logged.

**Why does a message of the student not count as an answer?** The mark
means "the office owes an answer". Only the office can pay that.

**What if the list of such reports cannot be read?** The queue is still
shown; those reports then stand at their ordinary place. Nothing
disappears.

**Does the notice name the student?** No. It names the place and the
title of the report. The administrator and the warden see the name in the
report itself, where they could already see it.
