# The "partly" rows of 11 December 2026: the plan

On 11 December 2026 sixteen old rows of `docs/requirements.md` were
corrected; eight of them now say "Partly". The owner then wrote: "Now marked
as 'partly' make it". This is the plan for those eight, one of at most 10
lines each, with one list of database additions for one approval, as the
order of 2026-12-07 asks. Decisions from D129.

## 1. Privacy notice (FR-32)

1. The draft at `/privacy` gets the kinds of data that Groups F and G store:
   events and places, confirmed rules and accepted agreements, residence
   confirmations, fines and appeals, cleaning complaints, checklist ticks,
   community roles, the home address and the further emergency contacts.
2. It names the retention periods the owner chose (D118 and item 2 below) and
   says that no dormitory has confirmed them and that the rules are switched
   off until the owner switches them on.
3. Not possible for the tool: a lawyer's check. Who is responsible and how to
   make a request stay "not entered yet" until the owner enters them.

## 2. Old photos and closed reports (FR-34)

1. Two more retention rules in `lib/retention.ts`: the photos of a report
   that was closed more than N months ago are removed (the report stays and
   says so), and a report closed more than M months ago is removed with its
   history, messages and followers.
2. As the other rules: the daily job only counts until `RETENTION_MODE` is
   "on"; every run is logged; at most 200 rows a run.
3. The periods are the owner's decision (asked).
4. Column: `fault_reports.photosRemovedAt`.

## 3. Community roles (FR-P)

1. A student asks for one of three roles: event organiser, floor
   representative, council member. An administrator approves or refuses with
   a reason, and can end a role.
2. An event organiser's events are published at once (decision D7); the two
   other roles are shown on the profile and allow nothing extra.
3. Table: `community_roles`.

## 4. Emergency information (FR-E)

1. A student may add a home address and a second and third emergency
   contact on "My profile"; all stored encrypted, as the first contact.
2. An administrator sees them only with a reason, in the same look that is
   logged and shown to the student today (FR-STU-06).
3. Columns: `users.homeAddressEnc`, `users.emergencyMoreEnc`.

## 5. Applications for a room (FR-A)

1. No account for applicants: the code they were shown stays their key (a
   new role would touch every role check of the system).
2. New: the office can put an application on a waiting list, and decide it
   later; the applicant can withdraw it with the code.
3. New: "Accept and add the student" makes the student account with an
   invitation e-mail and the room in one step, and remembers which student
   the application became.
4. Columns: `room_applications.studentId`, `.withdrawnAt`, `.listedAt`,
   `.listedById`.

## 6. Payment reminders (FR-C)

1. On the owner's DO NOT BUILD list of 2026-12-07. Built only if the owner
   now says so (asked).
2. If yes: the daily job sends one notification three days before a rent
   charge is due and one on the day after, to the student only.
3. Columns, only if yes: `rent_charges.remindedAt`,
   `rent_charges.overdueRemindedAt`.

## 7. Visit times (FR-UX-08)

1. On "My profile" a student ticks when they are usually in the room:
   morning, afternoon, evening, for each day of the week.
2. The technician of the job and the administrator see the ticks beside the
   free words when they set the visit time.
3. Column: `users.visitSlots`.

## 8. Linked duplicate reports (FR-UX-12)

1. The students of reports that were merged into a kept report are told not
   only when it is repaired, but also when a technician is assigned, when a
   visit time is set and when it is closed.
2. They still never learn who sent the kept report. No database addition.

## The list of database additions (one approval)

One new table: `community_roles`. Eight new columns:
`users.homeAddressEnc`, `users.emergencyMoreEnc`, `users.visitSlots`,
`room_applications.studentId`, `room_applications.withdrawnAt`,
`room_applications.listedAt`, `room_applications.listedById`,
`fault_reports.photosRemovedAt`. Only with reminders: two more columns,
`rent_charges.remindedAt` and `rent_charges.overdueRemindedAt`. No existing
table, column or row is changed.

## Order of building

8, 7, 4, 3, 5, 2, 6 (if approved), 1 last, because the notice names what the
others store. Every new text in English, Lithuanian and Russian.

## What was done (11 December 2026)

The owner's answers: reminders "Keep them out", periods "Photos 12, reports
36 months", database "Yes, add them" (one table and eight columns; the check
afterwards: 634 present, 0 missing).

| Item | Row | Result |
|------|-----|--------|
| 8 | FR-UX-12 | Built: told at four changes of the kept report |
| 7 | FR-UX-08 | Built: ticks for each day and part of the day |
| 4 | FR-E | Built: a home address and up to three contacts (FR-E-01, FR-E-02) |
| 3 | FR-P | Built: community roles (FR-P-01 to FR-P-04) |
| 5 | FR-A | Further, still partly: waiting list, withdrawing, accept and add (FR-A-01 to FR-A-03) |
| 2 | FR-34 | Built, switched off: two more retention rules |
| 1 | FR-32 | Still partly: the notice names the new data and the proposed periods; no lawyer's check |
| 6 | FR-C | Not built: payment reminders stay out, at the owner's word |

What was left out is in `docs/later.md`, section 21. Decisions D129 to D133.
