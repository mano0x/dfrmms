# Notices of the dormitory office

Fast mode, section 5 (`docs/fast-mode.md`). Written on 2026-12-02.
Requirements FR-NOT-01 to FR-NOT-06. Decision D81. Prototype picture:
`phase7-notices` in `docs/prototype/admin`.

**State on 2026-12-02:** built, unit-tested, in the database (an empty
table) and server-tested. On the branch, not on the live site. No real
notice has been published.

These are not the "neighbour notices", which students write to each
other. Only an administrator writes these.

## 1. What the owner asked for

"Notices: title, message, who sees it, start and end, banner for
students." The simplest version that really works; extras go into
`docs/later.md`.

The purpose is in the line under the title of the page: "Tell students
about planned work before they report it." A student who reads "Hot water
off on Tuesday morning" does not send a fault report about it.

## 2. Publishing a notice (FR-NOT-01, FR-NOT-02)

The page "Notices" (`/admin/notices`) is for administrators only. The form
"New notice" has the fields of the prototype:

| Field | Rule |
|---|---|
| Title | 3 to 120 characters |
| Type | Planned work, Urgent or Announcement |
| Who sees it | All dormitories, or one dormitory from the server's list |
| Starts | A day and a time. Empty: now |
| Ends | A day and a time. Empty: until the notice is removed |
| Message | 5 to 1000 characters |

- "Publish notice" first asks: "Publish this notice to: Dormitory A?" Only
  "Yes, publish it" sends it.
- The times are typed as the dormitory's clock shows them (Vilnius) and
  stored in UTC. The end must be after the start and still to come. A
  start or an end more than 90 days away is refused
  (`officeNoticeMaxDays` in the settings file).
- The server checks every value again (`noticeInputSchema` and
  `noticeTimes` in `lib/office-notices.ts`) and checks that the dormitory
  exists. Who publishes comes from the session, never from the request.
- Limit: 20 notices an hour for one administrator
  (`officeNoticesPerHour`). A refusal by the limit is written to the
  security event log.
- **A published notice cannot be changed.** To correct it, the
  administrator removes it and publishes a new one. Students may already
  have read it, and the old text stays in the database.

## 3. The list and the state (FR-NOT-03)

"Published notices" shows each notice with its type, who sees it, the
title, the message, its time and who wrote it. The state is worked out
from the clock each time the list is read; it is not stored.

| State | When |
|---|---|
| Scheduled | The start is still to come |
| Active | Started, and not ended |
| Ended | The end has passed |

Active notices come first, then scheduled ones, then ended ones.

## 4. The banner for students (FR-NOT-04)

While a notice is active, the students it is for see it as a banner at
the top of their fault report page (`components/OfficeBanners.tsx`).

- A student sees the notices for all dormitories and the notices for the
  dormitory they live in. The server reads the dormitory from the
  student's allocation (`bannersForStudent` in
  `lib/server/office-notices.ts`); the request cannot name one.
- A student without a room sees only the notices for all dormitories.
- At most three banners: urgent first, then planned work, then
  announcements; the newest first within a type.
- A banner holds the type, the title, the message and, if there is one,
  the end. It does not say who wrote it or which dormitory it is for.
- One address answers both pages (`GET /api/office-notices`). The server
  decides by the role of the caller: an administrator gets the list, a
  student gets their banners. A warden and a technician get neither.
- If the banners cannot be read, the page shows none and works as before.

## 5. Removing a notice (FR-NOT-05)

"Remove" first asks, and asks why (3 to 200 characters). After "Yes,
remove it" the notice is hidden from students at once and leaves the list.

Nothing is deleted. The row keeps its text and gets three values: when it
was removed, by whom, and the reason. A removed notice cannot be removed
again, and there is no address that changes a notice in any other way.

## 6. Data

One new table, `office_notices`, added on 2026-12-02.

| What | Column | Who reads it |
|------|--------|--------------|
| Title, message, type | `title`, `message`, `type` | Administrators; the students the notice is for, while it is active |
| Who sees it | `dormitoryId` (empty: all dormitories) | Administrators |
| Start and end | `startsAt`, `endsAt` | Administrators; the end is shown on the banner |
| Who published it, when | `createdById`, `createdAt` | Administrators (as a name) |
| The "removed" mark, who, why | `removedAt`, `removedById`, `removeReason` | The server only; the page does not show removed notices |

