#!/bin/sh
set -eu
cd "$(dirname "$0")/.."
pg_bin="${CONTACTS_PG_BIN:-/opt/homebrew/opt/postgresql@16/bin}"
if [ ! -x "$pg_bin/initdb" ]; then pg_bin="$(dirname "$(command -v initdb)")"; fi
mkdir -p .local
if [ ! -f .local/pg/PG_VERSION ]; then
  "$pg_bin/initdb" -D .local/pg -U contacts --auth-local=trust --auth-host=trust
fi
if ! "$pg_bin/pg_ctl" -D .local/pg status >/dev/null 2>&1; then
  "$pg_bin/pg_ctl" -D .local/pg -l .local/postgres.log -o '-h 127.0.0.1 -p 5468' start
fi
for database in contacts contacts_scheduler_test contacts_live; do
  if [ "$("$pg_bin/psql" -h 127.0.0.1 -p 5468 -U contacts -d postgres -Atc "SELECT 1 FROM pg_database WHERE datname='$database'")" != 1 ]; then
    "$pg_bin/createdb" -h 127.0.0.1 -p 5468 -U contacts "$database"
  fi
done
