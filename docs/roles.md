# Roles, the one sign-in box, two languages and the settings file

Thesis material for Phase 1 of the upgrade (`docs/dfrmms-upgrade.md`) on the
branch `dfrmms-upgrade`: requirements FR-RO-01 to FR-RO-06, FR-SET-01,
FR-SEED-01, FR-UX-01, FR-UX-02 and FR-UX-04. Everything under a heading
exists in the code. Section 9 says exactly which tests were run and what
was not tested.

Status on 2026-11-29: written; unit tests, lint, type-check and build pass.
The three additions to the database were made and the test warden was
created, with the owner's word. All 375 server tests of the project pass on
this code in one run (section 9), and the pages were checked in a browser.
Waits for the owner's approval. Not merged into `main` and not deployed.

## 1. Purpose

Until now the site had three kinds of user and asked "Who are you signing in
as?" before the password. Phase 1 lays the ground for the rest of the
upgrade:

- a fourth role, the **warden**, who runs one dormitory on site;
- **one sign-in box** for everybody;
- a **language switch**, English and Lithuanian;
- a page of another role is **refused by the server** before it loads;
- **one settings file** for the values the dormitory may want to change;
- a **seed file** with demo data, which writes nothing unless told to.

The owner decided that the cleaner role is not built now (D50), and that
the "administrator clicks a student" bug named in the document was a
mistake of the prototype (D51): the site has no such link.

## 2. The four roles

`lib/roles.ts` holds the roles and every rule about them: `student`,
`technician`, `admin`, `warden`. It is pure, so every rule has a unit test.

**Since 2026-12-02 there is a fifth role, `cleaner`** (fast mode, section
7, D84; `docs/cleaning.md`). Its first page is `/cleaner`, "My rounds".
It opens no page of another role, and every address that existed before
refuses it, because each address names the roles it lets in. The words of
this document about "four roles" describe the system before that day.

A role is a label on the sign-in account. Only the server can set it
(`app/api/users/route.ts`, administrators only). The server reads it from
the account on every request (`lib/server/session.ts`). Nothing a browser
sends is taken as a role.

**The warden's dormitory.** A warden runs exactly one dormitory
(`wardenDormitoryProblem`). The administrator chooses it from the
dormitories that exist and are in use; the server checks the choice against
its own list (`usableDormitory` in `lib/server/wardens.ts`) and stores it on
the warden's profile row (`users.wardenDormitoryId`). A warden without a
dormitory, a made-up dormitory, and a dormitory given to somebody who is not
a warden are all refused. The warden is told the dormitory **by name**; the
ID stays on the server.

**What a warden can do today: nothing but sign in.** A warden sees their
first page (the name of their dormitory), their own notifications, their own
access log and the Help page. **Since Phase 5, Step A (2026-12-01) the
warden also sees and checks the fault reports of that one dormitory:
`docs/warden-reports.md`.** **Since Group D of the order of 2026-12-07
(2026-12-08) the warden also runs the guests, the keys and the incidents
of that dormitory: `docs/guests.md`, `docs/keys.md`,
`docs/incidents.md`.** What follows describes the time before both:

- every server route names the roles it lets in, and none names the warden,
  except the two that give every signed-in person their own notifications
  and their own access log. A unit test reads every route file and fails if
  that changes without the test being changed too;
- the pure rules about reports (`lib/access.ts`) answer "no" to a warden in
  every case;
- the report list has a second gate of its own: a role that is neither
  resident, technician nor administrator gets no list, also if a route
  should one day let it through (`scopeOf` in `lib/server/reports.ts`).

## 3. One sign-in box (FR-UX-01, FR-UX-02)

The first screen is the sign-in box (`app/page.tsx`). It asks for an e-mail
address and a password, and nothing else. The server checks the password
and the lockout as before, reads the role from the account, and answers
with it; the page then opens that role's first page (`homeOf`).

The words speak to the student first: "Something broken? Report it in one
minute." Staff use the same box, and the screen says so. One line gives the
emergency number from the settings file (112).

