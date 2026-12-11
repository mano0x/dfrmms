# Group G of the order of 2026-12-07: the plan

Written on 10 December 2026, after the owner wrote "NEXT". The order
(`docs/build-order-2026-12-07.md`) asks, for each item, for a plan of at most
10 lines, then the simplest version that really works, and one list of
database additions for the whole group, approved once. Item 34 was started
on 2026-12-09 (the application form, `docs/applications.md`); its second
half is planned here. Nothing on the DO NOT BUILD list is planned: no QR
codes, no move-in or move-out checks with photos, no deposits, receipts,
payment reminders, damage charges, refunds or online payment.

Every item follows the standing rules: the server decides the caller, the
role and the dormitory from its own records; a question before every
change; Zod schemas with limits; a rate limit on every route that creates
something; nothing is deleted by a user action; English and Lithuanian
(the Lithuanian text is a draft, D44); unit tests and server tests;
`docs/requirements.md`, `docs/personal-data.md` and `docs/limitations.md`
updated at the end of the group. No demo data in the live project: every
text an administrator writes is empty until somebody writes it, and a page
then says "Not entered yet".

## Item 28. Events for students (FR-EV-01 to FR-EV-06)

1. A student proposes an event in their own dormitory: title, what happens, where in the building, day, from, until, number of places (empty: no limit).
2. The warden of that dormitory or an administrator publishes it, or refuses it with a reason the student reads. Staff can also make an event that is published at once.
3. Students of that dormitory see the published events that have not ended, with "Take a place" and "Give my place back", each after a question.
4. Places are counted under a lock (the existing lock table), so the last place cannot be taken twice.
5. Cancelling a published event needs a reason; everybody with a place gets a notification.
6. The daily job sends one reminder notification on the day before to everybody with a place.
7. Limits: 3 proposals a day for a student, 60 changes an hour for staff.
8. Tables: `dorm_events`, `event_places`.

## Item 29. Dormitory rules with versions (FR-R-01 to FR-R-04)

1. An administrator writes the rules of a dormitory as plain text and publishes them as version 1, 2, 3; a version is never changed, a new one says in a line what changed.
2. The students of that dormitory see a band "New rules: please read them" until they press "I have read the rules" for the newest version.
3. The administrator sees for each version how many students confirmed it and who has not.
4. The text is shown as plain paragraphs, never as HTML, so nothing in it can run.
5. Tables: `dorm_documents` (kind "rules"), `document_acceptances`.

## Item 30. Import from a file and the invitation e-mail (FR-UX-13, FR-UX-16)

1. Students page, "Add from a file": a CSV file with name, e-mail, student number, dormitory, room, bed and first day; at most 200 rows.
2. The server checks every row with the rules of "Add student" and shows a preview: what will be made, and what is wrong in which row. Nothing is saved yet.
3. "Create the students" makes them one by one with the code of "Add student"; a row that fails is reported and the others stay.
4. The invitation in place of a typed password: the account gets a random password that nobody sees, and Appwrite's own e-mail sends a link to set a password (the e-mail of "Forgot password"; no paid service, D13).
5. "Add student" offers "Send an invitation" or "Type a starting password" (kept). "Send the invitation again" for a student who has not signed in yet.
6. Every import and invitation is written to the security log; at most 5 imports an hour.
7. No database addition. Not tried: a real e-mail arriving (tests use made-up addresses).

## Item 31. Cleaning: supplies, complaints, the schedule (FR-CLN-08 to FR-CLN-10)

1. Students see the cleaning schedule of their own dormitory: area, days and time; no cleaner's name.
2. A student writes a complaint about one area of their dormitory (5 to 500 characters); an administrator marks it handled with an answer the student reads.
3. A cleaner asks for supplies (what is needed, 3 to 300 characters); an administrator marks it delivered or refuses it with a reason.
4. The Cleaning page gets two lists, complaints and supplies, open ones first.
5. Table: `cleaning_requests`.

## Item 32. Statistics: charts and a PDF report (FR-STA-11, FR-STA-12)

1. Bar charts drawn by the page itself (SVG, black and grey, no library) for the chosen period: reports per week, per kind of fault and per dormitory; each chart has its numbers in a table too.
2. "Print or save as PDF": a page made for paper with the numbers and the charts of the period; the browser's print window saves it as a PDF. No new dependency.
3. No database addition.

