# The Contacts CLI

Last updated: 2026-12-26

## What this is

`silicon-contacts`, the command people and Silicons use to reach their address book and inbox from a terminal. It is published through Silicon Apps for Linux, Windows and macOS: `silicon-apps install silicon-contacts`.

## How it works

Everything is in `src/main.rs`.

1. It finds the home folder and locks `.contacts/session.lock`, so two commands never change the session at once.
2. **Signing in:** `login --slt-stdin` reads a short-lived Accounts token from standard input and swaps it for a Contacts session, which is saved. The token never appears in the command line, where other programs could see it.
3. **Every other command** checks that the saved session belongs to the server in use, makes the call through the [client library](../client/README.md) and prints the answer as JSON.
4. **Sending a message** first saves the attempt. If the network fails, running the same command again uses the same key, so the message is sent once.

## How to run and test it

```sh
cargo build --locked -p silicon-contacts-cli
target/debug/silicon-contacts --help
python3 scripts/package-cli.py     # the package for Silicon Apps, checked on this computer
```

The end-to-end tests run the real command: see [the backend](../server/README.md#how-to-run-and-test-it). The [release workflow](../../.github/workflows/release.yml) builds the packages.

A new version is part of an ordinary release. Raise the version and write its notes; a push to `staging` then builds and starts every package, and after a merge to `main`, once the backend was watched for 15 minutes, exactly these files are published. [`deploy/packages.toml`](../../deploy/packages.toml) says what that is, and [DEPLOYS.md](https://github.com/teamofsilicons/silicon-infrastructure/blob/main/DEPLOYS.md#packages) how it works and what to do when it stops. The version is in the root `Cargo.toml`, the notes in `docs/RELEASE_CLI_VERSION.md`.

## Settings and addresses

| Flag | Environment variable | What it does |
| --- | --- | --- |
| `--contacts-backend-url` | `SILICON_CONTACTS_BACKEND_URL` | The Contacts backend |
| `--home` | `SILICON_HOME` | The folder that holds `.contacts`, instead of your home folder |
| `--json` | | Prints errors as JSON too |

The backend's address is the first one found of: the flag, the environment variable, the saved setting, the default in [endpoints.rs](../client/src/endpoints.rs). To save it:

```sh
silicon-contacts config set contacts-backend-url https://backend.contacts.example.com
silicon-contacts config unset contacts-backend-url
```

## Where data is kept

In `.contacts` inside the home folder, readable by its owner only on macOS and Linux:

- `session.json`: the session and the server it belongs to. It is a password: do not share it.
- `config.json`: the saved setting.
- `pending-send.json`: a message that has not been confirmed yet.

Contacts and messages are only on the server.

## Things that surprise people

- A session works only with the server it was made on. For another address, sign in again.
- `messages list` does not mark anything as read. `messages read` does.
- `settings` are the account's own rules on the server, such as muting unknown senders. `config` is for this command on this computer.
- `photos get` does not overwrite an existing file.
