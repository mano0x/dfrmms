# User guide: the cleaner

State on 2026-12-08, for the code on the branch `dfrmms-upgrade`. How the
guides are made and how a checklist is run: [README.md](README.md).

A cleaner cleans shared areas of a dormitory. The cleaner sees the rounds
of today and marks each one.

## 1. What a cleaner can do

- See today's rounds of the areas that the dormitory office gave them, with
  the planned time of each.
- Mark a round as done, once, after a question.
- Say that an area could not be cleaned, what is wrong and why (5 to 300
  characters). A fault report about that area is created for the office.
- See their notifications and their own profile.

## 2. What a cleaner cannot do

The server refuses each of these, whatever a page shows.

- Open a page of another role. The cleaner is sent back to "My rounds".
- See or mark a round of an area that belongs to another cleaner. For the
  cleaner such an area does not exist.
- Mark a round a second time, or change a mark.
- Mark a round of another day. The day comes from the server.
- See a fault report, a student, a room or a payment.
- Add an area or change the days and the time. The office does that.

## 3. Before you start (the same for every role)

### Sign in

1. Open the first page. Type your e-mail address and your password and press "Sign in".
2. You do not choose a role. The system opens the page that belongs to your account.
3. Accounts are created by the dormitory office. You cannot register yourself.

### Your password

1. When you sign in with a password that the office gave you, the page "Choose your own password" opens first. Choose a password that only you know.
2. Forgot it? Press "Forgot your password?" on the first page and follow the e-mail. If no e-mail arrives, ask the dormitory office.

### Language, notifications and help

1. The buttons EN and LT at the top change the language.
2. "Notifications" lists what happened to your reports and what the office wrote to you. The dormitory office opens it with the bell at the top.
3. The "?" at the top opens "Help": common questions for your role. "Sign out" ends your visit. Use it on a shared computer.
4. "My profile" shows your account: your name, your role and where to change your password. The dormitory office finds it in the "More" menu.
5. "Emergency help", at the foot of the first page and in "Help", opens without signing in. It says which number to call in an emergency and shows the duty numbers of the dormitories that the office has entered.

## 4. Your tasks, step by step

### Today's rounds

1. "My rounds" lists today's rounds of the areas that are yours, with the planned time of each.
2. After cleaning, press "Mark done" and then "Yes, it is cleaned". A round is marked once and cannot be changed.

### When you cannot clean an area

1. Press "Could not clean", choose what is wrong and write what happened.
2. Press "Yes, send it". A fault report is created for the dormitory office.

### Supplies

1. On "My rounds", under "Ask for supplies", write what is needed and press "Send the request". The dormitory office answers.

## 5. Test checklist

Tested by: ____________  Date: ____________  Address: ____________  Browser: ____________

Use the account of Test Cleaner. Rows 5 to 8 need at least two areas that
are given to Test Cleaner and planned for today (the office sets them on
the page "Cleaning" with "Add area"). A mark stays for good, so do these
rows only on a project without real students, or when the developer has
agreed. The column "Stores" is explained in the README, section 4.

Nobody has run this checklist by hand yet.

| No. | Do this | You should see | Requirement | Stores | OK? |
|-----|---------|----------------|-------------|--------|-----|
| 1 | Open the first page. Sign in once with a wrong password. Once only: several wrong tries lock the sign-in for a time. | "Invalid email or password." | FR-UX-01 | log | |
| 2 | Sign in with the right password. | "My rounds" opens, with "Today," and the date. | FR-CLN-01, FR-RO-03 | log | |
| 3 | Type `/admin` at the end of the address and press Enter. Do the same with `/student`. | Each time you are back on "My rounds". No page of another role is shown. | FR-RO-04 | log | |
| 4 | Look at the list when no area of yours is planned for today. | "No rounds today" and "No area of yours is planned for today." | FR-UX-20, FR-CLN-05 | nothing | |
| 5 | With rounds for today: look at the list. | Only the areas that are yours, each with its planned time, and "Marked: 0 of" the number of rounds. An area of another cleaner is not in the list. | FR-CLN-05 | nothing | |
| 6 | On one round press "Mark done" and then "Yes, it is cleaned". | First a question that names the area. Then "Marked as cleaned." The count goes up by one. | FR-CLN-05 | stays | |
| 7 | Look at the same round again. | It cannot be marked again: "A round is marked once and cannot be changed." | FR-CLN-05 | nothing | |
| 8 | On another round press "Could not clean". Choose under "What is wrong", write under "What happened" what happened, and press "Yes, send it". | A box that asks why the area could not be cleaned, with "A fault report is created for the dormitory office." Then: "Saved. A fault report was created." | FR-CLN-06 | stays | |
| 9 | Open "Notifications" and then "My profile". | Your own notifications. On "My profile": your name, your role and where to change your password. | FR-UX-38 | nothing | |
| 10 | Press "Sign out". Then type `/cleaner` at the end of the address. | The first page with the sign-in box, both times. | FR-RO-04, SEC-04 | nothing | |

## 6. Known limits

- The Lithuanian text is a draft. No native speaker has checked it yet.
- The page shows today only: no rounds of tomorrow and no history of the
  cleaner's own marks.
- A wrong mark cannot be taken back. The office cannot mark a round for a
  cleaner either.
- After "Could not clean", the notices about the progress of that fault
  report go to the cleaner, but the cleaner has no page to open the
  report. Nobody confirms the repair, so the report closes by itself after
  some days.
- The title of that fault report is in English only.
- Cleaners are on the page "Staff" since 8 December 2026, but cannot be
  marked as on leave. The office can close a cleaner's account there,
  after the cleaning areas were given to another cleaner.
