#!/bin/bash
# Proves that several copies of the Contacts backend work as one. It needs Docker and nothing else:
#
#   bash deploy/pods/two-copies.sh [IMAGE]
#
# Without IMAGE it builds one. The checks are in two_copies.py. Everything it starts has a name that begins
# with contacts-pods, opens no port on this computer, and is removed at the end, also after a failure.
set -euo pipefail
cd "$(dirname "$0")/../.."
exec < /dev/null # docker run -i below must not read what started this script
n=contacts-pods
image="${1:-$n}"
clean() {
  docker rm -fv $n-1 $n-2 $n-db $n-accounts $n-stop > /dev/null 2>&1 || true
  docker network rm $n > /dev/null 2>&1 || true
}
failed() {
  echo "FAILED. The last lines of each copy:"
  for c in 1 2; do docker logs --tail 15 $n-$c 2>&1 | cut -c1-400 || true; done
}
trap clean EXIT
trap failed ERR
clean
[ $# -gt 0 ] || docker build -t "$image" .
docker network create $n > /dev/null

# Stand-ins for Accounts and Ting. Plain http is allowed only to names that end in .localhost.
docker create --name $n-accounts --network $n --network-alias accounts.localhost \
  -e CONTACTS_TEST_FIXTURE_HOST=0.0.0.0 python:3.13-alpine python /services.py > /dev/null
docker cp -q tests/services.py $n-accounts:/services.py
docker start $n-accounts > /dev/null
docker run -d --name $n-db --network $n -e POSTGRES_USER=contacts -e POSTGRES_HOST_AUTH_METHOD=trust \
  postgres:18-alpine > /dev/null
for _ in $(seq 60); do docker exec $n-db pg_isready -q -h 127.0.0.1 -U contacts && break; sleep 1; done

# The server as a pod runs it: read-only disk, no administrator, no special rights, and the memory of pod.yaml.
settings=(
  --network $n --read-only --tmpfs /tmp:size=16m --memory 768m --memory-swap 768m
  --cap-drop ALL --security-opt no-new-privileges
  -e DATABASE_URL=postgres://contacts@$n-db/contacts
  -e SILICON_ACCOUNTS_BACKEND_URL=http://accounts.localhost:8797
  -e SILICON_TING_BACKEND_URL=http://accounts.localhost:8797
  -e SILICON_CONTACTS_URL=https://contacts.example.test
  -e SILICON_CONTACTS_BACKEND_URL=https://backend.contacts.example.test
  -e CONTACTS_APP_SECRET=local-test-only
  -e CONTACTS_ENCRYPTION_KEY=AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA=
)
copy() { docker run -d --name $n-"$1" "${settings[@]}" "$image" serve > /dev/null; }
check() { docker run --rm -i --network $n python:3.13-alpine python -c "$(cat deploy/pods/two_copies.py)" "$@"; }
sql() { docker exec $n-db psql -U contacts -Atc "$1"; }

echo "== The database is updated by its own command, and two at once do no harm"
docker run --rm "${settings[@]}" "$image" migrate & first=$!
docker run --rm "${settings[@]}" "$image" migrate
wait $first
copy 1
copy 2

check together
echo "Database connections per copy: $(sql "SELECT count(*) FROM pg_stat_activity WHERE datname='contacts' AND pid<>pg_backend_pid() GROUP BY client_addr" | xargs)"
[ "$(sql "SELECT count(*) FROM (SELECT 1 FROM pg_stat_activity WHERE datname='contacts' GROUP BY client_addr HAVING count(*)>5) many")" = 0 ]
echo "Memory after this work: $(docker stats --no-stream --format '{{.MemUsage}}' $n-1 $n-2 | xargs)"

docker run -d --name $n-stop --network $n python:3.13-alpine python -u -c "$(cat deploy/pods/two_copies.py)" stop > /dev/null
until docker logs $n-stop 2>&1 | grep 'Requests are running' >/dev/null; do
  [ "$(docker inspect -f '{{.State.Running}}' $n-stop)" = true ] || { docker logs $n-stop; false; }
  sleep 0.2
done
started=$(date +%s)
docker kill -s TERM $n-1 > /dev/null
code=$(docker wait $n-1)
echo "Copy 1 ended after $(($(date +%s) - started)) seconds with code $code"
tests=$(docker wait $n-stop)
docker logs $n-stop
[ "$code" = 0 ] && [ "$tests" = 0 ]

echo "== Both copies start again with nothing kept"
docker logs $n-1 2>&1 | check logs
docker rm -f $n-1 $n-2 > /dev/null
copy 1
copy 2
check again

echo "== The only copy crashes in the middle of work, and starts again with nothing kept"
docker rm -f $n-2 $n-stop > /dev/null
docker run -d --name $n-stop --network $n python:3.13-alpine python -u -c "$(cat deploy/pods/two_copies.py)" crash > /dev/null
until docker logs $n-stop 2>&1 | grep 'Requests are running' >/dev/null; do
  [ "$(docker inspect -f '{{.State.Running}}' $n-stop)" = true ] || { docker logs $n-stop; false; }
  sleep 0.1
done
# Nobody can save a message while this holds the table. So the crash always comes in the middle of saving.
docker exec -e PGAPPNAME=holds $n-db psql -U contacts -qc "BEGIN; LOCK TABLE messages IN SHARE MODE; SELECT pg_sleep(60)" > /dev/null 2>&1 &
stuck=0
for _ in $(seq 100); do
  stuck=$(sql "SELECT count(*) FROM pg_stat_activity WHERE datname='contacts' AND application_name<>'holds' AND wait_event_type='Lock'")
  [ "$stuck" -lt 2 ] || break
  sleep 0.1
done
echo "$stuck requests are in the middle of saving"
[ "$stuck" -ge 2 ]
docker rm -f $n-1 > /dev/null # Ends it at once, without the notice of a normal stop.
sql "SELECT pg_terminate_backend(pid) FROM pg_stat_activity WHERE application_name='holds'" > /dev/null
copy 1
tests=$(docker wait $n-stop)
docker logs $n-stop
[ "$tests" = 0 ]
echo "All checks passed. Image: $(docker image inspect -f '{{.Size}}' "$image" | awk '{printf "%.1f MB", $1 / 1000000}'), $(docker image inspect -f '{{.Os}} {{.Architecture}}' "$image")"
