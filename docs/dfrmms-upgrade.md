# DFRMMS upgrade: the owner's instructions of 2026-11-28

## General rule (owner, 2026-11-29)

**Where this document disagrees with a decision the owner already made on
this site, the earlier decision wins, unless the owner says otherwise in the
answers below.** The earlier decisions are in `docs/build-plan.md`, section 3.

## The owner's answers of 2026-11-29

These answers change the document further down. Where they differ from it,
the answers count. They are saved word for word. One line was left unfilled
by the owner (the answer about U8) and is still open.

```text
Thank you. Here are my answers.

GENERAL RULE
Where the new document disagrees with a decision I already made on this
site, my earlier decision wins unless I say otherwise below. Add this
rule to the top of docs/dfrmms-upgrade.md.

YOUR QUESTIONS
1. The Phase 1 bug: remove it from the plan. It was a mistake in the
   prototype, not in the real site.
2. Starting a job: keep the 6-digit code at the door. Do not add a plain
   "Start job" button. Before Phase 5, suggest one simple and safe way
   to handle a student who is not at home, and ask me.
3. Closing a report: the student closes it as now. The administrator can
   also close it, but must give a reason. Record who closed it, and
   count the two kinds separately in statistics.
4. Passwords: keep the starting password typed by the administrator.
   Make sure the student must change it at first sign-in. Park the
   invitation e-mail and the file import. Tell me if the existing
   password-reset e-mail could work as an invitation.
5. Languages: keep the old plan, English and Lithuanian. Every new
   screen uses the message files in both languages from the start.

HOW TO WORK
- Branch: yes, make dfrmms-upgrade from today's work, not from main.
- Pushing: keep pushing this branch as before, so the work is not only
  on this computer. Do not merge into main and do not deploy without my
  word.
- Live database: keep asking before every write. Do not run the seed.
- Before Phase 2, tell me what it would take to have a second Appwrite
  project only for testing.
- Money in whole cents is fine.
- Screenshots: I will add them to docs/prototype/ before each phase. If
  there are none, follow the document and the existing style.

SIZE AND ORDER
I agree it is big. Change the order:
1. First, the administrator's main page (U8): [WRITE HERE: approved, or
   what to change].
2. Build Phases 1, 2, 3, 4, 5 and 7. In Phase 1 add only the warden
   role, not the cleaner.
3. Then write the threat model, the privacy notice and the user guides
   for what exists.
4. Phases 6, 8, 9 and 10 are parked. Build nothing for them now.
From then on, every phase that adds personal data also updates the
threat model and the privacy notice.

Update docs/dfrmms-progress.md with this order. Then show me the plan
for Phase 1 and wait.
```

## The document of 2026-11-28

Everything inside the block below is the owner's message, saved word for word.
Nothing in it was changed. Progress is kept in `docs/dfrmms-progress.md`.

