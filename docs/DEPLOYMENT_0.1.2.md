# Contacts 0.1.2 — production deployment, 2026-11-13 (UTC)

The API and frontend are live at https://contacts.teamofsilicons.com. CLI 0.1.2 is
published on the Silicon Apps production channel for Linux x86_64, Windows
x86_64 and macOS ARM64. Install or update with `silicon-apps install silicon-contacts`.

## Behavior

A security and reliability release. No database migration.

- IDs in the client and CLI are sent as one encoded path segment. A crafted ID such as
  `../contacts/<uuid>` can no longer address a different endpoint.
- Sign-out always ends the Contacts session, even when Accounts cannot be reached or
  has already ended it. CLI `logout` clears a local session the server no longer accepts.
- Every response carries a Content-Security-Policy. Abandoned sign-in attempts are
  deleted after ten minutes.
- A notification that cannot be prepared backs off like a failed send instead of
  delaying the ones behind it.
- `DELETE /v1/contacts/{id}` returns 404 when nothing matched. It used to answer
  `deleted: true` for any ID.
- Client-side routes such as `/inbox` return 200. They used to return the app with 404.
- The CLI reports the server's reason for a rejected request, and accepts only http or
  https API URLs. IDs are trimmed before lookup. Photo decoding no longer stalls other requests.

## Immutable artifacts

- Source: `fa09a304f3a1889ef374de9cb196773aa582d0e2`, merged through
  [PR #3](https://github.com/teamofsilicons/silicon-contacts/pull/3).
- [Build and native platform verification](https://github.com/teamofsilicons/silicon-contacts/actions/runs/43497803896): all four jobs passed.
- Server archive SHA-256: `ccaa727164d54bdecdf3ada8b447be00cf0e5473c5779418a841e47d68c34ce8`.
- Development release: `1b7b0efd-f7af-41eb-8663-85c971b430b8`.
- Production release: `77503015-4c48-4959-a325-8c65b9329a18`.

| CLI target | Package ID | SHA-256 |
| --- | --- | --- |
| Linux x86_64 | `c052c373-fa75-4335-9b3c-48aea4529c5c` | `daad1ed08e92ac22b582171310be77ff89370d8e35cd4f77b2f337388ed95040` |
| Windows x86_64 | `80a38024-3c94-4082-a4a7-0d2c075f0679` | `afefd84b0914839894b845572ac090944cb8915876d42c839011b916e7cfb55c` |
| macOS ARM64 | `b4ae1588-4b86-48a1-8369-fca755307c2c` | `85d823b6966a79b7f6bb6bceea1f9a1d1931292748ea672954d14d15f6e3c038` |

All three packages were executed on their native CI runners. Linux also passed
Silicon Apps server validation; the Windows and macOS uploads were confirmed from
those native results. The macOS binary was run against the live service before
promotion, then installed through Apps into the separate shared agent home.

## Deployment and verification

Infrastructure remains as recorded in [the original deployment](DEPLOYMENT.md).
The installer verified the archive hash and made a pre-deployment PostgreSQL dump
before activating `/opt/contacts/releases/fa09a304f3a1889ef374de9cb196773aa582d0e2`.
The prior release `fd6ae2c98b0ae7111029450cda8c63fd1ef72a7c` remains on the host.

- Private backup: `s3://silicon-contacts-production-backups-iqixszwqmy22/backups/predeploy-20261113T201256Z.dump`, 53,352 bytes.
- Successful SSM deployment: `c8e64dcf-1ea4-4dee-b62b-37f8148a4dc7`.
- Service and log verification: `81776e50-c6db-4915-af38-78be9a9bbb5d`, `3a7740d7-2af3-4173-b779-471000de0932`.
- API, Caddy, PostgreSQL and the backup timer were active with no restarts and no
  warnings or errors logged after start. The pre-deploy audit found no pending outbox entries.
- Public HTTPS health returned version 0.1.2. `/`, `/inbox` and the API documentation
  returned 200 with the new policy header; unauthenticated message access returned 401,
  a foreign-origin write 403, unknown API paths 404, and HTTP redirected to HTTPS.
  Sign-in start redirected to Accounts with the production callback and S256 PKCE.
- The four abandoned sign-in rows present before the deployment were purged after start.
- A browser already signed in as a Carbon loaded Contacts, Inbox and Settings with its
  Accounts photo and no console or policy errors. Existing sessions survived the deployment.
- The 0.1.1 CLI kept working against the new service. The installed 0.1.2 CLI reported
  its version and passed live login status, contacts, messages, settings, relationships
  and a whitespace-padded directory lookup as `si:saket-agents`. A crafted ID was
  rejected as `invalid_id` instead of reaching another endpoint.
- The local PostgreSQL/API/CLI integration suite passed 115 checks, including the nine
  added for this release. Rust tests, Clippy with warnings denied, formatting and the
  frontend production build passed.

Production checks were read-only and used the authorized shared agent account and an
existing browser session. No message was sent, no contact was changed, and no sign-in,
sign-out or Ting delivery was exercised in production; those paths are covered by the
local integration suite.

To roll back, point `/opt/contacts/current` at the prior release recorded in
`/opt/contacts/previous-release` and restart `contacts-api`. The schema is unchanged.
