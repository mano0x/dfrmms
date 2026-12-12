# Data retention and anonymising a student who left

Group F of the owner's order of 2026-12-07, item 25. Written on 2026-12-09.

Requirements: FR-33, SEC-17, and three new ones:

| ID | What |
|---|---|
| FR-RET-01 | The retention rules and their periods are in one place |
| FR-RET-02 | The daily job applies the rules only when they are switched on, and logs what it did |
| FR-RET-03 | The administrator sees the rules and what is due |

## 1. Status: periods chosen by the owner, and switched off

- **The owner chose the periods on 2026-12-09.** Asked "Which retention
  periods should the system use?", the owner answered "Use your proposal"
  (D118). They are the developer's proposal, unchanged. **No dormitory
  confirmed them.** They are in the settings file (`retentionMonths` in
  `lib/settings.ts`) and stay named in `UNCONFIRMED_SETTINGS`, the list of
  values that no dormitory has confirmed.
- **Nothing is removed by default.** The setting `RETENTION_MODE` is empty.
  Empty means "report": the daily job counts and removes nothing.
- **The two new columns are in the database since 10 December 2026**
  (section 7). Outside the server tests, which use made-up students, nobody
  was anonymised: on 13 December 2026 no profile in the live project carried
  the mark. (Corrected on 13 December 2026: until then this line said that
  the columns were missing and that nobody could be anonymised.)

## 2. The rules

All rules are in one list: `RETENTION_RULES` in `lib/retention.ts`.
A table that is not in the list is kept without a limit.

| Rule | Table | Kept for | Counted from | Then |
|---|---|---|---|---|
| Lines of the security event log | `security_events` | 12 months | the moment the line was written | removed |
| Notifications, read or not | `notifications` | 6 months | the moment it was sent | removed |
| Applications for a room | `room_applications` | 6 months | the decision | removed |
| The same, never decided | `room_applications` | 12 months | the day it was sent | removed |
| Registered visits of guests | `guest_visits` | 12 months | the day of the visit | removed |
| A student who left | `users` | 12 months | the last day of the last stay | anonymised |

How a period is counted:

- In calendar months, in UTC. "31 March minus one month" is the last day of February.
- A row is due only when its whole period is over. At the exact end it is still kept.
- A day without a time (the day of a visit, the last day of a stay) counts as
  the end of that day. So nothing is due a day early.
- A row without a readable date is never due.

**Never removed by these rules:** fault reports with their history, messages
and photos; the stays; rent charges; key fees. When a student is anonymised
these rows stay, without the name.

## 3. The switch `RETENTION_MODE`

A setting of the server (`.env.example`). It is not a secret.

| Value | What the daily job does |
|---|---|
| `off` | Nothing. It does not even count. No line is written. |
| `report`, empty, or any other word | It counts what is due. It removes nothing. This is the default. |
| `on` | It removes what is due, up to the caps. |

Only the exact word `on` removes. A typing mistake counts as "report".

Caps for one run: at most 200 rows for each rule, and at most 10 students.
What is left waits for the next night.

## 4. The daily job

`runDailyJob` (`lib/server/jobs.ts`) does its own work first. Then it calls
`runRetention` (`lib/server/retention.ts`). What the job reports about
itself did not change.

For each rule the job:

1. counts what is due;
2. in mode "on" only: removes it, up to the cap. Each row is checked once
   more against the rule before it is deleted.

In "report" and in "on" the job writes **one line** to the security event
log, of the type `retention-run`. It holds the mode and two numbers for each
rule: due and removed. Example:

`Retention, mode "report". Due/removed (this mode removes nothing): log lines 12/0; notifications 40/0; applications 2/0; guest visits 5/0; former students 1/0.`

The line holds numbers only: no row, no name. A rule that fails does not
stop the other rules; the line then says "with an error" and has the
outcome "failed". A failure of the retention rules does not fail the daily job.

## 5. Anonymising a student who left

### What is written

Into the profile row (table `users`), exactly these columns
(`anonymisedFields` in `lib/retention.ts`):

