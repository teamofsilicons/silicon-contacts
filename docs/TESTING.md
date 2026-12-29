# Testing Contacts

## Reproducible local suite

GitHub runs this whole suite, and [every test of the finished image](../deploy/pods/README.md), on every pull request into `staging` that is not a draft and on every push to `staging`: see [tests.yml](../.github/workflows/tests.yml). It leaves out what a change can't break: the image when only the website changed, and everything when only text changed. The check named `Tests` is green only when every part that was needed passed. It does not cover the browser and live checks further down.

The tests use a real HTTP server, real PostgreSQL, compiled CLI and normal Accounts protocols. `tests/services.py` supplies synthetic Accounts/Ting servers; it does not add a bypass to Contacts. Do not point it at production.

```sh
scripts/local-db.sh
cargo build --locked --workspace
cd web
pnpm install --frozen-lockfile
pnpm build
cd ..
python3 tests/services.py   # terminal 1
scripts/dev-test.sh        # terminal 2
(cd web && pnpm preview)    # terminal 3
python3 tests/api_e2e.py    # terminal 4
CONTACTS_TEST_DATABASE_URL=postgres://contacts@127.0.0.1:5468/contacts_scheduler_test cargo test --workspace -- --test-threads=1
cargo clippy --workspace --all-targets -- -D warnings
cargo fmt --all -- --check
```

The API suite truncates only the named local `contacts` database on port 5468 and resets the loopback fixtures. The scheduler test requires a database URL ending in `contacts_scheduler_test` and truncates that database. Both are disposable test databases. The Rust tests run one at a time, because another one uses the same database. `contacts_live` is separate and is never reset by these suites. `CONTACTS_PG_BIN` can override the local PostgreSQL binary directory; `CONTACTS_PSQL` can override the API suite's psql executable.

`bash deploy/pods/two-copies.sh` checks that several copies of the backend work as one. It needs only Docker. `deploy/pods/api-test.sh` runs the API test below against two copies of the finished image. See [pods](../deploy/pods/README.md).

Coverage includes authentication, CSRF, identity stability, private contact and profile data, trust bounds, yearless/datable birthdays, photo ownership, sender/recipient history isolation, visible-vs-explicit read semantics, all mute/block permutations, one-way saves, concurrent idempotency, OBO read/write/receiver/revocation, notification outage/retry, refresh recovery including expired successors, logout replay, pagination, CLI stdin sign-in, private files and normalized image upload/download. It also covers the content security policy on deep links, ID trimming, honest contact-removal results, an undeliverable outbox row not blocking later notifications, sign-out after Accounts has ended the session, how often Accounts is asked about a sign-in, a sign-out that is heard at once or after the feed was away, what works while Accounts is down, purging abandoned sign-ins, and CLI path-injection and rejected-input reporting.

The Ting fixture rejects legacy three-part type names and missing schemas, validates the JSON Schema subset used by Contacts, and enforces send idempotency. Notification coverage checks all four schemas, account-wide recipient delivery to multiple sessions, confirmation delivery to only the initiating session, expired/mismatched receiver isolation, same-key recovery without retargeting, offline recipient durability, CLI session targeting, sender attribution, pending legacy conversion, an accepted original with a lost response beyond the first sent-history page, unavailable history, mismatched history, and expired idempotency windows. These are local protocol checks, not proof of a production rollout or browser receiver integration.

`tests/services.py` signs access tokens and sends sign-outs like Accounts does. The three minutes for which an answer counts without that feed are tested in Rust, shortened to three seconds.

The database-backed scheduler test advances injected time across midnight and 20:00 in Asia/Kolkata and America/New_York, including DST. It checks exact one-per-day behavior, optional years/ages and zero-unread suppression. It does not wait for real wall-clock midnight.

## Browser acceptance

Use the synthetic browser at http://contacts.localhost:8799 after the API suite. The pages and the backend (http://backend.contacts.localhost:8798) are two addresses of one site there, as in production, so cookies and cross-origin rules behave the same. Sign in as Alice. Test at desktop width and 390×844:

1. Add and edit a contact by current ID. Set name, note, email, phone, birthday, trust and photo. Reload and inspect persistence.
2. Use search and all four filters, including a filter with no results.
3. Send a message, see it in history, then inspect unread counts from the other fixture account. Open a thread and verify only visible incoming messages are marked read. Listing the inbox must not mark messages read. Check mark-all-read.
4. Mute and block saved/unsaved IDs; verify retained history, blocked label and 50% opacity. Toggle both noncontact settings, reload, and check persistence.
5. Remove a saved contact and delete a message's own copy using their confirmation dialogs. Verify the other participant's history remains.
6. Navigate by keyboard and use the mobile drawer. Inspect contact/editor/conversation/settings layouts for overflow or inaccessible controls.
7. Sign out and verify the landing page replaces the app and the session cannot load private data. Scroll the landing page to its end, open its mobile menu, and check it with reduced motion.

Screenshots and sanitized test logs are saved under the ignored `artifacts/` directory. Browser testing uses the computer-use interface rather than a second browser automation runtime.

## Live integration boundary

`scripts/dev-live.py` uses the shared `si:saket-agents` identity's app registration, live Accounts and live Ting, with Contacts data local. CLI login/status and a birthday notification delivered to that same agent have been verified. The synthetic suite covers multi-account message and OBO cases without sending messages to real people. Live browser sign-in, live cross-app OBO and production hostname routing are separate release checks; do not equate protocol-fixture results with those checks.
