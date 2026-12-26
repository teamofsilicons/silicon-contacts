#!/bin/sh
set -eu
cd "$(dirname "$0")/.."
export DATABASE_URL="${DATABASE_URL:-postgres://contacts@127.0.0.1:5468/contacts}"
export CONTACTS_BIND=127.0.0.1:8798
# Two names on this computer that are one site to a browser, like the two public addresses.
export SILICON_CONTACTS_URL=http://contacts.localhost:8799
export SILICON_CONTACTS_BACKEND_URL=http://backend.contacts.localhost:8798
export SILICON_ACCOUNTS_BACKEND_URL=http://127.0.0.1:8797
export SILICON_TING_BACKEND_URL=http://127.0.0.1:8797
export CONTACTS_APP_SECRET=local-test-only
export CONTACTS_ENCRYPTION_KEY=AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA=
export RUST_LOG=info
"${CARGO_TARGET_DIR:-target}/debug/contacts-api" migrate
exec "${CARGO_TARGET_DIR:-target}/debug/contacts-api" serve