```text
DFRMMS UPGRADE - INSTRUCTIONS FOR CLAUDE CODE

I have an existing website called DFRMMS (Dormitory Fault Reporting and
Maintenance Management System). Students log in and report faults in their
dormitory. Administrators log in and manage the reports. The site already
works. I want you to upgrade it step by step, following this document.

I am not an expert developer. Explain everything in simple English, in
short sentences, without jargon. When you need a decision from me, ask one
short question and offer 2 or 3 options.

==================================================================
PART 1 - HOW TO WORK
==================================================================

FIRST, before writing any code:
1. Save this whole message, word for word, as docs/dfrmms-upgrade.md.
2. Read the project: framework, folders, routes, database tables, how
   login and roles work, how pages are styled, how tests and the build run.
3. Look at the screenshots in docs/prototype/ if the folder exists. They
   show the design I want. Follow their layout. If a screenshot and this
   document disagree, ask me.
4. Create docs/dfrmms-progress.md with a checklist of the phases in Part 6.
5. Tell me in simple words: what the site is built with, which parts of
   this document already exist, which are missing, and which files you
   will change in Phase 1. Then STOP and wait for my OK.

WHILE WORKING:
- Work on a new git branch called dfrmms-upgrade. Do not push, merge or
  deploy. I will do that myself. If the project does not use git, tell me
  before changing anything.
- Do one phase at a time, in order. Stop after each phase.
- Use the framework, language, database and styling the project already
  has. Do not add a new framework or UI library. If you believe a new
  package is really needed, ask me first.
- Do not delete or break anything that works today. Existing accounts and
  reports must survive. Change the database only with migrations (scripts
  that change the database safely). Never drop a table or column that
  holds data. Show me the plan before any change to existing data.
- Keep the current look: black and white, rounded cards, the same font.
- If something here is unclear, or does not fit how the site is built,
  ask me. Do not guess.

AFTER EACH PHASE:
- Run the tests and the build. Fix anything you broke. If the project has
  no tests, add a few simple ones for the most important rules.
- Commit with a clear message, for example "Phase 2: rooms and beds".
- Tick the phase in docs/dfrmms-progress.md and note anything unfinished.
- Tell me what changed, and give me a short click-by-click test list for
  each role. Then STOP and wait.

==================================================================
PART 2 - RULES FOR EVERY PAGE
==================================================================
- Easy to understand: plain words on every button and label, no technical
  terms, one main button per page. Example: "How urgent is it?" and not
  "Maintenance classification".
- Check the user's role on the server for every page and every action.
  Hiding a link is not enough.
- Each role sees only what it needs (Part 3).
- Every page works on a phone. Buttons and links are at least 44px tall.
  Every form field has a visible label. Text contrast is at least 4.5:1.
- Records with history (students, rooms, reports, payments) are never
  deleted. They are closed or archived.
- Every change to a report, key, payment or incident is recorded: who,
  what, when.
- Counts, totals, occupancy and statistics are always calculated from the
  data. They are never typed in or stored separately.
- Values I have not decided go in ONE settings file (Part 7).
- Demo data goes in a separate seed file that I can remove later.
- Store times in UTC and show local time. Store money as exact decimals.
- Photo uploads: images only, size limit, safe file names.
- Never store card numbers or copies of ID documents. Never store or show
  passwords in plain text.

==================================================================
PART 3 - THE FIVE ROLES
==================================================================
STUDENT           Lives in one bed of one room. Reports faults and follows
                  them, registers guests, sees own payments and profile.
WARDEN (new)      Runs ONE dormitory on site. Checks new fault reports.
                  Handles keys, guests and incidents for that dormitory.
TECHNICIAN (new)  Repairs the faults assigned to them. Works on a phone.
                  Sees only their own jobs.
CLEANER (new)     Cleans areas on a schedule. Works on a phone. Sees only
                  their own rounds.
ADMINISTRATOR     Works in the office for ALL dormitories. Manages
                  students, staff, rooms, notices, payments and
                  statistics, and assigns reports to technicians.

==================================================================
PART 4 - HOW A FAULT REPORT MOVES
==================================================================
Status             Set by         What it means
Open               Student        Report created.
Reviewed           Warden         Warden confirmed it is a real fault.
Rejected           Warden/Admin   Not a fault. The student sees the reason.
Assigned           Administrator  A technician and a due date are set.
In progress        Technician     Pressed "Start job".
Waiting for parts  Technician     Pressed "Need parts" and gave a reason
                                  and the next visit time.
Resolved           Technician     Pressed "Mark as done".
Closed             Student        Pressed "Yes, it is fixed", rated 1-5.
Reopened           Student        Pressed "No, reopen it". Goes back to
                                  In progress.

Rules:
- Due date = report time + target time for that urgency (settings).
- A report is "Overdue" when the due date has passed and it is not
  Resolved.
- Only the student can close a report. If the student does not answer
  within the number of days in settings, it closes automatically.
- Time to fix = time it was Resolved minus time it was reported.
- Every status change adds a history entry and sends an in-app
  notification to the people involved. The student always sees the
  current step.
- Cleaning problems follow the same path, but go to a cleaner.

==================================================================
PART 5 - WHAT TO STORE (adapt to what already exists)
==================================================================
- Dormitory.
- Room: dormitory, floor, number (unique inside its dormitory), type,
  status (available, under repair, closed), own bathroom, own kitchen,
  note.
- Bed: belongs to a room, has a letter. The room type decides the beds:
  Single = A. Double = A, B. Triple = A, B, C. Custom = 1 to 6 beds.
  Beds are created automatically. A bed is free, occupied or blocked.
- Student: linked to ONE bed. Contact details, emergency contact,
  contract dates, visit preferences, account status (invited, active,
  suspended, moved out).
- Staff member: role, dormitories covered, trades (technicians), working
  hours, available or on leave.
- Report: title, category, description, photo, location (my bed area,
  whole room, or a common area), student's urgency, staff urgency with a
  reason, assigned person, due date, status, history, messages, rating,
  "me too" confirmations, link to a parent report when merged.
- Also: common area, notice, cleaning area, cleaning schedule, cleaning
  round, guest visit, key, key log, incident, charge, payment, deposit,
  internal staff note.

==================================================================
PART 6 - WHAT TO BUILD, PHASE BY PHASE
==================================================================

PHASE 1 - FOUNDATIONS
- Add the roles Warden, Technician and Cleaner, with permission checks.
- Create the settings file and the seed file.
- Fix this bug: when an administrator clicks a student, the site opens
  the student's own page. Administrator links must lead only to
  administrator pages. Student pages must refuse anyone else.
- Navigation tabs, added as each phase is built.
  Student: Fault reports, Neighbour notices, Free stuff, Notifications,
  Guests, Payments, My profile.
  Administrator: Reports queue, Students, Staff, Rooms, Cleaning,
  Notices, Payments, Statistics.

PHASE 2 - ROOMS AND BEDS (administrator)
- Create rooms and beds from the room data students already have. Show
  me the list before saving it.
- Rooms page: counts (rooms, beds, free beds, rooms with an open fault,
  rooms with repeat faults). Occupancy for all dormitories and for each
  one: percent filled, a bar, and text like "9 of 17 beds filled, 8
  free". A table by room type. A table of rooms with one slot per bed
  showing the student's name or "Free". Filters: type, "with a free
  bed". Search. A separate table for common areas.
- A room has a "repeat fault" when the same category is reported there
  more than once in 60 days. Highlight it.
- Add room: one room, or a range on one floor (for example 401 to 420).
  Choosing the type shows the beds that will be created.
- Rules: a bed with a student cannot be removed. One bed can be blocked
  without closing the room. A room with history can be closed, not
  deleted.

PHASE 3 - STUDENTS AND PROFILES
- Administrator, Students list: name, student ID, dormitory, room and
  bed, number of reports, account status, contract end. Search, filters.
- Administrator, student details: profile data, that student's reports,
  internal notes only staff can see, and actions: message, change room
  or bed, send password reset, suspend.
- Add student: name, student ID and email are required. Then dormitory,
  room and bed (only free beds are offered) and move-in date. Reject a
  duplicate email or student ID. The student gets an invitation email
  with a one-time link and sets their own password. Staff never set or
  see a password.
- Import students from .xlsx or .csv: show a preview, mark each row
  "Ready" or "Skipped" with the reason, import only ready rows after I
  confirm. Offer a template file to download.
- Student, My profile: personal details, contact and emergency contact,
  accommodation (room, bed, room type, roommates), repair visit
  preferences (may staff enter when I am out, best time, how to notify
  me), report summary. The student can edit contact details and
  preferences.

PHASE 4 - REPORTING AND TRACKING (student)
- Report form:
  - Counts in one small row: total, open, in progress, resolved, closed.
    They must add up to the total.
  - Category starts empty and is required. Add Cleaning and Pests.
  - "Where is it?": My bed area, Whole room, or Common area (then choose
    the area from a list).
  - "How urgent is it?": Can wait, Needs attention soon, Emergency. Each
    card shows everyday examples and the response time from settings.
    Note: "Staff may change the urgency after checking your report."
  - Choosing Emergency shows a warning with a "Call" button (number from
    settings).
  - Optional photo.
  - Side panel: "What happens next" and "Your latest report".
  - Dormitory, room and bed are filled in from the account, never typed.
- My reports: the list, and for each report the progress steps, the
  assigned person and visit time, messages with staff, and "Is it
  fixed?" (Yes closes it and asks for a rating, No reopens it).
- In common areas, show reports that already exist and let a student
  press "Me too" in place of creating a duplicate.
- Add the statuses, history and notifications from Part 4.

PHASE 5 - HANDLING REPORTS (warden, administrator, technician)
- Warden, Fault reports: new reports from their dormitory. Buttons:
  Send to technician, Send to cleaner, Not a fault (with a reason).
- Administrator, Reports queue:
  - Top counts: Overdue, Unassigned, Emergency open, In progress,
    Resolved this week, Average time to fix.
  - Table with search, filters and sorting. Each row shows both the
    staff urgency and what the student chose. Overdue rows stand out.
  - Side panel for the selected report: photo, student, phone, "may
    enter when out"; change urgency with a reason; assign a technician
    (offer only those with the right trade, covering that dormitory,
    not on leave, and show how many jobs each has); change status;
    message the student; history of that room; merge duplicates.
  - "Export list" as CSV.
- Technician, My jobs (phone first): counts, then one card per job with
  location, urgency, description, photo, "may enter when out" and best
  time. Buttons: Start job, Mark as done, Need parts, Parts arrived,
  Call student.

PHASE 6 - STAFF (administrator)
- One list of wardens, technicians and cleaners: role, work, dormitory,
  open tasks, availability. For technicians also jobs fixed this month
  and average rating.
- Details panel: contact, working hours, current work.
- "Mark as on leave" stops new work going to that person and asks me to
  reassign their open work.
- Add and edit staff. New staff get an invitation email like students.

PHASE 7 - NOTICES AND STATISTICS (administrator)
- Notices: title, type (Planned work, Announcement, Urgent), who sees it
  (all or one dormitory), start, end, message. Options: banner on the
  students' report page, send as notification, hide when it ends. List
  of scheduled, active and ended notices.
- Statistics for a chosen period: reports received, average time to
  fix, share fixed within target, reopened reports, average rating.
  Tables by category, by dormitory and per technician. A repeat-faults
  table. "Export report" as CSV.

PHASE 8 - CLEANING
- Administrator, Cleaning: weekly schedule for each area. Today's
  rounds with status (Cleaned, Due, Late, Could not clean), supplies and
  number of student complaints. Reassign a round or mark it done.
  Student complaints shown next to the schedule.
- A round is Late when it is not done one hour after its planned time.
- Cleaner, My rounds (phone first): each area with a task checklist and
  any student complaints. Buttons: Mark as cleaned, Supplies low, Could
  not clean (with a reason, which creates a repair report automatically).

PHASE 9 - GUESTS, KEYS AND INCIDENTS
- Student, Guests: register a guest (name, date, from, until, overnight
  or not). An overnight guest needs the roommates' agreement first. List
  of my guests with status. Guest rules. Warnings on my file.
- Warden, Guests: approve or refuse, check in, check out, see who is in
  the building now.
- Warden, Keys: one key per bed. Where each key is (with the student, in
  the cabinet, lost, returned). "Report lost" adds a replacement charge.
  A log of staff and common-area keys that are lent out.
- Warden, Incidents: record what happened (unregistered guest, person
  staying without permission, noise, smoking, damage, other), room,
  students involved, details, photo, action taken. The student concerned
  can see it and reply. Administrators can see all dormitories.

PHASE 10 - PAYMENTS (tracking only, no online card payments)
- Rent and deposit amounts per room type come from settings.
- Create a rent charge for each student each month, from their bed and
  contract dates.
- Student, Payments: amount due and due date, a button "I have paid by
  bank transfer" (status becomes "Waiting for confirmation"), list of
  charges and payments with receipts, how to pay, deposit held.
- Administrator, Payments: expected, received, to confirm, overdue and
  deposits held for the month. A table by student with "Record payment"
  and "Send reminder". Export for accounting.
- Damage from a fault report can become a charge to the student, a
  deduction from the deposit, or be split between roommates.
- At move-out: deposit minus deductions = refund.

PHASE 11 - ONLY IF I ASK LATER
- Move-in and move-out room checks with photos.
- QR codes on rooms that open the report form.
- More languages.
- Online payments through a payment provider.

==================================================================
PART 7 - SETTINGS FILE (use clearly marked placeholders for now)
==================================================================
Dormitory names. Categories. Common areas. Response time and target fix
time for each urgency. Emergency phone number. Days before a resolved
report closes automatically. Rent and deposit for each room type. Rent
due day. Bank details shown to students. Guest visiting hours. Maximum
overnight stays per month. Warden desk hours and phone.

==================================================================
PART 8 - QUESTIONS TO ASK ME AT THE RIGHT TIME
==================================================================
- Before Phase 2: how should existing students be matched to beds?
- Before Phase 3: can the site already send email? If not, suggest the
  simplest way.
- Before Phase 5: should the warden only check reports while the
  administrator assigns the technician (the default here), or should the
  warden assign directly?
- Before Phase 10: confirm that payments are tracking only.

==================================================================
PART 9 - WHEN EVERYTHING IS DONE
==================================================================
Give me: every settings value I still need to fill in, every seed file
to remove, a test checklist for each role, and anything unfinished.
```
