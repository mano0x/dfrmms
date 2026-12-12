# Applications for a room (FR-APP-01 to FR-APP-06)

Written on 2026-12-09. Decision D111. Item 34 of the order of 2026-12-07,
first part.

## 1. What the owner asked for

"can you make it so that the students are able to apply for a dorm room via
a form for registering and then the admin will get the request and they can
accept or reject their request with a valid reason response" (the owner,
2026-12-09, spelling corrected). The simplest version that is safe: a
person without an account sends a form, an administrator decides once, and
the person reads the answer with a code.

Not part of it (the rest of item 34): agreements and the residence
confirmation. Accepting an application makes no account.

## 2. The public page (FR-APP-01, FR-APP-02)

`/apply`, "Apply for a room". Anybody can open it without signing in. A
link to it stands at the foot of every public page and on the first
screen.

**The form.** First name and surname (3 to 120 characters), e-mail
address, telephone (optional), a dormitory in use or "Any dormitory", the
day of moving in (today or later, at most 366 days ahead), a message
(optional, up to 1,000 characters), and a tick "I have read the privacy
notice", with a link to the notice. "Send application" asks first: "Send
this application? It cannot be changed afterwards."

**The code.** After sending, the page shows a code of twelve signs in
three groups, once, with "Write the code down now. It is shown only this
once." The code is kept nowhere in the browser: not in the address of the
page and not in its storage.

**Reading the answer.** Under the form: "Read the answer". The applicant
types the code and sees the state ("Waiting for the office", "Accepted",
"Rejected"), the day it was sent, the dormitory and the day they asked for,
and the answer of the office. Nothing about the person is shown there, so
a code that somebody else got hold of shows no name and no address.

## 3. The administrator's page (FR-APP-04, FR-APP-05)

`/admin/applications`, in the "More" menu as "Applications". The
applications that wait stand first, the one that has waited longest on
top. Each shows the name, the e-mail address, the telephone number, the
dormitory, the day, the message, when it was sent and in which language
the form was filled in.

"Accept" opens a field for a note (optional). "Reject" opens a field for
the reason (3 to 500 characters, required). Sending asks first: "An
application is decided once. The decision cannot be changed afterwards."
A decided application shows who decided and when. An accepted one says
"Next step: create the account of the student" with a link to "Students".

## 4. Rules on the server

Pure rules: `lib/applications.ts`. Server part: `lib/server/applications.ts`.
Addresses: `app/api/applications/route.ts` (GET for administrators, POST
for anybody), `app/api/applications/status/route.ts` (POST for anybody),
`app/api/applications/[id]/route.ts` (PATCH for administrators).

1. **Sending and reading the answer need no session.** These are the only
   two things in the system that a person without an account can do with
   the database. Both check that the request comes from this site.
2. **Only the fields of the form are taken.** The schema is strict: a form
   with any other field (a state, a decision, a time) is refused with 400.
   The state, the time and who decided are set by the server.
3. **The dormitory** must be one that the system has and uses; its name is
   read from the server's records.
4. **Limits.** At most 3 applications from one network address in 24 hours,
   and at most 30 from everybody in an hour. A refused form gets 429 and an
   entry "Limit reached" in the security event log, without personal data.
   The address itself is never stored: only a keyed hash of it.
5. **The code.** Twelve signs from an alphabet of 32 without the look-alikes
   I, O, 0 and 1, made from the server's random source (32^12 possible
   codes). The code is not stored. The row ID of the application is a
   SHA-256 hash of the code, so a code leads to exactly one application.
   The code travels in the body of a request, never in an address.
6. **A wrong code is "not found"**, and so is anything that is not a code.
7. **Only an administrator** reads the list and decides. Everybody else
   gets 403, a visitor without a session 401.
8. **A decision is made once.** A second one gets 409. A rejection without
   a reason gets 400. An application that does not exist is "not found".
9. **Nothing is deleted** and nothing is edited: the server part has no
   call that removes or rewrites an application, and the addresses have no
   DELETE or PUT.
10. **One transaction** holds the application, its log entry and the
    notifications to the administrators; another holds the decision and
    its log entry.

## 5. Data

One new table, `room_applications` (13 columns, 3 indexes), created by
`scripts/appwrite-setup.mjs`. It grants no permissions to anyone.

| Column | What it holds |
|---|---|
| `fullName`, `email` | What the applicant typed. The e-mail address is stored in small letters |
| `phoneEnc` | The telephone number, encrypted like the one of a student (bound to this application) |
| `dormitoryId` | The dormitory asked for, or empty for any |
| `moveInDate` | The day, as `2027-02-01` |
| `message` | The message, or empty |
| `language` | `en` or `lt`: the language of the form when it was sent |
| `status` | `waiting`, `accepted` or `rejected` |
| `decisionText`, `decidedAt`, `decidedById` | The answer, when, and which administrator |
| `addressHash` | A keyed hash of the sender's network address, for the limit |
| `createdAt` | When it was sent (UTC) |

There is no column for the code. Two new kinds of entry in the security
event log: "Application for a room sent" (no actor, with the dormitory, no
name) and "Application for a room accepted or rejected" (the
administrator, no name of the applicant, no text). A notification "New
application for a room" goes to every administrator with the dormitory and
the day, not the name.

The privacy notice (`/privacy`) has a new point that says what is stored
about an applicant. `docs/personal-data.md` has a row for this module.

## 6. Tests

Run on 2026-12-09.

- Unit tests: `tests/unit/applications.test.ts` (12 tests: the form, the
  code, the limits, the decision) and `tests/unit/applications-pages.test.ts`
  (17 tests: the server part, the addresses, the two pages, the words).
  `npm test`: 1388 of 1388 passed in 71 files.
