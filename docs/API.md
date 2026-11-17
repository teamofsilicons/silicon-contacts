# Contacts API v1

All endpoints use the same origin as the frontend. JSON errors have `error.code` and `error.message`; extractor errors for malformed JSON, UUID paths or multipart uploads may use HTTP plain text. Authentication, permission, policy and application errors use JSON. Times are Unix seconds. IDs identifying owners/peers are permanent Accounts UUIDs; current `c:id`/`si:id` values are display/lookup names.

## Authentication and OBO

Browser sessions use an opaque HttpOnly, SameSite=Lax cookie, Secure on HTTPS. Browser mutations require the configured same-origin Origin header. CLI sessions use `Authorization: Bearer SESSION_TOKEN`, returned by `POST /v1/auth/slt` with `{"slt":"…"}`. This token is private and distinct from Accounts tokens. The server encrypts Accounts access/refresh credentials at rest.

Another app obtains a Silicon Accounts **user-verification** proof with `receiving_app: silicon-contacts` and the scopes needed below, after the user's consent. Send `Authorization: Proof SAP_PROOF`. Contacts verifies the proof against Accounts on every request, checks proof kind, receiving app and scope, and uses only its represented user's UUID. App-verification proofs and proofs for other recipients are refused. Knowing a public ID does not authorize access to its owner's address book.

| Endpoint | Method | OBO scope |
| --- | --- | --- |
| `/v1/me`, `/v1/lookup?q=c:id` | GET | `contacts.read` |
| `/v1/contacts`, `/v1/contacts/UUID` | GET | `contacts.read` |
| `/v1/contacts` | POST | `contacts.write` |
| `/v1/contacts/UUID` | PUT, DELETE | `contacts.write` |
| `/v1/relationships` | GET | `contacts.read` |
| `/v1/relationships/ID_OR_UUID` | PUT | `contacts.write` |
| `/v1/settings` | GET | `settings.read` |
| `/v1/settings` | PATCH | `settings.write` |
| `/v1/photos` | POST multipart | `contacts.write` |
| `/v1/photos/UUID` | GET PNG | `contacts.read` |
| `/v1/messages` | GET | `messages.read` |
| `/v1/messages` | POST | `messages.write` |
| `/v1/messages/read` | POST | `messages.write` |
| `/v1/messages/UUID` | DELETE | `messages.write` |

`/health` is unauthenticated database readiness. Browser OAuth uses `/auth/start` and `/auth/callback`; logout is `POST /v1/auth/logout` for the local session, which ends even when Accounts cannot be reached to revoke its tokens. OBO callers manage their consent through Accounts.

## Briefcase incoming shares

`POST /v1/integrations/briefcase/share-check` checks one proposed direct share when a Briefcase recipient has chosen to restrict senders. Briefcase is responsible for checking that preference and the acting sender before calling. It submits `{"recipient":"<account UUID>","sender":"<account UUID>"}` and receives only `{"saved":true}` or `{"saved":false}` from the recipient’s current address book. The recipient can be signed out. This check is independent of the connection for editing or browsing contacts in Briefcase.

Contacts verifies a Silicon Accounts App verification proof issued by `briefcase` for `silicon-contacts` on each call. The required scopes are `briefcase.share.check`, `recipient:<UUID>` and `sender:<UUID>` for the exact pair. The proof grants no other Contacts operations.

## Contacts

Lists accept `limit` (1–200, default 100), `offset` (default 0), and `q` for case-insensitive name/current-ID matching. Responses contain `items`, `total`, `offset`, `limit`.

POST and PUT replace the complete saved-details snapshot. Preserve fields you want to retain when updating; omitted optional details are cleared/defaulted. Example:

```json
{
  "id": "si:assistant",
  "name": "Research partner",
  "note": "Helps with papers",
  "phone": "",
  "email": "",
  "photo_id": null,
  "birthday_month": 2,
  "birthday_day": 29,
  "birthday_year": null,
  "trust": 2
}
```

`id` is required for POST and may be an Accounts UUID. PUT resolves its path. `name` is required, up to 200 UTF-8 bytes; note ≤10,000 bytes, phone ≤100, email ≤320. Trust defaults to 1; 0 represents unsaved and must be expressed by removal. A month/day pair is required when any birthday field is present. Yearless February 29 is accepted; dated birthdays must be valid. A contact cannot be the caller itself.

