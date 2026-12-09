# User guide: the technician

State on 2026-12-08, for the code on the branch `dfrmms-upgrade`. How the
guides are made and how a checklist is run: [README.md](README.md).

A technician repairs the faults that the dormitory office gives them. The
technician shows at the door that they are the right person, and records
what was done.

## 1. What a technician can do

- See the jobs that are assigned to them: the place, the student's name,
  the urgency, the description and the photo.
- Set, move or remove the planned time of the visit. The student is told.
- Start the work in a room with the student's one-time visit code.
- Start the work in a shared area without a code.
- Enter a room without the student when the student allowed it on the
  report, or when the dormitory office authorised an emergency entry. Every
  such entry is recorded, and the student is told.
- Record "nobody was there" when nobody opens and entry is not allowed.
- Record that a part is missing, and later that it arrived.
- Write what was done and mark the job as done.
- Add one photo of the finished repair to a job that is in progress or
  marked as done, and replace it. The student is told.
- Read and write the messages of an own job while it is not closed.
- See the student's telephone number with "Call student", only when the
  student asked to be told by phone.

## 2. What a technician cannot do

The server refuses each of these, whatever a page shows.

- Open a page of another role. The technician is sent back to "My jobs".
- See a report that is not assigned to them. For the technician such a
  report does not exist.
- Start the work in a room without the student's code, the student's
  permission or the authorisation of the office. The page has no plain
  "start" for a room.
- Guess a visit code: after a few wrong codes the code is cancelled and the
  student must make a new one.
- Assign a job to somebody, close a report or open a closed one again. Only
  the dormitory office does that.
- Add a photo of the finished repair to a job of another technician, or
  to a report that is closed.
- See a telephone number when the student did not ask to be told by phone.
  Each look at a number is recorded, and the student can see it.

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

### See your jobs

1. "My jobs" lists the jobs that are assigned to you.
2. Open a job to see the place, the description and the photo.
3. You can set or move the time of your visit. The student is told.

### Start the work

1. At the door, ask the student for the visit code. Type its 6 digits and press "Start work".
2. Nobody is there and the student allowed entry: press "Enter without the student". The entry is recorded and the student is told.
3. Nobody is there and entry is not allowed: press "Record "nobody was there"". The student is told and can allow entry on the report.

### When a part is missing

1. Press "Need parts", write what is missing and when you come again, then press "Record "Need parts"".
2. When the part is there, press "Parts arrived".

### Finish the job

1. Write under "What was done" what you did. The student reads this note.
2. Press "Mark as done". The student is asked whether the fault is fixed.
3. If the student answers that it is not fixed, the job comes back to you with their reason.
4. Under "Photo of the finished repair" you can add one picture of the repaired place: choose it and press "Add the photo". It is not required. The student is told and sees it.

### Call the student

1. If the student asked to be told by phone, the job shows "Call student". Each look at the number is recorded, and the student can see it.

## 5. Test checklist

Tested by: ____________  Date: ____________  Address: ____________  Browser: ____________

Use the account of Test Technician One. Rows 5 to 12 need a report that the
office gave to you; the README gives the order. The column "Stores" is
explained in the README, section 4.

Nobody has run this checklist by hand yet.

| No. | Do this | You should see | Requirement | Stores | OK? |
|-----|---------|----------------|-------------|--------|-----|
| 1 | Open the first page. Sign in once with a wrong password. Once only: several wrong tries lock the sign-in for a time. | "Invalid email or password." | FR-UX-01 | log | |
| 2 | Sign in with the right password. | "My jobs" opens. The page says "You see only the jobs that are assigned to you." | FR-TEC-01, FR-RO-03 | log | |
| 3 | Type `/admin` at the end of the address and press Enter. Do the same with `/student`. | Each time you are back on "My jobs". No page of another role is shown. | FR-RO-04 | log | |
| 4 | Look at the numbers at the top of "My jobs". | Five numbers: "All my jobs", "Waiting for the visit", "In progress", "Done, waiting for the student" and "Overdue". | FR-TEC-02 | nothing | |
| 5 | After the office gave you the report "Checklist A": open the job. | The place, the student's name, the urgency, the description, and the photo if there is one. The reports "Checklist B" and "Checklist C", which were not given to you, are not in your list. | FR-TEC-01, FR-TEC-03 | nothing | |
| 6 | Set a day and a time for your visit and answer the question. | A question first, with "The student is told, and the change is kept in the history." Then the job shows the planned time. | FR-TEC-05 | test | |
| 7 | Under "Start the work", type six digits that are not the code and press "Start work". Once only: a few wrong codes cancel the code. | The work does not start. The job still waits for the visit. | FR-V, FR-TEC-04 | test | |
| 8 | Ask the student for the visit code, type it and press "Start work". | The work has started: the job counts under "In progress", and you can now mark it as done. | FR-V, FR-TEC-04 | test | |
| 9 | This row may be left out. Press "Need parts", write what is missing and when you come again, press "Record "Need parts"" and answer the question. Then press "Parts arrived" and answer again. | First the question "Record that this job waits for parts? Next visit: …". Then "This job waits for parts since …". After "Parts arrived" the work must be started again with a new visit code: do row 8 again. | FR-TEC-08, FR-TEC-09 | test | |
| 10 | Write under "What was done" what you did. Press "Mark as done" and answer the question. | The question "Mark this job as done?" with "The student is asked whether the fault is fixed." Then: "The student has been asked whether the fault is fixed." | FR-14 | test | |
| 11 | This row may be left out. Under "Photo of the finished repair" choose a picture, press "Add the photo" and answer the question. | The question "Add this photo of the finished repair?" with "The student is told. A photo you added before is no longer shown." Then the picture is shown on the job. | FR-TEC-13 | test | |
| 12 | Under "Messages" of the job, write a message and send it. | The message is in the list. Under the field stands "Who can read these messages:" with the four readers. | FR-TEC-06, FR-REP-25 | test | |
| 13 | Look for "Call student" on the job. | It is there only when the student asked to be told by phone. Without it, the page shows no telephone number of the student. | FR-TEC-11 | nothing | |
| 14 | Open "Notifications". | Lines about your jobs, for example that a job was assigned to you. | FR-26 | nothing | |
| 15 | Open "My profile". | Your name, your role and where to change your password. | FR-UX-38 | nothing | |
| 16 | Press "Sign out". Then type `/technician` at the end of the address. | The first page with the sign-in box, both times. | FR-RO-04, SEC-04 | nothing | |

## 6. Known limits

- The Lithuanian text is a draft. No native speaker has checked it yet.
- One photo of the finished repair for one job. A second photo replaces
  the first, and the photo is not required. This was built on 8 December
  2026 and is on the public address since the evening of 9 December 2026.
- The system does not suggest who should get a job; the office chooses.
- A job is told under "Notifications" only. The system sends no e-mail and
  no text message.
- "On leave" only stops new jobs; it does not stop the sign-in. The
  office can close the account of a technician on "Staff", after the
  unfinished jobs were given to somebody else.
- The office sets the kinds of fault a technician repairs. A technician
  cannot change them.
- "My jobs" was made for a phone, but the checklist was written for a wide
  screen.
