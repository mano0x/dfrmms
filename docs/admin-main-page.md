# The administrator's main page

> **Note of 2026-11-30.** The layout described here was replaced by the
> reports queue of decision D64: six small counts, a panel beside the list,
> other columns and filters. See `docs/reports-queue.md`, which also says
> which rules of this module still hold. This file is kept as the record of
> module U8 as it was approved on 2026-11-29.

Thesis material for module U8 on branch `feature/dormitory-portal`
(FR-UX-10 and FR-UX-26 to FR-UX-35 of the owner's add-ons of 2026-11-28).
Everything under a heading exists in the code. Section 6 says exactly which
tests were run and what was not tested.

Status on 2026-11-28: implemented; unit tests, lint, type-check and build
pass. All 350 API tests of the project passed on this code in one run on
2026-11-28, and the pages were checked by hand in a browser (section 6).
Approved by the owner on 2026-11-29. Not merged into `main` and not deployed.

## 1. Purpose

The old page was called "Admin console". It opened with "Every open report
has a technician assigned", showed four totals that led nowhere, listed
closed reports among the open ones, and let a status be changed by a slip
of the hand in a table row. The page now answers one question first: what
needs me today?

## 2. What needs action, and the four cards

Pure functions in `lib/admin-today.ts`; the numbers come from the server.

**The opening sentence** (`leadSentence`) names the most pressing thing:
"1 emergency report is not finished.", "2 reports are overdue.". Only when
nothing waits does it say "Nothing needs your action right now."

**"Needs action today"** (`needsAction`) lists, most pressing first:
unfinished emergencies, overdue reports, reports without a technician, and
what came in during the last 24 hours. A line with a count of zero is not
shown. Repaired reports waiting for the resident's answer are not listed:
they need nothing from the administrator.

**The four cards** (`todayCards`), always in this order:

| Card | Counts | Clicking it shows |
|------|--------|-------------------|
| New | reports submitted in the last 24 hours, whatever happened since (D47) | those reports |
| Without technician | open reports nobody is assigned to | those reports |
| Overdue | unfinished reports past the target time of their priority | those reports |
| Waiting for confirmation | reports marked as resolved | those reports |

Every number is counted by the database over all reports, not over the page
that happens to be loaded, and the list a card opens is filtered by the
same rule on the server. An API test checks that a card's number equals the
number of reports its view lists.

## 3. The list

- **Active first.** The page opens with every report that is not closed
  (`DEFAULT_VIEW`). Closed reports appear under "Closed reports" or "All
  reports" (`viewFilter`). Within a view the newest report is first.
- **Location** (`locationText`): "Dormitory A, room 204", "Dormitory A,
  kitchen (shared area)", or "No location". Never a lone dot.
- **Date and waiting time** (`formatDay`, `waitingText`): "28 Nov 2026" in
  the dormitory's time zone, and "waiting 3 days" for a report that is not
  closed. The waiting time is the real time since submission, rounded down.
- **Labels, not controls.** Status and technician are shown as labels.
- **Rows that stand out** (`rowMarks`): an unfinished emergency, an urgent
  or an overdue report has a bold title, a warning icon and the filled
  "overdue" label. No colour is used; a screen reader hears "needs
  attention".
- **On a phone** each report is a card that opens the report; from medium
  width the list is a table.

**Why a report without a location existed.** The rows the owner saw with
"." as their location were test rows that a running test had put in place
without a dormitory and a room. Every real report has both. The page now
says "No location" for such a row, and the test gives its rows a place.

## 4. Changes inside the report, with a confirmation

Opening a report shows three boxes: status, technician, priority. Each has
a list and a "Change" button. The button sends nothing: it asks, directly
under itself and in words,
for example "Change the status from "Open" to "Closed"?" or "Give this
report to Tomas Tomaitis?". Only "Yes, change it" sends the request. The
server applies its own rules as before (`lib/access.ts`); the page only
offers what those rules allow.

After a change the list and the counts are read again from the server.

## 5. Users, title and role

Users have their own page, `/admin/users`, linked from the navigation and
from the main page. It lists everyone who can sign in and has one "Add
user" button that opens the form. The routes behind it are unchanged
(`/api/users`, administrators only).

The main page is called "Fault reports". The role is shown once, as the
label beside the logo; the second "Administrator" under the name is gone.

## 6. Tests

Unit tests (`npm test` on 2026-11-28: 401 of 401 over all files):
`tests/unit/admin-today.test.ts` (17). The opening sentence in every case;
the order of what needs action; the four cards and their filters; that
every view gives a filter the server accepts; the default view; the
location in every case including none; the date; the waiting time at its
boundaries; which rows stand out.

API tests: `tests/api/admin-today.test.ts` (13 tests; 13 of 13 on
2026-11-28 against a local development server and the Appwrite project;
the full run of that day: 350 of 350 in one run). It covers: no list or counts without a session; invalid
filter values; a resident using the new filters still gets only their own
reports and no counts; each view against four reports of a test resident,
one of them put in place as thirty hours old; each count against the
database; and that a card's number equals what its view lists.

Checked by hand in a browser on 2026-11-28, with five reports of a test
resident that were created for the check and removed afterwards: the first
sentence, the list of what needs action, the four cards and the filter of
one of them, the rows with their place, date and waiting time, a report
without a place, the cards below 768 px and at 360 px, a change of
technician with "Cancel" and with "Yes, change it" by keyboard, and the
users page. One fault was found and corrected: the confirmation appeared
out of sight; it is now directly under the button that was pressed.

Not tested: in the browser, changing a status and a priority, the table
layout after that correction, and adding a user; a screen reader.

## 7. Limitations and not implemented

- "New" is about time, not about whether anybody looked: a report closed an
  hour after it came in is still counted as new until 24 hours have passed.
- "Without technician" counts open reports. A report whose technician was
  removed while work was under way goes back to open and is counted.
- Counts change while the page is open; they are read again after every
  change made on the page, not by themselves.
- On a phone the role label beside the logo is hidden for lack of room, so
  there the role is not shown at all.
- The "Today" lines for staff are the administrator's; a technician's own
  "today" list is part of FR-UX-14.
- Users cannot yet be edited or removed (module B7).

## How it works in ten lines

1. The server counts emergencies, new, unassigned, overdue and resolved reports.
2. The page's first sentence names the most pressing of them.
3. "Needs action today" lists what is not zero, most pressing first.
4. Four cards show four of the counts; clicking one filters the list.
5. The filter is applied by the server, by the same rule as the count.
6. The list opens with everything that is not closed.
7. Each row shows place, date, waiting time, and labels for status and technician.
8. Urgent and overdue rows are bold with an icon, without colour.
9. Changes are made inside the report and sent only after "Yes, change it".
10. Users live on their own page.

## Questions a reviewer may ask

**Why can a status no longer be changed in the list?** A list is scrolled
and tapped quickly. One wrong tap closed a report and sent messages to two
people. Inside the report the change is deliberate and confirmed.

**Is the confirmation a security control?** No. It prevents mistakes. What
an administrator may change is decided on the server, as before.

**Why count on the server and not on the page?** The page holds 25 reports
at a time. A count over those would be wrong as soon as there are more.

**Why does a card count closed reports under "New"?** "New" means "came in
since yesterday". It shows the day's intake, including what was already
dealt with. What still needs work is under the other cards.
