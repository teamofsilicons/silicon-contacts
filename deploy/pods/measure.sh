#!/bin/bash
# Measures what one copy needs in a small pod: a quarter of a processor and 128 MB. It needs Docker:
#
#   bash deploy/pods/measure.sh IMAGE [IMAGE]...
#
# With several images it measures one after the other, to compare versions. The questions are in measure.py.
# Everything it starts has a name that begins with contacts-measure and is removed at the end.
set -euo pipefail
cd "$(dirname "$0")/../.."
exec < /dev/null
n=contacts-measure
clean() {
  docker rm -fv $n-1 $n-db $n-accounts > /dev/null 2>&1 || true
  docker network rm $n > /dev/null 2>&1 || true
}
trap clean EXIT
# Processor time so far in nanoseconds, and memory in use, as Docker counts them.
used() {
  docker run --rm -v /var/run/docker.sock:/s python:3.13-alpine python -c "
import http.client, json, socket
c = http.client.HTTPConnection('docker'); c.sock = socket.socket(socket.AF_UNIX); c.sock.connect('/s')
c.request('GET', '/containers/$n-1/stats?stream=false&one-shot=true'); v = json.load(c.getresponse())
m = v['memory_stats']; print(v['cpu_stats']['cpu_usage']['total_usage'], m['usage'] - m['stats'].get('inactive_file', 0))"
}
for image in "$@"; do
  clean
  docker network create $n > /dev/null
  docker create --name $n-accounts --network $n --network-alias accounts.localhost \
    -e CONTACTS_TEST_FIXTURE_HOST=0.0.0.0 python:3.13-alpine python /services.py > /dev/null
  docker cp -q tests/services.py $n-accounts:/services.py
  docker start $n-accounts > /dev/null
  docker run -d --name $n-db --network $n -e POSTGRES_USER=contacts -e POSTGRES_HOST_AUTH_METHOD=trust \
    postgres:18-alpine > /dev/null
  for _ in $(seq 60); do docker exec $n-db pg_isready -q -h 127.0.0.1 -U contacts && break; sleep 1; done
  settings=(
    --network $n --read-only --tmpfs /tmp:size=16m --cpus 0.25 --memory 128m --memory-swap 128m
    -e DATABASE_URL=postgres://contacts@$n-db/contacts
    -e SILICON_ACCOUNTS_BACKEND_URL=http://accounts.localhost:8797
    -e SILICON_TING_BACKEND_URL=http://accounts.localhost:8797
    -e SILICON_CONTACTS_URL=https://contacts.example.test
    -e SILICON_CONTACTS_BACKEND_URL=https://backend.contacts.example.test
    -e CONTACTS_APP_SECRET=local-test-only
    -e CONTACTS_ENCRYPTION_KEY=AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA=
  )
  docker run --rm "${settings[@]}" "$image" migrate > /dev/null
  docker run -d --name $n-1 "${settings[@]}" "$image" serve > /dev/null
  echo "== $image, $(docker image inspect -f '{{.Size}}' "$image" | awk '{printf "%.0f MB", $1 / 1000000}')"
  sleep 5
  before=$(used); sleep 20; after=$(used)
  echo "$before $after" | awk '{printf "Idle: %.1f MB, %.2f %% of one processor\n", $4 / 1048576, ($3 - $1) / 20 / 1e7}'
  age="UPDATE identities SET updated_at=updated_at-601"
  docker run -d --name $n-ask --network $n python:3.13-alpine python -u -c "$(cat deploy/pods/measure.py)" > /dev/null
  # The names in the lists are made old when measure.py asks for it.
  until [ "$(docker inspect -f '{{.State.Running}}' $n-ask)" = false ]; do
    if docker logs $n-ask 2>&1 | grep -q 'Waiting for old names' && [ -n "$age" ]; then
      docker exec $n-db psql -U contacts -qc "$age"
      age=""
    fi
    sleep 0.5
  done
  docker logs $n-ask 2>&1 | grep -v 'Waiting for old names'
  docker rm $n-ask > /dev/null
  echo "$(used)" | awk '{printf "Memory after this work: %.1f MB\n", $2 / 1048576}'
done
