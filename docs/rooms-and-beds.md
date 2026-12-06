# Rooms and beds

Thesis material for Phase 2 of the upgrade (`docs/dfrmms-upgrade.md`) on the
branch `dfrmms-upgrade`: requirements FR-BED-01 to FR-BED-11 and FR-BED-15
(the script that creates the beds; until 2026-12-06 it carried the number
FR-BED-12, which names the second language of the page, section 11). Everything
under a heading exists in the code. Section 9 says exactly which tests were
run and what was not tested.

Status on 2026-11-29: written; unit tests, lint, type-check and build pass.
The additions to the database were made and the six existing rooms got
their twelve beds, with the owner's word. All 406 server tests of the
project pass on this code in one run, and the page was checked in a browser
(section 9). Waits for the owner's approval. Not merged into `main` and not
deployed.

## 0. The layout follows the owner's prototype

On 2026-11-29, after seeing the first version of this page, the owner sent a
prototype of the administrator's pages (decision D62; `docs/prototype/admin`,
the pictures `phase2-rooms-and-beds`, `phase2-add-room`,
`phase2-add-room-several` and `phase2-add-room-confirmation`). The Rooms page
and a new page "Add room" (`/admin/accommodation/add`) were rebuilt to follow
its layout, its order and its wording. What the pages do did not change.

Where the prototype and an earlier decision disagree, the earlier decision
wins:

| The prototype | This site | Why |
|---|---|---|
| Orange for a repeated fault | A grey band, bold text, a thick border and an icon | The site is black, white and grey |
| Four fixed room types: Single, Double, Triple, Custom | The room types the administrator manages, shown as the same cards with their usual number of beds, and a field for the number of beds | Room types as rows were decided earlier (D59) |
| A custom room has 1 to 6 beds | A room has 1 to 12 beds | The limit of module A2 |
| "Print room QR codes" | Not shown | QR codes are "only if I ask later" in the upgrade document |
| Column "Last inspection" for common areas | Not shown | The site stores no inspections |
| "Setting up a whole building?" with a spreadsheet | Not shown | Import from a file is parked |
| The floor is required | The floor is optional | The rule of module A2 |
| No word about residents without a bed | A line "Residents without a bed: 7" | Beds are chosen by hand (D58), so somebody must see who has none |

The usual number of beds of a type (`usualPlaces` in `lib/beds.ts`) is taken
from the rooms of that type that exist, or from its name when it has none. It
only fills in the form; the server stores what the administrator sends.

The three older sections of the page (who lives where, dormitories, room
types) have no place in the prototype. They are reached by three quiet links
under the list until Phase 3 moves who lives where to the Students page.

## 1. Purpose

Until now a resident lived in a room, and a room had a number of places.
Phase 2 adds the bed: bed A, B, C and so on. The administrator sees how
full each dormitory is, which bed is free, and which rooms keep having the
same fault.

What was there already (module A2, `docs/accommodation.md`) stays as it is:
dormitories, room types, rooms, and the allocation of a resident to a room
for a period, with the rule that a room is never over-filled.

## 2. Decisions that shaped this phase

- **Beds are chosen by hand** (owner, D58). No resident is given a bed
  automatically. A resident who has a room and no bed yet is shown as "no
  bed yet", and still fills one place of the room.
- **Room types stay as they are** (D59). The upgrade document names fixed
  types: Single, Double, Triple, Custom. The site already lets the
  administrator name the room types and set the number of places of each
  room, and the owner's rule is that an earlier decision wins. So the beds
  are made from the number of places: 1 place gives bed A, 3 places give A,
  B and C, up to 12.
- **A stay is still a stay in a room.** The bed is one more field of the
  allocation (`bedId`). Which dormitory a resident belongs to, and what they
  may see, is decided by the room as before. Nothing about permissions
  depends on the bed.

## 3. The beds of a room (FR-BED-01)

`lib/bed-plan.ts` (pure, no imports): a room with n places has the beds with
the first n letters. Nobody types a bed in.

- A new room and its beds are written in **one transaction**
  (`addRoom` in `lib/server/accommodation.ts`): a room never exists without
  its beds.
- The row ID of a bed is worked out from the room and the letter
  (`bedIdOf`), so the same bed cannot be created twice, also not by two
  requests at once.
- **A bed is never deleted.** When a room gets fewer places, the beds that
  are no longer needed are *retired*: kept, marked as not in use. When the
  place comes back, the same bed comes back (`planBeds`).
