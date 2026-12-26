#!/bin/sh
echo "$*" >> log
echo "$*" | tee -a log
printf '%s\n' "${*}" > log
[ "$*" = "a b" ] && exit
[[ "$*" == "a b" ]] && exit
printf '%s\n' "$@" >> log
