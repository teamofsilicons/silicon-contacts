#!/bin/sh
set -eu
cd "$(dirname "$0")/.."
export DATABASE_URL="${DATABASE_URL:-postgres://contacts@127.0.0.1:5468/contacts}"
export CONTACTS_BIND=127.0.0.1:8798
export CONTACTS_PUBLIC_URL=http://127.0.0.1:8798
export ACCOUNTS_URL=http://127.0.0.1:8797
export TING_URL=http://127.0.0.1:8797
export CONTACTS_APP_SECRET=local-test-only
export CONTACTS_ENCRYPTION_KEY=AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA=
export RUST_LOG=info
exec target/debug/contacts-api
