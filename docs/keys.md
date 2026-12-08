# Keys and the key replacement fee (FR-WAR-13, FR-WAR-14, FR-PAY-12, FR-WAR-17)

Written on 2026-12-08. Group D of the owner's order of 2026-12-07, item 12.
Decision D100.

## 1. What the owner asked for

"Keys: handled by the warden. One key per bed, where each key is, handing
over and taking back. For a lost key the warden gives a replacement and
the student gets a replacement fee in Payments."

## 2. One key per bed, and where it is

Every bed in use has one key. The system does not store "where the key
is". It stores **what happened**, one row for each event, and works the
place out from the newest event of the bed:

| Newest event of the bed | Where the key is | Copy |
|---|---|---|
| none | at the office | 1 |
| `handed-over` | with that student, since that moment | unchanged |
| `replaced` (the key was lost) | with that student: the new copy | one more |
| `taken-back` | at the office | unchanged |

Events are only added. Nothing is changed or deleted, so the list is the
history of every key.

## 3. The warden's part (FR-WAR-13, FR-WAR-14)

The page "Keys" (`/warden/keys`), a tab of the warden. It shows only the
dormitory this warden runs:

- A line with the numbers: keys with students, keys at the office.
- Every room that has beds, and for each bed "At the office" or "With …
  since …", and the copy.
- **"Hand over"** on a key at the office: the warden chooses the student
  and confirms. The key of a bed goes to the student whose stay has that
  bed. When nobody has the bed, the students of the room who have not
  chosen a bed yet can be chosen.
- **"Take back"** on a key with a student.
- **"Lost: give a replacement"** on a key with a student. The question
  says that the student gets a fee on the Payments page and that the
  office marks it as paid. One press writes the event, the fee and the
  notices together.
- "What happened last": the newest 20 events of the dormitory.

Every button asks first and names the room, the bed and the student.

## 4. The fee (FR-PAY-12)

The fee is the amount `keyReplacementFeeCents` of the settings file:
1000 cents, shown as 10.00 EUR. **It is the developer's default amount.
No dormitory has confirmed it** (`docs/limitations.md`).

- **The student** reads "Key replacement fees" at the foot of "Payments"
  (`/student/payments`): the place, the amount, "To pay", "Paid (…)" or
  "Cancelled (…)" with the reason, and the sum still to pay. The student
  pays at the dormitory office; nothing is paid online.
- **The administrator** reads "Key replacement fees" at the foot of
  "Payments" (`/admin/payments`): every fee with the student's name, and
  the sum not paid yet. "Mark as paid" and "Cancel the fee" (with a
  reason of 3 to 200 characters that the student reads) each ask first.
  A fee is decided once.
- **The warden does not handle money**: the warden cannot read the list
  of fees and cannot mark one.

## 5. Rules on the server

| Rule | Where |
|---|---|
| Only a warden who has a dormitory reads the board and changes a key; everybody else is refused (403) | `canRunKeys` in `lib/keys.ts`; `requireCaller` in `app/api/keys/route.ts` |
| The bed must be a bed in use of the warden's own dormitory. Any other bed is "not found" (404) | `changeKey` in `lib/server/keys.ts`; `dormitoryPeople` in `lib/server/dormitory-people.ts` |
| The student is chosen by the ID of their stay in that room, never by an account ID. The stay must be a stay of today in that room | `keyActionSchema`; `changeKey` |
| A key that is with a student cannot be handed over again. A key at the office cannot be taken back or replaced | `handOverProblem`, `withStudentProblem` |
| The key of a bed goes only to the student of that bed (or, when nobody has it, to a student of the room without a bed). One student holds one key | `receiversOf`, `handOverProblem` |
| A replacement gives the next copy to the student who had the key | `nextKeyEvent` |
| The event, the fee, the line in the security event log and the notices of a replacement are one transaction | `inTransaction` in `changeKey` |
| One change at a time in one dormitory, so one key never gets two holders | `oneAtATime("keys", dormitoryId)` |
| At most 120 key changes of one warden in an hour (429); the refusal is logged | `keyLimitProblem` |
| A student reads their own fees; an administrator reads all; nobody else reads any (403) | `canSeeKeyFees`; `keyFees` |
| Only an administrator marks a fee as paid or cancels it; a cancellation needs a reason; a fee is decided once (409) | `canMarkKeyFee`, `keyFeeActionSchema`, `keyFeeProblem`; `markKeyFee` |
| At most 60 marks of one administrator in an hour (429); the refusal is logged | `feeMarkLimitProblem` |
| The amount comes from the settings file on the server. No request names an amount | `KEY_REPLACEMENT_FEE_CENTS` |
| Every request body is checked by a Zod schema | `keyActionSchema`, `keyFeeActionSchema` |

