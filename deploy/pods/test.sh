#!/bin/bash
# Runs all backend tests against a finished image. It ends with 0 only if every one of them passed:
#
#   bash deploy/pods/test.sh IMAGE
#
# It needs Docker and Python. The Rust tests are not in here, because they need the source and not the image.
set -uo pipefail
cd "$(dirname "$0")/../.."
image="${1:?Name the image}"
logs="$(mktemp -d)"
trap 'rm -r "$logs"' EXIT
failed=""
for test in old-data api-test two-copies; do
  echo "=== $test"
  bash "deploy/pods/$test.sh" "$image" < /dev/null 2>&1 | tee "$logs/$test" || failed="$failed $test"
done
passed=$(cat "$logs"/* | grep -c '^PASS')
for test in $failed; do
  echo "=== $test FAILED"
  grep -E '^FAIL|Error|rror:|^FAILED|panicked' "$logs/$test" | cut -c1-600 | tail -12
done
[ -z "$failed" ] && [ "$passed" -gt 200 ] || { echo "Not every backend test passed ($passed did)."; exit 1; }
echo "All $passed checks of the backend passed."
