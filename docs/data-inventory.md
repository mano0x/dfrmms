# Data inventory

What the system stores, about whom, why, and who can read it. Started with
module A2 on 2026-11-24 and updated by every module.

This is a working document for the thesis and for the privacy notice of
module F1. It describes the code on the branch `feature/dormitory-portal`.
Retention periods are not decided yet: until module F1 sets them, nothing is
deleted automatically. No real retention period, legal basis or wording is
stated here; where one is needed it is marked `TO DECIDE`.

## Where the data is

- **Appwrite Cloud, Frankfurt region**: sign-in accounts, the database
  `dfrmms`, and two private file buckets.
- **Vercel**: runs the application. It stores no application data. Function
  region set to Frankfurt in `vercel.json`; to be confirmed in the dashboard
  at the next deployment.
- **The browser**: one httpOnly session cookie. Nothing else is stored in
  the browser.

No table or bucket grants any permission. Only the server reads or writes
them, with an API key that never leaves the server.

## Accounts in the project today

All data in the project is made up, except as listed here.

| Account | Kind | Note |
|---------|------|------|
| `admin@`, `technician@`, `student@dfrmms.space` | The owner's own accounts | The mailbox does not exist; the names are the owner's choice. |
| The tester's account (its e-mail address was taken out of this public file on 2026-12-04) | Tester account with a real e-mail address | Created on purpose by the owner. Never used in automated tests. It has a profile and a room allocation like any resident. To be removed or anonymised before the system is shown publicly: `TO DECIDE` by the owner. |
| `dfrmms.test.*@example.com` (13 accounts since 2026-11-29: the test warden was added) | Test accounts | Made-up names; `example.com` cannot receive mail. Removed with `npm run appwrite:test-users -- --remove`. |

## Sign-in accounts (Appwrite Auth)

| Data | Why | Who reads it |
|------|-----|--------------|
| Name, e-mail address | Sign-in; shown to staff | The person; administrators (user list) |
| Password | Sign-in | Nobody. Appwrite stores only a hash; the application never stores or logs a password. |
| Role label (`student`, `technician`, `admin`) | Decides what the account may do | Server only |
| Sessions | Keep the person signed in for up to 12 hours | Server only |
| Label `mustchangepw` (Phase 3 of the upgrade) | Marks a password that an administrator typed and that the person must replace | Server only. No personal data. |

## Database tables

"Resident" below means an account with the role `student`.

