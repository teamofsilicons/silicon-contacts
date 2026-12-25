# Operating Contacts

The production service and CLI 0.1.0 were released on 2026-11-06. The service uses a dedicated Amazon Linux 2023 ARM64 host with local PostgreSQL, Caddy HTTPS and hourly encrypted S3 backups. See [DEPLOYMENT.md](DEPLOYMENT.md) for the exact release, infrastructure and verification boundaries.

## Runtime

Build `contacts-api` with `cargo build --release --locked -p silicon-contacts-server`, and `web/dist` with the locked pnpm dependencies. Keep the compiled web directory and binary together. Run as a restricted service account with the following environment, obtained from the deployment's secret store or a mode-0600 environment file:

| Variable | Purpose |
| --- | --- |
| `DATABASE_URL` | Contacts-only PostgreSQL connection |
| `CONTACTS_APP_ID` | `silicon-contacts` |
| `CONTACTS_APP_SECRET` | Private Accounts app credential |
| `CONTACTS_ENCRYPTION_KEY` | Stable random 32-byte key, standard base64 |
| `CONTACTS_PUBLIC_URL` | `https://contacts.teamofsilicons.com` |
| `CONTACTS_BIND` | Loopback listener, e.g. `127.0.0.1:8798` |
| `CONTACTS_WEB_DIR` | Absolute path to built `web/dist` |
| `ACCOUNTS_URL` | `https://accounts.teamofsilicons.com` |
| `TING_URL` / `TING_APP_ID` | `https://ting.teamofsilicons.com` / `ting` |
| `RUST_LOG` | `info` |

Put an HTTPS reverse proxy in front of the single API/frontend listener, for example Caddy:

```caddy
contacts.teamofsilicons.com {
    reverse_proxy 127.0.0.1:8798
}
```

Use the exact public origin for Accounts allowed origins and its `/auth/callback` URL for redirects. Keep `timezone` optional. Existing registration also permits the loopback live-test callback on port 8808. Production DNS, HTTPS and the systemd services are provisioned by the deployment described in DEPLOYMENT.md.

The service migrates its database at startup and exits if migration/configuration fails. `/health` checks a database round trip and returns 503 when it cannot complete within three seconds. Every response carries a Content-Security-Policy limiting scripts and data to the Contacts origin (remote HTTPS account pictures and inline styles are allowed); extend it in `auth::security_headers` before adding third-party assets. Built files under `/assets/` carry a content hash and are cached for good. Private photos are cached for a day in their owner's browser. Every other response is `no-store`, pages included, because the session cookie decides which page is sent. Abandoned sign-in attempts are deleted after ten minutes. SIGINT/SIGTERM drain HTTP requests. Interrupted notification sends are retried from PostgreSQL with the same Ting event key. Multiple worker processes serialize schedules and use outbox leases/row locks; an overlap can re-attempt a key, which Ting deduplicates.

## State and recovery

Persist and back up PostgreSQL and the session encryption key together. Photos, contacts, settings, local sessions, messages, idempotency receipts and notification queues all live in the database. Losing/rotating the encryption key without a migration invalidates existing encrypted credentials. Keep app credentials out of logs, process arguments, source and browser storage.

Take an encrypted database snapshot before applying migrations and rehearse restoration to a separate database. Retain the old binary/web revision, but do not run it against a newer schema until compatibility is checked. An interrupted message commit is atomic; retry the same key to resolve an uncertain result. Contacts performs no periodic history deletion. Users delete their own visible message copies; the other participant's copy remains.

Monitor pending/failed outbox counts, oldest pending timestamp, `last_error`, repeated enrollment/catalog warnings, database availability and disk space. Ting subscriptions require recipient consent and are refreshed after sign-in; requests for recipients without a subscription remain queued. A permanent upstream rejection therefore needs operator investigation rather than silently dropping the inbox message.

The Ting 0.4 compatibility update registers two-part type names and schemas. An identical registration succeeds; a conflicting definition keeps the catalog unready instead of silently sending against a different schema. Pending legacy notifications are reconciled against app-owned sent history, preserving the original envelope and idempotency key. `ting_legacy_lookup_pending` retries without resending; `ting_legacy_review_required` means history differs or the original receipt window may have expired. Inspect these rows before authorizing any replacement key. Upstream send error codes are retained with a `ting_` prefix, without logging notification bodies or tokens. See [Ting sessions](TING_SESSIONS.md) for the delivery design and recipient type-preference rollout requirement.

## Continuing production verification

- Run public-origin browser sign-in, logout/re-login and session recovery with live Accounts.
- Verify a consenting second test account's message, mute/block and Ting transport delivery; verify another app's live OBO grant and revocation.
- Exercise worker restart recovery, request rate limits at the edge, monitoring and capacity under representative address-book sizes. Backup restoration was verified in an isolated scratch database at release.
- Repeat native CLI discovery checks for each changed platform artifact before future publication. Release 0.1.0 passed on Linux x64, Windows x64 and macOS ARM64.

The remaining live multi-user and Carbon browser checks are distinct from the completed local acceptance and production agent checks.
