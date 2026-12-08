# Moving out (FR-STU-18, FR-STU-19)

Written on 2026-12-08. Group C of the owner's order of 2026-12-07, item 9.
Decision D97.

## 1. What the owner asked for

"Moving out: the student presses "I am moving out" with a date. An
administrator confirms or refuses with a reason. On confirmation the stay
ends, the bed becomes free and the account is suspended."

## 2. The one rule that makes it simple

**A request can be confirmed only from the day of moving out on, never
before it.** Confirming ends the stay, frees the bed and suspends the
account at once. So what the owner asked for is true the moment the
administrator presses the button, and no timed job is needed. A request
can be refused on any day.

## 3. The student's part (FR-STU-18)

On "My profile" (`/student/profile`), the box "Moving out". It is shown
to a student who has a room, or whose request still waits.

- One field: "The day I move out". Today or a later day; not after the
  day the stay already ends; at most 365 days ahead.
- "I am moving out" asks first: the request cannot be changed after
  sending, and after the office confirms it the student can no longer
  sign in.
- While it waits: "You asked to move out on ... The office has not
  answered yet."
- After a refusal: the reason, and "You can send a new request."
- One request waits at a time. At most 3 requests in 24 hours.

## 4. The administrator's part (FR-STU-19)

On the page "Requests" (`/admin/requests`), above the requests to the
office: the box "Moving out".

- The requests that wait first, the earliest day of moving out on top;
  then the newest 20 decided ones.
- Each shows the student's name, the room, the day of moving out and when
  the student asked.
- "Confirm" is switched off before the day of moving out; the page says
  from which day it can be pressed. It asks first and says what happens.
- "Refuse" opens a field for the reason (3 to 200 characters) and asks
  first. The student reads the reason.
- A decided request shows who decided and when, and has no button.

## 5. What a confirmation does

1. The stay the student lives under **on the day of the confirmation**
   gets the status "ended". Usually that is the stay the request was made
   for; it is another one when the office moved the student to another
   room in the meantime. Its last day is the day the student gave (or the
   day the stay already ended on, if that is earlier; a stay is never
   made longer, and never ended before its first day). **The bed is free
   at once.**
2. The request becomes "confirmed", with who confirmed and when.
3. Both changes and their two lines in the security event log are **one
   transaction**.
4. Right after it the account is suspended, the same way as on the
   Students page, with the reason "Moved out on ... (request confirmed by
   the office)." The student's open sessions end. This is a third line in
   the log.

If step 4 fails, the stay has ended all the same and the page tells the
administrator: "the account could not be suspended. Suspend it on the
Students page." An account that was already suspended keeps its own
reason.

## 6. Rules on the server

| Rule | Where |
|---|---|
| Only a student asks and reads their own request; only an administrator reads all and decides | `canAskToMoveOut`, `canDecideMoveOut` in `lib/move-out.ts`; `requireCaller` in the three routes |
| The form gives only the day; who asks, which stay and which room come from the server's records | `moveOutInputSchema`, `currentStayOf`, `askToMoveOut` in `lib/server/move-out.ts` |
| A student without a room cannot ask (409); only one request waits (409); the day must fit the stay (400) | `askProblem`, `moveOutDateProblem` |
| 3 requests in 24 hours; 60 decisions an hour; a refusal is logged | `askLimitProblem`, `decisionLimitProblem` |
| A request is decided once (409); confirmed only from the day of moving out on (409) | `decisionProblem` |
| A refusal needs a reason of 3 to 200 characters | `moveOutDecisionSchema` (Zod) |
| Two requests, or two decisions, sent together cannot both pass | `oneAtATime("move-out", student)`, `oneAtATime("move-out-decision", request)` |
| The student gets no account ID and not the name of the administrator who decided; the office gets names, never IDs or e-mail addresses | `forStudent`, `moveOutBoard` |
| A request that is not there is "not found" | `decideMoveOut` |
| Nothing is deleted and nothing is edited: a request is created once and decided once | the module has no delete call; a unit test checks it |
| The log says the day and the decision, never the reason | `askedDetail`, `decidedDetail` |

Addresses: `POST /api/move-out` (student), `GET /api/move-out/mine`
(student), `GET /api/move-out` (administrator),
`PATCH /api/move-out/<id>` (administrator).

## 7. Data

One new table, `move_out_requests`, added on 2026-12-08 with the owner's
approval (the project ID was shown; "Yes, add them"). The database now
has 29 tables.

| What | Column | Who reads it |
|------|--------|--------------|
| Who asks | `studentId` | Administrators (as a name); the student |
| Which stay, which dormitory, the room in words | `allocationId`, `dormitoryId`, `place` | Administrators; the student (the room) |
| The day of moving out | `moveOutDate` | Administrators; the student |
| The state | `status` ("waiting", "confirmed", "refused") | Administrators; the student |
| When it was decided, by whom | `decidedAt`, `decidedById` | Administrators (with the name); the student (the time only) |
| The reason of a refusal | `reason` | Administrators; the student |
| When it was sent | `createdAt` | Administrators; the student |

