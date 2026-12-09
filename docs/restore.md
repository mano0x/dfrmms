# Restore from a backup

Item 24 of the order of 2026-12-07 ("Restore from a backup, tried once on
the test database"). Requirement NFR-08.

**State: written and unit-tested; NOT run against any project yet.** The
try on the test project is described below and is still to be done. Until
it is done, the export of `npm run backup:export` is an export, not a
proven backup.

## The two commands

Both commands read `.env.test.local`, the settings of the separate test
project (`docs` of item 23; `npm run tp:env` writes that file). Neither can
be started with the settings of the live site by an `npm run` command.

| Command | What it does |
|---|---|
| `npm run tp:restore -- <folder> --write-to <project ID>` | Writes a backup folder into an EMPTY project and then compares what arrived with the backup. With `--files` also the photos |
| `npm run tp:empty -- --empty <project ID>` | Removes every row, every photo and every sign-in account of the TEST project, so that a restore can be tried there. Tables, columns and buckets stay |

`<folder>` is a folder that `scripts/backup-export.mjs` made
(`backups/<time>/`): one JSON file per table, `accounts.json`,
`manifest.json`, and with `--files` the photos.

Both commands print numbers and names of tables only. They never print a
row, an e-mail address or a key.

## `tp:restore`: when it refuses

Each of these is checked **before anything is written**. The answer starts
with "NOTHING WAS WRITTEN."

| The reason | What to do |
|---|---|
| The folder is not there, or it holds no `manifest.json` | Give the right folder |
| A file of the backup is missing, or its SHA-256 hash is not the one in the manifest (the backup is damaged) | Use another backup. The answer names the file |
| `--files` was given, but the backup was made without photos | Leave `--files` out, or make a backup with `-- --files` |
| `--write-to` is missing | Name the project: `--write-to <project ID>` |
| `--write-to` names another project than the settings do | The two must be the same project |
| The project is the one of the live site (`.env.local`) | A backup is never written into the live project |
| A table (or, with `--files`, a bucket) of the backup does not exist in the project | Run `npm run tp:setup` first |
| The project is **NOT EMPTY**: a row in any table, a sign-in account, or with `--files` a photo in a bucket | Empty the test project (`npm run tp:empty`), or use a new project |
| With `--files`: a file of the backup is not a JPEG, PNG or WebP picture | The buckets would refuse it. The answer names the file |

## `tp:restore`: what it writes

- **Rows.** Every row of every table, with the same row ID and the same
  values. The fields that the service adds by itself (`$createdAt`,
  `$updatedAt`, `$sequence`, `$permissions`, `$databaseId`, `$tableId`) are
  not written: a restored row is new for the service. The application's own
  dates are ordinary columns and come back as they were.
- **Sign-in accounts.** The same ID, e-mail address and name, the labels
  (which hold the role) and the blocked state. **No password**: a backup
  holds none.
- **Photos**, with `--files`. The same file ID. The name of a restored
  photo is `<file ID>.<jpg|png|webp>`; the kind is read from the first
  bytes of the file.

The script only creates. It has no call that removes anything, and none
that changes a row or a file. The two calls that set labels and the blocked
state act on accounts that the same run has just created.

A write is tried up to three times when the connection fails. If the
service refuses a write, the restore stops and says at which table. The
project is then partly filled: empty it before another try.

## `tp:restore`: the check at the end

After the writing the script reads everything back and compares it with the
backup:

- per table: the number of rows, and a hash over the rows in a normal form
  (sorted by ID; the service's own fields left out; an empty field and a
  field that is not there count as the same);
- the sign-in accounts: ID, e-mail address, name, labels, blocked state;
- with `--files`: the SHA-256 hash of every photo.

It prints a table of numbers and then one of two results:

- `RESTORE CHECK: every table and account is equal to the backup.` The exit
  code is 0.
- `RESTORE CHECK FAILED`, with the tables that differ and how many rows are
  missing, changed or too many. The exit code is 1.

## `tp:empty`: the three guards

This is the one script of the project that removes everything. All three
guards are checked before the first removal. The answer of a refusal starts
with "NOTHING WAS REMOVED."

1. The command must name the project (`--empty <project ID>`), and it must
   be the project of the settings.
2. The project is never the one of the live site (`.env.local`).
3. **Every** sign-in account of the project has a test address (it ends in
   `@example.com`, which nobody can own). A project with one account of a
   real person is never emptied. This guard looks at the project itself and
   does not depend on any settings file.

A run that stopped half-way can be started again.

## The try on the test project

Not done yet. The steps, in this order:

1. The test project exists, has its tables (`npm run tp:setup`) and its test
   accounts (`npm run tp:test-users`), and the server tests ran there once.
   It holds **made-up data only**.
2. `npm run tp:backup` (add `-- --files` for the photos). It writes a folder
   `backups/<time>/`.
3. `npm run tp:empty -- --empty <project ID>`.
4. `npm run tp:restore -- backups/<time> --write-to <project ID>` (with
   `--files` if step 2 had it).
5. Read the last line: `RESTORE CHECK: every table and account is equal to
   the backup.`
6. Give the test accounts a password again: `npm run tp:test-users`. It
   makes the 14 test accounts and their profiles anew with the password of
   `.env.test.local`. (It changes those rows, so it comes after the check.)
7. Run a few files of the server tests against the test project
   (`npm run tp:dev` in one terminal, `npm run tp:test-api -- <file>` in
   another): sign-in and one file that reads reports.
8. Write the numbers of steps 2 to 7 into this document and into
   `docs/limitations.md`.

**Decision:** the try uses the made-up data of the test project. No data of
a real person leaves the live project for it. What this does not show: that
a backup of the live project itself comes back. The shape of the data is
the same (the same tables and columns), but the live rows were never
written anywhere by this script.

## What a restore cannot bring back

- **Passwords.** Every person needs a new starting password.
- **Running sessions.** Everybody signs in again.
- **Encrypted fields** (telephone, emergency contact) come back as the same
  unreadable text. They can be read only with the same
  `DATA_ENCRYPTION_KEY` that encrypted them. The key is not in a backup.
- **The other secrets.** With another `SECURITY_HASH_KEY` the hashes of
  network addresses in older log lines cannot be compared with new ones;
  with another `VISIT_CODE_SECRET` the visit codes of that moment are
  useless.
- **The names of photos.** A backup keeps a photo under its ID only. The
  application writes the uploader into the name of a photo and uses it for
  two things: the limit on uploads per person, and whether an uploaded photo
  that is not yet attached may be attached. A restored photo that is already
  attached to a report is found by its ID and is shown as before. A restored
  photo that was not attached yet cannot be attached any more.
- **The service's own stamps** of rows and photos are those of the restore.
- **Of a sign-in account:** whether the e-mail address was verified, the
  telephone number of the account and its preferences are not written. The
  application uses none of them.

## What was left out

- No restore into the live project, and no `npm run` command that reads
  `.env.local` for a restore. After a real loss the data would be written
  into a new, empty project, and the site would then be pointed at it.
- No partial restore (one table, one person) and no merge into a project
  that holds data.
- No continuing of a restore that stopped: empty the project and start
  again.
- The export does not save the names of photos (see above). Saving them in
  the manifest would remove that limit.

## Tests

`tests/unit/restore.test.ts`: the rules, a whole restore and a whole
emptying against a stand-in for a project that lives in the test file, and
checks of the source of both scripts. No project is contacted by these
tests.
