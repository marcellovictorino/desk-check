#!/bin/sh
fail() { echo "FAIL: $*" >&2; exit 1; }
ok() { echo "ok   $*"; }
log() { printf '%s\n' "$*" >/dev/null; }
printf '#!/bin/sh\n{ printf "%%s\\n" "$@"; echo "<end>"; } >> "%s/opened"\n' "$tmp" > "$tmp/bin/open"
printf '%s\n' "$#" "$@" >> "$log"
{ for a in "$@"; do printf '[%s]' "$a"; done; echo; } >> "$log"
cat > "$w/bin/gh" <<STUB
echo "unexpected gh \$*" >&2
printf '%s\n' "\$@" '<end>' >> "$w/gh.log"
STUB
# a comment about echo "$*" >> log is ignored
echo "$*" >> "$keep" # stub-args: ok one-word message file
for m in "$@"; do printf '%s\036' "$m"; done | ./next-version.sh
