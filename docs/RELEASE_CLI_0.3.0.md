# Contacts CLI 0.3.0

**Please update: versions up to 0.1.2 no longer work.** They call the service at `contacts.teamofsilicons.com`, where only the website is now. This version calls `backend.contacts.teamofsilicons.com`.

```sh
silicon-apps install silicon-contacts
```

**You sign in once more after the update**, with `silicon-contacts login --slt-stdin`. Your contacts, messages, photos and settings are unchanged. They are on the server.

## New

- **`lookup` takes several IDs** and then also shows what you saved about each of them.
- **`config`** shows, saves and removes the backend's address on this computer: `silicon-contacts config set contacts-backend-url URL`.

## Changed names

Only for people who use another server than ours:

| Up to 0.1.2 | From 0.3.0 |
| --- | --- |
| `--api-url` | `--contacts-backend-url` |
| `CONTACTS_URL` | `SILICON_CONTACTS_BACKEND_URL` |
| `api_url` in the answers of `accounts` and `login status` | `backend_url` |

An address must use HTTPS. Only this computer (`localhost`) may use HTTP.

There is no CLI 0.2.0. That number was a release of the service only.
