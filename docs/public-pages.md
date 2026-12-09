# Public pages: the landing part, the user manual, the privacy draft

Written on 2026-12-05. The owner asked: "make it production ready please
and also create a landing page and user manual page too please".

**Added on 2026-12-09 (Group E of the order of 2026-12-07):** two more
pages open without signing in, `/emergency` (`docs/emergency.md`) and
`/poster` (`docs/poster.md`). The foot of every public page now also
leads to "Emergency help". The manual has 6 parts, 25 tasks and 99 steps;
eleven of the steps are new and one was changed for Group E. The rest of
this document is as it was written.

State: built, unit-tested and seen in a browser on a local server. **On the live site: the pages of 5 December since 2026-12-06, the later ones ("Emergency help", the poster, "Apply for a room") since the evening of 2026-12-09, when they were opened there without signing in.**

## What was asked, and what was built

| Asked | Built | Requirement |
|---|---|---|
| A landing page | The first screen goes on below the sign-in box: how it works, what each role gets, how personal data is treated, links to the two pages below | FR-UX-36 |
| A user manual page | `/manual`: a part for everybody and a part for each of the five roles, each task as numbered steps; a print button | FR-UX-37 |
| "Production ready" | Two things that needed no decision of the owner: a draft of the privacy notice at `/privacy`, and a read-only export of the project's data (`npm run backup:export`) | SEC-17, NFR-08 |

"Production ready" as a whole was **not** reached, and cannot be reached by
code alone. What is left, and who has to do it, is in section 6.

## 1. The landing part of the first screen

- The sign-in box stays where it was: at the top of the first screen
  (FR-UX-01). A student who comes to report a fault is not sent through a
  page of advertising first. Decision D86.
- Below it (`components/Landing.tsx`): three steps (report, follow,
  confirm), one card for each role, four sentences about personal data,
  and two links: the user manual and the privacy notice.
- One link near the headline, "See how it works", jumps down to it.
- It states only what the system does. No telephone number, address, price
  or promised time, and no SAMPLE value. A unit test refuses a digit in
  any of its texts.

## 2. The user manual

- `lib/manual.ts` lists, for every part, the tasks and their steps.
- A step never types the name of a button or a tab. It names the interface
  text by its key, and the page shows that text as the interface shows it,
  in the reader's language. Example: the step
  `Press "{send}".` with `send: "report.submit"` is shown as
  `Press "Send report".` If the button is renamed, the manual follows.
- A unit test checks that every tab a role sees is named in that role's
  part or in the part for everybody.
- The page is public. It tells nothing that the sign-in page and the
  public repository do not tell already.
- "Print this page" opens the browser's print window. On paper the header,
  the contents list and the foot are left out. Printing to a PDF gives the
  user manual for the appendix of the thesis.
- The Help page of every signed-in person has a button to the manual.

## 3. The draft of the privacy notice

- `/privacy`, sections in `lib/privacy.ts`. The facts come from
  `docs/data-inventory.md`.
- The page says at its top that it is a **draft** that no lawyer and no
  data protection officer has checked.
