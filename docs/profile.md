# My profile, for every role (FR-UX-38)

Written on 2026-12-05. The owner asked: "please make a user profile section
for the logged in user".

State: built and unit-tested. **Not yet seen in a browser** (a signed-in
look writes a line into the security log of the live project, so it waits
for the owner's word). On the branch `dfrmms-upgrade`, not on the live site.

## What existed, and what is new

- The **student** has had "My profile" since Phase 3 (`/student/profile`):
  the room, the roommates, and what the student may change (telephone,
  emergency contact, how a repair visit should go). It is unchanged.
- The **technician, the warden, the cleaner and the administrator** had no
  page about their own account. New: `/profile`.

## What the new page shows

| Card | Content |
|---|---|
| My account | Full name, e-mail address, role. For a warden the dormitory they run; for an administrator "All dormitories". A line says that the office entered these details |
| Password | A button to the page "Change my password", which existed |
| Language | The same two buttons as at the top of every page |
| Help and my data | Buttons to Help, the user manual and the privacy notice |

Nothing can be changed on the page. A name, an e-mail address or a role is
changed by an administrator, as before.

## How a role reaches it

- Technician, warden, cleaner: a tab "My profile" after "Notifications".
- Administrator: in the "More" menu. The row of tabs stays as the owner's
  prototype has it (decision D64).
- Student: the tab that existed. A student who opens `/profile` is sent to
  `/student/profile`.

## Security and personal data

- `/profile` is one of the pages "every signed-in person may open"
  (`SHARED_PAGES` in `lib/roles.ts`). The server checks the visitor before
  the page is produced (`requirePage("/profile")`). Somebody who is not
  signed in is sent to the sign-in box.
- The page calls **no address of its own**. It shows the answer to "who is
  signed in" that every page already gets (`/api/auth/me`, through
  `useAuth`). That answer is read by the server from its own records and
  holds only the caller's own account.
- Nothing is stored, and nothing is sent. No account ID is shown.
- No database addition. No new server code, so no new server test.

## Tests

`tests/unit/profile-page.test.ts`, 6 tests: who may open the page; every
role has "My profile" exactly once among its tabs or in its menu; the page
asks the server for nothing of its own and has no field; a student is sent
to their own page; the four links, 44 px, grey only; every text in both
languages. Six tests in `tests/unit/roles.test.ts` and
`tests/unit/cleaning-pages.test.ts` list the tabs of a role; they were
changed on purpose and say so.

Run on 2026-12-05: `npm test`: **1048 of 1048 in 47 files**.

## Left out

Changing one's own name or e-mail address; a telephone number for staff; a
photo; a list of one's own sign-ins; "sign out everywhere"
(`docs/later.md`, section 10).

## How it works in ten lines

1. `/profile` is in `SHARED_PAGES`: every signed-in role may open it.
2. `app/profile/page.tsx` runs `requirePage("/profile")` on the server.
3. `app/profile/screen.tsx` reads `useAuth()`: the caller's own account.
4. A student is sent on to `/student/profile`.
5. The first card lists name, e-mail address and role.
6. A warden also sees their dormitory; an administrator "All dormitories".
7. The other cards are links: password, Help, manual, privacy notice.
8. The language buttons are the component of the page header.
9. `profilePageOf(role)` says where "My profile" is for a role.
10. `tabsFor` and `moreFor` list the link; tests fix the lists.

## Questions a reviewer may ask

- **Can a person see somebody else's profile here?** No. The page has no
  parameter. It shows what the server says about the session that asked.
- **Why can staff not edit their details?** Accounts are made by the
  office. Letting a person change their own e-mail address would need a
  confirmation by e-mail, and e-mail from the system does not work yet.
- **Why two profile pages?** The student's page holds data only a student
  has (room, emergency contact). One page with five shapes would be harder
  to test than two simple ones.
- **Was it seen in a browser?** Not yet; this is stated above.
