#!/bin/sh
set -u
mkdir -p /evidence/checks
result=0
for suite in perf_rules hall record_lock settlement notifications; do
 node scripts/isolated.mjs "$suite" > "/evidence/checks/$suite.log" 2>&1
 code=$?; printf '%s\t%s\n' "$suite" "$code" >> /evidence/checks/status.tsv
 if [ "$code" != 0 ]; then result=1; fi
done
exit "$result"
