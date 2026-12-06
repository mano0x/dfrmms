# Limitations of DFRMMS

State: 6 December 2026. Code version `8d2cada`, the version on the public
address.

This file says, in simple words, what was **not** shown to work, which
values are **not** real, and what the system does **not** do. It is written
for the thesis: every line can be quoted in the chapter on testing and in
the conclusions.

"Not verified" means: the part is built, but nobody has shown that it works
in that situation. It does not mean that the part is broken.

The file grows in four steps. Steps 1 and 2 are written.

## 1. What was checked, and what is not verified

### 1.1 Checked on 6 December 2026

| Part | How it was checked | Result |
|---|---|---|
| All server tests, in one run | `npm run test:api` on the author's computer. The local server works on the live database. Test accounts only | **679 of 679 tests in 32 files passed in one run** (42 minutes 45 seconds, started at 04:26 UTC). The clean-up at the end found nothing left behind, and each of the 28 tables had the same number of rows after the run as before it |
| The daily job on the public address | Read from the security event log of the live database | It ran every night from 1 to 6 December 2026: 6 runs, each with the result "ok". In every run it found nothing to do |
| The pages of all five roles in two browsers | 31 pages were opened on the author's computer in Chrome 158 and in Edge 159, on a wide screen (1280 px) and on a phone-sized screen (360 px), signed in as test accounts: 124 openings. Nothing was pressed | 119 openings showed the full page with no error in the browser's console, no server error, no sideways scrolling at 360 px and without the word SAMPLE. 4 openings were `/login`, which forwards to the first page, where the sign-in box is; that is how it is built. 1 opening (Donations, Chrome, wide screen) was read while the page was still loading for the first time; the same page opened fully in the three other openings |
| Cleaning, on the server | 10 server tests with the test cleaner | They passed in the run above. They cover: the cleaner's own page and the refusal everywhere else; adding, changing and removing an area; today's rounds; "Mark done"; "Could not clean", which creates a fault report that the administrator's queue returns |
| Staff, on the server | 9 server tests with a test technician and the test warden | They passed in the run above. They cover: marking as on leave and as available again, the message to the person, the log entry, the refusal to give work to a technician on leave, and the limit of 30 changes an hour |
| Statistics, on the server | 10 server tests with test reports | They passed in the run above. They cover: who may read the numbers, the counts by category, dormitory and technician, repeat faults, and the export with its log entry and its limit of 20 an hour |
| Closing an unanswered report | 3 server tests that start the daily job with test reports | They passed in the run above. A report with no answer for 7 days is closed by the system, both people are told, and a second run closes nothing more |

### 1.2 Not verified

| # | What is not verified | What stands in its place | Why |
|---|---|---|---|
| 1 | Signing in on the public address as student, technician, warden and cleaner | On the public address the pages without sign-in, the health address and the refusal of visitors were checked from outside. The pages behind the sign-in were checked on the author's computer | The AI assistant types no password on the public address. The author signs in there personally; the result is not recorded yet |
| 2 | Firefox and Safari | Chrome and Edge only. Both are built on the same engine (Chromium), so this is one engine, not two | Firefox is not installed on the author's computer. Safari does not exist for Windows |
| 3 | A real phone | A phone-sized window (360 px) of a desktop browser | No phone was used for testing |
| 4 | Speed (NFR-01: a page of 25 rows within 1 second with 5,000 reports stored) | Nothing. No measurement was made | It needs 5,000 generated reports. They must not be put into the live database, and a separate test database does not exist |
| 5 | Ease of use (NFR-02: a first-time resident sends a report in under 2 minutes) | Nothing. No test with residents was made | It needs people; code cannot show it |
| 6 | Accessibility (NFR-03: keyboard use, labels, WCAG 2.2 level AA) | A unit test checks that every text colour has a contrast of at least 4.5 to 1. Shared buttons and fields are at least 44 px tall | Keyboard use and screen readers were not checked page by page, and no accessibility scan was run |
| 7 | Cleaning with a real cleaner | Server tests with a test cleaner. The cleaner's page was seen in a browser with made-up rounds, and on 6 December with the test cleaner, who had no round that day | No real cleaner has an account. The live database holds one area, given to the test cleaner, and no marked round |
| 8 | A "could not clean" report, seen in the reports queue in a browser | The server test checks that the report is created and that the administrator's queue returns it | Nobody opened the queue page with such a report in it |
| 9 | The two hourly limits of cleaning (60 changes to areas, 60 marked rounds) | The rule is covered by unit tests | No server test reaches the limit |
| 10 | Statistics: the average time to fix, the share fixed in time and the ratings, with real repairs | Unit tests with made-up reports cover the averages; server tests cover the counts | In the live database no report has a stored time of repair yet, so the page says "No repair yet" and "No rating yet" |
| 11 | Staff: a real person marked as on leave | Server tests with a test technician and the test warden | Nobody was ever marked as on leave outside the tests. Besides the test accounts, the live database has one technician account and no warden account |
| 12 | The daily job doing real work on the public address | It runs every night; server tests cover what it does, with test data | Every night it found nothing to do: no real report waited 7 days for an answer |

