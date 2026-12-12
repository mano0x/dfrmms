# Cleaning for students and supplies for cleaners (FR-CLN-08 to FR-CLN-10)

Group G of the owner's order of 2026-12-07, item 31: "Cleaning: supplies,
student complaints, the schedule shown to students." Built on 10 December
2026 on the branch `dfrmms-upgrade` (decision D123). Published on 12 December 2026. The
cleaning areas and rounds of fast mode, section 7, are in `docs/cleaning.md`.

## 1. What it does

- **The schedule for students.** A student opens "Cleaning" and sees, for the
  dormitory they live in today, each area in use with its days and its time.
  The name of the cleaner is not shown.
- **Complaints.** The student chooses one of those areas and writes what is
  wrong (5 to 500 characters). At most 3 complaints in 24 hours. Every
  administrator is told.
- **Supplies.** On "My rounds" a cleaner writes what is needed (3 to 300
  characters) for a dormitory where they have an area. At most 10 in 24
  hours. Every administrator is told.
- **Answers.** On the Cleaning page an administrator answers each complaint
  or request once: "Done" with an answer, or "Refuse" with a reason. The
  author is told and reads the answer on their page.

## 2. Rules on the server

- Pure rules: `lib/cleaning-requests.ts`. Server:
  `lib/server/cleaning-requests.ts`. Routes: `app/api/cleaning/requests`
  (GET administrators; POST students and cleaners),
  `app/api/cleaning/requests/mine` (GET; students and cleaners),
  `app/api/cleaning/requests/[id]` (PATCH; administrators). Pages:
  `app/student/cleaning`, and `components/CleaningRequests.tsx` on "My
  rounds" and on the administrator's Cleaning page.
- The role decides the kind: a student can only complain, a cleaner can only
  ask for supplies. The student's dormitory and the cleaner's dormitories come
  from the stays and the areas; an area of another dormitory is "not found".
- Each change, its line in the security event log and the notifications are
  one transaction. The log never holds the text or the answer. New kinds:
  `cleaning-request-sent`, `cleaning-request-answered`.
- Nothing is deleted; an answer is written once.

## 3. Data

Table `cleaning_requests`, added on 10 December 2026 with the owner's
approval: the kind, the dormitory, the area of a complaint, the author, the
text, the state, the answer, who answered and when. How long the rows are
kept is not decided.

## 4. Tests

- `tests/unit/cleaning-requests.test.ts` (5).
- `tests/api/cleaning-requests.test.ts`: the way against the running system
  with test accounts and one area of its own. Results in
  `docs/limitations.md`.

## 5. Limitations and not implemented

- "Supplies" are requests that the office answers; there is no stock list
  with numbers and no order to a shop.
- A complaint does not go to the cleaner: the office decides what to do.
- No photo with a complaint.
- The Lithuanian text is a draft (D44).