A role sent with a sign-in is ignored: the validation drops every field it
does not know. **This changes behaviour on purpose.** Before, a student who
chose "Administrator" on the first screen was refused with "This is a
student account, not an administrator account". Now the same person is
simply signed in as a student. Two unit tests and three server tests were
changed for this, and say so in a comment.

The old address `/login` forwards to the first screen.

**Somebody who is already signed in (changed on 2026-12-02, D82).** Every
page of a role sends a visitor it does not expect to the first screen, and
the first screen sends a signed-in visitor on to the first page of their
role. Before, it used the role the page remembered. A tab that remembered
an administrator while the session belonged to a student (another account
had signed in in another tab of the same browser) then went from the first
screen to the administrator's page, was sent by the server to the
student's page, and from there back to the first screen, without end. Each
round wrote "access refused" lines to the security event log. Now the
first screen asks the server again who is signed in (`recheck` in
`lib/AuthContext.tsx`) and goes by that answer (`firstPageFor` in
`lib/roles.ts`). A tab also asks again when it is shown again. When the
server cannot be asked, the page keeps what it knows and nobody is signed
out. Two unit tests in `tests/unit/locale.test.ts`; seen in a browser on
2026-12-02: the tab went to the student's page and rested there.

## 4. Two languages (FR-UX-04)

`lib/locale.ts` (pure) names the two languages; `lib/LanguageContext.tsx`
gives every page the chosen language and its words; the switch
(`components/LanguageSwitch.tsx`) is on the first screen and in the frame of
every signed-in page.

- The choice is kept in the browser only, under the name `dfrmms_language`,
  as "en" or "lt". The server does not receive it.
- The first paint is always English and the stored choice is applied right
  after. That keeps scripts out of the HTML (the content policy), at the
  price of a short flash of English for a reader who chose Lithuanian.
- **The Lithuanian text is an unchecked draft** written by the AI assistant
  (D44). When it is chosen, every page says so in Lithuanian.

**What is in both languages today:** the first screen, the frame of every
page (tabs, role, Help, Sign out), the warden's page, the Help page, the
status words of a report, and the new parts of the Users page. **What is
still English only:** the body of every older page, the "forgot password"
pages, and every message the server sends (refusals, notifications). An
older page moves to the two text files when its phase works on it (D57).

## 5. Pages refused by the server (FR-RO-04)

Until now a page was guarded in the browser (the page sent a wrong visitor
away) and the data was guarded on the server. The page itself, with no
data in it, was served to anybody.

Now every page that is not public has a small server part (`page.tsx`) that
calls `requirePage` (`lib/server/page-guard.ts`) with its own path before
anything is produced. The rule is `mayOpen` in `lib/roles.ts`:

| Visitor | Opens |
|---------|-------|
| not signed in | the first screen, the old sign-in address, the two password pages |
| any signed-in role | also Notifications and Help |
| a role | also everything under its own first page, and nothing under another role's |

A visitor who may not open a page gets a redirect: to the sign-in box, or
to the first page of their own role. A signed-in account that asks for a
page of another role is written to the security event log. The page's
content is in `screen.tsx`, unchanged, and keeps its own check in the
browser.

This follows the Next.js 16 guidance: the check is in the page, close to
what it shows. It is not in a layout (a layout is not run again on every
navigation) and not in the proxy (which should not ask the identity service
on every request).

**This check keeps people out of pages. It is not what protects the data.**
Every route under `/api` checks the caller again.

A unit test walks the `app` folder and fails if a page that is not public
lacks this check, or checks a path that is not its own.

## 6. The tabs (FR-RO-05)

Which tabs a role sees is decided in `lib/roles.ts` (`tabsFor`), and
`components/SectionNav.tsx` only draws them. The tabs of the three older
roles are what they were. The warden has two: "My dormitory" and
"Notifications". A tab is added only when its page exists; a test checks
that every tab leads to a page file and that the role may open it.

### The administrator's row since decision D64 (FR-ADM-01 to FR-ADM-05)

