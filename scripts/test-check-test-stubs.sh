#!/bin/sh
# Intent: scripts/check-test-stubs.sh refuses each stand-in shape that loses argument boundaries and
# accepts the recorders the tests should use. Fixtures are in Tests/stub-fixtures (outside the check's globs).
set -eu
here="$(cd "$(dirname "$0")" && pwd)"
fx="$here/../Tests/stub-fixtures"
fail=0

if sh "$here/check-test-stubs.sh" "$fx/good.sh" >/dev/null 2>&1; then echo "ok   good shapes pass"; else echo "FAIL good shapes pass"; fail=1; fi

out="$(sh "$here/check-test-stubs.sh" "$fx/bad.sh" 2>&1)" && { echo "FAIL bad shapes are refused"; fail=1; } || true
# bad.sh holds one line per shape; each must be named by its own line number.
for want in 2:flatten-record 3:flatten-record 4:flatten-record 5:flatten-match 6:flatten-match 7:no-call-end 8:flatten-record 9:flatten-record 10:flatten-match 12:no-call-end; do
  line="${want%%:*}"; kind="${want#*:}"
  if printf '%s\n' "$out" | grep -q "bad.sh:$line: $kind"; then echo "ok   bad.sh:$line is $kind"; else echo "FAIL bad.sh:$line is $kind"; fail=1; fi
done
if printf '%s\n' "$out" | grep -q 'printf "%s\\n" "\$@"; echo "<end>"'; then echo "ok   the error names the fix"; else echo "FAIL the error names the fix"; fail=1; fi

[ "$fail" = 0 ] || exit 1
