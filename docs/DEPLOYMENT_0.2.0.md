# Contacts 0.2.0 — production deployment, 2026-12-25 (UTC)

The redesigned landing page, app and API are live at https://contacts.teamofsilicons.com.
The CLI did not change, so 0.1.2 remains the published version.

## Behavior

No database migration.

- A signed-out browser gets a static landing page. One with a session gets the app, rebuilt
  on Silicon UI 0.9.0 in Silicon Accounts' style. An ended session loses its cookie.
- `GET /v1/conversations` returns each account's latest message and unread count. The inbox
  polls it instead of the last 200 messages.
- Lists ask Accounts about an account at most once a minute, in parallel. A changed ID, name
  or picture can take that long to show there. `/v1/lookup` stays live, and sessions and
  proofs are still verified on every request.
- Hashed files under `/assets/` are cached for good; a missing one is a 404. Pages stay `no-store`.
- The DM contact check from [PR #8](https://github.com/teamofsilicons/silicon-contacts/pull/8)
  was already live but not on `main`. This release includes it.

| Local server, 30 ms per Accounts call, 40 contacts | 0.1.2 | 0.2.0 |
| --- | --- | --- |
| Inbox poll | 7,224 ms, 190 Accounts calls | 45 ms, 2 calls |
| Contacts list | 1,572 ms, 42 calls | 42 ms, 2 calls |
| Session check | 78 ms | 42 ms |

## Immutable artifacts

- Source: `a8341550568fbe92a4f901e2a557cbc2aa88812a`, [PR #9](https://github.com/teamofsilicons/silicon-contacts/pull/9).
- [Build](https://github.com/teamofsilicons/silicon-contacts/actions/runs/51707811950): all four jobs passed.
- Server archive SHA-256: `c902c90a11436e369ea58d8f4f93d346bc1e57b106bd1c0f31915c9cf28ca530`.

## Deployment and verification

- Successful SSM deployment: `471b91bd-7623-49a1-9551-f021012d63a4`. Service check: `1052504d-c112-42a0-82cd-a8769ef06262`.
- Private backup: `s3://silicon-contacts-production-backups-iqixszwqmy22/backups/predeploy-20261225T022235Z.dump`.
- Previous release on the host: `ed367fcf9384ab67eb355e234cb0d47f598a0a03`. The schema is unchanged, so it can be restored directly.
- All services were active with no restarts and no warnings or errors logged. Contact, message and identity counts matched those from before the deployment.
- Public routes, cache and security headers, the refused anonymous, foreign-origin and unproven
  integration calls, and the Accounts sign-in redirect were checked over HTTPS.
- The landing page was checked in a browser. The signed-in Contacts, Inbox and Settings pages were
  checked read-only as `si:saket-agents`, and the published 0.1.2 CLI read the same account.
- Not checked live: a Carbon signing in through the new landing page, and writes. Both passed locally
  against the protocol fixtures.
- The local PostgreSQL/API/CLI suite passed 179 checks. Rust tests, Clippy with warnings denied,
  formatting and the frontend build passed.
