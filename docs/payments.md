# Payments

Fast mode, section 8 (`docs/fast-mode.md`). Written on 2026-12-02.
Requirements FR-PAY-01 to FR-PAY-06. Decision D85. Prototype picture:
`parked-phase10-payments` in `docs/prototype/admin`.

**State on 2026-12-02:** built, unit-tested, in the database and
server-tested. The rent amounts are SAMPLE values. The table is empty:
the 14 charges the owner created while trying the page (December and
November 2026) were removed the same day, with the owner's word, before
the section went to the live site.

## 1. What the owner asked for

"Payments: tracking only. Rent per room type from settings, one charge
per student per month, the administrator marks it paid, the student sees
what is due. No deposits, no deductions, no refunds yet."

**Tracking only** means: no money moves through this system. It talks to
no bank and takes no card. It keeps a list of what is owed and what the
office has marked as paid.

## 2. The rent (FR-PAY-01)

The rent of a room type and the day it is due are in the settings file
(`lib/settings.ts`), by the ID of the room type:

| Room type | Rent a month | In the file |
|---|---|---|
| Single | €220.00 | 22000 |
| Double | €140.00 | 14000 |
| Triple | €110.00 | 11000 |

Due on the 10th of the month.

**These are SAMPLE amounts**: the demo amounts of the owner's prototype,
not real prices. Both settings are in the file's list of values nobody
has decided yet, a unit test checks that they are marked so, and the page
says "SAMPLE amounts, not real prices" under the table.

- Money is whole cents everywhere. An amount becomes a decimal number
  only when it is shown (`moneyLabel` in `lib/payments.ts`).
- A stay can have a rent of its own (`allocations.rentOverrideCents`, a
  column that existed already). When it is set, it is used instead of the
  rent of the room type.
- A room type that is not in the settings file has no rent. No charge is
  created for its students, and the page says how many they are.

## 3. One charge per student per month (FR-PAY-02)

"Create charges" on the administrator's page makes the charges of the
chosen month, after a question.

- A student is charged for a month when they have a room on at least one
  day of it (a stay that was not cancelled). The whole month's rent is
  charged; there is no part of a month.
- A student who moved to another room in the month is charged once, for
  the room they moved into.
- The server decides who is charged and how much, from the stays and the
  settings file. The request names only the month.
- A charge is named by its student and its month
  (`chargeRowId` in `lib/server/payments.ts`), so the database holds at
  most one. Pressing "Create charges" again creates nothing twice: the
  answer says how many were created and how many were already there.
- Charges can be created for the present month and the eleven before it,
  not for a month to come.
- Each run is written to the security event log with its three counts.
  Limit: 10 runs an hour for one administrator.

A charge keeps where the student lived and which room type the amount
came from, as text, as it was on that day.

## 4. The month for the administrator (FR-PAY-03)

The page "Payments" (`/admin/payments`) shows one month:

| Number | Meaning |
|---|---|
| Expected this month | The sum of all charges of the month |
| Received | The sum of the charges marked as paid |
| Still to come | Expected minus received |
| Overdue | The sum of the unpaid charges whose due day has passed |

"Rent by student" lists each charge: student, room, room type, rent and
its state.

| State | When |
|---|---|
| Due 10 December | Not paid, and the due day has not passed |
| Overdue by 18 days | Not paid, and the due day has passed |
| Paid on 5 December | Marked as paid |

If students with a room have no charge for the month yet, a line says how
many. "Monthly rent per room type" shows the amounts of the settings file.

## 5. Marking a charge (FR-PAY-04)

- "Mark as paid" asks first, with the name, the month and the amount.
  The server stores who marked it and when.
- "Mark as not paid" is for a mistake. It asks for a reason (3 to 200
  characters) and takes the mark back; the charge and its amount stay.
- Each mark is written to the security event log in the same transaction
  as the change. Limit: 200 marks an hour for one administrator.
- Nothing else about a charge can be changed, and a charge is never
  deleted.

## 6. What the student sees (FR-PAY-05)

The student has a tab "Payments" (`/student/payments`): what is to pay
(amount, month, due day, or how many days overdue), the sum, and the
months that are marked as paid.

- The server sends the student's own charges only. Whose they are comes
  from the session.
- The page only shows. It has no button and no field: a student pays
  nothing here and changes nothing here.
- No bank details are shown. None are stored.

## 7. Data

One new table, `rent_charges`, added on 2026-12-02.

| What | Column | Who reads it |
|------|--------|--------------|
| Which student, which month | `residentId`, `month` | Administrators (the student as a name); the student |
| The amount in whole cents, the due day | `amountCents`, `dueDate` | Administrators; the student |
| Where the student lived, and the room type | `roomId`, `roomLabel`, `roomTypeId`, `roomTypeName` | Administrators |
| The "paid" mark and who set it | `paidAt`, `paidById` | Administrators (the time); the student (the time) |
| When a mark was taken back, by whom, why | `unpaidAt`, `unpaidById`, `unpaidReason` | The server only |
| When the charge was created, by whom | `createdAt`, `createdById` | The server only |

