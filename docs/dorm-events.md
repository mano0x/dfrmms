# Events for students (FR-EV-01 to FR-EV-06)

Group G of the owner's order of 2026-12-07, item 28: "Events for students:
propose, publish, places, reminders." Built on 10 December 2026 on the
branch `dfrmms-upgrade` (decision D120). Published on 12 December 2026.

## 1. What the owner asked for

Students propose events, staff publish them, students take places, and
somebody reminds them. The plan of at most 10 lines is in
`docs/group-g-plan.md`. The word "events" alone means the security event log
in this code base (`/admin/events`, `lib/events.ts`), so this module is
called "dormitory events" in the code and "Events" on the pages.

## 2. The way of one event

1. A student proposes an event in the dormitory they live in today: name,
   what happens, where in the building, the day, from, until, and the number
   of places (or no limit). State "proposed". The wardens of the dormitory
   get a notification; when the dormitory has no warden, the administrators.
2. The warden of that dormitory or an administrator presses "Publish"
   (state "published"; the student is told) or "Do not publish" with a
   reason (state "refused"; the student is told and reads the reason).
3. The student may withdraw the proposal while it waits (state "cancelled").
4. Staff can also make an event that is published at once.
5. The students of the dormitory see a published event until it ends. They
   press "Take a place" and "Give my place back", each after a question,
   until the event starts.
6. Staff can cancel a published event with a reason. Everybody with a place,
   and the student who proposed it, get a notification.
7. The daily job (about 02:45 UTC) sends one notification to everybody with
   a place at an event that starts tomorrow on the dormitory's clock, and
   marks the event so that nobody is reminded twice.

## 3. Rules on the server

- Pure rules in `lib/dorm-events.ts`; the server part in
  `lib/server/dorm-events.ts`; routes `app/api/dorm-events/route.ts` (GET for
  staff, POST for everybody who may create), `app/api/dorm-events/mine` (GET,
  students) and `app/api/dorm-events/[id]` (PATCH, one action).
- The dormitory of a student comes from their stay today (`residenceFor`);
  the student form cannot name one (the schema is strict). A warden's
  dormitory comes from their own record; whatever a warden's form says is
  not used. An administrator names a dormitory that is in use.
- A warden works only on the events of their dormitory: any other event is
  "not found", also in the lists (the filter is applied twice). A student
  works only on events of the dormitory they live in.
- Places change one at a time for one event (a lock row of
  `lib/server/limiter.ts`), so two students cannot take the last place
  together; one of them gets "no free places" or "try again in a moment".
- One row per student and event (`event_places`, the row ID is made from
  both). Giving a place back sets `givenBackAt`; the row stays.
- A change, its line in the security event log and the first notifications
  are one transaction. More than 50 people are told in further
  transactions of 50, as the notices do.
- Limits: 3 proposals in 24 hours for a student; 60 events and answers an
  hour for one member of staff. A refusal is logged as "rate-limited".
- Nothing is deleted: "refused" and "cancelled" are states.

## 4. What each person is sent

- A student: the published events of their dormitory that have not ended,
  with the number of places taken and whether they have one, and their own
  proposals with the answers. Never who else comes and never an account ID.
- Staff: the events of the dormitory they run (all dormitories for an
  administrator), with the name of the person who proposed or made an event
  and the number of places taken. Never an account ID.

## 5. Data

Two tables, added on 10 December 2026 with the owner's approval
(`dorm_events`, `event_places`; `scripts/appwrite-setup.mjs`). An event holds
the dormitory, name, text, place, start and end (UTC), places, state, who
proposed it and their role, who decided and when, a reason, and when it was
reminded about. A place holds the event, the student, when it was taken and
when it was given back. The security event log gets three kinds:
`event-proposed`, `event-made`, `event-decided`; their detail names the day
only, never the reason. How long the rows are kept is not decided (they are
not among the retention rules of `docs/retention.md`).

## 6. Tests

- `tests/unit/dorm-events.test.ts`: the rules and checks of the code (22).
- `tests/api/dorm-events.test.ts`: the whole way against the running system
  with test accounts (9). The reminder is tried by calling the function of
  the daily job with a made-up "now". Run: see `docs/limitations.md`.

## 7. Limitations and not implemented

- A published test event of Dormitory A can be seen by the real students of
  that dormitory for the minute the server test file runs.
- Staff see how many places are taken, not who took them.
- No repeating events, no waiting list, no picture, no event for several
  dormitories at once.
- An event is on one day; one that goes past midnight is not possible.
- A student who presses at the same moment as another may be told to try
  again in a moment (the lock), even when places are free.
- The reminder comes with the daily job, early in the morning of the day
  before, not a fixed number of hours before the event.
- The Lithuanian text is a draft (D44).

## Added on 11 December 2026: the event organiser (FR-P-04)

A student whose role "event organiser" was approved (`docs/community-roles.md`)
proposes an event with the same form, and the server stores it as published
at once. The staff who answer proposals are told ("An event organiser
published an event") and can cancel it with a reason. For every other
student nothing changed: the event waits for the warden or an administrator.
