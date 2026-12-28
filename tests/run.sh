#!/usr/bin/env bash
# JavaScript syntax checks for every file the site runs, then the regression tests.
#   bash tests/run.sh
set -euo pipefail
cd "$(dirname "$0")/.."
fail=0
for f in lib/*.js functions/*.js functions/*/*.js site/*.js site/apis/js/*.js tests/*.js; do
  node --check "$f" || { echo "Syntax error: $f"; fail=1; }
done
[ "$fail" = 0 ] || exit 1
echo "Syntax checks passed."
node --no-warnings --test tests/*.test.js