On 2026-11-29 the owner decided that the administrator's part first gets
the look of the prototype, and that the sections are filled phase by phase
afterwards. For the administrator alone this replaces "a tab only when its
page is built".

- **Tabs** (`ADMIN_TABS` in `lib/roles.ts`): Reports queue, Students, Staff,
  Rooms, Cleaning, Notices, Payments, Statistics.
- **Planned sections** (`PLANNED_SECTIONS`): Staff (Phase 6, parked),
  Cleaning (Phase 8, parked), Notices (Phase 7), Payments (Phase 10,
  parked), Statistics (Phase 7). Each has a page whose server part checks
  the role and whose screen (`components/NotBuiltScreen.tsx`) says "Not
  built yet", what will be there (a summary of the owner's upgrade
  document) and the phase. It shows no data and has no button. When a
  phase is built, its line is removed from the list and the page gets its
  content.
- **"More" menu** (`moreFor`): Users, Neighbour notices, Donations ("Free
  stuff" until 2026-12-05), Security events, and since 2026-12-05 the
  administrator's own "My profile" (FR-UX-38, `docs/profile.md`). The
  technician, the warden and the cleaner have "My profile" as a tab. A button with `aria-expanded` shows and hides a list of
  links; Escape, a click elsewhere or leaving it with Tab closes it. The
  list stands outside the strip of tabs, because that strip scrolls
  sideways on a narrow screen and would cut the list off.
- **Bell** (`hasBell`, `components/NotificationBell.tsx`): a link to the
  Notifications page with the unread number, also in its spoken name.
- **Header**: black badge, no initials, "Sign out" in words. On a phone
  Help is in the "More" menu, because five controls do not fit in 360 px.
- **One setting**, `showPlannedSections` in `lib/settings.ts`, hides the
  tabs of sections that are not built. The pages stay guarded either way.

The other three roles go through the same components and see what they
saw before; a unit test fixes their tabs by name, and it was checked in a
browser as a student.

Limitations: the unread number on the bell was not seen with a real
unread notification; the Lithuanian words are a draft. The server tests
of the five new pages (in `tests/api/roles.test.ts`) passed on 2026-11-30.

## 7. The settings file (FR-SET-01)

`lib/settings.ts` holds the values the dormitory may want to change: the
kinds of fault, the shared areas, the target times, the days before a
repaired report closes by itself, the limits against misuse, the times of
the visit code, and the emergency number. The older modules now read these
values from it; a test checks that they are the same objects, so a number
cannot quietly live in two places.

- A value no dormitory has confirmed is marked `NOT CONFIRMED` and named in
  `UNCONFIRMED_SETTINGS` (until 2026-12-06: `SAMPLE` and
  `UNDECIDED_SETTINGS`; D91). Today these are three: the time of the first
  reaction for each urgency, the default rent of each room type and the day
  rent is due. The developer chose them; `docs/limitations.md` lists them.
- For the parked phases (rent, bank details, guest hours, the warden's desk)
  no value is invented.
- The only telephone number in the file is 112.
- Dormitory names are not settings: they are rows the administrator manages.
- Secrets are not settings of this kind: they stay in `.env.local`.

## 8. The seed file (FR-SEED-01)

`scripts/seed-demo.mjs` creates a demo dormitory with two rooms, two demo
residents, a demo technician and a demo warden. The list is in
`lib/seed-plan.ts`. Every name says Demo (until 2026-12-06: SAMPLE), every address ends in
`@example.com`, every ID starts with `seed-`.

- `npm run seed:demo` is a **dry run**: it shows the project and the list,
  and writes nothing.
- It writes only with `--write-to=<project ID>`, and only if that ID is the
  project the settings point at.
- It only creates. It never changes or deletes.
- **It has not been run with that flag.** The owner decided it is not run
  on the live project (D56). The dry run was run once, and a wrong project
  name was refused.

## 9. Tests

Unit tests (`npm test` on 2026-11-29: **471 of 471** over 22 files), new in
this phase:

| File | Tests | What |
|------|-------|------|
| `tests/unit/roles.test.ts` | 28 | the four roles; first pages; who may open which page, including crooked paths; that every page has the server check; the tabs; the warden's dormitory; that a warden can do nothing with reports and that no route lets a warden in |
| `tests/unit/settings.test.ts` | 11 (10 until the rent was added) | the rules read from the settings file; sensible values; only 112; the values that are not confirmed are listed; no secret; nothing invented for parked phases |
| `tests/unit/locale.test.ts` | 13 | the two languages; a bad stored choice falls back to English; only the language is stored; the draft note; the first screen sends no role |
| `tests/unit/seed.test.ts` | 10 | dry run by default; writes only for the named project; creates only; made-up people; no password in the file |
| `tests/unit/page-rules.test.ts` | 8 | contrast of every text colour on every background is at least 4.5 to 1; shared controls are at least 44 px tall; every colour is a grey |

Changed on purpose: two tests in `tests/unit/auth-rules.test.ts` (sign-in
takes no role); one test in `tests/unit/plain-words.test.ts` now reads
`screen.tsx` and also the first screen.

Server tests, run on 2026-11-29 against a local development server and the
Appwrite project, with the owner's word:

- `tests/api/roles.test.ts`: **25 of 25** on the first run.
- `tests/api/auth.test.ts`: **19 of 19**, including the three tests changed
  on purpose.
- The full run of all sixteen files (`npm run test:api`), later the same
  day: **375 of 375 in one run**, 1139 s. The clean-up after it reported
  that nothing was left behind. (A first attempt at the full run had been
  refused by the permission system of the assistant's tool; the owner then
  gave the word again.)

`tests/api/roles.test.ts` covers:
sign-in of each role without a role in the request; fields a caller must
not set; the warden's dormitory by name and without an ID; creating a
warden (working path; no dormitory; a made-up one; a value that is not an
ID; a dormitory for a non-warden; by a student, a technician, a warden,
nobody; from another site); a warden refused on 23 actions of other roles
and on two uploads; the refusal in the event log; pages without a session,
with the wrong role, with the right role, with a false session; the refused
page in the event log.

Checked without signing in, against the local development server on
2026-11-29: `/admin`, `/admin/users`, `/student`, `/technician`, `/warden`,
`/notifications`, `/help` and `/login` each answered with a redirect to the
first screen; `/` answered 200.

Looked at in a browser on 2026-11-29, signed in as an administrator, at
360 px: the frame with the language switch (nothing overflows; the four
controls are 44 px), the tabs in Lithuanian with the draft note, and the
"Add user" form with "Warden" and the list of dormitories. Nothing was
submitted.

Checked in a browser on 2026-11-29 with test accounts, with the owner's
word:

- The first screen, signed out: the headline, the emergency line, one box
  with two labelled fields, no choice of role. At 360 px nothing overflows
  and the controls are 44 px tall. In Lithuanian: every text of the screen,
  and the draft note. A wrong password, typed on purpose with a test
  address, gave "Neteisingas el. pašto adresas arba slaptažodis."
- Signed in as the test warden: landed on `/warden`; "You are the warden
  of Dormitory A."; two tabs; the same in Lithuanian. Asking for `/admin`
  and for `/student` ended on `/warden`. Notifications opened (empty);
  Help showed the warden's five questions.
- Signed in as a test student: asking for `/admin`, `/warden` and `/` ended
  on `/student`.
- Signed in as the test administrator: the Users page says 17 people and
  lists "Test Warden, Warden, Runs Dormitory A". In "Add user", choosing
  "Warden" and sending the form without a dormitory was refused on the page
  with "Choose the dormitory this warden runs."
- The security event log held the four refused pages, each with the page
  and the role, for example "GET /admin (page)" by the warden.

Not tested: creating a warden through the form in the browser (the
permission system of the assistant's tool refused it; the server tests
create one and remove it); the tabs and the table above 912 px wide; the
"try again" page for a session that cannot be checked; a screen reader;
browsers other than a Chromium one; the seed with its write flag.

## 10. Limitations and not implemented

- The warden's work with fault reports was added in Phase 5, Step A
  (`docs/warden-reports.md`). The cleaner role is not built.
- Server messages are English only, also when Lithuanian is chosen. On the
  first screen a Lithuanian reader gets a general sentence for a refused
  sign-in, without the number of minutes to wait.
- Most page bodies are still English only.
- A reader who chose Lithuanian sees English for a moment when a page loads.
- Between 640 and 1024 px the person's name is no longer shown in the frame
  (the language switch needed the room); the initials are.
- Every page of a role is now produced by the server on each visit, with
  one question to the identity service. What this costs in time was not
  measured, and how link prefetching behaves in production was not checked.
- A signed-in person can fill the event log by asking for refused pages
  again and again; there is no limit on that, as for refused actions.
- Creating a user has no rate limit (it is for administrators only).
- An administrator can create another administrator without typing their
  own password again (FR-UX-16 is parked).
- A warden's dormitory cannot be changed after the account is made; that
  comes with editing users in Phase 3.
- The contrast and size tests look at the shared colours and control
  styles, not at every control on every page. The grey text colour was
  darkened from `#737373` to `#6b6b6b` so that it also passes on grey
  backgrounds.
- No new package was added.

**For later phases.** When a phase lets the warden into a route, the
function behind it must be read first. Several server functions treat
"not a student" as "administrator" (`viewerFor` in `lib/server/neighbour.ts`
and `lib/server/sharing.ts`, `summarise` in `lib/server/reports.ts`). Today
the routes keep the warden out, so this is safe; it stops being safe the
moment a route is opened.

## How it works in ten lines

1. There are four roles; the role is a label on the account that only the server sets.
2. Sign-in asks for an address and a password; the server answers with the account's role.
3. The page opens the first page of that role.
4. Before any page of a role is produced, the server checks the visitor's role.
5. A wrong visitor is redirected, and a signed-in one is written to the event log.
6. Every server route names the roles it lets in; none names the warden yet.
7. A warden has one dormitory, chosen by an administrator and stored on the server.
8. The tabs of each role come from one list; a tab exists only for a page that exists.
9. The language is chosen with a switch and remembered in the browser only.
10. Changeable values are in one settings file; demo data is in a seed that writes nothing unless told to.

## Questions a reviewer may ask

**Why can the browser not choose the role any more?** It never could: the
server always took the role from the account. The old first screen only
refused a sign-in when the chosen role and the account disagreed. That
check added a step for every user and told a person with the right password
what kind of account it was. Removing it loses no protection.

**Is the page check a security control?** It is a second line. It stops a
student from loading the administrator's page, and it leaves a trace in the
event log. The data was never in the page: it comes from `/api` routes that
check the caller themselves. If the page check failed, a student would see
an empty frame and refusals.

**Why not check the role in a layout or in the proxy?** The Next.js 16
documentation advises against both. A layout is not run again when a person
moves between pages. The proxy runs on every request, including ones the
browser makes ahead of time, so it should not ask the identity service; and
the session cookie holds nothing the proxy could read the role from.

**Why does the warden exist if the warden can do nothing?** Because every
later rule about the warden depends on two things that had to be right
first: that a warden is tied to one dormitory by the server, and that
nothing treats an unknown role as staff. Both are tested now, before a
warden is given any access.

**How do you know no route lets the warden in?** A test reads every route
file and collects the roles each one names. It fails if the warden appears
anywhere except the two routes for a person's own notifications and own
access log. Phase 5 will have to change that test on purpose. **It did, on
2026-12-01:** the test now names eight routes (the two above, five for
reading the reports of the warden's dormitory and their messages, and the
warden's own check) and still fails for any other.

**Where is the Lithuanian text from, and can it be trusted?** The AI
assistant wrote it. Nobody has checked it. The file and the page both say
so. It must be read by a native speaker before real use.