| Table | Personal data in it | Why | Who can read it through the application |
|-------|---------------------|-----|------------------------------------------|
| `users` | Name, e-mail, role, technician's specialisation; for a warden the ID of the one dormitory they run (`wardenDormitoryId`, Phase 1 of the upgrade; the field exists since 2026-11-29); old text copies of dormitory and room (no longer read) | Profile | The person; administrators |
| `fault_reports` | Resident's account ID and name, dormitory and room, the description, optional photo | Handling the fault | The resident who reported it; the technician it is assigned to (until Phase 5, Step B of the upgrade: every technician); administrators; since Phase 5, Step A the warden of its dormitory |
| `fault_reports` (since B5) | Whether the fault is in the resident's room or in a shared area of their dormitory, and which area | Sending the technician to the right place | Everyone who may read the report |
| `fault_reports` (since B3) | Whether the resident allowed entry in their absence; an administrator's emergency authorisation while it holds; when work started and how the technician got in | Proving and recording the visit | Everyone who may read the report |
| `fault_reports` (Phase 4 of the upgrade, Step A; the column was added on 2026-12-01) | The letter of the resident's bed, when the fault is at their bed | Sending the technician to the right place in the room | Everyone who may read the report |
| `fault_reports` (Phase 4, Step B; the columns were added on 2026-12-01) | The planned time of the technician's visit; when the last message about the report was written and by which side (student or office), not its text | Telling the student and the technician when the visit is; showing that somebody waits for an answer | The visit time: everyone who may read the report. The trace of the last message: the student who sent the report and administrators; since Phase 5 also the warden of its dormitory and the technician it is assigned to |
| `report_messages` (Phase 4, Step B; the table was added on 2026-12-01 and holds no message yet) | The text of each message about a report, who wrote it (account ID and role), the report and its owner, the time | Questions and answers between the student and the dormitory office about one report | The student who sent the report and administrators; since Phase 5 also the warden of its dormitory (Step A) and the technician it is assigned to (Step B). The author's account ID is not sent to a page; a student reads the name of a technician who wrote and no other name. Since 2026-12-07 every reader also gets the role of the writer (student, office, warden or technician), read from the role stored with the message; nothing new is stored (FR-REP-26). The text is never copied into a notification. A message is never changed or removed by the application; how long messages are kept is decided with the retention rules (not built) |
| `report_followers` (Phase 4, Step C; the table was added on 2026-12-01 and holds no join yet) | Which student pressed "Me too" on which report about a shared area, their dormitory, and when | Counting how many students reported the same fault; telling them when its status changes | The server only. Students and staff see the number, never who. A join is never changed or removed by the application; how long it is kept is decided with the retention rules (not built) |
| `fault_reports` (Phase 4, Step D; the columns were added on 2026-12-01 and are empty on every existing report) | How a report ended (confirmed by the student, closed by itself, closed or rejected by an administrator), the reason an administrator typed, and when | Telling the student why their report was closed or rejected; counting the kinds of ending separately in the statistics (D53) | Everyone who may read the report. The reason is never copied into a notification; it is also in the report's history |
| `fault_reports` (Phase 5, Step A; the columns were added on 2026-12-01 and are empty on every existing report) | When the warden of the dormitory checked a report, and which warden (account ID) | Showing the office and the student that somebody on site has looked at the fault | The time: everyone who may read the report. Which warden: the server only; the history of the report names the warden, as it names everyone who changed it |
| `fault_reports` (Phase 5, Step B, second part; the two columns were added on 2026-12-01 and are empty on every existing report) | While a report waits for parts: when the technician pressed "Need parts", and what is missing as the technician wrote it (`partsNeededAt`, `partsNote`). Both are emptied when the parts arrive or the work starts again; the history keeps them | Telling the student and the office why the repair waits | Everyone who may read the report. The text is written by the technician about the repair; it should hold no personal data, and the page says that the student reads it |
| `fault_reports`, seen by the warden (Phase 5, Step A) | The reports of the one dormitory a warden runs: the student's name, the room or shared area, the description, the photo, the status, the messages | Checking new faults on site | The warden of that dormitory. Never the reports of another dormitory, and no account ID, telephone number or e-mail address |
| `fault_reports`, seen by other students (Phase 4, Step C) | The title, the category, the status and the day of a report about a shared area | So that a student sees the fault is already reported and joins it in place of sending a duplicate | The students who live in the same dormitory today. Never the sender, the description, the photo or the room. The form tells the sender this before sending |
| `status_log` | Name and role of who changed a report, and when | Append-only history of a report | Viewers of that report |
| `auth_attempts` | A hash of an e-mail address, a counter, times. Since D119 (published on 12 December 2026) also rows whose ID is made from a keyed hash of a network address or of an e-mail address | Limits failed sign-ins per e-mail address and per network address, and requests for a reset e-mail | Server only. No readable address is stored. A row is overwritten, not removed |
| `neighbour_notices` | Sender's account ID; the text of the notice | Confidential notices | The sender; administrators; published notices also the residents of that dormitory, without the sender |
| `neighbour_moderation_actions` | Administrator's ID and name; reason; includes each look at a sender's identity | Append-only record of moderation | Administrators |
| `notifications` | Account ID; short message text | In-app messages | The addressee only |
| `notifications`, a message from the office (fast mode, section 2; no new column) | The text an administrator wrote to one student with "Message student" (5 to 280 characters). The same text is kept in `staff_notes` for that student | Telling one student something outside a report | The student it was sent to (the notification); administrators (the note on the student's page) |
| `users.onLeaveAt` (fast mode, section 4; the column was added on 2026-12-02 and is empty on every existing profile) | Since when a warden or a technician is on leave. No reason and no end date | So that no new work is given to a person who is away | Administrators. The person is told when the mark is set or taken away. Each change is an entry in `security_events` (type `staff-leave`: who did it, for whom) |
| `office_notices` (fast mode, section 5; the table was added on 2026-12-02 and is empty) | A notice of the dormitory office: title, message, type, which dormitory it is for, start and end; the account ID of the administrator who published it and when; if it was removed: when, the account ID of the administrator who removed it, and the reason. No student is named in any column; the message is free text and should name no person | Telling students about planned work and faults the office already knows, so that they need not report them | Administrators (the list, with the name of who wrote each notice). The students a notice is for, while it is active: type, title, message and end, never who wrote it. Wardens and technicians: nobody. Removed notices: the server only |
| Statistics (fast mode, section 6; nothing stored, no new column) | Numbers counted from `fault_reports` each time they are asked for. About a technician: open jobs, repairs in a period, their average time and the average rating students gave. No student is named. One new kind of entry in `security_events` (type `statistics-exported`: which administrator, when, which period) | Showing the office where faults are, how long repairs take, and where a repair does not hold | Administrators only: the page, and the exported file, which holds the names of technicians and dormitories |
| `cleaning_areas` (fast mode, section 7; the table was added on 2026-12-02 and is empty) | A shared area that is cleaned: dormitory, kind, name, days of the week, planned time; the account ID of its cleaner; the account ID of the administrator who added it and when; if it was removed: when, by which administrator, and why | Planning the cleaning of the shared areas | Administrators (the cleaner as a name). A cleaner: the areas that are theirs, without any account ID |
| `cleaning_rounds` (fast mode, section 7; the table was added on 2026-12-02 and is empty) | A mark of one round: which area, which day, "done" or "could not clean", the reason the cleaner wrote, the fault report it created, the account ID of the cleaner and the time. It says that a member of staff was at a place at a time | Knowing what was cleaned today, and what could not be | Administrators (state, time, reason, the cleaner's name). The cleaner: their own marks. A mark is never changed or removed by the application |
| `fault_reports`, a report by a cleaner (fast mode, section 7; no new column) | A report that "could not clean" created: the cleaner's account ID and name in the columns of the sender, the shared area and the dormitory, the cleaner's reason as the description | Getting the fault repaired that stopped the cleaning | As for every fault report |
| `rent_charges` (fast mode, section 8; the table was added on 2026-12-02) | A rent charge: which student, which month, the amount in whole cents (a default amount of the settings file until real rents are set), the due day; where the student lived and the room type, as text; whether it is marked as paid, by which administrator and when; if a mark was taken back: when, by whom and why; which administrator created it. Since 2026-12-05 also: if the amount was corrected, the amount before, by which administrator, when and why; if the charge was cancelled, by which administrator, when and why | Keeping track of what each student owes and what the office has marked as paid. No money moves through the system | Administrators (all charges, the student as a name). The student: their own charges, with the amount, the due day and the paid mark, nothing else. No bank details are stored |
| `office_requests` (added on 2026-12-05; first used on 2026-12-06) | A request a student wrote to the office: which student, the dormitory and the room they had then (as text), the topic, the subject and the message (free text, up to 2,000 characters), the state; the answer of the office (free text), when and by which administrator | A student asks the office something and gets an answer inside the system | Administrators (all requests, the student as a name). The student: their own requests and the answers, without the name of the administrator who answered. **Free text: it can hold anything a student writes.** How long it is kept is not decided |
| `move_out_requests` (Group C of the order of 2026-12-07; the table was added on 2026-12-08) | A request to move out: which student, which stay, the dormitory, the room as text, the day of moving out, the state (waiting, confirmed, refused), when it was sent; when it was decided and by which administrator; for a refusal the reason (free text, 3 to 200 characters) | The student tells the office the day they leave; the office confirms or refuses. A confirmation ends the stay and suspends the account | Administrators (all requests, the student and the deciding administrator as names). The student: their own request, the state and the reason, without any account ID and without the name of the administrator. How long it is kept is not decided |
| `guest_visits` (Group D of the order of 2026-12-07; the table was added on 2026-12-08) | **The name of a guest**, as the student wrote it: a person who has no account. The day and the times of the visit and whether the guest stays the night. The account ID of the student who registered the guest, the dormitory, the room and the place in words. The account IDs of the roommates who were asked, and of those who agreed. The state; who refused (a roommate or the warden); the warden's reason (free text, 3 to 200 characters); who decided and when. When the warden checked the guest in and out, and which warden | A student registers a guest before the visit; for an overnight stay the roommates agree first; the warden approves or refuses and keeps the door | The student: their own visits, with the reason of a refusal, without any account ID and without learning which roommate answered what. A roommate: the host's name, the guest's name, the day and the times of an overnight visit that waits for their answer. The warden of the dormitory: every visit of that dormitory with the host's name and room. Nobody else, also not the administrator. How long it is kept is not decided |
| `key_events` (Group D; added on 2026-12-08) | For each handing over, taking back and replacement of a key: the bed, the room and the dormitory, the account ID of the student, which copy of the key, the account ID of the warden, and when. Rows are only added | To know where the key of every bed is, and its history | The warden of the dormitory: the board with the name of the student who has each key and the newest events with names. Nobody else. How long it is kept is not decided |
| `key_fees` (Group D; added on 2026-12-08) | That a student owes a fee for a replaced key: the student's account ID, the dormitory, the room and bed in words, the amount in whole cents, the event that caused it, the account ID of the warden who caused it; when it was paid and by which administrator, or when it was cancelled, by which administrator and why (free text, 3 to 200 characters). No bank details and no payment data | The owner's order: for a lost key the student gets a replacement fee in Payments | The student: their own fees, with the reason of a cancellation, without any account ID. Administrators: every fee with the student's name. The warden: none. How long it is kept is not decided |
| `incidents` (Group D; added on 2026-12-08) | **What a warden wrote about what happened** (free text, 10 to 1000 characters) and **the action taken** (3 to 500 characters), the day, the dormitory, the room, **the account IDs of the students concerned**, and the account ID of the warden. A row is never changed and never deleted. Free text about named persons: the most sensitive data of the system | The warden records incidents; the student concerned can read the record and reply | The wardens of the dormitory: every incident of that dormitory with the students' names. A student named in it: the incident and how many others are named, never who. Nobody else, also not the administrator. How long it is kept is not decided, and nothing removes it when a student moves out |
| `incident_replies` (Group D; added on 2026-12-08) | What a student concerned wrote back about an incident (free text, 2 to 500 characters), with the student's account ID and the incident. Rows are only added | So that the student's side stands next to the warden's | The wardens of the dormitory, with the student's name. The student who wrote it. No other student, also not one named in the same incident. How long it is kept is not decided |
| `fault_reports.duplicateOfId` (Group E of the order of 2026-12-07; added on 2026-12-08) | For a report that was merged as a duplicate: the ID of the report that is kept. No text and no person | So that the office sees which report is worked on, and the student of the duplicate is told when it is repaired | Administrators only. Everybody else who may see the report reads that it ended as a duplicate, not into which report |
| `fault_reports.completionPhotoId` (Group E; added on 2026-12-08) | **A photo the technician of the job took of the repaired place.** It can show a student's room, and by accident a person or a document. Written anew from its pixels like every upload. One for a report; a replaced one is removed by the daily job | To show that and how the fault was repaired | The people who may see the report: the student who sent it, administrators, the warden of the dormitory, the technician of the job |
| `users.trades` (Group E; added on 2026-12-08; empty on every existing profile) | The kinds of fault a technician repairs. Empty: every kind | So that "Assign to" offers the right technicians | Administrators |
| `users.suspendedAt`, `suspendedById`, `suspendedReason` for staff (Group E; the columns existed for students) | Since when the account of a technician, a warden or a cleaner is closed, the account ID of the administrator who closed it, and **the reason that administrator typed** (free text about a member of staff, 3 to 200 characters) | So that a person who left cannot sign in, and the office knows why | Administrators, on the Staff page. The reason is also in the log entry of the closing |
| `users.anonymisedAt`, `users.anonymisedById` (Group F of the order of 2026-12-07, item 25; written into the set-up script on 2026-12-09, in the database since 2026-12-10) | Since when the profile of a student who left is anonymised, and who did it: the account ID of an administrator, or the word "retention-job" for the daily job. The profile then holds no name, no e-mail address of a person, no telephone number, no emergency contact, no student ID and no university | To know that a profile is anonymised and must not be shown or used as a person | Administrators |
| `office_notices.draft`, `editedAt`, `editedById`, `notifiedAt` (Group E; added on 2026-12-08) | Whether a notice is a draft; when and by which administrator it was last edited; when it was sent as a notification. No student | Drafts, edits and sending once | Administrators. Students get a notice without any of these |
| `notifications`, a notice of the office sent as a notification (Group E) | For each student with a room in the dormitory of the notice: the title and the first 300 characters of the notice. No name, unless the administrator wrote one into the notice | So that students learn of a notice without opening the report page | The student who got it |
| `dormitories.dutyPhone`, `dutyPhoneSetAt`, `dutyPhoneSetById` (Group E; added on 2026-12-08; empty) | **A duty telephone number for emergencies, shown to everybody without signing in** on `/emergency` and `/poster`; when and by which administrator it was set. Meant to be the number of a desk or a duty phone; nothing stops an administrator from entering a person's own number | So that a person in the building finds whom to call | **The number: everybody.** When and by whom it was set: administrators. The log entry names the dormitory, never the number |
| `room_applications` (applications for a room; the table was added on 2026-12-09; empty) | **Data of people who have no account:** first name and surname, e-mail address, telephone number if given (encrypted), the dormitory and the day they ask for, a free-text message, the language of the form, the state, the answer of the office with when and which administrator. A keyed hash of the sender's network address; not the address. Not the code (the row ID is a one-way hash of it) | To let a future student ask for a place and read the answer without an account, and to limit how many forms one address sends | Administrators. The holder of a code reads the state and the answer only, without any personal data |
| `dorm_events` (events for students; added 2026-12-10, Group G item 28) | The account ID and role of the person who proposed or made an event, its name, text, place in the building, times, places, state, who decided and why | Events for the students of a dormitory | The students of that dormitory see published events without names; the student who proposed it sees their own; the warden of the dormitory and administrators see the name of the person who proposed it |
| `event_places` (added 2026-12-10, Group G item 28) | The account ID of a student with a place at an event, when it was taken and given back | Counting places; the reminder of the day before | The student (whether they have a place); staff see only the number of places taken |
| `dorm_documents` (texts with versions; added 2026-12-10, Group G items 29, 33, 34) | No personal data: the texts the office writes; the account ID of the administrator who published a version | Rules, agreement, confirmation text, welcome text, first-week checklist | Students of the dormitory read the rules, agreement and checklist; anybody reads the welcome text on "New here?"; administrators see the versions with the name of who published them |
| `document_acceptances` (added 2026-12-10, Group G items 29, 34) | The account ID of a student, which version they confirmed or accepted and when; for the agreement the typed name and the facts of the stay | Proof that the newest rules were read and the agreement accepted | The student; administrators see counts and the names of those who have not confirmed |
| `residence_confirmations` (added 2026-12-10, Group G item 34) | The account ID of a student, the purpose they gave, and the issued text with their name, student ID, dormitory and its address, room and first day; the signer's name and position; a reason of a refusal | A paper that the student lives in the dormitory | The student; administrators |
| `checklist_ticks` (added 2026-12-10, Group G item 33) | The account ID of a student and which items of the checklist they ticked | The student's own first-week checklist | Only that student |
| `cleaning_requests` (added 2026-12-10, Group G item 31) | The account ID of a student or a cleaner, the dormitory, the area, the text, the answer and who answered | Complaints about the cleaning and requests for supplies | The author; administrators (with the author's name) |
| `community_roles` (added 2026-12-11; empty) | The account ID of a student, the role they asked for (event organiser, floor representative, council member), the state, the reason of a refusal or an ending, the times, and the account ID of the administrator who decided or ended it | Community roles; an approved event organiser publishes events without a review | The student (their own, without any account ID); administrators (with the student's name) |
| `users` (three columns added 2026-12-11; empty on every existing profile) | `homeAddressEnc`: the home address the student entered, encrypted. `emergencyMoreEnc`: a second and a third emergency contact (name, telephone, relationship; **data about other people**), encrypted. `visitSlots`: the parts of the week the student ticked as "usually in my room" | Reaching somebody in an emergency; planning a repair visit | The student. An administrator: the ticks on the student's page; the address and the contacts only with a typed reason, in the same recorded look as the telephone number. The technician of a job: the ticks only. All three are removed when the student is anonymised |
| `fault_reports` (one column added 2026-12-11; empty on every existing report) | `photosRemovedAt`: when the retention rule removed the photos of a closed report | Telling the people who read the report why it has no photo | Everybody who may read the report |
| `room_applications` (four columns added 2026-12-11) | `listedAt` and `listedById`: since when an application is on the waiting list and which administrator put it there. `withdrawnAt`: when the applicant withdrew it. `studentId`: the account that "Accept and add the student" made from it | The waiting list; withdrawing; knowing which account came from which application | Administrators. The applicant, with the code: the two times, never an account ID |
| `fines` (added 2026-12-10, Group G item 35) | The account ID of a student, the dormitory, the amount, the rule, the reason, an incident, the marks, the text of an appeal and its decision, and the account IDs of the administrators who acted | Fines for breaking a rule and their appeals | The student (without the IDs of administrators); administrators |
| Statistics, the reports behind a number, and the monthly summary (Group E; nothing stored) | A list of reports: title, category, status, day sent, dormitory and room or shared area. No student, no technician, no ID. The title is the student's own words and can hold anything they wrote | So that an administrator sees which reports a number counts | Administrators |
| `rent_charges` (Group C; four columns were added on 2026-12-08) | When the student last pressed "I have paid" for the charge; the office's last answer "money not received": when, by which administrator and why (free text, 3 to 200 characters) | The student tells the office that they paid; the office confirms it or says that no money arrived. No money moves through the system and no bank details are stored | Administrators (that a charge waits, and since when). The student: that their own charge waits, and the reason of the office's answer, never who answered |
| `fault_reports` (Group C; two columns were added on 2026-12-08) | When the student last pressed "Ask again" for the report, and whether the report still waits for the office's answer. The history of the report (`status_log`) gets a line for each press | Reports without an answer after the promised time come first in the queue | Everybody who may read the report is sent the two values. They are shown on the student's own report, in the administrator's queue and in the warden's list |
| `dormitories` (Group C; four columns were added on 2026-12-08) | None about residents. The office times of the dormitory, a note of the office (free text, up to 300 characters, read by students), and the account ID of the administrator who saved them, with the time | Students see when somebody is in the office | Administrators (with the name of who saved them). Students: the times and the note of their own dormitory, or of every dormitory in use while they have no room; never who saved them |
| `free_listings` | Owner's account ID; reserver's account ID; collection place; photos | Giving items away | Residents of the same dormitory (owner's name, no IDs; collection place only to the reserver); administrators |
| `free_reservations` | Reserver's and owner's account IDs, times, outcome | Record of reservations | Server only; totals to administrators |
| `free_reservation_locks` | Reserver's account ID while a reservation runs | Prevents double reservation | Server only |
| `free_listing_reports` | Reporter's account ID; reason | Reporting an unsuitable item | Administrators see the reason, not the reporter |
| `dormitories`, `room_types`, `rooms` | None about residents. Since 2026-12-05 a room type holds its monthly rent and the account ID of the administrator who set it, with the time | Reference data; the rent a new charge gets | Administrators |
| `allocations` | Resident's account ID, room, first and last day; ID of the administrator who created or ended it | Who lives where | Administrators; the resident sees their own, without IDs |
| `allocation_locks` | Administrator's account ID for a few seconds | Prevents double allocation | Server only. Normally empty. |
| `security_events` | Account ID of who did something and of whom it was about; the role; a short detail written by the code (and, for a lookup, the reason the administrator typed); a keyed hash of the network address, never the address | Record of events that matter for security | Administrators, with names instead of IDs and only a short mark of the hash; a person sees the entries about lookups of their own data, without the administrator's name |
| Exported file of the reports queue (Phase 5, Step C; not stored by the system) | For each report the list shows: title, place, category, urgency, the student's choice, status, the technician's name, the times it was sent, is due and was resolved. No name, account ID, telephone number or e-mail address of a student; no description. Purpose: working with the list outside the system | The administrator who exported it, and whoever they give the file to: once saved, the file is outside the system's control. Each export is an entry in `security_events` (which administrator, when, how many reports, which filters; never the search text) |
| `rate_limit_places` | None (the row ID is a hash of a limit's name and an account ID) | Lock rows for limits | Server only. Normally empty. |
| `visit_codes` | Account IDs of the resident and the technician; a keyed hash of the visit code (never the code); when it expires, was used or made void; the number of guesses | Proving who is at the door (module B3) | Server only. The resident sees the state of their own code. Rows are removed by the daily job one day after the code expired. |

**Phase 2 of the upgrade (in the database since 2026-11-29; 12 beds).** A new table `beds`:
the room, the dormitory, a letter, whether the bed is blocked and why, and
whether it is in use. It holds no personal data. Which bed a resident has is
one new field on their allocation (`allocations.bedId`): personal data of
the same kind as the room they live in, seen by administrators only. Rooms
get four new fields (`status`, `ownBathroom`, `ownKitchen`, `note`); the
note is free text for staff and must not hold facts about a person.

**Phase 3 of the upgrade (in the database since 2026-11-30; no row holds a
value in the new columns yet, and `staff_notes` is empty).** The table `users` gets, for residents:

| New data | Why | Who reads it |
|----------|-----|--------------|
| Student ID (`studentNumber`), university, preferred language | To know which student this is | The resident; administrators |
| Telephone number (`phoneEnc`), stored encrypted | To reach the resident about a repair | The resident. An administrator only after typing a reason; each look is an entry in `security_events` that the resident can read. **Since Phase 5, Step B, second part (written 2026-12-01; on the live site now):** also the technician of a report of that resident, on request, only if the resident chose "by phone" for visits and only while the repair is not finished; each look is an entry (`phone-viewed`) the resident can read, and one technician has an hourly limit (`docs/technician-parts.md`) |
| Emergency contact (`emergencyEnc`): a name, a telephone number and who they are, stored encrypted as one value | To reach somebody if something happens to the resident or the room | The same as the telephone number |
| Whether staff may enter when nobody is in, the best time for a visit, how to be told (`entryWhenOut`, `bestVisitTime`, `visitNotify`) | To plan a repair visit | The resident; administrators. Since Phase 5, Step B the best time for a visit is also sent to the technician of a report of that resident, with that report and with no other. The other two values are not sent to a technician |
| For a suspended account: when, by which administrator and why (`suspendedAt`, `suspendedById`, `suspendedReason`) | To block sign-in and to be able to say why | Administrators (the reason; not shown to the resident) |

The emergency contact is personal data of a third person, who is not asked
by the system. The privacy notice must say so.

A new table `staff_notes`: the resident's account ID, the administrator's
account ID, a free text of at most 1000 characters and the time. Why: what
staff need to remember about a resident's reports. Who reads it:
administrators only; the resident does not. Rows are only added; the
application has no operation that changes or removes one.

New kinds of entry in `security_events`: account suspended, account
reactivated, password changed, starting password set, and telephone and
emergency contact viewed (with the reason typed by the administrator). No
password and no contact value is ever written there.

## Files

| Bucket | Content | Who can read it |
|--------|---------|-----------------|
| `dormitory-fault-photos` | Photos attached to fault reports | Through `/api/photos/[id]`, only viewers of the report. The bucket itself grants nothing since 2026-11-28 (D40). |
| `free-item-photos` | Photos of free items | Through `/api/free/photos/[id]`, only those who may see the item |

Since module B4 every uploaded photo is decoded on the server and written
anew from its pixels, so a stored photo carries no hidden data (place,
time, device, name). The sender's file name is not kept. A photo that is
not attached to a report or an item a day after its upload is removed by
the daily job, which records how many it removed. Photos stored before B4
were not re-encoded; on 2026-11-28 both buckets were empty.

## Outside the database

| Place | Content | Note |
|-------|---------|------|
| `migration-backups/` on the developer's computer | The plan of the reference-data migration and the six fault reports it touched, as they were before | Ignored by Git, never committed. Contains the made-up reports of the owner's student account. To be deleted by the owner when no longer needed. |
| `backups/` on the developer's computer (since 2026-12-05; empty until the script is run) | What `npm run backup:export` writes: every row of every table, the sign-in accounts without password hashes, and with `--files` the photos | Ignored by Git, never committed. Personal data of every person in the system. The script was written on 2026-12-05 and has not been run. The telephone numbers and emergency contacts in it stay encrypted; the key is not in the backup. |
| Server logs (Vercel) | For an unexpected failure, the error as the server saw it (for example the Appwrite error type and message) | The application has no line that logs a request body, a password or a session value. An error message from Appwrite could in principle quote a value; this has not been audited case by case and belongs to the event-log work of module A3. |


**In the reader's own browser (Phase 1 of the upgrade).** The chosen
language is remembered in the browser's local storage under the name
`dfrmms_language`, as "en" or "lt". It says nothing about the person, it
is not sent to the server, and clearing the browser's data removes it.

**Demo data (Phase 1 of the upgrade).** `scripts/seed-demo.mjs` can create
a demo dormitory, two demo residents, a demo technician and a demo warden,
all made up (`lib/seed-plan.ts`). It has never been run with its write
flag, so none of this exists in the project. The test warden,
`dfrmms.test.warden@example.com`, was created on 2026-11-29 and runs
Dormitory A; it is one of the 13 test accounts above.

## What is not collected

No identity-document numbers or scans, no payment data, no location of
people, no messages between residents. One thing comes close to the
location of a person since Group D (8 December 2026): the moments at which
the warden checked a guest in and out are stored with the guest's name
(`guest_visits`). Of a guest nothing but the name is stored. Modules that will add sensitive data
(C2 identity numbers, C3 emergency contacts, D1 charges) must add their rows
here before they are built.

## Open points

- Retention periods and the erasure of a departed resident: built on
  2026-12-09 as Group F, item 25 (`docs/retention.md`). The owner chose
  the periods on 2026-12-09 (D118); no dormitory confirmed them, and the
  rules are switched off:
  nothing is deleted automatically yet.
- "Who looked at my data" exists since A3 for one kind of lookup (the sender of a notice); C2 and C3 add theirs. Phase 3 of the upgrade adds the look at a resident's telephone and emergency contact.
- How long staff notes, telephone numbers and emergency contacts are kept after a resident has left: not decided.
- Staff notes are free text. Nothing stops an administrator from writing sensitive facts about a person there; the page should say what belongs in a note.
- The event log is never emptied; its retention period is `TO DECIDE` in F1.
- The tester account with a real address: keep, anonymise or remove.
- The privacy notice at `/privacy` (2026-12-05) is a draft built from this inventory. Who is responsible, the retention periods and how a person makes a request are said there to be not entered or not decided yet, and nobody with legal knowledge has read it. When this inventory changes, the notice must be changed with it (`lib/privacy.ts`).