- Three sections cannot be written by the system and begin with "Not
  entered yet" or "Not decided yet": who is responsible, how long data is
  kept, how to make a request. A unit test keeps that wording until they
  are filled in. Until 2026-12-06 they were marked SAMPLE (changed by the
  owner's order, D90).
- It holds no legal wording: no legal basis, no article of a law, no
  period that was not decided.

## 4. The export of the project's data

- `npm run backup:export` (add `-- --files` for the photos) writes one
  JSON file per table, the sign-in accounts **without password hashes**,
  and a manifest with row counts and SHA-256 hashes into
  `backups/<time>/`. Git ignores that folder.
- The script only reads. A unit test lists every call it makes on the
  service and refuses any that creates, changes or removes.
- **It was not run.** A run puts personal data of real people on this
  computer, so it waits for the owner's word.
- **Restore is not built.** Until a backup was written into an empty second
  project once and compared with its manifest, this is an export, not a
  proven backup. NFR-08 is "Partly".

## 5. Tests

| File | Tests | What |
|---|---|---|
| `tests/unit/public-pages.test.ts` | 19 | Public addresses; text only, nothing from other websites; black, white and grey; 44 px; both languages; the landing part; the manual (parts, keys, words from the interface, every tab named, nothing invented); the privacy draft (draft mark, the "not entered yet" marks, sections, facts against the data inventory) |
| `tests/unit/backup.test.ts` | 5 | Read-only; no password hash; paging; the folder and the ignore rule; what is printed |

Run on 2026-12-05: `npm test`: **1040 of 1040 in 46 files**. Lint, type
check and build pass. No server test was needed: the pages call no address
under `/api`, and no server code changed.

Seen in a browser (local server, nobody signed in): the first screen with
the landing part, `/manual` (6 parts, 22 tasks, 66 steps; 67 since the step about "My profile" was added the same evening) and `/privacy`,
in English and in Lithuanian, at 360 px: no sideways scrolling, no link or
button under 44 px, no internal name in the text, no error in the console.
**Not seen in a browser:** the button on the Help page (it needs a
signed-in look; a unit test reads the line in the source) and a printed
page.

## 6. What "production ready" still needs

Only the owner can do these:

1. Real rents, room types, addresses and a check of the six rooms.
2. A new password for each real account, and a new database key.
3. Removing the 14 test accounts from the live project. This needs a second
   project for the tests first (the `tp:` commands exist since November).
4. The mail record of the domain, so that password reset by e-mail works.
5. A Lithuanian reader for all texts.
6. The three sections of the privacy notice that are not filled in, and a check by somebody
   who knows the law.
7. The decision what to do about the public repository and its history.

Code that is still missing (each is a piece of work of its own):

1. A second factor for administrators.
2. Closing a staff account in the application.
3. Retention: removing or anonymising data of a student who left.
4. A restore that was tried.

State on 2026-12-09: points 1, 3 and 4 were built on the working branch as
Group F of the order of 2026-12-07 (`docs/second-step.md`,
`docs/retention.md`, `docs/restore.md`). They are unit-tested and were not
tried against a real project; the restore was not tried at all.
5. A content policy without inline scripts.
6. Server messages in Lithuanian.

## 7. A public page that sends something (2026-12-09)

"Apply for a room" (`/apply`, `docs/applications.md`) is public like the
pages above, but it is not text only: its form and the code for reading
the answer go to two addresses under `/api/applications` that need no
session. They are the only such addresses besides signing in, the
password reset, the health check and the daily job. What protects them is
in `docs/applications.md`, section 4. The rule "a public page asks the
server for nothing" still holds for the landing part, the manual, the
privacy notice and the frame, and a unit test still checks it for them.

## How it works in ten lines

1. `/`, `/manual` and `/privacy` are in `PUBLIC_PAGES` (`lib/roles.ts`).
2. A public page has no check of the visitor, because it shows text only.
3. The first screen shows the sign-in box, then `<Landing />`.
4. `Landing` reads its sentences from `lib/messages` by key.
5. `lib/manual.ts` holds parts, tasks and steps as keys.
6. `stepText` puts the interface's own words into a step.
7. `/manual` shows `manualIn(messages)` for the chosen language.
8. `lib/privacy.ts` lists the sections of the notice and their texts.
9. `/privacy` shows them under a note that it is a draft.
10. `scripts/backup-export.mjs` lists and reads, and writes files locally.

## Questions a reviewer may ask

- **Why is there no separate landing page?** Because the first thing a
  student needs is the sign-in box. A separate page would add one click to
  the main task. The landing content is on the same screen, below.
- **How do you know the manual matches the interface?** Button and tab
  names are not typed into the manual. They are read from the same texts
  the pages use, and a test fails if a key does not exist.
- **Is the manual complete?** No. It covers the main tasks of each role. A
  test checks that every tab is named; it does not check every button.
- **Is the privacy notice legally valid?** No. It is a draft of facts. Who
  is responsible, the retention periods and the way to make a request are
  not decided, and nobody with legal knowledge has read it.
- **Is there a backup?** There is an export script that was not run, and no
  restore. This is stated as a limitation.
- **Is the Lithuanian text checked?** No. It is the assistant's draft, like
  all Lithuanian text of the system.
