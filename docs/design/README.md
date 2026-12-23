# CareSim design files

The rules are in `../04-design-system.md`. This folder holds what they describe.

| Folder | What it holds |
|---|---|
| `project/` | Tokens, brand book, 23 components with live examples, fonts, clay pictures. The Design System in Claude is made from this folder |
| `art/` | Blender scripts, painted textures and full-size pictures |
| `art/renders/` | The quality standard for the room and Mr. Joshi, wary and trusting |
| `build/` | Scripts that make everything above |

## Changing something

| To change | Edit | Then run |
|---|---|---|
| A colour, size or time | `build/build_tokens.py` | `python3 build_tokens.py`. It also checks contrast and prints any failing pair |
| A component's example or rules | `build/build_previews.py` | `python3 build_previews.py` |
| A clay object | `art/objects.py` or `art/flowers.py` | `python3 objects.py <name> 64`, then save the picture as webp in `project/assets/Clay/` |
| Mr. Joshi or the room | `art/joshi.py`, `art/home.py` | `python3 home.py cold 960 1060 32 close` |
| The Copilot's sparrow | `art/sparrow.py` | `OUT=. python3 sparrow.py all 48`, or `frames 32` for the moving strips |
| The door and the flame, moving | `art/objects.py` | `OUT=. python3 objects.py frames 48` |
| The carer, as he sees her | `art/carer.py` | `python3 carer.py calm 780 1120 40`, or `hurry` |
| The Design System page in Claude | Nothing by hand | Follow the first lines of `build/make_artifact.py` |

`project/tokens.json`, `project/tokens.css` and the component files are made by the scripts. An edit made in them by hand is lost on the next run.

To look at the result: `python3 look.py day all` or `python3 look.py evening Button,Door`, then open `build/_board.png`. For the real screens, see `../05-screens/`.

## What the scripts need

Python 3 (run here with 3.13), `playwright` with Chromium, `pillow`, `numpy`, `cairocffi`, and `bpy` 5.3.1 for the clay. They were run on Linux. They have not been run on Windows.

## Licences

Fonts are under the SIL Open Font License. Icons are from Lucide. The licence texts are in `licences/`. The clay pictures and textures were made for this project.
