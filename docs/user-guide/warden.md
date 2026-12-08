# User guide: the warden

State on 2026-12-08, for the code on the branch `dfrmms-upgrade`. How the
guides are made and how a checklist is run: [README.md](README.md).

A warden runs one dormitory on site. The warden looks at new fault reports
of that dormitory and says whether each one is a real fault.

## 1. What a warden can do

- See the fault reports of the one dormitory they run.
- Say once about a new report "Checked: a real fault". The student is told,
  and the dormitory office then chooses a technician.
- Reject a new report as not a fault, with a reason of 5 to 300 characters.
  The report is closed and the student reads the reason.
- Read and write the messages of the reports of their dormitory.
- See first the reports a student asked about again, and get a notice
  when a student of their dormitory asks again.
- See which dormitory they run, their notifications and their own profile.

## 2. What a warden cannot do

The server refuses each of these, whatever a page shows.

- Open a page of another role. The warden is sent back to "My dormitory".
- See a report of another dormitory. For the warden such a report does not
  exist.
- Assign a technician, or change the status, the urgency, the technician's
  note or the time of the visit. The dormitory office does that.
- Send a fault report.
- Check a report a second time, or check a report that is no longer new.
- See a telephone number or an e-mail address of the student. What is sent
  to a warden holds neither, and no account number of the student or the
  technician.
- Choose the dormitory. The office sets it when it creates the account.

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

## 4. Your tasks, step by step

### Check a new report

1. Open "Fault reports".
2. Open a new report and look at the fault if you can.
3. Press "Checked: a real fault", or press "Not a fault" and write a reason. The student reads the reason.
4. The dormitory office chooses the technician. A warden assigns nobody.
5. A report marked "Asked again" stands first in the list: the student asked again because the promised time has passed. It leaves the front when the office or you answer, for example with a message.

### Your dormitory

1. "My dormitory" shows which dormitory you run.

## 5. Test checklist

Tested by: ____________  Date: ____________  Address: ____________  Browser: ____________

Use the account of Test Warden, who runs Dormitory A. Rows 5 to 10 need the
three reports of Test Student One; the README gives the order. The column
"Stores" is explained in the README, section 4.

Nobody has run this checklist by hand yet.

| No. | Do this | You should see | Requirement | Stores | OK? |
|-----|---------|----------------|-------------|--------|-----|
| 1 | Open the first page. Sign in once with a wrong password. Once only: several wrong tries lock the sign-in for a time. | "Invalid email or password." | FR-UX-01 | log | |
| 2 | Sign in with the right password. | "My dormitory" opens, with "You are the warden of Dormitory A." | FR-RO-02, FR-RO-03 | log | |
| 3 | Type `/admin` at the end of the address and press Enter. Do the same with `/student`. | Each time you are back on "My dormitory". No page of another role is shown. | FR-RO-04 | log | |
| 4 | Open "Fault reports". | "The fault reports of Dormitory A. You see no report of another dormitory." If Test Student Two, who lives in Dormitory B, has sent a report, it is not in your list. | FR-WAR-01 | nothing | |
| 5 | Open the new report "Checklist A". | The box "Your check" with "Checked: a real fault" and "Not a fault". Nothing on the page assigns a technician or changes the status, the urgency or the time of the visit. | FR-WAR-04 | nothing | |
| 6 | Press "Checked: a real fault" and then "Yes, save it". | First the question "Mark this report as a real fault?" with "The student is told. The dormitory office then chooses a technician." Then: "You or another warden checked this report on …. It waits for a technician." | FR-WAR-02 | test | |
| 7 | Open the new report "Checklist B". Press "Not a fault", write a reason of two letters and try to reject the report. | The report is not rejected. The reason needs at least 5 characters. | FR-WAR-03 | nothing | |
| 8 | Write a reason of one sentence, press "Reject the report" and answer the question. | The question "Reject this report as not a fault?" with "The report is closed. The student is told and reads your reason." Then the report is "Rejected". | FR-WAR-03, FR-REP-24 | test | |
| 9 | Open report "Checklist A" again. | No button to check it again: "You or another warden checked this report on …. It waits for a technician." | FR-WAR-02 | nothing | |
| 10 | Under "Messages" of report A, write a message and send it. | The message is in the list. Under the field stands "Who can read these messages:" with the four readers. The student sees your message with the word "Warden". | FR-WAR-05, FR-REP-26 | test | |
| 11 | Look at what the report shows about the student. | A name and the place of the fault. No telephone number and no e-mail address. | FR-WAR-07 | nothing | |
| 12 | Open "Notifications" and then "My profile". | Your own notifications. On "My profile": your name, your role and where to change your password. | FR-UX-38 | nothing | |
| 13 | Open "Fault reports" and look at the top of the list. | A report that a student asked about again stands first, with the mark "Asked again". Without such a report the list is in its usual order and no report has the mark. | FR-REP-28 | nothing | |
| 14 | Press "Sign out". Then type `/warden` at the end of the address. | The first page with the sign-in box, both times. | FR-RO-04, SEC-04 | nothing | |

## 6. Known limits

- The Lithuanian text is a draft. No native speaker has checked it yet.
- The dormitory of a warden cannot be changed after the account is made.
- The warden's check is not needed: the office can give a new report to a
  technician before the warden has looked at it.
- The warden's other work is not built: guests, keys and incidents (Group D
  of the order of 2026-12-07).
- The warden's account cannot be switched off inside the system. "On
  leave" is shown to the office and changes nothing else.