## Item 33. Onboarding (FR-UX-05, FR-UX-09, FR-UX-18, FR-UX-21)

1. "New here?" without signing in: each dormitory with its address, office times, a map link and the welcome text an administrator writes; links to apply, emergency help and sign in.
2. Welcome cards at a student's first sign-in: report a problem, follow it, confirm it is fixed. "Skip" or "Done" hides them for good; Help shows them again.
3. First-week checklist: an administrator writes the items of a dormitory (one per line, at most 15); a student ticks them; only that student sees the ticks; shown in the first 30 days of a stay.
4. "See how it works": a pretend fault from "sent" to "fixed" in five steps on screen; nothing is saved and no account is made.
5. Tables and columns: `dorm_documents` (kinds "welcome" and "checklist"), `checklist_ticks`, `users.welcomeDoneAt`.

## Item 34, second part. Agreements and residence confirmation (FR-G-01 to FR-G-04)

1. An administrator writes the agreement text of a dormitory, in versions like the rules. The tool writes no legal text: until the administrator writes one, the page says "Not entered yet".
2. A student sees the agreement with the facts of their own stay from the records (dormitory, room, bed, first day, monthly rent) and accepts it by typing their full name; the server keeps the version, the facts and a SHA-256 of both.
3. A page to print the accepted agreement.
4. Residence confirmation: the student asks (purpose optional); an administrator issues it with the signer's name and position, or refuses it with a reason. The words are the dormitory's confirmation text written by an administrator; the server fills in the facts and fixes them at that moment; the student prints it.
5. Tables: `dorm_documents` (kinds "agreement" and "confirmation"), `document_acceptances`, `residence_confirmations`.

## Item 35. Fines and appeals (FR-C-01 to FR-C-04)

1. An administrator gives a fine to a student: amount, the rule that was broken (in words), the reason, and an incident if there is one. A fine is for breaking a rule, never for damage (damage charges are on the DO NOT BUILD list).
2. The student sees it on the Payments page; only an administrator marks it paid or cancels it with a reason.
3. The student may appeal once within 14 days, with a reason. An administrator keeps the fine, lowers it or cancels it, always with a reason the student reads; both sides get a notification.
4. Table: `fines`.

## Item 36. More languages and a map (FR-LO-01, NFR-09)

1. Map: an administrator enters the coordinates of a dormitory (the columns exist since A2). "New here?" and the student's first page show "Open the map", a link to OpenStreetMap. No map is drawn inside the site, so the security policy stays at 'self' (this replaces D12, which allowed a map library and a tile host).
2. More languages: one more language, chosen by the owner, written by the tool as a draft like Lithuanian. The switch then offers three; a text that is missing falls back to English.
3. Database: the new language as a value of `users.preferredLanguage`.

## The list of database additions (one approval for the group)

New tables (8): `dorm_events`, `event_places`, `dorm_documents`,
`document_acceptances`, `checklist_ticks`, `residence_confirmations`,
`cleaning_requests`, `fines`. New column: `users.welcomeDoneAt`. Later,
when the owner has chosen it: the new language in
`users.preferredLanguage`. No existing table, column or row is changed.
The two columns of Group F (`users.anonymisedAt`, `users.anonymisedById`)
are a separate approval that is still open.

## Order of building

28, 29, 34 (second part), 35, 31, 33, 32, 30, 36. Items 29 and 34 share
their tables, and 35 names a rule of item 29. Item 30 sends real e-mails
and item 36 waits for the owner's choice of language, so they come last.

## What was built differently (written after the build, 10 December 2026)

- Item 32: the graphs already existed (FR-STA-08, 2026-12-05). Only the
  printed or PDF report was built (FR-STA-11). The graph of reports per week
  was not built (docs/later.md, section 20).
- Item 36: the owner chose Ukrainian, and on 11 December 2026 asked for
  Russian in its place (D128). Its value in
  `users.preferredLanguage` was not added (not in the approved list), so the
  language a student gives in the profile stays English or Lithuanian; the
  switch of the pages offers Russian.
- Item 30: invitations are for students only; the part of its server test
  that sends e-mails waits for the owner's word (D45).
- Decisions D120 to D127 in docs/build-plan.md.