- The rooms that existed before this phase get their beds from a one-time
  script, `npm run beds:create`. It is a dry run unless the command names
  the project, it only creates beds that are missing, and it gives no
  resident a bed (FR-BED-15; until 2026-12-06 numbered FR-BED-12).

## 4. Free, occupied, blocked (FR-BED-02 to FR-BED-05)

The state of a bed is not stored. It is worked out (`bedStateOf` in
`lib/beds.ts`):

| State | When |
|-------|------|
| occupied | a resident whose stay covers today has this bed |
| blocked | the bed is marked blocked and has no resident |
| free | otherwise |

**Giving a bed** (`assignBed`). The administrator opens a room, picks a free
bed and one of the residents of that room. The server checks, under the
room's lock: the bed belongs to this room, it is in use, it is not blocked,
and no other stay has it in the same period (`bedChoiceProblem`). Because
the check and the write happen under the lock, two requests cannot put two
residents into one bed. The change is written to the security event log with
who made it, and the resident gets a notification. The same route moves a
resident to another bed of the room, or takes them out of their bed.

A bed of another room, a bed that does not exist and a retired bed all get
the same answer: "Choose a bed of this room."

**Blocking a bed** (`setBedBlocked`). One bed can be blocked with a reason
(a broken frame, for example) while the room stays in use. A bed with a
resident, living there now or moving in later, cannot be blocked: the
resident is moved first. The reason is stored on the bed; the event log
records only that it happened and who did it.

**Fewer places.** A room cannot go below the number of residents it has
(the rule of A2), and it cannot lose a bed that has a resident
(`retireProblem`), also when the remaining places would be enough.

## 5. How full (FR-BED-06)

Nothing is typed in or stored as a count. `occupancyOf` works the numbers
out from the rooms:

- **beds**: the beds in use of every room that is not closed;
- **filled**: the residents living there today, with or without a chosen bed;
- **free**: beds a new resident could get today. A blocked bed is not free.
  A room under repair has no free bed. A resident without a chosen bed still
  takes one;
- **percent**: filled of beds.

The page shows these for all dormitories, for each dormitory with a bar and
the sentence "9 of 17 beds filled, 8 free", and as a table by room type
(`occupancyByType`). A server test compares what is sent for each room with
the rows in the database.

## 6. The status and the facts of a room (FR-BED-07)

A room now has a status, **available**, **under repair** or **closed**, and
three facts: own bathroom, own kitchen, a note for staff.

- A room under repair keeps its residents and takes no new one
  (`allocationProblem`).
- "Closed" is the older "not in use" switch under a clearer name; the two
  are stored together and always agree (`roomStatusOf`, `roomData`).
- A room is never deleted. A room with a history is closed.

## 7. Adding rooms (FR-BED-08)

One room, or a range on one floor: "401 to 420" adds twenty rooms of one
type with the same number of places (`createRoomRange`). Before anything is
sent, the page says how many rooms there will be and which beds each gets.
A number the dormitory already has is skipped, left as it is, and named in
the answer. At most 50 rooms per request; the hourly limit of 300 new rooms
counts the whole range.

## 8. Faults that come back (FR-BED-09 to FR-BED-11)

`faultsByRoom` reads the fault reports of the last 60 days and those not
finished:

- **Repeat fault**: the same kind of fault reported in one room more than
  once within 60 days (the number is `repeatFaultDays` in `lib/settings.ts`).
  Such a room is marked with an icon, a border and bold text, without colour.
- **Open faults**: the number of unfinished faults in the room.
- Faults in a shared area are not counted against a room. They have their
  own table, "Common areas", one line per dormitory and area
  (`faultsBySharedArea`). There is no new table in the database for common
  areas: the list of areas is the one fault reports already use.

Only the place and the kind of each report are read for this
(`faultMarks`); no description, no reporter.

The list of rooms can be narrowed to a dormitory, a room type and "only
rooms with a free bed", and searched by room number or resident's name
(`roomMatches`).

## 9. Tests

Unit tests (`npm test` on 2026-11-29, after the rebuild of section 0:
**537 of 537** over 23 files): `tests/unit/beds.test.ts` (65 tests): the letters of the beds; bed IDs; the
plan for more and fewer places; the state of a bed, including stays that are
over, cancelled or not started; who can be given which bed; blocking and
retiring; the numbers, including "9 of 17 beds filled, 8 free" and odd data;
the status of a room; ranges; repeat faults at the 60-day boundary; shared
areas; the filters and the search.

