# The reports queue

Thesis material for Step 2 of decision D64 on the branch `dfrmms-upgrade`:
the administrator's page for fault reports, rebuilt after the owner's
prototype (`docs/prototype/admin`, picture and HTML file
`phase5-reports-queue`). Requirements FR-ADM-06 to FR-ADM-10. It replaces
the layout described in `docs/admin-main-page.md` (module U8); the rules of
that module that still hold are named in section 2.

Status on 2026-11-30: written; unit tests, lint, type-check and build pass;
the page was tried in a browser at 1440 px, 1024 px and 360 px, in English
and Lithuanian. The server tests for the new filters and orders passed on
2026-11-30 (section 9). No change to the database. Merged into `main` and
deployed on 2026-11-30. **Approved by the owner on 2026-12-01.**

## 1. What the owner asked for

"I want the administrator's Fault reports page to look like the prototype
now. … Change only the look and layout of this page. Do not change the
database." Five changes: small counts in one row with Overdue first; the
list on the left and the chosen report in a panel on the right; the
prototype's table columns; the prototype's filters; no "Users" button. To
keep: the question before any change, the header, both languages. To leave
out: everything the prototype shows that is not built.

The owner approved the assistant's plan on 2026-11-29 ("Your plan for the
Fault reports page is OK") and made the panel a new decision that replaces
the note in the prototype's read-me about keeping the separate way of
opening a report.

## 2. What stayed from module U8

| Rule of U8 | Now |
|---|---|
| The page leads with what needs action (FR-UX-26) | The same sentence under the title, now in both languages |
| Closed reports are hidden at the start (FR-UX-27) | The same; the page says "Closed reports are hidden." |
| Four cards that filter the list (FR-UX-28) | **Replaced** by six small ones (FR-ADM-06) |
| The place never shows a lone dot (FR-UX-29) | The same rule, as "Dormitory A · Room 204" under the title |
| Dates and waiting time (FR-UX-30) | In the panel: "Submitted" with "waiting 3 days" under it |
| Changes inside the report, each with a confirmation (FR-UX-31) | The same; see section 7 |
| Urgent and overdue rows stand out without colour (FR-UX-32) | The same: weight, an icon and the word "Overdue" |

## 3. The six counts (FR-ADM-06)

One row of small buttons: **Overdue**, Without technician, Emergencies
(open), In progress, Waiting for confirmation, New in the last 24 hours.
Overdue is first and has a thick black line. The others have a thin grey
one. A click shows the reports the number counts; a second click goes back
to all open reports.

The server counts all six over all reports (`summarise` in
`lib/server/reports.ts`); "In progress" was added to the counts it already
sent. The page never counts rows it happens to have loaded. When the list
is narrowed to a dormitory, a category or a search, a line says that the
numbers above still count all reports.

## 4. The layout (FR-ADM-07)

| Width | What happens |
|---|---|
| 1280 px and more | The list on the left, the chosen report in a panel on the right. The panel stays in view while the list scrolls. Until a report is chosen, the first one of the list is shown. |
| 768 to 1279 px | The table alone. A click on a title opens the report over the page; Escape or the cross closes it. |
| Under 768 px | Each report is a card; a tap opens the report from the bottom of the screen. |

The panel and the report over the page are one component
(`components/QueueReport.tsx`); only one of them exists at a time
(`lib/useWide.ts` asks the browser for the width).

## 5. The table (FR-ADM-08)

Columns as in the prototype: Report (the title, the place under it),
Category, Urgency (the priority staff work with, and under it what the
student chose, with "changed by staff" when an administrator changed it),
Status, Assigned to, Due.

"Due" is the moment the report was submitted plus the target time of its
priority (4, 24, 72 or 168 hours, from the settings file). After that
moment an unfinished report shows "Overdue" in bold with an icon, and the
row's title is bold. A finished report has no due time. The year is shown
only when it is not this year.

## 6. Filters and order (FR-ADM-09)

Five fields, each with a visible name: search (title, room or student),
dormitory, category, status, order.

- **Status** is one list: all open statuses (the start), each status, all
  reports, and the four kinds the cards count. A card and this list set the
  same thing, so the list always says what is shown.
