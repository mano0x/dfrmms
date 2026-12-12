# Community roles (FR-P-01 to FR-P-04)

One of the rows that were "Partly" until 11 December 2026 (`docs/partly-plan.md`,
item 3; decision D130). Built on the branch `dfrmms-upgrade`. Published on 12 December 2026.

## 1. What it does

- A student who lives in a dormitory asks for one of three roles on "My
  profile": event organiser, floor representative or council member. After a
  question. Every administrator is told.
- A role that the student holds or has already asked for cannot be asked for
  again. At most 3 requests in 30 days.
- On "Student events" (`/admin/student-events`) an administrator approves or
  refuses a request, and ends a role that is held. Each once, after a
  question. A refusal and an ending need a reason of 10 to 300 characters,
  which the student reads. The student is told.
- **Only the event organiser changes what a student can do:** an event they
  propose is published at once (D7). The staff who answer proposals are told
  and can still cancel it with a reason. The other two roles are a mark.
- After the role ends, the student's events wait for a review again.

## 2. Rules on the server

- Pure rules: `lib/community-roles.ts`. Server: `lib/server/community-roles.ts`.
  Routes: `app/api/community-roles` (GET administrators, POST students),
  `app/api/community-roles/mine` (GET, students),
  `app/api/community-roles/[id]` (PATCH, administrators). Pages:
  `components/CommunityRoles.tsx` on `/student/profile` and on
  `/admin/student-events`.
- The student is the caller of the session. The request holds the role and
  nothing else (the schema is strict); a state or a student in the body is
  refused.
- Whether a student is an organiser is read from the table when an event is
  proposed (`isEventOrganiser`), never from the request.
- Asking and deciding each run one at a time for one student or one request,
  so two requests sent together cannot both pass.
- The change, its line in the security event log and the notifications are
  one transaction. Nothing is deleted.

## 3. Data

Table `community_roles` (added on 11 December 2026 with the owner's word):
the student's account ID, the role, the state (asked, approved, refused,
ended), the reason, when it was decided and ended, and by which
administrator. No permissions are granted to anyone. The log lines
`community-role-asked` and `community-role-decided` name the role, never the
reason. How long the rows are kept is not decided.

## 4. Tests

- `tests/unit/community-roles.test.ts`: 12 tests (FR-P-01 to FR-P-04).
- `tests/api/partly.test.ts`: 4 tests about the roles, with the test
  accounts, on 11 December 2026 (12 of 12 in the file; the row counts of all
  44 tables the same before and after).
- Not opened in a browser.

## 5. Limitations and not implemented

- Other students do not see who holds a role.
- Floor representative and council member open no page and give no right.
- The office cannot give a role without a request, and a role has no end date.
- The notices are in English only. The Lithuanian and Russian words of the
  pages are unchecked drafts.

## How it works in ten lines

1. The student presses "Ask for this role" on "My profile".
2. The server checks: a student, with a room, not already asked or held, under the limit.
3. One row is written with the state "asked"; every administrator is told.
4. The administrator opens "Student events" and sees the requests that wait first.
5. "Approve" sets the state "approved"; "Refuse" needs a reason.
6. The student is told and reads the state, and the reason, on "My profile".
7. When a student proposes an event, the server reads their roles.
8. An approved event organiser: the event is stored as published.
9. Everybody else: the event waits for the warden or the administrator.
10. "End the role" needs a reason; afterwards the student's events wait again.

## Questions a reviewer may ask

- **Can a student make themselves an organiser?** No. The request holds only
  the name of a role; the state is written by the server and changed only by
  an administrator.
- **Why does only one role do something?** The owner's plan (D7) gives the
  organiser one right. The other two were asked for as roles without a task
  in the system; they are a record that the office can see.
- **What if an organiser publishes something wrong?** The staff who answer
  proposals are told at once and can cancel the event with a reason; an
  administrator can end the role.
