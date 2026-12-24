# Art

Blender scripts and their sources. Working files go to `art/out/`, which git ignores.

Needs Blender 5.3.1. `node art/blender.mjs <script> <arguments>` finds it, runs the script without a window and prints what it said. Set `BLENDER` to use another copy.

| Step | Command after `node art/blender.mjs` |
|---|---|
| Sculpt the detailed figure | `joshi.py sculpt warm`, `joshi.py sculpt cold` |
| Make the light figure | `light.py build` |
| Bake its pictures | `light.py bake colour`, `light.py bake hollows`, `light.py bake normal` |
| Put it in one file | `light.py export` |
| Look at both | `joshi.py render warm 640 800 48 face full`, `light.py render 640 800 32 face settled wary` |

The light figure is not finished.