- **Order**: most urgent first (the start), oldest first, newest first.
- All five are applied **on the server**, in the database. Nothing is
  filtered or sorted in the browser, so a second page can never hide a
  report that belongs on top.

This needed a small addition to the server's list of reports: three new
words in the query (`dormitory`, `category`, `sort`), validated like the
others (`lib/report-list.ts`). There is no change to the database.

**How "most urgent first" works without a new column.** The priority is a
word, and the database can only sort words by the alphabet. So the server
reads one priority after the other, critical, high, medium, low, each with
its oldest report first, until the page is full. The page reference is the
ID of the last row shown, as in every other order; its priority tells the
server where to go on. A reference to a report the caller may not see is
refused.

## 7. One report (FR-ADM-10)

The panel shows: the title, the place and the category; the photo; who
reported it, as a link to that student's page; whether staff may enter when
nobody is in; when it was submitted and how long it has waited; when it is
due; the description; then three things that can be changed, the history
and the report's ID.

| Change | What is needed |
|---|---|
| Urgency | A new value and a reason of at least 5 characters |
| Assign to | A technician from the list, or nobody |
| Status | One of the statuses the rules allow from the present one |

Since Phase 4, Step B the panel has two more parts
(`docs/report-tracking.md`): "Planned visit" between "Assign to" and
"Status" (a day and a time, set or removed after the same question), and
"Messages" under "Status" (the conversation with the student and the box
"Message to student", which asks "Yes, send it" before sending).

**Nothing changes with one click.** Each button only puts a question on the
page ("Change the status from "In progress" to "Resolved"?") with "Yes,
change it" and "Cancel". Only "Yes, change it" sends the request. The
server checks the role and the rule again for every change, as before; the
page's part did not change the server's.

## 8. Left out, and in which phase it comes

The owner asked for only what works today. What the prototype shows and the
page does not:

| In the prototype | Why not now | Phase |
|---|---|---|
| "Resolved this week", "Average time to fix" | Built in Phase 5, Step C (section 11) | 5 |
| "Message to student" | Written in Phase 4, Step B (`docs/report-tracking.md`): the box is in the panel under "Status". It stores nothing until the database additions of that step are made | 4 |
| "Room history", "See history" | Built in Phase 5, Step C (section 11) | 5 |
| "Merge duplicate" | Not built | 5 |
| "Export list" | Built in Phase 5, Step C (section 11) | 5 |
| Status "Waiting for parts" | Written in Phase 5, Step B, second part (`docs/technician-parts.md`): the technician's "Need parts". The list and the panel show it, with what is missing. It is stored as assigned with a mark. No filter for it yet | 5 |
| "Rejected" | Written in Phase 4, Step D (`docs/closing.md`): one more line in the list of statuses, with a reason. It is stored as closed with the kind "rejected" | 4 |
| Number of jobs beside each technician; only technicians of the right trade, dormitory and not on leave | The number is built in Phase 5, Step C (section 11). Trades and leave belong to Staff | 5; Staff |
| "External contractor" | Staff | 6 (parked) |
| Order "due soonest" | Needs a stored due time, which is a change to the database | 5 |
| Telephone number in the panel | Shown only with a reason, on the student's page (D61) | stays there |
| One button "Save and notify" | Each change keeps its own question, as the owner asked | not planned |
| "Sample rows" label | The page shows real reports | not planned |
| Orange for overdue | The site is black, white and grey | not planned |

## 9. Tests

Unit tests (`npm test` on 2026-11-30: **639 of 639** over 25 files).

- `tests/unit/reports-queue.test.ts` (28 tests): the three orders and what
  "most urgent" means; which priorities a page still has to read; that the
  server sorts and filters in the database and checks the page reference;
  the two new filters and what they refuse; words for every category,
  priority, choice, area and status in both languages; the place line; the
  moment; that every text of the page comes from the language files; the
  layout at the three widths; that an overdue report stands out without
  colour; that the three changes only ask and one place sends; that nothing
  the prototype shows beyond today's functions is on the page.
