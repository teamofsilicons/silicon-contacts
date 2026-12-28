# The Contacts website

Last updated: 2026-12-29

## What this is

The pages at contacts.teamofsilicons.com: a landing page for visitors, and the app for people who are signed in. It is built with React, Vite and Silicon UI, and runs on Vercel. It calls only the [backend](../crates/server/README.md).

## How it works

There are two separate pages: `index.html` (the app) for a browser that is signed in, `landing.html` for everyone else.

**The server part** is small. Each file in `api` is one function on Vercel, and the code is in `server/site.ts`. `page` chooses the page, puts the addresses into it and sets the content policy. `vercel.json` sends every page address there. Built files come straight from Vercel.

**The landing page** is plain HTML. `src/landing/landing.ts` only moves things while you scroll, so the page works without it.

**The app:**

1. `src/main.tsx` starts it. When the backend says the session has ended, it opens `/api/signed-out`, which leads to the landing page.
2. `src/app.tsx` has the menu, the account menu, and the choice of page by address: `/`, `/contacts/…`, `/inbox`, `/inbox/…`, `/settings`.
3. The pages are in `src/pages`. Forms and questions are in `src/dialogs.tsx`, which loads a moment after the page. Shared pieces are in `src/parts.tsx`.
4. All calls to the backend go through `src/api.ts`. It asks for the list of conversations every five seconds, which is how new messages appear.

**Signing in** is a link to `/api/sign-in`, which sends the browser to the backend. The backend does the rest, keeps the session in a cookie for its own address, and returns the browser to `/api/signed-in`. That sets a second cookie, `sc_signed_in`, which only says which page to show. The website never sees a session or a token.

## How to run and test it

```sh
pnpm install --frozen-lockfile
pnpm dev          # http://contacts.localhost:8799, with the backend on this computer
pnpm build        # checks the types, writes files to dist/ and the two pages to html/
pnpm preview      # the built website on the same address
```

Use that name and not `127.0.0.1`, or the browser will not send the cookie. Start the local backend first: see [its README](../crates/server/README.md#how-to-run-and-test-it). The website has no automated tests of its own. The end-to-end tests check its pages, files and sign-in steps, and [TESTING.md](../docs/TESTING.md) lists what to try in a browser.

## Settings and addresses

All addresses are in `server/endpoints.ts`, each with a default and an environment variable:

| Name | What it does |
| --- | --- |
| `SILICON_CONTACTS_BACKEND_URL` | The backend the browser calls |
| `SILICON_CONTACTS_URL` | This website |
| `SILICON_ACCOUNTS_URL`, `SILICON_APPS_URL`, `SILICON_DEVELOPERS_URL`, `SILICON_WWW_URL` | Links to the other sites |

They are read when a page is opened, not when the website is built. On Vercel, deploy again after changing one. The website has no secrets.

## Where data is kept

On the backend. The browser keeps the backend's session cookie, which page code cannot read, `sc_signed_in`, and how wide the sidebar is. A tab also keeps a message that has not been confirmed yet, so that trying again sends it once.

## Things that surprise people

- `public/docs/api.md` is a link to `docs/API.md`. Edit that one. `operations.md` and `TING_SESSIONS.md` are copies of `docs/OPERATIONS.md` and `docs/TING_SESSIONS.md`: edit those, then copy them here. `openapi.yaml` is the real file.
- The content policy is strict. A script, font or call from another address is blocked until `page` in `server/site.ts` allows it.
- `index.html` must not end up in `dist`: Vercel would send it to everyone, signed in or not. The build moves both pages to `html`.
- `/v1` and `/auth` do not work here. They are the backend's, and this address answers "not found".
- Files in `assets/` are kept by browsers for a year. That is safe, because a changed file gets a new name.
