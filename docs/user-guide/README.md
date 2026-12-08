# User guides and test checklists

State on 2026-12-08, for the code on the branch `dfrmms-upgrade` (Group B of
the order of 2026-12-07, item 4: "User guide for each role, with a test
checklist for each role").

There is one guide for each of the five roles. Every guide has the same six
sections: what the role can do, what it cannot do, the steps that are the
same for everybody, the steps of the role's own tasks, a test checklist, and
the known limits.

| Role | Guide | First page after sign-in |
|------|-------|--------------------------|
| Student | [student.md](student.md) | "Fault reports" (`/student`) |
| Technician | [technician.md](technician.md) | "My jobs" (`/technician`) |
| Warden | [warden.md](warden.md) | "My dormitory" (`/warden`) |
| Cleaner | [cleaner.md](cleaner.md) | "My rounds" (`/cleaner`) |
| Administrator (the dormitory office) | [administrator.md](administrator.md) | "Reports queue" (`/admin`) |

The guides are in English only. The pages themselves are in English and
Lithuanian.

## 1. Where the steps come from

Sections 3 and 4 of every guide hold the steps of the user manual that is
inside the system: the page "User manual" (`/manual`), which opens without
signing in (requirement FR-UX-37). The manual takes the name of every button
and tab from the same text file as the page itself, so it cannot call a
button by a name the page does not use.

A unit test (`tests/unit/user-guides.test.ts`) reads the five guides and
fails when

- a step of the manual is missing in a guide, or a guide has a step the
  manual does not have, or the order differs;
- a checklist names a requirement that is not in `docs/requirements.md`, or
  a checklist row names no requirement that has an automated test;
- a checklist says a page is refused and the rule of the server
  (`mayOpen` in `lib/roles.ts`) would let that role in;
- a guide holds an e-mail address that is not a made-up one.

So when a button is renamed or a step is added to the manual, `npm test`
fails until the guide is changed too.

## 2. How to run a test checklist

1. **Use a test account, never the account of a real person.** The test
   accounts are made by `npm run appwrite:test-users`
   (`scripts/appwrite-test-users.mjs` lists them). The checklists use:
   Test Student One (Dormitory A), Test Student Two (Dormitory B), Test
   Technician One, Test Technician Two, Test Warden (Dormitory A), Test
   Cleaner and Test Administrator. Every address of a test account ends in
   `@example.com`.
2. **The password is not in this document, and in no other document.** The
   test accounts share one password. It is kept only in the file
   `.env.local` on the developer's computer, under the name
   `TEST_USER_PASSWORD`. Ask the developer for it. Type it yourself.
3. Write your name, the date, the address you tested and your browser in
   the box at the top of the checklist.
4. Do the rows in their order. Write "yes" or "no" in the last column. For a
   "no", write down what the page showed. That is either a fault of the page
   or a fault of the guide; both are worth knowing.
5. When you have finished, tell the developer. The developer runs
   `npm run test:cleanup` (section 4 says what it removes).

## 3. One full round across the roles

A fault report passes through four roles. To test the whole way, do the
rows in this order. The numbers are the row numbers of each checklist.

| Step | Who | Rows | What happens |
|------|-----|------|--------------|
| 1 | Test Student One | 1 to 8 | Signs in and sends three reports about the room: "Checklist A", "Checklist B" and "Checklist C" |
| 2 | Test Warden | all | Checks report A as a real fault, rejects report B, writes a message |
| 3 | Test Administrator | 1 to 8 | Gives report A to Test Technician One, plans the visit, writes a message, closes report C |
| 4 | Test Technician One | 1 to 6 | Opens the job and plans the visit |
| 5 | Test Student One | 9 to 11 | Sees the technician and makes the visit code |
| 6 | Test Technician One | 7 to 15 | Starts the work with the code and marks the job as done |
| 7 | Test Student One | 12 to 23 | Confirms the repair, and does the rows that need nobody else |
| 8 | Test Administrator | 9 to 23 | The rows that need nobody else, and the answer to the student's request |
| 9 | Test Cleaner | all | Needs nobody else |

The round uses a fault **in the room** on purpose. Students of the same
dormitory can see the title, the category and the status of a report about
a shared area, so a test report about a shared area would be seen by other
people.

## 4. What a checklist row stores

The system has one database. The local development server and the public
address both use it. So a checklist row that stores something stores it
there. The column "Stores" of every checklist says what a row leaves:

| Word | Meaning |
|------|---------|
| nothing | The row only reads. |
| log | The row adds a line to the security event log (for example a sign-in, a refused page or an export). Log lines are never removed by hand. |
| test | The row stores rows of a test account that `npm run test:cleanup` removes: the fault reports of the test accounts with their history, messages, "Me too" joins, visit codes and photos, and the notifications sent to the test accounts. |
| stays | The row stores something that no page can delete and that the clean-up does not remove (for example a request to the office, a published notice, a cleaning mark). Do such a row only on a project without real students, or when the developer has agreed. |

No user action deletes anything in this system: "remove" sets a mark and
keeps the row. This is why "stays" rows are marked.

## 5. What these checklists are, and what they are not

- **Nobody has run these checklists by hand yet.** They were written on
  2026-12-08 from the texts of the pages, the user manual and the
  requirements. A box that was ticked does not exist yet. This is also
  written in `docs/limitations.md`.
- They do not replace the automated tests. Every row names the requirement
  it looks at; `docs/requirements-tests.md` lists the unit tests and the
  server tests of each requirement.
- They check that the pages do what the requirements say. They do not
  measure whether a first-time user finds a page easy (NFR-02 is not
  verified), and they are not a security test (`docs/threat-model.md`).
- They were written for a wide screen. A phone was not considered row by
  row.
