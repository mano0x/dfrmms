# Cleaning

Fast mode, section 7 (`docs/fast-mode.md`). Written on 2026-12-02.
Requirements FR-CLN-01 to FR-CLN-07. Decision D84. Prototype picture:
`parked-phase8-cleaning` in `docs/prototype/admin`.

**State on 2026-12-02:** built, unit-tested, in the database (two empty
tables) and server-tested. On the live site since 2026-12-02. No real
area and no real cleaner exist yet.

## 1. What the owner asked for

"Cleaning: areas, weekly schedule, today's rounds. The cleaner marks a
round done, or 'could not clean', which creates a fault report." The
simplest version that really works; extras go into `docs/later.md`.

## 2. The cleaner, a fifth role (FR-CLN-01)

"The cleaner marks a round" needs somebody who signs in as a cleaner. So
the system has a fifth role, `cleaner`, beside student, technician,
administrator and warden.

- It is a label on the sign-in account, like every role. An administrator
  makes a cleaner's account on the page "Users".
- A cleaner's first page is "My rounds" (`/cleaner`). They also have the
  pages every signed-in person has (notifications, help, their password).
  The Help page has five questions for the cleaner since 2026-12-04; before
  that day it had none and would have shown the names of the missing texts.
- Every other page sends them back to "My rounds", and every other
  address answers "no permission": each address names the roles it lets
  in, and the cleaner is in none of the older ones.

## 3. Areas and the weekly schedule (FR-CLN-02, FR-CLN-03)

The administrator's page "Cleaning" (`/admin/cleaning`) has "+ Add area".

| Field | Rule |
|---|---|
| Dormitory | One from the server's list. Not changed afterwards |
| Kind of area | Corridor, kitchen, bathroom, laundry room, common room, stairwell, outdoor area, shared area: the same list as the shared areas of a fault report. Not changed afterwards |
| Name | Up to 60 characters, for example "floor 2". May be empty |
| Days | At least one day of the week |
| Planned time | A time on the dormitory's clock |
| Cleaner | An account that holds the cleaner's role, or nobody yet |

The weekly schedule is these areas with their days. "Edit" changes the
name, the days, the time and the cleaner. "Remove" asks for a reason (3
to 200 characters); the area leaves the schedule and stays in the
database with who removed it, when and why. Each of the three first asks.

Every change of an area is written to the security event log in the same
transaction (type `cleaning-area-changed`). Limit: 60 changes an hour for
one administrator.

## 4. Today's rounds (FR-CLN-04)

A round is one area on one day. An area has a round on every day of its
schedule.

| State | When |
|---|---|
| Due | Not marked, and not yet an hour past its planned time |
| Late | Not marked one hour after its planned time (`cleaningLateMinutes` in the settings file) |
| Cleaned | The cleaner marked it done |
| Could not clean | The cleaner marked it so, with a reason |

A round is stored only when it is marked. "Due" and "late" follow from
the schedule and the clock each time the page is read.

The administrator's page shows four numbers (cleaned today, still due,
late, could not clean) and the table of today's rounds, all dormitories,
in the order of the planned times. The administrator does not mark
rounds.

## 5. The cleaner's page (FR-CLN-05)

"My rounds" is made for a phone. It lists today's rounds of the areas
that are this cleaner's, with "Mark done" and "Could not clean".

- The server sends only the cleaner's own rounds. Whose they are comes
  from the session.
- Only the cleaner of an area marks its round, on a day of its schedule,
  and once. A mark is never changed or removed.
- The stored mark is named by the area and the day
  (`roundRowId` in `lib/cleaning.ts`), so the database cannot hold two
  marks of one round.
- An area of another cleaner, and an area without a cleaner, are answered
  with "Round not found".
- Limit: 60 marks an hour for one cleaner.

## 6. "Could not clean" (FR-CLN-06)

The cleaner chooses what is wrong (the categories of a fault report) and
writes what happened (5 to 300 characters). The server then writes, in
one transaction:

1. the mark of the round, with the reason;
2. a fault report "Could not clean: Bathroom, floor 2" about that shared
   area of that dormitory, with the reason as its description;
3. the first line of the report's history, and the notice to the
   administrators about a new report.

The place of the report comes from the stored area, never from the
request. The sender of the report is the cleaner. The report is then in
the reports queue like any other report.

## 7. Data

Two new tables, added on 2026-12-02.

