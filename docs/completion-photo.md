# The photo of the finished repair (FR-TEC-13, FR-16)

Written on 2026-12-08. Group E of the owner's order of 2026-12-07, item 20.
Decision D106. This builds requirement FR-16 of the first list
("Technician attaches a completion photo").

## 1. What the owner asked for

"A photo of the finished repair by the technician."

## 2. What the technician does

On "My jobs" (`/technician`), on a job that is in progress or marked as
done: the box "Photo of the finished repair". The technician chooses one
picture and presses "Add the photo". The page asks first; nothing is sent
before "Yes, add". The photo is not required.

The photo can be replaced, with "Replace the photo". The one before it is
then attached to nothing, and the daily job removes it like every upload
that was never attached.

## 3. Who sees it

Everybody who may see the report, and nobody else: the student who sent
it, the dormitory office, the warden of that dormitory and the technician
of the job. The picture is served by the same address as the photo of the
fault (`GET /api/photos/<id>`), which checks the report first. The student
sees it in the box of their own report; the office and the warden in the
panel of the report.

The student is told: "A photo of the finished repair was added". Nobody
else is.

## 4. Rules on the server

| Rule | Where |
|---|---|
| Only the technician the report is assigned to | `canAddCompletionPhoto` in `lib/completion-photo.ts`; `attachCompletionPhoto` in `lib/server/reports.ts` |
| Only while the work is in progress or marked as done; not before, and not once the report is closed (409) | `completionPhotoOpen` |
| The picture goes through the same checked upload as a student's photo: the type is read from the content, the picture is written anew without hidden data, at most 20 uploads in 24 hours for one person | `POST /api/photos`, `acceptUpload` in `lib/server/uploads.ts` |
| Only a picture this technician uploaded, and not the photo of another report | `claimPhoto` |
| The photo of one report can be set five times (429) | `completionPhotoLimitProblem`, counted from the history |
| The photo, its line in the history and the notice are one transaction | `change(...)` |
| The daily job does not remove an attached repair photo | `photoIsAttached` looks at both columns |

Address: `PATCH /api/reports/<id>` with
`{ "action": "completion-photo", "photoFileId": "..." }`.

## 5. Data

One new column in the table `fault_reports`, `completionPhotoId`, with an
index, added on 2026-12-08 with the owner's approval. The file is stored
in the private bucket of the fault photos, under a name that begins with
the uploader's account ID. No new table and no new kind of history entry:
the line is a "note" entry with the mark `completion-photo`.

**Personal data:** a photo can show a room, and by accident a person or a
document. It is shown only to the people who may see the report. How long
it is kept is **not decided**, as for the photo of a fault
(`docs/data-inventory.md`).

## 6. Tests

**Unit tests:** `tests/unit/completion-photo.test.ts`, 10 tests
(FR-TEC-13). One older test was **changed on purpose** with a dated
comment: `tests/unit/technician-parts.test.ts`.

**Server tests:** `tests/api/completion-photo.test.ts`, 5 tests, run on
2026-12-08 through the local server against the live project, test
accounts as callers: **5 of 5** in the first run. Checked: refused for
the student of the report, an administrator, another technician, another
student, another site, a file that does not exist and a picture another
technician uploaded; refused before the work has started; attached while
in progress, with one line in the history and one notice to the student;
served to the student, the technician and an administrator and to nobody
else; replaced after "done" up to five times in all, the sixth refused;
refused once the student has confirmed the repair. One older server test
was **changed on purpose**: `tests/api/reports.test.ts`, "does not let
staff upload photos", now says that a technician can upload and an
administrator cannot. Afterwards the two reports, the pictures, the
notices and the log entries were removed.

**Browser:** looked at on 2026-12-09, on the local server, with a browser without a window (Edge, driven by a script) and test accounts; every question was closed with "Cancel", and the only request that was not a read was the sign-out. The page "My jobs" of the second test technician opened. **The box "Photo of the finished repair" was not seen**: that technician had no job, and no report was made for the look. The step of the manual about the photo was found on the manual page. So the upload and the picture on the student's page are checked by the server tests and the unit tests only.

## 7. Limitations and not implemented

- One photo for one report. A second one replaces the first.
- The history says that a photo was added, not which one. An older photo
  is not kept.
- The photo is not required, and a job can be marked as done without it.
- A technician cannot add a photo once the report is closed.
- The file picker of the page has a few English words that are not
  translated (it was so before).
- The Lithuanian text is an unchecked draft.

## How it works in ten lines

1. The technician opens a job that is in progress or done.
2. They choose a picture and say "Yes, add".
3. The picture is uploaded through the checked upload.
4. The server checks that the job is theirs and still open.
5. It checks that the picture is theirs and belongs to no other report.
6. It counts how often the photo of this report was set.
7. In one transaction it stores the photo, a line in the history and a notice.
8. The student is told.
9. Whoever may see the report is served the picture.
10. A replaced picture is removed by the daily job.

## Questions a reviewer may ask

**Can a technician attach a picture to any report?** No. The server reads
who the report is assigned to from its own records. Another technician
gets "not found".

**Can the address of the picture be guessed and opened?** The address
checks the report for every request. A person who may not see the report
gets "not found", also with the right ID.

**Why is the upload the same as the student's?** One checked way in:
the content is decoded, the picture is written anew without a GPS position,
and the size and the daily number are limited.
