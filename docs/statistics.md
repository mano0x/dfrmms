# Statistics

Fast mode, section 6 (`docs/fast-mode.md`). Written on 2026-12-02.
Requirements FR-STA-01 to FR-STA-07. Decision D83. Prototype picture:
`phase7-statistics` in `docs/prototype/admin`.

**State on 2026-12-02:** built, unit-tested and server-tested. Nothing
new in the database. On the live site since 2026-12-02.

**Added on 2026-12-08 (Group E of the owner's order of 2026-12-07, item
18):** a period between two typed days, the numbers of one dormitory, and
the reports behind a number. Requirements FR-STA-09 and FR-STA-10,
decision D108, section 12 below. On the public address since 9 December
2026. The monthly summary to print is described in `docs/poster.md`.

## 1. What the owner asked for

"Statistics: counts for a period, by category, by dormitory, per
technician, repeat faults, export. No charts." The simplest version that
really works; extras go into `docs/later.md`.

On 2026-12-05 the owner asked for graphs after all ("make it possible to
visualize the data in graphs"). They are section 11.

## 2. The page and the period (FR-STA-01, FR-STA-07)

The page "Statistics" (`/admin/statistics`) is for administrators only.
At the top are the period and "Export report".

| Period | From | To |
|---|---|---|
| This month | The first day of the month, 00:00 | Now |
| Last month | The first day of the month before, 00:00 | The first day of this month, 00:00 |
| Last 90 days | 90 days ago | Now |
| All time | The beginning | Now |

A month is the month of the dormitory's clock (Vilnius), in summer and in
winter time. A period that is not in this list is refused by the server.

Nothing is stored for the statistics. Every time the page asks, the
server reads the fault reports and counts (`statisticsFor` in
`lib/server/statistics.ts`; the rules are in `lib/statistics.ts`).

## 3. Which period a number belongs to (FR-STA-02)

| What | Belongs to the period in which |
|---|---|
| A report | it was sent |
| A repair | it was marked as resolved |
| A rating | the student confirmed the repair |
| "Open now", "Overdue" | counted today, whatever the period |

A repair is a report that is resolved or closed, carries the time it was
marked as resolved, and was not rejected as "not a fault". Reports that
were resolved before that time was stored are not in the averages; the
page says so in a line at the bottom.

## 4. The five numbers (FR-STA-02)

| Number | How it is counted |
|---|---|
| Reports received | Reports sent in the period |
| Average time to fix | From "sent" to "marked as resolved", over the repairs of the period. Shown as "2 d 4 h" |
| Fixed within target time | The share of those repairs that were marked as resolved within the target time of their priority (4, 24, 72 or 168 hours, from the settings file) |
| Reopened by students | Reports sent in the period that the student sent back as "not fixed" at least once |
| Student rating | The average of the stars (1 to 5) students gave when they confirmed, to one decimal place |

When there is nothing to count, the page says "No repair yet" or "No
rating yet". It never shows a zero as if it were a result.

## 5. The tables (FR-STA-03, FR-STA-04)

**Reports by category:** the reports sent in the period, their share,
and the average time of the repairs of that category.

**By dormitory:** every dormitory has a line, also with no reports:
reports sent in the period, open now, overdue now, average time. Older
reports carry only the name of the dormitory; they are matched to the
present names.

**Technician workload:** each technician with open jobs, repairs or
ratings: open jobs today (assigned or in progress), repairs in the
period, their average time, and the average rating. The name is the
present name of the account.

No table names a student, and no line carries the ID of an account or of
a report. A unit test and a server test read the whole answer for that.

## 6. Repeat faults (FR-STA-05)

"Same place, same category, more than once in 60 days. These repairs are
not holding." The box has a thick black border.

- A place is a room (a fault at a bed is a fault in its room) or a shared
  area of a dormitory. It is the same rule as "Room history" in the
  reports queue (`samePlace` in `lib/queue-extras.ts`).
- The 60 days are always the last 60 days up to today; the period of the
  page does not change this box. The number is `repeatFaultDays` in the
  settings file, the same as on the Rooms page.
- Rejected reports are not faults and do not count.
- The ten places with the most reports are listed.

## 7. The export (FR-STA-06)

"Export report" saves the page as one CSV file: the five numbers, then
the four tables, each under its heading, in the language of the page.

- The cells are made safe for a spreadsheet program in the same way as
  the export of the reports queue (a value that begins with = + - @ gets
  an apostrophe; `csvFile` in `lib/queue-extras.ts`).
- Every export is written to the security event log before the file is
  returned, in a transaction (type `statistics-exported`, with the
  period).
- Limit: 20 exports an hour for one administrator, one request at a
  time. A refusal by the limit is logged.
- The file holds the names of technicians and dormitories. It names no
  student.

## 8. Data

Nothing new is stored and the database has no addition.

| What | Where | Who reads it |
|------|-------|--------------|
| The numbers | Counted from `fault_reports` each time; not stored | Administrators |
| Per technician: open jobs, repairs, average time, average rating | Counted; not stored | Administrators |
| That an administrator exported, when, and which period | `security_events`, type `statistics-exported` (no new column) | Administrators |

The numbers about one technician say something about that person's
work. They are for administrators only. A rating is shown to the
technician of that report already (Phase 4); here it is an average.

## 9. Tests

**Unit tests:** `tests/unit/statistics.test.ts` (19 tests, the rules) and
`tests/unit/statistics-pages.test.ts` (14 tests, the server part, the
addresses, the page and the words), titles FR-STA-01 to 07. `npm test` on
2026-12-02: **957 of 957 in 40 files**; lint, types and build pass. Two
older unit tests listed Statistics among the sections that are not built;
they were updated (two are left).

**Server tests:** `tests/api/statistics.test.ts`, 10 tests, run on 2026-12-02 at the end of the section together with the older file `queue-extras.test.ts` (12 tests; its server module now shares a function with the statistics), local development server, live project, test accounts only. **22 of 22 in one run, 145 s.** Two test reports were sent, counted, assigned to the test technician, found as a repeat fault and removed again, with their history; the exports of the run were removed from the security log. Read back after the run, the same as before it: 6 reports, 7 history lines, 2 notifications, 259 security events.

**Browser:** opened on 2026-12-02 on the local server, signed in as the
test administrator, with the real reports of the live project, read
only. Seen: "This month" (0 reports received, one technician with one
open job, Dormitory A with one open and one overdue report) and "All
time" (6 reports: 3 electrical, 2 furniture, 1 plumbing); the page in
Lithuanian; the page at 360 px without sideways scrolling (wide tables
scroll inside their box). **Not seen in a browser:** "Export report"
pressed (the server tests exported), a repeat fault, a rating, an average
time (the real reports have none of these), the page at 1440 px.

The development server had to be started again once: it kept an older
copy of a server file after a function in it was made public, and
answered "is not a function". The build was never affected.

## 10. Limitations and not implemented

- With today's real reports every average says "No repair yet": the
  resolved reports are from before the time of the repair was stored.
  The averages, the share in time and the ratings were checked with
  made-up reports in the unit tests, and with test reports on the
  server, not with real ones.
- Every request reads all reports (up to 5,000) and counts again. That
  is right for a dormitory; a much larger system would store totals.
- "Reopened by students" counts reports, not how often each was sent
  back.
- A report counts for the technician it is assigned to now, also when
  another technician worked on it before.
- A technician's rating is shown as an average without saying over how
  many ratings. One rating looks like a result.
- A repeat fault compares the category the student chose. Two different
  plumbing faults in one room count as a repeat.
- (Until 2026-12-08: no period chosen by date. Since Group E there is
  one: section 12.) No comparison with the period before.
- The Lithuanian text is an unchecked draft.
- Left out on purpose: see `docs/later.md`, section 6.

## 11. Graphs (FR-STA-08, added on 2026-12-05)

Four bar graphs stand between the five numbers and the tables:

| Graph | Bars |
|---|---|
| What happened to the reports | received, repairs done, fixed within the target time, reopened by students |
| Reports by category | one bar for each category that has a report |
| Reports by dormitory | one bar for each dormitory, also one with no report |
| Repairs by technician | one bar for each technician |

- **No new data and no server change.** The graphs are made from the
  answer the page already has (`chartsOf` in `lib/statistics.ts`). They
  show the same numbers as the tables.
- **No library.** A bar is two SVG rectangles: a grey one for the full
  width and a black one for the value (`components/BarChart.tsx`). The
  longest bar of a graph is its largest number (`barWidths`); a value
  that is not zero never gets a bar thinner than 2 % of the width, so it
  can be seen.
- **Nothing is said by the drawing alone.** Each bar has its label and
  its number as text. The drawing is hidden from screen readers
  (`aria-hidden`), which read the label and the number.
- Black and grey on white (NFR-03). No inline style, so the content
  security policy stays as it is.
- "Export report" (FR-STA-06) is unchanged: the file has the numbers, not
  the graphs.

**Tests:** three new unit tests of the rules in
`tests/unit/statistics.test.ts` and one of the page in
`tests/unit/statistics-pages.test.ts`. The older test "numbers and tables
only: no chart" was **replaced on purpose**: the owner's "No charts" no
longer holds. `npm test` on 2026-12-05: 1059 of 1059 in 47 files.

**Browser:** seen on 2026-12-05 on the local server as the test
administrator, with the real reports, read only: "This month" (1 report)
and "All time" (7 reports: 4 electrical, 2 furniture, 1 plumbing; all 7
in one dormitory), at desktop width and at 360 px without sideways
scrolling. Not seen: Lithuanian, 1440 px, a graph of repairs with a value
(no real report has a stored repair time).

**Limits:** bars only, no lines over time and no pie. A graph of one bar
says little. With today's real data three of the four bars of the first
graph are empty.

## 12. Group E: a period by date, one dormitory, the reports behind a number

Added on 2026-12-08. What the owner asked for: "Statistics: a period by
date, a filter by dormitory, clicking a number to see its reports."

### 12.1 A period between two days (FR-STA-09)

The list of periods has a fifth choice, "Between two days", with a field
for the first and one for the last day.

- The days are days of the dormitory's clock. **Both count in full**,
  also on the two days a year the clocks change.
- At most 366 days. The first day is not later than today.
- A missing day, a day that does not exist and days in the wrong order
  are refused by the page and again by the server (400).
- The four fixed periods work as before.

### 12.2 One dormitory (FR-STA-09)

A list "Dormitory" beside the period: "All dormitories" or one. With one
chosen, **every number is counted from the reports of that dormitory
alone**, also the technicians' numbers and the repeat faults. The server
takes the dormitory only from its own list; any other value is refused
(400).

The file of an export and its log entry say the typed days and whether
one dormitory was chosen.

### 12.3 The reports behind a number (FR-STA-10)

Nine numbers can be opened: received, repaired, repaired within the
target, sent back, rated; the reports of one category; and for one
dormitory its reports, its open reports and its overdue reports.

- A number that counts something is a button with a frame and a name
  for screen readers. A zero is plain text.
- The list opens under the cards: title, category, status, day sent,
  place. **No student, no technician, no ID.** The newest first, at most
  200, and the page says how many there are in all.
- The server counts the list again with the same rule as the number, for
  administrators only, and writes nothing
  (`GET /api/statistics/reports`).
- The list belongs to the numbers on the page: it cannot be opened while
  they are being loaded again, and it closes when the period or the
  dormitory changes.
- **The numbers of the technicians cannot be opened.** The answer of the
  statistics carries no account ID, and a list by name would be wrong for
  two technicians of the same name.

### 12.4 Rules on the server

| Rule | Where |
|---|---|
| The period is worked out before anything is read | `askedOf` in `lib/server/statistics.ts`; `rangeBounds`, `askedBounds` in `lib/statistics.ts` |
| The dormitory must be one the server knows | `counted` |
| Which number, from a fixed list | `STAT_PICKS`, `statisticsReportsSchema` |
| Which reports a number counts | `pickedReports`, the same sets as `statisticsOf` |
| What a line of the list holds | `reportsBehind`, `ListedReport` |
| A duplicate is not a repeat fault | `repeatFaults` |

### 12.5 Data

Nothing is stored and no table or column was added. The answer of the
numbers now also holds the names and the IDs of the dormitories, for the
list to choose from. An ID of a dormitory is no account.

### 12.6 Tests

**Unit tests:** `tests/unit/statistics-scope.test.ts`, 19 tests
(FR-STA-09: 9, FR-STA-10: 9, FR-STA-05: 1).
`tests/unit/statistics-pages.test.ts` and `tests/unit/statistics.test.ts`
were **changed on purpose** with dated comments (five choices of period;
a line of a dormitory has a key; the page asks with an object).

**Server tests:** four new tests in `tests/api/statistics.test.ts`
(FR-STA-09: 2, FR-STA-10: 2). They ran on 2026-12-09 in the run of all
server tests, through the local server against the live project: the
file passed, **14 of 14**. Checked: two typed days
give numbers; eight wrong askings are refused; with each dormitory the
narrowed total is the number of that dormitory's line; an unknown
dormitory is refused; the list is refused for everybody but an
administrator and for a number that is not in the list; the list is as
long as the number, newest first, each line with exactly eight fields
and no ID. One older server test was **changed on purpose**: FR-STA-04
(the answer has twelve fields; it holds IDs of dormitories and still no
ID of an account, a student or a report).

**Browser:** looked at on 2026-12-09, on the local server, with a browser without a window (Edge, driven by a script) and test accounts; every question was closed with "Cancel", and the only request that was not a read was the sign-out. The Statistics page of the test administrator offered five periods, the fifth "Between two days". With it chosen, two fields for a day appeared with the sentence that both days count in full on the dormitory's clock; the first of the month and today were typed and the numbers loaded. The dormitory filter offered all dormitories and each of the two. Five numbers stood in a frame; pressing "Reports received" opened the list "Reports behind the number" with its count and the columns Report, Category, Location, Status and Sent, and "Close the list" closed it. With one dormitory chosen the numbers loaded again. The page did not scroll sideways at 360 px. **Not seen:** the list behind each of the other numbers, and a period that the server refuses.

### 12.7 Limitations

- No comparison of two periods.
- A typed period is at most 366 days.
- The list of reports shows at most 200 lines and cannot be exported.
  A line cannot be clicked to open the report.
- The numbers of the technicians cannot be opened.
- "Open now" and "overdue" are counted today, whatever period is chosen.
- What is wrong with two typed days is said in English only.
- The Lithuanian text is an unchecked draft.

## How it works in ten lines

1. Only an administrator opens "Statistics".
2. The page asks the server for one of four periods.
3. The server reads every fault report and counts; nothing is stored.
4. A report counts where it was sent, a repair where it was resolved.
5. "Open now" and "Overdue" are counted today.
6. The answer has five numbers and four tables.
7. It names technicians and dormitories, never a student.
8. Repeat faults are the same place and category twice in 60 days.
9. "Export report" makes one file that is safe for a spreadsheet.
10. Every export is written to the security event log first.

## Questions a reviewer may ask

**Can a technician or a warden see these numbers?** No. Both addresses
let in administrators only, and the server function checks the role
again. The server tests try each role.

**Why is nothing stored?** Stored totals can be wrong after a report is
changed. Counting from the reports each time is always right, and a
dormitory has few reports.

**Why is there no "suggested action" as in the picture?** The system
does not know what should be done about a radiator. A made-up suggestion
would look like advice. The box says where the fault came back; the
office decides.

**Is a technician's rating fair to show?** It is the average of what
students gave on that technician's reports, for administrators only.
With few ratings it says little, and the limitations say so.

**What was not tested?** The averages on real data, because the real
reports have no repair time yet.
