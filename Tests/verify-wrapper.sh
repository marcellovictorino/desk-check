#!/bin/sh
# Checks the desk-check command (scripts/desk-check.sh) against built apps, installed the way the formula does.
# Intent: `desk-check --version` prints the version the app was built as, and `desk-check` after an upgrade
# quits the copy still running from the older install instead of leaving both in the menu bar.
#
# Usage: Tests/verify-wrapper.sh <DeskCheck.app> <version it was built as> [<older DeskCheck.app>]
# With an older app this launches both apps and quits every other DeskCheck.app you are running, the
# installed one included; start it again afterwards with `desk-check`.
set -eu
app="$(cd "${1:?path to DeskCheck.app}" && pwd -P)"
version="${2:?version the app was built as}"
old="${3:-}"
root="$(cd "$(dirname "$0")/.." && pwd)"
tmp="$(cd "$(mktemp -d)" && pwd -P)"
trap 'rm -rf "$tmp"' EXIT
cmd="$tmp/desk-check"
sed "s|@APP@|$app|g" "$root/scripts/desk-check.sh" > "$cmd"
chmod +x "$cmd"

fail=0
check() { # description, command...
  desc="$1"; shift
  if "$@" >/dev/null 2>&1; then echo "ok   $desc"; else echo "FAIL $desc"; fail=1; fi
}
running() { ps -axo comm= | grep -cxF "$1/Contents/MacOS/DeskCheck" || true; }

before="$(running "$app")"
check "--version prints $version" [ "$("$cmd" --version)" = "$version" ]
check "--version opens nothing" [ "$(running "$app")" = "$before" ]

# Intent: `desk-check live` opens this install's app with the live link, plain `desk-check` opens it without one,
# and anything else is refused without opening anything. A stand-in `open` records each argument on its own line
# and ends each call with <end>, so a split or joined argument and two calls read as one all change the list.
mkdir -p "$tmp/bin"
printf '#!/bin/sh\n{ printf "%%s\\n" "$@"; echo "<end>"; } >> "%s/opened"\n' "$tmp" > "$tmp/bin/open"
# A stand-in `pgrep` that finds nothing, so this check never quits a Desk Check you have running.
printf '#!/bin/sh\nexit 1\n' > "$tmp/bin/pgrep"
chmod +x "$tmp/bin/open" "$tmp/bin/pgrep"
opened() { cat "$tmp/opened" 2>/dev/null || true; }
calls() { for a in "$@"; do printf '%s\n' "$a"; done; echo "<end>"; } # the list the stand-in `open` should have recorded
{
  PATH="$tmp/bin:$PATH" "$cmd" live
  check "desk-check live opens this app with the live link" [ "$(opened)" = "$(calls -a "$app" deskcheck://live)" ]
  : > "$tmp/opened"
  PATH="$tmp/bin:$PATH" "$cmd"
  check "desk-check opens this app with no link" [ "$(opened)" = "$(calls "$app")" ]
  : > "$tmp/opened"
  check "desk-check refuses an unknown word" sh -c '! PATH="$1:$PATH" "$2" bogus 2>/dev/null' _ "$tmp/bin" "$cmd"
  check "desk-check refuses extra words after live" sh -c '! PATH="$1:$PATH" "$2" live now 2>/dev/null' _ "$tmp/bin" "$cmd"
  check "an unknown word opens nothing" [ -z "$(opened)" ]
}

if [ -n "$old" ]; then
  old="$(cd "$old" && pwd -P)"
  # The checks below count copies of this app, so it must not be running yet.
  if [ "$(running "$app")" != 0 ]; then echo "FAIL $app is already running; quit it and run this test again"; exit 1; fi
  # An older copy that ignores SIGTERM stands in for one that will not quit: desk-check must not open a second copy.
  # A copy of sleep inside a DeskCheck.app path runs with the exact name and path of an old Desk Check.
  stubborn="$tmp/stubborn/DeskCheck.app/Contents/MacOS/DeskCheck"
  mkdir -p "$(dirname "$stubborn")"
  cp /bin/sleep "$stubborn"
  codesign --force --sign - "$stubborn" 2>/dev/null # a moved system binary is killed unless signed again
  sh -c 'trap "" TERM; exec "$1" 600' _ "$stubborn" &
  stubborn_pid=$!
  i=0; while [ "$(running "$tmp/stubborn/DeskCheck.app")" = 0 ] && [ "$i" -lt 50 ]; do sleep 0.1; i=$((i + 1)); done
  check "desk-check fails when an older copy will not quit" sh -c '! "$1" 2>/dev/null' _ "$cmd"
  check "desk-check did not open a second copy" [ "$(running "$app")" = 0 ]
  check "the copy that would not quit is still running" [ "$(running "$tmp/stubborn/DeskCheck.app")" = 1 ]
  kill -9 "$stubborn_pid" 2>/dev/null || true; wait "$stubborn_pid" 2>/dev/null || true
  open "$old"
  i=0; while [ "$(running "$old")" = 0 ] && [ "$i" -lt 50 ]; do sleep 0.1; i=$((i + 1)); done
  check "older copy started" [ "$(running "$old")" = 1 ]
  "$cmd"
  i=0; while [ "$(running "$app")" = 0 ] && [ "$i" -lt 50 ]; do sleep 0.1; i=$((i + 1)); done
  check "desk-check quit the older copy" [ "$(running "$old")" = 0 ]
  check "desk-check opened this copy" [ "$(running "$app")" = 1 ]
  "$cmd"
  sleep 1
  check "running desk-check again keeps this copy" [ "$(running "$app")" = 1 ]
  pid="$(ps -axo pid=,comm= | grep -F "$app/Contents/MacOS/DeskCheck" | awk '{print $1}')"
  [ -z "$pid" ] || kill $pid
fi

exit $fail