| What | Where | Who reads it |
|------|-------|--------------|
| An area: dormitory, kind, name, days, planned time | `cleaning_areas` | Administrators; the cleaner of the area |
| The cleaner of an area | `cleaning_areas.cleanerId` | Administrators (as a name) |
| Who added an area; who removed it, when and why | `cleaning_areas` (`createdById`, `removedAt`, `removedById`, `removeReason`) | The server only |
| A mark: which area, which day, done or not, the reason, who marked it and when | `cleaning_rounds` | Administrators (state, time, reason, the cleaner's name); the cleaner (their own) |
| The fault report of "could not clean" | `fault_reports`, with the cleaner as sender | As for every fault report |

A mark says that a named member of staff was at a place at a time. That
is personal data about the cleaner. The tables grant no permission to
anybody; only the server reads and writes them.

**The database step.** `npm run appwrite:check` showed 313 present and 6
missing lines: the value "cleaner" in the list columns `users.role` and
`status_log.actorRole`, and the two tables with their columns and
indexes. With the list the owner was asked for one test account, "Test
Cleaner". The owner answered "Yes, add them". `npm run appwrite:setup`
created the two values, the two tables, 19 columns and 4 indexes, and
nothing else; check afterwards: 338 present, 0 missing. The test account
was added with the script's `--add-missing`, which leaves existing
accounts as they are. Read back: both tables empty and without
permissions; the 17 profiles that existed and the 7 history lines have
the same fingerprints as before.

## 8. Tests

**Unit tests:** `tests/unit/cleaning.test.ts` (17 tests, the rules) and
`tests/unit/cleaning-pages.test.ts` (15 tests, the role, the server
part, the addresses, the two pages, the words and the set-up script),
titles FR-CLN-01 to 07. `npm test` on 2026-12-02: **989 of 989 in 42
files**; lint, types and build pass. Six older unit tests said that
there are four roles, that "cleaner" is not a role, and which sections
are not built; they were updated on purpose, each with a comment.

**Server tests:** `tests/api/cleaning.test.ts`, 10 tests, run on 2026-12-02 at the end of the section together with the older files `roles.test.ts` (26 tests) and `reports.test.ts` (24 tests), whose code this section touches; local development server, live project, test accounts only. **60 of 60 in one run, 250 s.** The test administrator added four areas; the test cleaner marked one round done and one as "could not clean", which created a fault report; every refusal was tried for each role. Afterwards the areas, the marks, the report with its history, the notices and the log entries of the run were removed with the server key. Read back after the run, the same as before it: both cleaning tables empty, 18 profiles and 7 history lines with the same fingerprints, 6 reports, 2 notifications, 75 security events.

**Browser:** opened on 2026-12-02 on the local server.

- Signed in as the test administrator, with the real (empty) data: the
  four numbers, "No round is planned for today" and "No area yet". The
  form "New area" with its labelled fields and the seven days; filled
  with text marked SAMPLE; "Add area" pressed: the question appeared and
  was answered with "Cancel". A script in the page stopped every request
  that would change something; none was sent.
- **With a made-up board put into the page by a script:** four rounds in
  the four states, the weekly schedule, the question for "Remove" with
  its reason (cancelled), and the page at 360 px without sideways
  scrolling.
- Signed in as the test cleaner: "No rounds today" with the real data.
  **With made-up rounds put into the page by a script:** the four cards,
  the two buttons, the question for "Could not clean" with its two
  labelled fields (cancelled), 360 px. Then signed in as the test
  administrator again in the same step.
- **Not seen in a browser:** an area really added and a round really
  marked (the server tests did both), the option "Cleaner" on the Users
  page, Lithuanian, 1440 px.

## 9. Limitations and not implemented

- No real area and no real cleaner exist. The test cleaner is in the
  administrator's list of cleaners, as the test technicians are in
  "Assign to".
- The page shows today only. Marks of earlier days are stored, but there
  is no page for them.
- A round nobody marked leaves no row. That it was late can be seen on
  its day and not afterwards.
- An area without a cleaner can be marked by nobody. The administrator
  cannot mark a round or hand over a single round; they change the
  cleaner of the area.
- Cleaners are not on the Staff page and cannot be marked as on leave.
- The rest of the system treats the sender of a fault report as a
  resident. For a cleaner's report this means: the notices about its
  progress go to the cleaner, who has no page to open the report; the
  cleaner cannot confirm the repair, so the report closes by itself
  after seven days. How the reports queue shows such a report was not
  looked at in a browser.
- The title of the created report is in English only.
- The two hourly limits (60 changes, 60 marks) were checked by unit
  tests and not run on the server.
- Supplies, complaints of students and "students see it" from the
  prototype are not built.
- The Lithuanian text is an unchecked draft.
- Left out on purpose: see `docs/later.md`, section 7.

## How it works in ten lines

1. An administrator makes a cleaner's account on the Users page.
2. On "Cleaning" the administrator adds areas: dormitory, kind, days,
   time, cleaner.
3. An area has a round on each day of its schedule.
4. The cleaner opens "My rounds" and sees only their own rounds of today.
5. "Mark done" asks, then stores who cleaned and when.
6. "Could not clean" asks what is wrong and why.
7. The server then stores the mark and a fault report about the area,
   together.
8. A round is marked once; the database cannot hold a second mark.
9. An unmarked round is "due", and "late" an hour after its time.
10. Removing an area keeps the row and its marks.

## Questions a reviewer may ask

**Can a cleaner mark a colleague's round, or yesterday's?** No. The
server takes the cleaner from the session and the day from its own
clock. An area that is not theirs is "not found". The server tests try
both.

**What stops two marks of one round?** The stored mark is named by the
area and the day. A second row with that name is refused by the
database, and the server checks first, one request at a time.

**What if the report is written and the mark is not?** They are written
in one transaction: both or neither.

**Why a new role and not the technician's?** A cleaner must not see
fault reports, rooms or students. A role of its own opens only the
cleaner's page; every older address refuses it without any change.

**What was not tested?** The two hourly limits on the server, and the
cleaner's report in the reports queue in a browser.
