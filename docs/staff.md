# Staff

Fast mode, section 4 (`docs/fast-mode.md`). Written on 2026-12-02.
Requirements FR-STF-01 to FR-STF-05. Decision D80. Prototype pictures:
`parked-phase6-staff` and `parked-phase6-staff-on-leave` in
`docs/prototype/admin`.

**State on 2026-12-02:** built, unit-tested, in the database and
server-tested. On the live site since 2026-12-02.

**Added on 2026-12-08 (Group E of the owner's order of 2026-12-07, items
15, 17 and 19):** the cleaners in the list, the trades of a technician,
editing and closing a staff account, and "give all work to somebody
else". Requirements FR-STF-06 to FR-STF-10, decisions D102 to D104,
section 8 below. On the live site since the evening of 2026-12-09; not tried there.

## 1. What the owner asked for

"Staff: list by role, dormitory, open jobs, 'on leave'. A person on leave
gets no new work." The simplest version that really works; extras go into
`docs/later.md`.

## 2. The list (FR-STF-01, FR-STF-02)

The page "Staff" (`/admin/staff`) is for administrators only. It lists the
technicians and the wardens: technicians first, then wardens, by name.

| Column | What it shows |
|---|---|
| Name | The person's present name |
| Role and work | "Technician: plumbing" (the kind of work typed for the account), or "Warden: checks new reports" |
| Covers | A warden: the one dormitory they run. A technician: all dormitories |
| Open tasks | A technician: the reports assigned to them that wait for the visit or are in progress. A warden: the new reports of their dormitory that are not checked yet |
| Availability | "Available" or "On leave" |

Clicking a name shows the person in a panel beside the list (on a narrow
screen: over the page): e-mail, what they cover, open tasks, availability,
and "Current work": the five most urgent open tasks as short lines (title,
place, status, urgency), without the name of any student.

The server counts everything (`listStaff` in `lib/server/staff.ts`). It
sends no telephone number and nothing about the sign-in account.

"+ Add staff member" opens the page "Users", which already makes accounts
for technicians and wardens.

## 3. On leave (FR-STF-03)

"Mark as on leave" and "Mark as available" are in the panel. Each first
asks, and the question says what it means.

- Only an administrator can do it, and only for a warden or a technician.
  Who the person is and which role they hold come from the server's own
  records (the profile row and the label on the sign-in account). Anybody
  else is "not found".
- The mark is one value on the profile: since when the person is on leave
  (`users.onLeaveAt`). Empty means available.
- The mark, an entry in the security event log (who did it, for whom) and
  a notification for the person are saved in one transaction.
- Doing it twice changes nothing and writes nothing.
- Limit: 30 changes an hour for one administrator
  (`staffLeaveChangesPerHour` in the settings file).
- Leave does not close the account. The person still signs in and sees
  their work.

## 4. No new work (FR-STF-04)

A report cannot be assigned to a technician who is on leave. The rule is
`assignOnLeaveProblem` in `lib/staff.ts`, and the server applies it when a
report is assigned (`assignTechnician` in `lib/server/reports.ts`): the
answer is "This technician is on leave. Choose somebody else, or mark them
as available first."

- In "Assign to" of the reports queue the technician is shown as "Name ·
  on leave" and cannot be chosen.
- Work a technician already has stays with them. Nothing is moved by
  itself: the administrator gives each report to somebody else in the
  reports queue. The panel says so and has a link to the queue.
- Taking a report away from a technician is always possible.
- A warden is not assigned work, so for a warden the mark is shown and
  nothing else changes. New reports of the dormitory can be assigned
  without the warden's check, as always.

## 5. Data

| What | Where | Who reads it |
|------|-------|--------------|
| Since when a warden or a technician is on leave | `users.onLeaveAt` (new, added on 2026-12-02) | Administrators |
| Who marked whom, and when | `security_events`, type `staff-leave` (no new column) | Administrators |
| The notice to the person | `notifications` | The person |

That somebody is on leave is personal data about a member of staff. The
system stores no reason for the leave and no end date.

**The database step.** `npm run appwrite:check` showed 299 present and 1
missing (the column). The owner saw it with the project ID and answered
"Yes, add it". After `npm run appwrite:setup`: 300 present, 0 missing. All
17 profiles carry the new column, empty on each; a fingerprint over every
other stored value of the profiles and over their last-changed times was
the same before and after.

## 6. Tests

**Unit tests:** `tests/unit/staff.test.ts`, 16 tests, titles FR-STF-01 to
05. `npm test` on 2026-12-02: **901 of 901 in 36 files**; lint, types and
build pass. Two older unit tests listed Staff among the sections that are
not built; they were updated (four are left).

