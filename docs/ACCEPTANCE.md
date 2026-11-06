# Acceptance record — 6 November 2026

This record describes the local implementation and distinguishes synthetic provider coverage from live provider checks. The understanding document was re-read at sequence 3912; all seven user comment threads were resolved and their decisions are represented in the specification and implementation.

| Check | Result |
| --- | --- |
| Rust workspace build with locked dependencies | Passed |
| Clippy, all workspace targets, warnings treated as errors | Passed |
| TypeScript and Vite production frontend build | Passed |
| Real HTTP/PostgreSQL/CLI regression suite with Accounts/Ting protocol fixtures | 66 assertions passed |
| Database-backed scheduler test | Passed: midnight, 20:00, India, New York DST, optional birth year, duplicate prevention, zero-unread suppression |
| Browser sign-in through Accounts protocol fixture | Passed, including PKCE callback and persisted session |
| Browser contacts | Add/edit custom details, trust 255, yearless birthday, custom photo upload, saved image after reload, filters and no-results state passed |
| Browser messages | Send, accepted ordering, inbox count, visible incoming read state and history passed |
| Browser policy/settings | Saved block/unblock, dimmed blocked label, unsaved restriction display, persisted noncontact switches passed |
| Responsive UI | Inspected at 390×844, default panel width and 1280×900; mobile contact header and hidden-drawer focus issue corrected |
| Live Silicon Accounts | CLI SLT login and status passed as `si:saket-agents`; session survived API restart |
| Live Silicon Ting | Received and fetched the agent's birthday test notification, including the expected body and null age |

The live Ting event was `msg_2b50eb0040c145cbbc08474d598ff4ad`, type `silicon-contacts.birthday.reminded`, received at `2026-11-06T09:07:59.476376Z`. It went only to the shared agent account. A deliberately named birthday fixture was stored in the local live-integration database, then removed after verification. It was test data, not a claim about a real birthday. No test messages were sent to real people.

Review corrections included separating public identity cache data from private Accounts consent fields, stable same-second message ordering, advancing expired refresh-token recovery successors, refusing revoked-session SLT replay, visible-tab read tracking, CLI photo operations/status, persistent ambiguous-send retry keys and explicit API 404/readiness responses.

An initial regression run used a 15-second notification wait, shorter than the scheduler's 30-second subscription scan. It failed waiting for enrollment. The wait was corrected to 45 seconds and the complete 66-check suite passed. Vite emits third-party module-level `use client` directive warnings from Silicon UI dependencies; the static frontend production bundle builds successfully.

Sanitized logs, the machine-readable assertion list and screenshots are in the local ignored `artifacts/` directory. The browser screenshot shows synthetic fixture data.

Not claimed by these results: a public deployment at contacts.teamofsilicons.com, live browser OAuth, live cross-app OBO grant/revocation, real cross-account message transport, production capacity/backup restoration, or native execution of release packages on Linux/Windows. The implementation, local acceptance and release instructions are complete; those checks belong to the public release workflow described in OPERATIONS.md.

Dependency provenance: the official Accounts client is pinned at `b9da1f0935c00afb757b569c8993c42276147c64`. Upstream HEAD `1d7bc999d66e54eae3539ea154967c79282404d2` was checked at completion; its intervening changes are documentation-only and the client source is identical. The frontend style reference was `web/blank-canvas` at `9dc658349ad764c97bc64ad55ba7e4fb9fe8c3e7`.

## Accounts profile-picture correction

Accounts grants Contacts explicit basic directory access to active registered identities through its operator-controlled app allowlist. Contacts preserves the official lookup name/photo even when the target has never signed into Contacts, with a consented-member fallback for deployments without directory access. No first-party account credential is used by the service. UI custom pictures remain explicit overrides, with Accounts pictures as the next fallback, consistently across contact details, conversations and restrictions.

The fixture now models the thin identity response separately from the consented member profile. The expanded 70-assertion API/CLI suite passed, including actual photo URL propagation, saved-contact enrichment, access removal and missing profile grants. Rust build, Clippy and the frontend build passed. A live lookup for si:saket-agents returned its Accounts-provided Iris URL, and fetching that exact URL returned HTTP 200 with image/png. The live browser preview on port 8808 is available at its normal Accounts sign-in screen; this check does not claim a completed live browser login.
