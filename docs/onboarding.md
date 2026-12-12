# Onboarding (FR-UX-05, FR-UX-09, FR-UX-18, FR-UX-21)

Group G of the owner's order of 2026-12-07, item 33: "Onboarding: a 'New
here?' page, welcome cards, a first-week checklist, a 'See how it works'
walk-through." Built on 10 December 2026 on the branch `dfrmms-upgrade`
(decision D124). Published on 12 December 2026.

## 1. "New here?" (FR-UX-05)

A public page, `/new-here`, linked from the first page. For each dormitory in
use: its name and address, its office times, a link "Open the map" when its
coordinates are entered (a link to openstreetmap.org; no map is drawn inside
the site) and the welcome text an administrator writes under "Dormitory
texts" (kind "welcome", `docs/dorm-documents.md`). Buttons lead to "Apply for
a room", "See how it works", emergency help and sign-in. The facts are read
on the server (`newHereFacts` in `lib/server/onboarding.ts`) and kept for a
minute; nothing about any person is read or shown.

## 2. Welcome cards (FR-UX-21)

At a student's first sign-in, three cards on the first page: report a
problem, follow it, confirm it is fixed. "Done" or "Skip" writes the time on
the student's record (`users.welcomeDoneAt`, added with the owner's approval
on 10 December 2026) and the cards do not come back. On Help a student can
open them again; closing them there changes nothing.

## 3. First-week checklist (FR-UX-09)

An administrator writes the items of a dormitory under "Dormitory texts"
(kind "checklist": one item per line, at most 15). A student of that
dormitory sees the newest checklist on their first page from the first day
of their stay until 30 days after it, and ticks items or takes a tick back.
One row per student and item in `checklist_ticks`; the item is named by a
short hash of its words, so a tick stays when a new version keeps the same
item. Only the student reads their ticks.

## 4. "See how it works" (FR-UX-18)

A public page, `/how-it-works`: one pretend report, "The kitchen tap drips",
in five steps (sent, checked, assigned, visit, fixed) with "Back" and
"Next". Everything is on the page; nothing is read or saved and no account
is made.

## 5. Rules on the server

- Pure rules: `lib/onboarding.ts`. Server: `lib/server/onboarding.ts`.
  Routes for students only: `app/api/onboarding` (GET),
  `app/api/onboarding/welcome` (POST), `app/api/onboarding/tick` (POST).
- No text of a dormitory is written by the tool. A text that is not written
  is left out ("Not entered yet").
- Ticks are not written to the security event log (they are the student's
  own notes); the number of rows is bounded by the items of the checklists.

## 6. Tests

- `tests/unit/onboarding.test.ts` (7).
- `tests/api/onboarding.test.ts`: the public pages and the student's part
  against the running system with test accounts. Results in
  `docs/limitations.md`.

## 7. Limitations and not implemented

- FR-UX-17, the setup checklist of the office, is not part of item 33 and is
  not built.
- The walk-through shows words, not pictures of the real pages.
- The checklist has no due days and sends no reminder.
- The Lithuanian text is a draft (D44).