**Server tests:** `tests/api/staff.test.ts`, 9 tests, run on 2026-12-02 at the end of the section with the older file `reports.test.ts` (assigning a report), local development server, live project, test accounts only. **The 9 Staff tests passed in the first run.** In that run the 24 tests of `reports.test.ts` passed too, but the test program itself then crashed while it was ending (Windows error 0xC0000409), before the file's own clean-up; the file is not counted as passed for that run. It was run again on its own: **24 of 24** (88 s), nothing left behind. The crashed run had left 9 entries in the security log and 4 notifications "New fault report"; they were listed first (all written by test accounts in those three minutes) and then removed. After that the project read back the same as before the runs. The test staff were put back to "available".

**Browser:** opened on 2026-12-02, signed in as the test administrator,
with the real staff of the live project (read only): the list of four
people, the panel with the current work of one technician, and the
question for "Mark as on leave", answered with "Cancel". Nothing was
changed there. Not seen in a browser: a person on leave, the band, "Name ·
on leave" in "Assign to", Lithuanian, a phone.

## 7. Limitations and not implemented

- Nobody has marked a real person as on leave yet.
- Leave has no reason, no start in the future and no end date. The
  administrator marks it when it starts and takes it away when it ends.
- Work a person on leave already has is not moved by itself.
- For a warden the mark changes nothing but what the page shows.
- The page has no search and no filter; it lists everybody.
- (Until 2026-12-08 the cleaner was not in the list. Since Group E it
  is: section 8.)
- The Lithuanian text is an unchecked draft.
- Left out on purpose: see `docs/later.md`, section 4.

## 8. Group E: cleaners, trades, editing, closing, all work to somebody else

Added on 2026-12-08. What the owner asked for: "'Assign to' offers only
technicians of the right trade" (item 15), "Closing and editing a staff
account in the application" (item 17), "Staff: cleaners in the list,
reassign all open work in one click" (item 19).

### 8.1 Cleaners in the list (FR-STF-09)

The list now holds technicians, then wardens, then cleaners. A cleaner's
number is the cleaning areas in use that are theirs, counted by the
server. A cleaner has no leave and no reports of their own.

### 8.2 Trades (FR-STF-06)

A trade is a category of fault. The administrator ticks, in "Edit the
account", the kinds of fault a technician repairs. **With none ticked the
technician repairs every kind**, so nothing changes for the accounts that
exist.

- "Assign to" in the reports queue offers only the technicians whose
  account is open and whose trades hold the category of the report. The
  technician the report already has is always in the list.
- The server refuses a technician of the wrong trade and a closed
  account (409), also when a request is sent without the page.
- This is a part of requirement FR-21 of the first list. The system
  narrows the choice; it proposes no single technician.

### 8.3 Editing an account (FR-STF-07)

"Edit the account" in the panel of a person: the name (2 to 80
characters); for a warden the dormitory; for a technician the trades. The
page asks first.

- Only an administrator; only a technician, a warden or a cleaner; never
  the administrator's own account. A student or an administrator as the
  target is "not found".
- Only what belongs to the role is written, whatever the request holds.
  The role and the e-mail address are never changed here.
- The name is on the sign-in account. It is written first and put back
  if the record cannot be written.
- The record, the log entry and the notice to the person are one
  transaction. The log and the notice name the parts that changed
  ("name", "dormitory", "trades"), never a value and never the
  administrator.
- At most 30 changes of staff accounts an hour for one administrator
  (edit, close, open again, give work away), counted apart from the
  Students page.

### 8.4 Closing an account (FR-STF-08)

"Close the account" in the panel, with a reason of 3 to 200 characters, after a
question. A closed account cannot sign in and loses its sessions.
**Nothing is deleted**: the profile keeps when, by whom and why, and the
list shows the account as "Closed". "Open the account again" needs no
reason.

A technician with unfinished jobs and a cleaner with areas **cannot be
closed** until that work is given to somebody else (409), so that no job
is left with a person who cannot sign in.

### 8.5 Give all work to somebody else (FR-STF-10)

One button in the panel of a technician or a cleaner. The page offers
only people of the same role with an open account who are not on leave,
and asks first.

- A technician: every unfinished job moves exactly as when it is
  assigned by hand in the queue (a line in the history, the notices, a
  void visit code). **A job of a kind the other technician does not
  repair stays**, and the answer says how many moved and how many
  stayed.
- A cleaner: all areas move in one transaction, with the log entry and
  one notice for the cleaner who gets them.
- The log says how many moved and how many stayed, never a name.
- One person's work at a time, so two presses never move the same work
  twice.

### 8.6 Rules on the server

