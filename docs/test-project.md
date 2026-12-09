# A separate database for tests (NFR-11)

Written on 2026-12-09. Group F of the owner's order of 2026-12-07, item 23
("A separate database for tests. Tell me my part first."). Decision D113.

**State: the commands and the guard are written and unit-tested (15 unit
tests). The test project itself does not exist yet: the owner creates it.
Until then nothing of this was tried against a real second project.**

## 1. Why

Until now the server tests ran against the live database, with test
accounts and with a clean-up after every file. That worked, but one
mistake in a test could touch real data, and tests that need a dangerous
state (a second step at sign-in, emptying a project, a restore) could not
be run at all.

## 2. The owner's part (once)

1. In the Appwrite console, create a second project. Name it
   `DFRMMS test`. Choose the region Frankfurt.
2. In the new project, create an API key. Tick the whole groups Auth,
   Database and Storage. Copy the key.
3. Copy the project ID of the new project.
4. In a terminal in the folder of the repository, run `npm run tp:env`.
   It asks for the project ID and for the key. The key is not shown
   while it is typed.
5. Never paste the key or the ID into a chat.

Appwrite's free plan allows two projects in one organization, and pauses
a free project after seven days without activity in the console
(sources: <https://appwrite.io/docs/advanced/billing/free>,
<https://appwrite.io/changelog/entry/2026-02-20-1>, read on 2026-12-09).
A paused project keeps its data and is switched on again in the console.
**This holds for the live project too**, if it is on the free plan (not
checked): `docs/limitations.md`.

## 3. What `npm run tp:env` does

- It checks that the key can read tables, accounts and file buckets.
- It **refuses the project ID of the live site** (the one in
  `.env.local`).
- It **refuses a project that holds an account whose address does not end
  in `@example.com`**: such a project is somebody's real project.
- It writes the file `.env.test.local` with the ID, the key and new
  random secrets of its own (hash key, encryption key, job secret, visit
  code secret, password of the test accounts). It prints no secret.
- `.env.test.local` is ignored by git, like every `.env` file.

## 4. The commands

Every command whose name starts with `tp:` reads `.env.test.local`, never
`.env.local`.

| Command | What it does |
|---|---|
| `npm run tp:env` | Writes the settings file of the test project (section 3) |
| `npm run tp:check` | Read-only: which tables, columns and buckets are missing there |
| `npm run tp:setup` | Creates the tables, columns and buckets there |
| `npm run tp:test-users` | Creates the test accounts there |
| `npm run tp:dev` | Starts a second local server on port 3100 that works on the test project |
| `npm run tp:test-api` | Runs the server tests against that server |
| `npm run tp:test-cleanup` | Removes what tests left behind there |
| `npm run tp:backup`, `tp:empty`, `tp:restore` | The restore try: `docs/restore.md` |
| `npm run tp:details` | The list of details not entered yet: `docs/real-details.md` |

`npm run tp:dev` refuses to start when `.env.test.local` is missing,
incomplete, or names the live project. It builds into its own folder
`.next-test`, because this version of Next.js does not allow two
development servers in one build folder.

## 5. The guard: tests cannot run against the wrong database

A test talks to a server over HTTP, and to the database with its own key.
If the two were different projects, a test could check or clean up the
wrong one. So:

- The server has a public address `GET /api/health/project`. It answers
  with a **mark of its project**: the first 12 characters of a SHA-256
  hash of the project ID. The mark shows whether two IDs are equal; it
  does not show the ID. It reads no data and needs no sign-in.
- The test runner (`scripts/run-api-tests.mjs`) and the helper every
  server test loads (`tests/api/helpers.ts`) calculate the mark of their
  own settings and compare. When the marks differ, or the server does not
  answer, **nothing is run**: no test and no clean-up.

The answer of `GET /api/health` did not change.

## 6. Not done

- The second server (`npm run tp:dev`) was **not started**: it needs
  `.env.test.local`. What was tried on 2026-12-09: a build of the site
  into the folder `.next-test` while the usual local server kept running
  in `.next`; it finished without an error. The framework then adds the
  folder to `tsconfig.json` by itself, so the two lines are written there
  already.
- The server tests still run against the live project by default
  (`npm run test:api`) until the test project exists. After that the
  plain command should be retired; that is a decision of the owner.
- The checks of GitHub do not run server tests, before or after this.

## 7. Files and tests

`lib/project-tag.ts`, `app/api/health/project/route.ts`,
`scripts/test-project.mjs`, `scripts/test-project-env.mjs`,
`scripts/test-server.mjs`, `scripts/run-api-tests.mjs`,
`tests/api/helpers.ts`, `next.config.ts`.

Unit tests: `tests/unit/test-project.test.ts` (15 tests, titles start
with `NFR-11:`).
