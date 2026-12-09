# The poster and the monthly summary (FR-UX-19, FR-UX-15)

Written on 2026-12-08. Group E of the owner's order of 2026-12-07, item 22:
"A poster page and a monthly summary to print." Decision D110.

## 1. The poster (FR-UX-19)

`/poster` opens for everybody, signed in or not. It is made to be printed
on one sheet of A4 and put up in the dormitory.

| On the sheet | Where it comes from |
|---|---|
| "Something broken? Report it online." | Fixed text, in English and in Lithuanian |
| The address of the site, in big letters | The address the visitor typed to open the poster (the `host` of the request), checked by `siteAddress` in `lib/poster.ts`: only a plain host name, optionally with a port; anything else gives no address |
| Three steps: sign in, press "Report a fault", follow the repair | Fixed text, always in both languages, whatever language the reader uses. The second step shows the real name of the button |
| "Emergency? Call 112" and the duty numbers of the dormitories | 112 from the settings; the duty numbers as on `/emergency` (`docs/emergency.md`) |

The button "Print this page" opens the browser's print window. The head
and the foot of the page, the lead text and the button are left out on
paper. The page is black, white and grey.

**No QR code.** The owner's order of 2026-12-07 lists "QR codes on rooms"
under "do not build", and FR-UX-19 allowed a code only with the owner's
yes. None is drawn and no library for one is installed; a unit test
checks both.

## 2. The monthly summary (FR-UX-15)

`/admin/statistics/summary`, for administrators only. The button "Monthly
summary to print" on the Statistics page leads there.

- The administrator chooses a month: this month or one of the eleven
  before it, as months of the dormitory's clock. The month before this
  one is chosen first, because a summary is made when a month is over.
- The page shows the numbers of the Statistics for the first to the last
  day of that month: how many reports were received and repaired, the
  average time to fix, how many were repaired within the target, how
  many came back as "not fixed", the average rating; then the reports by
  category, by dormitory, and the repeat faults.
- **No names.** The table of the technicians is left out, and the answer
  of the server names no student.
- "Print this page" prints it without the header, the tabs and the
  buttons.

The summary adds no address on the server: it asks
`GET /api/statistics?period=custom&from=...&to=...`, which is described in
`docs/statistics.md`, section 12.

## 3. Rules

| Rule | Where |
|---|---|
| The poster checks no visitor, reads no account, and its browser part asks the server for nothing | `app/poster/page.tsx`, `app/poster/screen.tsx` |
| The address on the poster is never taken as it comes: letters, digits, dots and hyphens, an optional port, at most 100 characters | `siteAddress` |
| Only an administrator opens the summary; the server checks the role before the page is produced | `requirePage("/admin/statistics/summary")`; `mayOpen` in `lib/roles.ts` |
| The numbers of the summary are counted on the server for administrators only | `GET /api/statistics` |
| A month is a period the Statistics accept | `summaryMonths` in `lib/poster.ts`; `rangeBounds` in `lib/statistics.ts` |

## 4. Data

Nothing is stored and no table or column was added for either page. The
poster shows the duty numbers, which `docs/emergency.md` describes.

## 5. Tests

**Unit tests:** `tests/unit/poster.test.ts`, 12 tests (FR-UX-19: 6,
FR-UX-15: 6).

**Server tests:** in `tests/api/emergency.test.ts`: one test that the
poster opens without a session and holds the address, both languages and
112 and no e-mail address (FR-UX-19); one test that the summary opens for
an administrator and that nobody else is let in (FR-UX-15). Both passed
on 2026-12-08 in the first run. The numbers of a typed period are tested
in `tests/api/statistics.test.ts` (FR-STA-09).

**Browser:** looked at on 2026-12-09, on the local server, with a browser without a window (Edge, driven by a script) and test accounts; every question was closed with "Cancel", and the only request that was not a read was the sign-out. Without signing in, `/poster` showed the three steps in English and in Lithuanian next to each other, the address the page was opened with in large letters (here the address of the local server), the line about 112 and the button "Print this page"; in the print view the button and the frame of the site were gone. No QR code and no e-mail address were on the page, and it did not scroll sideways at 1280 px or at 360 px. The monthly summary of the test administrator opened with last month chosen (12 months to choose from), the four tables (numbers, categories, dormitories, repeat faults), no table of technicians, the sentence that repeat faults are counted from today, and the buttons "Print this page" and "Back to Statistics". **Found and corrected:** at 360 px the summary page scrolled sideways by 23 px, because its tables are wider than a phone. The box of the tables now scrolls inside itself; seen again at 375 px, the page itself no longer scrolls sideways. **Not done:** nothing was printed on paper or saved as a PDF.

## 6. Limitations and not implemented

- **The address on the poster is the one the visitor typed.** Opened on
  the developer's computer the poster says `localhost:3000`. It must be
  opened on the real address before it is printed.
- No QR code (see above).
- The poster cannot be changed on the page: no logo, no name of the
  dormitory, no own text.
- **The repeat faults of the summary are those of the last 60 days
  counted from today**, not those of the chosen month. The page says so.
  "Open now" and "overdue" by dormitory are also counted today.
- The summary is for all dormitories together; it cannot be narrowed to
  one. It is not sent by e-mail and not saved: it is made anew each time.
- Whether the sheet fits on one page depends on the browser and the
  printer. It was not printed on paper.
- The Lithuanian text is an unchecked draft.

## How it works in ten lines

1. Anybody opens `/poster`.
2. The server reads the host the visitor typed and checks it.
3. It reads the duty numbers, or goes on without them.
4. The page shows the address, three steps in two languages and 112.
5. "Print this page" prints it without the head and the foot.
6. An administrator opens the monthly summary from Statistics.
7. The page lists twelve months of the dormitory's clock.
8. It asks the Statistics for the first to the last day of the month.
9. The server counts the numbers for administrators only.
10. The page shows four tables without a name and prints them.

## Questions a reviewer may ask

**Can somebody make the poster show a false address?** The poster shows
the host of the request it answers. A person who opens the site on its
real address gets the real address. The value is checked before it is
shown, so it cannot carry a tag or a path.

**Why does the poster not use a fixed address from the settings?** The
system has no setting for its own address, and the page would then be
wrong on every other address it runs on. A fixed address is noted in
`docs/later.md`.

**Does the summary show how good a technician is?** No. The table of the
technicians is on the Statistics page only, and is left out here.
