# Personal data

The list of personal data this system stores is kept in one place:
**[`docs/data-inventory.md`](data-inventory.md)**. For each kind of data it
says what is stored, why, and who reads it.

The owner's order of 2026-12-01 (`docs/fast-mode.md`) asks to update "the
personal data file" in every section that stores personal data. To keep
one list and not two, that file is `docs/data-inventory.md`; this page
exists so that the name leads there (decision D76 in
`docs/build-plan.md`).

## What each section of the fast-mode order added

| Section | New personal data | Where it is described |
|---|---|---|
| 1. Reports queue (Phase 5, Step C) | None stored. One new log entry for each export of the queue (which administrator, when, how many reports, which filters; never the search text). The exported file holds no student's name, telephone number or e-mail address; it holds the technician's name, as the list does | `docs/data-inventory.md`, rows "security_events" and "Exported file of the reports queue" |
| 2. Students | No new kind of data and no new column. A message the office writes to one student is stored twice: as that student's notification, and as an internal note on the student's page. After a correction of a student's details, the student gets a notification that names the details, not the values | `docs/data-inventory.md`, row "notifications, a message from the office" |
| 4. Staff | One new value about a member of staff: since when they are on leave (`users.onLeaveAt`). No reason is stored. The Staff page shows administrators a staff member's name, role, e-mail address and open tasks, all of which were stored before | `docs/data-inventory.md`, row "users.onLeaveAt"; `docs/staff.md`, section 5 |
| 5. Notices | The account ID of the administrator who published a notice, and of the one who removed it, with the reason for removing. A notice names no student in any column. Students get the notice without its author | `docs/data-inventory.md`, row "office_notices"; `docs/office-notices.md`, section 6 |
| 6. Statistics | Nothing new is stored. The page and its exported file show administrators numbers about each technician (open jobs, repairs, average time, average rating), counted from the reports. No student is named. One new log entry for each export (which administrator, when, which period) | `docs/data-inventory.md`, row "Statistics"; `docs/statistics.md`, section 8 |
| 7. Cleaning | A new kind of account, the cleaner (name and e-mail address, as for every account). Which cleaner an area belongs to. Each mark of a round: which cleaner, which area, which day and at what time, and the reason they wrote for "could not clean". A fault report created that way names the cleaner as its sender. No student is named | `docs/data-inventory.md`, rows "cleaning_areas", "cleaning_rounds" and "a report by a cleaner"; `docs/cleaning.md`, section 7 |
| 8. Payments | What a student owes for each month and whether the office marked it as paid: personal data about money. Stored with the student's account ID, where they lived, the room type, and the account IDs of the administrators who created and marked the charge. No bank details and no payment data are stored. One new log entry for each run of "Create charges" and for each mark. **Added on 2026-12-05:** the reason an administrator typed for a corrected amount or a cancelled charge (free text about one student's rent, kept in the charge), the account ID of that administrator, and a log entry for each such change and for each rent that is set. The graphs on Statistics store nothing | `docs/data-inventory.md`, row "rent_charges"; `docs/payments.md`, section 7 |
| Requests to the office (2026-12-06, not one of the eight sections) | What a student wrote to the office and what the office answered: free text that can hold personal data of any kind. Stored with the student's account ID, the dormitory and room they had then, and the account ID of the administrator who answered. The log gets the topic, never the text. A notification to administrators carries the subject the student wrote. The privacy notice has a new line for it. Retention: not decided | `docs/data-inventory.md`, row "office_requests"; `docs/requests.md`, section 5 |
| Public pages and the export script (2026-12-05, not a section of the order) | The landing part, the user manual and the privacy notice store nothing and read no account. The export script, **when it is run**, writes a copy of every table and of the sign-in accounts (without password hashes) into the folder `backups/` on the developer's computer. It was not run | `docs/data-inventory.md`, "Outside the database"; `docs/public-pages.md` |
| My profile for every role (2026-12-05) | Nothing new is stored. The page shows a technician, a warden, a cleaner or an administrator their **own** name, e-mail address, role and dormitory, as every page already receives them. No account ID is shown | `docs/profile.md` |