| Rule | Where |
|---|---|
| Every action is for administrators, from this site | `PATCH /api/staff/<id>`: `requireCaller(request, ["admin"])`; `requireAdmin` in each function |
| Who the person is and which role they hold come from the server's records | `staffTarget` in `lib/server/staff.ts` |
| What an edit writes, by role | `editedFields`, `staffEditSchema` in `lib/staff.ts` |
| Wrong trade or closed account at "Assign to" | `assignTradeProblem`; `assignTechnician` in `lib/server/reports.ts` |
| No closing while work is open | `closeWorkProblem` |
| Who can take the work | `reassignProblem`, `splitByTrade` |
| The hourly limit | `staffLimitProblem`, `staffAccountChangesPerHour` in `lib/settings.ts` |

The body names one action: `edit`, `close` or `reassign` (and `leave`
from before).

### 8.7 Data

One new column in the table `users`, `trades` (the names of the
categories with commas between them, or empty), added on 2026-12-08 with
the owner's approval. Closing uses the three columns that a suspended
student already has (`suspendedAt`, `suspendedById`, `suspendedReason`).
One new type of security event, `work-reassigned`.

**Personal data:** the reason for closing is free text about one member
of staff. It is shown to administrators on the Staff page and is in the
log entry of the closing.

### 8.8 Tests

**Unit tests:** `tests/unit/staff-accounts.test.ts`, 23 tests
(FR-STF-06: 4, FR-STF-07: 7, FR-STF-08: 4, FR-STF-09: 2, FR-STF-10: 6).
`tests/unit/staff.test.ts` was **changed on purpose** with dated
comments (the list has three roles; a line holds the trades and whether
the account is closed).

**Server tests:** `tests/api/staff-accounts.test.ts`, 10 tests
(FR-STF-06: 1, FR-STF-07: 3, FR-STF-08: 3, FR-STF-09: 1, FR-STF-10: 2),
run on 2026-12-08 through the local server against the live project:
**10 of 10** in the first run. Only test accounts were changed: the
second test technician got trades, a new name for some seconds, was
closed (its session ended and a new sign-in was refused) and opened
again; the first test technician got one trade for one step. Both were
put back afterwards: no trades, their own names, open accounts. One job
of a test student was given from the second to the first test technician
and taken back. One older server test was **changed on purpose**:
`tests/api/staff.test.ts`, FR-STF-01 (three roles, thirteen fields of a
line).

**Not run by a test:** giving away the areas of a cleaner (there is one
test cleaner, and nobody to give them to), and giving away the work of
the first test technician (it holds a report that no test made).

**Browser:** looked at on 2026-12-09, on the local server, with a browser without a window (Edge, driven by a script) and test accounts; every question was closed with "Cancel", and the only request that was not a read was the sign-out. The Staff page of the test administrator listed the test cleaner. For the second test technician the panel showed the row "Repairs: Every kind of fault" and the buttons "Edit the account" and "Close the account". The question "Change the account of Test Technician Two?" showed nine ticks for the kinds of fault and the sentence that the role and the e-mail address cannot be changed here. The question "Close the account of Test Technician Two?" said that the person is signed out and that nothing is deleted; "Yes, close" could not be pressed without a reason. Both were closed with "Cancel". **Not seen:** "Give all work to somebody else" (this technician had no work, so the button was not shown), a closed account in the list, and the hint under "Assign to" that only technicians of the right trade are offered (it was not on the report that was opened in the queue).

### 8.9 Limitations

- A trade is a category of fault, not a skill of its own: there is no
  "certified electrician".
- Closing a warden's account leaves the dormitory without a warden; the
  page does not warn about that.
- A closed account keeps its name in old reports and histories.
- Giving work away moves everything that fits. There is no way to choose
  some jobs here; that is done in the queue, one by one.
- The areas of a cleaner were never given away on the live project.
- The Lithuanian text is an unchecked draft.

## How it works in ten lines

1. Only an administrator opens "Staff".
2. The server lists technicians and wardens and counts their open tasks.
3. A technician's tasks are the reports assigned to them that are not
   repaired yet.
4. A warden's tasks are the new reports of their dormitory that are not
   checked.
5. "Mark as on leave" first asks.
6. The server reads who the person is from its own records.
7. It saves the mark, a log entry and a notice to the person together.
8. A report cannot be assigned to a technician on leave; the server
   refuses it.
9. Work they already have stays with them until the office moves it.
10. Leave does not close the account.

## Questions a reviewer may ask

**Can somebody mark themself, or an administrator, as on leave?** No. The
address lets in administrators only, and the target must be a warden or a
technician by the label on the sign-in account.

**What stops the page from being bypassed?** The rule is on the server.
Assigning a report to a technician on leave is refused there, also when the
request does not come from the page.

**Why is the present work not moved automatically?** The system cannot
know who should take each job. A wrong automatic move would send a
technician to a room without anybody having decided it.

**Why no reason for the leave?** It could be health data. The system needs
to know only that no new work should be given.

**What was not tested?** No real person was marked. The browser check read
the real list and cancelled the question.
