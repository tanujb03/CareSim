# Art

Blender scripts and their sources. Working files go to `art/out/`, which git ignores.

Needs Blender 5.3.1. `node art/blender.mjs <script> <arguments>` finds it, runs the script without a window and prints what it said. Set `BLENDER` to use another copy.

| To make | Command |
|---|---|
| The light Mr. Joshi, from the start | `sh art/figure.sh`. Gives `out/joshi.glb` |
| The same, when `out/` already has the detailed figure | `sh art/figure.sh light` |
| The light room, from the start | `sh art/room.sh`. Gives `out/room.glb` and two light pictures |
| The same, when `out/` already has the detailed room | `sh art/room.sh light` |
| **The files the app uses** | `pnpm --filter @caresim/scene run pack`. Reads `out/`, writes `packages/scene/assets/`, prints what they cost |
| Pictures of the light room | `node art/blender.mjs room.py render 960 540 wide warm cold` |
| Pictures of the detailed figure | `node art/blender.mjs joshi.py render <warm or cold> 640 800 48 face full` |
| Pictures of the light one | `node art/blender.mjs light.py render 640 800 32 face,full settled wary` |
| Pictures side by side | `python art/sheet.py out.png a.png b.png`. A `+` starts a new row |

The same script gives the same file every time. The surface and light pictures are baked on the processor for that reason: a graphics card changes the last digits.

**Poses:** what he does on the screen is in `packages/scene/src/poses.ts` and `gestures.ts`, as numbers. The six in `light.py` (`wary`, `looks_to_window`, `looks_down`, `looks_up`, `settled`, `open_hands`) are for pictures from here and for his shadow in the light of the room. Packing leaves them out.

**The room:** only what a camera in front of him can see is kept. The view from his own seat needs its own room. Its light is in two pictures, so nothing in it is lit while it runs. `light` in the file says how much to multiply each picture by.