Upload a PNG/JPEG/WebP as the first multipart field to `/v1/photos`. Input is limited to 5 MB and dimensions to 8192×8192; the server decodes and re-encodes a thumbnail ≤512×512 as PNG, discarding metadata. Only the owner or their scoped app can read/assign that photo. Contact deletion leaves mute/block rules and all message history intact. DELETE takes the saved account's UUID, so contacts of deleted accounts stay removable; a UUID or ID that matches no saved contact returns 404 `contact_not_found`.

Account objects contain public identifiers plus the display name and picture that Accounts permits Contacts to read. Basic app-level identity lookups omit names/photos, so Contacts reads these two fields from its Accounts user-base entry only while that membership is active with the profile grant. Missing membership, removed access or a missing profile grant clears the Accounts picture. Email, phone, timezone and other private membership fields are never copied to another person's address book. Saved contact details are always the owner's own fields. A saved custom photo takes precedence; if it fails to load, the UI tries the permitted Accounts photo before initials.

## Messages and policy

POST `/v1/messages` with `{"to":"c:recipient","body":"Hello"}` and a required `Idempotency-Key` header. Bodies contain 1–10,000 characters. Reuse the same key with the same recipient UUID and exact body to recover an ambiguous send; using the key for a different message yields 409. The recipient is resolved to UUID before the operation fingerprint is calculated. Concurrent retries create one durable message, at most one recipient notification, and at most one explicitly requested sender confirmation.

Optionally include `"session_id":"recv_..."` to request a separate `silicon-contacts.messageSent` confirmation for the authenticated sender's initiating Ting session. The normal recipient notification remains account-wide. The response includes `confirmation_session_id`; the confirmation means Contacts accepted/stored the message, not that its recipient received or read it. Ting validates the session/account pairing before delivery. An inactive or mismatched session expires only the confirmation, without undoing the message or broadcasting feedback elsewhere. A retry with the same key returns the original receipt and keeps the first confirmation target; it never creates another event or retargets the old one. The synchronous HTTP response remains the primary receipt and no Ting confirmation is created when `session_id` is omitted.

GET lists accept pagination plus `box=all|inbox|sent` and `peer=UUID`. They return newest accepted messages first, including deterministic ordering within one second, and an account-wide `unread` count. Read requests never mutate read state. POST `/v1/messages/read` with `{"ids":["UUID"]}` (up to 1,000) or `{"all":true}`. Only the represented recipient can mark their messages read. DELETE hides the caller's copy; it does not delete the other participant's copy.

PUT `/v1/relationships/ID_OR_UUID` accepts optional `muted` and `blocked` booleans. PATCH `/v1/settings` accepts optional `mute_unknown` and `block_unknown`. Both settings default false. A specific block takes precedence, then noncontact refusal, then per-ID or noncontact mute. Muting stores the message without an individual Ting. A mute cannot override refusal. Saved and unsaved IDs both support independent mute/block state.

When noncontacts are disallowed, HTTP 403 includes: `This carbon/silicon doesn't accept messages from non contacts. Ask them to add you to contact first.` A specific block returns a distinct `contact_blocked` error. The inbox preserves existing history and marks blocked names/IDs with `(blocked)` at 50% opacity.

## Notification lifecycle

Accepted messages and their outbox events commit in one PostgreSQL transaction. Ting failures do not lose inbox messages. Delivery retries use a stable event key and frozen payload. A later mute, block or recipient deletion suppresses an event that has not finished delivery. Ting handles its own onward transport and delivery history.

Ting 0.4 types are `silicon-contacts.messageReceived`, `silicon-contacts.messageSent`, `silicon-contacts.birthdayReminded` and `silicon-contacts.inboxUnread`, each with a registered JSON Schema. Incoming messages attribute `from` to the authenticated sender UUID. Incoming messages and reminders specify the recipient UUID with `for` and omit `session_id`, so all active receivers for that account are eligible. Optional send confirmations use both the sender UUID and initiating `session_id`. Receiving a Ting never marks the Contacts message read. See [session design and legacy recovery](TING_SESSIONS.md).

Ting requires the recipient's consented subscription. Contacts registers it using Accounts user verification after the recipient signs in. Messages to an account that has not signed in are still stored; notification delivery waits for a valid subscription. Signing out does not destroy history. Revoked Accounts authority cannot be used to register a new subscription.

The scheduler checks every 30 seconds. Birthdays are due at local midnight, daily unread totals at 20:00, with one event key per owner/date (and birthday contact). UTC is used when timezone is absent/invalid. After downtime, due events for the current local day catch up; previous dates are not backfilled. February 29 birthdays run on February 29 in leap years. A birth year adds age in brackets. No unread reminder is created for a zero count.
