# The owner's order of 2026-12-07: build what is still not built

Sent by the owner on 7 December 2026, in the evening. It is kept here word
for word. The work is done in the groups below, in this order, on the
branch `dfrmms-upgrade`. What was done for each group is written in
`docs/dfrmms-progress.md`; the decisions are in `docs/build-plan.md`
(from D93). The older rules of the project stay in force: nothing goes to
`main` or to the live site without the owner's word.

```
Build what is still not built, in the groups below, in this order.

HOW TO WORK
- One group at a time. For each item: a plan of at most 10 lines, then
  build the simplest version that really works.
- Stop after each group with a short report: what works, a test list of
  at most 5 clicks per item, what you left out.
- Database: one list of additions per group, I approve once. Never
  change or delete existing data without asking me.
- Role checks on the server, the confirm question before a change,
  unit and server tests, English and Lithuanian.
- After each group, update docs/requirements.md, docs/personal-data.md,
  docs/limitations.md and the numbers in the thesis.
- No demo data in the live project.

GROUP A - FIX WHAT EXISTS
1. Messages on a report: under the message box, say who sees them (the
   student, the dormitory office, the warden of that dormitory, the
   assigned technician). Show who wrote each message by role.
2. Buttons: on every page, anything that does an action looks like a
   button, at least 44 px tall. Only links to another page look like
   links.
3. Visit code: say plainly on the student's page when and where to
   press the button that makes the one-time code.

GROUP B - DOCUMENTS FOR THE THESIS
4. User guide for each role, with a test checklist for each role.
5. Threat model.
6. One table that links every requirement to its tests.

GROUP C - SMALL FEATURES FOR STUDENTS
7. Office times: an administrator sets the days and times somebody is
   in the office, for each dormitory, with notes such as "closed on
   24 December". Students see it on their first page and in Help.
8. "Ask again": when a report has no answer after the promised time,
   the student can press it once in 24 hours. It notifies the office
   and the warden, and such reports come first in the queue.
9. Moving out: the student presses "I am moving out" with a date. An
   administrator confirms or refuses with a reason. On confirmation
   the stay ends, the bed becomes free and the account is suspended.
10. Payments: the student presses "I have paid". The charge becomes
    "Waiting for confirmation". Only the administrator marks it paid.

GROUP D - THE WARDEN'S WORK
11. Guests: the student registers a guest before the visit (name, date,
    from, until, overnight or not). For an overnight stay the roommate
    agrees first. The warden approves or refuses, checks the guest in
    and out, and sees who is in the building. A guest without
    permission may not enter.
12. Keys: handled by the warden. One key per bed, where each key is,
    handing over and taking back. For a lost key the warden gives a
    replacement and the student gets a replacement fee in Payments.
13. Incidents: the warden records what happened, with room, students
    and action taken. The student concerned can read it and reply.

GROUP E - NICE TO HAVE
14. Merging duplicate reports.
15. "Assign to" offers only technicians of the right trade.
16. Notices: edit, save as draft, also send as a notification.
17. Closing and editing a staff account in the application.
18. Statistics: a period by date, a filter by dormitory, clicking a
    number to see its reports.
19. Staff: cleaners in the list, reassign all open work in one click.
20. A photo of the finished repair by the technician.
21. An emergency help page without signing in.
22. A poster page and a monthly summary to print.

GROUP F - BEFORE REAL STUDENTS USE IT
23. A separate database for tests. Tell me my part first.
24. Restore from a backup, tried once on the test database.
25. Retention rules: how long data is kept, and anonymising a student
    who left. Ask me for the periods.
26. A second factor for staff sign-in.
27. Real rents and dormitory details: give me a form or a list, I fill
    it in.

GROUP G - LARGER FEATURES
28. Events for students: propose, publish, places, reminders.
29. Dormitory rules with versions, which students must acknowledge.
30. Import of students from a file, and an invitation e-mail in place
    of a typed password.
31. Cleaning: supplies, student complaints, the schedule shown to
    students.
32. Statistics: charts and a PDF report.
33. Onboarding: a "New here?" page, welcome cards, a first-week
    checklist, a "See how it works" walk-through.
34. Applications for a place, agreements and residence confirmation.
35. Fines and appeals.
36. More languages, and a map of the dormitory.

DO NOT BUILD
QR codes on rooms. Move-in and move-out checks with photos. Deposits,
receipts, payment reminders, damage charges, refunds, online payment.
```
