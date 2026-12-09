# Limitations of DFRMMS

State: 9 December 2026. The public address runs the code of version
`f9837af`. The changes of 7 December 2026 (messages, buttons and the visit
code; Group A of the owner's order) are on the working branch and are not
on the public address; what was checked for them is a row of
section 1.1. Group B of that order (8 December 2026) added documents and
unit tests only: the table of requirements and tests, the user guides with
their test checklists, and the threat model; a row of section 1.1
says what was checked for them. Group C of that order (8 December 2026:
office times, "Ask again", moving out, "I have paid") is built on the
working branch and is not on the public address; a row of section
1.1 and rows 19 to 22 of section 1.2 say what was and was not checked.
Group D of that order (8 December 2026: guests, keys, incidents; the
warden's work) is built on the working branch and is not on the public
address; a row of section 1.1 and rows 23 to 28 of section 1.2
say what was and was not checked.
Group E of that order (built on 8 December 2026, tested on 8 and 9
December: merging duplicate reports, the trades of technicians, staff
accounts, drafts and edited notices, the statistics between two days, a
photo of the finished repair, an emergency page without signing in, a
poster and a monthly summary) is built on the working branch and is not
on the public address; the last row of section 1.1 and rows 29 to 36 of
section 1.2 say what was and was not checked.
The other checks of section 1 were made on 6 December on version
`8d2cada`, which was on the public address until that evening, with two
exceptions: the last full run of the server tests was made on `e58f0fc`,
and the sign-in on the public address was checked on 7 December. Between
`e58f0fc` and `f9837af` only documents and the titles of six unit tests
changed.

This file says, in simple words, what was **not** shown to work, which
values are **not** real, and what the system does **not** do. It is written
for the thesis: every line can be quoted in the chapter on testing and in
the conclusions.

"Not verified" means: the part is built, but nobody has shown that it works
in that situation. It does not mean that the part is broken.

The file has five sections: what was checked and what is not verified (1),
the values that no dormitory confirmed (2), the security requirements that
are only partly met (3), language (4), and other parts that are not
finished or not proven (5).

## 1. What was checked, and what is not verified

### 1.1 Checked on 6, 7, 8 and 9 December 2026

| Part | How it was checked | Result |
|---|---|---|
| All server tests, in one run | `npm run test:api` on the author's computer. The local server works on the live database. Test accounts only | **679 of 679 tests in 32 files passed in one run** (42 minutes 45 seconds, started at 04:26 UTC). The clean-up at the end found nothing left behind, and each of the 28 tables had the same number of rows after the run as before it |
| All server tests again, on the final version | `npm run test:api` on 6 December 2026, started at 13:04 UTC, at version `e58f0fc`. The commits after it change documents and the titles of six unit tests only | **678 of 680 tests passed in the full run** (48 minutes 10 seconds). Two failed, both for a reason outside the system. (1) One test checks that a message to the administrators does not hold the room number of the sender, "204". It looks for these digits in the whole answer, and this time the random ID of the row held them. (2) One request of a test could not reach the database service in time. The two files were run again at once: **51 of 51 passed**. So every one of the 680 tests passed, across two runs. One "access refused" line of a test account stayed in the security event log; it was removed with the author's word. After that each of the 28 tables had the same number of rows as before the run |
| The daily job on the public address | Read from the security event log of the live database | It ran every night from 1 to 6 December 2026: 6 runs, each with the result "ok". In every run it found nothing to do |
| The pages of all five roles in two browsers | 31 pages were opened on the author's computer in Chrome 158 and in Edge 159, on a wide screen (1280 px) and on a phone-sized screen (360 px), signed in as test accounts: 124 openings. Nothing was pressed | 119 openings showed the full page with no error in the browser's console, no server error, no sideways scrolling at 360 px and without the word SAMPLE. 4 openings were `/login`, which forwards to the first page, where the sign-in box is; that is how it is built. 1 opening (Donations, Chrome, wide screen) was read while the page was still loading for the first time; the same page opened fully in the three other openings |
| Cleaning, on the server | 10 server tests with the test cleaner | They passed in the run above. They cover: the cleaner's own page and the refusal everywhere else; adding, changing and removing an area; today's rounds; "Mark done"; "Could not clean", which creates a fault report that the administrator's queue returns |
| Staff, on the server | 9 server tests with a test technician and the test warden | They passed in the run above. They cover: marking as on leave and as available again, the message to the person, the log entry, the refusal to give work to a technician on leave, and the limit of 30 changes an hour |
| Statistics, on the server | 10 server tests with test reports | They passed in the run above. They cover: who may read the numbers, the counts by category, dormitory and technician, repeat faults, and the export with its log entry and its limit of 20 an hour |
| Closing an unanswered report | 3 server tests that start the daily job with test reports | They passed in the run above. A report with no answer for 7 days is closed by the system, both people are told, and a second run closes nothing more |
| Signing in on the public address as student, technician, warden and cleaner | By the author, on 7 December 2026, in a browser at `www.dfrmms.space`, with the four test accounts, one after the other. The AI assistant typed nothing there. Afterwards it read the security event log | The author reports: all four fine; each role opened its own page and no error was shown. The log holds one accepted sign-in for each of the four test accounts between 06:46 and 06:50 UTC. These sign-ins are not in the record of the server on the author's computer, so they were made on the public address. Earlier the same morning (06:34 to 06:40 UTC) the author made the same check on the author's computer, with the same result |
| The changes of 7 December 2026 (Group A: who reads the messages of a report and who wrote them, buttons, the visit code), on the working branch | On the author's computer, on 7 December 2026. All unit tests (`npm test`). The three server test files that touch the messages (`npm run test:api` with these files; test accounts only; the local server works on the live database). 31 page openings in a browser with test accounts, where a script measured every control on the screen | Unit tests: **1,104 of 1,104 in 52 files**. Server tests: 61 of 62 in the first run. One test still expected the older shape of a message (six fields; a message now has seven) and was updated on purpose; its file again: 22 of 22. So each of the 62 tests passed, across two runs. **The other 29 server test files were not run after the change.** In the browser: no control lower than 44 px, no underlined button, no button without a border or a fill (`docs/buttons.md`). After the runs 27 of the 28 tables had the same number of rows as before. The table of notifications had 4 rows fewer: the clean-up of the tests removes every notification of a test account, and 4 such notifications were there before the run (section 5) |
| The three documents of 8 December 2026 (Group B: the table that links every requirement to its tests, the user guides with a test checklist for each role, the threat model), on the working branch | On the author's computer, on 8 December 2026: all unit tests (`npm test`), the type check and lint. No server test was run, because no code of the pages or of the server was changed. Before the threat model was written, an AI assistant read the code for 32 statements about security; six of its answers were checked a second time in the code | Unit tests: **1,126 of 1,126 in 55 files passed**. 22 of them are new: 8 for the table, 6 for the guides, 8 for the threat model. The type check and lint reported nothing. Most of the 32 statements were as the documents say. What differed is written into the threat model as a gap, and is listed in section 3 below. Nobody has done a row of a test checklist in a browser (section 1.2, row 16) |
| The four features of 8 December 2026 (Group C: office times, "Ask again", moving out, "I have paid"), on the working branch | On the author's computer, on 8 December 2026. All unit tests (`npm test`), the type check, lint and the build. The four new server test files, each alone, and then all server tests in one run (`npm run test:api`; test accounts only; the local server works on the live database). Then the pages were opened in a browser on the local server as the third test student, the test administrator and the test warden, at the width of the browser pane (about 800 px) and at 360 px; nothing was saved or sent. | Unit tests: **1,191 of 1,191 in 59 files**. The four new server test files: **40 of 40** (office times 8, "Ask again" 7, moving out 14, "I have paid" 11). Two of the four files needed a second run: three checks of the tests themselves were wrong (a name; one moment written in two forms), and the local development server answered two requests before it had loaded the new code. The code of the application was not changed between those runs. All server tests in one run (36 files, 720 tests, 47 minutes): **715 of 720**. Of the five failures, two were checks of the payments file that listed the fields of a student's charge (changed on purpose, see the row of FR-PAY-10); one, in the report list file, counts the reports of the first test technician and stays wrong as long as a report that no test made is assigned to that account (data, not code; left as it is); two, one in the students file and one in the visits file, did not happen again and their cause is not known. After two small corrections of the new code (`docs/ask-again.md`, `docs/move-out.md`) six files were run again: **174 of 175**, with only the report-list check failing, for the same reason. Five more files that read the list of reports were then run again (89 tests): **88 of 89**; one request of the export test failed because the connection to the database service was reset (the server's log names it), and that file passed 12 of 12 when run again. The other 25 files were not run again after the two corrections. The rows of all 29 tables were counted before and after each run: the same numbers, except lines in the security event log about test accounts: one refused second "Ask again" of a test student, which the clean-up of that test did not remove in the full run, and four sign-ins from the look in a browser. They are listed for the owner; nothing was removed without asking. In the browser: the office-times box and its editor, the question of "I am moving out" and the question of "I have paid" appeared as described and were closed with "Cancel"; the new steps of the manual were read in English and in Lithuanian; no page scrolled sideways at 360 px and the console showed no error. **Not seen in the browser:** the button "Ask again" and its mark, the office's buttons for a move-out request, and a charge that waits (no such data existed, and none was made). |
| Guests, keys and incidents of 8 December 2026 (Group D: the warden's work), on the working branch | On the author's computer, on 8 December 2026. All unit tests (`npm test`), the type check, lint and the build. The three new server test files, each alone, and then all server tests in one run (`npm run test:api`; test accounts only; the local server works on the live database). Then the five new pages and the two Payments pages were opened on the local server with a browser without a window (Edge, driven by a script), as the test warden, the fourth test student and the test administrator, at 1280 px and at 360 px; every question was closed with "Cancel" and nothing was saved. | Unit tests: **1,254 of 1,254 in 62 files**. The three new server test files: **36 of 36** (guests 16, keys 11, incidents 9). The keys file needed a second run: in the first (6 of 11) one read of the warden's board was answered with "no permission" after the connection to the database service was lost, and four later tests fell with it (`docs/keys.md`, section 8); the test now reads the fee before the board, no check was taken out, and the code of the application was not changed. All server tests in one run (39 files, 756 tests, 48 minutes): **744 passed, 2 failed, 10 did not run**. One failure, in the report list file, is the check that counts the reports of the first test technician (data, not code; see the row of Group C). The other, in the guests file, was a read of the database by the test itself that timed out. The ten tests of the cleaning file did not run, because the process of that test file stopped (exit code 3221226505); the cause is not known. The guests file and the cleaning file were then run again together: **26 of 26**. The other 37 files were not run again. The rows of all 34 tables and the sign-in accounts were counted before the runs, after them and after the look in a browser: the same numbers, except ten lines in the security event log. Three were left by the tests: a refused request of an account that no longer exists (the students test makes and removes such accounts), a sign-in of the test warden, and a refused page of the test cleaner; the clean-up at the end of the second run could not finish because the connection was lost. Seven come from the look in a browser: five sign-ins and two sign-outs of test accounts. They are listed for the owner; nothing was removed without asking. In the browser: the three pages of the warden, the student's pages "Guests" and "Incidents" and the box of key fees on the administrator's Payments page appeared as described; the questions of "Register guest", "Hand over" and "Record incident" appeared and were closed with "Cancel"; no page scrolled sideways at 1280 px or at 360 px and the console showed no error. **Not seen in the browser:** a visit on the warden's board and its four buttons, the roommate's question, a key that is with a student ("Take back", "Lost: give a replacement"), a key fee on either Payments page, a recorded incident and a reply (no such data existed, and none was made). |
| The nine features of 8 December 2026 (Group E: merging duplicate reports, trades, editing and closing a staff account, cleaners in the staff list and all work to somebody else, notices as a draft, edited and as a notification, statistics between two days and for one dormitory with the reports behind a number, the photo of the finished repair, emergency help without signing in, the poster and the monthly summary), on the working branch | On the author's computer, on 8 and 9 December 2026. All unit tests (`npm test`), the type check, lint and the build. The four new server test files, each alone (8 December). Then all server tests in one run (`npm run test:api`; test accounts only; the local server works on the live database), once on 8 and once on 9 December, and after that the six files that had failed or not run. Then the new pages were opened on the local server with a browser without a window (Edge, driven by a script), without signing in and as the test administrator, the fourth test student and the second test technician, at 1280 px and at 360 px; every question was closed with "Cancel" and nothing was saved. | Unit tests: **1,359 of 1,359 in 69 files** (after the last change of 9 December). The four new server test files on 8 December: **27 of 27** (completion photo 5, duplicates 7, emergency 5, staff accounts 10); the duplicates file needed a second run (5 of 7 in the first: one check of the test itself was wrong, and one read of the database by the test timed out; `docs/duplicates.md`, section 6). **All server tests in one run (43 files, 791 tests), on 8 December: the run cannot be used.** The Internet connection of the computer was lost after about a quarter of an hour (the tests could not find the address of the database service): 325 passed, 18 failed, 448 did not run. **The same run on 9 December (58 minutes): 605 passed, 2 failed, 184 did not run.** The connection was lost again near the end: five files did not start (beds 31, accommodation 43, sharing 57, visits 44, staff 9 tests), and the clean-up of the students file could not finish after its 70 tests had passed. One failure, in the report list file, is the check that counts the reports of the first test technician (data, not code; see the row of Group C). The other, in the abuse-limits file, was a check that was out of date: it still expected a technician to be refused when uploading a picture, which the photo of the finished repair allows on purpose. The check was updated with a dated comment; the administrator is still refused. **The six files were then run again: 203 of 203.** So 790 of the 791 tests passed in the full run of 9 December or in the later run of their file; the other 37 files were not run again. After these runs two looks of pages were changed (the colours of two button styles, at the owner's wish, and the scrolling of the summary page); the unit tests, the type check, lint and the build were run again after that, the server tests were not. **What the runs left behind, and what was removed.** The rows of all 34 tables and the sign-in accounts were counted before and after every run. The run of 8 December left two made-up warden accounts and 63 lines about test accounts in the security event log; the run of 9 December left a made-up dormitory with one room type, two rooms and four beds, and 94 such lines. Each time the rows were checked one by one, listed for the owner, and removed with the owner's word ("Remove both"), and nothing else was removed. Afterwards every count was as before, with two exceptions. First, one visit code that no test had made was gone: several server tests start the daily job, the job works on the live data, and it removed a code that had run out more than 24 hours before (the job on the public address would have removed it the following night); the tests then removed the log line of that job run together with their own lines (section 5). Second, nine lines in the security event log about sign-ins and sign-outs of test accounts on 9 December: eight from the look in a browser, and one sign-in of the test warden that the look did not make. They are listed for the owner and were not removed. In the browser: the pages appeared as described in the module documents (`docs/emergency.md`, `docs/poster.md`, `docs/office-notices.md`, `docs/staff.md`, `docs/statistics.md`, `docs/duplicates.md`, `docs/completion-photo.md`, each under "Browser"), with no error in the browser's console. One fault was found and corrected: at 360 px the monthly summary scrolled sideways by 23 px. **Not seen in a browser**, because no such data existed and none was made: a merged report, a photo of a finished repair, a closed account, work given to somebody else, a draft in the list, a sent notification, a duty number on the public pages. **Never run, also not by a test:** sending a notice as a notification and saving a duty number (both would reach real students or become public), giving away the areas of a cleaner, and three hourly limits of Group E. Nothing was printed on paper |
| Applications for a room (9 December 2026, built after Group E) | `npm test` at version `361c692`; `npm run test:api -- tests/api/applications.test.ts` twice on the author's computer against the local server, which works on the live database; by hand in a browser on the local server with one made-up applicant and the test administrator | **Unit tests: 1388 of 1388 in 71 files.** Type check, linter and build: no error. **Server tests of the new file: 11 of 11, both runs.** The row counts of all 35 tables were the same before the first run and after it. By hand: the form was sent, the answer was read with the code, the application was rejected with a reason and read again; both pages at desktop width and at 360 px showed no sideways scrolling and no button lower than 44 px; the Lithuanian words of the form were read once. The made-up application and the notifications about it were removed by the second test run; three log entries of the look stayed (application sent, sign-in of the test administrator, application decided). **Four related files of server tests were run again after the change (`events`, `requests`, `emergency`, `roles`): 56 of 56, and the row counts were again the same. Not run after this change: the other 39 files of server tests (735 tests).** Accepting was run by the server test only. Not on the public address |

### 1.2 Not verified

| # | What is not verified | What stands in its place | Why |
|---|---|---|---|
| 1 | Every page of each role on the public address | On 7 December 2026 the author signed in there as the four test roles and saw the first page of each (section 1.1). All 31 pages were opened one by one on the author's computer only | Which pages the author opened on the public address was not written down. The AI assistant types no password there, so it cannot open them |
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
| 13 | The changes of 7 December 2026 (section 1.1, the row of 7 December) on the public address | Unit tests, three server test files and a browser on the author's computer | They are on the working branch. Nothing goes to the public address without the author's word |
| 14 | The height and the look of the buttons in a box, a panel or a question that opens after a click, measured in a browser | A unit test reads the source of every page and checks each of the 229 buttons | The browser measurement covered what is on the screen when a page opens |
| 15 | The new words about the visit code, with students | Nothing. No student has read them | It needs people; code cannot show that words are understood |
| 16 | The test checklists of the five user guides (`docs/user-guide/`), done by a person in a browser | Unit tests keep the steps of each guide equal to the manual inside the system, and check that every row names a requirement with an automated test | The checklists were written on 8 December 2026 from the texts of the pages. Doing them stores rows in the live database, and some of these rows stay for good; that needs the author's word |
| 17 | The threat model (`docs/threat-model.md`), read by a second person | Unit tests check that every requirement and every test it names exists | It was made by the developer with an AI assistant. No penetration test and no scan with a tool were made |
| 18 | Three settings of the account service (how long a session lives, its own limits on requests, which addresses it accepts for the link in the reset e-mail), and the permissions of the tables as they are in the live project | The code of the application, and the script that creates the tables without any permission | These are in the console of the service, and nobody read them for this. The older script `npm run appwrite:verify` is out of date: it looks at 4 of the 28 tables and expects a setting of the file store that was removed later |
| 19 | The four features of Group C on the public address | Unit tests, server tests and a browser on the author's computer (section 1.1, the row of Group C) | They are on the working branch. Nothing goes to the public address without the author's word |
| 20 | Moving out, "I have paid" and "Ask again" with real students and a real office | Server tests with test accounts and one made-up student | No real student has used them. A confirmed move-out suspends an account, so it was tried only on a made-up student in a made-up dormitory |
| 21 | Three limits of Group C, reached on the server: 30 saves of office times an hour, 3 requests to move out in 24 hours, 60 decisions about moving out an hour | The rules are covered by unit tests. Two other limits were reached on the server: one "Ask again" in 24 hours for a report, and 5 presses of "I have paid" in 24 hours | No server test reaches these three |
| 22 | The pages of Group C in Lithuanian, at 1440 px and on a real phone | Looked at in English at about 800 px and at an emulated 360 px; in Lithuanian only the new steps of the manual were read | The Lithuanian text is an unchecked draft, and no phone was used for testing |
| 23 | Guests, keys and incidents on the public address | Unit tests, server tests and a browser on the author's computer (section 1.1, the row of Group D) | They are on the working branch. Nothing goes to the public address without the author's word |
| 24 | Guests, keys and incidents with a real warden, real students and a real guest | Server tests with test accounts | The live project has no real warden account: the only warden is a test account, for Dormitory A. No real student registered a guest, got a key or was named in an incident |
| 25 | The roommates' agreement to an overnight guest, through a real shared room | Unit tests of the rules; server tests on visits that the test file wrote itself, whose "roommates" are test accounts | The two test students who share a room share it with real students, and a real person must not get a notice of a test. That a registration asks the right roommates was therefore not run from end to end |
| 26 | Four limits of Group D, reached on the server: 120 answers and marks of a warden for guests an hour, 120 key changes an hour, 60 marks of key fees an hour, 30 incidents an hour | The rules are covered by unit tests. Two other limits were reached on the server: 5 registrations of guests in 24 hours, and 3 replies to one incident | No server test reaches these four |
| 27 | The pages of Group D in Lithuanian, at 1440 px and on a real phone | Looked at in English at 1280 px and at an emulated 360 px, with a browser without a window; in Lithuanian only the titles of the five new pages and the width at 360 px were checked, and the sentences were not read | The Lithuanian text is an unchecked draft, and no phone was used for testing |
| 28 | What a warden writes in an incident | Nothing: it is free text about named students | The system cannot check a text, an incident is never changed, and nobody above the warden reads it |
| 29 | The features of Group E on the public address | Unit tests, server tests and a browser on the author's computer (section 1.1, last row) | They are on the working branch. Nothing goes to the public address without the author's word |
| 30 | Sending a notice to students as a notification | Unit tests of the rule. One server test shows that a draft is never sent | **The sending itself was never run.** It would notify the real students of the live project, and a sent notification cannot be taken back. That the right students get it, and only once, is therefore not shown |
| 31 | A duty number that is saved and then shown on the page "Emergency help" and on the poster | Server tests of every refusal. In a browser the editor was opened, a made-up number was typed and the question was closed with "Cancel" | A saved number changes the row of a real dormitory and is shown to everybody at once, and a made-up number must not stand on a public page. The author enters the real numbers. Until then both pages show only 112 |
| 32 | Giving all cleaning areas of one cleaner to another cleaner | Unit tests of the rule. The same step for the unfinished jobs of a technician was run on the server | The live project has one test cleaner, and the step needs two |
| 33 | A merged report, a photo of a finished repair, a closed staff account and work that was given away, seen on a page | Server tests with test accounts, which made and removed such data. In a browser only the boxes, the buttons and their questions were seen (section 1.1, last row) | The live project held no such data, and none was made for the look |
| 34 | The poster and the monthly summary on paper | Both were looked at on a screen and in the print view of the browser | Nothing was printed. Whether the poster fits on one sheet depends on the browser and the printer. The poster shows the address it was opened with: on the author's computer that was a local address |
| 35 | Three hourly limits of Group E, reached on the server: 30 changes of duty numbers, 30 changes of staff accounts, 30 changes of notices | The rules are covered by unit tests. One other limit of Group E was reached on the server: the photo of one report can be set five times | No server test reaches these three |
| 36 | The pages of Group E in Lithuanian, at 1440 px and on a real phone | Looked at in English at 1280 px and at an emulated 360 px, with a browser without a window; in Lithuanian only the titles of the two new public pages and their width at 360 px were checked, and the sentences were not read | The Lithuanian text is an unchecked draft, and no phone was used for testing |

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
| 9 | Address of Dormitory A | "Taikos pr. 12, Kaunas" | Live database, written on 6 December 2026 with the author's word. Before, the field held "VU KNF DORMITORY A", typed by the author | A made-up address on a real street of Kaunas. It was not taken from a dormitory |
| 10 | Address of Dormitory B | "Taikos pr. 14, Kaunas" | Live database, written on 6 December 2026 with the author's word. Before, the field held "VU KNF DORMITORY B", typed by the author | The same |
| 11 | The six rooms that were created from old free-text room numbers (001, 204, 310, 412 in Dormitory A; 117, 306 B in Dormitory B) | Each keeps its type "Double Space" and its 2 places. The floor is read from the first digit of the room number: 0, 2, 3 and 4 in Dormitory A; 1 and 3 in Dormitory B. The mark "To check" is taken away | Live database, written on 6 December 2026 with the author's word. Before, the six rooms had no floor and carried the mark "To check" | The old data held only a room number. The type and the 2 places came from the migration; they fit the 2 beds of each room and the students who live there |
| 12 | Fee for a **replaced key** (Group D, 8 December 2026) | EUR 10.00 | Settings file, `keyReplacementFeeCents`. The warden's page names the amount before a replacement is given; the office reads "the default amount of the settings file" above the list of fees | A small amount of realistic size, the same for every dormitory. It was not taken from a price list |

In the settings file the values 1 to 7 and 12 are marked "NOT CONFIRMED" and are
named in one list (`UNCONFIRMED_SETTINGS`); a unit test checks that the
marks and the list agree. Until 6 December 2026 the mark was "SAMPLE".

The other values of the settings file were set during the work and are not
marked: for example the repair targets (4, 24, 72 and 168 hours), the 7 days
after which a repaired report closes by itself, and the limits against
misuse. No dormitory confirmed them either.

Group C (8 December 2026) uses the values 1 to 3 and the repair targets
as "the promised time" after which a student can press "Ask again". It
adds values of its own, also chosen by the developer: 24 hours between
two presses of "Ask again" for one report; at most 5 presses of "I have
paid" in 24 hours; at most 3 requests to move out in 24 hours, for a day
at most 365 days ahead.

Group D (8 December 2026) adds value 12 and limits of its own, also
chosen by the developer: a guest is registered at most 30 days ahead,
and one student registers at most 5 guests in 24 hours; an incident is
recorded at most 30 days after it happened, and one student replies at
most 3 times to one incident. **No visiting hours and no largest number
of overnight stays are in the system**: no dormitory gave such rules,
and none was made up.

Left empty on purpose, because only a real dormitory can fill them in:

- The Help page gives no telephone number of an office. It says that the
  office has not entered its contact details. The only number in the
  system is the emergency number 112.
- Office times can be entered since 8 December 2026 (FR-NOT-07), on the
  working branch. **None are entered**: for both dormitories the box
  reads "Not entered yet". No time was made up.
- The privacy notice is a draft. Three parts say "Not entered yet" or "Not
  decided yet": who is responsible for the data, how long data is kept, and
  how to make a request.
- Dormitory rules, deposits, bank details and guest rules are not in the
  system.

## 3. Security requirements that are only partly met

Four security requirements are marked "Partly" in `docs/requirements.md`
(SEC-02, SEC-09, SEC-13 and SEC-17). A fifth, SEC-16, is marked "Built for
students": for staff accounts it is not built. For each of the five: what is
built, what is missing, and why it is not fixed now.
The times are the developer's estimates.

| Requirement | What is built | What is missing | Why it is not fixed now |
|---|---|---|---|
| **SEC-02** Protection against password guessing | After 5 wrong passwords within 15 minutes, sign-in with that e-mail address is blocked for 15 minutes. Wrong and blocked attempts are written to the security event log. The answer never says whether an address has an account | The count is kept for each e-mail address only. (1) Somebody who knows a person's address can keep that person locked out by typing wrong passwords. (2) There is no limit for one network address, so one computer can try many addresses | The fix changes the sign-in, the one part every user depends on. Estimate: 4 to 6 hours with tests. What could break: a limit for one network address can lock out a whole dormitory, because the residents of one building often share one address; a mistake in the sign-in locks out everybody |
| **SEC-09** Content security policy without inline scripts | The security headers are set. Scripts, styles, pictures and connections are allowed from the application's own address only. The site cannot be shown inside another site. There is no script, font or analytics of a third party | The policy still allows inline scripts and inline styles. If an attacker managed to put a script into a page, this policy would not stop it | The fix gives every page a fresh random value for its scripts, and then every page is built on the server for each request. Estimate: half a day to one day, and then all 36 pages must be opened and checked. What could break: pages that stay empty, and slower pages. The application never shows HTML that a user typed, so this gap is a second line of defence, not the first |
| **SEC-13** Limits on every address that creates something | Limits exist for fault reports, photos, visit codes, messages, "Me too", neighbour notices, donations, office notices, requests, rooms and stays, students, staff notes, looks at contact details, cleaning, payments and exports. **Added on 6 December 2026 with the author's word:** one administrator can create at most 30 accounts an hour on the page "Users"; the 31st is refused and written to the log (6 unit tests and one server test) | The request for a password-reset e-mail has no limit of its own; it relies on the limit of the database service, which was not checked | A limit of our own for the reset request would need a place to count requests of visitors who are not signed in; it is left to the database service |
| **SEC-17** Privacy | Answers hold only what the viewer needs. The data is stored in the European Union (Frankfurt). A draft of the privacy notice is at `/privacy`. `docs/personal-data.md` lists the personal data of every part | The notice is a draft that no lawyer has read, and three of its parts are empty. Nothing is deleted after a time, because no retention periods are decided. A person's data cannot be erased on request: an account can only be suspended, and "remove" only sets a mark. There is no export of one person's data | It needs decisions that only the organisation running a dormitory can make: who is responsible, and how long each kind of data is kept. Deleting cannot be undone, so it must not be built on a guess. Estimate: several days |
| **SEC-16 and FR-04** Closing an account | An administrator suspends a student: sign-in is blocked and every session ends. A password typed by an administrator must be changed at the first sign-in, for every role | **Changed on 8 December 2026 (Group E):** the office now edits and closes the account of a technician, a warden or a cleaner on the page "Staff"; a closed account cannot sign in and loses its sessions, and an account with unfinished work is not closed before the work is given to somebody else (FR-STF-07, FR-STF-08, FR-STF-10; on the working branch). Still missing: the account of an administrator cannot be closed or edited in the application; nobody's role or e-mail address can be changed; an administrator cannot set a new starting password for a member of staff | What is left was not estimated again. What could break: an administrator could lock out the last administrator. What can be done today for an administrator's account: block it in the console of the database service (this was not tried) |

Test accounts: the live project holds 14 test accounts for the server
tests, one of them an administrator. They share one password, which is
kept outside the repository; `npm run appwrite:test-password:write`
replaces it on all of them at once. They must be removed before real
people use the system.

**More gaps, found on 8 December 2026 while the threat model was written.**
They are in `docs/threat-model.md`, section 6, with what would close each.
None was fixed: Group B is documents only.

- The server does not check how old a session is. The browser forgets the
  cookie after 12 hours; how long the account service keeps the session
  was not checked.
- The request for a new password writes no line to the security events,
  and the address inside its e-mail is built from the address the request
  came to. That the hosting service and the account service refuse a
  foreign address there was not checked.
- The health address (`/api/health`) needs no sign-in and has no limit. It
  says only "set" or "missing" for six settings, never a value.
- Some limits of the office are counted without the lock that the limits
  of students use (students added, notes about a student, looks at contact
  details, "on leave", rooms and stays), and so is the counter of wrong
  passwords. Requests at the same moment can then be counted too low.
- A report from the time before the account number of its technician was
  stored is matched to the technician by name.
- A security event that is not written in one step with its change can be
  lost when the write fails; the failure is then only in the log of the
  server.
- An unexpected error in the five sign-in addresses, the health check or
  the list of users is not answered by the system's own general sentence
  but by the framework's own answer for an error.

## 4. Language

The interface has two languages, English and Lithuanian. Each language file
holds 2,300 texts (counted on 9 December 2026, after Group E; 1,799 on
6 December).

**The Lithuanian text is a draft.** The AI assistant wrote it. No native
speaker has read it. When Lithuanian is chosen, every page says so in
Lithuanian. The thesis must not call it a finished translation.

**Pages that are English only.** These pages do not take their words from
the language files. They show English also when Lithuanian is chosen.

| Page | Who uses it | Address |
|---|---|---|
| Security events | Administrator | `/admin/events` |
| Neighbour notices (the office's view) | Administrator | `/admin/neighbour` |
| Donations (the office's view) | Administrator | `/admin/free` |
| Users | Administrator | `/admin/users`. Only the words for the warden and the cleaner are in both languages; everything else on the page is English |
| Notifications | Every role | `/notifications` |
| Neighbour notices | Student | `/student/neighbour` |
| Donations | Student | `/student/free` |
| Forgot password | Anybody, before signing in | `/forgot-password` |
| Reset password | Anybody, before signing in | `/reset-password` |

**English inside pages that are otherwise in both languages:**

- the box "Emergency entry" in the reports queue;
- the line "Response from the dormitory office" under a neighbour notice;
- one tooltip in the timeline of a report, and the label "Remove photo"
  that a screen reader reads out;
- the line under the field for a photo ("PNG or JPG, optional", and
  "click to change" after a photo is chosen), on the student's form and in
  the technician's box "Photo of the finished repair" (found on
  9 December 2026).

**Everything the server writes is English only:**

- every refusal and every error message, for example "At most 30 accounts
  can be created on this page in one hour";
- the titles and the texts of notifications, for example "You have been
  given a room".

How this list was made: by a search through the code of every page on
6 December 2026. The search asked which pages take their words from the
language files, and where English words are written directly into a page.
The pages were not read one by one in Lithuanian, so a single English word
in another page can have been missed.

Not checked: the language of the e-mail for a password reset. That e-mail
is sent by the database service, not by the application.

## 5. Other parts that are not finished or not proven

| Part | State | Why it stays so |
|---|---|---|
| Password reset by e-mail (FR-02) | The two pages and the request are built. Nobody has ever received the e-mail and followed its link. On 4 December 2026 the domain of the site had no mail record, so an address at that domain cannot receive mail | It needs a test account with a working mail address, and the mail settings of the database service. What works today for a student: an administrator sets a new starting password, and the student must change it at the first sign-in |
| A separate database for tests | It does not exist. Every server test runs against the live database, with the 14 test accounts | A second project was never set up; its settings file does not exist. What follows from it: the test accounts show up in real lists (for example "Assign to" and "Staff"); a test file that stops half-way can leave rows behind (this happened on 2 and on 4 December 2026; the rows were found and removed); and a test with a large amount of made-up data is not possible (see NFR-01 in section 1.2) |
| The script for demo data (`npm run seed:demo`) | Written and unit-tested. It was run once, on 29 November 2026, in the mode that only lists what it would create. It has never written anything | The author's rule: no demo data in the live project, and there is no other project. So the system has never been seen with many students, rooms and reports |
| The technician's phone screen (FR-UX-14) | Built: the page "My jobs", the most urgent job first, large buttons. Since 8 December 2026 (Group E) the technician can add one photo of the finished repair (FR-TEC-13, FR-16; on the working branch). Not built: a photo by the technician before the repair | It was not asked for in the owner's order of 7 December 2026 |
| Backup and restore (NFR-08) | A script that exports every table is written and unit-tested (`npm run backup:export`). It was not run. Restore is not built | The export waits for the author's word. A restore needs a second, empty project to write into |
| One server test can fail by chance | The test of the neighbour notices named in section 1.1 looks for the digits "204" in the whole answer of the server, also in the random ID of a row. When an ID holds these digits, the test fails although nothing is wrong. This happened once, on 6 December 2026 | The test was not changed after the last full run, so that the tested version is the published one. The repair is small: look at every field but the ID |
| Acceptance by the author | For the pages built since 1 December 2026 the author's acceptance is not on record. On 6 December 2026 the author got one list of the 25 pages to open | Only the author can look at the pages and accept them |
| The version on the public address after the last change | Since 6 December 2026, 15:26 UTC, the public address runs the code of version `f9837af`, with the author's word. It holds the changes of that day: the mark "NOT CONFIRMED" in place of "SAMPLE" in the settings file, the script for the password of the test accounts, and the limit of 30 new accounts an hour (section 3). After the change the public address was checked from outside only, with the same read-only requests to 22 addresses as before it: the health address, the pages without sign-in, the forwarding of a visitor to the first screen and the refusal of a visitor by the server. Nothing differed. The first screen was opened in a browser and shows the sign-in box. One of the requests asks for the address of the daily job without its secret; the server refused it both times and wrote each refusal into the security event log, as it is built to do. These two lines stay in the log | The AI assistant types no password there. The author signed in there as the four test roles on 7 December 2026 (section 1.1) |
| The changes of 7 December 2026 (Group A) | Built and tested on the working branch `dfrmms-upgrade` (section 1.1). Not on the public address. The owner's order of that day has six more groups, B to G (`docs/build-order-2026-12-07.md`). Groups B, C, D and E were done on 8 December 2026 (the rows below); F and G are not built | The author's rule: nothing goes to the public address without the author's word, and the work stops after each group |
| The clean-up after server tests | It removes every notification that belongs to a test account, also one that was there before the tests started. On 7 December 2026 this removed 4 notifications that the tests had not created. No other table was touched | The clean-up finds what the tests created by the account, not by the time. Until that is changed, the rows of every table are counted before and after a run, and a difference is reported to the author |
| The link between requirements and tests (`docs/requirements-tests.md`) | A test carries the number of 245 of the 292 requirements (239 of the 286 before the applications for a room, whose six requirements all have tests; 223 of the 273 before Group E, whose thirteen new ones all have tests, and so have FR-UX-03, FR-UX-15 and FR-UX-19, which Group E built). Of the 47 without one, 20 are not built, 19 are built (FR-01, FR-02, FR-03, FR-07, FR-15, FR-16, FR-19, FR-24, FR-30, FR-31, FR-UX-11, FR-UX-33, FR-UX-34, FR-UX-35, FR-BED-15, SEC-01, SEC-03, SEC-10, NFR-05), and 8 are partly built or not verified. Two of the 19 are new in this list, and both are tested under another number: FR-16, the completion photo, was built in Group E as FR-TEC-13; FR-UX-11, the announcements, is met by the notices of the office (FR-NOT-01, 02 and 04), which was read against the code on 9 December 2026. 262 of the 2,190 tests carry no number in their title | The table is made from the titles of the tests. The oldest test files (sign-in, the first fault reports, neighbour notices, donations) were written before numbers were put into titles, so tests that check some of the other 17 requirements exist but are not linked (for example the sign-in, FR-01, in `tests/api/auth.test.ts`). Whether each of the 17 has such a test was not checked one by one. Giving them numbers changes 262 titles in files that pass today, and was not done one day before the deadline |
| The three documents of 8 December 2026 (Group B) | Written, with 22 unit tests, on the working branch `dfrmms-upgrade`. The user guides are in English only. No checklist was done by a person, and nobody else has read the threat model (section 1.2, rows 16 and 17) | They were written one day before the deadline. The gaps the threat model found are listed in section 3 and were not fixed |
| The four features of 8 December 2026 (Group C) | Built and tested on the working branch `dfrmms-upgrade` (section 1.1). Not on the public address. What each one does not do is listed in its document: `docs/office-times.md`, `docs/ask-again.md`, `docs/move-out.md`, and `docs/payments.md`, section 12. The largest: a move-out can be confirmed only from the day of moving out on, and nothing reminds the office of it; "Waiting for confirmation" means only that the student said so; the promised times of "Ask again" are the developer's values; no office times are entered. The threat model was not written again for these four features | They were built one day before the thesis was due. Group D was built the same day (the next row) |
| Guests, keys and incidents (Group D, 8 December 2026) | Built and tested on the working branch `dfrmms-upgrade` (section 1.1, the row of Group D). Not on the public address. What each one does not do is listed in its document: `docs/guests.md`, `docs/keys.md` and `docs/incidents.md`, section 9. The largest: **the live project has no real warden account**, so outside the tests nobody can answer a guest, hand over a key or record an incident; no rule of a dormitory about guests is checked; the fee for a replaced key is the developer's default amount and stands apart from the rent; an incident can never be corrected and nobody above the warden reads it; a warden whose dormitory cannot be read after a lost connection is answered with "no permission" (403) and not with "try again"; no retention is decided for any of the five new tables. The threat model was not written again for these three features; the privacy notice names the three new kinds of data | They were built one day before the thesis was due. Group E was built the same day (the next row) |
| The server tests start the real daily job | Four files of server tests (`jobs`, `visits`, `confirmation`, `abuse-limits`) call the daily job of the local server with its secret. The local server works on the live database, so the job does its real work there: on 9 December 2026 it removed one visit code that no test had made (it had run out more than 24 hours before, so the rule of the job covered it). The tests then remove the lines of the security event log that were written during their run and name a test account or no account, and with them the line of that job run | A separate database for tests is item 23 of the owner's order (Group F) and is not built. Until then a run of the server tests can do the night's clean-up early, and the record of that one job run is lost. Nothing that the job may not remove was removed |
| The nine features of Group E (8 December 2026) | Built and tested on the working branch `dfrmms-upgrade` (section 1.1, last row). Not on the public address. What each one does not do is listed in its document: `docs/duplicates.md`, `docs/completion-photo.md`, `docs/staff.md` section 8, `docs/office-notices.md` section 9, `docs/statistics.md` section 12, `docs/emergency.md` and `docs/poster.md`. The largest: **sending a notice as a notification was never run**, and no duty number is entered, so the page "Emergency help" shows only 112; a merge moves nothing from the merged report to the kept one and cannot be undone in one step; the account of an administrator still cannot be closed, and nobody's role or e-mail address can be changed; one photo of the finished repair for one report, with no decision how long it is kept; the numbers of the technicians cannot be opened as a list, and the repeat faults of the monthly summary are counted from today; the poster shows the address it was opened with and has no QR code (the owner's order says not to build one); the duty numbers are kept for 60 seconds in the memory of each server. The threat model was not written again for these features, except for the row about closing an account; the privacy notice names the photo of the finished repair and what is stored of a member of staff | They were built one day before the thesis was due and tested until the day it was due. The owner's order has two more groups, F and G; neither is built |
| Applications for a room (9 December 2026) | Built and tested on the working branch `dfrmms-upgrade` (section 1.1, last row). It is the only place where a person without an account writes to the database. No e-mail is sent: the applicant comes back with a code. No CAPTCHA: two limits (3 per network address in 24 hours, 30 from everybody in an hour) are the only brake on a flood of forms, and a flood can stop the form for everybody for up to an hour. Accepting makes no account and reserves no bed. No retention rule; no way for an applicant to correct or withdraw. A lost code cannot be given again. The threat model was not rewritten for it | The system has no mail service of its own for this, and the content security policy allows no script of another site. Agreements and the residence confirmation (the rest of item 34) and the retention rules (item 25) are not built. `docs/applications.md`, section 7 |
