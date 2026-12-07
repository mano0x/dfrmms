# The warden and the fault reports of their dormitory

Thesis material for Phase 5 of the upgrade (`docs/dfrmms-upgrade.md`),
Step A, on the branch `dfrmms-upgrade`: requirements FR-WAR-01 to
FR-WAR-08. Everything under a heading exists in the code. Section 9 says
exactly which tests were run and what was not tested.

Status on 2026-12-01: written; unit tests, lint, type-check and build pass.
The three additions to the database were made on 2026-12-01 with the
owner's word (section 8). The server tests of this step passed on
2026-12-01 (21 of 21, section 9): the test warden checked and rejected
test reports through the real routes. The pages were looked at in a
browser with made-up reports that a script put into the page, and the
warden's list was read once from the real database. No report of a real
student has been checked or rejected by a warden yet.
Merged into `main` and deployed on 2026-12-01 with the owner's word. The
live project has no real warden account yet. Steps B, C and D of Phase 5 are not built.

## 1. What the owner asked for

From the document, Part 3: the warden "runs ONE dormitory on site. Checks
new fault reports." Phase 5: "Warden, Fault reports: new reports from
their dormitory. Buttons: Send to technician, Send to cleaner, Not a fault
(with a reason)."

The owner's decision before this phase (D72): **the warden checks only.**
The warden says that a report is a real fault, or rejects it with a
reason. The administrator assigns the technician, and can do so whether
the warden has checked the report or not.

So the three buttons of the document became two: "Checked: a real fault"
(in place of "Send to technician": the warden sends nobody) and "Not a
fault" with a reason. "Send to cleaner" is not built: the cleaner's role
is parked.

Until this step a warden could sign in and see the name of their
dormitory, and every other part of the site refused the role.

## 2. Which reports a warden sees (FR-WAR-01)

The reports of the ONE dormitory the warden runs, whatever their status,
and no report of another dormitory.

- **Which dormitory that is comes from the server.** An administrator
  writes it on the warden's record when the account is made (Phase 1). For
  every request the server reads it from that record and puts it on the
  caller. Nothing a browser sends can set it: a dormitory written into the
  address or the body is not read.
- The list is limited to that dormitory in the database query itself, and
  the rule is applied again to every row that came back.
- **Every count is limited the same way.** Before this step some counts of
  the summary were taken over all reports, which was right while only
  administrators and technicians read them. They now all start from what
  the caller may see.
- One report, its history, its photo and its messages follow the same
  rule. For a report of another dormitory the answer is "not found", the
  same as for a report that does not exist.
- A warden whose dormitory is not set sees nothing and is told to ask an
  administrator.
- A report stores its dormitory when it is sent. A report without a stored
  dormitory (from before reference data existed) is seen by no warden.

## 3. The check (FR-WAR-02)

On a **new** report (nobody assigned yet) the warden can press "Checked: a
real fault".

- Only the warden of the report's dormitory, only while the report is new,
  and once.
- The server stores when it was checked and which warden did it. Who
  checked comes from the session.
- The student gets a notification ("Your report was checked") and reads on
  the report: "The warden has checked your report. The dormitory office
  will now choose a technician."
- The history has a line "Checked by the warden: a real fault".
- The administrators get no notification for it. They see it in the
  queue.

**"Checked" is shown as a status and is not a stored status.** It is a
mark on a report that is still "open", as "Rejected" is a mark on a
closed one (D71). The database keeps its five statuses. When a technician
is assigned, the report shows "Assigned" as always, and the mark stays on
it as a fact.

## 4. "Not a fault" (FR-WAR-03)

The warden can reject a **new** report of their dormitory as not a fault,
with a reason of 5 to 300 characters that the student reads. This is the
rejection of Phase 4, Step D (`docs/closing.md`), opened to the warden:
the report is closed with the kind "rejected", the student is told, the
reason is on the report and in the history and never in a notification.

The warden's rule is narrower than the administrator's: only while nobody
is assigned. Once the office has given the report to a technician, it is
no longer the warden's to reject.

## 5. What a warden cannot do (FR-WAR-04)

A warden assigns nobody and changes no status, urgency, note or visit
time, also not in their own dormitory, and cannot send or edit a report.

This is built in two layers. The address that changes a report does not
let the role in at all. And the warden's two decisions have an address of
their own, which lets in nobody but a warden. So a mistake in one rule
cannot open the other changes to a warden.

The administrator's work does not wait for the warden: no rule about
assigning reads the mark. Checking is advice, not a gate.

## 6. Messages (FR-WAR-05)

The warden reads and writes the messages of reports of their dormitory
(`docs/report-tracking.md`). When this step was written a technician was
not part of the conversation; since Step B the technician a report is
assigned to is (`docs/technician-jobs.md`).

- To the student, every message of staff reads "Dormitory office", also
  the warden's. The student gets no name and no account ID. (Changed on
  2026-12-07, FR-REP-26: the warden's message now reads "Warden" for the
  student. The student still gets no name and no account ID.)