| Column | New value |
|---|---|
| `name` | "Former resident" |
| `email` | `former-resident.<row ID>@anonymised.invalid` |
| `phoneEnc`, `emergencyEnc`, `studentNumber`, `university`, `bestVisitTime`, `dormitory`, `roomNumber`, `suspendedReason` | empty |
| `anonymisedAt` | the moment |
| `anonymisedById` | the administrator's account ID, or "retention-job" |

The address ends in `.invalid`. That ending is reserved, so it can never be
a person's address. The row ID makes it different for every student, as the
table requires.

Copies of the name in other tables:

- `fault_reports.studentName` of the student's reports: "Former resident";
- `status_log.actorName` of the lines the student wrote: "Former resident";
- `guest_visits.guestName` of the guests the student registered: "Guest".

Removed:

- the notifications sent to the student;
- the sign-in account, with its password and its sessions. The student can
  no longer sign in.

Kept: fault reports, history, messages, photos, stays, rent charges, key
fees, and the internal notes of the office.

One line is written to the security event log, of the type
`account-anonymised`. Its subject is the student's ID. It never holds the
old name or address.

### The order of the steps

1. the copies of the name;
2. the notifications;
3. the sign-in account;
4. in one transaction: the profile row and the log line.

The profile is marked only in the last step. If a run stops earlier, the
student still counts as "not anonymised", and the same steps can run again
without harm.

### Who can be anonymised

The rule is `anonymiseProblem` in `lib/retention.ts`:

- only a student;
- not twice;
- not while the student has a room, or is about to move in;
- not while a rent charge or a key fee is neither paid nor cancelled. The
  office must still be able to tell who owes the money.
- For the daily job also: the last stay ended at least 12 months ago. A
  student who never had a stay, or whose last stay has no last day, is left
  to the administrator.

### Two ways in

1. **The daily job**, by the rule, only in mode "on".
2. **The button "Anonymise this student"** on the administrator's page of a
   student. It works in every mode, because a person decides it, one
   student at a time. The button needs a reason of 10 to 200 characters,
   and the page asks "Anonymise ...?" first. The server checks again: the
   role (administrator only), the reason, and the rules above. One
   administrator can anonymise at most 10 students in an hour.

The reason is kept in the log after the name is gone. So the server refuses
a reason that holds a part of the student's name, the e-mail address or the
student ID.

## 6. What the administrator sees

- **The page "Data retention"** (`/admin/retention`). Read-only. It shows the
  words "The owner of the system chose these periods on 9 December 2026.
  The dormitory has not confirmed them.", the mode, each rule with
  its period, and how many rows are due now. The numbers come from
  `GET /api/retention` (administrators only). No row and no name is sent.
  The page counts in every mode, also in "off".
- **The student's page.** A box "Anonymise" says what is removed and what
  is kept. If it is not possible, the box says why. An anonymised student is
  shown as "Former resident", with the day, and without any action.
- **The page has no link in the menu "More" yet.** The list of that menu is
  fixed by an existing unit test (`tests/unit/roles.test.ts`). The page is
  reached from the box on a student's page, or by its address.

Routes:

| Route | Who | What |
|---|---|---|
| `GET /api/retention` | administrator | the rules, the mode, the numbers |
| `GET /api/students/[id]/anonymise` | administrator | done, possible, or why not |
| `POST /api/students/[id]/anonymise` | administrator | anonymise; body `{ reason }` |

## 7. Database additions (made on 10 December 2026)

Two columns in the table `users`, written into `scripts/appwrite-setup.mjs`:

| Column | Type |
|---|---|
| `anonymisedAt` | date and time |
| `anonymisedById` | text, 36 characters |

No new table, no new index, and no change to an existing column. The two
new types of log line need no change: the column `type` is a text.

## 8. How to switch it on

1. The periods: chosen by the owner on 2026-12-09 (done). A dormitory that
   uses the system confirms them, or changes them in `lib/settings.ts`.
2. The two columns: in the database since 10 December 2026 (done).
3. Run the server tests (`tests/api/retention.test.ts`) against the test
   project with the mode "on". With the setting empty they passed on 11 and
   12 December 2026 against the live database (section 10); the mode "on"
   was never run against a real database.
