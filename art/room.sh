#!/bin/sh
# Makes the light room from the start: sh art/room.sh. With "light", from the detailed room already in out/.
set -e
cd "$(dirname "$0")"
both() { "$@" warm & a=$!; "$@" cold & b=$!; wait $a; wait $b; }
keep() { node blender.mjs home.py "$1" 1 1 1 keep; }
if [ "$1" != light ]; then both keep; fi
node blender.mjs room.py build
both node blender.mjs room.py bake
node blender.mjs room.py export
