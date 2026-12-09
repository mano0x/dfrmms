# Buttons and links (FR-UX-39)

Group A, item 2, of the owner's order of 2026-12-07
(`docs/build-order-2026-12-07.md`): "on every page, anything that does an
action looks like a button, at least 44 px tall. Only links to another page
look like links."

## 1. The rule

- **A button** does something on the page: it saves, sends, opens a box,
  opens a list, filters, closes. It has a border or a filled background, it
  is at least 44 px tall, and its words are never underlined.
- **A link** leads to another page or to another place on the page. It has
  an address. A link in words is underlined and at least 44 px tall. A
  link may also look like a button (for example "+ Add room"): the order
  forbids the opposite only.
- Nothing else reacts to a click. The one exception is the grey area
  behind an open box, which closes the box.

## 2. The four shared button styles

They are in `components/ui.tsx`, in `btn`.

| Style | Used for | Look |
|---|---|---|
| `btn.primary` | The main action of a page or of a question | Filled black |
| `btn.secondary` | Any other action | White, dark grey border, black words, light shadow |
| `btn.ghost` | A quiet action: "Cancel", the cross that closes a box, "Remove" | White, thin dark grey border, black words, no shadow |
| `btn.open` | A title in a list or table that opens its details on the same page | White, darker border, left-aligned, may wrap |

Before 2026-12-07 the quiet style had no border, and some actions were
underlined words.

**Changed on 2026-12-09.** The owner looked at the button "Check for new
messages" and asked for such buttons to be darker, "so the user can see
that". Until then `btn.secondary` and `btn.ghost` had the light grey
border of a dividing line (`#e5e5e5`) and dark grey words. Now both have
the dark grey border of small print (`#6b6b6b`), black words and a white
fill, and the border turns black under the pointer. The dark grey on
white has a contrast of about 5 to 1 (worked out from the two values, not
measured with a tool); the light grey had about 1.3 to 1. Nothing else of
a button changed: the size, the shape and the black main button are as
they were. The 108 places that use `btn.secondary` and the 79 that use
`btn.ghost` were counted in the code; none of them sets a colour of its
own. A unit test checks the two styles (`tests/unit/buttons.test.ts`).

## 3. What was changed on 2026-12-07

| Place | Before | Now |
|---|---|---|
| Every quiet button on every page (60 places), also "Help" and "Sign out" in the header | Words without a border | A thin border |
| Reports queue: the title of a row; Staff: the name in a row; Rooms: the room number in a row and on a card | Underlined words | `btn.open` |
| Rooms: "Back to rooms" and the three older sections under the board | Underlined words | Buttons |
| Cleaning: "Edit" and "Remove" of an area; Notices: "Remove"; Payments: "Cancel", "Restore", "Mark as not paid" | Quiet button with underlined words | Buttons without underline |
| Reports queue: "See the earlier reports" in the panel | Underlined words | Button |
| Donations: "Remove" beside a photo | Small underlined words, lower than 44 px | Button of 44 px |
| Donations: the button of the file field | Lower than 44 px | At least 44 px |
| The row of tabs: "More" | Looked like the links beside it | A bordered button |
| Messages: "Check for new messages" | Words without a border | Button |
| Forgot password and reset password: the link back | Lower than 44 px, underlined only under the pointer | 44 px, always underlined |
| First screen: "Forgot your password?" | Underlined only under the pointer | Always underlined |
| The five lists whose rows are cards (queue, staff, student, technician, warden) | Tall by their content | They also state the least height of 44 px |

No text was changed and nothing was added to the database.

## 4. How it is tested

**Unit test** `tests/unit/buttons.test.ts` (8 tests). It reads every
`.tsx` file in `app/` and `components/` with the TypeScript parser and
finds every button, every link and everything else that reacts to a click.
For each of the 229 buttons it checks: a shared style or its own height of
44 px; a border or a fill; no underline. For each link: it has an address;
a link in words is 44 px tall. A new page that breaks the rule makes the
test fail.

**In a browser**, on the author's computer, on 2026-12-07: 31 page
openings with test accounts. 19 pages of the administrator at 1280 px
wide; at 375 px wide six pages of the student, one of the technician, two
of the warden, one of the cleaner and two of the administrator. A small
script measured every control that was on the screen. Result on every
page: no control lower than 44 px, no underlined button, no button without
a border or a fill. The script returned heights and class names only, no
text of a page.

## 5. Limits

- The browser measurement covers what is on the screen when a page opens.
  A box, a panel or a question that opens after a click was not measured.
  For these the unit test stands, which reads the source and does not draw
  anything. The student's report, with the visit box and the messages, was
  opened and looked at with made-up reports.
- The unit test reads class names. It cannot see a height that a style
  elsewhere would override. It reads all class names of a button together,
  also those that are used in one state only.
- The change is on the public address since the evening of 2026-12-09; it was not tried there.
- Chrome's engine only. Firefox, Safari and a real phone were not used.
- A tab inside a page and the two language buttons have no border of
  their own while they are not chosen; the group around them has one.
- The administrator's header differs from the owner's prototype in one
  point: "Help" and "Sign out" have a border now (decision D93).
