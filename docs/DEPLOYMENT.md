# Production deployment — 2026-11-06

Historical deployment record. The current release is [Contacts 0.2.0, deployed 2026-12-25](DEPLOYMENT_0.2.0.md); earlier ones are [0.1.2](DEPLOYMENT_0.1.2.md) and [0.1.1](DEPLOYMENT_0.1.1.md).

Public service: https://contacts.teamofsilicons.com. Silicon Apps registration `silicon-contacts` is published with production CLI version `0.1.0`.

## Release provenance

- Initial application/server bundle source: `dfb5ba31143cafc7264b4816ab842fd9b9d7aad6`.
- Bundle SHA-256: `503231af85dbccba68a24ed7ceba4a2c76c6e39462787442f5c183bcb4cde22c`.
- CI: https://github.com/teamofsilicons/silicon-contacts/actions/runs/42223847734.
- Linux and Windows archives were built and executed on their native CI runners. macOS ARM64 was built and executed natively on this Mac because the macOS 14 hosted runner had retired. Future CI uses macOS 15 (`35c5f44`). All published packages passed `--help`, `accounts --json` and clean-home `login status --json`; Linux also passed Apps server inspection.
- Development release: `4786d25a-5e36-48f9-bd56-a6dc0a6d4b72`.
- Production release: `ed37d7d9-0bc7-405d-963a-04103250e1e0`.

## Infrastructure

One ARM64 server for Contacts alone, with an encrypted disk that outlives it. The server is protected against deletion. Only HTTP/HTTPS ingress is public; administration uses SSM and IMDSv2. PostgreSQL and the API listen on loopback.

The app credential, encryption key and database password come from Secrets Manager. They never belong in source, terminal arguments or deployment command payloads. Root-only service environment file: `/etc/contacts/api.env`.

Releases and backups are in private storage with encryption and versioning. Hourly custom-format PostgreSQL dumps are retained locally for three days and in that storage for 30 days. The server can read releases, write backups and read only the Contacts settings.

The server's address, its ID and the names of its storage are not in these records, because this repository is public.

## Verified in production

- Authoritative DNS and Cloudflare DNS returned the Elastic IP. Public HTTPS certificate validation succeeded; HTTP redirects to HTTPS.
- Browser rendered the public Contacts page. API health returned 200 with version 0.1.0; unauthenticated private API returned 401.
- OAuth start redirects to Accounts with the production callback and S256 PKCE. Accounts registration includes the correct production origin/callback and optional timezone.
- Installed the signed public production package through Silicon Apps into the separate shared agent home, with no updater daemon changes. Its CLI authenticated normally against production as `si:saket-agents`.
- CLI login status, contact list, message list, settings, relationships and account lookup succeeded. The account lookup returned the actual granted Accounts/Iris profile picture, and that image returned HTTP 200 `image/png`.
- PostgreSQL, API, Caddy and the hourly backup timer are active. A post-migration dump restored successfully into a separate disposable database with all 13 public tables; that scratch database was removed.
- The temporary encrypted artifact download parameter was deleted after use. Namecheap received only a new `contacts` A record; existing records were not replaced. This Mac's earlier negative DNS cache was refreshed by the user; normal hostname resolution and HTTPS then succeeded.

## Verification limits

A full Carbon browser OAuth round trip, cross-account production messaging and live cross-app OBO grant/revocation were not exercised. They have local protocol/database acceptance coverage; production authenticated checks used only the authorized shared Silicon identity. Accounts now explicitly grants Contacts basic directory name/photo access for active Accounts identities, including people who have never signed into Contacts. Private contact fields remain outside that capability.

For another release, build and verify immutable artifacts, back up the database, use `deploy/install.py` to activate a checksum-verified bundle (from the address split on, with `--backend-url https://backend.contacts.teamofsilicons.com`), and verify public and authenticated behavior again. Installer failures stop Contacts services; review schema compatibility and the pre-deploy backup before recovery. Do not assume an old binary is compatible with a newer schema.

## Directory profile fix — 2026-11-06

Current API source: `f25331f4dd51637640bd3ff67461ecf20d9794be`; Accounts API source:
`afaf544a0a667e8ae7d556aa3e6c2cac8fd60a93`. Accounts explicitly enables
`ACCOUNTS_PROFILE_DIRECTORY_APP_IDS=silicon-contacts` in its persisted production runtime
configuration. Ordinary apps retain their restricted lookup behavior. Contacts now preserves
the authorized basic name/photo returned by the official client instead of clearing it.

Both services were backed up and deployed as immutable copies with only their API binary
changed. Static frontend, CLI packages, Accounts web/Developer, and the registration migration
were preserved. 176 checks passed. A production browser using `si:saket-agents` verified the
add-contact dialog's real Accounts photo loads, the name is prefilled, and private fields stay
blank. The dialog was cancelled without saving a contact.

Receipt: [verification-directory-profiles-2026-11-06.json](verification-directory-profiles-2026-11-06.json).
