# Ting sessions in Contacts

## Delivery decision

Normal messages, birthdays and unread reminders belong to an account. Send one
notification with `for` set to the recipient's immutable UUID and omit
`session_id`. Ting fans it out to that account's currently active receivers.
Do not list receivers and send once per session: that creates multiple durable
notifications and races with connections opening and closing.

An Accounts/Contacts sign-in and a Ting receiver session have different lifetimes.
The sign-in persists; the receiver ID belongs to one live WebSocket. Each
reconnection creates a new receiver ID. Do not store a receiver ID in a contact,
message, subscription or normal notification outbox entry.

Use `session_id` for feedback to the session that initiated an action, including
message-send confirmation, action acknowledgement, progress, completion and
failure. Include the initiating account UUID too and let Ting verify the
pairing. Do not silently broadcast the result or substitute the newest session
if the originating session has ended. Contacts 0.1.1 implements optional
`messageSent` feedback; general action progress/completion events remain a
pattern for future asynchronous operations.

## Recipient delivery and action feedback

Routing follows the meaning of the event, not simply whether it mentions a
message. One send operation can produce both forms of notification:

| Event | Recipient | Routing |
| --- | --- | --- |
| A new message arrived | The message recipient | Account-wide, with no session ID |
| Your message was accepted/sent | The sender who initiated the action | Only the initiating receiver session |
| An action started, progressed, completed or failed | The initiating account | Only the initiating receiver session |
| Birthday or unread reminder | The account owning that reminder | Account-wide, with no session ID |

For example, an agent sends a message from session A. The recipient's sessions
B and C both receive the new-message event. Session A receives the send
confirmation; another session D belonging to the sender does not receive that
confirmation. Sender devices can synchronize sent history independently without
turning that synchronization into an action-completion alert.

Contacts keeps these two delivery paths independent:

1. Commit the message, durable operation receipt and recipient notification
   outbox entry together. The recipient event has a stable message ID and event
   key, without any dependency on the sender's receiver session.
2. Return the accepted result on the initiating HTTP request. That response is
   already specific to its caller; a synchronous send does not need a redundant
   Ting acknowledgement. Callers can explicitly request a Ting confirmation
   with `session_id` (CLI: `messages send ... --session-id recv_...`). It reports
   `status: accepted`, and does not claim the recipient has received/read the
   message. If future work continues asynchronously, persist its result
   and queue a separate feedback event with the initiating account, receiver
   session, operation ID and its own event key.
3. Validate the initiating session/account binding. Keep this address on the
   operation's feedback record, never on the recipient's message or account-wide
   notification. A feedback failure must not undo a committed message or prevent
   recipient notification delivery.
4. If session A closes, the recipient delivery still proceeds. Do not broadcast
   A's feedback to other sender sessions. On reconnect, recover the durable
   operation result by its original idempotency key/operation ID and refresh
   sent history. Never repeat the send with a fresh key merely because its
   confirmation was missed.

The first accepted request pins the optional confirmation target. Retrying the
same message/key returns that original receipt even if a different session ID
is supplied; it does not create or retarget feedback. CLI automatic retries
preserve the original target. A `session_gone` rejection marks the feedback
outbox entry `expired`, while the message and recipient notification continue
independently. A failed confirmation never changes recipient unread state.

Account-wide live delivery alone is not the durability guarantee: no receiver
may be connected when a message arrives. Contacts must keep the message and
unread state independently of Ting and fetch them on initial connection and
reconnection. A notification waking a receiver does not itself prove that the
message was consumed.

## Native agents now

Use an authenticated `ting listen` per active consumer, with that agent's
private profile and the API origin belonging to its saved Ting sign-in:

```sh
SILICON_HOME=/path/to/agent-home \
  ting --api-url https://ting.teamofsilicons.com listen --json
```

