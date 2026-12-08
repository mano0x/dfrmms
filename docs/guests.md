# Guests (FR-WAR-09 to FR-WAR-12, FR-WAR-17)

Written on 2026-12-08. Group D of the owner's order of 2026-12-07, item 11.
Decision D99.

## 1. What the owner asked for

"Guests: the student registers a guest before the visit (name, date,
from, until, overnight or not). For an overnight stay the roommate
agrees first. The warden approves or refuses, checks the guest in and
out, and sees who is in the building. A guest without permission may
not enter."

## 2. The way of one visit

| State | Meaning | Who moves it on |
|---|---|---|
| `waiting-roommate` | An overnight stay in a shared room: the roommates are asked | Every roommate agrees: it goes to the warden. One does not agree: refused |
| `waiting-warden` | The warden of the dormitory has to answer | The warden approves, or refuses with a reason |
| `approved` | The guest may come on the day of the visit | The warden checks the guest in, later out |
| `refused` | By a roommate or by the warden | Nobody: it is the end |
| `cancelled` | The host took the visit back | Nobody: it is the end |

A visit that is not overnight, and an overnight visit of a student who
lives alone, starts at `waiting-warden`. Nothing is deleted: "refused" and
"cancelled" are states.

## 3. The student's part (FR-WAR-09, FR-WAR-10)

The page "Guests" (`/student/guests`), a tab of the student.

- **Register a guest:** the guest's full name (2 to 80 characters), the
  day (today or at most 30 days ahead), from, until, and "Stays
  overnight". The page says who will see the name: the warden, and for an
  overnight stay the roommates. The button asks first: "Register … for
  …?".
- A visit that is not overnight must end after it starts and may not be
  over already. For an overnight stay "until" is a time of the next day.
- **"Your roommate asks you":** an overnight visit of a roommate that
  waits for this student's answer, with who asks, who comes and when.
  "Agree" and "Do not agree" each ask first.
- **"My guests":** the student's own visits, the newest first (at most
  40), each with its state: "Waits for the roommates (still to answer:
  …)", "Waits for the warden", "Approved", "Refused by the warden" with
  the reason, "Not agreed by a roommate", "Cancelled", "In the building
  since …", "Left: …", "The day passed and the guest did not come".
- **"Cancel the visit"** as long as the guest is not checked in. It asks
  first.
- A student without a room reads "You need a room in a dormitory to
  register a guest." and has no form.

## 4. The warden's part (FR-WAR-11, FR-WAR-12)

The page "Guests" (`/warden/guests`), a tab of the warden. It shows only
the visits of the dormitory this warden runs, in at most five groups.
The first three are always shown, with "Nobody." when they are empty;
"Later" and "Over" are shown only when they hold a visit:

| Group | What is in it | Buttons |
|---|---|---|
| Waiting for your answer | visits in `waiting-warden` | "Approve", "Refuse" (with a reason of 3 to 200 characters that the student reads) |
| In the building now | checked in, not checked out; "Should have left by …" when the end has passed | "Check out" |
| Expected today | approved for today, not yet come | "Check in" |
| Later | approved for a later day, and overnight visits that still wait for roommates | none |
| Over | refused, cancelled, left, or the day passed; the newest 20 | none |

Every button asks first. **The rule of the door is on the server:** a
guest is checked in only when the visit is approved and its day is today.
Everything else is answered with 409 and the sentence "This guest has no
permission. A guest without permission may not enter." (or that the day
is another one).

## 5. Rules on the server

| Rule | Where |
|---|---|
| Only a student registers, answers as a roommate and cancels; only a warden who has a dormitory approves, refuses and marks the door; an administrator, a technician and a cleaner are refused (403) | `canRegisterGuest`, `canRunGuests`, `mayUseGuestAction` in `lib/guests.ts`; `requireCaller` in the three routes |
| The host, the dormitory, the room and the roommates come from the server's records of today's stays. The form sends the name, the day, the times and "overnight" only | `registerGuest` in `lib/server/guests.ts`; `residenceFor`; `roommateIdsOf` in `lib/server/dormitory-people.ts` |
| A student without a room cannot register (409) | `registerGuest` |
| The day is today or at most 30 days ahead; the times must be possible | `guestTimeProblem` |
| At most 5 registrations of one student in 24 hours (429); the refusal is logged | `registrationLimitProblem`; `oneAtATime("guest", studentId)` |
| An overnight visit in a shared room waits for every roommate who lived in the room when it was registered. One "no" refuses it. A roommate answers once | `startStatus`, `roommateProblem`, `afterAgreement` |
| Only a roommate who was asked sees the question and answers. For everybody else the visit is "not found" (404) | `isAskedRoommate`; `myGuests`, `actOnGuest` |
| Only the host cancels, and only before the check-in | `cancelProblem` |
| A warden sees and answers only visits of their own dormitory. Another dormitory's visit is "not found" (404) | `guestBoard`, `actOnGuest` (the dormitory is read from the warden's record for every request) |
| Approve and refuse only while the visit waits for the warden; no approval after the day has passed; a refusal needs a reason | `wardenProblem`, `guestActionSchema` |
| Check-in only for an approved visit, on its day, once. Check-out only after a check-in, once | `wardenProblem` |
| At most 120 answers and marks of one warden in an hour (429); the refusal is logged | `markLimitProblem` |
| Two changes of one visit sent together cannot both be written | `oneAtATime("guest-visit", visitId)` |
| The change, its line in the security event log and the notices are one transaction | `inTransaction` in `registerGuest`, `actOnGuest` |
| Every request body is checked by a Zod schema with length limits | `guestInputSchema`, `guestActionSchema` |

