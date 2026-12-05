# Requests to the office (FR-REQ-01 to FR-REQ-06)

Written on 2026-12-06. Decision D89.

## 1. What the owner asked for

"make it possible to submit a form to the admin which admin can view give
a response too". The simplest version that is safe: a student writes, an
administrator answers once.

## 2. The student's page (FR-REQ-01, FR-REQ-02)

`/student/requests`, tab "Requests".

- A form: **topic** (room and accommodation; rent and payments;
  certificates and documents; dormitory rules; something else),
  **subject** (3 to 120 characters) and **your request** (10 to 2,000).
- A note above the form: something broken is reported under "Fault
  reports", not here.
- A note under the form: every administrator can read the request, with
  the name and the room; no passwords or bank details.
- "Send request" asks first: a request cannot be changed or taken back.
- Below: the student's own requests, newest first, each with its state
  ("Waiting for an answer", "Answered") and the answer of the office.
- At most **5 requests in 24 hours**. The page says how many are left.

## 3. The administrator's page (FR-REQ-03, FR-REQ-04)

`/admin/requests`, in the "More" menu ("Requests").

- All requests: the ones that wait first, the one that has waited longest
  on top; then the answered ones, the newest answer first.
- Each shows the topic, the sender's name, the room the sender had when
  they wrote, the subject and the message.
- "Answer" opens a field. Sending the answer asks first: a request is
  answered **once** and the answer cannot be changed.
- An answered request shows the answer, who answered and when, and has no
  button.

## 4. Rules on the server

| Rule | Where |
|---|---|
| Only a student sends and reads their own; only an administrator reads all and answers | `canSendRequest`, `canAnswerRequests` in `lib/requests.ts`; `requireCaller` in each route |
| The form gives three fields; everything else is cut off | `requestInputSchema` (Zod) |
| The sender and the room come from the session and the allocation | `sendRequest` in `lib/server/requests.ts` |
| A student gets only their own requests; the filter is applied in the query and again in code | `myRequests` |
| No account ID and no e-mail address leaves the server; the student does not get the name of the administrator who answered | `forSender`, `requestsBoard` |
| A request that does not exist is "not found" | `answerRequest` |
| One answer: a second one is refused (409) | `answerProblem` |
| The request, its line in the log and the notifications are one transaction | `inTransaction` in both functions |
| Nothing is deleted; there is one update (the answer) | the module has no delete call; a unit test checks it |
| Limits: 5 requests in 24 hours, 60 answers an hour; a refusal is logged | `sendLimitProblem`, `answerLimitProblem` |

Addresses: `POST /api/requests` (student), `GET /api/requests/mine`
(student), `GET /api/requests` (administrator),
`PATCH /api/requests/<id>` (administrator).

## 5. Data

One new table, `office_requests`, added on 2026-12-05 with the owner's
approval (the project ID was shown; "Yes, live. Add them").

| What | Column | Who reads it |
|------|--------|--------------|
| Who sent it | `senderId` | Administrators (as a name); the sender |
| Where the sender lived then | `dormitoryId`, `place` | Administrators |
| The topic, the subject, the message | `topic`, `subject`, `body` | Administrators; the sender |
| The state | `status` ("open", "answered") | Administrators; the sender |
| The answer, when, by whom | `answer`, `answeredAt`, `answeredById` | Administrators (with the name); the sender (without the name) |
| When it was sent | `createdAt` | Administrators; the sender |

**This is free text written by a person, and it can hold anything.** The
form asks not to write passwords or bank details. The table grants no
permission to anybody; only the server reads and writes it. The security
event log gets the topic and never the text. A notification to
administrators carries the subject (up to 120 characters), which the
student wrote.

**How long a request is kept is not decided.** No retention exists for
any table yet.

## 6. Tests

**Unit tests:** `tests/unit/requests.test.ts` (7 tests, the rules) and
`tests/unit/requests-pages.test.ts` (13 tests: the server part, the
addresses, the table, the two pages, the words), titles FR-REQ-01 to 06.
Three older tests were **changed on purpose** (four lines), each with a
comment: the lists of tabs in `tests/unit/roles.test.ts` (the student has one more
tab, the "More" menu one more link). `npm test` on 2026-12-06: **1079 of
1079 in 49 files**; lint and type check pass.

**Server tests:** `tests/api/requests.test.ts`, 8 tests, run on
2026-12-06 through the local server against the live project, test
accounts as callers: **8 of 8** (a first run: 7 of 8; the failing check
compared one moment written in two forms, and the check was corrected,
not the code). A test student sent a request with made-up fields added;
the row had the sender and the room from the server's records. The test
administrator answered; a second answer was refused; another student did
not see the request; every other role was refused. The limit was tried
with the second test student: four rows were put into the table with the
server key, the fifth went through the application, the sixth was refused
(429) and the refusal logged. Every row of the run had a subject starting
with a mark; afterwards the rows with the mark, the notifications about
them and the log entries of the run were removed. Read back: 0 requests,
8 notifications before and after.

A new request tells **every** administrator, also real ones. During the
run a real administrator had two such notifications for some seconds;
they were removed by the mark.

**Browser:** seen on 2026-12-06 on the local server. As a test student:
the form, the two notes, "You can send 5 more", the empty list; at 360 px
no sideways scrolling, every control at least 44 px high, every field
with its label. As the test administrator: the page with "No requests".
**Not seen in a browser:** a request sent by hand, the question before
sending, a list with requests, the answer field, an answer, Lithuanian,
1440 px. The server test did all of these except the look.

## 7. Limitations and not implemented

- **One answer and no thread.** The student cannot reply to the answer;
  they send a new request.
- No attachment. No e-mail: both sides are told inside the system only.
- A wrong answer cannot be corrected. The administrator would have to
  tell the student in another way.
- Every administrator sees every request. There is no "assigned to".
- A warden does not see the requests of their dormitory.
- No search, no filter by topic, no export, no page after the newest 200.
- The topics are a fixed list in the code.
- Retention is not decided and not built.
- The hourly limit of answers was checked by a unit test, not on the
  server.
- The Lithuanian text is an unchecked draft.
- Left out on purpose: see `docs/later.md`, section 11.

## How it works in ten lines

1. A student opens "Requests" and fills in topic, subject and message.
2. "Send request" asks first; then the form sends the three fields.
3. The server takes the sender from the session and the room from the allocation.
4. It checks the texts and the limit of 5 in 24 hours.
5. It stores the request, logs it without the text and tells every administrator.
6. The student sees their own requests and nobody else's.
7. An administrator sees all, the waiting ones first.
8. "Answer" asks first; the server stores the answer, who and when.
9. The student is told and sees the answer under the request.
10. Nothing is edited or deleted; a second answer is refused.

## Questions a reviewer may ask

**Can a student send a request in somebody else's name?** No. The form
has no field for the sender, and the server ignores one if it is added: a
server test sends `senderId` of another student and the row has the
caller's own.

**Can a student read another student's request?** No. The address takes
no ID; the server uses the session, and filters twice. A server test asks
as the second student and does not get the first student's request.

**Why only one answer?** It keeps the rules small: no thread, no read
marks, no editing. It is listed as a limit.

**Why is the text not in the log?** The log is read for security, by
administrators, and is kept apart from what people write. It holds that a
request was sent or answered, by whom, and the topic.

**Why not just e-mail?** The domain cannot send mail yet, and a request
in the system is tied to the account and the room without the student
typing them.

**Is this a second way to report a fault?** No. A fault goes to a
technician with a priority and a history. The form says so and points to
"Fault reports". Nothing stops a student from writing about a fault here;
the administrator then answers where to report it.
