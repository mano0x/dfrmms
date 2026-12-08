# Incidents (FR-WAR-15, FR-WAR-16, FR-WAR-17)

Written on 2026-12-08. Group D of the owner's order of 2026-12-07, item 13.
Decision D101.

## 1. What the owner asked for

"Incidents: the warden records what happened, with room, students and
action taken. The student concerned can read it and reply."

## 2. What an incident is

A short record that the warden of a dormitory writes after something
happened: the room, the students it concerns, the day, what happened and
the action taken. **An incident is never changed and never deleted**, and
neither is a reply. What is written stays as it was written.

## 3. The warden's part (FR-WAR-15)

The page "Incidents" (`/warden/incidents`), a tab of the warden.

- **"Record an incident":** the room (only rooms of the warden's own
  dormitory where somebody lives today), the students concerned (the
  students who live in that room today, each with a tick box), the day
  it happened (today or at most 30 days back), "What happened" (10 to
  1000 characters) and "Action taken" (3 to 500 characters).
- The page says before the text is written: "The students you choose
  read this text. Write facts, and do not name other people."
- The button asks first: "Record this incident for room …? Students
  concerned: …", and says that it cannot be changed or deleted
  afterwards and that the students are told.
- **"Recorded incidents":** the newest 50 of the dormitory, each with
  the place, the day, the students' names, both texts, who recorded it
  and when, and below it the replies of the students with their names.

## 4. The student's part (FR-WAR-16)

The page "Incidents" (`/student/incidents`). It has no tab of its own:
the student opens it from the notice, or with "Open incidents" on "My
profile".

- The incidents that name this student: the place, the day, what
  happened, the action taken, and when it was recorded.
- When other students are named too, the student reads **how many, not
  who**: "Other students are named too: … You do not see who."
- **"Reply to the warden"**: 2 to 500 characters, at most three replies
  to one incident. The button asks first and says that the reply cannot
  be changed or taken back.
- The student reads their own replies only, never a reply of another
  student.

## 5. Rules on the server

| Rule | Where |
|---|---|
| Only a warden who has a dormitory reads the page and records; everybody else is refused (403) | `canRecordIncident` in `lib/incidents.ts`; `requireCaller` in `app/api/incidents/route.ts` |
| The dormitory is the warden's own, read from the server's record for every request. The room must be a room of that dormitory; any other is "not found" (404) | `recordIncident` in `lib/server/incidents.ts`; `dormitoryPeople` in `lib/server/dormitory-people.ts` |
| The students are chosen by the IDs of their stays in that room, never by account IDs. A stay of another room, or one that is not of today, is refused (409) | `incidentInputSchema`; `recordIncident` |
| The day is not in the future and at most 30 days back | `happenedOnProblem` |
| At most 30 incidents of one warden in an hour (429); the refusal is logged | `recordLimitProblem`; `oneAtATime("incident", wardenId)` |
| The incident, its line in the security event log and the notices to the students are one transaction | `inTransaction` in `recordIncident` |
| A warden reads only the incidents of their own dormitory | `incidentBoard` (the query, and the same filter once more on the result) |
| Only a student reads their incidents, and only those that name them. The database finds the ID as a part of a text; the exact check on the server decides | `canReadOwnIncidents`, `isConcerned`; `myIncidents` |
| An incident that does not name the caller is answered like one that does not exist (404) | `replyToIncident` |
| At most 3 replies of one student to one incident (429); the refusal is logged | `replyProblem`; `oneAtATime("incident-reply", studentId)` |
| There is no address that changes or deletes an incident or a reply | `app/api/incidents/` has `GET` and `POST` only |
| Every request body is checked by a Zod schema with length limits | `incidentInputSchema`, `incidentReplySchema` |

Addresses: `GET /api/incidents` and `POST /api/incidents` (warden),
`GET /api/incidents/mine` (student), `POST /api/incidents/<id>/reply`
(student).

## 6. What each person is sent

| Who | Gets | Does not get |
|---|---|---|
| The wardens of the dormitory | every incident of that dormitory with the students' names, both texts, the name of the warden who recorded it, and every reply with the student's name | any account ID or e-mail address; any incident of another dormitory |
| A student who is named | the incident: place, day, both texts; how many others are named; their own replies; how many replies are left | who else is named; who recorded it; the replies of others; any account ID |
| Everybody else, also the administrator | nothing | |

**Notices:** each student concerned is told "The warden recorded an
incident. It concerns you. Open it to read it and to reply." The wardens
of the dormitory are told "A student replied to an incident" with the
place. **No notice holds what happened, the reply or a name.**

