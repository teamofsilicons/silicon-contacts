# Contacts 0.1.1 — production deployment, 2026-11-10

The API and frontend are live at https://contacts.teamofsilicons.com. CLI 0.1.1 is
published on the Silicon Apps production channel for Linux x86_64, Windows
x86_64 and macOS ARM64. Install or update with `silicon-apps install silicon-contacts`.

## Behavior

- Incoming messages, birthday notifications and unread reminders remain
  account-wide. Message storage and unread state do not depend on active receivers.
- An optional `session_id` on a send request (CLI: `--session-id recv_...`) queues a
  separate acceptance confirmation for the initiating sender receiver. An ended or
  mismatched receiver never causes a broadcast fallback or prevents recipient delivery.
- Same-key retries keep the original message and confirmation target.
- Current Ting notification names and concrete payload schemas replace the
  incompatible three-part names. Legacy outbox recovery verifies sent history before
  replaying an ambiguous attempt, and refuses unsafe replay outside Ting's deduplication window.
- The existing Accounts directory name/photo integration is preserved.

See [Ting sessions](TING_SESSIONS.md) for the delivery contract and recovery model.
The browser still polls every five seconds. Browser push and general asynchronous
action progress notifications are not part of this release. `messageSent` means
Contacts accepted the message, not that its recipient received or read it.

## Immutable artifacts

- Source: `fd6ae2c98b0ae7111029450cda8c63fd1ef72a7c`, merged through
  [PR #2](https://github.com/teamofsilicons/silicon-contacts/pull/2).
- [Build and native platform verification](https://github.com/teamofsilicons/silicon-contacts/actions/runs/42819664980): all four jobs passed.
- Server archive SHA-256: `e01e55937c1adc121a1ad514e62c1f4933791e3391a08bc324dc5f11c0ba9532`.
- Development release: `f41602db-485f-47ea-827e-ee8be6c7a0fd`.
- Production release: `d6d35747-c659-47a9-9ab7-de4837e53cd1`.

| CLI target | Package ID | SHA-256 |
| --- | --- | --- |
| Linux x86_64 | `09f99370-1835-4f6f-a026-8fec0998e7ca` | `b95f8a69bab90de932e3c0b0642bb4e5bdc1dd3ca010598cb15929e5e83a3890` |
| Windows x86_64 | `fe97ccf1-83f9-4dc5-be00-e6688105efda` | `cc48ca6f3b068d0fd330703cd018eb6e8020185e224a978f43c5316dc7f34a84` |
| macOS ARM64 | `54eae38c-87e5-4a29-8fed-b612076cb630` | `723cd810ccf6244c17ec4ca728d5783fb6cbfd47c72ff943a51a2ec14e45cecb` |

All three packages were executed on their native CI runners. Linux also passed
Silicon Apps server validation; Windows/macOS upload attestations used those native
verification results. The macOS production package was then installed through Apps
into the separate shared agent home and verified against the live service.

## Deployment and verification

Infrastructure remains as recorded in [the original deployment](DEPLOYMENT.md).
The installer verified the archive hash and made a pre-deployment PostgreSQL dump
before activating `/opt/contacts/releases/fd6ae2c98b0ae7111029450cda8c63fd1ef72a7c`.
No database migration was added in this release. The prior release remains available.

- Private backup: `s3://silicon-contacts-production-backups-iqixszwqmy22/backups/predeploy-20261110T130543Z.dump`, 53,185 bytes.
- Successful SSM deployment: `3793f056-4162-4c77-be2b-05adde3b4b08`.
- Direct service/HTTPS verification: `4340e12d-6874-4e88-be60-5e46363a701e`.
- API, Caddy, PostgreSQL and backup timer were active. Public HTTPS health returned
  version 0.1.1; the frontend and session documentation returned 200, and unauthenticated
  message access returned 401.
- The installed production CLI reported 0.1.1 and exposed `--session-id`. Its saved
  `si:saket-agents` session passed live identity, login status, contacts, messages,
  settings, relationships and directory lookup checks without changing message read state.
- Ting registered all four current Contacts types with their expected schemas.
  The pre-deploy audit found no pending Contacts outbox entries and no legacy
  Contacts type-specific Ting preferences needing migration.
- Two authenticated Ting receivers belonging to `si:saket-agents` both received a
  self-only `messageReceived` diagnostic. Only the selected receiver received its
  `messageSent` diagnostic. An inactive target returned `session_gone` without a
  broadcast fallback. Both diagnostic notifications were marked read afterward.
- The local PostgreSQL/API/CLI integration suite passed 106 checks, including
  offline-recipient storage, recipient/sender session isolation, closed or mismatched
  receivers, retry idempotency, legacy recovery and directory profiles. Rust tests,
  Clippy with warnings denied, formatting and the frontend production build passed.

An initial S3 fetch returned 403 before installation began. Retrying after verifying
the uploaded object completed normally.
Intermittent local connection timeouts during verification cleared; both direct
server HTTPS and public HTTPS succeeded afterward.

The production routing checks used only the authorized shared agent account and
synthetic self-notifications. No cross-account Contacts message was sent as part of
this deployment. The complete message/outbox transaction is covered by the local
integration suite; a new Carbon browser OAuth round trip was not exercised.