What a student owes and whether they paid is personal data about money.
Only administrators and the student see it. The table grants no
permission to anybody; only the server reads and writes it.

**The database step.** `npm run appwrite:check` showed 338 present and 2
missing lines (the table; its 15 columns and 2 indexes). The owner saw it
with the project ID and chose "Add table, run all tests". After
`npm run appwrite:setup`: 356 present, 0 missing; the table empty and
without permissions; profiles and stays with the same fingerprints as
before.

## 8. Tests

**Unit tests:** `tests/unit/payments.test.ts` (13 tests, the rules),
`tests/unit/payments-pages.test.ts` (11 tests, the server part, the
addresses, the two pages and the words) and one new test of the settings
file, titles FR-PAY-01 to 06. `npm test` on 2026-12-02: **1014 of 1014
in 44 files**; lint, types and build pass. Older unit tests were updated
on purpose, each with a comment: the settings file may now hold a rent;
the student has one more tab; no section is "Not built yet" any more.

**Server tests:** `tests/api/payments.test.ts`, 7 tests, run on 2026-12-02 at the end of the section, local development server, live project, test accounts as the callers. **7 of 7 in one run, 37 s.** The test administrator created the charges of November 2026: 7 charges, 5 for test students and 2 for students who are not test accounts (the owner had agreed to this before the run). One was marked as paid, taken back with a reason and marked again; every refusal was tried for each role. Afterwards exactly the 7 charges the run had added were removed with the server key, with the log entries of the run. Read back after the run, the same as before it: 7 charges (those of December, which the owner created by hand, see the log), 76 security events, 18 profiles and 7 stays with the same fingerprints.

**Browser:** opened on 2026-12-02 on the local server, signed in as the
test administrator.

- With the real data: the month list, the four sums, the line "7
  students with a room have no charge for this month yet" and the table
  of rents with the SAMPLE note.
- While this tab was open, **the owner pressed "Create charges" for
  December in it**: 7 charges were created for real (5 for test
  students, 2 for other students, €140.00 each). The page then showed 7
  charges, "Due 10 December", expected €980.00. These charges were left
  as they are.
- **With made-up charges put into a background tab by a script:** the
  three states, the questions for "Mark as paid" and "Mark as not paid"
  (both cancelled; nothing sent), and the page at 360 px without sideways
  scrolling.
- **Not seen in a browser:** the student's page (it needs a sign-in as a
  student, and the owner was using the browser as administrator; the
  server tests read what a student gets), a charge really marked as paid
  in a browser, Lithuanian, 1440 px.

## 9. Limitations and not implemented

- **The rents are SAMPLE amounts.** Real prices must be put into the
  settings file before the page is used.
- While trying the page on 2026-12-02 the owner created the charges of
  December and of November (14, with SAMPLE amounts, 4 of them for two
  students who are not test accounts) and marked 3 as paid. All 14 were
  listed and removed the same day with the owner's word; their entries
  in the security event log stay.
- The rent is set in a file, by somebody who can change the code. The
  administrator cannot change it on the page ("Edit prices" of the
  prototype is not built).
- A student who has a room for one day of a month is charged the whole
  month. There are no part months and no rule for moving in or out.
- A charge shows the amount of the day it was created. A later change of
  the rent does not change it, and a charge cannot be corrected: a wrong
  amount stays until somebody changes the row by hand.
- The system does not know whether money really arrived. "Paid" means an
  administrator said so.
- The student is not told when a charge is created or marked. There are
  no reminders.
- The hourly limits were checked by unit tests and not run on the server.
- In Lithuanian the name of a month is not put into the right case
  ("Nuoma už 2026 m. gruodis"). The Lithuanian text is an unchecked
  draft.
- Left out on purpose: see `docs/later.md`, section 8.

## How it works in ten lines

1. The rent of each room type is in the settings file, in whole cents.
2. The administrator chooses a month and presses "Create charges".
3. The server finds every student who has a room in that month.
4. It makes one charge for each, with the rent of their room type.
5. A charge is named by student and month, so there is never a second.
6. The page shows the sums and each student's charge with its state.
7. "Mark as paid" asks, then stores who marked it and when.
8. "Mark as not paid" takes a mistake back, with a reason.
9. Each mark is written to the security event log with the change.
10. The student sees their own charges and can change nothing.

## Questions a reviewer may ask

**Does the system handle money?** No. It records what is owed and what
the office marked as paid. There is no payment, no card and no bank
detail anywhere in the code, and a unit test checks that.

**Can a student see what another student owes?** No. The student's
address takes nobody's ID: the server uses the session. A server test
asks for another student's charges and gets its own.

**Can the page be made to charge a different amount?** No. The request
names only the month. The amount is the rent of the room type, or the
rent agreed for that stay, read on the server.

**Why whole cents?** Sums of decimal numbers can be wrong by a cent.
Whole numbers cannot. A unit test adds 333 charges and checks the sum.

**What happens when "Create charges" is pressed twice?** Nothing twice.
The second charge would have the same name as the first, and the
database refuses it; the answer says "already there".

**Are the prices real?** No. They are the demo amounts of the prototype,
marked SAMPLE in the settings file and on the page.