The server tests are not part of the automatic checks on GitHub. They need
the database and the test accounts, so they are started by hand on the
author's computer.

## 2. Values chosen by the developer, not confirmed by a dormitory

No dormitory took part in this work. Every value below was chosen by the
developer so that the system can be shown. Each is realistic, and none is a
rule, a price or an address of a real dormitory. A dormitory that uses the
system must replace or confirm every one of them.

| # | Value | Chosen | Where it is | Why this value |
|---|---|---|---|---|
| 1 | First reaction of the office to an **emergency** report | 1 hour | Settings file, `responseHours`. Shown on the report form | An emergency cannot wait. It is shorter than the repair target such a report starts with (4 hours) |
| 2 | First reaction to an **urgent** report | 8 hours | The same | One working day. It is shorter than the repair target such a report starts with (24 hours) |
| 3 | First reaction to a **normal** report | 48 hours | The same | Two days. It is shorter than the repair target such a report starts with (168 hours, one week) |
| 4 | Monthly rent of a **single** room | EUR 220.00 | Settings file, `rentCentsByRoomType`. Shown on the Payments page with the tag "Default amount" until an administrator sets a rent there | An amount of realistic size for a student dormitory in Lithuania. It was not taken from a price list |
| 5 | Monthly rent of a place in a **double** room | EUR 140.00 | The same | The same. A shared room costs less for each student than a single room |
| 6 | Monthly rent of a place in a **triple** room | EUR 110.00 | The same | The same |
| 7 | The day rent is due | The 10th of each month | Settings file, `rentDueDay` | A day in the first half of the month that every month has |
| 8 | Names of the room types | "Single Space", "Double Space", "Triple Space" | Live database. Named by the author on 4 December 2026. A new installation creates "Single", "Double" and "Triple" | One name for each number of places |
| 9 | Address of Dormitory A | "Taikos pr. 12, Kaunas" | Live database. **Not written yet:** it changes a row of the live database and waits for the author's word. Today the field holds "VU KNF DORMITORY A", typed by the author | A made-up address on a real street of Kaunas. It was not taken from a dormitory |
| 10 | Address of Dormitory B | "Taikos pr. 14, Kaunas" | Live database. **Not written yet:** it changes a row of the live database and waits for the author's word. Today the field holds "VU KNF DORMITORY B", typed by the author | The same |
| 11 | The six rooms that were created from old free-text room numbers (001, 204, 310, 412 in Dormitory A; 117, 306 B in Dormitory B) | Each keeps its type "Double Space" and its 2 places. The floor is read from the first digit of the room number: 0, 2, 3 and 4 in Dormitory A; 1 and 3 in Dormitory B. The mark "To check" is taken away | Live database. **Not written yet:** it changes a row of the live database and waits for the author's word. Today the six rooms have no floor and carry the mark "To check" | The old data held only a room number. The type and the 2 places came from the migration; they fit the 2 beds of each room and the students who live there |

In the settings file the values 1 to 7 are marked "NOT CONFIRMED" and are
named in one list (`UNCONFIRMED_SETTINGS`); a unit test checks that the
marks and the list agree. Until 6 December 2026 the mark was "SAMPLE".

The other values of the settings file were set during the work and are not
marked: for example the repair targets (4, 24, 72 and 168 hours), the 7 days
after which a repaired report closes by itself, and the limits against
misuse. No dormitory confirmed them either.

Left empty on purpose, because only a real dormitory can fill them in:

- The Help page gives no telephone number and no opening hours of an
  office. It says that the office has not entered its contact details. The
  only number in the system is the emergency number 112.
- The privacy notice is a draft. Three parts say "Not entered yet" or "Not
  decided yet": who is responsible for the data, how long data is kept, and
  how to make a request.
- Dormitory rules, deposits, bank details and guest rules are not in the
  system.
