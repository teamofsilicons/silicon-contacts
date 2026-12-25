# The Contacts website

Last updated: 2026-12-26

## What this is

The pages at contacts.teamofsilicons.com: a landing page for visitors, and the app for people who are signed in. It is built with React, Vite and Silicon UI into plain files. Today the [backend](../crates/server/README.md) serves those files.

## How it works

There are two separate pages, and the backend chooses: `index.html` (the app) for a browser with a session cookie, `landing.html` for everyone else.

**The landing page** is plain HTML. `src/landing/landing.ts` only moves things while you scroll, so the page works without it.

**The app:**

1. `src/main.tsx` starts it. When the backend says the session has ended, it loads the page again, which then shows the landing page.
2. `src/app.tsx` has the menu, the account menu, and the choice of page by address: `/`, `/contacts/…`, `/inbox`, `/inbox/…`, `/settings`.
3. The pages are in `src/pages`. Forms and questions are in `src/dialogs.tsx`, which loads a moment after the page. Shared pieces are in `src/parts.tsx`.
4. All calls to the backend go through `src/api.ts`. It asks for the list of conversations every five seconds, which is how new messages appear.

**Signing in** is a link to `/auth/start`. The backend does the rest and sets the cookie. The website's own code never sees a token.

## How to run and test it

```sh
pnpm install --frozen-lockfile
pnpm dev          # http://127.0.0.1:8799, passing API calls to a backend on port 8798
pnpm build        # checks the types and writes dist/
```

Open `/landing.html` for the landing page while developing. Start the local backend first: see [its README](../crates/server/README.md#how-to-run-and-test-it). The website has no automated tests of its own. The end-to-end tests check that its pages and files are served, and [TESTING.md](../docs/TESTING.md) lists what to try in a browser.

## Settings and addresses

No settings. The website calls the backend on the address it was opened from. Links to other Team of Silicons sites are in `landing.html`, `src/app.tsx` and `src/pages/settings.tsx`.

## Where data is kept

On the backend. The browser keeps the session cookie, which page code cannot read, and whether the sidebar is open.

## Things that surprise people

- `public/docs/api.md` is a link to `docs/API.md`. Edit that one. `openapi.yaml` is the real file.
- The backend sets a strict content policy. A script, font or call from another address is blocked until `security_headers` in `crates/server/src/auth.rs` allows it.
- Files in `assets/` are kept by browsers for a year. That is safe, because a changed file gets a new name.
