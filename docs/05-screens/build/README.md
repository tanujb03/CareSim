# Making the screens

Run from this folder with Python 3, `playwright` with Chromium, and `pillow`.

| To | Run |
|---|---|
| Change a screen or its spec | Edit `b1.py` (website, trainee), `b2.py` (trainee, states), `b3.py` (trainer, studio, reviewer) or `b4.py` (centre, outside, states). Shared pieces are in `lib.py`; layout is in `../html/screens.css` |
| Make the pages | `python3 export.py` |
| Check routes, critical controls, links, names | `python3 check.py` |
| Make the pictures, and measure what does not fit | `python3 view.py 6`, or `python3 view.py 3 Home,Queue` for some. The board is `_board.png` |
| Write `../README.md` and `../screens.json` | `python3 write_spec.py` |

## Making the canvas in Claude Design, on any account

1. Make a Design artifact called "CareSim screens".
2. Upload the 22 pictures in `../html/img/` to it. Write `blobs.json` here: each picture's name without `.webp`, and the id it was given, like `{"warm-wide": "6122a2…"}`.
3. `python3 make_canvas.py <link of the design system> <its version>` writes `canvas/project/`.
4. Send every file in `canvas/` to the artifact, `canvas.json` last.

`blobs.json` belongs to one canvas only, so it is not kept here.