- A warden reads who wrote, like an administrator.
- When a student writes, the administrators are told as before, and now
  also the wardens of that report's dormitory, with a link to the warden's
  page. The text of the message is never in the notification.
- If the wardens of a dormitory cannot be read, the message is still
  saved and the administrators are still told.

## 7. What the others see, and what is sent to a warden (FR-WAR-06, FR-WAR-07)

- The administrator's queue shows "Checked by the warden" in the status
  column while the report waits for a technician, and the panel shows
  when it was checked.
- The student sees a mark "Checked by the warden" on the report in the
  list, and the sentence of section 3 on the report.
- **What a warden gets holds no account ID** of the student or of the
  technician. The warden sees the student's name, the room and the
  description, which is what somebody needs to look at a fault on site.
  No telephone number and no e-mail address.

## 8. The warden's pages (FR-WAR-08) and the database

"My dormitory" has a card that opens the reports. The tab "Fault reports"
is new. The page shows the reports as cards, for a phone and for a wide
screen alike, with three views: "New: to check" (the first), "All that
are not finished", "All reports". A report opens over the page with its
photo, the facts, the description, the box "Your check", the messages and
the history.

Nothing changes with one click. Each of the two buttons first asks, and
only "Yes, save it" sends it. "Not a fault" shows a field for the reason
and waits until it is long enough. The page asks the server for a view
and nothing else. Only a warden can open the page; the server checks that
before anything of it is produced.

`npm run appwrite:check` on 2026-12-01, project `6afa1cbf000cec97cead`:
295 items present, 3 additions missing.

| Addition | Why |
|---|---|
| Column `fault_reports.reviewedAt` (date and time, optional) | When the warden checked the report |
| Column `fault_reports.reviewedById` (text, 36 characters, optional) | Which warden checked it |
| Value "reviewed" in the list column `status_log.type` | The history line of the check |

No column is changed in kind or dropped, no value is removed, no existing
row is changed.

**Made on 2026-12-01** with the owner's word ("Yes, add them"). The script
reported 3 created. Read back the same day: the check says 297 present and
none missing; both columns are optional and empty on all six existing
reports; the list of statuses of a report still holds its five values; the
list of history kinds holds its fifteen old values and "reviewed"; no
report was changed (the newest change to a report is of 2026-11-30).

The read-back also showed that **the only warden account in the project is
the test warden**. Before a real warden can use the page, an administrator
has to make a warden account and choose its dormitory (Phase 1).

## 9. Tests

Unit tests (`npm test` on 2026-12-01: **795 of 795** over 30 files).
`tests/unit/warden-reports.test.ts` has 26 tests and passed on its first
run: which reports a warden sees and which never; that a warden without a
dormitory sees nothing; that the dormitory is read on the server and
after the role was checked; that the list and every count are limited in
the database; who checks and when; that "checked" is not a stored status;
who is told; the warden's rejection and the administrator's unchanged
one; everything a warden cannot do; that the two addresses are closed to
each other's roles; that assigning does not wait for the check; the
messages; what is sent to a warden; the new view of the list; the page.

**Nine older unit tests failed after the change, and all nine were
changed on purpose.** They said, in different ways, that a warden can do
nothing with fault reports: true until Phase 5 and no longer the
intention. None was deleted and none was made to check less:

- the two tests of the warden's tabs now name three tabs;
- the test that lists the server routes a warden may reach now names all
  eight and adds a check that in the two files which also change reports
  the warden is let in for reading only;
- the group "what a warden can do before Phase 5: nothing" is now "a
  warden whose dormitory is not known can do nothing", and its checks are
  unchanged and still pass;
- the test of who may reject keeps the student and the technician and adds
  the warden without a dormitory;
- the test that the rule for seeing a report is unchanged quotes the new
  rule;
- three tests of the messages name the warden beside the administrator;
- the test of the filter names lists the new one.

`npm run lint`: 0 errors, 2 older warnings. `npx tsc --noEmit` and `npm run
build`: pass.

Server tests: `tests/api/warden-reports.test.ts` (21 tests), **21 of 21**,
run on 2026-12-01 with the owner's word ("Try once, then update") as the
try before the live site: one run, 77 s, none skipped, against the local
server and the live project with test accounts only. Read back
afterwards: the project held what it held before (6 reports, 7 history
lines, no message, the same 53 log entries, no report checked). It covers the list (own
dormitory only, a dormitory named in the address, the counts), one report
of another dormitory, what is sent to a warden, the new view, the check
(who, a wrong decision, a body that names another warden, twice, a report
with a technician, another dormitory), "not a fault" (without a reason,
with one, the notification), everything a warden cannot change, that the
administrator assigns either way, and the messages. Two older server test
files were changed for the warden's new access: the list of addresses
that refuse a warden lost the four reading addresses and gained three that
stay closed, and the test of who may read messages now uses a report of
another dormitory for the warden. **Those two changed files were not run**
in the try: only this step's own file was.

