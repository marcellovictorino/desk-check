#!/bin/sh
# Fails when a test stand-in (a stub or recorder for a command such as open, gh, brew or a scanner)
# loses argument boundaries, so a test would pass while the real command gets split or joined
# arguments. Three shapes are refused in test shell scripts:
#   flatten-record  "$*" (or echo "$@") written to a file or tee: `echo "$*" >> log`, `printf '%s\n' "$*" >> log`
#   flatten-match   "$*" matched: `case "$*" in`, `[ "$*" = ... ]`, `[[ "$*" == ... ]]`
#   no-call-end     "$@" appended to a file with nothing marking where one call ends
# Stubs written through heredocs or printf strings are read too (\$* and \"\$@\" count).
# "$*" in a message (`echo "FAIL: $*" >&2`, `ok() { echo "ok $*"; }`) is not a recorder and passes.
# A line that must keep its shape takes a trailing `# stub-args: ok <why>` comment.
#
# Usage: check-test-stubs.sh [file...]
# With no files it reads the test scripts under the current folder (see `globs` below).
set -u
globs='Tests/*.sh tests/*.sh test/*.sh scripts/test-*.sh scripts/e2e.sh .github/scripts/test-*.sh'
if [ "$#" -eq 0 ]; then
  for g in $globs; do
    [ -f "$g" ] || continue
    seen=no   # Tests/ and tests/ are one folder on a case-insensitive disk
    for f in "$@"; do [ "$f" -ef "$g" ] && seen=yes; done
    [ "$seen" = no ] && set -- "$@" "$g"
  done
fi
[ "$#" -eq 0 ] && { echo "check-test-stubs: no test scripts found"; exit 0; }

awk -v q="'" '
{
  raw = $0
  if (raw ~ /#[ ]*stub-args:[ ]*ok/) next
  if (raw ~ /^[ \t]*#/ && raw !~ /^[ \t]*#!/) next          # comment lines
  n = raw; gsub(/\\/, "", n)                                 # read escaped stubs as written
  gsub(q, "\"", n)                                           # one quote character to match
  hasstar = (n ~ /\$\*|\$\{\*\}/)
  # Redirections that are not to a file: >&2, 2>&1, >/dev/null.
  r = n; gsub(/[0-9]*>&[0-9-]+/, "", r); gsub(/[0-9]*>+[ ]*\/dev\/null/, "", r)
  tofile = (r ~ />/ || r ~ /\|[ ]*tee([ ]|$)/)
  why = ""
  # echo joins its arguments with spaces, exactly as "$*" does.
  echoat = (n ~ /(^|[;{|&( \t])echo[ \t]+[^;|&]*\$(@|\{@\})/)
  if (hasstar && tofile)
    why = "flatten-record: \"$*\" joins the arguments into one string before it is recorded"
  else if (echoat && tofile)
    why = "flatten-record: echo joins the arguments of \"$@\" into one string before it is recorded"
  else if (n ~ /case[ \t]+"?\$(\*|\{\*\})"?[ \t]+in/ || n ~ /\[\[?[ \t]*"?\$(\*|\{\*\})"?[ \t]*(=|==|!=)[ \t]/)
    why = "flatten-match: matching \"$*\" accepts the same text however it was split into arguments"
  else if (n ~ /"\$@"/ && r ~ />>/ && n !~ /\$#/ && n !~ /done[ \t]*;[ \t]*(echo|printf)/ && n !~ /"\$@"[ \t]+"[^"]+"/ && n !~ /"\$@"[ \t]*;[ \t]*(echo|printf)/)
    why = "no-call-end: arguments are appended with no end-of-call marker, so two calls read as one"
  if (why != "") {
    printf "%s:%d: %s\n    %s\n", FILENAME, FNR, why, raw
    bad++
  }
}
END {
  if (bad) {
    print ""
    print "check-test-stubs: " bad " stand-in line(s) lose argument boundaries."
    print "Fix: record each argument on its own line and close each call, then compare the list:"
    print "    { printf \"%s\\n\" \"$@\"; echo \"<end>\"; } >> \"$log\"      # or: printf \"%s\\n\" \"$#\" \"$@\" >> \"$log\""
    print "and in a stub, branch on \"$1\", \"$2\" ... and \"$#\" instead of case \"$*\" in."
    print "A line that must stay as it is takes a trailing comment: # stub-args: ok <why>"
    exit 1
  }
}
' "$@"