**The security event log:** `incident-recorded` ("Incident recorded for
…; students concerned: 2.") and `incident-replied`, with the place. Never
what happened, never a reply, never a name.

## 7. Data

Two new tables, added on 2026-12-08 with the owner's approval. Neither
grants a permission to anybody.

`incidents` (never changed):

| What | Column | Who reads it |
|------|--------|--------------|
| The dormitory and the room, and both in words | `dormitoryId`, `roomId`, `place` | The wardens of the dormitory; the students named (the place) |
| **The students concerned** (account IDs, taken by the server from the stays) | `studentIds` | The server. The wardens get the names; a student gets a number |
| The day it happened | `happenedOn` | The wardens; the students named |
| **What happened**, as the warden wrote it | `what` | The wardens; the students named |
| **The action taken** | `action` | The wardens; the students named |
| The warden who recorded it | `createdById` | The server; the wardens get the name |

`incident_replies` (only added to):

| What | Column | Who reads it |
|------|--------|--------------|
| The incident | `incidentId` | The server |
| The student who wrote it | `studentId` | The server; the wardens get the name |
| **The reply**, as the student wrote it | `text` | The wardens of the dormitory; the student who wrote it |

**This is the most sensitive data of the system**: a free text about what
a named person did. The page warns the warden to write facts and not to
name other people, but **the system cannot check what a person writes**.
How long incidents are kept is **not decided**: the retention job does
not touch these tables, and nothing removes an incident when a student
moves out (`docs/personal-data.md`).

## 8. Tests

**Unit tests:** `tests/unit/incidents.test.ts`, 15 tests (FR-WAR-15: 7,
FR-WAR-16: 6, FR-WAR-17: 1, FR-UX-04: 1).

**Server tests:** `tests/api/incidents.test.ts`, 9 tests (FR-WAR-15: 3,
FR-WAR-16: 5, FR-WAR-17: 1), run on 2026-12-08 through the local server
against the live project, test accounts as callers: **9 of 9** in the
first run. In the run of all server tests on the same day (39 files, 756 tests; `docs/limitations.md`, section 1.1) the file passed again: 9 of 9.

What the run did with real records: the test warden recorded one incident
for room 412 of Dormitory A, where the fourth test student lives alone;
that student read it and replied three times (the fourth reply was
refused with 429 and logged); the warden read the reply with the name. A
room of Dormitory B was "not found" for the warden of Dormitory A, and a
stay of another room could not be named. **No real student was named in
any incident, so no real student was told.**

To check what a student gets who is named together with others, the file
wrote two more incidents itself with the server key: one that names two
test students, and one that names a made-up account whose ID only begins
like a test student's. The first test student got the first one with
"others: 1" and no name, and did not get the second. Afterwards the
incidents, the replies, the notices of the run and the log lines of the
run were removed.

**Browser:** on 2026-12-08, the same way as for the guests (`docs/guests.md`, section 8), signed in as the test warden and as the fourth test student. No incident was saved. Seen: the warden's tab "Incidents" with the form "Record an incident" and the empty list "Recorded incidents"; the button "Record incident" is disabled while the form is empty; the day field takes the last 30 days and is not filled in beforehand; for room 412 only the fourth test student is offered; the two counters under the texts; the sentence "The students you choose read this text. Write facts, and do not name other people."; the question "Record this incident for room 412? Students concerned: 1." with "It cannot be changed or deleted afterwards. The students concerned are told.", closed with "Cancel", after which the list was still empty. The student: the card "Incidents" on "My profile" with the link "Open incidents", and the page with "The warden has recorded no incident about you." and "Back to My profile". No page scrolled sideways at 1280 px or at 360 px and the console showed no error. In Lithuanian only the title of the two pages ("Įvykiai") and the width at 360 px were checked. **Not seen in a browser:** a recorded incident in either list, the student's reply and its question, and the reply as the warden reads it (no incident existed, and none was made).

## 9. Limitations and not implemented

- **What is written cannot be checked.** A warden can write something
  wrong or unfair, and it cannot be corrected: an incident is never
  changed. The student's way is the reply.
- **Nobody above the warden reads incidents.** The administrator sees
  none. A student who disagrees with an incident has no place in the
  system to complain to the office.
- **The live project has no real warden.** The only warden account is a
  test account, for Dormitory A.
- The warden cannot answer a reply inside the system.
- Only students who live in the room today can be named. An incident
  about a student who has moved out, or about a guest, cannot name them.
- One room for one incident. A corridor, a kitchen or the yard cannot be
  chosen.
- No kinds of incident, no degree of seriousness, no counting of
  incidents per student, and no consequence in the system.
- No photographs and no files.
- The students concerned are kept as account IDs in one text of 400
  characters. That is enough for 12 students with IDs as the account
  service makes them (20 characters); with IDs of the longest length
  (36) it is not, and the incident would not be saved.
- The warden's list shows the newest 50 incidents; there is no search.
- How long incidents and replies are kept is not decided, and no job
  removes them.
- No e-mail and no text message: the notices are inside the system only.
- The Lithuanian text is an unchecked draft.

## How it works in ten lines

1. The warden opens "Incidents" and chooses a room of the dormitory.
2. The page lists the students who live in that room today.
3. The warden ticks the students, gives the day and writes two texts.
4. The button asks first: nothing can be changed afterwards.
5. The server checks the dormitory, the room, the stays and the limit.
6. It stores the incident, a log line and one notice for each student.
7. A student opens the notice, or "Open incidents" on "My profile".
8. The student reads the incident, and how many others are named.
9. The student can reply up to three times; the wardens are told.
10. The warden reads the replies under the incident, with the names.

## Questions a reviewer may ask

**Can a student see who else is named?** No. The answer of the server
holds a number, not names and not IDs. A server test checks that the text
of the answer contains no other student's name or ID.

**Can a student read an incident of somebody else by guessing its
address?** No. There is no address that returns one incident. The list
holds only incidents that name the caller, and a reply to an incident
that does not name the caller is answered with "not found".

**The students are stored as IDs in one text. Can one ID match
another?** The database search finds an ID also inside a longer ID. The
server therefore checks every row again with an exact comparison before
it sends anything. A server test names an account whose ID begins like a
test student's and shows that this student does not get the incident.

**Why can an incident not be corrected?** So that nobody can change
afterwards what a student was told and replied to. The price is that a
mistake stays. The warden can record a second incident that says so.

**Why does the office not see incidents?** The owner's order gives
incidents to the warden and the student concerned. Whether the office
should read them is a question for the dormitory; it is written down as
not built.
