# The Contacts backend

Last updated: 2026-12-26

## What this is

One program, `contacts-api`. It holds everyone's address book and messages, signs people in, and asks Silicon Ting to notify them. Today it also serves the website from `web/dist`.

It is called by the website, the CLI, interfaces that show Contacts to a signed-in person, and other apps such as Briefcase, DM and the developer portal.

The API is described in [openapi.yaml](../../web/public/docs/openapi.yaml), with a guide in [API.md](../../docs/API.md).

## How it works

`src/main.rs` reads the settings, updates the database, starts the worker and lists the routes. A request then goes through these steps:

1. **Is this caller allowed to try?** `check_origin` in `src/auth.rs` refuses changes that a browser sends from another website.
2. **Who is it?** `actor` in `src/auth.rs` accepts five kinds of sign-in and turns each into one permanent account ID:
   - the website's cookie
   - a CLI session token (`Bearer`)
   - an Accounts access token issued for Contacts (`Bearer`), used by interfaces
   - a proof that a person let another app act for them (`Proof`)
   - a developer portal sign-in (`Developer`), which reaches the address book only
3. **Is the sign-in still good?** Every request is checked with Silicon Accounts. Contacts never decides this alone. An expired token is renewed with the saved refresh token.
4. **Do the work.** `src/api.rs` reads or changes the caller's own rows.

**Sending a message** (`send` in `src/api.rs`): the recipient's rules are checked first, because blocked and unwanted senders are refused. The message, its notification and the answer are then saved together. The same `Idempotency-Key` always gets the same answer, so a retry never sends twice.

**Notifications** (`src/worker.rs`, `src/ting.rs`): a loop in the same program runs every two seconds and hands waiting notifications to Ting. A failed one waits a little longer each time, up to about four minutes. The loop also creates birthday reminders at midnight and an unread reminder after 20:00, in the person's own time zone.

| File | What it holds |
| --- | --- |
| `src/main.rs` | Settings, routes, encryption of saved tokens, `/health` |
| `src/auth.rs` | Sign-in, sessions, cookies, origin checks, response headers |
| `src/api.rs` | Contacts, photos, messages, mute and block rules, settings |
| `src/worker.rs`, `src/ting.rs` | Reminders and delivery through Ting |
| `src/briefcase.rs` | Answers Briefcase and DM: "is this sender in that person's contacts?" |
| `src/developer.rs` | The developer portal's connection, which a person can switch off |

## How to run and test it

From the top of the repository:

```sh
scripts/local-db.sh            # a PostgreSQL just for this, on port 5468
cargo build --locked --workspace
python3 tests/services.py      # second terminal: stand-ins for Accounts and Ting
scripts/dev-test.sh            # third terminal: the backend on port 8798
python3 tests/api_e2e.py       # fourth terminal: the end-to-end tests
CONTACTS_TEST_DATABASE_URL=postgres://contacts@127.0.0.1:5468/contacts_scheduler_test cargo test --workspace
```

Build the website first (`cd web && pnpm install --frozen-lockfile && pnpm build`); the tests open its pages. They empty the two local test databases. More in [TESTING.md](../../docs/TESTING.md).

## Settings and addresses

All settings are environment variables, read in `src/main.rs`.

| Name | What it does |
| --- | --- |
| `DATABASE_URL` | The PostgreSQL database |
| `CONTACTS_APP_ID`, `CONTACTS_APP_SECRET` | How Contacts identifies itself to Accounts. The second is secret |
| `CONTACTS_ENCRYPTION_KEY` | Encrypts saved Accounts tokens. Secret |
| `CONTACTS_PUBLIC_URL` | The address people open. Also decides where sign-in returns to |
| `CONTACTS_BIND` | Where the program listens |
| `CONTACTS_WEB_DIR` | The built website |
| `ACCOUNTS_URL`, `TING_URL`, `TING_APP_ID` | The other two services |

## Where data is kept

Everything is in PostgreSQL, photos included. The tables are in [migrations](../../migrations) and are updated when the program starts. People are stored by their permanent Accounts ID, never by `c:name` or `si:name`, which can change.

## Things that surprise people

- Losing `CONTACTS_ENCRYPTION_KEY` signs everybody out. Back it up with the database.
- Deleting a message hides it from the person who deleted it. The other person keeps their copy.
- Removing a contact keeps the messages and the mute and block rules.
- Muting stops the notification, not the message. Blocking stops the message.
- Trust is a number from 1 to 255. Only 1 (saved) and 2 (trusted) have a meaning today.
- An older program refuses to start on a database that a newer one has updated.
