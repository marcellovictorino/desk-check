#!/bin/sh
echo "$*" >> log
echo "$*" | tee -a log
printf '%s\n' "${*}" > log
[ "$*" = "a b" ] && exit
[[ "$*" == "a b" ]] && exit
printf '%s\n' "$@" >> log
echo "$@" > log
{ echo "$@"; echo "<end>"; } >> log
case "$*" in
cat > "$w/bin/gh" <<STUB
printf '%s\n' \"\$@\" >> "$w/gh.log"
STUB
[ $* = "a b" ] && exit
[[ ${*} == "a b" ]] && exit
