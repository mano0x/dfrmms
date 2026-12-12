# Rules, agreement and residence confirmation (FR-R-01 to FR-R-04, FR-G-01 to FR-G-04)

Group G of the owner's order of 2026-12-07, item 29 ("Dormitory rules with
versions, which students must acknowledge") and the second half of item 34
("agreements and residence confirmation"). Built on 10 December 2026 on the
branch `dfrmms-upgrade` (decision D121). Published on 12 December 2026. The same table of
texts also holds the welcome text and the first-week checklist of item 33.

## 1. One table of texts with versions

An administrator writes, for one dormitory, five kinds of text: the rules,
the agreement, the text of a residence confirmation, the welcome text of
"New here?" and the first-week checklist. The page is "Dormitory texts"
(`/admin/texts`, in the "More" menu). Each text is published as version 1,
2, 3 and so on. A version is never changed and never deleted; a change is a
new version with one line on what changed. The server takes the next number
under a lock, and a unique index on dormitory, kind and version refuses a
second version with the same number.

The system writes none of these texts. Until an administrator has written
one, the pages say "Not entered yet". This follows the owner's rule of
2026-11-20: never invent legal wording.

## 2. The rules (item 29)

- The students of the dormitory see the newest rules on "Rules and
  documents" (`/student/documents`) and a band on their first page until they
  press "I have read the rules" for the newest version.
- One row per student and version in `document_acceptances` (the row ID is
  made from both), with the time. A new version needs a new confirmation.
- The administrator sees how many of the students who live there today have
  confirmed the newest version, and the names of those who have not.

## 3. The agreement (item 34)

- A student sees the newest agreement with the facts of their own stay from
  the records: dormitory, room, bed, first day, last day and monthly rent (the
  rent of the stay, or of the room type, or the default amount, as on the
  Payments page).
- The student types their full name as it is on their account and presses
  "Accept the agreement". Spaces and capital letters do not matter.
- The server keeps the version, the typed name, the facts in one line and a
  SHA-256 of the text and the facts. "Print" opens a page without menus that
  the browser prints or saves as a PDF.

## 4. The residence confirmation (item 34)

- A student asks with an optional purpose ("for the migration office"). One
  request may wait at a time; at most 5 in 30 days. Every administrator is
  told.
- On "Confirmations" (`/admin/confirmations`) an administrator issues it with
  the name and the position of the person who signs, or refuses it with a
  reason. Once.
- Issuing needs the dormitory's confirmation text. Its placeholders
  `{name}`, `{studentNumber}`, `{dormitory}`, `{address}`, `{room}`,
  `{since}` and `{date}` are filled in from the records and kept with the
  confirmation, so a later change of the text or of the stay does not change
  a confirmation that was issued. If the student no longer lives in the room
  of the request, it cannot be issued.
- The student is told and prints it from "Rules and documents".

## 5. Rules on the server

- Pure rules: `lib/dorm-documents.ts`. Server: `lib/server/dorm-documents.ts`.
  Routes: `app/api/documents` (GET, POST; administrators),
  `app/api/documents/mine` (GET; students), `app/api/documents/accept` (POST;
  students), `app/api/confirmations` (GET administrators, POST students),
  `app/api/confirmations/[id]` (PATCH; administrators).
- The student's dormitory, name, stay and rent come from the server's
  records; a form cannot name them (strict schemas).
- Every change and its line in the security event log are one transaction.
  The log names the kind and the version, never the words of a text, a name
  or a reason. New kinds: `document-published`, `document-accepted`,
  `confirmation-requested`, `confirmation-decided`.
- Texts are shown as plain paragraphs (`paragraphsOf`), never as HTML.

## 6. Data

Tables `dorm_documents`, `document_acceptances` and
`residence_confirmations`, added on 10 December 2026 with the owner's
approval. Personal data: the typed name and the facts of a stay in an
acceptance; the purpose, the filled-in text (name, student ID, address of the
dormitory, room, first day) and the signer's name and position in a
confirmation. How long they are kept is not decided (not among the retention
rules of `docs/retention.md`).

## 7. Tests

- `tests/unit/dorm-documents.test.ts` (16).
- `tests/api/dorm-documents.test.ts`: the way against the running system with
  test accounts. Results in `docs/limitations.md`.

## 8. Limitations and not implemented

- Accepting by a typed name is not an electronic signature. It records that
  the student pressed the button while signed in, with the name they typed.
- No legal text was written by the tool, and none was checked by a lawyer.
- A version cannot be withdrawn; a mistake is corrected by the next version.
- The administrator sees who has not read the rules, but there is no
  reminder notification; the band on the first page is the reminder.
- One text for each dormitory: there is no text for all dormitories at once.
- The Lithuanian text is a draft (D44).
