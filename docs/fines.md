# Fines and appeals (FR-C-01 to FR-C-04)

Group G of the owner's order of 2026-12-07, item 35: "Fines and appeals."
Built on 10 December 2026 on the branch `dfrmms-upgrade` (decision D122).
Published on 12 December 2026.

## 1. What it does

- An administrator gives a fine to a student on the Payments page: the
  amount (0.01 to 1,000.00 EUR), which rule was broken, what happened, and an
  incident if there is one that names the student. The student is told.
- A fine is for breaking a dormitory rule, never for damage: damage charges
  are on the owner's list of things not to build.
- The student sees their fines on their own Payments page, with the total of
  the open ones. They pay outside the system; only an administrator marks a
  fine as paid (and can take the mark back) or cancels it with a reason.
- The student may appeal once, within 14 days of the fine, with a reason.
  Every administrator is told. While the appeal waits, the fine cannot be
  marked as paid.
- An administrator decides the appeal once: keep the fine, lower it (the
  amount before is kept) or cancel it, always with a reason that the student
  reads. The student is told.

## 2. Rules on the server

- Pure rules: `lib/fines.ts`. Server: `lib/server/fines.ts`. Routes:
  `app/api/fines` (GET and POST; administrators), `app/api/fines/mine` (GET;
  students), `app/api/fines/[id]` (PATCH; the student appeals, the
  administrator does the rest). Pages: `components/Fines.tsx` on the two
  Payments pages.
- The student must be a student the server knows; an incident is linked only
  when it names that student. The dormitory of the fine is the student's
  dormitory on that day.
- One change at a time for one fine (a lock row). Each change, its line in
  the security event log and the notification are one transaction.
- The log names the amount, never the rule, the reason or an appeal. New
  kinds: `fine-given`, `fine-changed`, `fine-appealed`, `fine-appeal-decided`.
- At most 30 fines, marks and decisions an hour for one administrator.
- A fine is never deleted.

## 3. Data

Table `fines`, added on 10 December 2026 with the owner's approval. It holds
the student, the dormitory, the amount, the rule and the reason, the
incident, who gave it and when, the marks (paid, cancelled with a reason)
and the appeal (text, time, decision, amount before, who decided, when, why).
How long fines are kept is not decided (not among the retention rules of
`docs/retention.md`).

## 4. Tests

- `tests/unit/fines.test.ts` (8).
- `tests/api/fines.test.ts`: the way against the running system with test
  accounts. Results in `docs/limitations.md`.

## 5. Limitations and not implemented

- The rule is written in words; it is not chosen from the versions of the
  rules (item 29), because the rules are free text without numbered sections.
- No money moves through the system; there is no receipt and no reminder to
  pay (both on the DO NOT BUILD list).
- A warden cannot give a fine: the warden records an incident, and the office
  decides.
- The Lithuanian text is a draft (D44).
