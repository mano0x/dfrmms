# Emergency help without signing in (FR-UX-03)

Written on 2026-12-08. Group E of the owner's order of 2026-12-07, item 21.
Decision D109.

## 1. What the owner asked for

"An emergency help page without signing in." Requirement FR-UX-03 of the
ease-of-use list said more: "Emergency? Call 112" and the dormitory's duty
numbers; an administrator edits them; the page returns only these numbers
and no personal data; only 112 is seeded.

## 2. The page

`/emergency` opens for everybody, signed in or not. It shows:

- "Emergency? Call 112" in big letters, as a telephone link, with one
  sentence on when to call it.
- "Duty numbers of the dormitories": for each dormitory in use that has a
  number, its name and the number as a telephone link. Without any number
  the page says "No duty number is entered yet. In an emergency call 112."
- One line that a fault that is not urgent is reported after signing in.

The link "Emergency help" is in the foot of the first page, the user
manual, the privacy notice and the poster, and on the Help page of a
signed-in person. **The sign-in page and the two password pages do not
have it**; the first page, one step before sign-in, does.

If the numbers cannot be read, the page still opens and still says to
call 112.

## 3. Setting a duty number

On the administrator's page "Notices" (`/admin/notices`), the box "Duty
numbers for emergencies": one field for each dormitory in use and the
button "Save the number". The page asks first and says that anybody can
see the number without signing in. An empty field takes the number off
the page. Under each field the page says when the number was set and by
whom.

**The system itself knows only 112** (`emergencyNumber` in
`lib/settings.ts`). No duty number is made up: until an administrator
enters one, none is shown.

## 4. Rules on the server

| Rule | Where |
|---|---|
| The public page reads only the name, whether the dormitory is in use and its duty number, and passes on only the name and the number | `dutyNumbers` in `lib/server/emergency.ts`; `publicNumbers` in `lib/emergency.ts` |
| The page is made for each request on the server; the browser part asks the server for nothing | `await connection()` in `app/emergency/page.tsx` |
| **No address under `/api` answers without a session.** Both addresses of the duty numbers are for administrators | `GET /api/emergency`, `PATCH /api/emergency/<id>`: `requireCaller(request, ["admin"])` |
| A number is empty, or 3 to 15 digits written with digits, spaces and `+ ( ) -`, at most 30 characters | `dutyPhoneSchema` |
| Only for a dormitory the server knows and that is in use; otherwise "not found" | `setDutyPhone` |
| At most 30 changes an hour for one administrator; a refusal is logged | `dutyPhoneLimitProblem`, `dutyPhoneChangesPerHour` in `lib/settings.ts` |
| The number and its log entry are one transaction. **The log names the dormitory and never the number** | `setDutyPhone`, `dutyPhoneDetail` |
| The public page uses what it read for 60 seconds; a saved number clears that at once on the same server | `kept` in `lib/server/emergency.ts`, `dutyNumbersCacheSeconds` |

## 5. Data

Three new columns in the table `dormitories`, added on 2026-12-08 with the
owner's approval: `dutyPhone`, `dutyPhoneSetAt`, `dutyPhoneSetById`. One
new type of security event, `duty-phone-set`. No new table.

**Personal data:** a duty number is a telephone number. It is meant to be
the number of a desk or a duty phone, and the editor says "Enter only a
number that may be public". Nothing stops an administrator from entering
a person's own number; it would then be public. Which administrator set
the number is stored and shown to administrators only.

**A changed wording of an older rule.** Until 2026-12-08 the public pages
showed text only and read nothing from the database. `/emergency` and
`/poster` now read the duty numbers on the server. They still read no
account, and the browser still calls no address under `/api`.

## 6. Tests

**Unit tests:** `tests/unit/emergency.test.ts`, 13 tests (FR-UX-03).

**Server tests:** `tests/api/emergency.test.ts`, 5 tests (FR-UX-03: 3,
FR-UX-19: 1, FR-UX-15: 1), run on 2026-12-08 through the local server
against the live project: **5 of 5** in the first run. Checked: the page
opens without a session and for every role and holds the link to 112 and
no e-mail address; the list is refused without a session (401) and for a
student, a technician, a warden and a cleaner (403); a number is refused
from another site, with seven bodies that are no telephone number, and
for a dormitory the server does not know; after all refusals the rows of
the dormitories were as before and the log held no `duty-phone-set`.

**Saving a duty number was not run by a test and not done by hand.** It
would change the row of a real dormitory and show a made-up number on a
page everybody can open. The owner does this step with the real number.

**Browser:** looked at on 2026-12-09, on the local server, with a browser without a window (Edge, driven by a script) and test accounts; every question was closed with "Cancel", and the only request that was not a read was the sign-out. Without signing in, `/emergency` showed the title, the box "Emergency? Call 112" with a link that dials 112, the heading of the duty numbers with the sentence "No duty number is entered yet. In an emergency call 112.", and the line about faults that are not urgent. The page had no sign-in field and no e-mail address, and did not scroll sideways at 1280 px or at 360 px; in Lithuanian its title was "Pagalba nelaimės atveju". The link "Emergency help" was in the footer of the first page and on the Help page of a test student. On the Notices page of the test administrator the box "Duty numbers for emergencies" showed one field for each of the two dormitories, both empty ("Not entered yet"), and the links to the two public pages; a made-up number was typed, the question said that the number becomes public and that the change is logged, and it was closed with "Cancel". **Not seen:** a duty number on the public page, because none was saved.

## 7. Limitations and not implemented

- **No duty number is entered.** The live project shows only 112 until
  the owner enters the real numbers.
- One number for one dormitory. No second number, no hours, no name.
- The 60 seconds are kept in the memory of one server. On the hosted
  site several servers can run, so a new number can take up to a minute
  to show everywhere.
- The page is not a way to send an alarm: it only shows numbers.
- Nothing checks that a number is right or is answered.
- The Lithuanian text is an unchecked draft.

## How it works in ten lines

1. Anybody opens `/emergency`.
2. The server part of the page reads the dormitories.
3. It keeps only the name and the duty number of those in use.
4. The page shows "Call 112" and those numbers as telephone links.
5. If the reading fails, it shows "Call 112" alone.
6. An administrator opens Notices and types a number for a dormitory.
7. The page asks, because the number becomes public.
8. The server checks the person, the dormitory, the number and the hourly limit.
9. It stores the number and a log entry together; the log does not hold the number.
10. The public page shows the new number.

## Questions a reviewer may ask

**Does a page without sign-in open a way into the system?** It reads two
columns of one table on the server and has no input. No address under
`/api` was opened for it.

**Why not a public `/api` route?** Every route of this system asks who
the caller is. Keeping that rule without an exception is worth more than
a second way to read two columns.

**Can somebody put a false number on the page?** Only an administrator,
from this site, after a question; each change is in the security events
with the administrator's account.

**Why is the number not in the log?** The log is read by more people
over a longer time than the page. It says that the number of a dormitory
was set, and by whom.