- `tests/unit/admin-today.test.ts` (26 tests): the six cards, the views,
  the sentence under the title and the waiting time in both languages, the
  due time. **Changed on purpose:** the test of the four cards became the
  test of the six cards; a comment in the file says so.

Server tests: nine new tests at the end of `tests/api/report-list.test.ts`
(the three orders; pages in the urgent order; refused page references; that
no order or filter shows a resident somebody else's report; category;
dormitory; invalid values; the counts). Run on 2026-11-30: 25 of 26 the
first time, **26 of 26** the second. The failure was in the new test: an
older test of the same file moves two reports back to one moment, to make
them overdue, and the new test expected the order they were submitted in.
It now states the rule (by time, the ID deciding between equal times). In
the full run of all eighteen files: **473 of 473**.

Seen in a browser with the test administrator, on the real reports of the
project, read-only: the six counts and what each shows; the five filters;
the three orders; choosing a report; the panel; the question before a
change and "Cancel"; the report over the page at 1024 px with Escape; the
cards and the report from the bottom at 360 px; every control at least 44
px tall and every field with a name; Lithuanian. **Not done in the
browser:** "Yes, change it" was not pressed, because the reports there are
real; the three changes go through the same server routes as before.

## 10. Limitations and not implemented

- The dormitory filter compares the name written on the report. A report
  made before a dormitory was renamed keeps the old name and is not found
  under the new one.
- In the urgent order, a report whose priority is changed while somebody is
  between two pages can appear twice or be missed once on the next page.
  Reading the list again shows it right.
- The six numbers count all reports, also when the list is narrowed. The
  page says so, but the numbers do not follow the dormitory filter.
- Still English only on this page: the lines of the history (they are
  written by the server) and the box for an emergency authorisation.
- The technician list offers every technician; it does not know trades,
  dormitories or leave.
- The Lithuanian text is an unchecked draft (D44).

## 11. What Phase 5, Step C added (FR-ADM-11 to 14, NFR-10)

Written on 2026-12-02, in fast mode (`docs/fast-mode.md`). Decisions D76
and D77. No addition to the database was needed.

**A report that cannot be read (NFR-10).** Before, every failure of
reading a report was answered "Report not found.", also when the database
simply did not answer. Now only "no such report" is "not found" (404).
Anything else is "The report could not be read right now. Please try again
in a moment." (503). The rule is `readFailure` in `lib/queue-extras.ts`.

**Jobs per technician (FR-ADM-11).** In "Assign to", each name shows how
many unfinished jobs that technician has now: "Jonas · 3 jobs". Unfinished
means assigned and waiting for the visit, or in progress. The server counts
them over all reports (`GET /api/reports/extras`, administrators only), and
the page reads them again after every change.

**Room history (FR-ADM-12).** The panel of a report shows how many earlier
reports came from the same place, and how many of them were of the same
category. "See history" lists the newest five: title, category, status and
day. No name of a person. The same place is the same room of the same
dormitory (a fault at a bed counts for its room), or the same shared area
of it. `GET /api/reports/{id}/place`, administrators only.

**Two more numbers (FR-ADM-13).** Beside the six cards:

- "Resolved this week": reports that are resolved or closed and were marked
  as resolved since Monday, 00:00 on the dormitory's clock.
- "Average time to fix": the average time from "sent" to "marked as
  resolved", over the repairs of the last 30 days (`averageFixDays` in the
  settings file). With no repair in that time it says "No repair yet"; no
  number is made up.

They are figures, not filters. A report sent back as "not fixed" is no
repair. A report without the time of its repair is left out: the three old
resolved reports of the live project have none, so they are not counted.

**Export list (FR-ADM-14).** A button above the list. The file holds what
the filters show now, in the order of the list, with the columns of the
list: report, place, category, urgency, the student's choice, status,
assigned to, submitted, due, overdue, resolved. It holds **no name,
account ID, telephone number or e-mail address of a student**, and no
description. `POST /api/reports/export`, administrators only.

- **Safe to open in Excel.** A value that begins with = + - or @ would be
  run as a formula; it gets an apostrophe in front and is plain text. Tabs
  and line breaks inside a value become spaces. Every value is in double
  quotes. The file starts with the UTF-8 mark, so Lithuanian letters stay
  right, and its lines end as Excel expects.
