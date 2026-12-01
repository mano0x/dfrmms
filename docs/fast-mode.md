# The owner's order of 2026-12-01: fast mode

The owner sent this on 2026-12-01, after Phase 5, Step B went live. It is
kept here word for word. It replaces the rule "stop after every step"; the
safety rules stay. Where it disagrees with an earlier order of work
(`docs/dfrmms-progress.md`: Staff, Cleaning, Notices, Statistics and
Payments were parked), this order is the newer one and decides.

How the assistant reads it is written below the text, with the choices it
made. The decisions themselves are in `docs/build-plan.md` (D76 onwards).

---

```
I have little time. From now on, work in fast mode. This replaces the
rule "stop after every step". My safety rules stay.

GOAL
Finish the administrator's sections in this order. If time runs out,
the most important ones are done.
1. Reports queue - finish Step C. Yes, start it. Average time to fix
   uses the last 30 days. Record every export in Security events. Make
   the export file safe to open in Excel.
2. Students - finish what is open.
3. Rooms - check it against the prototype and fix what is missing.
4. Staff
5. Notices
6. Statistics
7. Cleaning
8. Payments
"More" keeps today's pages. Build nothing new there.

SIMPLE VERSION ONLY
Build the simplest version of each section that really works. Follow
the prototype picture for layout and wording. Leave out the extras and
write them in docs/later.md. Do not ask me about extras.
- Staff: list by role, dormitory, open jobs, "on leave". A person on
  leave gets no new work.
- Notices: title, message, who sees it, start and end, banner for
  students.
- Statistics: counts for a period, by category, by dormitory, per
  technician, repeat faults, export. No charts.
- Cleaning: areas, weekly schedule, today's rounds. The cleaner marks a
  round done, or "could not clean", which creates a fault report.
- Payments: tracking only. Rent per room type from settings, one charge
  per student per month, the administrator marks it paid, the student
  sees what is due. No deposits, no deductions, no refunds yet.

HOW TO WORK FASTER
- One section at a time. Start with a plan of at most 10 lines, then
  build the whole section without stopping between steps.
- When a choice has an obvious simple answer, choose it, write it in
  the decisions file, and tell me at the end. Ask me only when a wrong
  guess would be expensive.
- Database: show me ONE list of additions per section. I approve it
  once.
- Server tests: you may run them at the end of each section without
  asking. These words count as "Run API tests" for every section.
- At the end of each section: commit, push, and give me a short
  report: what works, a test list of at most 5 clicks, what you left
  out. Then start the next section's plan while I test.

RULES THAT DO NOT CHANGE
- Never change or delete existing data without asking me.
- No demo data in the live project.
- Role checks on the server, the confirm question before a change,
  unit tests, English and Lithuanian.
- Update docs/personal-data.md in every section that stores personal
  data.
```

---

## How the assistant reads it

- **"Commit, push"** means the working branch `dfrmms-upgrade`, as before.
  The live site (`main`) still moves only with the owner's word; the short
  report of each section says that it waits.
- **"The decisions file"** is `docs/build-plan.md`.
- **`docs/personal-data.md`** did not exist. The list of personal data has
  been kept in `docs/data-inventory.md` since the first module. To keep
  one list and not two, `docs/personal-data.md` is a short page that
  points to it, and the list itself stays where it is and is updated in
  every section that stores personal data.
- **`docs/later.md`** is new: what each section leaves out.
- **Database:** one list of additions per section, shown with the project
  ID, approved once. A section that needs none says so.
- **Server tests** run at the end of each section without asking, with
  test accounts only. They still create and remove their own test rows in
  the live project, because there is no other project.
- **What still needs the owner's word every time:** changing or deleting
  existing data; moving `main`; anything where a wrong guess would be
  expensive.