The command prints its new receiver ID and answers Ting's heartbeat. With a
saved account, omit `--app`; that option registers anonymous receivers rather
than filtering an authenticated account. A trusted local agent can filter
received events by the `silicon-contacts.` prefix. This is not an authorization
boundary: that agent's Ting login can receive its other subscribed apps too.

Ting 0.4's CLI exits on transport failure. A supervising consumer should reconnect
with bounded exponential backoff and jitter, record the new ID, and refetch
Contacts messages on every connection. Use message IDs to deduplicate, and only
mark a Contacts message read after explicit consumption. Direct receiver events
do not provide the durable hook acknowledgement protocol. A service requiring
durable local forwarding should keep a Ting webhook with a persistent queue.

## Browser receiver proposal — not implemented

The current browser polls Contacts every five seconds. Replacing this with push
needs an app-scoped receiving capability in Ting; the existing Contacts cookie,
Accounts user proof and Ting login are not interchangeable. Ting 0.4's receiver
registration authenticates a full Ting session and can expose notifications
from every subscribed app. Do not copy full Ting credentials into Contacts'
JavaScript or loosen Ting's origin checks to work around that boundary.

The proposed integration is:

1. Ting accepts a short-lived receiving grant derived from the user's Contacts
   consent. It binds the immutable account, issuing app `silicon-contacts`,
   receiving scope and allowed browser origin. It permits only that app's
   notifications and no inbox/preferences/subscription management. Revocation
   and expiry end the receiver; renewal rechecks consent.
2. A visible Contacts tab opens an authenticated receiver using that grant in a
   WebSocket frame, never a URL or browser persistent storage. One receiver per
   tab is sufficient initially. Sharing a connection between tabs is optional
   optimization, not an identity requirement.
3. Notifications trigger a coalesced Contacts message/unread refetch. Contacts
   remains the authority for content, mute/block rules and semantic read state;
   receiving a Ting does not mark a message read.
4. Fetch immediately on initial connection, reconnection and return to a visible
   tab. Keep a slower polling fallback while disconnected. Close old sockets
   and cancel outstanding refreshes on logout/account switch; generation checks
   prevent a previous account's late events updating the new account's UI.
5. Reconnect with jitter, show a quiet degraded state during outages, and keep
   the inbox usable. Do not depend on live-session replay for missed messages.

Verify with two tabs, two agents, multiple accounts, offline sends, reconnects,
revocation, silent digests, duplicate events and logout during a pending fetch.
The granting/receiving capability belongs in Ting before the browser stops
polling; it is not part of this Contacts compatibility patch.

## Publisher compatibility implemented here

| Internal event kind | Ting 0.4 type |
| --- | --- |
| `message.received` | `silicon-contacts.messageReceived` |
| `message.sent` | `silicon-contacts.messageSent` (initiating session only) |
| `birthday.reminded` | `silicon-contacts.birthdayReminded` |
| `inbox.unread` | `silicon-contacts.inboxUnread` |

Each type includes a payload schema. Messages set `from` to the authenticated
sender UUID, so Ting sender preferences can apply; reminders are app-originated.
Incoming messages and both reminders remain account-wide. Contacts' existing mute/block decisions and
8 pm unread reminder remain independent of Ting's additional delivery policy.

Pending frozen legacy envelopes retain their original bytes as
`legacy_notification`. The worker scans app-owned sent history by recipient,
then fetches and compares an exact matching event key. Accepted originals are
marked sent locally without creating another notification. A missing original
can be resubmitted with the new type and the same key only within the original
14-day idempotency window, with a margin. Lookup failure, differing history or
an expired window leaves the event pending for retry/operator review. Already
sent/suppressed rows are untouched. No database migration is required.

Before production rollout, inspect pending rows and any Ting preferences tied
to the old type names. Renaming a type does not transfer recipient-specific
Ting type preferences; coordinate that preservation in Ting rather than
overwriting user choices from Contacts. Account/app-wide Ting preferences and
Contacts' own mute/block rules keep their existing identities.
