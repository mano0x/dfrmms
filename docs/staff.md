# Staff

Fast mode, section 4 (`docs/fast-mode.md`). Written on 2026-12-02.
Requirements FR-STF-01 to FR-STF-05. Decision D80. Prototype pictures:
`parked-phase6-staff` and `parked-phase6-staff-on-leave` in
`docs/prototype/admin`.

**State on 2026-12-02:** built, unit-tested, in the database and
server-tested. On the branch, not on the live site.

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
- The cleaner is not in the list: that role comes with the Cleaning
  section.
- The Lithuanian text is an unchecked draft.
- Left out on purpose: see `docs/later.md`, section 4.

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
