# Students from a file and the invitation e-mail (FR-UX-13, FR-UX-16)

Group G of the owner's order of 2026-12-07, item 30: "Import of students
from a file, and an invitation e-mail in place of a typed password." Built on
10 December 2026 on the branch `dfrmms-upgrade` (decision D126). Not
published.

## 1. Students from a file (FR-UX-13)

On "Students" the administrator presses "Add from a file" and chooses a CSV
file. Its first line names the columns: `name`, `email`, `studentNumber`,
`university`, `dormitory`, `room`, `bed`, `startDate` (other usual names such
as "Student ID" or "E-mail" are understood). A comma or a semicolon separates
the columns. At most 200 students and 100,000 characters.

1. "Check the file": the server checks every line with the rules of "Add
   student" and against its records: the dormitory and the room by their
   names, the bed by its letter, the e-mail address and the student ID not
   taken and not twice in the file. The page shows each line as "Ready" or
   with its problems. Nothing is saved.
2. "Create the students", after a question: the lines without a problem are
   made five at a time (so that one request finishes well inside the time a
   server function may take), each with the code of "Add student"
   (`createStudent`: the same checks, limits, room and log) and an invitation
   e-mail. A line that fails is reported; the others stay.

The file is read in the browser and sent as text to the application's own
server (`/api/students/import`). This route alone accepts a body larger than
20 KB, up to the size of the largest file.

## 2. The invitation e-mail (FR-UX-16)

- "Add student" has a choice "Send an invitation e-mail instead of a typed
  password". The typed starting password stays possible, unchanged.
- With the invitation, the account gets a random password that nobody sees,
  and Appwrite's own e-mail sends the link of "Forgot your password?" (no
  paid mail service, decision D13). With the link the student chooses a
  password; they are not asked for a new one at first sign-in.
- A failed e-mail is logged ("invitation-sent", "failed") and the account
  stays. On the student's page, "Send the invitation again" repeats it, at
  most 50 times an hour for one administrator.
- The security event log never holds the e-mail address.

## 3. Tests

- `tests/unit/student-import.test.ts` (8).
- `tests/api/student-import.test.ts`: part one checks files and makes
  nothing; part two makes one made-up student and sends e-mails to a made-up
  address, and runs only with `DFRMMS_SEND_TEST_INVITES=yes` (decision D45:
  the owner's word first). Results in `docs/limitations.md`.

## 4. Limitations and not implemented

- Invitations are for students only; staff accounts are still made with a
  typed password on "Users" and "Staff".
- The words of the e-mail are those of Appwrite's recovery template ("reset
  your password"). The owner can change the template in the Appwrite console;
  the system cannot.
- Whether an invitation e-mail arrives in a real mailbox was not tried.
- No import of other roles, of rooms or of payments.
- The Lithuanian text is a draft (D44).
