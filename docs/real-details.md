# Real rents and dormitory details (FR-SET-02)

Written on 2026-12-09. Group F of the owner's order of 2026-12-07, item 27
("Real rents and dormitory details: give me a form or a list, I fill it
in."). Decision D117.

**State: the list is built and unit-tested (8 unit tests), and it was run
once against the live project on 2026-12-09 (it only reads). Nothing was
entered: entering the real values is the owner's part.**

## 1. The list

```
npm run details:check
```

The command reads three tables (dormitories, room types, rooms) and prints
one line per detail: entered or not, and on which page it is typed. It has
no call that creates, changes or removes anything. It prints names of
dormitories and room types, and nothing about a person. A telephone number
is never printed, only "entered" or not.

`npm run tp:details` does the same for the test project.

## 2. The state on 2026-12-09 (live project)

12 of 15 details were open.

| Detail | State | Where it is typed |
|---|---|---|
| Dormitory A: address | entered | "Rooms" > Dormitories > Change dormitory |
| Dormitory A: office times | **not entered** | "Notices" > Office times |
| Dormitory A: duty telephone | **not entered** | "Notices" > Duty numbers for emergencies |
| Dormitory B: address | entered | "Rooms" > Dormitories > Change dormitory |
| Dormitory B: office times | **not entered** | "Notices" > Office times |
| Dormitory B: duty telephone | **not entered** | "Notices" > Duty numbers for emergencies |
| Single Space: monthly rent | **default amount** | "Payments" > Monthly rent per room type > Change |
| Double Space: monthly rent | **default amount** | "Payments" > Monthly rent per room type > Change |
| Triple Space: monthly rent | **default amount** | "Payments" > Monthly rent per room type > Change |
| 7 rooms: type and number of beds | entered | "Rooms" > Rooms |
| Default rents of the settings file (used while no rent is typed) | **default amounts** (220.00, 140.00 and 110.00 EUR) | settings file |
| How fast the office reacts to a report | **default** (emergency 1 h, urgent 8 h, normal 48 h) | settings file |
| Day of the month on which rent is due | **default** (10) | settings file |
| Fee for a replaced key | **default amount** (10.00 EUR) | settings file |
| How long data is kept (item 25) | chosen by the owner on 2026-12-09 (D118); **not confirmed by a dormitory** | settings file: `docs/retention.md` |

"Entered" means that a text is stored. Whether the two addresses are the
real ones was **not checked**: the command does not print them.

## 3. The form for the owner

Values typed on a page (an administrator signs in and types them; every
page asks before it saves):

| What | Dormitory A | Dormitory B |
|---|---|---|
| Address | | |
| Office times: days, from, until | | |
| Note of the office (optional) | | |
| Duty telephone (a number of the office, not of a person) | | |

| Room type | Monthly rent in EUR |
|---|---|
| Single Space | |
| Double Space | |
| Triple Space | |

Values of the settings file (give them to the developer; a change needs a
new publication):

| What | Now | Real value |
|---|---|---|
| Hours until the office reacts: emergency / urgent / normal | 1 / 8 / 48 | |
| Day of the month on which rent is due | 10 | |
| Fee for a replaced key, EUR | 10.00 | |
| How long data is kept | `docs/retention.md` | |

## 4. Rules

- No value is made up. Until a rent is typed, the page shows "Default
  amount"; until a time or a number is typed, the page shows "Not entered
  yet".
- A rent typed on the Payments page is stored with the room type and is
  used from the next monthly charge. Charges already made do not change.
- The text "Address not entered yet", which the migration wrote in the
  place of an address, is counted as not entered.

## 5. Left out

A page in the system with this list (the command and this document are
the simplest version that works); typing the settings-file values on a
page. Both in `docs/later.md`, section 18.

## 6. Files and tests

`lib/details.ts`, `scripts/details-check.mjs`. Unit tests:
`tests/unit/details.test.ts` (8 tests, titles start with `FR-SET-02:`).