- **Recorded.** Each export is an entry in Security events: which
  administrator, when, how many reports, which filters. The text that was
  searched for is not written (it may be a name). The entry is saved in a
  transaction before the file is sent: no entry, no file.
- **Limits.** 20 exports an hour for one administrator; at most 2000
  reports in one file (both in the settings file).
- **The separator is ";"** (`exportSeparator` in the settings file), as
  Excel with Lithuanian regional settings expects. Excel with English
  regional settings shows such a file in one column; then the setting is
  changed to ",".

**Tests of Step C.** Unit tests: `tests/unit/queue-extras.test.ts`, 23
tests; `npm test` on 2026-12-02: **872 of 872 in 33 files**; lint, types
and build pass. One older unit test listed these features as "not built"
and was updated. Server tests, run on 2026-12-02 at the end of the section (allowed by the owner's order of 2026-12-01), local development server, live project, test accounts only: `tests/api/queue-extras.test.ts` (12 new tests) with three older files this section touches (`admin-today`, `report-list`, `reports`): **75 of 75 in one run** (274 s). Nothing was left behind, and the project read back the same as before the run.

**Seen in a browser** on 2026-12-02, signed in as the test administrator,
with the real reports of the live project (read only): the two numbers (0
and "No repair yet"), the jobs beside the technicians' names, "Room
history" with its list, and one export, which the browser saved as
`reports-2026-12-02.csv`. That one export is in the security log under the
test administrator. A fault was found there and corrected: two boxes of
the panel had the same key.

**Left out:** see `docs/later.md`, section 1.

## How it works in ten lines

1. The server counts six kinds of report; the page shows them as six buttons.
2. A button, like the status list, chooses which reports are shown.
3. Search, dormitory, category, status and order are sent to the server.
4. The server filters and sorts in the database and returns one page.
5. "Most urgent first" reads critical, then high, medium, low, oldest first in each.
6. The table shows title and place, category, urgency, status, technician and due time.
7. Due is the submission time plus the target time of the priority; later is "Overdue".
8. On a wide screen the chosen report is beside the list; otherwise it opens over the page.
9. Urgency, technician and status are changed there; each change first asks.
10. Only "Yes, change it" sends a request, and the server checks role and rule again.

## Questions a reviewer may ask

**Why is the list sorted on the server and not in the browser?** The
browser holds one page of 25 reports. Sorted there, the most urgent report
of the second page would never reach the top. Sorted in the database, the
order is true for the whole list.

**Can a title typed by a student run something in Excel?** Not through the
export. A value that begins with = + - or @ gets an apostrophe in front,
which makes it text; every value is quoted. This is tested with a report
whose title begins with "=".

**Why is the export a POST?** It writes an entry to the security event
log. A request that writes must come from this site; a link on another
site must not be able to start it.

**Why is the search text not in the log entry?** It may be a person's
name. The entry says only that there was one.

**Why not add a number column for the priority and sort by it?** That would
be simpler and is the better design. The owner ruled out a change to the
database for this step. Reading one priority after the other gives the same
order with at most four small queries.

**Why does the status list also contain "Overdue" and "New"?** They are not
statuses. But the cards and the list choose the same thing, and with two
separate controls the page could show "Overdue" in one and "All open
statuses" in the other. One list cannot contradict itself.

**Why do the counts not follow the dormitory filter?** They come with the
first page as counts over everything, which is what the first line of the
page needs. Counting again for every filter is nine more queries per
change. The page says that the numbers count all reports.

**Could a student use the new filters to see other reports?** No. The
caller's own limit (a student's own reports) is part of every query, also
of each priority's query in the urgent order, and a page reference must be
a report the caller may see. A server test asks as two students.

**Why is the telephone number not in the panel, as in the prototype?** By
decision D61 an administrator sees it only after giving a reason, and each
look is logged. The panel links to the student's page, where that is done.

**Why a question before every change, when the prototype has one "Save"
button?** The owner asked to keep it. A wrong click in a list of reports
changes somebody's repair; the question costs one more click and names
exactly what will change.
