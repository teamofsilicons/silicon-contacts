#!/bin/bash
# Runs a command. If it fails, its last 30 lines also stand on the page of the run, so nobody has to open the log.
"$@" 2>&1 | tee "$RUNNER_TEMP/said"
code=${PIPESTATUS[0]}
[ "$code" = 0 ] || echo "::error::$(tail -n 30 "$RUNNER_TEMP/said" | cut -c1-500 | tr -d '\r' | sed 's/%/%25/g' | awk '{printf "%s%%0A", $0}')"
exit "$code"