Addresses: `POST /api/guests` (student, register), `GET /api/guests/mine`
(student), `GET /api/guests` (warden, the board), `PATCH /api/guests/<id>`
with `{ "action": … }` (student or warden).

## 6. What each person is sent

| Who | Gets | Does not get |
|---|---|---|
| The host | their own visits: the guest's name, day, times, state, the warden's reason, the marks of the door, how many roommates still have to answer | which roommate agreed or did not agree; which warden answered; any account ID |
| A roommate who was asked | the host's name, the guest's name, the day and the times, only while the visit waits for their answer | anything about other visits of the host |
| The warden of the dormitory | every visit of that dormitory: the host's name, the room, the guest's name, day, times, state, reason, marks of the door | any account ID or e-mail address; any visit of another dormitory |
| Everybody else | nothing | |

**Notices** (inside the system only) name the day and, for the warden, the
room. They never contain the guest's name or a reason: "Your roommate asks
about an overnight guest", "A guest waits for your answer", "Your guest
was approved", "Your guest was refused", "Your overnight guest cannot
come". The reason of a refusal is read on the student's own page.

**The security event log** gets one line for each step
(`guest-registered`, `guest-answered`, `guest-decided`, `guest-checked`)
with the day of the visit. It never holds the guest's name or a reason.

## 7. Data

One new table, `guest_visits`, added on 2026-12-08 with the owner's
approval. It grants no permission to anybody: only the server reads and
writes it.

| What | Column | Who reads it |
|------|--------|--------------|
| The student who registered the guest | `hostId` | The server. The warden gets the name, never the ID |
| Where the host lived on that day | `dormitoryId`, `roomId`, `place` | The warden (the place in words) |
| **The guest's name** | `guestName` | The host; the warden of the dormitory; for an overnight stay the roommates who are asked |
| Day, from, until, overnight | `visitDate`, `fromTime`, `untilTime`, `overnight` | The same people |
| The state | `status` | The host; the warden |
| The roommates who were asked, and who agreed | `roommateIds`, `agreedIds` | The server only. The host learns a number |
| Who refused (a roommate or the warden), and the warden's reason | `refusedBy`, `reason` | The host; the warden |
| Who decided, and when | `decidedById`, `decidedAt` | The server only |
| The marks of the door, and who set them | `checkedInAt`, `checkedInById`, `checkedOutAt`, `checkedOutById` | The moments: the host and the warden. Who: the server only |

**The guest is a person who has no account and cannot agree to the
storing of their name.** Only the name is stored: no document number, no
telephone number, no address. How long a visit is kept is **not decided**:
the retention job does not touch this table (`docs/personal-data.md`).

## 8. Tests

**Unit tests:** `tests/unit/guests.test.ts`, 28 tests (FR-WAR-09: 7,
FR-WAR-10: 6, FR-WAR-11: 5, FR-WAR-12: 6, FR-WAR-17: 3, FR-UX-04: 1).
One older file was **changed on purpose**, with dated comments:
`tests/unit/roles.test.ts` (the student has the new tab "Guests"; the
warden has the tabs "Guests", "Keys" and "Incidents"; four new routes let
the warden in).

**Server tests:** `tests/api/guests.test.ts`, 16 tests (FR-WAR-09: 5,
FR-WAR-10: 4, FR-WAR-11: 3, FR-WAR-12: 3, FR-WAR-17: 1), run on
2026-12-08 through the local server against the live project, test
accounts as callers: **16 of 16** in the first run. In the run of all server tests on the same day (39 files, 756 tests; `docs/limitations.md`, section 1.1) this file passed 15 of 16. The failing test was "a registered visit is stored with the host and the room": the server had answered the registration with 201 and the stored row had been read and was right; then the test's own read of the security event log timed out (the connection from the author's computer to the database service). Run again together with the cleaning file: **16 of 16**.

