#!/bin/bash
# Takes a database as version 0.2.0 left it on Postgres 16, copies it into Postgres 18, runs `migrate`, and
# compares every old row. Then one copy starts on it and works with the old data. It needs Docker:
#
#   bash deploy/pods/old-data.sh IMAGE
#
# The people in it are made up. Everything it starts has a name that begins with contacts-old and is removed.
set -euo pipefail
cd "$(dirname "$0")/../.."
exec < /dev/null
image="$1" n=contacts-old scratch="$(mktemp -d)"
clean() {
  docker rm -fv $n-1 $n-16 $n-18 $n-accounts > /dev/null 2>&1 || true
  docker network rm $n > /dev/null 2>&1 || true
}
finish() {
  code=$?
  [ $code = 0 ] || docker logs --tail 15 $n-1 2>&1 | cut -c1-400 || true
  clean
  rm -r "$scratch"
}
trap finish EXIT
clean
docker network create $n > /dev/null
for v in 16 18; do
  docker run -d --name $n-$v --network $n -e POSTGRES_USER=contacts -e POSTGRES_HOST_AUTH_METHOD=trust \
    postgres:$v-alpine > /dev/null
done
for v in 16 18; do
  for _ in $(seq 60); do docker exec $n-$v pg_isready -q -h 127.0.0.1 -U contacts && break; sleep 1; done
done
sql() { docker exec -i $n-"$1" psql -v ON_ERROR_STOP=1 -U contacts -qAt; }

# 0.2.0 had the first five updates, and sqlx wrote down which ones it ran.
{
  echo "CREATE TABLE _sqlx_migrations (version bigint PRIMARY KEY, description text NOT NULL, installed_on timestamptz NOT NULL DEFAULT now(), success boolean NOT NULL, checksum bytea NOT NULL, execution_time bigint NOT NULL);"
  for file in migrations/000[1-5]_*.sql; do
    cat "$file"
    name=$(basename "$file" .sql)
    echo "INSERT INTO _sqlx_migrations VALUES (${name%%_*}, '$(echo "${name#*_}" | tr _ ' ')', now(), true, '\\x$(openssl dgst -sha384 -r "$file" | cut -d' ' -f1)', 1);"
  done
  cat deploy/pods/old-data.sql
} | sql 16
docker exec $n-18 sh -c "pg_dump -h $n-16 -U contacts contacts > /tmp/dump && psql -v ON_ERROR_STOP=1 -U contacts -qAt -f /tmp/dump" > /dev/null

# Counts and compares the columns that 0.2.0 knew.
echo "SELECT format('SELECT %L, count(*), md5(coalesce(string_agg(r::text, chr(10) ORDER BY r::text COLLATE \"C\"), '''')) FROM (SELECT %s FROM %I) r;', table_name, string_agg(quote_ident(column_name), ',' ORDER BY ordinal_position), table_name) FROM information_schema.columns WHERE table_schema='public' AND table_name<>'_sqlx_migrations' GROUP BY table_name ORDER BY table_name" |
  sql 16 > "$scratch/questions"
sql 16 < "$scratch/questions" > "$scratch/before"
[ "$(wc -l < "$scratch/before")" = 13 ] && ! grep -q '|0|' "$scratch/before" || { echo "FAIL every table of 0.2.0 has rows"; cat "$scratch/before"; exit 1; }

settings=(
  --network $n --read-only --tmpfs /tmp:size=16m --cap-drop ALL --security-opt no-new-privileges
  -e DATABASE_URL=postgres://contacts@$n-18/contacts
  -e SILICON_ACCOUNTS_BACKEND_URL=http://accounts.localhost:8797
  -e SILICON_TING_BACKEND_URL=http://accounts.localhost:8797
  -e SILICON_CONTACTS_URL=https://contacts.example.test
  -e SILICON_CONTACTS_BACKEND_URL=https://backend.contacts.example.test
  -e CONTACTS_APP_SECRET=local-test-only
  -e CONTACTS_ENCRYPTION_KEY=AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA=
)
docker run --rm "${settings[@]}" "$image" migrate
docker run --rm "${settings[@]}" "$image" migrate
sql 18 < "$scratch/questions" > "$scratch/after"
diff "$scratch/before" "$scratch/after" || { echo "FAIL migrate leaves every old row as it was"; exit 1; }
echo "PASS all $(awk -F'|' '{s += $2} END {print s}' "$scratch/after") old rows in $(wc -l < "$scratch/after" | xargs) tables are the same after the copy and after migrate, run twice"

docker create --name $n-accounts --network $n --network-alias accounts.localhost \
  -e CONTACTS_TEST_FIXTURE_HOST=0.0.0.0 python:3.13-alpine python /services.py > /dev/null
docker cp -q tests/services.py $n-accounts:/services.py
docker start $n-accounts > /dev/null
docker run -d --name $n-1 --network-alias contacts-pods-1 "${settings[@]}" "$image" serve > /dev/null
docker run --rm --network $n python:3.13-alpine python -c "$(cat deploy/pods/two_copies.py)" old
