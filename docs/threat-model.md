# Threat model

State on 2026-12-08, for the code on the branch `dfrmms-upgrade` (Group B of
the order of 2026-12-07, item 5).

**Added on 2026-12-08, after Group C of the same order:** the four
features of Group C (office times, "Ask again", moving out, "I have
paid") were built after this document was written. **They are not in the
tables below.** The rules that protect them, and the server tests for
those rules, are listed in `docs/office-times.md`, `docs/ask-again.md`,
`docs/move-out.md` and `docs/payments.md`, section 12. Writing them into
this model is listed in `docs/later.md`, section 14.

**Added on 2026-12-08, after Group D of the same order:** guests, keys
and incidents were built after this document was written. **They are not
in the tables below.** They store personal data of a more sensitive kind
than before: the name of a guest, who has no account, and free text of a
warden about named students. The rules that protect them, and the server
tests for those rules, are listed in `docs/guests.md`, `docs/keys.md`
and `docs/incidents.md`, sections 5 and 6. Writing them into this model
is listed in `docs/later.md`, section 15.

**Added on 2026-12-08, after Group E of the same order:** merging
reports, the trades of technicians, staff accounts, drafts and edited
notices, the statistics between two days, the photo of the finished
repair, the page "Emergency help", the poster and the monthly summary
were built after this document was written. **They are not in the tables
below**, with one exception: threat T-09 and row 2 of section 6 were
brought up to date, because the office can now close the account of a
technician, a warden or a cleaner. Two things of Group E matter for this
model. First, two more pages open without signing in, `/emergency` and
`/poster`; they read the duty numbers of the dormitories on the server,
and no address under `/api` was opened for them. Second, the poster
shows the address the visitor typed, after a check of its form. The rules
and the server tests are listed in `docs/emergency.md`,
`docs/poster.md`, `docs/duplicates.md`, `docs/completion-photo.md`,
`docs/staff.md` section 8, `docs/office-notices.md` section 9 and
`docs/statistics.md` section 12. Writing them into this model is listed
in `docs/later.md`, section 16.

This document asks one question: **what could go wrong on purpose, and what
in the system stops it?** It names what is worth protecting, who could
attack, every threat that was thought of, the measure against it with its
place in the code, the requirement, one automated test, and what is left
open.

It was made by the developer with an AI assistant. **No independent person
has reviewed it, and no penetration test was done.** Section 8 lists what
was not looked at.

## 1. Scope and method

**Scope.** The system as it is in the repository: the pages in the browser,
the system's own server (Next.js, on a hosting service), the database and
account service (Appwrite Cloud, Frankfurt), and the daily job.

**Method**, in five steps:

1. List what is worth protecting (section 2).
2. List who could attack and what each of them already holds (section 3).
3. Draw the borders that data crosses (section 4).
4. For every border and every protected thing, go through six kinds of
   threat (the STRIDE list): pretending to be somebody else (**S**),
   changing data (**T**), denying an action (**R**), reading what one
   should not (**I**), stopping the service (**D**), and gaining rights
   (**E**).
5. For every threat, name the measure, look it up in the code, name its
   requirement and one automated test, and say what is left (section 5).

Every measure in section 5 was looked up in the code on 2026-12-08. Nothing
is listed because a document says so.

**The three states of a threat:**

| State | Meaning |
|-------|---------|
| Covered | The measure is in the code, and the named automated test checks it. |
| Partly | A measure is in the code, and a known gap is written in the same row. |
| Open | Nothing in the system stops it. At most it leaves a trace. |

## 2. What is protected

| No. | What | Why it matters |
|-----|------|----------------|
| P1 | Accounts and sessions | Who holds a session can do what that person can do. Passwords are held by the account service only; the application stores none. |
| P2 | Personal data of students: name, student ID, e-mail address, room and bed, telephone number, emergency contact, rent charges, requests to the office | It belongs to the students. The telephone number and the emergency contact are stored encrypted. |
| P3 | Fault reports with their photos, messages and history | They say where a person lives, what is broken there and when the person is at home. |
| P4 | The way into a room: the visit code, the student's permission to enter, the emergency authorisation | A wrong "yes" lets a stranger into a student's room. |
| P5 | Who sent a neighbour notice | The sender was promised that other residents never learn it. |
| P6 | The histories and the security event log | They are the proof of who did what. |
| P7 | The secrets of the server: the key of the database service, the encryption key, the keys of the hashes, the secret of the daily job | Who holds the key of the database service can read and change everything. |
| P8 | That the system works | A fault that cannot be reported is not repaired. |

## 3. Who could attack

| Who | What they hold | Example of what they might try |
|-----|----------------|--------------------------------|
| A visitor without an account | The public pages and the addresses under `/api` | Guess a password; lock a student out; flood the system |
| A student | An account; lives in one room | Read another student's report; make themself an administrator; learn who reported them |
| A technician | An account; the jobs given to them | Enter a room without the student; read the telephone numbers of students |
| A warden | An account; one dormitory | Read the reports of another dormitory |
| A cleaner | An account; some areas | Read fault reports or students |
| An administrator | Everything in the office part | Look up a student out of curiosity; change a record and deny it |
| Somebody with a stolen password or a copied session | The rights of that person | Act as that person |
| Another website | The browser of a signed-in person | Make that browser send a change, or show the system inside its own page |
| Somebody with a name and a tool belt at the door | Nothing in the system | Say "I am the technician" |

**Trusted, and not analysed:** the hosting service, the database service,
the service that holds the code, and the developer who holds the keys.

## 4. The borders that data crosses

```
 browser  --1-->  the system's own server  --2-->  database and account service
 (pages)          (pages and /api, holds           (tables, files, accounts,
                   the only key)                    sends the reset e-mail --4--> person)
                        ^
                        |3
                  the scheduler (daily job)

 repository  --5-->  checks on every push  -->  the live site
```

| Border | Rule |
|--------|------|
| 1 Browser to server | Everything the browser sends can be forged. The browser holds no secret except a session cookie that scripts cannot read. |
| 2 Server to database service | Only the server talks to it, with a key that never leaves the server. The tables and the file stores grant nothing to anybody else. |
| 3 Scheduler to server | The daily job starts only with its own secret. A session does not help. |
| 4 Account service to a person | The e-mail with the link for a new password is sent by the account service, not by the application. |
| 5 Repository to live site | Every push runs lint, the type check, the unit tests, the build, a check of the packages and a search for secrets. |

## 5. The threats, and what stops them

The column "Kind" uses the letters of section 1. The column "Test" names one
automated test whose title is given word for word; a unit test of this
document (`tests/unit/threat-model.test.ts`) fails when such a test no
longer exists. `docs/requirements-tests.md` lists all tests of a
requirement.

### 5.1 Sign-in and sessions

| ID | Threat | Kind | What stops it, and where | Requirement | Test | State |
|----|--------|------|--------------------------|-------------|------|-------|
| T-01 | Somebody guesses a password by trying many | S | After 5 wrong passwords within 15 minutes the address is blocked for 15 minutes (`lib/auth-rules.ts`, `lib/server/throttle.ts`). A password has 8 to 128 characters. Wrong and blocked tries are written to the security events. Since 9 December 2026 (D119, published on 12 December 2026): 30 failed sign-ins within 15 minutes from one network address block that address for 15 minutes (unit tests in `tests/unit/sign-in-limits.test.ts`). **Gap:** parallel tries can be counted too low, because the counter has no lock; the count per network address is skipped when no address or no hash key is known; the new limit was tried on the author's computer only, not on the public address | SEC-01, SEC-02 | `tests/api/auth.test.ts`: locks an address after 5 failed attempts, even for the correct password | Partly |
| T-02 | Somebody who knows a person's address keeps that person locked out by typing wrong passwords | D | Nothing. The block ends by itself after 15 minutes | SEC-02 | – | Open |
| T-03 | Somebody finds out whether an address has an account | I | Sign-in gives one answer for an unknown address and for a wrong password. The request for a new password gives one answer for every address (`app/api/auth/login/route.ts`, `app/api/auth/recovery/route.ts`) | SEC-01 | `tests/api/auth.test.ts`: gives the same answer for a wrong password and an unknown address | Covered |
| T-04 | A script in a page reads the session | I | The session is kept in a cookie that scripts cannot read (httpOnly), that is not sent from other sites (SameSite=Strict) and that is sent over HTTPS only on the live site (`lib/server/session.ts`). The browser holds no other secret | SEC-03 | `tests/api/auth.test.ts`: signs a student in and sets a protected session cookie | Covered |
| T-05 | Somebody uses a copied session, or a session on a shared computer | S | "Sign out" ends the session at the account service, not only in the browser. Every session of a person ends when the password is changed or reset, when the office sets a starting password, and when the account is suspended. The browser forgets the cookie after 12 hours. **Gap:** the server itself does not check how old a session is, and how long the account service keeps a session was not checked. There is no second factor | SEC-03, SEC-18 | `tests/api/auth.test.ts`: revokes the session on sign-out, so a copied cookie stops working | Partly |
| T-06 | Another website makes the browser of a signed-in person send a change | T | Every request that changes something must come from the system's own address; this is checked before the session is looked at, and a refusal is logged (`isSameOrigin` in `lib/server/http.ts`, `requireCaller` in `lib/server/session.ts`). The cookie is also not sent from other sites | SEC-06 | `tests/api/auth.test.ts`: blocks state-changing requests from another site or without an Origin | Covered |
| T-07 | A starting password that the office typed stays in use | S | The account is marked on the server. Until the person has chosen an own password, every address that asks for a role refuses them. Setting a starting password signs the person out everywhere (`lib/server/session.ts`, `app/api/auth/password/route.ts`) | SEC-16, FR-STU-04 | `tests/api/students.test.ts`: FR-STU-04: until then every route that asks for a role refuses them | Covered |
| T-08 | Somebody takes over an account through the e-mail for a new password | S | The account service sends the link only to the address of the account. A reset ends every session of that person. Since 9 December 2026 (D119, published on 12 December 2026): at most 3 requests an hour for one e-mail address and 10 from one network address, and a refusal is written to the security events (unit tests in `tests/unit/sign-in-limits.test.ts`). **Gap:** a request that is not refused writes no security event; the limits were tried on the author's computer only, not on the public address. The address inside the e-mail is built from the address the request came to; that the hosting service and the account service refuse a foreign address there was not checked | FR-02, SEC-13 | `tests/api/auth.test.ts`: answers the same for registered and unregistered addresses | Partly |
| T-09 | A person who left the dormitory or the staff still signs in | S, E | A student's account is suspended by the office: sign-in is blocked and every session ends (`setSuspended` in `lib/server/students.ts`). Since 2026-12-08 the office closes the account of a technician, a warden or a cleaner in the same way, after the unfinished work was given to somebody else (`setStaffClosed` in `lib/server/staff.ts`). **Gap:** the account of an administrator cannot be closed or changed inside the application, and nobody's role or e-mail address can be changed there. "On leave" does not stop the sign-in | SEC-16, FR-04 | `tests/api/students.test.ts`: SEC-16: a suspended student is signed out at once and cannot sign in; the room and the bed stay | Partly |

### 5.2 Access to data

| ID | Threat | Kind | What stops it, and where | Requirement | Test | State |
|----|--------|------|--------------------------|-------------|------|-------|
| T-10 | A person calls an address under `/api` directly, without the page that would have refused them | E | 61 of the 68 addresses identify the caller and name the roles they let in (`requireCaller`). The other seven are sign-in, sign-out, "who am I", the change of the own password, the request for a new password, the health check and the daily job, each with its own check. A page of another role is also refused before it is produced. No test checks that a new address calls `requireCaller`; a test does read every address for the roles it names | SEC-04, FR-RO-04, FR-RO-06 | `tests/unit/roles.test.ts`: FR-RO-06: the only server routes that let the warden in are the two for every signed-in person and, since Phase 5, the ones for the reports of their dormitory | Covered |
| T-11 | A student makes themself a technician or an administrator | E | The role is a mark on the account that only the server sets. It is read from the account on every request and never from what the browser sends. Only an administrator creates accounts; there is no page to register (`app/api/users/route.ts`) | SEC-04, FR-RO-01 | `tests/api/auth.test.ts`: rejects students and technicians, including attempts to create an administrator | Covered |
| T-12 | A person reads a report of somebody else by guessing its number | I | One rule decides who sees a report: an administrator, the technician it is assigned to, the student who sent it, the warden of its dormitory (`canViewReport` in `lib/access.ts`). For everybody else the answer is "not found", the same as for a report that does not exist. Lists are narrowed on the server, from the server's own records | SEC-04, FR-WAR-01, FR-TEC-01 | `tests/api/reports.test.ts`: shows the report to its owner and to administrators, and hides it from other residents and from technicians it is not assigned to | Covered |
| T-13 | A technician sees an old report of another technician who has the same name | I | A report stores the account number of its technician, and the visit code, the start of work and "Call student" go by that number only. **Gap:** a report from the time before the number was stored is matched by the technician's name (`isAssignedTo` in `lib/maintenance.ts`) | FR-TEC-01 | `tests/api/technician-jobs.test.ts`: FR-TEC-01: a report of another technician, or of nobody, does not exist for a technician: the report, its history, its messages, the number who joined | Partly |
| T-14 | A person talks to the database service directly, around the system's own server | E, I | Every table and both file stores are created without any permission, and every row and file is written without one (`scripts/appwrite-setup.mjs`). The key is used on the server only; the module that holds it refuses to load in a browser (`lib/appwrite/server.ts`) | SEC-05, SEC-15 | `tests/api/abuse-limits.test.ts`: SEC-05: the bucket itself lets no signed-in account create a file | Covered |
| T-15 | A warden or a technician learns more about a student than the work needs | I | An answer is built for its reader: a warden gets no account number, no telephone number and no e-mail address; a technician gets no account number of the student (`forViewer` in `lib/server/reports.ts`) | SEC-17, FR-WAR-07 | `tests/api/warden-reports.test.ts`: FR-WAR-07: what the warden gets holds no account ID of the student or the technician | Covered |
| T-16 | Staff look at a student's telephone number or emergency contact without need | I | Both are stored encrypted (AES-256-GCM, tied to the record, `lib/server/crypto.ts`). An administrator must type a reason of 10 to 300 characters; the look is written to the log before the number is shown; at most 30 looks an hour. A technician sees the number only for an own job that is not finished, and only when the student asked to be told by phone; at most 10 looks an hour. The student can read that somebody looked | FR-STU-06, FR-TEC-11, SEC-19 | `tests/unit/students.test.ts`: FR-STU-06: the look is written to the log before anything is returned, with the reason and the student as the person it concerns | Covered |
| T-17 | Somebody learns who sent a neighbour notice | I | No answer to anybody holds the sender. An administrator can look the sender up only with a reason of 10 to 300 characters; the look is written to the log before the sender is read, and the sender can read that it happened and why (`lib/server/neighbour.ts`). The number of such looks has no limit | SEC-12 | `tests/api/events.test.ts`: SEC-12: the lookup is recorded with the reason, the administrator and the sender | Covered |
| T-18 | Personal data leaves through a notification or an exported file | I | The notification about a new message never holds the text of the message; no notification about a report holds an account number, an e-mail address or the reason of a decision. The exported list has no name, telephone number or e-mail address of a student, and every export is logged. "Message student" does put the office's own text into the notification, on purpose | SEC-17, FR-REP-14, FR-ADM-14 | `tests/api/report-notifications.test.ts`: SEC-17: no message contains an account ID, an e-mail address, the note or the reason | Covered |
| T-19 | Somebody opens another student's photo by its address | I | Photos are in a private store. A photo is given out only through an address that first checks the report it belongs to; a photo that belongs to no report is given to nobody (`app/api/photos/[id]/route.ts`) | SEC-08 | `tests/api/reports.test.ts`: serves the photo to the owner, the report's technician and administrators only, as a private image | Covered |

### 5.3 Entering a room

| ID | Threat | Kind | What stops it, and where | Requirement | Test | State |
|----|--------|------|--------------------------|-------------|------|-------|
| T-20 | Somebody at the door says "I am the technician" | S | Work in a room starts only with a code of 6 digits that the student makes at the door. The code lives 10 minutes and works once. The database holds only a keyed hash of it, tied to the report and to the technician; only the account of the assigned technician can type it in (`lib/visit.ts`, `lib/server/visit-code.ts`, `lib/server/visits.ts`) | FR-V, FR-TEC-04 | `tests/api/visits.test.ts`: FR-V: the database holds only a keyed hash of the code, bound to the assigned technician | Covered |
| T-21 | A technician guesses the code | S | The fifth wrong code cancels the code. A try is counted before the code is compared, one try at a time. At most 3 codes can be made for one report in an hour | FR-V, SEC-13 | `tests/api/visits.test.ts`: SEC-13: the fifth wrong guess makes the code void, and a sixth guess fails even with the right code | Covered |
| T-22 | A code that was made for one technician is used by another | S | Giving the report to another technician cancels the code in the same step | FR-V | `tests/api/visits.test.ts`: FR-V: giving the report to another technician cancels the code | Covered |
| T-23 | A technician enters a room while the student is out, and denies it later | E, R | Entering without the student needs the student's own "yes" on that report (it starts as "no") or an emergency authorisation of the office. The entry is written to the history and to the security events in one step with the start of work, and the student is told. The system records; it does not lock a door | FR-V, FR-TEC-10, SEC-11 | `tests/api/visits.test.ts`: SEC-11: the entry is in the security event log and the resident is told | Covered |
| T-24 | An administrator authorises an emergency entry without a real emergency | E | Nothing stops it. It needs a reason of 10 to 300 characters; the reason is kept in the history and in the security events, and the student and the technician are told | FR-V, SEC-11 | `tests/api/visits.test.ts`: FR-V: the authorisation is recorded with its reason, and both are told without it | Open |

### 5.4 What people type, files and pages

| ID | Threat | Kind | What stops it, and where | Requirement | Test | State |
|----|--------|------|--------------------------|-------------|------|-------|
| T-25 | Text that a person typed runs as a script in another person's browser | T, E | Every text is shown as text; no page puts typed text into the page as markup. Scripts, styles and connections are allowed from the system's own address only (`next.config.ts`). **Gap:** the policy still allows scripts and styles that are written inside a page, so it would not stop a script that got in | SEC-09, SEC-07 | `tests/api/auth.test.ts`: sends the security headers on pages and API responses | Partly |
| T-26 | A harmful file is uploaded as a photo | T | The kind of file is read from its first bytes, not from its name. At most 4 MB. The server decodes the picture and stores a new one, so only the pixels are kept and the place where it was taken is removed (`lib/server/image.ts`, `lib/server/uploads.ts`). At most 20 uploads a day | SEC-08 | `tests/api/abuse-limits.test.ts`: SEC-08: a file that only starts like a picture is refused, and nothing is stored | Covered |
| T-27 | Wrong or very long input breaks a rule | T | A request body must be JSON of at most 20,480 characters and is checked against a description of every field with its length (`lib/server/http.ts`, the rule modules in `lib/`). A few fields are checked by hand-written lines in place of such a description, for example the name of the action | SEC-07 | `tests/unit/students.test.ts`: SEC-07: a telephone number has 6 to 15 digits and only digits, spaces and + ( ) - | Covered |
| T-28 | A value in an exported file runs as a formula when the office opens it | T | A value that begins with =, +, - or @ is made plain text, and no value can leave its cell (`csvCell` in `lib/queue-extras.ts`). Both exports use it | FR-ADM-14 | `tests/unit/queue-extras.test.ts`: FR-ADM-14: a value that Excel would run as a formula is made plain text, and nothing can break out of its cell | Covered |
| T-29 | Another website shows the system inside its own page to steal clicks | S | The headers forbid showing the system inside any other page | SEC-09 | `tests/api/auth.test.ts`: sends the security headers on pages and API responses | Covered |
| T-30 | An error message tells an attacker how the system is built | I | An unexpected error is answered with one general sentence; the detail stays in the log of the server (`handle` in `lib/server/http.ts`). The five sign-in addresses, the health check and the list of users are not inside that handler, and no test asks for the general sentence itself | SEC-14, NFR-10 | `tests/unit/session-rules.test.ts`: SEC-14: the log line names the kind of error only | Covered |

### 5.5 The proof of who did what

| ID | Threat | Kind | What stops it, and where | Requirement | Test | State |
|----|--------|------|--------------------------|-------------|------|-------|
| T-31 | Somebody changes a report and denies it, or changes the history | R, T | A change of a report and its line in the history are written in one step: both or none (`change` in `lib/server/reports.ts`, `lib/server/transaction.ts`). No part of the application changes or removes a line of the history. A message is never changed after it is sent | SEC-10, FR-25, NFR-05 | `tests/api/reports.test.ts`: records every change in the history, readable by the owner, the report's technician and administrators | Covered |
| T-32 | Somebody changes or removes lines of the security event log | R, T | The application can only add a line; it has no call that changes or removes one (`lib/server/events.ts`). A line holds who, what, the outcome and a keyed hash of the network address, and never an e-mail address. **Gap:** a line that is not written in one step with its change can be lost when the write fails. Nobody is warned: the log has to be read. Who holds the key of the database service can change everything | SEC-11, FR-29 | `tests/api/events.test.ts`: FR-29: there is no way to change or delete an entry through the application | Partly |
| T-33 | A rent charge is marked as paid, or changed, without a trace | T, R | Only an administrator marks a charge. Who did it and when is stored, and the security event is written in one step with the mark. Amounts are whole cents. No money moves through the system | FR-PAY-04, FR-PAY-06 | `tests/api/payments.test.ts`: FR-PAY-04: only an administrator marks a charge as paid; the mark stores who and when, and is logged | Covered |

### 5.6 Misuse and the system staying up

| ID | Threat | Kind | What stops it, and where | Requirement | Test | State |
|----|--------|------|--------------------------|-------------|------|-------|
| T-34 | A person floods the system with reports, photos, messages or codes | D | A limit for each person and each kind of action, kept in the settings file: for example 10 reports and 20 photos a day and 10 messages an hour. The count is made inside a lock, so several requests at the same moment cannot pass together (`oneAtATime` in `lib/server/limiter.ts`). **Gap:** the request for a new password has no limit of its own. Some limits for the office are counted without the lock. The changes that staff make to a report have no limit | SEC-13, FR-12 | `tests/api/limits.test.ts`: SEC-13: of several notices sent at once by one resident, never more than the limit is stored | Partly |
| T-35 | Somebody starts the daily job from outside | E, D | The job starts only with its own secret of at least 16 characters, compared in constant time. A session does not help. A refused call is logged (`isCronCall` in `lib/server/jobs.ts`) | SEC-04, FR-28 | `tests/api/jobs.test.ts`: SEC-04: a call without the job's secret is refused | Covered |
| T-36 | Somebody uses the open health address to learn about the system or to load it | I, D | The address says only "set" or "missing" for six settings and never a value. **Gap:** it needs no sign-in and has no limit, and every call asks the database service once | SEC-15 | `tests/unit/platform.test.ts`: SEC-15: the answer holds the words "set" and "missing" and never the value of a setting | Partly |
| T-37 | The data is lost or damaged | D | A script saves the tables to files; it only reads and writes no password. **Gap:** putting the data back was never tried, and the application makes no backup by itself | NFR-08 | `tests/unit/backup.test.ts`: NFR-08: the script only reads: it has no call that creates, changes or removes anything in the project | Partly |

### 5.7 Secrets, the build and the running system

| ID | Threat | Kind | What stops it, and where | Requirement | Test | State |
|----|--------|------|--------------------------|-------------|------|-------|
| T-38 | A secret reaches the browser or the repository | I | Secrets are settings of the server only; none has a name that the build would give to the browser. Files with the values of settings are not in the repository. Every push searches the whole history for secrets (`.github/workflows/ci.yml`) | SEC-15 | `tests/unit/platform.test.ts`: SEC-15: it says for each of the four secrets whether it is present, and for nothing else | Covered |
| T-39 | A package the system uses is harmful or has a known hole | T | Six packages at run time, with their versions held by the lock file. Every push checks the packages and fails on a serious known hole. **Gap:** the check is not a test, it reports only holes that are already known, and the steps of the check itself are named by version and not by their exact content | SEC-15, NFR-06 | – | Partly |
| T-40 | An administrator misuses the office part, or somebody takes over an administrator's account | E | Nothing stops it: an administrator can do everything in the office part, also create another administrator. What exists only leaves a trace or slows down: a question before a change, a reason for sensitive actions, the security events, the student's view of who looked at their data, and at most 30 new accounts an hour. A second factor exists since 2026-12-09 only as an option (published on 12 December 2026; its server tests ran against the real account service on that day, a real phone app was never used; `docs/second-step.md`). There is no second person who approves, and no warning to anybody | SEC-18, SEC-11 | `tests/api/roles.test.ts`: SEC-13: a new account beyond the hourly limit of the page Users is refused and logged, and no account is created | Open |
| T-41 | Test data and real data mix | T, I | The server tests use test accounts only and remove what they made; a clean-up runs after every run. **Gap:** there is one database for the tests and for the live site, and the test accounts exist in it (`docs/limitations.md`, section 3). Since 2026-12-09 the commands for a separate test project are written (`docs/test-project.md`); the project itself does not exist yet | NFR-06 | – | Partly |
| T-42 | Personal data is kept longer than needed, or cannot be removed when a person asks | I | Answers hold only what the reader needs, the data is stored in the European Union, and a draft of the privacy notice is at `/privacy`. **Gap:** nothing is removed after a time, a person's data cannot be erased or exported, and no lawyer has read the notice | SEC-17, FR-33, FR-34 | `tests/unit/public-pages.test.ts`: SEC-17: the notice says at the top that it is a draft that no lawyer has checked | Partly |

### 5.8 In numbers

42 threats: 26 covered, 13 partly, 3 open.

## 6. What is left open, the most serious first

| No. | Risk | Threats | Requirement | What would close it |
|-----|------|---------|-------------|---------------------|
| 1 | An administrator can do everything with a password alone, also create another administrator. Nobody is warned | T-40, T-24, T-05 | SEC-18 | A second factor for staff (built on 2026-12-09 as an option, published on 2026-12-12: `docs/second-step.md`; it closes the gap only for a person who switches it on); a second administrator who approves a new administrator; a warning for sensitive events |
| 2 | The account of an administrator cannot be closed inside the application. Since 2026-12-08 the account of a technician, a warden or a cleaner can | T-09 | SEC-16, FR-04 | Closing and opening the account of an administrator, with a guard for the last administrator |
| 3 | A person can be locked out of the sign-in by somebody else who knows their address. (The second gap, one computer trying many addresses, has a count per network address since D119, published on 12 December 2026) | T-01, T-02 | SEC-02 | A count per pair of e-mail address and network address (`docs/later.md`, section 19) |
| 4 | The server does not check the age of a session; the setting of the account service was not checked | T-05 | SEC-03 | Read the setting; refuse a session that is older than the cookie on the server |
| 5 | The address in the e-mail for a new password comes from the request. (A limit of its own, and a line in the log when it refuses, exist since D119, published on 12 December 2026) | T-08, T-34 | SEC-13, FR-02 | A fixed address of the site in the settings; a security event for every request |
| 6 | The page policy allows scripts that are written inside a page | T-25 | SEC-09 | A fresh random value for the scripts of every page; then all pages must be checked again |
| 7 | Nothing is removed after a time, and a person's data cannot be erased or exported | T-42 | SEC-17 | Decisions of the organisation that runs a dormitory, then a retention job and an erasure that keeps the fault history |
| 8 | The log is not watched, and a line outside a joint step can be lost | T-32 | SEC-11 | A daily summary for the office; write every security event in one step with its change |
| 9 | Putting a backup back was never tried | T-37 | NFR-08 | One restore into an empty project, written down |
| 10 | One database for tests and live data | T-41 | NFR-06 | A second project for the tests (the commands exist since 2026-12-09, the project does not: `docs/test-project.md`); remove the test accounts before real people use the system |
| 11 | Old reports are matched to a technician by name | T-13 | FR-TEC-01 | Fill in the account number on the old reports, then remove the match by name |
| 12 | Small gaps: the open health address has no limit; some limits of the office are counted without the lock; the look-up of a notice's sender has no limit; the steps of the check on every push are named by version only | T-36, T-34, T-17, T-39 | SEC-13, SEC-15 | A limit on the health address; the lock for every count; name the steps of the check by their exact content |

The five security requirements that are not fully met (SEC-02, SEC-09,
SEC-13, SEC-17 and SEC-18) are all in this table, and so is SEC-16, which
is met for students and, since 2026-12-08, for technicians, wardens and
cleaners, but not for administrators (with FR-04). `docs/limitations.md`, section 3,
says for each why it is not fixed now.

## 7. The same measures, ordered by the OWASP Top 10 of 2025

The thesis orders the measures by the ten risk groups of the OWASP Top 10.
This table says which threats of section 5 belong to each group.

| Group | Threats |
|-------|---------|
| A01 Broken access control | T-06, T-10, T-11, T-12, T-13, T-14, T-15, T-18, T-19, T-23, T-24, T-35, T-40 |
| A02 Security misconfiguration | T-14, T-29, T-36 |
| A03 Software supply chain failures | T-38, T-39 |
| A04 Cryptographic failures | T-16, T-20 |
| A05 Injection | T-25, T-27, T-28 |
| A06 Insecure design | T-02, T-17, T-21, T-22, T-34, T-37, T-41, T-42 |
| A07 Authentication failures | T-01, T-03, T-04, T-05, T-07, T-08, T-09 |
| A08 Software or data integrity failures | T-26, T-31, T-33 |
| A09 Security logging and alerting failures | T-32, T-40 |
| A10 Mishandling of exceptional conditions | T-30 |

## 8. What was not analysed

- **The public form "Apply for a room" (built on 2026-12-09, after this
  model was written).** It is a new border: a person without a session
  writes to the database. Its measures (a strict form, the same-site
  check, two limits, a code that is stored only as a hash, an answer
  without personal data) are in `docs/applications.md`, section 4, and
  its weak points in section 7 there. The threats and the numbers above
  were not counted again for it.
- **The services themselves**: the hosting service, the database and
  account service and the service that holds the code, with their own
  consoles and accounts. Three settings of the account service matter here
  and were not read: how long it keeps a session, its own limits on
  requests, and which addresses it accepts for the link in the reset
  e-mail.
- **The permissions of the tables as they are in the live project.** The
  script that creates the tables gives none, and a server test checks one
  file store. The older script that should read the permissions back
  (`npm run appwrite:verify`) is out of date: it looks at 4 of the 28
  tables and expects a setting of the file store that was removed later.
- **No penetration test, no scan with a tool, no second reviewer.** The
  measures were read in the code and are checked by the project's own
  tests. A test that the developer wrote can share the developer's blind
  spot.
- **Load.** Nobody measured what many requests at once do to the system or
  to the limits of the services.
- **People and things outside the system**: a key to a room, a person who
  talks the office into a new starting password, a stolen phone, the e-mail
  account of a user.
- **The server tests do not run on every push.** Only the unit tests do.
  The server tests are run by hand against the live project
  (`docs/limitations.md`).
- The Lithuanian texts and the use with a keyboard or a screen reader are
  not part of this document.