The reason is free text written by an administrator about one student.
The table grants no permission to anybody; only the server reads and
writes it. **How long a request is kept is not decided.**

## 8. Tests

**Unit tests:** `tests/unit/move-out.test.ts`, 19 tests (FR-STU-18: 8,
FR-STU-19: 10, FR-UX-04: 1): the days that are allowed, one waiting
request, the limits, deciding once, confirming only from the day on, the
last day of the stay, the order of the office's list, what the log says,
the server part, the addresses, the table, the two pages and the words.

**Server tests:** `tests/api/move-out.test.ts`, 14 tests (FR-STU-18: 6,
FR-STU-19: 8), run on 2026-12-08 through the local server against the live
project: **14 of 14** in the first run.

- The third test student asked to move out on a day 10 days ahead, with
  made-up fields added. The row had the student, the stay and the room
  from the server's records. That request could only be refused: the test
  administrator tried to confirm it and got 409, then refused it with a
  reason. **The stay of the test student was never touched**; the last
  test reads it back.
- The confirmation was tried on a **made-up student** in a dormitory, a
  room and a bed that the file created for itself. Its waiting request
  for today was written with the server key. After "Confirm": the stay
  "ended" with today as its last day, the room's bed free (1 occupied
  before, 0 after), the sign-in account switched off, the profile
  suspended with the reason, and three lines in the log.
- Every other role was refused; another student did not see the request;
  a student without a room could not ask; a second decision was refused.
- Afterwards the file removed its requests, the made-up student, the
  dormitory with its room, beds and room type, the notices and the log
  entries of the run.

**A fault found by reading the code again, the same day, before the
commit:** the first version ended only the stay the request was made for.
If the office had moved the student to another room after the request,
the confirmation would have suspended the account and left the new stay
running. Now the stay of the day of the confirmation ends. The unit test
of these lines was changed with the code, and the server test file was
run again afterwards.

A new request tells **every** administrator, also a real one. During the
run a real administrator had such notices for some seconds. The file
removes them by the room named in their text: the room of the test
student and the room of the file's own dormitory. It also removes every
move-out request of the three test students it uses, at the start and at
the end.

**Browser:** Looked at on 2026-12-08 on the local server with the test
accounts; nothing was sent. The third test student saw the box "Moving
out" on "My profile", chose 20 December 2026 and pressed "I am moving
out". The page asked "Send the request to move out on 20 December 2026?"
and said that the request cannot be changed; "Cancel" closed it. The test
administrator saw the box "Moving out" on the Requests page with "No
student has asked to move out." The buttons "Confirm" and "Refuse" and a
decided request were not seen in a browser, because no request waited. At
a width of 360 px the profile page did not scroll sideways.

## 9. Limitations and not implemented

- **No confirming in advance.** The administrator has to come back on the
  day of moving out or later and press "Confirm". Until then the request
  waits and nothing reminds the office.
- The student **cannot take a request back**. They ask the office to
  refuse it and send a new one.
- A **later stay** that is already booked for the same student is not
  ended by the confirmation. The administrator ends it on the Rooms page.
- The student gets **no notice of the confirmation**: the account is
  suspended at that moment and cannot sign in.
- No check of the room, no keys, no deposit, no final bill: left out by
  the owner's order ("DO NOT BUILD").
- Open fault reports and unpaid charges of the student stay as they are.
- A warden does not see the requests.
- The suspension is not in the same transaction as the ended stay (it
  also changes the sign-in account, which is outside the database). If it
  fails, the page says so.
- The two limits were checked by unit tests, not on the server.
- Retention is not decided and not built.
- The Lithuanian text is an unchecked draft.

## How it works in ten lines

1. A student with a room opens "My profile" and the box "Moving out".
2. They choose the day and press "I am moving out"; the page asks first.
3. The server takes the student and the stay from its own records.
4. It checks the day, that no other request waits, and the limit.
5. It stores the request, logs it and tells every administrator.
6. An administrator opens "Requests" and sees it under "Moving out".
7. They refuse with a reason at any time, or confirm from that day on.
8. On confirmation the stay ends and the bed is free, in one transaction.
9. Right after it the account is suspended and the sessions end.
10. Nothing is edited or deleted; a second decision is refused.

## Questions a reviewer may ask

**Can a student end somebody else's stay?** No. The form has only a day.
The server finds the caller's own stay; a server test adds the ID of
another student and of another stay, and the row has the caller's own.

**Can a student suspend themselves?** Not alone. Only an administrator's
confirmation ends the stay and suspends the account.

**Why can the office not confirm before the day?** Because confirming
frees the bed and locks the account at once. Confirmed a week early, the
student would lose the account while still living there. The alternative
(a timed job that ends the stay on the day) is listed in `docs/later.md`.

**What if two administrators press at the same moment?** One decision at
a time for one request; the second gets "This request already has an
answer."

**Is the bed really free?** The stay gets the status "ended", which the
rooms module does not count as occupied. A server test reads the room
before and after: 1 occupied bed, then 0.
