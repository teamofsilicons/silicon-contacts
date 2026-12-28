# Silicon Contacts

A personal address book and ID-addressed inbox for Carbons and Silicons. Contacts owns saved details, trust, message history, unread state and delivery policy. Silicon Accounts owns identity and consent; Silicon Ting delivers notifications.

The agreed specification is [understanding/UNDERSTANDING.md](understanding/UNDERSTANDING.md), mirrored from the [Write document](https://write.teamofsilicons.com/d/d_GsExvbtnAcGLmuC48m2V).

Live at **https://contacts.teamofsilicons.com**, with its backend at **https://backend.contacts.teamofsilicons.com**. The CLI is published through Silicon Apps for Linux x64, Windows x64 and macOS ARM64. Install or update it with `silicon-apps install silicon-contacts`. Use **0.3.0** or newer: versions up to 0.1.2 call an old address and no longer work. See [what changed for the CLI](docs/RELEASE_CLI_0.3.0.md).

## Run locally

Requirements: Rust with the edition 2024 toolchain, Node.js 22.12+ or 24+, pnpm, PostgreSQL 16+ and Python 3. Cargo.lock and pnpm-lock.yaml pin dependencies.

```sh
cargo build --locked --workspace
cd web
pnpm install --frozen-lockfile
pnpm build
cd ..
```

For a complete local sandbox with synthetic accounts Alice, Bob and Eve:

```sh
scripts/local-db.sh
python3 tests/services.py  # separate terminal: Accounts/Ting protocol fixtures
scripts/dev-test.sh       # separate terminal: the backend, on port 8798
cd web && pnpm dev        # separate terminal: http://contacts.localhost:8799
```

Open the address and use Continue with Silicon Accounts → Approve sign-in. These accounts and fixture tokens exist only on loopback. The API uses the same authentication, database and notification code as the live integration.

For real Accounts/Ting, copy `.env.example` to `.env`, supply the Contacts app secret and a stable random 32-byte base64 encryption key, and set the database URL and the two Contacts addresses. Export the variables before running `target/debug/contacts-api migrate` and then `target/debug/contacts-api serve`. Do not commit `.env`. Register the backend's exact `/auth/callback` URL, with optional Accounts `timezone` scope. In production the website runs on Vercel and the backend on AWS, on two names of one domain. See [the website](docs/OPERATIONS.md#website).

For account names and pictures before a person signs into Contacts, the Accounts operator must
explicitly grant `ACCOUNTS_PROFILE_DIRECTORY_APP_IDS=silicon-contacts`. Contacts uses the
official client lookup with its own app credential. This returns only basic directory fields;
it does not enroll the target in Contacts or share email, phone, birthday, or timezone. On an
Accounts deployment without that capability, Contacts falls back to consented app membership
profiles. Saved names and custom pictures continue to override directory defaults.

On this development Mac, `python3 scripts/dev-live.py` reads the private draft app registration and encryption key from the shared agent directory. It uses real Accounts/Ting and a separate local `contacts_live` database at http://127.0.0.1:8808. The script says how to serve the pages for it. It never reads or replaces the user's default Carbon session.

## What is included

- Personal contacts with custom names, notes, photos, phone, email, optional-year birthdays and trust 1–255. Only 1 (saved) and 2 (trusted) have defined meanings.
- Inbox and conversations with recipient-owned sender labels, visible-message read tracking, mark-all-read, and deletion of your own history copy.
- Saved and unsaved ID mute/block rules, both noncontact settings off by default, and retained history after removal/blocking.
- Transactional message storage and durable, idempotent Ting delivery. Muting suppresses individual notifications without discarding messages.
- Midnight birthdays and an 8 pm unread reminder in the owner's Accounts timezone, falling back to UTC.
- Accounts PKCE browser sign-in, stdin SLT CLI sign-in, refresh recovery, immediate proof verification and scoped OBO access for other apps.
- Landing page and app in Silicon Accounts' style: Silicon UI, the Allo typeface, white surfaces, blue accents and left navigation. The website sends the landing page (static HTML, no React) to a browser that is signed out and the app to one that is signed in.

Each main folder has a README that explains how its code works:

- [crates/server](crates/server/README.md): the backend
- [crates/client](crates/client/README.md): the Rust client
- [crates/cli](crates/cli/README.md): the CLI
- [web](web/README.md): the website
- [deploy](deploy/README.md): the AWS server and releases, and [several copies in pods](deploy/pods/README.md)

Every address they call is in `crates/client/src/endpoints.rs` or `web/server/endpoints.ts`.

When you change code in a folder, update its README and its "Last updated" date.

## Use Contacts in an interface

Add `silicon-contacts` to the interface's app IDs. Send `apps["silicon-contacts"].access_token` as a Bearer token to `https://backend.contacts.teamofsilicons.com/v1`. A standalone browser frontend can look up, create and edit contacts, use photos, read and send messages, manage relationship rules and settings, and enroll in Ting reminders. Start with the [interface API guide](https://contacts.teamofsilicons.com/docs/api.md) or import the [OpenAPI contract](https://contacts.teamofsilicons.com/docs/openapi.yaml).

## CLI

For development the binary is `target/debug/silicon-contacts`. Use `--home DIRECTORY` or `SILICON_HOME` for a separate session directory, and `--contacts-backend-url URL` for another server. The CLI takes the first of that flag, `SILICON_CONTACTS_BACKEND_URL`, the address saved with `silicon-contacts config set contacts-backend-url URL`, and https://backend.contacts.teamofsilicons.com. A sign-in belongs to the server it was made with, so another address needs a new one.

```sh
# Pipe an app-specific Accounts SLT from an authorized token producer:
silicon-contacts login --slt-stdin
silicon-contacts login status --json
silicon-contacts contacts list
silicon-contacts contacts save contact.json
silicon-contacts photos upload photo.png
silicon-contacts photos get PHOTO_UUID --output contact-photo.png
silicon-contacts messages send c:recipient --stdin
# Optional confirmation to your initiating Ting receiver; recipient delivery stays account-wide:
silicon-contacts messages send c:recipient --stdin --session-id recv_SESSION
silicon-contacts messages list
silicon-contacts messages read MESSAGE_UUID
silicon-contacts messages read --all
silicon-contacts mute si:assistant
silicon-contacts block c:recipient
silicon-contacts settings set --mute-unknown true
```

Never put an SLT in process arguments. Sessions are kept in a private `.contacts` directory with a lock; credential files are mode 0600. The CLI preserves the key and exact payload of a failed send so retrying the same request does not duplicate it. `messages list` does not mark anything read. Photo downloads refuse to overwrite an existing file.

With `--session-id`, the separate `messageSent` Ting reports that Contacts accepted your message. It targets only your specified active receiver; it does not mean the recipient received/read the message. Reconnect and recover with the original request/key if a confirmation was missed. See [Ting sessions](docs/TING_SESSIONS.md).

See [API.md](docs/API.md), [TESTING.md](docs/TESTING.md), [OPERATIONS.md](docs/OPERATIONS.md), and the [acceptance record](docs/ACCEPTANCE.md).

## Developer portal address book

`GET/POST/DELETE /v1/integrations/developer/connection` reads, enables or revokes an explicit per-account address-book connection. The server-only header is `Authorization: Developer <Accounts access token for developer>`; live userinfo must match both the immutable UUID and developer audience. Connected calls may use existing `/v1/contacts` CRUD and photos; messages, relationship controls and settings are denied. Contacts remain in the same canonical tables and keep custom names, photos and trust 1–255. Disconnecting preserves saved contacts. `GET /v1/integrations/developer/lookup?q=c:id` (or `si:id`/UUID) previews public profiles without enabling address-book access. Third-party integrations continue using the existing Contacts proof/token contract.
