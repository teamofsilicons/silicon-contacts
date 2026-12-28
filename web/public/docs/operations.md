# Operating Contacts

The backend runs on AWS as one to six copies in [pods](https://github.com/teamofsilicons/silicon-contacts/blob/main/deploy/pods/README.md), with its PostgreSQL on Amazon RDS. The [website](#website) runs on Vercel. See [how a release goes live](https://github.com/teamofsilicons/silicon-contacts/blob/main/deploy/README.md), and [DEPLOYMENT.md](https://github.com/teamofsilicons/silicon-contacts/blob/main/docs/DEPLOYMENT.md) for the records of earlier releases.

## Runtime

Build `contacts-api` with `cargo build --release --locked -p silicon-contacts-server`. It serves no pages. `contacts-api migrate` updates the database once before an update, and `contacts-api serve` answers requests; [several copies](https://github.com/teamofsilicons/silicon-contacts/blob/main/deploy/pods/README.md) of it may run. Run it as a restricted service account with the following environment, obtained from the deployment's secret store or a mode-0600 environment file:

| Variable | Purpose |
| --- | --- |
| `DATABASE_URL` | Contacts-only PostgreSQL connection |
| `CONTACTS_APP_ID` | Default `silicon-contacts` |
| `CONTACTS_APP_SECRET` | Private Accounts app credential |
| `CONTACTS_ENCRYPTION_KEY` | Stable random 32-byte key, standard base64 |
| `SILICON_CONTACTS_URL` | The website. Default `https://contacts.teamofsilicons.com` |
| `SILICON_CONTACTS_BACKEND_URL` | This service. Default `https://backend.contacts.teamofsilicons.com` |
| `CONTACTS_BIND` | Listener. Default `0.0.0.0:8080`; behind a proxy on the same server use `127.0.0.1:8798` |
| `CONTACTS_DB_CONNECTIONS` | The most database connections of one copy. Default `5` |
| `CONTACTS_THREADS` | How many threads answer requests. Default `2` |
| `SILICON_ACCOUNTS_BACKEND_URL` | Default `https://backend.accounts.teamofsilicons.com` |
| `SILICON_TING_BACKEND_URL` / `TING_APP_ID` | Default `https://backend.ting.teamofsilicons.com` / `ting` |
| `RUST_LOG` | Default `info`. Logs are JSON lines |

An address is a bare `https://` origin; only localhost may use `http`. The defaults are in `crates/client/src/endpoints.rs`. Whoever runs their own Accounts sets only its backend address: the sign-in page and the issuer's name are read from its `/.well-known/openid-configuration`. Each stored sign-in keeps the issuer's name, so the same Accounts can change address, and another one never receives its tokens: those people sign in again.

The listener speaks plain HTTP. In pods the load balancer adds HTTPS. On a server of your own, put a reverse proxy in front, for example Caddy:

```caddy
backend.contacts.teamofsilicons.com {
    reverse_proxy 127.0.0.1:8798
}
```

Each copy keeps one connection to the Accounts backend open (`GET /v1/events/stream`), on which it hears who signed out. If something between them closes it, the copy connects again by itself. Until then a sign-out can take three minutes to count.

Register the website's exact origin with Accounts as an allowed origin, and the backend's `/auth/callback` URL for redirects. Keep `timezone` optional. Existing registration also permits the loopback live-test callback on port 8808.

`/readyz` checks a database round trip and returns 503 when it cannot complete within three seconds, and once the copy is stopping. `/healthz` and `/health` only say that the program runs, with the same `{"ok":true}`. The backend's responses are never pages and carry a Content-Security-Policy that allows nothing. Private photos are cached for a day in their owner's browser. Every other response is `no-store`. Abandoned sign-in attempts are deleted after ten minutes. On SIGTERM a copy answers new requests for 10 more seconds, finishes the running ones and ends after at most 25; SIGINT leaves out the 10 seconds. Interrupted notification sends are retried from PostgreSQL with the same Ting event key. Copies share the queue with row locks and leases, and each round of reminders belongs to one of them; an overlap can re-attempt a key, which Ting deduplicates.

## Website

`web` runs on Vercel as its own project, with `web` as the Root Directory and files outside it included, because `api.md` is a link to `docs/API.md`. It builds the branch `website`, which [website.yml](https://github.com/teamofsilicons/silicon-contacts/blob/main/.github/workflows/website.yml) moves after a merge to `main` that changed `web` or `docs/API.md`. [vercel.json](https://github.com/teamofsilicons/silicon-contacts/blob/main/web/vercel.json) has the rest. Static files come from `dist`. Every page comes from `api/page.ts`, which sends the app or the landing page, puts in the addresses and sets the Content-Security-Policy; extend that in `web/server/site.ts` before adding third-party assets. Pages are `no-store`, because the cookie decides which one is sent.

| Variable | Default |
| --- | --- |
| `SILICON_CONTACTS_URL` | `https://contacts.teamofsilicons.com` |
| `SILICON_CONTACTS_BACKEND_URL` | `https://backend.contacts.teamofsilicons.com` |
| `SILICON_ACCOUNTS_URL` | `https://accounts.teamofsilicons.com` |
| `SILICON_APPS_URL` | `https://apps.teamofsilicons.com` |
| `SILICON_DEVELOPERS_URL` | `https://developers.teamofsilicons.com` |
| `SILICON_WWW_URL` | `https://teamofsilicons.com` |

They are read when a page is requested, so one build works anywhere; Vercel needs a redeploy after a change. The website holds no secret and never sees a session. The browser calls the backend directly with an HttpOnly cookie that belongs to the backend's address. Both names must be on one domain, such as `contacts.example.com` and `backend.contacts.example.com`, or browsers withhold that cookie. The website keeps only a mark, `sc_signed_in`, to know which page to send.

## State and recovery

Persist and back up PostgreSQL and the session encryption key together. Photos, contacts, settings, local sessions, messages, idempotency receipts and notification queues all live in the database. Losing/rotating the encryption key without a migration invalidates existing encrypted credentials. Keep app credentials out of logs, process arguments, source and browser storage.

Take an encrypted database snapshot before applying migrations and rehearse restoration to a separate database. A migration only adds things, so the version before it also runs on the updated database. Going back further needs a check first. An interrupted message commit is atomic; retry the same key to resolve an uncertain result. Contacts performs no periodic history deletion. Users delete their own visible message copies; the other participant's copy remains.

Monitor pending/failed outbox counts, oldest pending timestamp, `last_error`, repeated enrollment/catalog warnings, database availability and disk space. Ting subscriptions require recipient consent. Contacts registers one after sign-in and again every hour while that session lasts; requests for recipients without a subscription remain queued. A permanent upstream rejection therefore needs operator investigation rather than silently dropping the inbox message.

At its start a copy registers its four notification types and their schemas with Ting. An identical registration succeeds; a conflicting definition keeps the catalog unready instead of silently sending against a different schema. Pending legacy notifications are reconciled against app-owned sent history, preserving the original envelope and idempotency key. `ting_legacy_lookup_pending` retries without resending; `ting_legacy_review_required` means history differs or the original receipt window may have expired. Inspect these rows before authorizing any replacement key. Upstream send error codes are retained with a `ting_` prefix, without logging notification bodies or tokens. See [Ting sessions](TING_SESSIONS.md) for the delivery design.

## Continuing production verification

- Run public-origin browser sign-in, logout/re-login and session recovery with live Accounts.
- Verify a consenting second test account's message, mute/block and Ting transport delivery; verify another app's live OBO grant and revocation.
- Exercise worker restart recovery, request rate limits at the edge, monitoring and capacity under representative address-book sizes.
- Repeat native CLI discovery checks for each changed platform artifact before future publication.

These live checks are separate from the [local tests](https://github.com/teamofsilicons/silicon-contacts/blob/main/docs/TESTING.md).