- Server tests: `tests/api/applications.test.ts`, 11 tests, run twice
  against the local server: 11 of 11 both times. The form is sent without
  any account from made-up network addresses; the test administrator
  decides. The file removes its applications, the notifications about them
  and the log entries. The row counts of all 35 tables were the same
  before the first run and after it.
- By hand in a browser on the local server: one made-up application was
  sent, read with the code ("Waiting for the office"), rejected with a
  reason by the test administrator, and read again with the code typed in
  small letters ("Rejected" and the reason). Both pages at desktop width
  and at 360 px: no sideways scrolling, no button lower than 44 px. The
  Lithuanian words of the form were read once.

Four related files of server tests were run again after the change
(`events`, `requests`, `emergency`, `roles`): 56 of 56. After the publication of the same evening all 802 server tests in 44 files were run once: 801 passed, and the one failure is the known count of a technician's reports, which has nothing to do with this module. Accepting was run by
the server test only, not by hand.

## 7. Limitations and not implemented

- **No e-mail is sent.** The system has no mail service for this. The
  applicant has to come back with the code, and the office writes to the
  applicant by its own e-mail after accepting.
- **No CAPTCHA.** The content security policy allows no script of another
  site. The two limits are the only brake on a flood of forms. A person
  who changes their network address can send more than three; the limit
  for everybody then stops the form for all for up to an hour.
- **The address limit is only as good as the header of the hosting
  service** that carries the visitor's address. Anywhere else (a local
  server) that header is whatever the client sends. The limit for
  everybody does not depend on it.
- **A lost code cannot be given again.** The office can still see the
  application and can write to the applicant.
- **Accepting makes no account** and reserves no bed. The administrator
  creates the student under "Students" and allocates a bed as before.
- **No retention rule.** Applications are kept until the retention rules
  (item 25 of the order) are built. A rejected applicant's data stays.
- **One decision, no correction.** A wrong decision is answered by a new
  application.
- **Reading an answer has no limit of its own.** A code cannot be found by
  trying (32^12), and a wrong code shows nothing.
- **Server messages are in English** also when the page is in Lithuanian,
  as everywhere in the system.
- On the live site since the evening of 2026-12-09. There the page `/apply` was opened; no application was sent or decided there.

## How it works in ten lines

1. The page `/apply` is public; its server part reads the names of the
   dormitories in use.
2. "Send application" asks, then posts the form to `/api/applications`.
3. The server checks the site, the fields, the day, the two limits and the
   dormitory.
4. It makes a random code, hashes it into the row ID and stores the
   application as "waiting", with the telephone number encrypted.
5. The same transaction writes the log entry and tells the administrators.
6. The page shows the code once.
7. An administrator opens "Applications", presses "Accept" or "Reject",
   types the words and says "yes".
8. The server checks the role, that the application still waits, and the
   reason of a rejection, and stores the decision with its log entry.
9. The applicant types the code under "Read the answer".
10. The server hashes the code, reads that one row and returns the state
    and the answer, and nothing about the person.

## Questions a reviewer may ask

**Why can somebody without an account write to the database?** Because a
future student has no account yet. It is the only such place, it takes a
fixed set of fields, and it has two limits.

**Why a code and not an e-mail?** The system sends no e-mail of its own
for this. The code lets the applicant read the answer without an account
and without the system storing a password.

**Can an administrator see the code?** No. It is not stored. The
administrator sees the hash as the ID of the row, and a hash cannot be
turned back into the code.

**Can somebody list the applications?** Only an administrator. The public
address reads one row by the hash of a code and never lists.

**What stops a robot from filling the table?** Three per network address
in 24 hours and thirty from everybody in an hour. This is weaker than a
CAPTCHA and is said so in section 7.

## Added on 11 December 2026: waiting list, withdrawing, accept and add (FR-A-01 to FR-A-03)

One of the rows that were "Partly" (`docs/partly-plan.md`, item 5; decision
D131). On the branch `dfrmms-upgrade`. Published on 12 December 2026.

- **Waiting list (FR-A-01).** On an application that waits, an administrator
  presses "Put on the waiting list", with an optional note, after a question.
  The application still waits and can still be accepted or rejected. The
  applicant reads "on the waiting list" with the code. The office's list
  shows new applications first, then the waiting list by the time of listing,
  then what is over.
- **Withdrawing (FR-A-02).** Under the answer on `/apply` the applicant
  presses "Withdraw my application", after a question. The code is the only
  key. The state becomes "withdrawn"; nothing is deleted. Every administrator
  is told with the dormitory and the day, not the name. A withdrawn
  application cannot be decided, listed or accepted.
- **Accept and add the student (FR-A-03).** The administrator types a student
  ID and presses the button. The server reads the name, the e-mail address,
  the telephone and the language from the stored application, makes the
  account with the same function as "Add student" and sends the invitation
  e-mail, then marks the application as accepted with the new account's ID.
  **The room is given afterwards** on the student's page, which the answer
  links to.
- Routes: `app/api/applications/[id]/list` (POST, administrators),
  `app/api/applications/withdraw` (POST, anybody, from this site only),
  `app/api/applications/[id]/student` (POST, administrators). Pages:
  `components/ApplicationMore.tsx`.
- Columns added on 11 December 2026: `listedAt`, `listedById`,
  `withdrawnAt`, `studentId`. Log lines: `room-application-listed`,
  `room-application-withdrawn`; neither holds a name.
- Tests: `tests/unit/applications-more.test.ts` (14); three tests in
  `tests/api/partly.test.ts`. **Making the account with the invitation e-mail
  was not run** (it runs only with `DFRMMS_SEND_TEST_INVITES=yes`); its
  refusals were.
- Not built: an account for applicants, e-mail verification, a draft, the
  room in the same step. The retention rule counts a withdrawn application
  as "never decided".
