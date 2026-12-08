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

> **Changed on 2026-12-05:** an administrator now sets the real rent on
> the page (section 10). The amounts below are the SAMPLE amounts that
> are used until then.

The rent of a room type and the day it is due are in the settings file
(`lib/settings.ts`), by the ID of the room type:

| Room type | Rent a month | In the file |
|---|---|---|
| Single | €220.00 | 22000 |
| Double | €140.00 | 14000 |
| Triple | €110.00 | 11000 |

Due on the 10th of the month.

**These are default amounts**: the demo amounts of the owner's prototype,
not real prices. Both settings are in the file's list of values nobody
has decided yet, and a unit test checks that they are marked so in the
file. The page marks such an amount "Default amount" (until 2026-12-06 it
said "SAMPLE amount"; changed by the owner's order, D90).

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
- A charge is never deleted. (Until 2026-12-05: "nothing else about a
  charge can be changed". Since then an amount can be corrected and a
  charge cancelled, sections 10 and 11.)

## 6. What the student sees (FR-PAY-05)

The student has a tab "Payments" (`/student/payments`): what is to pay
(amount, month, due day, or how many days overdue), the sum, and the
months that are marked as paid.

- The server sends the student's own charges only. Whose they are comes
  from the session.
- Until 2026-12-08 the page only showed: no button and no field. Since
  then it has **one button, "I have paid"** (section 12). It still has
  no field, and a student pays nothing here.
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

- **The rents are the default amounts of the settings file until an
  administrator sets real ones** on the page (section 10). On 2026-12-06
  nobody had set one: all three room types showed "Default amount" (the
  tag said "SAMPLE amount" before that day).
- While trying the page on 2026-12-02 the owner created the charges of
  December and of November (14, with SAMPLE amounts, 4 of them for two
  students who are not test accounts) and marked 3 as paid. All 14 were
  listed and removed the same day with the owner's word; their entries
  in the security event log stay.
- The day rent is due (the 10th) is still an undecided setting in a file.
  Only the amount can be set on the page.
- A student who has a room for one day of a month is charged the whole
  month. There are no part months and no rule for moving in or out.
- A charge shows the amount of the day it was created. A later change of
  the rent does not change it; an administrator corrects it charge by
  charge (section 11). There is no "apply the new rent to this month".
- The system does not know whether money really arrived. "Paid" means an
  administrator said so.
- The student is not told when a charge is created, and there are no
  reminders. Since 2026-12-08 the student is told the office's answer to
  "I have paid" (section 12); a mark without such a press is still not
  announced.
- The hourly limits were checked by unit tests and not run on the server.
- In Lithuanian the name of a month is not put into the right case
  ("Nuoma už 2026 m. gruodis"). The Lithuanian text is an unchecked
  draft.
- Left out on purpose: see `docs/later.md`, section 8.

## 10. Setting the rent on the page (FR-PAY-07, added on 2026-12-05)

The owner asked: "make the admin be able to set the rent and also edit
rent if necessary". Decision D88.

- The table "Monthly rent per room type" has a button "Change" for each
  room type. It asks for the rent a month in euros and then "Yes, set
  it". Nothing is sent before the answer.
- **Typed euros become whole cents digit by digit** (`centsFromText`):
  "140", "140.5" and "140,50" are 14000, 14050 and 14050. No decimal
  number is ever used, so there is no rounding. Anything else is refused,
  also an amount above €5,000.00 (a guard against a typing mistake).
- The server stores the rent on the room type: `rentCents`,
  `rentSetAt`, `rentSetById`. Only an administrator can do it; the
  request names the room type and the amount and nothing else.
- **Which rent a new charge gets**, in this order (`rentFor`): the rent
  agreed for the stay; the rent an administrator set for the room type;
  the default amount of the settings file; none.
- A room type whose rent is still the default amount is marked "Default
  amount" in the table. The note under the table is shown only while one
  is left.
- **Charges that exist keep their amount.** The question says so.
- The change is written to the security event log in the same
  transaction, with the amount before and after (type
  `rent-price-set`). Limit: 30 changes of rents and charges an hour for
  one administrator.

## 11. Correcting, cancelling and restoring a charge (FR-PAY-08, FR-PAY-09, added on 2026-12-05)

Two things `docs/later.md` had listed as left out. Each asks first, each
needs a reason of 3 to 200 characters, each is logged in the same
transaction (type `rent-charge-changed`), and nothing is deleted.

| Button | What it does | What the row keeps |
|---|---|---|
| Change amount | A new amount for this one charge | The amount before, who changed it, when, why. The page shows "Before: ..." |
| Cancel charge | The charge should not exist | Who cancelled it, when, why. The page shows the reason while it is cancelled |
| Restore charge | The cancelling was a mistake | Who had cancelled it and why stay in the row; only the mark is taken away |

Rules (`markProblem` in `lib/payments.ts`):

- A charge **marked as paid** is neither corrected nor cancelled. The
  mark is taken back first. So a payment the office recorded cannot
  disappear in one step.
- A **cancelled** charge can only be restored. It is not due, not
  overdue, counts for no sum, and the student does not see it. The sums
  of the month say how many are cancelled.
- "Create charges" does not make a second charge for a student whose
  charge is cancelled: the row is still there.
- The same amount again is refused ("The charge already has this
  amount.").

**Data added on 2026-12-05** (all empty at first; nothing existing was
changed): `room_types.rentCents`, `rentSetAt`, `rentSetById`;
`rent_charges.amountBeforeCents`, `amountChangedAt`,
`amountChangedById`, `amountReason`, `cancelledAt`, `cancelledById`,
`cancelReason`. The owner saw the list with the project ID and chose
"Yes, live. Add them". `npm run appwrite:check` afterwards: 380 present,
0 missing (this count includes the table of section "Requests to the
office", which was added in the same step).

**Tests.** Unit: 6 new tests of the rules in `tests/unit/payments.test.ts`
(19 now) and 2 new tests of the server part and the page in
`tests/unit/payments-pages.test.ts` (13 now). **Seven older tests were
changed on purpose**, each with a comment and the date: they said that an
amount is never changed, that the rents come from the settings file
alone, and how many texts and questions the page has. `npm test` on
2026-12-05: **1059 of 1059 in 47 files**; lint, types pass.

Server: `tests/api/payments.test.ts`, 14 tests (7 new), run on
2026-12-05 through the local server against the live project, test
accounts as callers: **14 of 14.** The rent was set on a room type the
file created for itself and removed again; the rents of the real room
types were read before and after and were the same. The amount of a test
student's charge of November was corrected, the charge cancelled,
"Create charges" pressed again, the charge restored and marked as paid.
As on 2026-12-02 the run created the November charges of every student
with a room, also of students who are not test accounts, and removed
exactly those afterwards. Read back: 9 rent charges before and after
(the real ones of December), 3 room types, no rent set.

Two older checks of this file were changed for a reason outside the
code: the owner renamed the room types on 2026-12-04 ("Double (SAMPLE)"
is now "Double Space"), and the file had the old names written in it. It
now reads the names and the rent from the table. A first run on
2026-12-05 failed on exactly these two checks (12 of 14).

During the first run the clean-up of the test script removed 2
notifications addressed to test accounts. They did not come from the
tests: a real person had posted neighbour notices on 2026-12-04 and
2026-12-05, and test students living in the same dormitory had been told.
The script removes every notification of a test account by design; this
is said here because the rows were not test rows.

Browser: `/admin/payments` seen in a browser on 2026-12-05 on the local server as the test administrator, with the real charges of December, at desktop width and at 360 px, in English. Seen: the nine real charges of
December with the three buttons each; the table of rents with "SAMPLE
amount" and "Change"; the question for a new rent (an invalid amount
keeps "Yes, set it" switched off); the question for a corrected amount on
a test student's charge. **Every question was closed with Cancel: no real
rent and no real charge was changed by hand.** At 360 px the page does
not scroll sideways (the table scrolls inside its box) and no button is
lower than 44 px. Not seen: a saved rent, a corrected or a cancelled
charge on the page (the server test did these), Lithuanian, 1440 px.

**Limits.**

- A rent has no history on the page: the log has each change.
- No "apply the new rent to the charges of this month".
- A corrected amount keeps only the amount before the last change; older
  ones are in the log.
- The student is not told that an amount changed or a charge was
  cancelled.
- The hourly limit of 30 was checked by a unit test, not on the server.

## 12. "I have paid" (FR-PAY-10, FR-PAY-11, added on 2026-12-08)

Group C of the owner's order of 2026-12-07, item 10: "Payments: the
student presses "I have paid". The charge becomes "Waiting for
confirmation". Only the administrator marks it paid." Decision D98.

**The student (FR-PAY-10).** On `/student/payments` every charge that is
not paid has the button "I have paid". It asks first: "Press it only
after you have paid. The office checks it and then marks the charge as
paid. No money moves through this page." After the press the charge
reads "Waiting for confirmation" with the day of the press, and the
button is gone until the office answers.

**The administrator (FR-PAY-11).** On `/admin/payments` a line on top
says how many charges wait; they stand **first in the list**, the one
that has waited longest on top, each with "The student said on ...: I
have paid." The administrator has two answers:

- "Mark as paid", as before. The student is told "Your payment was
  confirmed".
- "Money not received", with a reason of 3 to 200 characters, after a
  question. The charge is due again. The student is told, reads the
  reason on their page and can press the button again after paying.

**What the press does not do.** It marks nothing as paid. Underneath the
charge stays due or overdue, and no sum on the administrator's page
changes: "received" counts only what an administrator marked. A unit test
and a server test compare the sums before and after a press.

**Rules on the server.**

| Rule | Where |
|---|---|
| Only a student presses "I have paid"; only an administrator answers | `canClaimPayment`, `canManagePayments` in `lib/payments.ts`; `requireCaller` in the routes |
| The request names only the month. Whose charge it is comes from the session: the row is named by the caller and the month, so no request reaches another student's charge | `claimInputSchema`, `chargeRowId`, `claimPayment` in `lib/server/payments.ts` |
| A charge that is not there, is somebody else's or is cancelled is "not found" | `claimPayment` |
| Not on a paid charge and not twice while it waits (409) | `claimProblem`, `claimWaits` |
| At most 5 presses in 24 hours for one student (429); a refusal is logged | `claimLimitProblem` |
| "Money not received" needs a press that waits (409) and a reason | `markProblem`, `markInputSchema` |
| The press, its line in the log and the notices to the administrators are one transaction; so are the answer, its line and the notice to the student | `inTransaction` in `claimPayment` and `markCharge` |
| The student never gets who answered; the notice to the office names the room and the month, never the student | `myRent`, `claimPayment` |

Addresses: `POST /api/payments/mine/claim` (student, body `{ month }`);
`PATCH /api/payments/<id>` with `{ "action": "not-received", "reason" }`
(administrator).

**Data.** Four new columns in `rent_charges`, added on 2026-12-08 with
the owner's approval: `claimedAt` (when the student last pressed),
`claimRefusedAt`, `claimRefusedById` and `claimRefusedReason` (the
office's last answer "money not received": when, who, why). A charge
waits while it is not paid, not cancelled, has a press, and has no
answer that is newer than the press. The reason is free text written by
an administrator about one student's payment.

**Tests.** Unit: `tests/unit/paid-claim.test.ts`, 17 tests (FR-PAY-10: 9,
FR-PAY-11: 7, FR-UX-04: 1). Three older tests in
`tests/unit/payments-pages.test.ts` were **changed on purpose**, each
with a dated comment: the server part now has 5 updates of a charge
(before: 3); the administrator's page has 8 questions (before: 7); and
the test "the student's page only shows: it has no button, no field and
no form" is now "the student's page has no field and no form, and
nothing is paid on it", because the page has the one new button. Two
older server tests in `tests/api/payments.test.ts` (FR-PAY-05 and
FR-PAY-08) listed the six fields a student gets about a charge; they were
**changed on purpose** to the ten fields a charge has now (the four new
ones say whether "I have paid" waits and what the office answered). The
full run of all server tests found these two.

Server: `tests/api/paid-claim.test.ts`, 11 tests (FR-PAY-10: 7,
FR-PAY-11: 4), run on 2026-12-08 through the local server against the
live project, test accounts as callers: **11 of 11** in the second run.
The first run gave 7 of 11. Two checks compared one moment written in
two forms ("Z" and "+00:00"); the checks were corrected. The two other
requests were answered by the local development server with code it had
not loaded again yet (the log: "claimPayment is not a function"); in the
second run the same requests were answered as expected. **The code of
the application was not changed between the two runs.**

The file writes **one** charge with the server key: for the third test
student, for the month two months back, with a made-up amount. It does
not start if that charge exists. Checked: every other role refused;
another student cannot reach the charge, whatever the request says; the
press stored, logged and announced to the test administrator without the
student's name; the sums of the month the same before and after; a
second press refused; "Money not received" refused before a press,
without a reason and for every other role; the reason shown to the
student without the administrator's name; the sixth press of a day
refused (429) and logged (four log rows were written by the test itself
to reach the limit); a new press after the answer; "paid" by the
administrator and the notice to the student; a cancelled charge "not
found". Afterwards the charge, the notices and the log entries of the run
were removed.

**Browser.** Looked at on 2026-12-08 on the local server with the test
accounts; nothing was sent. The third test student saw the charge for
December 2026 with the button "I have paid". Pressing it asked "Tell the
office that you have paid €140.00 for December 2026?" and said that no
money moves through the page; "Cancel" closed it. The administrator's
Payments page opened as before. "Waiting for confirmation", "Money not
received" and the reason on the student's page were not seen in a
browser: no charge waited, and pressing would have changed a charge that
no test made. At a width of 360 px the student's page did not scroll
sideways.

**Limits.**

- The system still does not know whether money arrived. "Waiting for
  confirmation" means only that the student said so.
- No proof can be attached (no receipt, no file): left out by the owner's
  order.
- **When an administrator takes a "paid" mark back, an earlier "I have
  paid" of the student waits for an answer again.** This is on purpose:
  the student's statement was never answered with "not received".
- A press cannot be taken back by the student.
- The office is not reminded of charges that wait for a long time.
- Only the last answer "money not received" is kept in the charge; older
  ones are in the log, without their reason.
- The Lithuanian text is an unchecked draft.

## How it works in ten lines

1. An administrator sets the rent of each room type on the page, in whole cents (until then: a default amount of the settings file).
2. The administrator chooses a month and presses "Create charges".
3. The server finds every student who has a room in that month.
4. It makes one charge for each, with the rent of their room type.
5. A charge is named by student and month, so there is never a second.
6. The page shows the sums and each student's charge with its state.
7. "Mark as paid" asks, then stores who marked it and when.
8. "Mark as not paid" takes a mistake back, with a reason.
9. An amount can be corrected and a charge cancelled, with a reason; every mark and change is logged.
10. The student sees their own charges and can say "I have paid"; only the administrator marks a charge as paid.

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

**Are the prices real?** No. The developer chose them (D91); they are of
realistic size and were not taken from a price list. They are marked NOT
CONFIRMED in the settings file and "Default amount" on the page, and they
are listed in `docs/limitations.md`.