4. Look at the numbers on the page "Data retention".
5. Set `RETENTION_MODE=on` on the server and deploy.

## 9. Limits

- **Free text stays.** Texts that people wrote are kept as they are: the
  description of a fault, a message, a request to the office, a reason for
  moving out, a listing, an internal note. They may still hold a name.
- **Photos stay.**
- **Other free texts about money stay:** the reasons typed when a charge
  was changed, cancelled or refused.
- **The account ID stays in other rows.** It is a random text. With the
  profile anonymised it no longer leads to a name.
- **Tables without a rule are kept without a limit:** for example requests
  to the office, moving-out requests, incidents and key events.
- **Backups.** A backup made before a student was anonymised still holds
  the name (see `docs/restore.md`).
- **The log forgets too.** After 12 months the line `account-anonymised`
  is removed like any other line. The mark in the profile stays.
- **An anonymised profile is still a row of a student.** Lists of students
  show it as "Former resident". The other actions of the administrator
  (suspend, new password, message, a new stay) are hidden on the student's
  page but are not refused by the server for such a row; those that need
  the sign-in account fail.
- **Open fault reports and a key that is still out do not block anonymising.**
- **The check of the reason is simple.** It looks for whole words of the
  name. A nickname or a misspelt name is not found.
- **The job looks through at most 1000 past stays in one run** to find
  students who left.
- **The words of a refusal are in English only**, like the other messages
  of the server. The Lithuanian texts are a draft.

## 10. How it was tested

- `tests/unit/retention.test.ts`: the rules, and the daily job and the
  button run against a small stand-in for the database that lives in the
  test file. No project is contacted.
- `tests/api/retention.test.ts`: passed in the full run of the server tests of
  12 December 2026 (live database, made-up students; `docs/limitations.md`,
  section 5). They had passed on 11 December 2026 as well
  (`docs/dfrmms-progress.md`, the row of that day). The two columns are in
  the database since 10 December 2026.
- The data retention page was opened in a browser on 11 December 2026, on
  the local site. The rules were never switched on.

Not checked in the Appwrite library:

- that a row always carries a new column as an empty value (the code uses
  this to see whether the two columns exist; if it is not so, the button is
  refused, which is the safe side);
- that the number of matching rows (`total`) is exact above 5000;
- how "not equal" treats an empty value;
- that removing a sign-in account removes its sessions at once.

## Added on 11 December 2026: old photos and closed reports (FR-34)

One of the rows that were "Partly" (`docs/partly-plan.md`, item 2; decision
D132). On the branch `dfrmms-upgrade`. Published on 12 December 2026. **Switched off like
every rule: the job only counts.**

- **The owner's periods (11 December 2026):** photos 12 months, closed
  reports 36 months, both counted from the moment the report was closed. No
  dormitory has confirmed them (`lib/settings.ts`, `retentionMonths`).
- **Rule "report-photos".** For a report that is closed, has a stored time of
  closing more than 12 months ago and still has a photo: the report is
  written first (both photo fields emptied, `photosRemovedAt` set), then the
  files are deleted. The report stays, and its pages say since when the
  photos are gone.
- **Rule "closed-reports".** For a report closed more than 36 months ago: its
  photos, then its history, its messages and its followers, then the pointer
  of a cleaning round that made it, and the report last. If a part cannot be
  removed, the report stays for the next run.
- At most 25 reports in one run for each of the two rules. Every row is
  checked once more against the rule before anything happens to it.
- **Never touched:** a report that is not closed, however old; a report
  without a stored time of closing (those closed before about 8 December
  2026).
- The page "Data retention" lists both rules with their numbers, and says who
  chose the periods.
- Tests: 10 unit tests with the number FR-34 in `tests/unit/retention.test.ts`
  (68 in the file). The older tests that name the list of rules were changed
  on purpose, each with a dated comment. The server test reads both rules
  from the page's route. **The removal itself was never run against a
  database.**
- A weakness: a period for the eight tables of Group G is still not decided.
