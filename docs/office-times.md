# Office times (FR-NOT-07, FR-NOT-08)

Written on 2026-12-08. Group C of the owner's order of 2026-12-07, item 7.
Decision D95.

## 1. What the owner asked for

"Office times: an administrator sets the days and times somebody is in the
office, for each dormitory, with notes such as "closed on 24 December".
Students see it on their first page and in Help."

The simplest version that really works: one week of times for each
dormitory and one free note. No calendar of single days.

## 2. The administrator's part (FR-NOT-07)

On the page `/admin/notices` ("Notices"), under the notices: the box
"Office times".

- The administrator chooses a dormitory.
- For each of the seven days: a switch "Open" and two times, "From" and
  "Until" (hours and minutes).
- One note of at most 300 characters, for example "Closed on 24 December".
- "Save office times" asks first: students of this dormitory see the new
  times at once.
- Under the form: who saved the times last, and when; or "Not entered
  yet".

## 3. The student's part (FR-NOT-08)

The box "Office times" is on the student's first page (`/student`) and on
the Help page (`/help`).

- A student **with a room** sees the times of their own dormitory, and of
  no other.
- A student **without a room** sees the times of every dormitory in use.
- The box shows the seven days, marks today, and says "Open now, until
  17:00." or "Closed now." It shows the note of the office.
- While no administrator has entered times, the box reads "Not entered
  yet. Ask at the office of your dormitory." **No times are made up.**
- Times are on the dormitory's clock (Europe/Vilnius).

## 4. Rules on the server

| Rule | Where |
|---|---|
| Only an administrator sets the times; only administrators and students read them | `canSetOfficeTimes`, `canReadOfficeTimes` in `lib/office-times.ts`; `requireCaller` in both routes |
| Seven days; each closed, or two clock times with the end after the start; a note of at most 300 characters; everything else in the request is cut off | `officeTimesInputSchema` (Zod), `weekProblem` |
| The dormitory must exist and be in use; otherwise "not found" | `setOfficeTimes` in `lib/server/office-times.ts` |
| Which dormitory a student sees comes from the student's stay in the server's records, never from the request | `listOfficeTimes` |
| A student gets the times and the note, never who set them; the administrator gets the name, never an account ID | `forStudent`, `listOfficeTimes` |
| Who set the times and when are stored by the server | `setOfficeTimes` |
| The change and its line in the log are one transaction; the log says how many days are open and whether there is a note, never the text of the note | `inTransaction`, `officeTimesDetail` |
| At most 30 changes an hour for one administrator; a refusal is logged | `officeTimesLimitProblem` |

Addresses: `GET /api/office-times` (administrator, student),
`PATCH /api/office-times/<dormitory id>` (administrator).

## 5. Data

Four new columns in the table `dormitories`, added on 2026-12-08 with the
owner's approval (the project ID was shown; "Yes, add them"). No new
table.

| What | Column | Who reads it |
|------|--------|--------------|
| The week, as one short text ("09:00-17:00;...;-;-") | `officeTimes` | Administrators; students (see section 3) |
| The note | `officeNote` | Administrators; students |
| When the times were saved | `officeTimesSetAt` | Administrators; students (as "set at") |
| Which administrator saved them | `officeTimesSetById` | Administrators, as a name |

The note is free text written by an administrator and read by students.
It should hold no personal data; nothing in the system checks that.

## 6. Tests

**Unit tests:** `tests/unit/office-times.test.ts`, 11 tests (FR-NOT-07: 7,
FR-NOT-08: 3, FR-UX-04: 1): the rules for a week, the stored form, "open
now" on the dormitory's clock, who may set and read, the limit, the
addresses, the pages and the words in both languages.

**Server tests:** `tests/api/office-times.test.ts`, 8 tests (FR-NOT-07: 5,
FR-NOT-08: 3), run on 2026-12-08 through the local server against the live
project, test accounts as callers: **8 of 8**. A first run gave 6 of 8:
two checks expected the name "Test Admin" where the test administrator is
called "Test Administrator". The checks were corrected, not the code.

The file sets times only on a dormitory that it creates for itself (its
name starts with "OFFICE-TEST") and removes again. It reads the office
times of the real dormitories before and after and compares them: they
were the same. Every other role was refused; a student with a room got one
dormitory, their own, also when the request asked for another one.

**Browser:** Looked at on 2026-12-08 on the local server (which works on the live
database) with the test accounts; nothing was saved. The third test
student saw the box "Office times" on the first page and in Help; for
Dormitory A it read "Not entered yet. Ask at the office of your
dormitory." The test administrator saw the editor on the Notices page:
the list of dormitories, the seven days (all "Closed"), the note field
and "Save office times". For both dormitories it read "Not entered yet".
At a width of 360 px the student's first page and Help did not scroll
sideways. **On a phone the box stands at the very bottom of the first
page**, below the report form. A box with stored times and a saved note
were not seen in a browser: saving would have set the times of a real
dormitory.

## 7. Limitations and not implemented

- **One week, no calendar.** A single closed day ("24 December") is
  written into the note by hand. The box still says "Open now" on such a
  day if the week says so.
- No public holidays, no lunch break (one period a day), no second
  office in one dormitory.
- No history of earlier times: the newest save replaces the one before.
  The log keeps that a change was made, by whom and when.
- Wardens, technicians and cleaners do not see the box.
- The office times of the real dormitories are **not entered yet**. The
  owner or the office has to enter them.
- The hourly limit was checked by a unit test, not on the server.
- The Lithuanian text is an unchecked draft.

## How it works in ten lines

1. An administrator opens "Notices" and the box "Office times".
2. They choose a dormitory, set each day open or closed, and write a note.
3. "Save office times" asks first.
4. The server checks the role, the seven days, the times and the note.
5. It stores the week, the note, who saved it and when, and logs the change.
6. A student opens their first page or Help.
7. The server finds the student's dormitory in its own records.
8. It sends the times of that dormitory, or of all dormitories for a student without a room.
9. The page marks today and says whether the office is open now.
10. With no times stored it says "Not entered yet".

## Questions a reviewer may ask

**Can a student read the times of another dormitory?** A student with a
room cannot: the address takes no dormitory, and a server test that adds
one still gets only the student's own. A student without a room gets all,
because they do not know yet where they will live.

**Why a week and not a calendar?** It is the smallest thing that answers
"when can I go to the office". The note covers the rare closed day.

**Why are no default times shown?** Nobody confirmed real office times. A
made-up time would send a student to a closed door.

**Is "open now" right at midnight and when the clocks change?** It is
worked out on the dormitory's clock (Europe/Vilnius), not on the clock of
the student's device. A unit test checks a moment that is a different day
in UTC.
