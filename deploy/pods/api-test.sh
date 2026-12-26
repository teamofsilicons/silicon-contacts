#!/bin/bash
# Asks the finished image every call of the API over HTTP: two copies take turns, so each request goes to the
# other copy than the one before. The checks are in tests/api_e2e.py. It needs Docker and Python:
#
#   bash deploy/pods/api-test.sh IMAGE
#
# If our CLI is built (cargo build -p silicon-contacts-cli), it is tested too.
# Everything it starts has a name that begins with contacts-api and is removed at the end. It uses free ports.
set -euo pipefail
cd "$(dirname "$0")/../.."
image="$1" n=contacts-api scratch="$(mktemp -d)"
clean() {
  docker rm -fv $n-1 $n-2 $n-db $n-accounts > /dev/null 2>&1 || true
  docker network rm $n > /dev/null 2>&1 || true
}
finish() {
  code=$?
  [ $code = 0 ] || for c in 1 2; do echo "The last lines of copy $c:"; docker logs --tail 25 $n-$c 2>&1 | cut -c1-400 || true; done
  clean
  rm -r "$scratch"
}
trap finish EXIT
clean
docker network create $n > /dev/null

# Stand-ins for Accounts and Ting. Plain http is allowed only to names that end in .localhost.
docker create --name $n-accounts --network $n --network-alias accounts.localhost -p 127.0.0.1::8797 \
  -e CONTACTS_TEST_FIXTURE_HOST=0.0.0.0 python:3.13-alpine python /services.py > /dev/null
docker cp -q tests/services.py $n-accounts:/services.py
docker start $n-accounts > /dev/null
docker run -d --name $n-db --network $n -e POSTGRES_USER=contacts -e POSTGRES_HOST_AUTH_METHOD=trust \
  postgres:18-alpine > /dev/null
for _ in $(seq 60); do docker exec $n-db pg_isready -q -h 127.0.0.1 -U contacts && break; sleep 1; done

settings=(
  --network $n --read-only --tmpfs /tmp:size=16m --memory 768m --memory-swap 768m
  --cap-drop ALL --security-opt no-new-privileges
  -e DATABASE_URL=postgres://contacts@$n-db/contacts
  -e SILICON_ACCOUNTS_BACKEND_URL=http://accounts.localhost:8797
  -e SILICON_TING_BACKEND_URL=http://accounts.localhost:8797
  -e SILICON_CONTACTS_URL=http://contacts.localhost:8799
  -e SILICON_CONTACTS_BACKEND_URL=http://backend.contacts.localhost:8798
  -e CONTACTS_APP_SECRET=local-test-only
  -e CONTACTS_ENCRYPTION_KEY=AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA=
)
docker run --rm "${settings[@]}" "$image" migrate
address() { echo "http://$(docker port "$1" "$2" | head -1)"; }
for c in 1 2; do docker run -d --name $n-$c -p 127.0.0.1::8080 "${settings[@]}" "$image" serve > /dev/null; done
for c in 1 2; do
  for _ in $(seq 60); do curl -fsS -m 3 -o /dev/null "$(address $n-$c 8080)/readyz" 2> /dev/null && break; sleep 0.5; done
done

# The test looks into the database with psql, which is in the database's own image.
printf '#!/bin/sh\nexec docker exec %s psql "$@"\n' $n-db > "$scratch/psql"
chmod +x "$scratch/psql"
CONTACTS_PSQL="$scratch/psql" CONTACTS_TEST_DATABASE_URL=postgres://contacts@127.0.0.1/contacts \
  CONTACTS_TEST_BASE_URL="$(address $n-1 8080),$(address $n-2 8080)" \
  CONTACTS_TEST_FIXTURE_URL="$(address $n-accounts 8797)" CONTACTS_TEST_ACCOUNTS_URL=http://accounts.localhost:8797 \
  CONTACTS_TEST_SITE_URL= python3 tests/api_e2e.py | grep -E '^(PASS|FAIL|Left out)|"passed"'