Not possible with the test accounts that exist: a second warden (of
Dormitory B) and a warden without a dormitory. Those two cases are covered
by unit tests only.

In a browser (local server, 2026-12-01), signed in as the test warden,
with **made-up reports that a script put into the page in place of the
server's answers; nothing was sent to the server and nothing was written
to the database**: "My dormitory" with the new card and the new tab (this
page used the real server); the list in the view "New: to check" (the
page asked for `unchecked=1` and nothing else); one report with its facts,
"Your check" and the messages; "Checked: a real fault" (a question first,
nothing sent before "Yes, save it", then the status "Checked by the
warden" and the report gone from the view); "Not a fault" at 360 px and in
Lithuanian (the field, the waiting button, the question; answered
"Cancel"), with nothing running off the side and every control at least
44 px tall. After the additions, once, with the real database
and the test warden, **reading only**: the page opened in the view "New:
to check" and said "Nothing to check" (no report is new at the moment);
the three views answered 200 with 0, 4 and 6 reports, all from one
dormitory, and in none of them an account ID of a student or a technician
was sent; the summary counted 6. **Not tried:** any real check or
rejection, the notifications. Not tried at all: a screen reader.

## 10. Limitations and not implemented

- No real report has been checked or rejected by a warden yet, and there
  is no real warden account.
- Of the server tests, only this step's own file was run. The two older
  files that were changed for the warden (`roles.test.ts`,
  `report-tracking.test.ts`) were not, and Step B of Phase 4 (22 tests)
  and the other older files have not been run since Step A of Phase 4.
  (Later on 2026-12-01, with Step B: `report-tracking.test.ts` and seven
  other older files ran and passed; `roles.test.ts` is still not run.
  `docs/technician-jobs.md`, section 9.)
- The warden's list has three views and no search or other filter.
- The warden cannot take a check back. A report that was checked by
  mistake can still be rejected by the warden while it is new, or closed
  by an administrator.
- "Send to cleaner" is not built (the cleaner's role is parked).
- The warden does not see telephone numbers. Whether a warden should be
  able to call a student is not decided.
- A warden who runs more than one dormitory is not possible (D50: one
  warden, one dormitory).
- A report from before dormitories had IDs is seen by no warden.
- The server's refusals and the texts of notifications are English.
- The Lithuanian text is an unchecked draft (D44).
- The technician's phone page, the student who is not at home, the
  administrator's extras and duplicates are Steps B to D and are not
  built.

## How it works in ten lines

1. An administrator writes on a warden's record which ONE dormitory that warden runs.
2. For every request of a warden the server reads that dormitory from the record, never from the request.
3. The list of reports and every count are limited to that dormitory in the database query.
4. A report of another dormitory is answered "not found", like one that does not exist.
5. On a new report the warden says "Checked: a real fault" or "Not a fault" with a reason.
6. Both have an address of their own; the address that changes a report refuses a warden.
7. "Checked" is a mark on an open report and is shown as its status; the database keeps five statuses.
8. The administrator assigns a technician whether the report is checked or not.
9. The student is told about the check or the rejection; a reason is never in a notification.
10. What is sent to a warden holds no account ID, telephone number or e-mail address.

## Questions a reviewer may ask

**How do you know a warden cannot read another dormitory's reports?**
Three things. The dormitory is not sent by the browser; the server reads
it from the warden's record. The database query asks only for that
dormitory. And the rule is applied again to each row and to every single
report, history, photo and message thread, where another dormitory's
report is "not found". Unit tests cover the rule with two wardens, a
warden without a dormitory and a report without one; a server test tries
it with a real report of the other dormitory.

**Why can the warden not assign the technician?** The owner decided so
(D72), and it is the document's default. The warden knows the building;
the office knows the technicians' work. It also keeps the more powerful
changes with one role.

**What if the warden is away for a week?** Nothing waits. An administrator
assigns a report whether it is checked or not; no rule about assigning
reads the check.

**Why is "Checked" not a stored status?** For the same reason as
"Rejected" (D71): many rules decide from the status, and a new one would
have to be added to each. A checked report is an open report with a
mark; everything that holds for an open report holds for it.

**Why does the warden see the student's name?** To find the room and to
speak to the student on site, which is the warden's job. The warden gets
no account ID, no telephone number and no e-mail address.

**Why did nine older tests change?** They said that a warden can do
nothing with fault reports. That was the rule until this phase, and this
phase changes it on purpose. Each test was rewritten to state the new
rule exactly, and the cases that still hold (a warden without a
dormitory, everything a warden may never change) were kept.

**What was not tested?** The server tests of this step are written and not
run. The browser check used made-up data inside the page. A second warden
and a warden without a dormitory exist only in unit tests. No screen
reader was used.