What the run did with real records: the fourth test student, who lives
alone in a room of Dormitory A, registered five visits (the sixth was
refused with 429 and logged); the test warden approved one, refused one
with a reason, checked one guest in and out; the second test student
registered one visit in Dormitory B, which the warden of Dormitory A
could neither see nor answer. Afterwards every visit of the test
students, the notices of the run and the log lines of the run were
removed.

**The roommates' part was not run through a real shared room.** Two test
students share their rooms with real students, and an overnight
registration would have sent a notice to a real person. The four tests of
FR-WAR-10 therefore use visits that the test file wrote itself with the
server key, whose "roommates" are test accounts. They check the server's
rules for the answers (who sees the question, who may answer, when the
visit goes to the warden, what one "no" does). That a registration finds
the right roommates is checked only by the unit tests and by the case of
the student who lives alone.

**Browser:** on 2026-12-08, on the local server, with a browser without a window (Edge, driven by a script), signed in as the test warden and as the fourth test student, at 1280 px and at 360 px. No visit was saved: the one question that was opened was closed with "Cancel", and the only requests that changed anything were the sign-outs. Seen: the warden's tab "Guests" with "Waiting for your answer (0)", "In the building now (0)" and "Expected today (0)", each with "Nobody."; the student's tab "Guests" with the form and "No guests yet"; with "Stays overnight" ticked, the label "Until (next day)" and the sentence "You have no roommate, so only the warden answers."; the question "Register Made-up Guest for 9 December 2026?" with "Yes, register" and "Cancel". No page scrolled sideways at either width and the console showed no error. In Lithuanian only the title of the two pages ("Svečiai") and the width at 360 px were checked; the sentences were not read. **Not seen in a browser:** a visit on the warden's board, the buttons "Approve", "Refuse", "Check in" and "Check out" with their questions, the roommate's question, and a visit in the student's list with "Cancel the visit" (no visit existed, and none was made).

## 9. Limitations and not implemented

- **No dormitory has given its rules for guests.** Visiting hours, the
  largest number of guests and the largest number of overnight stays are
  not checked. The warden decides each visit.
- **The live project has no real warden.** The only warden account is a
  test account, for Dormitory A. Until the office creates a warden
  account for a dormitory, the visits of that dormitory wait and nobody
  can answer them.
- The roommates are those of the moment of registration. A roommate who
  moves out before answering leaves the visit waiting; the host cancels
  it and registers again. A student who moves in later is not asked.
- The warden is not told when a host cancels a visit. The board shows it
  under "Over".
- The check-in does not look whether the host still lives in the
  dormitory. A visit that was approved before the host moved out can
  still be checked in on its day.
- The roommates are kept as account IDs in one text of 400 characters.
  That is enough for a room of 12 with IDs as the account service makes
  them (20 characters); with IDs of the longest length (36) it is not.
- Nothing happens by itself when a guest should have left: the board
  shows "Should have left by …" and the warden acts.
- The identity of the guest is not checked by the system. The warden
  compares the name at the door.
- The administrator does not see guests.
- A visit cannot be changed. The host cancels it and registers again.
- No e-mail and no text message: the notices are inside the system only.
- How long visits are kept is not decided, and no job removes them.
- The Lithuanian text is an unchecked draft.

## How it works in ten lines

1. A student who has a room opens "Guests" and fills in the form.
2. The server takes the host, the room and the roommates from its own records.
3. Not overnight, or no roommate: the visit waits for the warden.
4. Overnight in a shared room: every roommate is asked first.
5. One "no" refuses the visit. When all have agreed it goes to the warden.
6. The warden approves, or refuses with a reason the student reads.
7. On the day the warden presses "Check in"; the server allows it only for a visit approved for today.
8. "In the building now" lists the guests who are checked in and not out.
9. The warden presses "Check out" when the guest leaves.
10. Every step is one transaction with a line in the security event log.

## Questions a reviewer may ask

**What stops a guest without permission?** The system cannot stop a
person at a door. It gives the warden the answer: only a visit that is
approved for today has the button "Check in", and the server refuses a
check-in for every other visit, also when the request is written by hand.

**Can a student register a guest for somebody else's room?** No. The
request does not name a host or a room. Both come from the caller's
session and the stays.

**Can a roommate be skipped?** Not through the application: the server
finds the roommates itself, and the visit reaches the warden only when
every one of them has agreed. A roommate who is not asked cannot answer,
and the host cannot answer for them.

**Does the host learn which roommate said no?** No. The host reads "Not
agreed by a roommate". In a room of two it is clear who it was; in a
larger room it is not shown.

**Can the warden of another dormitory look?** No. The dormitory is read
from the warden's record for every request, and a visit of another
dormitory is answered like one that does not exist.

**Why is the guest's name not in the log or in a notice?** The log and
the notices are read in other places and kept by other rules. The name of
a person without an account stays in one table.