The table grants no permission to anybody; only the server reads and
writes it. The only personal data is the account ID of the administrator
who published or removed a notice. A notice is written for many students
and should name no person; the message is free text and nothing checks
that.

**The database step.** `npm run appwrite:check` showed 300 present and 2
missing lines (the table; its 11 columns and 1 index). The owner saw it
with the project ID and answered "Yes, add it". `npm run appwrite:setup`
created the table, the 11 columns and the index, and nothing else. Check
afterwards: 313 present, 0 missing. The table has 0 rows. The numbers of
the other tables were the same before and after.

## 7. Tests

**Unit tests:** `tests/unit/office-notices.test.ts` (10 tests, the rules)
and `tests/unit/office-notices-pages.test.ts` (11 tests, the server
module, the pages, the words and the set-up script), titles FR-NOT-01 to
06. `npm test` on 2026-12-02: **924 of 924 in 38 files**; lint, types and
build pass. One older unit test listed Notices among the sections that
are not built; it was updated (three are left).

**Server tests:** `tests/api/office-notices.test.ts`, 8 tests, run on 2026-12-02 at the end of the section, local development server, live project, test accounts only. **8 of 8 in one run, 45 s.** Every notice the tests published was removed from the database afterwards (with the server key; the application itself cannot delete a notice). Read back after the run: 0 notices, and 17 profiles, 6 reports, 7 history lines and 2 notifications, as before.

**Browser:** opened on 2026-12-02 on the local server.

- Signed in as the test administrator, with the real (empty) list: the
  form, its six labelled fields (each 44 px tall), and "No notices yet".
  The form was filled with text marked SAMPLE and "Publish notice" was
  pressed: the question appeared and was answered with "Cancel". A script
  in the page stopped every request that would change something; none was
  sent.
- **With four made-up notices put into the page by a script:** the list
  with two active, one scheduled and one ended notice; the question for
  "Remove" with its field for the reason, answered with "Cancel"; the
  page at 360 px without sideways scrolling.
- Signed in as the test student: no banner with the real data (there is
  no notice). **With two made-up notices put into the page by a script:**
  two banners above the page, the urgent one with a thick black border.
- **Not seen in a browser:** a notice really published and really
  removed (the server tests did that), the page at 1440 px, Lithuanian.

## 8. Limitations and not implemented

- No real notice has been published. The table is empty.
- A published notice cannot be corrected, only removed and published
  again.
- Students are not told about a new notice. They see it when they open
  their fault report page. It is not on their other pages, and a student
  cannot close a banner.
- A student sees at most three banners. The page does not tell the
  administrator when more than three notices are active for a dormitory.
- Wardens and technicians do not see the notices.
- Removed notices and their reasons are in the database and not on the
  page.
- Publishing and removing are not written to the security event log. The
  row itself says who published, who removed, when and why.
- Nothing stops an administrator from writing a person's name in a
  notice.
- The times are read as the dormitory's clock, also when the
  administrator's computer is set to another time zone. The form says so.
- The sentences of a refusal by the server are in English only. The
  Lithuanian text of the page is an unchecked draft.
- Left out on purpose: see `docs/later.md`, section 5.

## How it works in ten lines

1. Only an administrator opens "Notices" and publishes.
2. A notice has a title, a message, a type, who sees it, a start and an
   end.
3. "Publish notice" first asks; the server checks every value again.
4. Times are typed on the dormitory's clock and stored in UTC.
5. The state (scheduled, active, ended) is worked out from the clock.
6. A student's page asks the server for banners.
7. The server reads the student's dormitory from their allocation.
8. It sends the active notices for all dormitories or for that one: at
   most three, urgent first, without the author.
9. "Remove" asks for a reason, hides the notice and keeps the row.
10. Nothing is changed afterwards and nothing is deleted.

## Questions a reviewer may ask

**Can a student read the notices of another dormitory?** No. The
dormitory is not in the request. The server takes it from the student's
own allocation, and a server test checks it with two students of two
dormitories.

**Can a student, a warden or a technician publish or remove one?** No.
Both addresses let in administrators only; the server tests try each
role and a request from another site.

**Why can a notice not be edited?** Students may have acted on what they
read. Removing and publishing again keeps both texts, with who and why.

**Why is the state not stored?** It follows from the start, the end and
the clock. A stored state would need a job that changes it on time, and
could be wrong.

**What was not tested?** No real notice was published in a browser; the
browser look used made-up notices and cancelled both questions. The
server tests published and removed test notices and deleted them.
