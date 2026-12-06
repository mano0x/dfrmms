# The student's report form

Thesis material for Phase 4 of the upgrade (`docs/dfrmms-upgrade.md`),
Step A, on the branch `dfrmms-upgrade`: requirements FR-REP-01 to
FR-REP-08. Everything under a heading exists in the code. Section 9 says
exactly which tests were run and what was not tested.

Status on 2026-12-01: written; unit tests, lint, type-check and build pass;
the form was looked at in a browser with a test student at 1440 px and 360
px, in English and Lithuanian, and no report was sent. The three additions to the database were made on 2026-12-01 with the
owner's word (section 8). The server tests passed on 2026-12-01 (section
9). Merged into `main` and deployed on 2026-12-01 with the owner's word. Steps B and C are written (`docs/report-tracking.md`, `docs/me-too.md`); Step D
(`docs/closing.md`) is written too.

## 1. What the owner asked for

Phase 4 of the document, the part about the report form: counts in one
small row that add up; a category that starts empty and is required, with
the new categories Cleaning and Pests; "Where is it?" with my bed area, the
whole room or a common area; "How urgent is it?" with everyday examples and
the response time from the settings, and the note that staff may change the
urgency; a warning with a "Call" button for an emergency; an optional
photo; a side panel with "What happens next" and "Your latest report"; and
the dormitory, room and bed filled in from the account, never typed.

The owner had no pictures for the student's pages and chose "No, follow the
document" (D66). The page keeps the look of the site: black, white and
grey, rounded cards.

## 2. The counts (FR-REP-01)

One row of five small tiles above the tabs: all my reports, waiting, being
repaired, repaired and to be confirmed, closed. The server counts them over
all of the student's reports; the page counts nothing itself.

"Waiting" is a report nobody has started: the statuses "open" and
"assigned" together, as on this page before. The total is the sum of the
four groups (`studentCounts` in `lib/report-form.ts`), so the row cannot
show numbers that do not add up.

## 3. The category (FR-REP-02)

The list starts with "Choose a category" and nothing is chosen for the
student. A form without a category is not sent.

Two categories are new: **Cleaning** and **Pests**. They are in the
settings file (`faultCategories`), which is the one list the rules, the
form, the administrator's filter and the database script read. A cleaning
report goes to the administrator's queue like any other report: the
cleaner's role belongs to Phase 8, which is parked.

## 4. Where is it? (FR-REP-03, FR-REP-08)

Three choices: **my bed area**, **the whole room**, **a shared area** (then
the area from the list the site already has). The site says "shared area"
everywhere since module B5; the document's "common area" is the same thing.

- The dormitory, the room and the bed are never typed and never sent. The
  server reads them from the stay the student has today
  (`residenceFor`, `bedLetterOfResident` in `lib/server/accommodation.ts`).
  Anything of that kind in a request is dropped by the schema.
- "My bed area" needs a bed. A student whose bed is not set sees the choice
  greyed out with the reason beside it, and the server refuses it too. The
  administrator sets the bed on the Rooms page (decision D58: by hand).
- A fault at the bed is a fault inside the room. The question about
  entering in the student's absence is asked, a visit code is needed, and
  an emergency authorisation is possible, exactly as for the whole room.
- The bed letter is stored on the report (new column `bedLetter`), so that
  the report still says "bed B" after the student has moved. It is written
  only for "my bed area"; every other report is written as before.

Staff read "Dormitory A · Room 204, bed B" in the reports queue and
"Dormitory A, room 204, bed B" where the older English wording is used.

## 5. How urgent is it? (FR-REP-04, FR-REP-05)

Three cards, the calmest first: **Can wait**, **Needs attention soon**,
**Emergency**. Each has everyday examples and the time within which the
office first reacts. None is chosen for the student: a form without a
choice is not sent. Under the cards: "Staff may change the urgency after
checking your report."

The three stored values are the same as before (`normal`, `urgent`,
`emergency`), and so is the priority that follows from each. Only the
words changed: "Maintenance classification", "Routine", "Priority" are no
longer on the student's page.

