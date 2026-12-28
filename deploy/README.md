# Putting the Contacts backend on AWS

Last updated: 2026-12-29

## What this is

Contacts runs in [pods](pods/README.md), and [pod.yaml](pod.yaml) says what they need. A release goes live like this:

1. A push to `staging` builds the image and runs [all its tests](pods/test.sh).
2. A merge of `staging` into `main` puts that same image live, while the switch `SILICON_DEPLOYS` is `on`. [backend.yml](../.github/workflows/backend.yml) starts both, and the [infrastructure project](https://github.com/teamofsilicons/silicon-infrastructure/blob/main/DEPLOYS.md) explains the rest, also how to go back.

The other files here create one server for Contacts alone and install a release on it. Contacts does not run there today. A person runs them, nothing starts them by itself, and the rest of this page is about them.

## How it works

1. **`stack.json`** is a CloudFormation template: one ARM server with a fixed IP address, a private S3 bucket for backups, and rules that allow only web traffic in. There is no SSH; administration goes through AWS Systems Manager.
2. **The [release workflow](../.github/workflows/release.yml)**, started by hand on GitHub with `old_server` ticked, builds the program. **`package.py`** then puts it, `install.py` and the Caddy web server into one archive named after the commit.
3. **`install.py`** runs on the server as root:
   - checks the archive's checksum and commit
   - reads the secret settings from AWS Secrets Manager into a file only root can read
   - sets up PostgreSQL the first time
   - saves a database backup to S3
   - switches to the new release, updates the database and restarts the program
   - waits until `/readyz` answers, then restarts Caddy

The [website](../web/README.md) is not here. It runs on Vercel.

Caddy receives visitors over HTTPS, renews the certificate, and passes requests to the program, which listens only inside the server.

## How to run and test it

```sh
python3 deploy/package.py       # needs the builds and the Caddy download from the workflow, and no uncommitted changes
python3 deploy/install.py --help
```

There is no automated test for these files. After an install, check `/readyz` and a real sign-in on the website. Past releases and their checks are in [docs](../docs), in the `DEPLOYMENT` files. Settings are explained in [OPERATIONS.md](../docs/OPERATIONS.md).

## Settings and addresses

`install.py` needs `--archive`, `--sha256`, `--revision`, `--secret` (the name of the entry in Secrets Manager), `--bucket` and `--backend-url` (the address this server answers to), with an optional `--region`. The entry must hold `DATABASE_URL`, `CONTACTS_APP_SECRET` and `CONTACTS_ENCRYPTION_KEY`. Other addresses have defaults in [endpoints.rs](../crates/client/src/endpoints.rs); to change one, add its environment variable to the entry.

## Where data is kept

- The database is on the server's own disk.
- A backup goes to S3 every hour and before every install. Backups expire after 30 days there, and after about three days on the server.
- Every installed release stays in its own folder and is never overwritten.

## Things that surprise people

- If an install fails while starting, it stops Contacts on purpose. Look at the database and the backup before going back.
- Going back to an older release can need the backup too, because a new release may have updated the database.
- Deleting the stack removes the server but keeps its disk and the backup bucket. Both have to be removed by hand.
- The encryption key is not in the database backup. Without it, saved sign-ins cannot be read.
