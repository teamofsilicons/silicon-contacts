# The Contacts backend

Last updated: 2026-12-29

## What this is

One program, `contacts-api`. It holds everyone's address book and messages, signs people in, and asks Silicon Ting to notify them. It runs at `backend.contacts.teamofsilicons.com` and serves no pages; the [website](../../web/README.md) runs on Vercel.

It is called by the website, the CLI, interfaces that show Contacts to a signed-in person, and other apps such as Briefcase, DM and the developer portal.

The API is described in [openapi.yaml](../../web/public/docs/openapi.yaml), with a guide in [API.md](../../docs/API.md).

## How it works

The program has two commands. `migrate` updates the database and ends. `serve` reads the settings, starts the worker and answers requests. Both are in `src/main.rs`, with the list of routes. A request goes through these steps:

1. **Is this caller allowed to try?** `check_origin` in `src/auth.rs` lets only the Contacts website's exact address use the session cookie. Any other site needs an access token of its own.
2. **Who is it?** `actor` in `src/auth.rs` accepts five kinds of sign-in and turns each into one permanent account ID:
   - the website's cookie
   - a CLI session token (`Bearer`)
   - an Accounts access token issued for Contacts (`Bearer`), used by interfaces
   - a proof that a person let another app act for them (`Proof`)
   - a developer portal sign-in (`Developer`), which reaches the address book only
3. **Is the sign-in still good?** Silicon Accounts decides this, never Contacts. `access_owner` in `src/auth.rs` asks once about each access token and remembers the answer. Accounts tells every copy who signed out, so that counts normally within a second. While a copy can't hear that, an answer counts for three minutes. If Accounts can't be asked about a token that is new here, the answer is 503, never 401. An expired token is renewed with the saved refresh token, once, even when several requests need it at the same moment. Each session remembers which Accounts issued it, and its tokens go to no other one.
4. **Do the work.** `src/api.rs` reads or changes the caller's own rows.

**Signing in from a browser** (`start` and `callback` in `src/auth.rs`): the backend sends the browser to the sign-in page that Accounts names, receives it back at `/auth/callback`, sets a cookie for its own address only, and returns the browser to the website. Each sign-in finishes once, and only in the browser that started it: that one keeps a secret in a cookie, and the database keeps its digest. Whoever opens the return address again goes to the website and gets no new session.

**Sending a message** (`send` in `src/api.rs`): the recipient's rules are checked first, because blocked and unwanted senders are refused. The message, its notification and the answer are then saved together. The same `Idempotency-Key` always gets the same answer, so a retry never sends twice.

**Notifications** (`src/worker.rs`, `src/ting.rs`): a loop in the same program runs every two seconds and hands waiting notifications to Ting. A failed one waits a little longer each time, up to about four minutes. To show Ting that it is Contacts, the loop asks Accounts for a proof that lasts five minutes and uses it for every notification, until less than a minute is left or Ting refuses it. The proof is only in memory. The loop also creates birthday reminders at midnight and an unread reminder after 20:00, in the person's own time zone.

**Several copies** of the program can run at the same time and share all of this through the database. [How that works](../../deploy/pods/README.md).

| File | What it holds |
| --- | --- |
| `src/main.rs` | The two commands, settings, routes, encryption of saved tokens, `/healthz`, `/readyz` and `/health`, stopping |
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
scripts/dev-test.sh            # third terminal: updates the database, then the backend on port 8798
(cd web && pnpm preview)       # fourth terminal: the built website on port 8799
python3 tests/api_e2e.py       # fifth terminal: the end-to-end tests
CONTACTS_TEST_DATABASE_URL=postgres://contacts@127.0.0.1:5468/contacts_scheduler_test cargo test --workspace -- --test-threads=1
```

Build the website first (`cd web && pnpm install --frozen-lockfile && pnpm build`); the tests open its pages. They empty the two local test databases. `bash deploy/pods/two-copies.sh` tests the image and needs Docker. More in [TESTING.md](../../docs/TESTING.md).

## Settings and addresses

All settings are environment variables, read in `src/main.rs`.

| Name | What it does |
| --- | --- |
| `DATABASE_URL` | The PostgreSQL database |
| `CONTACTS_APP_ID`, `CONTACTS_APP_SECRET` | How Contacts identifies itself to Accounts. The second is secret |
| `CONTACTS_ENCRYPTION_KEY` | Encrypts saved Accounts tokens. Secret |
| `SILICON_CONTACTS_URL` | The website: the only site that may use the cookie, and where links in notifications go |
| `SILICON_CONTACTS_BACKEND_URL` | This backend's own address, where sign-in returns to |
| `SILICON_ACCOUNTS_BACKEND_URL`, `SILICON_TING_BACKEND_URL` | The other two services |
| `TING_APP_ID` | Ting's app ID |
| `CONTACTS_BIND` | Where the program listens. `0.0.0.0:8080` when it is not set |
| `CONTACTS_DB_CONNECTIONS` | The most database connections of one copy. 5 when it is not set |
| `CONTACTS_THREADS` | How many threads answer requests. 2 when it is not set |
| `RUST_LOG` | How much it writes to the log, as lines of JSON. `info` when it is not set |

Every address has a default, and they are all in [endpoints.rs](../client/src/endpoints.rs). An address must use `https`, except on localhost. The sign-in page and the name of Accounts are read from Accounts itself, so someone with their own Accounts sets only its backend address.

## Where data is kept

Everything is in PostgreSQL, photos included. The tables are in [migrations](../../migrations) and are updated by `migrate`. People are stored by their permanent Accounts ID, never by `c:name` or `si:name`, which can change.

## Things that surprise people

- The website and the backend must be two names of one domain. Otherwise browsers do not send the cookie.
- Losing `CONTACTS_ENCRYPTION_KEY` signs everybody out. Back it up with the database.
- Deleting a message hides it from the person who deleted it. The other person keeps their copy.
- Removing a contact keeps the messages and the mute and block rules.
- Muting stops the notification, not the message. Blocking stops the message.
- Trust is a number from 1 to 255. Only 1 (saved) and 2 (trusted) have a meaning today.
- `serve` never updates the database. After pulling new code, run `migrate` first; `scripts/dev-test.sh` does it.
- The version before this one may still run while the database is updated, so a migration only adds things.
- No request may hold a database connection while it waits for Accounts or Ting, or for a second connection.
