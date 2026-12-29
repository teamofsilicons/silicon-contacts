# The Contacts backend in pods

Last updated: 2026-12-29

## What this is

A pod is one running copy of the backend in its own small box. Kubernetes starts more copies when there is much to do and stops them again, so no copy keeps anything for itself. Contacts runs this way today: [how a release goes live](../README.md).

| File | What it is |
| --- | --- |
| [Dockerfile](../../Dockerfile) | Builds the image: the program, and nothing else |
| [pod.yaml](../pod.yaml) | What the program needs, for the infrastructure project |
| [test.sh](test.sh) | Runs all tests of a finished image, which are the next three |
| [old-data.sh](old-data.sh), [old-data.sql](old-data.sql) | Copies a filled 0.2.0 database from Postgres 16 to 18, runs `migrate`, compares every row, and works with it |
| [api-test.sh](api-test.sh) | Asks the finished image every call of the API, with two copies taking turns |
| [two-copies.sh](two-copies.sh), [two_copies.py](two_copies.py) | The test that several copies work as one, and that a crash loses nothing |
| [tests.yml](../../.github/workflows/tests.yml) | Builds the image once on GitHub and runs all of this, for every pull request into `staging`, and for each push to `staging` and `next/pods` |

## How it works

The program has two commands:

- **`migrate`** updates the database and ends. It runs once before an update. The version before it is still working at that moment, so a release only adds tables and columns. A later one may remove them.
- **`serve`** answers requests on port 8080 with plain HTTP. HTTPS ends in front of the pod.

**Everything is in Postgres:** sign-ins that are under way, sessions, photos, messages, waiting notifications, and the answers to requests that may be repeated. A copy remembers only what Accounts says about its own address and about the sign-ins it sees, and its proofs for Ting for a few minutes. Each copy asks for its own.

**Notifications and reminders** run inside every copy. A waiting notification is locked by the copy that sends it (`FOR UPDATE SKIP LOCKED`). Each round of reminders belongs to the copy that first moves the time forward in the table `timed_work`, once every 30 seconds.

**Renewing a sign-in:** when two copies do it at the same moment, both send Accounts the same key. One gets the new tokens and saves them, the other waits and reads them. No database connection is held during that, or a slow Accounts would block the whole copy.

**Stopping** (`SIGTERM`):

1. `/readyz` says 503 at once, and no new timed work starts.
2. For 10 seconds the copy still answers new requests, until the load balancer has noticed.
3. Then it takes no new connection and finishes what is running.
4. It ends when all is done, and after 25 seconds in any case. A notification that was cut off is sent again by another copy after 30 seconds, with the same key, so Ting shows it once.

**Health:** `/healthz` says that the program runs and asks nobody. `/readyz` also needs the database, but not Accounts or Ting. `/health` is the older public address and gives the same answer as `/healthz`.

## How to run and test it

```sh
bash deploy/pods/two-copies.sh
```

It needs Docker, builds the image, and starts Postgres, stand-ins for Accounts and Ting, and two copies with a read-only disk. It takes about four minutes after the build, opens no port, and removes everything it started. It checks:

1. What one copy saves, the other has at once. The same for a sign-in, also one that starts on one copy and ends on the other. When it ends at Accounts, both copies hear it.
2. The biggest photos fit into the memory, and notifications and reminders are sent once.
3. A copy is stopped in the middle of requests, and none of them fails.
4. Both copies start again with nothing kept, and everything is still there.
5. The only copy is killed in the middle of hundreds of messages and starts again. Every message is saved once, and every notification arrives.

Left out, because Contacts has none: live connections of people, and files outside the database.

The complete test of the API runs against the same image. Each request goes to the other copy than the one before it. All tests together, in about six minutes:

```sh
bash deploy/pods/test.sh contacts-pods
```

It asks every call as it should be, without a sign-in, with somebody else's, and with wrong input. A new address in the code without a test there is a failure. It also counts how often Contacts asks Accounts.

## What Contacts asks Accounts

All people who use Contacts share its limit of 600 lookups a minute at Accounts, so it asks as little as it can:

- **Each sign-in: one question** by each copy, whether it still counts. The copy remembers the answer until the access token expires, after half an hour at most. It keeps one connection to Accounts open, on which it hears who signed out, normally within a second. While that connection is broken, an answer counts for three minutes from when it was asked for.
- **Each request with a proof of another app: one question.**
- **A person's own name and time zone** are read once a minute, and for every `GET /v1/me`.
- **When Accounts is down,** people go on whose sign-in a copy asked about in the last three minutes, until those are over, with the name and time zone saved before. Everybody else gets a 503 and stays signed in.
- **Lists:** names and pictures are read again after ten minutes. Today that is one question for each person. The next Accounts package has one for 100 people.
- **Opening or saving a contact, muting, blocking, sending a message, and `GET /v1/lookup`** always ask about that one person.

## Settings

All are in [.env.example](../../.env.example). `DATABASE_URL`, `CONTACTS_APP_SECRET` and `CONTACTS_ENCRYPTION_KEY` are secret and must be set; `migrate` needs only the first. The others have defaults that are right for production.

## Things that surprise people

- **Every copy needs the same `CONTACTS_ENCRYPTION_KEY`,** and it must be the one the saved sign-ins were made with. With another one, everybody has to sign in again.
- `migrate` also works when the database is already newer than the program. That is what makes going back to an older version possible.
- `serve` does not check whether `migrate` has run.
- Two notifications for the same person can reach Ting in another order when two copies send them. The inbox in Contacts always has the right order.
- A big photo needs much memory for a moment, so a copy opens one at a time. The program normally uses about 10 MB, but a photo of 48 megapixels needs more than 512 MB. With a lower limit than 768 MB, one such photo ends the whole copy.
- RDS certificates come from Amazon's own authority, which is not in the image. The infrastructure puts them into every pod, so `DATABASE_URL` ends with `?sslmode=verify-full&sslrootcert=/certificates/rds.pem`.