Server tests, run on 2026-11-29 against a local development server and the
Appwrite project, with the owner's word:

- `tests/api/beds.test.ts`: **31 of 31** on the first run.
- `tests/api/accommodation.test.ts`: **43 of 43**.
- The full run of all seventeen files (`npm run test:api`): **406 of 406 in
  one run**, 1305 s. The clean-up after it reported that nothing was left
  behind.

`tests/api/beds.test.ts` covers: a new room
gets its beds; more and fewer places; the status and facts of a room; a room
under repair; a resident without a bed; giving, moving and taking out;
one bed, one resident; **two requests for one bed at the same moment**; a bed
of another room; a room and a bed in one step; blocking; a range and a
range that overlaps existing rooms; refusals for a student, a technician, a
warden, nobody and another site; invalid input; that the numbers sent agree
with the database; repeat faults in a room and in a shared area.
`tests/api/accommodation.test.ts` was changed in one place: its clean-up now
also removes the beds of its test rooms.

On the live project, on 2026-11-29, with the owner's word: `npm run
appwrite:setup` made the 7 additions the check had listed (read back: 253
present, 0 missing, no row changed); `npm run beds:create` with the write
flag created the 12 beds the dry run had listed (read back: 12 beds, all in
use, none blocked, no permissions; no allocation has a bed; a second dry
run finds nothing to create).

Checked in a browser on 2026-11-29, signed in as the test administrator,
with the owner's word:

- The numbers of the Rooms tab with the real data: 6 rooms, 12 beds, 5
  free beds, 1 room with an open fault, 0 with repeat faults, 7 residents
  without a bed; "All dormitories: 7 of 12 beds filled, 5 free", Dormitory
  A 5 of 8 with 3 free, Dormitory B 2 of 4 with 2 free; one line in the
  table by room type. They agree with the list of the dry run.
- Every room shows its two beds as "A Free, B Free" and "No bed yet" with
  the names of its residents.
- In the room of a test resident: giving bed A ("The bed was given. The
  resident has been told."), blocking bed B with a reason, unblocking it,
  and taking the resident out of the bed. The room was left as it was
  found. The event log held one entry for each step.
- The filters and the search: a name (1 of 6 rooms), part of a room number
  (1 of 6), one dormitory (2 of 6), only rooms with a free bed (5 of 6), no
  match (0 of 6).
- "Add rooms" as a range, without sending it: "20 rooms: 401 to 420. Each
  room gets these beds: A, B, C."; a range that runs backwards shows the
  problem and the button cannot be pressed.
- At 360 px: nothing overflows and each room is a card. In Lithuanian: the
  counts, the bars, the headings and the cards.

**Found and corrected in that check:** the four tabs inside the page were
36 px tall, below the 44 px of the rule for every page (the shared tab
style now has the height, and a unit test checks it); and after a change
inside a room the form kept the resident or the reason chosen for it (it
is now cleared after a change that worked). Both were checked again in the
browser. The server tests were run before these two corrections; they
change the page only, no server code.

After the rebuild of section 0 the two pages were looked at beside the
pictures at 1440 px and at 360 px (see the log in `docs/dfrmms-progress.md`).
**The server tests were not run again after that rebuild.** It added two
fields to what the server sends and two options to a range; nothing else on
the server changed.

Not tested: adding a room or a range by sending the form in a browser (the
server tests do it); changing a room's details in a browser; the table
layout above 900 px wide; a screen reader; browsers other than a Chromium
one.

## 10. Limitations and not implemented

- Since fast mode (section 11) the whole page is in both languages. Still
  English: the names the administrator typed (dormitories, room types),
  and one text the server writes: the present room of a resident in the
  list "Give a resident a room" ("Dormitory A, room 204").
- A resident is moved between beds of one room here. Moving a resident to
  another room is ending one stay and starting another, as before; a
  one-step "change room or bed" belongs to Phase 3.
- A room can be closed while residents still live in it. Since fast mode
  the form warns before saving; it still does not stop it. No new resident
  can be placed there.
- A bed promised to a resident who moves in later is shown as free today,
  because it is free today. Giving it to somebody whose stay overlaps is
  refused with "taken in that period".
- A range that fails half-way leaves the rooms it had already added; running
  it again skips them.
- All rooms and all fault marks are read in one request, without paging.
  That is fine for hundreds of rooms and was not measured for thousands.
- Server messages are English only.
- A new test resident made by `npm run appwrite:test-users` gets a room
  without beds; saving the room once, or running `npm run beds:create`
  again, gives it its beds.
- No new package was added.

## 11. Checked against the prototype again (fast mode; FR-BED-12 to 14)

Written on 2026-12-02 (`docs/fast-mode.md`, section 3: "Rooms - check it
against the prototype and fix what is missing"). Decision D79. No
addition to the database, and no change to the server.

**The check.** The page was opened at 1440 px beside the picture
`phase2-rooms-and-beds`. It has every part of the picture in the same
order: the title with "+ Add room", the five numbers, "Occupancy", "By
room type", the search with the five choices, the table with its seven
columns, the line about the letters of the beds, and "Common areas". Two
things of the picture are not on the page, both by an earlier decision
(section 0): "Print room QR codes" and the column "Last inspection". They
are in `docs/later.md`.

**What was missing was not a part of the picture.** It was this:

- **The second language (FR-BED-12).** The three older parts of the page
  (who lives where, dormitories, room types) and the notice about rooms
  made from old room numbers were written in English in the page itself.
  All their words are now in the two language files (70 texts), and the
  page reads none of them directly. The kinds of fault and the names of
  shared areas are now said in the reader's language too. The Lithuanian
  text is an unchecked draft written by the AI assistant; no native speaker
  has read it (D44).
- **A question on the page (FR-BED-13).** Cancelling a coming stay used
  the browser's own box, in English. It now asks on the page, like every
  other change: the button opens the question, and only "Yes, cancel it"
  sends the request.
- **A warning (FR-BED-14).** When the status of a room is changed to
  "closed" and somebody lives there today, the form says before saving:
  closing the room does not move them; it only stops new residents from
  being placed there. The rule itself did not change.

**Tests.** `tests/unit/rooms-words.test.ts`, 5 tests. `npm test` on
2026-12-02: **885 of 885 in 35 files**; lint, types and build pass. No
server code changed in this section, so no server tests were run.

**Seen in a browser** on 2026-12-02, signed in as the test administrator:
the three older parts in Lithuanian, and the warning for the room with two
residents (the box was closed without saving). **Not seen:** the question
for cancelling a coming stay, because the live project has no coming stay;
it is unit-tested only.

## How it works in ten lines

1. A room has a number of places; its beds are the first letters of the alphabet.
2. A room and its beds are written together, in one transaction.
3. A bed is never deleted: with fewer places it is retired, with more it comes back.
4. Which bed a resident has is one field of their stay in the room.
5. The administrator gives each bed by hand, to a resident of that room.
6. The server checks and writes under the room's lock, so one bed gets one resident.
7. Free, occupied and blocked are worked out from the rows, never stored.
8. So are the counts: beds, filled, free, percent, per dormitory and per room type.
9. The same kind of fault twice in a room within 60 days marks the room.
10. Existing rooms get their beds from a script that only creates and shows its list first.

## Questions a reviewer may ask

**Why is the state of a bed not a column?** A stored "occupied" has to be
changed every time a stay starts, ends or is cancelled, and one missed
update makes it wrong for good. Worked out from the stays and today's date
it cannot disagree with them.

**How can two administrators not give one bed to two residents?** Both
requests need the lock of the room: a row with a fixed ID that the database
lets only one of them create. The second waits for nothing; it is told to
try again, or it finds the bed taken. A server test sends both requests at
the same moment and checks that exactly one resident has the bed.

**Why does a resident without a bed count as filling a place?** Because
they live there. If they were left out, a room with two residents and no
beds chosen would look empty and a third person could be placed in it.

**What happens to bed C when a room goes from three places to two?** If
somebody has bed C, the change is refused and the administrator is told to
move that resident first. Otherwise bed C is retired: its row stays, marked
as not in use, and comes back if the room gets its third place again.

**Why not the fixed room types of the upgrade document?** The site already
had room types as rows the administrator manages, and the owner decided
that earlier decisions win. A fixed list in the code would also need a
programmer for every new kind of room.

**Does the bed change what a resident may see?** No. Access is decided by
the dormitory of the room, as before. The bed is information for the
administrator, and from Phase 9 for keys.