- **The times are values no dormitory has confirmed.** They come from
  `responseHours` in the settings file (1, 8 and 48 hours). The developer
  chose them (D91, `docs/limitations.md`). Until 2026-12-06 each card said
  "(SAMPLE value)"; by the owner's order (D90) a card now shows the time
  without a mark.
- **The examples are the assistant's wording**, not a rule of the
  dormitory. The office may see some of them differently.

Choosing "Emergency" shows a box with a thick black border: "If someone is
in danger, call 112 first", one more sentence, and the button **Call 112**.
The number is `emergencyNumber` in the settings file; it is written
nowhere else. The button is a `tel:` link built from digits and "+" only.

The chosen card is marked by a thick border, bold text and a tick. No
colour is used.

## 6. The side panel (FR-REP-06)

- **What happens next**: four numbered steps, from "the dormitory office
  sees your report at once" to "you say whether it is fixed".
- **Your latest report**: the title of the newest report, its status in
  plain words, what happens next with it (the same sentence as in the
  report's details, with its real target time), when it was sent, and a
  button to "My reports". Without a report: "You have not sent a report
  yet."

The two cards about "calculated priority" that stood here before are gone;
the urgency cards say the same in plainer words.

## 7. Words and checks (FR-REP-07)

Every word of the form comes from `lib/messages/en.ts` and
`lib/messages/lt.ts` (74 new texts in each). The Lithuanian text is an
unchecked draft (D44).

Before sending, the form names the first thing that is missing, in the
order of the form and in the reader's language (`reportFormProblem`). This
only saves a round trip. The server checks every field again with its own
schema and answers in English, as on the rest of the site.

Every field has a visible name, every choice is at least 44 px tall, and
the form works at 360 px without sideways scrolling.

**Since Step B** the tab "My reports", the details of one report and the
form for changing an open report also take their words from the language
files (`docs/report-tracking.md`). The edit form checks with the same rule
as this form.

## 8. The database

`npm run appwrite:check` on 2026-12-01, project `6afa1cbf000cec97cead`:
271 items present, 3 missing.

| Addition | Why |
|---|---|
| Column `fault_reports.bedLetter` (text, 4 characters, optional) | The bed of a fault "at my bed" |
| Values "cleaning" and "pests" in the list column `fault_reports.category` | The two new categories |
| Value "bed" in the list column `fault_reports.locationType` | The third place |

No column is changed in kind or dropped, no value is removed, no existing
row is changed. Adding values to a list column is the one change the
script may make to an existing column (D33).

**Made on 2026-12-01** with the owner's word ("Yes, add them"). The script
reported 3 created. Read back the same day: the check says 272 present and
none missing; the new column is a text of 4 characters and optional; both
lists hold their old values and the new ones; the six existing reports
have the categories they had, no stored place and no bed letter, and none
of them was changed (the newest change to a report is of 2026-11-30).

## 9. Tests

Unit tests (`npm test` on 2026-12-01: **681 of 681** over 26 files).
`tests/unit/report-form.test.ts` has 28 tests: that the counts add up;
the two categories in the settings, the rules, the script and both
languages; the empty start of category and urgency; the three places; that
"my bed area" needs a bed, on the page and on the server; that a fault at
the bed counts as inside the room; how staff read the bed; that the place
is never taken from a request; that other reports are written as before;
the three cards, their examples and times, and that the times are listed
as not confirmed; the emergency warning and the "Call" link; every check before
sending and its order; that what is sent passes the server's schema; that
the form holds no English text of its own; the height of the choices; the
side panel; the list of additions in the database script. No older test
was changed.

Lint: 0 errors (4 older warnings). `npx tsc --noEmit` and `npm run build`
pass.

Server tests: `tests/api/report-form.test.ts` (10 tests), run on
2026-12-01 with the owner's word, in the run of all nineteen files:
**10 of 10**. It adds a
made-up student with a bed in a dormitory of its own and removes
everything afterwards.

The run of all nineteen files on 2026-12-01 took 1567 s. Seventeen files
passed, 444 tests. The other two, `reports.test.ts` and
`confirmation.test.ts`, did not start: their set-up failed, once on a
sign-in that the backend left unanswered for 11 seconds and once on the
answer "database unavailable, retry" from Appwrite, so their 46 tests
were skipped. Run again by themselves, those two files passed: **46 of
46** (162 s). All 490 server tests therefore passed on that day, **but not
in one run**. The project was read back afterwards and held what it held
before; one log entry of the failed set-up stayed (a test technician's
entry about a test report that no longer exists).

Seen in a browser with the test student "Test Student One" (who has no
bed set): the counts row; the empty category with Cleaning and Pests in
the list; the three cards with nothing chosen; the emergency warning with
"Call 112" (`tel:112`); "My bed area" greyed out with its reason; the
side panel; "Send report" on an empty form, which showed "Write a title of
5 to 120 characters." and sent nothing; 360 px; Lithuanian. **Not done in
the browser:** no report was sent; a student with a bed was not looked at;
the "Call" button was not pressed.

## 10. Limitations and not implemented

- The times of the first reaction are values nobody has decided. Since
  2026-12-06 the form no longer says so (the owner's order, D90): a
  dormitory office must set its own times before real use.
- The examples on the urgency cards are the assistant's wording.
- Most students have no bed set, so "my bed area" is greyed out for them
  until the administrator sets the bed.
- A report keeps the bed letter it was made with. If the administrator
  later changes the student's bed, older reports still show the old
  letter, which is the intention.
- The server's refusals are English, also for a reader of Lithuanian.
- "My reports", messages and the visit time are Step B
  (`docs/report-tracking.md`).
- "Me too" is Step C (`docs/me-too.md`): for a shared area the form now
  lists the reports that are already open there.
- "Rejected" and closing with a reason are Step D (`docs/closing.md`).
- The Lithuanian text is an unchecked draft (D44).

## How it works in ten lines

1. The server counts the student's reports by status; the page shows five numbers that add up.
2. The form starts with no category and no urgency; the student must choose both.
3. Cleaning and Pests are two more categories in the one list of the settings file.
4. The place is my bed area, the whole room, or a shared area with its name.
5. Dormitory, room and bed are read on the server from the student's stay, never from the form.
6. "My bed area" is refused when no bed is set; the bed letter is stored with the report.
7. The three urgency cards show examples and a first-reaction time from the settings file.
8. "Emergency" shows a warning with a button that calls the number of the settings file.
9. The form names the first missing thing in the reader's language; the server checks all again.
10. A side panel says what happens next and shows the newest report with its status.

## Questions a reviewer may ask

**Why can the student not type the room?** A typed room could be somebody
else's. The server knows where the student lives from the stay an
administrator recorded, and uses that. This also makes it impossible to
send a technician to another person's bed.

**Why store the bed letter on the report, when the stay already has the
bed?** The stay changes when the student moves. The report is a record of
where the fault was on the day it was reported, like the room number it
already keeps.

**Why is nothing chosen in advance for the urgency?** A choice made in
advance is the one most people leave as it is. For a question whose answer
decides how fast somebody comes, the student should decide. The category
starts empty for the same reason, and because the owner asked for it.

**Why is "my bed area" treated like the whole room for entering?** The bed
is behind the room's door. Whoever goes to it enters a room where other
people live, so the visit code and the question about entering in absence
apply in the same way.

**Why does the form check things the server checks anyway?** To tell the
student at once and in their language what is missing. The form's check is
a convenience; the server's check is the rule. A test sends what the form
would send through the server's schema to keep the two in step.

**Are the response times a promise?** Not yet. They are placeholders the
owner has not decided, and each card says so. The thesis must not present
them as the dormitory's service level.

**What happens to a cleaning report?** The same as to any report: it is
in the administrator's queue and can be given to a technician. A cleaner's
role and rounds belong to a phase that is parked.

**Could the "Call" button be made to call another number?** The number is
a value in a file of the application, not something a user can set, and
only digits and "+" reach the link.
