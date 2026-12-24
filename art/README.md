# Art

Blender scripts and their sources. Working files go to `art/out/`, which git ignores.

Needs Blender 5.3.1. `node art/blender.mjs <script> <arguments>` finds it, runs the script without a window and prints what it said. Set `BLENDER` to use another copy.

| To make | Command |
|---|---|
| The light Mr. Joshi, from the start | `sh art/figure.sh`. Gives `out/joshi.glb` |
| The same, when `out/` already has the detailed figure | `sh art/figure.sh light` |
| Pictures of the detailed figure | `node art/blender.mjs joshi.py render <warm or cold> 640 800 48 face full` |
| Pictures of the light one | `node art/blender.mjs light.py render 640 800 32 face,full settled wary` |
| Pictures side by side | `python art/sheet.py out.png a.png b.png`. A `+` starts a new row |

The same script gives the same file every time. The surface picture is baked on the processor for that reason: a graphics card changes the last digits.

**Poses:** `wary`, `looks_to_window`, `looks_down`, `looks_up`, `settled`, `open_hands`.
