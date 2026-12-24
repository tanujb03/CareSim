#!/bin/sh
# Makes the light Mr. Joshi from the start: sh art/figure.sh. With "light", from the detailed figure already in out/.
set -e
cd "$(dirname "$0")"
b() { node blender.mjs "$@"; }
all() { for p in $pids; do wait "$p"; done; pids=; }
if [ "$1" != light ]; then
  b joshi.py sculpt warm & pids=$!
  b joshi.py sculpt cold & pids="$pids $!"
  all
fi
b light.py build
for k in colour hollows normal; do b light.py bake $k & pids="$pids $!"; done
all
b light.py export