Addresses: `GET /api/keys` and `POST /api/keys` (warden),
`GET /api/keys/fees` (student: own; administrator: all),
`PATCH /api/keys/fees/<id>` (administrator).

## 6. What each person is sent

| Who | Gets | Does not get |
|---|---|---|
| The warden of the dormitory | rooms, beds, the name of the student who has each key, since when, the copy, who can get a key (name and the ID of the stay), the newest events | any account ID or e-mail address; any bed of another dormitory; the fees |
| The student | their own fees: place, amount, state, the moments, the reason of a cancellation | who created or marked the fee; any account ID |
| The administrator | every fee, with the student's name | any account ID or e-mail address; the key board |

**Notices:** the student is told "You have a key replacement fee" with
the amount and the place, and later that it is marked as paid or
cancelled. Every administrator is told "A key was replaced" with the
place and the amount, **not with the student's name**.

**The security event log:** `key-changed` ("Key of Room …, bed … handed
over (copy …)."), and `key-fee-marked` with the amount. Never a name; the
reason of a cancellation is not in the log.

## 7. Data

Two new tables, added on 2026-12-08 with the owner's approval. Neither
grants a permission to anybody.

`key_events` (only added to):

| What | Column | Who reads it |
|------|--------|--------------|
| The bed, its room and dormitory | `bedId`, `roomId`, `dormitoryId` | The warden of the dormitory (as room and bed in words) |
| What happened | `type` | The warden |
| The student who got the key, gave it back or lost it | `studentId` | The warden gets the name |
| Which copy | `copy` | The warden |
| The warden who did it | `byId` | The server only |

`key_fees`:

| What | Column | Who reads it |
|------|--------|--------------|
| The student who owes the fee | `studentId` | The server; the administrator gets the name |
| The dormitory, and the room and bed in words | `dormitoryId`, `place` | The student; the administrator |
| The event that caused the fee | `keyEventId` | The server only |
| The amount in whole cents | `amountCents` | The student; the administrator |
| Who created it (the warden) | `createdById` | The server only |
| Paid: when and by whom | `paidAt`, `paidById` | The moment: the student and the administrator |
| Cancelled: when, by whom, and why | `cancelledAt`, `cancelledById`, `cancelReason` | The moment and the reason: the student and the administrator |

How long these rows are kept is **not decided**: the retention job does
not touch them (`docs/personal-data.md`).

## 8. Tests

**Unit tests:** `tests/unit/keys.test.ts`, 20 tests (FR-WAR-13: 9,
FR-WAR-14: 3, FR-PAY-12: 6, FR-WAR-17: 1, FR-UX-04: 1).

**Server tests:** `tests/api/keys.test.ts`, 11 tests (FR-WAR-13: 5,
FR-WAR-14: 1, FR-PAY-12: 4, FR-WAR-17: 1), run on 2026-12-08 through the
local server against the live project, test accounts as callers.

- **First run: 6 of 11.** One read of the board, right after the
  replacement, was answered with 403. The server log shows the cause: the
  connection to the database timed out while the server read which
  dormitory the warden runs, and a warden whose dormitory cannot be read
  is refused. Four later tests failed with it, because they used the fee
  that the failed test should have handed on. The replacement and its fee
  had been written correctly.
- The test file was changed so that the fee is read before the board. No
  check was taken out.
- **Second run: 11 of 11.** In the run of all server tests on the same day (39 files, 756 tests; `docs/limitations.md`, section 1.1) the file passed again: 11 of 11.

What the run did with real records: the test warden handed the key of
bed A of room 412 (where the fourth test student lives alone) over,
replaced it twice and took it back; the test administrator marked the
first fee as paid and cancelled the second with a reason. A bed of
Dormitory B was "not found" for the warden of Dormitory A. No key of a
bed where a real student lives was touched. Afterwards the key events,
the fees, the notices of the run and the log lines of the run were
removed.

Every administrator is told of a replacement, also a real one. During
each run a real administrator had two such notices for some seconds; the
file removed them by their kind.

**Browser:** on 2026-12-08, the same way as for the guests (`docs/guests.md`, section 8), signed in as the test warden, the fourth test student and the test administrator. Nothing was saved. Seen: the warden's tab "Keys" with "Keys with students: 0. Keys at the office: 9.", five rooms, eight buttons "Hand over" and "No key has been handed over yet."; in room 412 the key of bed A and the key of bed B are both offered for the fourth test student, because that student's stay has no bed chosen (the rule of section 5; after one key is handed over the other is no longer offered); the question "Hand the key of room 412, bed A over to Test Student Four?" with "Yes, hand over" and "Cancel", gone after "Cancel"; on the administrator's Payments page the box "Key replacement fees" with the words "the default amount of the settings file" and "No key has been replaced."; the student's Payments page without such a box (the student has no fee). No page scrolled sideways at 1280 px or at 360 px and the console showed no error. In Lithuanian only the title of the warden's page ("Raktai") and the width at 360 px were checked. **Not seen in a browser:** "Take back", "Lost: give a replacement" and its question with the amount, the history of a key, and a fee on either Payments page with "Mark as paid" or "Cancel the fee" (no key was with a student and no fee existed; none was made).

## 9. Limitations and not implemented

- **The amount of the fee is the developer's default amount**, not
  confirmed by any dormitory. It is one amount for every dormitory.
- **A refused read after a lost connection:** when the server cannot read
  which dormitory a warden runs, it answers "You do not have permission"
  (403) and not "try again" (503). Nothing is shown that should not be;
  the warden reloads the page. This holds for every page of the warden,
  not only for keys.
- **The live project has no real warden.** The only warden account is a
  test account, for Dormitory A.
- The fee is not part of the monthly rent: it is not in the rent lines,
  not in the totals of "Payments" and not in the statistics. "I have
  paid" does not exist for a key fee.
- A fee is decided once. A fee that was marked as paid by mistake cannot
  be opened again.
- A student who moves out with the key keeps it on the board until the
  warden takes it back or gives a replacement. The system does not
  remind anybody. Moving out does not check the key.
- One key per bed only: no keys of the building, of a post box or of a
  shared room.
- The warden cannot write a note on a key event.
- The page reads every key event of the dormitory each time it opens,
  because the place of a key is worked out and not stored. After years
  of events this would be slow; nothing was measured.
- The administrator does not see the key board.
- No e-mail and no text message: the notices are inside the system only.
- How long key events and fees are kept is not decided.
- The Lithuanian text is an unchecked draft.

## How it works in ten lines

1. Every bed has one key. With no event, the key is at the office.
2. The warden opens "Keys" and sees every bed of the dormitory.
3. "Hand over" gives the key to the student of that bed.
4. "Take back" brings it back to the office.
5. Each press writes one event; the place is worked out from the newest.
6. "Lost: give a replacement" writes an event with the next copy.
7. In the same transaction the server creates the fee and the notices.
8. The student reads the fee on "Payments" and pays at the office.
9. The administrator marks it as paid, or cancels it with a reason.
10. Every step has a line in the security event log, without a name.

## Questions a reviewer may ask

**Why events and not a column "key is with …"?** A column says where the
key is now and forgets how it got there. The list of events answers both
questions, and it cannot be changed quietly: rows are only added.

**Can the warden hand the key of one room to a student of another?** No.
The server takes the student from the stays of that room for today, and
the key of a bed goes only to the student of that bed.

**Can the warden set the amount, or take a fee away?** No. The amount
comes from the settings file on the server, and only an administrator
marks or cancels a fee. The warden cannot even read the list of fees.

**Can a replacement be written without a fee, or a fee without a
replacement?** Not through the application: both are written in one
transaction, so either both exist or neither.

**Does the office learn from the notice who lost a key?** No. The notice
names the room, the bed and the amount. The name is on the Payments page,
which only administrators open.
